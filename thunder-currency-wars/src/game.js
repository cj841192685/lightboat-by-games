// ==================== GAME CONTROLLER & CURRENCY WARS LOGIC ====================

class ThunderCurrencyWars {
  constructor() {
    this.uidSeq = 1;
    this.phase = 'home'; // home | prep | combat | settle
    this.combat = new CombatEngine(document.getElementById('battleCanvas'), {
      onHudUpdate: (snap) => this.renderCombatHud(snap),
      onOverdrive: () => {
        Platform.unlockAchievements('overdrive_storm');
      },
      onBattleEnd: (res) => this.onBattleEnd(res),
    });

    this.resetRunState();
    this.bindUI();
    preloadAssets();
    this.initPlatform();
  }

  async initPlatform() {
    const showcase = document.getElementById('heroShowcaseImg');
    if (showcase) {
      showcase.src = ASSETS.sp_m02;
    }
    Platform.onAchievementToast = (def) => {
      this.toast(`🏅 成就解锁 · ${def.title}`, def.description, true);
    };
    await Platform.initCloud();
    this.refreshProfileDisplays();
  }

  refreshProfileDisplays() {
    const rank = getRankByIdx(Platform.profile.maxRankIdx);
    const startRankVal = document.getElementById('startRankVal');
    if (startRankVal) {
      startRankVal.textContent = rank.title;
      startRankVal.style.color = rank.color;
    }
    const startDiff = document.getElementById('startDiffPreview');
    if (startDiff) {
      startDiff.textContent = `段位难度：血量 ×${rank.hpMult} · 火力 ×${rank.dmgMult} · 射速 ×${rank.rateMult || 1}`;
    }
    const topRankText = document.getElementById('topRankText');
    if (topRankText) {
      topRankText.textContent = rank.title;
      topRankText.style.color = rank.color;
    }
  }

  resetRunState() {
    this.runRank = getRankByIdx(Platform.profile.maxRankIdx);
    this.env = ENVIRONMENTS[Math.floor(Math.random() * ENVIRONMENTS.length)];

    this.stageIdx = 0; // 0..29
    this.maxCmdHp = ECON.startCommanderHp + (this.env.effect.startHp || 0);
    this.cmdHp = this.maxCmdHp;
    this.gold = ECON.startGold + (this.env.effect.startGold || 0);
    this.maxInterest = this.env.effect.maxInterest || ECON.baseMaxInterest;
    this.freeRerollsPerRound = this.env.effect.freeRerollsPerRound || 0;
    this.freeRerolls = this.freeRerollsPerRound;

    this.level = 1; // Lv1 -> cap 2, Lv2 -> 3 ... Lv7/8 -> 8
    this.xp = 0;
    this.streak = 0; // >0 win streak, <0 loss streak
    this.maxWinStreak = 0;
    this.totalKills = 0;
    this.totalGoldEarned = 0;
    this.suppliesClaimed = 0;
    this.totalDamageMap = {};

    this.front = [null, null, null, null];
    this.back = [null, null, null, null, null, null];
    this.bench = new Array(9).fill(null);
    this.items = [];
    this.shop = [];
    this.shopLocked = false;
    this.strategies = [];
    this.activeEncounterTier = null;
    this.cachedSupplyBundles = null;
    this.cachedSupplyStageId = null;
    this.cutsceneTimer = null;

    this.globalBuffs = {
      dmg: 0, rate: 0, shield: 0, critRate: 0, critDmg: 0,
      odDur: 0, backAmp: 0, frontAmp: 0, winGold: 0,
      extraBomb: 0, bombDmg: 0, xpRebate: 0, goldDrop: 0, fullMagnet: false,
    };

    this.selectedSlot = null; // { zone: 'front'|'back'|'bench', idx }
    this.selectedItemIdx = null;
    this.wrenchMode = false;
    this.inspectedUnit = null;
    this.lastDpsList = [];
    this.trackedSynergies = new Set();
    this.activeGuideId = null;
    this.viewingGuideId = GUIDE_COMPS[0].id;
    this.viewingSynId = null;
  }

  startNewRun() {
    SFX.unlock();
    SFX.victory();
    this.resetRunState();
    this.phase = 'prep';
    this.hideModal('startModal');
    this.hideModal('settleModal');

    // Grant starter squad (2 iconic 1-cost fighters deployed!) + 1 base gear
    const s1 = this.createUnit('p01');
    const s2 = this.createUnit('p03');
    this.front[1] = s1;
    this.back[1] = s2;
    this.inspectedUnit = s1;
    this.grantRandomBaseItem();
    if (this.env.effect.startItems) {
      this.grantRandomBaseItem();
    }

    this.rollShop(true);
    this.setPrepView();
    this.renderAll();

    this.toast(`📊 投资环境 · ${this.env.name}`, this.env.desc);
  }

  createUnit(defId, stars = 1) {
    return {
      uid: `u${this.uidSeq++}`,
      defId,
      stars,
      items: [],
    };
  }

  getAllUnitsWithLoc() {
    const out = [];
    this.front.forEach((u, i) => { if (u) { out.push({ unit: u, zone: 'front', idx: i }); } });
    this.back.forEach((u, i) => { if (u) { out.push({ unit: u, zone: 'back', idx: i }); } });
    this.bench.forEach((u, i) => { if (u) { out.push({ unit: u, zone: 'bench', idx: i }); } });
    return out;
  }

  getDeployedCount() {
    return this.front.filter(Boolean).length + this.back.filter(Boolean).length;
  }

  isDefIdDeployed(defId, ignoreUid = null) {
    return [...this.front, ...this.back].some(
      (u) => u && u.defId === defId && u.uid !== ignoreUid
    );
  }

  getMaxDeploy() {
    return LEVEL_CAP[this.level] || 10;
  }

  getSlot(zone, idx) {
    return this[zone][idx];
  }

  setSlot(zone, idx, val) {
    this[zone][idx] = val;
  }

  getCurrentInterest() {
    return Math.min(this.maxInterest, Math.floor(this.gold / 10));
  }

  getShopOddsForLevel(lvl) {
    let odds = [...(SHOP_ODDS[lvl] || SHOP_ODDS[10])];
    if (this.env && this.env.effect && this.env.effect.highTierBoost) {
      if (lvl >= 4) {
        odds = [
          Math.max(4, odds[0] - 12),
          Math.max(8, odds[1] - 6),
          odds[2],
          odds[3] + 10,
          odds[4] + 8,
        ];
      }
    }
    return odds;
  }

  getShopOdds() {
    return this.getShopOddsForLevel(this.level);
  }

  getMaxed3StarDefIds() {
    const set = new Set();
    for (const x of this.getAllUnitsWithLoc()) {
      if (x.unit.stars >= 3) {
        set.add(x.unit.defId);
      }
    }
    return set;
  }

  pickUnitByOdds() {
    const odds = this.getShopOdds();
    const total = odds.reduce((a, b) => a + b, 0);
    let r = Math.random() * total;
    let cost = 1;
    for (let i = 0; i < odds.length; i++) {
      r -= odds[i];
      if (r <= 0) {
        cost = i + 1;
        break;
      }
    }
    // Exclude any unit that is already 3★ on board OR bench!
    const maxed = this.getMaxed3StarDefIds();
    let pool = UNITS.filter((u) => u.cost === cost && !maxed.has(u.id));
    if (pool.length === 0) {
      // Fallback: pick any non-3★ unit from all tiers so shop never shows owned 3★ units
      pool = UNITS.filter((u) => !maxed.has(u.id));
    }
    if (pool.length === 0) {
      pool = UNITS.filter((u) => u.cost === cost);
    }
    return pool[Math.floor(Math.random() * pool.length)];
  }

  rollShop(free = false) {
    if (!free) {
      const rCost = ECON.rerollCost;
      if (this.freeRerolls > 0) {
        this.freeRerolls--;
      } else if (this.gold >= rCost) {
        this.gold -= rCost;
      } else {
        this.toast('星币不足', `刷新商店需要 ${rCost} 星币`);
        return;
      }
      SFX.reroll();
    }
    this.shop = [];
    for (let i = 0; i < 5; i++) {
      const def = this.pickUnitByOdds();
      this.shop.push({ defId: def.id, sold: false });
    }
    this.shopLocked = false;
    this.renderAll();
  }

  getShopInstantStarUpInfo(defId) {
    const def = UNIT_MAP[defId];
    if (!def) {
      return null;
    }
    const shopIndices = [];
    this.shop.forEach((o, i) => {
      if (o && !o.sold && o.defId === defId) {
        shopIndices.push(i);
      }
    });
    if (shopIndices.length === 0) {
      return null;
    }
    let owned1 = 0;
    let owned2 = 0;
    let owned3 = 0;
    for (const x of this.getAllUnitsWithLoc()) {
      if (x.unit.defId !== defId) {
        continue;
      }
      if (x.unit.stars >= 3) { owned3++; }
      else if (x.unit.stars === 2) { owned2++; }
      else { owned1++; }
    }
    if (owned3 > 0) {
      return null;
    }
    const ownedEquiv = owned2 * 3 + owned1;
    // Check direct 3★ first!
    const needFor3 = 9 - ownedEquiv;
    if (needFor3 >= 1 && needFor3 <= shopIndices.length) {
      const totalCost = needFor3 * def.cost;
      return {
        targetStars: 3,
        count: needFor3,
        totalCost,
        affordable: this.gold >= totalCost,
        shopIndices,
        hasExisting: ownedEquiv > 0,
      };
    }
    // Check direct 2★!
    const needFor2 = 3 - owned1;
    if (needFor2 >= 1 && needFor2 <= shopIndices.length) {
      const totalCost = needFor2 * def.cost;
      return {
        targetStars: 2,
        count: needFor2,
        totalCost,
        affordable: this.gold >= totalCost,
        shopIndices,
        hasExisting: ownedEquiv > 0,
      };
    }
    return null;
  }

  buyShopSlot(idx) {
    if (this.phase !== 'prep') {
      return;
    }
    const offer = this.shop[idx];
    if (!offer || offer.sold) {
      return;
    }
    const def = UNIT_MAP[offer.defId];

    // Check One-Click Instant Star-Up across current shop pool!
    const starPlan = this.getShopInstantStarUpInfo(def.id);
    if (starPlan && starPlan.affordable) {
      const emptyBenchIdx = this.bench.findIndex((x) => !x);
      const canAutoDeploy = !this.isDefIdDeployed(def.id)
        && this.getDeployedCount() < this.getMaxDeploy()
        && this.findEmptyPreferredSlot(def) !== null;
      if (!starPlan.hasExisting && emptyBenchIdx === -1 && !canAutoDeploy) {
        this.toast('备战席已满', '请先上阵或出售多余战机再一键升星');
        return;
      }

      const toBuyIndices = [idx, ...starPlan.shopIndices.filter((i) => i !== idx)].slice(0, starPlan.count);
      this.gold -= starPlan.totalCost;
      for (const si of toBuyIndices) {
        this.shop[si].sold = true;
      }

      for (let k = 0; k < toBuyIndices.length; k++) {
        const u = this.createUnit(def.id, 1);
        if (k === 0 && !starPlan.hasExisting && canAutoDeploy) {
          const target = this.findEmptyPreferredSlot(def);
          this.setSlot(target.zone, target.idx, u);
        } else if (k === 0 && !starPlan.hasExisting && emptyBenchIdx !== -1) {
          this.bench[emptyBenchIdx] = u;
        } else {
          this.bench.push(u);
        }
      }

      this.tryMergeUnits(def.id);
      if (this.bench.length > 9) {
        this.bench.length = 9;
      }
      if (def.isMars) {
        Platform.unlockAchievements('mars_awakening');
      }
      if (starPlan.count >= 2) {
        Platform.unlockAchievements('instant_star_buy');
        this.toast(
          `⚡ 一键直购升 ${starPlan.targetStars}★ · ${def.name}`,
          `自动购齐 ${starPlan.count} 张（消耗 ${starPlan.totalCost} 星币）并直接完成升星！`
        );
      }
      this.checkSynergyAchievements();
      this.inspectedUnit = this.getAllUnitsWithLoc().find((x) => x.unit.defId === def.id)?.unit || null;
      this.renderAll();
      return;
    }

    if (this.gold < def.cost) {
      this.toast('星币不足', `招募 ${def.name} 需要 ${def.cost} 星币`);
      return;
    }

    // Standard single-copy purchase
    const sameStar1 = this.getAllUnitsWithLoc().filter((x) => x.unit.defId === def.id && x.unit.stars === 1);
    const emptyBenchIdx = this.bench.findIndex((x) => !x);
    const canAutoDeploy = !this.isDefIdDeployed(def.id)
      && this.getDeployedCount() < this.getMaxDeploy()
      && this.findEmptyPreferredSlot(def) !== null;

    if (emptyBenchIdx === -1 && !canAutoDeploy && sameStar1.length < 2) {
      this.toast('备战席已满', '请先上阵或出售多余战机再招募');
      return;
    }

    this.gold -= def.cost;
    offer.sold = true;
    SFX.buy();

    const newUnit = this.createUnit(def.id, 1);
    if (canAutoDeploy && sameStar1.length < 2) {
      const target = this.findEmptyPreferredSlot(def);
      this.setSlot(target.zone, target.idx, newUnit);
    } else if (emptyBenchIdx !== -1) {
      this.bench[emptyBenchIdx] = newUnit;
    } else {
      this.bench.push(newUnit);
    }

    this.tryMergeUnits(def.id);
    if (this.bench.length > 9) {
      this.bench.length = 9;
    }

    if (def.isMars) {
      Platform.unlockAchievements('mars_awakening');
    }

    this.checkSynergyAchievements();
    this.inspectedUnit = this.getAllUnitsWithLoc().find((x) => x.unit.defId === def.id)?.unit || newUnit;
    this.renderAll();
  }

  findEmptyPreferredSlot(def) {
    const primary = def.prefRow === 'front' ? 'front' : 'back';
    const secondary = primary === 'front' ? 'back' : 'front';
    const pIdx = this[primary].findIndex((x) => !x);
    if (pIdx !== -1) {
      return { zone: primary, idx: pIdx };
    }
    const sIdx = this[secondary].findIndex((x) => !x);
    if (sIdx !== -1) {
      return { zone: secondary, idx: sIdx };
    }
    return null;
  }

  tryMergeUnits(defId) {
    let merged = true;
    while (merged) {
      merged = false;
      for (let star = 1; star <= 2; star++) {
        const matches = this.getAllUnitsWithLoc().filter((x) => x.unit.defId === defId && x.unit.stars === star);
        if (matches.length >= 3) {
          // Priority: front > back > bench
          const prio = { front: 0, back: 1, bench: 2 };
          matches.sort((a, b) => prio[a.zone] - prio[b.zone]);
          const keep = matches[0];
          const consumed = matches.slice(1, 3);

          // Collect all items safely
          const allItems = [...keep.unit.items];
          for (const c of consumed) {
            allItems.push(...c.unit.items);
            this.setSlot(c.zone, c.idx, null);
          }
          keep.unit.stars = star + 1;
          keep.unit.items = [];
          for (const itId of allItems) {
            this.equipItemOnUnit(keep.unit, itId, true);
          }

          const def = UNIT_MAP[defId];
          SFX.starUp(keep.unit.stars);
          const starStr = '★'.repeat(keep.unit.stars);
          this.toast(`✨ 三合一升星 · ${def.name} ${starStr}`, '战力与弹幕形态大幅进化！');

          if (keep.unit.stars >= 3) {
            Platform.unlockAchievements('three_star_ace');
            if (def.isMars) {
              Platform.unlockAchievements('mars_three_star');
            }
          }
          merged = true;
          break;
        }
      }
    }
  }

  buyXp() {
    if (this.phase !== 'prep') {
      return;
    }
    if (this.level >= 10) {
      this.toast('已达满级', '编队等级已达最高 Lv.10（满编 10 人口：4前台+6后台）');
      return;
    }
    const cost = Math.max(1, ECON.buyXpCost - (this.globalBuffs.xpRebate || 0));
    if (this.gold < cost) {
      this.toast('星币不足', `购买经验需要 ${cost} 星币`);
      return;
    }
    this.gold -= cost;
    SFX.buy();
    this.gainXp(ECON.buyXpAmount, false);
    this.renderAll();
  }

  gainXp(amount, levelUpDirect = false) {
    if (this.level >= 10) {
      return;
    }
    if (levelUpDirect) {
      this.level = Math.min(10, this.level + 1);
      this.xp = 0;
      SFX.starUp(2);
      this.toast(`⬆️ 编队晋升 Lv.${this.level}`, `最大出战人口提升至 ${this.getMaxDeploy()}！`);
      return;
    }
    this.xp += amount;
    while (this.level < 10 && this.xp >= LEVEL_XP[this.level]) {
      this.xp -= LEVEL_XP[this.level];
      this.level++;
      SFX.starUp(2);
      this.toast(`⬆️ 编队晋升 Lv.${this.level}`, `最大出战人口提升至 ${this.getMaxDeploy()}，高费战机与5费战神概率提高！`);
    }
  }

  handleSlotClick(zone, idx) {
    if (this.phase !== 'prep') {
      return;
    }
    const unit = this.getSlot(zone, idx);

    // 1. Wrench Mode: strip all items from clicked unit
    if (this.wrenchMode) {
      if (unit && unit.items.length > 0) {
        this.items.push(...unit.items);
        unit.items = [];
        this.wrenchMode = false;
        SFX.reroll();
        this.toast('🔧 拆装完成', `${UNIT_MAP[unit.defId].name} 的装备已全部卸回军械库`);
        this.renderAll();
      } else {
        this.wrenchMode = false;
        this.renderAll();
      }
      return;
    }

    // 2. Equip selected inventory item onto clicked unit
    if (this.selectedItemIdx !== null) {
      if (unit) {
        const itemId = this.items[this.selectedItemIdx];
        if (itemId && this.equipItemOnUnit(unit, itemId, false)) {
          this.items.splice(this.selectedItemIdx, 1);
          this.selectedItemIdx = null;
          this.inspectedUnit = unit;
          this.renderAll();
          return;
        }
      }
      this.selectedItemIdx = null;
      this.renderAll();
      return;
    }

    // 3. Move / Swap units
    if (!this.selectedSlot) {
      if (unit) {
        this.selectedSlot = { zone, idx };
        this.inspectedUnit = unit;
        this.renderAll();
      }
      return;
    }

    const src = this.selectedSlot;
    if (src.zone === zone && src.idx === idx) {
      this.selectedSlot = null;
      this.renderAll();
      return;
    }

    const srcUnit = this.getSlot(src.zone, src.idx);
    if (!srcUnit) {
      this.selectedSlot = null;
      this.renderAll();
      return;
    }

    const movingToBoard = (zone === 'front' || zone === 'back') && src.zone === 'bench' && !unit;
    if (movingToBoard && this.getDeployedCount() >= this.getMaxDeploy()) {
      this.toast('出战人口已满', `当前 Lv.${this.level} 最多出战 ${this.getMaxDeploy()} 架，升级或替换已有战机`);
      this.selectedSlot = null;
      this.renderAll();
      return;
    }

    // Strict Unique-Deployment Invariant: at most 1 copy of each fighter across front + back combined!
    const srcIsBoard = src.zone === 'front' || src.zone === 'back';
    const dstIsBoard = zone === 'front' || zone === 'back';
    if (!srcIsBoard && dstIsBoard) {
      const ignoreUid = unit ? unit.uid : null;
      if (this.isDefIdDeployed(srcUnit.defId, ignoreUid)) {
        this.toast('⚠️ 同名战机限上阵 1 架', `场上已部署【${UNIT_MAP[srcUnit.defId].name}】，前台与后台合计同种战机仅可上阵 1 架！`);
        this.selectedSlot = null;
        this.renderAll();
        return;
      }
    } else if (srcIsBoard && !dstIsBoard && unit) {
      if (this.isDefIdDeployed(unit.defId, srcUnit.uid)) {
        this.toast('⚠️ 同名战机限上阵 1 架', `场上已部署【${UNIT_MAP[unit.defId].name}】，前台与后台合计同种战机仅可上阵 1 架！`);
        this.selectedSlot = null;
        this.renderAll();
        return;
      }
    }

    this.setSlot(zone, idx, srcUnit);
    this.setSlot(src.zone, src.idx, unit || null);
    this.selectedSlot = null;
    this.inspectedUnit = srcUnit;
    SFX.buy();
    this.checkSynergyAchievements();
    this.renderAll();
  }

  equipItemOnUnit(unit, itemId, silent = false) {
    const newItem = ALL_ITEMS[itemId];
    if (!newItem) {
      return false;
    }
    // Check 2 Base Items -> Synthesize Advanced Mars Gear!
    if (newItem.tier === 'base') {
      const existingBaseIdx = unit.items.findIndex((id) => ALL_ITEMS[id] && ALL_ITEMS[id].tier === 'base');
      if (existingBaseIdx !== -1) {
        const baseA = unit.items[existingBaseIdx];
        const advId = synthesizeItem(baseA, itemId);
        unit.items.splice(existingBaseIdx, 1, advId);
        if (!silent) {
          SFX.craft();
          const adv = ALL_ITEMS[advId];
          this.toast(`⚙️ 战神装备合成 · ${adv.name}`, adv.desc);
        }
        Platform.unlockAchievements('gear_synthesis');
        this.checkUnitGearAchievements(unit);
        return true;
      }
    }
    if (unit.items.length >= 3) {
      if (silent) {
        this.items.push(itemId);
      } else {
        this.toast('装备槽已满', '每架战机最多穿戴 3 件装备，可用拆装扳手重配');
      }
      return false;
    }
    unit.items.push(itemId);
    this.checkUnitGearAchievements(unit);
    if (!silent) {
      SFX.buy();
    }
    return true;
  }

  checkUnitGearAchievements(unit) {
    if (!unit || !Array.isArray(unit.items)) {
      return;
    }
    const advCnt = unit.items.filter((id) => ADV_ITEMS[id]).length;
    if (advCnt >= 3) {
      Platform.unlockAchievements('gear_collector_3');
    }
  }

  sellSelectedUnit(explicitLoc = null) {
    if (this.phase !== 'prep') {
      return;
    }
    const loc = explicitLoc || this.selectedSlot;
    if (!loc) {
      this.toast('请先选中战机', '点选任意战机后再点出售（或右键快捷出售）');
      return;
    }
    const unit = this.getSlot(loc.zone, loc.idx);
    if (!unit) {
      return;
    }
    if (this.getAllUnitsWithLoc().length <= 1) {
      this.toast('无法出售最后一架战机', '至少保留 1 架战机出击！');
      return;
    }
    const def = UNIT_MAP[unit.defId];
    const refund = unit.stars === 3 ? def.cost * 7 : (unit.stars === 2 ? Math.max(2, def.cost * 3 - 1) : def.cost);
    this.gold += refund;
    if (unit.items.length > 0) {
      this.items.push(...unit.items);
    }
    this.setSlot(loc.zone, loc.idx, null);
    this.selectedSlot = null;
    if (this.inspectedUnit && this.inspectedUnit.uid === unit.uid) {
      this.inspectedUnit = null;
    }
    SFX.coin();
    this.toast(`💰 出售 ${def.name}`, `回收 +${refund} 星币，装备已退回军械库`);
    this.renderAll();
  }

  autoDeployBest() {
    if (this.phase !== 'prep') {
      return;
    }
    const all = this.getAllUnitsWithLoc().map((x) => x.unit);
    this.front = [null, null, null, null];
    this.back = [null, null, null, null, null, null];
    this.bench = new Array(9).fill(null);

    // Score each unit by stars & cost
    all.sort((a, b) => {
      const sa = a.stars * 10 + UNIT_MAP[a.defId].cost + a.items.length * 2;
      const sb = b.stars * 10 + UNIT_MAP[b.defId].cost + b.items.length * 2;
      return sb - sa;
    });

    const cap = this.getMaxDeploy();
    let deployed = 0;
    const deployedDefIds = new Set();
    const leftover = [];

    // Ensure at least 1 frontline unit!
    const frontFirst = all.find((u) => UNIT_MAP[u.defId].prefRow === 'front') || all[0];
    if (frontFirst) {
      this.front[1] = frontFirst;
      deployedDefIds.add(frontFirst.defId);
      deployed++;
    }

    for (const u of all) {
      if (u === frontFirst) {
        continue;
      }
      if (deployed < cap && !deployedDefIds.has(u.defId)) {
        const target = this.findEmptyPreferredSlot(UNIT_MAP[u.defId]);
        if (target) {
          this.setSlot(target.zone, target.idx, u);
          deployedDefIds.add(u.defId);
          deployed++;
          continue;
        }
      }
      leftover.push(u);
    }
    leftover.forEach((u, i) => {
      if (i < 9) {
        this.bench[i] = u;
      }
    });
    this.selectedSlot = null;
    SFX.buy();
    this.checkSynergyAchievements();
    this.renderAll();
  }

  computeSynergies() {
    // Unique unit definitions on board (front + back)
    const deployedDefs = new Set();
    for (const u of [...this.front, ...this.back]) {
      if (u) {
        deployedDefs.add(u.defId);
      }
    }
    const counts = {};
    for (const defId of deployedDefs) {
      const def = UNIT_MAP[defId];
      for (const sId of def.synergies) {
        counts[sId] = (counts[sId] || 0) + 1;
      }
    }
    const active = {};
    const list = [];
    for (const syn of Object.values(SYNERGIES)) {
      const count = counts[syn.id] || 0;
      let level = 0;
      for (let i = 0; i < syn.levels.length; i++) {
        if (count >= syn.levels[i]) {
          level = i + 1;
        }
      }
      if (level > 0) {
        active[syn.id] = { ...syn.bonuses[level - 1], level, count };
      }
      if (count > 0) {
        list.push({ syn, count, level });
      }
    }
    list.sort((a, b) => (b.level - a.level) || (b.count - a.count));
    return { active, list };
  }

  checkSynergyAchievements() {
    const { list } = this.computeSynergies();
    const activeCount = list.filter((x) => x.level > 0).length;
    if (activeCount >= 4) {
      Platform.unlockAchievements('synergy_master');
    }
  }

  grantRandomBaseItem() {
    const keys = Object.keys(BASE_ITEMS);
    const id = keys[Math.floor(Math.random() * keys.length)];
    this.items.push(id);
    return id;
  }

  grantRandomAdvItem() {
    const keys = Object.keys(ADV_ITEMS).filter((k) => k !== 'omni');
    const id = keys[Math.floor(Math.random() * keys.length)];
    this.items.push(id);
    return id;
  }

  grantUnitSafely(defId) {
    const def = UNIT_MAP[defId];
    if (!def) {
      return;
    }
    const unit = this.createUnit(defId, 1);
    const sameStar1 = this.getAllUnitsWithLoc().filter((x) => x.unit.defId === defId && x.unit.stars === 1);
    const emptyBench = this.bench.findIndex((x) => !x);
    const pref = (!this.isDefIdDeployed(defId) && this.getDeployedCount() < this.getMaxDeploy())
      ? this.findEmptyPreferredSlot(def)
      : null;

    if (pref && sameStar1.length < 2) {
      this.setSlot(pref.zone, pref.idx, unit);
    } else if (emptyBench !== -1) {
      this.bench[emptyBench] = unit;
    } else if (sameStar1.length >= 2) {
      this.bench.push(unit);
    } else {
      // Bench & board both full and no merge: convert into full gold refund!
      this.gold += def.cost;
      this.toast(`💰 机库已满折算`, `${def.name} 自动折算为 +${def.cost} 星币`);
      return;
    }
    this.tryMergeUnits(defId);
    if (this.bench.length > 9) {
      this.bench.length = 9;
    }
    if (def.isMars) {
      Platform.unlockAchievements('mars_awakening');
    }
    this.checkSynergyAchievements();
  }

  grantRandomMars() {
    const pool = UNITS.filter((u) => u.isMars);
    const def = pool[Math.floor(Math.random() * pool.length)];
    this.grantUnitSafely(def.id);
    this.toast(`👑 战神空投 · ${def.name}`, '5 费传奇战神已加入机库！');
  }

  handleStageActionClick() {
    if (this.phase !== 'prep') {
      return;
    }
    SFX.unlock();
    const stage = STAGES[this.stageIdx];
    if (stage.type === 'supply') {
      this.openSupplyModal();
      return;
    }
    if (stage.type === 'encounter') {
      this.openEncounterModal();
      return;
    }
    this.activeEncounterTier = null;
    this.startWaveCombat();
  }

  openSupplyModal() {
    const stage = STAGES[this.stageIdx];
    if (this.cachedSupplyStageId !== stage.id || !this.cachedSupplyBundles) {
      this.cachedSupplyStageId = stage.id;
      this.cachedSupplyBundles = generateSupplyBundles(stage.plane, Boolean(stage.isPreBoss));
    }
    document.getElementById('supplyModalTitle').textContent = `📦 ${stage.id} ${stage.name.replace('📦 ', '')} · 三选一`;
    const grid = document.getElementById('supplyGrid');
    grid.innerHTML = '';

    const tierColor = { silver: '#93c5fd', gold: '#ffe08a', prismatic: '#f472b6' };
    for (const pack of this.cachedSupplyBundles) {
      const card = document.createElement('button');
      card.className = `strat-card tier-${pack.tier}`;

      const unitChips = pack.units.map((uId) => {
        const u = UNIT_MAP[uId];
        return `<span class="pack-chip" style="border-color:var(--cost-${u.cost})"><img src="${ASSETS[u.icon]}" /><span>${u.name}</span></span>`;
      }).join('');
      const itemChips = pack.items.map((itId) => {
        const it = ALL_ITEMS[itId];
        return `<span class="pack-chip ${it.tier === 'adv' ? 'adv-gear' : ''}"><img src="${ASSETS[it.icon]}" /><span>${it.name}</span></span>`;
      }).join('');
      const extraChips = [
        pack.gold > 0 ? `<span class="pack-chip gold-chip">🪙 +${pack.gold} 星币</span>` : '',
        pack.freeRolls > 0 ? `<span class="pack-chip">🔄 +${pack.freeRolls} 免费刷</span>` : '',
      ].join('');

      card.innerHTML = `
        <div>
          <div class="strat-tier" style="color:${tierColor[pack.tier]}">📦 ${pack.tag}</div>
          <div class="strat-name" style="margin-top:4px">${pack.name}</div>
          <div class="pack-items-row">${unitChips}${itemChips}${extraChips}</div>
          <div class="strat-desc" style="margin-top:8px">${pack.desc}</div>
        </div>
        <div style="font-size:11.5px;font-weight:900;color:${tierColor[pack.tier]}">点击领取整套打包补给 →</div>
      `;
      card.onclick = () => this.claimSupplyBundle(pack);
      grid.appendChild(card);
    }
    this.showModal('supplyModal');
  }

  claimSupplyBundle(pack) {
    const stage = STAGES[this.stageIdx];
    const interest = this.getCurrentInterest();
    for (const uId of pack.units) {
      this.grantUnitSafely(uId);
    }
    for (const itId of pack.items) {
      this.items.push(itId);
    }
    const gainedGold = stage.baseGold + interest + (pack.gold || 0);
    this.gold += gainedGold;
    this.totalGoldEarned += gainedGold;
    this.freeRerolls += (pack.freeRolls || 0) + this.freeRerollsPerRound;

    this.cachedSupplyBundles = null;
    this.cachedSupplyStageId = null;
    this.suppliesClaimed = (this.suppliesClaimed || 0) + 1;
    if (this.suppliesClaimed >= 3) {
      Platform.unlockAchievements('supply_collector');
    }
    this.stageIdx = Math.min(STAGES.length - 1, this.stageIdx + 1);
    this.gainXp(ECON.passiveXpPerRound, false);
    if (!this.shopLocked) {
      this.rollShop(true);
    }

    SFX.craft();
    this.hideModal('supplyModal');
    this.renderAll();
    this.toast(`📦 补给领取成功 · ${pack.name}`, `含战机与装备打包 + 利息总计 +${gainedGold} 星币，已推进至 ${STAGES[this.stageIdx].id}！`);
  }

  openEncounterModal() {
    const stage = STAGES[this.stageIdx];
    document.getElementById('encounterModalTitle').textContent = `⚔️ ${stage.id} ${stage.name.replace('⚔️ ', '')} · 自选悬赏难度`;
    const grid = document.getElementById('encounterGrid');
    grid.innerHTML = '';

    for (const tier of ENCOUNTER_TIERS) {
      const card = document.createElement('button');
      card.className = `strat-card ${tier.tierClass}`;
      const rewards = [
        `<span class="pack-chip gold-chip">🪙 +${tier.bonusGold} 星币</span>`,
        tier.rewardBase > 0 ? `<span class="pack-chip">⚙️ 简易装 ×${tier.rewardBase}</span>` : '',
        tier.rewardAdv > 0 ? `<span class="pack-chip adv-gear">👑 战神进阶装 ×${tier.rewardAdv}</span>` : '',
        tier.rewardUnitCost > 0 ? `<span class="pack-chip">✈️ ${tier.rewardUnitCost}费+战机</span>` : '',
      ].join('');

      card.innerHTML = `
        <div>
          <div class="strat-tier" style="color:${tier.color}">⚔️ ${tier.badge}</div>
          <div class="strat-name" style="margin-top:4px">${tier.name}</div>
          <div style="font-size:11px;color:#ff99a8;margin-top:4px;font-weight:700">敌舰血量 ×${tier.hpMult} · 敌舰火力 ×${tier.dmgMult}</div>
          <div class="pack-items-row">${rewards}</div>
          <div class="strat-desc" style="margin-top:8px">${tier.desc}</div>
        </div>
        <div style="font-size:11.5px;font-weight:900;color:${tier.color}">选择此难度立即出击 →</div>
      `;
      card.onclick = () => {
        this.activeEncounterTier = tier;
        this.hideModal('encounterModal');
        this.startWaveCombat();
      };
      grid.appendChild(card);
    }
    this.showModal('encounterModal');
  }

  duplicateBestUnit() {
    const all = this.getAllUnitsWithLoc();
    if (all.length === 0) {
      return;
    }
    all.sort((a, b) => (b.unit.stars * 10 + UNIT_MAP[b.unit.defId].cost) - (a.unit.stars * 10 + UNIT_MAP[a.unit.defId].cost));
    const best = all[0].unit;
    const copy = this.createUnit(best.defId, 1);
    const emptyBench = this.bench.findIndex((x) => !x);
    if (emptyBench !== -1) {
      this.bench[emptyBench] = copy;
    } else {
      this.bench.push(copy);
    }
    this.tryMergeUnits(best.defId);
    if (this.bench.length > 9) {
      this.bench.length = 9;
    }
  }

  startWaveCombat() {
    if (this.phase !== 'prep') {
      return;
    }
    SFX.unlock();
    const frontUnits = this.front.filter(Boolean);
    const backUnits = this.back.filter(Boolean);
    if (frontUnits.length === 0 && backUnits.length === 0) {
      this.toast('请先派遣战机', '至少将 1 架战机拖入前台编队！');
      return;
    }
    if (frontUnits.length === 0) {
      // Auto move first backline to front so player always has a ship to fly!
      const idx = this.back.findIndex(Boolean);
      this.front[1] = this.back[idx];
      this.back[idx] = null;
    }

    // Check 50+ gold interest tycoon & full 10-ship squad achievements
    if (this.gold >= 50) {
      Platform.unlockAchievements('interest_tycoon');
    }
    if (this.getDeployedCount() >= 10) {
      Platform.unlockAchievements('full_ten_squad');
    }

    this.selectedSlot = null;
    this.selectedItemIdx = null;
    this.wrenchMode = false;
    this.phase = 'combat';

    this.setCombatView();
    const { active } = this.computeSynergies();
    const stage = STAGES[this.stageIdx];

    this.combat.startBattle({
      stage,
      rank: this.runRank,
      encounterTier: this.activeEncounterTier,
      syns: active,
      globalBuffs: this.globalBuffs,
      env: this.env,
      gold: this.gold,
      frontUnits: this.front.filter(Boolean),
      backUnits: this.back.filter(Boolean),
    });
  }

  onBattleEnd(res) {
    const stage = STAGES[this.stageIdx];
    this.totalKills += res.kills;
    this.lastDpsList = res.dpsList;
    for (const d of res.dpsList) {
      if (!this.totalDamageMap[d.defId]) {
        this.totalDamageMap[d.defId] = { name: d.name, dmg: 0 };
      }
      this.totalDamageMap[d.defId].dmg += d.dmg;
    }

    // Mint gear passive round income
    let mintGold = 0;
    for (const x of this.getAllUnitsWithLoc()) {
      for (const itId of x.unit.items) {
        if (ALL_ITEMS[itId] && ALL_ITEMS[itId].stats.roundGold) {
          mintGold += ALL_ITEMS[itId].stats.roundGold;
        }
      }
    }

    const interest = this.getCurrentInterest();
    let streakBonus = 0;
    let cmdLoss = 0;
    let encExtraGold = 0;
    const encTier = this.activeEncounterTier;
    this.activeEncounterTier = null;

    // Reward stages never punish commander HP even on timeout!
    const effectiveWin = res.won || stage.type === 'reward';

    if (effectiveWin) {
      Platform.unlockAchievements('first_sortie');
      if (stage.type !== 'reward') {
        this.streak = this.streak >= 0 ? this.streak + 1 : 1;
        this.maxWinStreak = Math.max(this.maxWinStreak, this.streak);
        if (this.maxWinStreak >= 5) {
          Platform.unlockAchievements('win_streak_5');
        }
      }
      streakBonus = Math.min(ECON.maxStreakBonusGold, Math.max(0, this.streak - 1)) + (this.streak >= 2 ? (this.env.effect.winStreakGold || 0) : 0);

      // Grant Encounter tier bounty!
      if (stage.type === 'encounter' && encTier) {
        encExtraGold = encTier.bonusGold;
        for (let k = 0; k < encTier.rewardBase; k++) {
          this.grantRandomBaseItem();
        }
        for (let k = 0; k < encTier.rewardAdv; k++) {
          this.grantRandomAdvItem();
        }
        if (encTier.rewardUnitCost > 0) {
          const minC = Math.min(5, encTier.rewardUnitCost + (stage.plane >= 3 ? 1 : 0));
          const pool = UNITS.filter((u) => u.cost >= minC);
          if (pool.length > 0) {
            const pick = pool[Math.floor(Math.random() * pool.length)];
            this.grantUnitSafely(pick.id);
          }
        }
        if (encTier.id === 'high') {
          Platform.unlockAchievements('high_risk_encounter');
        }
      }
      SFX.victory();
    } else {
      this.streak = this.streak <= 0 ? this.streak - 1 : -1;
      streakBonus = Math.min(ECON.maxStreakBonusGold, Math.max(0, Math.abs(this.streak) - 1));
      const baseLoss = stage.type === 'boss'
        ? ECON.defeatCmdLossBase.boss
        : (stage.type === 'encounter' ? ECON.defeatCmdLossBase.encounter : ECON.defeatCmdLossBase.normal);
      const mult = encTier ? encTier.cmdLossMult : 1.0;
      cmdLoss = Math.max(8, Math.round(baseLoss * mult * (0.45 + res.remRatio * 0.55)));
      this.cmdHp = Math.max(0, this.cmdHp - cmdLoss);
      SFX.damage();
    }

    const winGold = effectiveWin ? (ECON.winBaseBonusGold + (this.globalBuffs.winGold || 0)) : 0;
    const roundTotalGold = stage.baseGold + interest + streakBonus + res.goldEarned + mintGold + winGold + encExtraGold;
    this.gold += roundTotalGold;
    this.totalGoldEarned += roundTotalGold;

    // Check defeat!
    if (this.cmdHp <= 0) {
      this.finishRun(false);
      return;
    }

    // Check final victory (cleared 3-10 Boss!)
    if (res.won && this.stageIdx >= STAGES.length - 1) {
      this.finishRun(true);
      return;
    }

    // Grant stage gear reward
    if (effectiveWin || stage.type !== 'boss') {
      if (stage.rewardItem === 'base') {
        this.grantRandomBaseItem();
      } else if (stage.rewardItem === 'base2') {
        this.grantRandomBaseItem();
        this.grantRandomBaseItem();
      } else if (stage.rewardItem === 'adv') {
        this.grantRandomAdvItem();
      }
    }

    // Advance stage (if lost to non-boss we still advance like Currency Wars; retry 3-10 final boss if alive!)
    const prevPlane = stage.plane;
    if (effectiveWin || this.stageIdx < STAGES.length - 1) {
      this.stageIdx = Math.min(STAGES.length - 1, this.stageIdx + 1);
    }
    const nextPlane = STAGES[this.stageIdx].plane;

    // Passive XP per round & refresh free rerolls
    this.gainXp(ECON.passiveXpPerRound, false);
    this.freeRerolls += this.freeRerollsPerRound;
    if (!this.shopLocked) {
      this.rollShop(true);
    }

    this.phase = 'prep';
    this.setPrepView();
    this.renderAll();

    const summaryLine = effectiveWin
      ? `收益 +${roundTotalGold} 星币（基础${stage.baseGold} + 利息${interest}${encExtraGold ? ` + 悬赏${encExtraGold}` : ''} + 拾取${res.goldEarned}）`
      : `指挥官 -${cmdLoss} HP · 连败补偿 +${roundTotalGold} 星币`;
    this.toast(effectiveWin ? `✅ ${stage.id} ${stage.type === 'reward' ? '奖励关满载而归！' : '战斗胜利！'}` : `⚠️ ${stage.id} 航道受挫`, summaryLine);

    if (nextPlane > prevPlane) {
      this.showPlaneTransition(prevPlane, nextPlane);
    } else if (stage.triggerStrategy) {
      this.openStrategyModal();
    }
  }

  openStrategyModal() {
    const avail = STRATEGIES.filter((s) => !this.strategies.includes(s.id));
    const picks = [];
    const copy = [...avail];
    for (let i = 0; i < 3 && copy.length > 0; i++) {
      const r = Math.floor(Math.random() * copy.length);
      picks.push(copy.splice(r, 1)[0]);
    }
    const grid = document.getElementById('strategyGrid');
    grid.innerHTML = '';
    const tierName = { silver: '白银策略', gold: '黄金策略', prismatic: '棱彩终极策略' };
    const tierColor = { silver: '#93c5fd', gold: '#ffe08a', prismatic: '#f472b6' };

    for (const st of picks) {
      const card = document.createElement('button');
      card.className = `strat-card tier-${st.tier}`;
      card.innerHTML = `
        <div>
          <div class="strat-tier" style="color:${tierColor[st.tier]}">✦ ${tierName[st.tier]}</div>
          <div class="strat-name" style="margin-top:4px">${st.name}</div>
          <div class="strat-desc" style="margin-top:8px">${st.desc}</div>
        </div>
        <div style="font-size:11px;font-weight:800;color:${tierColor[st.tier]}">点击选择此策略 →</div>
      `;
      card.onclick = () => {
        st.apply(this);
        this.strategies.push(st.id);
        SFX.craft();
        this.hideModal('strategyModal');
        this.renderAll();
        this.toast(`📊 激活策略 · ${st.name}`, st.desc);
      };
      grid.appendChild(card);
    }
    this.showModal('strategyModal');
  }

  finishRun(won) {
    this.phase = 'settle';
    this.setPrepView();

    const prof = Platform.profile;
    prof.totalRuns = (prof.totalRuns || 0) + 1;
    const oldRankIdx = prof.maxRankIdx || 1;
    let newRankIdx = oldRankIdx;
    let promoMsg = '职级保底机制生效（战败永不掉段）';

    if (won) {
      prof.totalClears = (prof.totalClears || 0) + 1;
      prof.bestHp = Math.max(prof.bestHp || 0, this.cmdHp);
      Platform.unlockAchievements('first_clear');
      if (this.cmdHp >= this.maxCmdHp) {
        Platform.unlockAchievements('perfect_victory');
      }

      // Rank promotion! S-rank jumps +2 tiers below threshold, else +1 tier!
      const step = (this.cmdHp >= ECON.rankJumpHpThreshold && oldRankIdx <= ECON.rankJumpMaxRankIdx) ? 2 : 1;
      newRankIdx = Math.min(RANKS.length, oldRankIdx + step);
      if (newRankIdx > oldRankIdx) {
        prof.maxRankIdx = newRankIdx;
        prof.rankReachedAt = Date.now();
        promoMsg = step >= 2 ? '🔥 S级高血量完美通关 · 连跳 +2 职级！' : '🎉 通关三大星海位面 · 职级成功晋升！';
        SFX.rankUp();
      } else {
        promoMsg = '👑 已登顶全服最高职级 A8 财富造物主·20阶！';
        SFX.rankUp();
      }
    } else if (this.stageIdx >= 10 && oldRankIdx <= 6) {
      // Friendly early progression for A1~A2 players clearing at least Plane 1 (10 stages)
      prof.rankPoints = (prof.rankPoints || 0) + (this.stageIdx >= 20 ? 2 : 1);
      if (prof.rankPoints >= 2) {
        prof.rankPoints = 0;
        newRankIdx = Math.min(RANKS.length, oldRankIdx + 1);
        prof.maxRankIdx = newRankIdx;
        prof.rankReachedAt = Date.now();
        promoMsg = '✨ 累计位面功勋达标 · 职级晋升 +1！';
        SFX.rankUp();
      } else {
        promoMsg = '已累积 1/2 位面功勋（战败永不掉段，下局继续冲分！）';
      }
    }

    // Rank milestone achievements
    if (prof.maxRankIdx >= 13) { Platform.unlockAchievements('rank_purple_gold'); }
    if (prof.maxRankIdx >= 19) { Platform.unlockAchievements('rank_emperor'); }
    if (prof.maxRankIdx >= 22) { Platform.unlockAchievements('rank_creator'); }

    // Find MVP fighter
    let mvpName = '雷霆编队';
    let bestDmg = 0;
    for (const v of Object.values(this.totalDamageMap)) {
      if (v.dmg > bestDmg) {
        bestDmg = v.dmg;
        mvpName = v.name;
      }
    }

    // Save Cloud Progress & Submit Strict Rank Score to Qingzhou Leaderboard!
    const note = won ? `剩血${this.cmdHp} · MVP:${mvpName}` : `止步${STAGES[this.stageIdx].id}`;
    Platform.saveProgress();
    const submitted = Platform.submitRankScore(note);
    this.refreshProfileDisplays();

    // Render Settlement Modal
    const oldR = getRankByIdx(oldRankIdx);
    const newR = getRankByIdx(prof.maxRankIdx);
    const banner = document.getElementById('settleBanner');
    banner.className = `settle-banner ${won ? 'win' : 'lose'}`;
    document.getElementById('settleTitle').textContent = won ? '🏆 三大位面全通 · 星海制霸！' : '💥 舰队撤离 · 货币结算';
    document.getElementById('settleSub').textContent = won
      ? `成功击败摩根虚空主宰，MVP 核心输出：${mvpName}！`
      : `止步 ${STAGES[this.stageIdx].id} ${STAGES[this.stageIdx].name}，总结羁绊与利息策略再战！`;

    document.getElementById('settlePromoTag').textContent = promoMsg;
    document.getElementById('settleRankTransition').textContent = newRankIdx > oldRankIdx
      ? `${oldR.title}  ➜  ${newR.title}`
      : `${newR.title}（榜分 ${submitted.score}）`;
    document.getElementById('settleCloudNote').textContent =
      `已保存云端进度并上报排行榜（当前段位：${newR.title} · 同段位先达者排名更高）`;

    document.getElementById('settleStats').innerHTML = `
      <div class="s-stat"><div class="sl">剩余指挥官HP</div><div class="sv">${this.cmdHp}</div></div>
      <div class="s-stat"><div class="sl">最高连胜</div><div class="sv">${this.maxWinStreak} 连胜</div></div>
      <div class="s-stat"><div class="sl">累计收益</div><div class="sv">${this.totalGoldEarned} 币</div></div>
      <div class="s-stat"><div class="sl">击毁敌舰</div><div class="sv">${this.totalKills}</div></div>
    `;
    this.showModal('settleModal');
  }

  // ==================== VIEW & RENDERING ====================

  showPlaneTransition(fromPlane, toPlane) {
    const prevInfo = PLANE_DIFF[fromPlane] || PLANE_DIFF[1];
    const nextInfo = PLANE_DIFF[toPlane] || PLANE_DIFF[2];
    const el = document.getElementById('planeCutscene');
    el.style.backgroundImage = `url(${ASSETS[nextInfo.bg]})`;
    document.getElementById('csClearedBadge').textContent = `✓ ${prevInfo.name} 已征服`;
    document.getElementById('csNextTitle').textContent = nextInfo.name;
    document.getElementById('csBossImg').src = ASSETS[nextInfo.bossSprite];
    document.getElementById('csDiffCard').innerHTML = `
      <div style="font-weight:900;color:var(--gold);margin-bottom:3px">⚠️ 下一阶段难度全面升级！</div>
      <div>敌舰血量倍率：<b>×${nextInfo.hpMult.toFixed(2)}</b> ｜ 敌舰火力：<b>×${nextInfo.dmgMult.toFixed(2)}</b> ｜ 弹幕射速：<b>×${nextInfo.rateMult.toFixed(2)}</b></div>
      <div style="color:var(--primary-bright);margin-top:3px">本阶段终极首领：<b>${nextInfo.bossName}</b> · 补给与悬赏掉落全面升级！</div>
    `;
    SFX.warpTransition();
    if (toPlane >= 3) {
      Platform.unlockAchievements('plane_three_arrival');
    }
    el.classList.add('show');
    if (this.cutsceneTimer) {
      clearTimeout(this.cutsceneTimer);
    }
    this.cutsceneTimer = setTimeout(() => this.hidePlaneTransition(), 4200);
  }

  hidePlaneTransition() {
    if (this.cutsceneTimer) {
      clearTimeout(this.cutsceneTimer);
      this.cutsceneTimer = null;
    }
    document.getElementById('planeCutscene').classList.remove('show');
  }

  setPrepView() {
    document.getElementById('prepView').style.display = 'flex';
    document.getElementById('combatView').classList.remove('active');
    document.getElementById('shopDock').classList.remove('hidden-in-combat');
    document.getElementById('rightPanelTitle').textContent = '🔍 战机情报与推荐装备';
    document.getElementById('rightPanelSub').textContent = '攻略＞战机＞次选';
  }

  setCombatView() {
    document.getElementById('prepView').style.display = 'none';
    document.getElementById('combatView').classList.add('active');
    document.getElementById('shopDock').classList.add('hidden-in-combat');
    document.getElementById('rightPanelTitle').textContent = '📊 实时 DPS 统计';
    document.getElementById('rightPanelSub').textContent = '全编队输出排行';
  }

  renderAll() {
    this.renderTopBar();
    this.renderScout();
    this.renderBoard();
    this.renderSynergies();
    this.renderEquipment();
    this.renderShop();
    this.renderInspector();
  }

  renderTopBar() {
    const stage = STAGES[this.stageIdx];
    const rank = getRankByIdx(Platform.profile.maxRankIdx);
    document.getElementById('topRankText').textContent = rank.title;
    document.getElementById('topRankText').style.color = rank.color;
    document.getElementById('topStageId').textContent = stage.id;
    document.getElementById('topStageName').textContent = stage.name;
    document.getElementById('topEnvName').textContent = this.env.name;
    document.getElementById('topHp').textContent = `${this.cmdHp}/${this.maxCmdHp}`;
    document.getElementById('topGold').textContent = this.gold;
    document.getElementById('topInterest').textContent = `+${this.getCurrentInterest()}息`;

    const stEl = document.getElementById('topStreak');
    if (this.streak >= 2) {
      stEl.className = 'streak-box';
      stEl.textContent = `🔥 ${this.streak}连胜`;
    } else if (this.streak <= -2) {
      stEl.className = 'streak-box loss';
      stEl.textContent = `💧 ${Math.abs(this.streak)}连败补`;
    } else {
      stEl.className = 'streak-box';
      stEl.textContent = `⚡ ${stage.plane}位面`;
    }

    const guideBtn = document.getElementById('btnGuide');
    const guideTxt = document.getElementById('topGuideText');
    if (this.activeGuideId) {
      const g = GUIDE_COMPS.find((c) => c.id === this.activeGuideId);
      guideBtn.className = 'guide-pill tracking';
      guideTxt.textContent = g ? `⭐ ${g.name.slice(0, 6)}` : '⭐ 攻略追踪中';
    } else {
      guideBtn.className = 'guide-pill';
      guideTxt.textContent = '攻略推荐';
    }
  }

  renderScout() {
    const stage = STAGES[this.stageIdx];
    const planeDiff = PLANE_DIFF[stage.plane] || PLANE_DIFF[1];
    const prep = document.getElementById('prepView');
    prep.style.backgroundImage = `url(${ASSETS[stage.bg]})`;

    // Render 10-Stage Plane Roadmap Strip!
    const roadmap = document.getElementById('planeRoadmap');
    const planeStages = STAGES.filter((s) => s.plane === stage.plane);
    const typeMeta = {
      normal: { ic: '🛸', lbl: '常规' },
      reward: { ic: '🎁', lbl: '奖励' },
      supply: { ic: '📦', lbl: '补给' },
      encounter: { ic: '⚔️', lbl: '遭遇' },
      boss: { ic: '👑', lbl: '首领' },
    };
    roadmap.innerHTML = planeStages.map((s) => {
      const sGlobalIdx = STAGES.indexOf(s);
      const isDone = sGlobalIdx < this.stageIdx;
      const isCur = sGlobalIdx === this.stageIdx;
      const m = typeMeta[s.type] || typeMeta.normal;
      const ic = isDone ? '✓' : (s.triggerStrategy ? '📊' : m.ic);
      const lbl = s.triggerStrategy ? '策略' : m.lbl;
      return `
        <div class="rm-node type-${s.type} ${isDone ? 'done' : ''} ${isCur ? 'current' : ''}" title="${s.id} ${s.name}：${s.affix}">
          <span class="rm-ic">${ic}</span>
          <span class="rm-lbl">${s.step}${lbl}</span>
        </div>
      `;
    }).join('');

    const badge = document.getElementById('scoutBadge');
    badge.className = `scout-badge ${stage.type}`;
    const badgeLabels = {
      boss: '👑首领',
      reward: '🎁奖励',
      supply: '📦补给',
      encounter: '⚔️遭遇',
      normal: stage.triggerStrategy ? '📊策略' : '🛸常规',
    };
    badge.textContent = badgeLabels[stage.type] || '🛸常规';
    const totalMult = (this.runRank.hpMult * planeDiff.hpMult).toFixed(2);
    document.getElementById('scoutTitle').textContent = `${stage.id} ${stage.name.replace(/^[🎁📦⚔️👑]\s*/, '')}`;
    document.getElementById('scoutAffix').textContent = stage.type === 'supply'
      ? stage.affix
      : `综合难度 ×${totalMult}（段位×${this.runRank.hpMult} · 位面×${planeDiff.hpMult}）`;

    const icons = document.getElementById('scoutIcons');
    icons.innerHTML = '';
    if (stage.type === 'supply') {
      icons.innerHTML = '<span style="font-size:10px;font-weight:800;color:var(--cyan)">📦3选1</span>';
    } else {
      const shown = new Set();
      if (stage.boss) {
        shown.add(stage.boss.sprite);
      }
      for (const g of stage.enemies) {
        shown.add(g.sprite);
      }
      for (const spKey of shown) {
        const img = document.createElement('img');
        img.src = ASSETS[spKey];
        icons.appendChild(img);
      }
    }

    // Dynamic Primary Action Button label!
    const btnStart = document.getElementById('btnStartWave');
    if (stage.type === 'supply') {
      btnStart.textContent = '📦 开启补给';
    } else if (stage.type === 'encounter') {
      btnStart.textContent = '⚔️ 遭遇难度';
    } else if (stage.type === 'reward') {
      btnStart.textContent = '🎁 出击奖励关';
    } else if (stage.type === 'boss') {
      btnStart.textContent = '👑 决战首领';
    } else {
      btnStart.textContent = '🚀 出击迎战';
    }
  }

  renderBoard() {
    const renderZone = (elId, zone, arr, emptyText) => {
      const host = document.getElementById(elId);
      host.innerHTML = '';
      arr.forEach((unit, idx) => {
        const slot = document.createElement('div');
        const isSel = this.selectedSlot && this.selectedSlot.zone === zone && this.selectedSlot.idx === idx;
        let canPlaceHere = false;
        if (this.selectedSlot && !unit) {
          const selUnit = this.getSlot(this.selectedSlot.zone, this.selectedSlot.idx);
          const dstIsBoard = zone === 'front' || zone === 'back';
          const srcIsBench = this.selectedSlot.zone === 'bench';
          if (selUnit && srcIsBench && dstIsBoard) {
            canPlaceHere = !this.isDefIdDeployed(selUnit.defId) && this.getDeployedCount() < this.getMaxDeploy();
          } else {
            canPlaceHere = true;
          }
        }
        const isHint = canPlaceHere || (this.selectedItemIdx !== null && unit);
        let cls = 'unit-slot';
        if (unit) {
          const def = UNIT_MAP[unit.defId];
          cls += ` occupied cost-${def.cost}`;
        }
        if (isSel) { cls += ' selected'; }
        if (isHint) { cls += ' target-hint'; }
        slot.className = cls;

        if (unit) {
          const def = UNIT_MAP[unit.defId];
          const empowered = (zone === 'front' || zone === 'back') && def.prefRow === zone;
          const itemsHtml = unit.items.map((id) => `<img src="${ASSETS[ALL_ITEMS[id].icon]}" title="${ALL_ITEMS[id].name}" />`).join('');

          // Live A+B Synthesis Preview overlay when player selected a base item in Armory!
          let craftOverlay = '';
          if (this.selectedItemIdx !== null && this.items[this.selectedItemIdx]) {
            const selId = this.items[this.selectedItemIdx];
            const selItem = ALL_ITEMS[selId];
            if (selItem && selItem.tier === 'base') {
              const existBaseId = unit.items.find((id) => ALL_ITEMS[id] && ALL_ITEMS[id].tier === 'base');
              if (existBaseId) {
                const advId = synthesizeItem(existBaseId, selId);
                const adv = ADV_ITEMS[advId];
                craftOverlay = `
                  <div class="slot-craft-hint" title="点击立即合成：${BASE_ITEMS[existBaseId].name} + ${selItem.name} = ${adv.name}">
                    <img src="${ASSETS[adv.icon]}" />
                    <span>⚡合:${adv.name}</span>
                  </div>
                `;
              }
            }
          }

          slot.innerHTML = `
            <span class="slot-stars ${unit.stars >= 3 ? 's3' : ''}">${'★'.repeat(unit.stars)}</span>
            ${empowered ? '<span class="slot-empower">赋能</span>' : ''}
            <img class="slot-sprite" src="${ASSETS[def.sprite]}" alt="${def.name}" />
            <div class="slot-items">${itemsHtml}</div>
            <div class="slot-name">${def.name}</div>
            ${craftOverlay}
          `;
        } else {
          slot.innerHTML = `<span class="slot-empty-label">${emptyText}</span>`;
        }

        slot.onclick = () => this.handleSlotClick(zone, idx);
        slot.ondblclick = () => {
          if (zone === 'bench' && unit) {
            if (this.isDefIdDeployed(unit.defId)) {
              this.toast('⚠️ 同名战机限上阵 1 架', `场上已部署【${UNIT_MAP[unit.defId].name}】，前台与后台合计仅可上阵 1 架！`);
              return;
            }
            if (this.getDeployedCount() < this.getMaxDeploy()) {
              const target = this.findEmptyPreferredSlot(UNIT_MAP[unit.defId]);
              if (target) {
                this.setSlot(target.zone, target.idx, unit);
                this.bench[idx] = null;
                this.selectedSlot = null;
                SFX.buy();
                this.checkSynergyAchievements();
                this.renderAll();
              }
            }
          }
        };
        slot.oncontextmenu = (e) => {
          e.preventDefault();
          if (unit) {
            this.sellSelectedUnit({ zone, idx });
          }
        };
        host.appendChild(slot);
      });
    };

    renderZone('frontSlots', 'front', this.front, '前台');
    renderZone('backSlots', 'back', this.back, '后台');
    renderZone('benchSlots', 'bench', this.bench, '备');

    document.getElementById('deployCount').textContent = `${this.getDeployedCount()}/${this.getMaxDeploy()}`;
    const power = [...this.front, ...this.back].filter(Boolean).reduce((s, u) => {
      const def = UNIT_MAP[u.defId];
      const mult = u.stars === 3 ? 3.1 : (u.stars === 2 ? 1.8 : 1);
      return s + Math.round((def.atk * def.rate * 4 + def.hp) * mult * (1 + u.items.length * 0.25));
    }, 0);
    document.getElementById('powerEstimate').textContent = `战力 ${power}`;
  }

  renderSynergies() {
    const { list } = this.computeSynergies();
    const countMap = Object.fromEntries(list.map((x) => [x.syn.id, x]));
    const activeCount = list.filter((x) => x.level > 0).length;
    document.getElementById('synActiveCount').textContent = `${activeCount} 激活`;

    const allSyns = Object.values(SYNERGIES).map((syn) => {
      const hit = countMap[syn.id];
      return {
        syn,
        count: hit ? hit.count : 0,
        level: hit ? hit.level : 0,
        tracked: this.trackedSynergies.has(syn.id),
      };
    });
    allSyns.sort((a, b) =>
      (b.level - a.level)
      || ((b.tracked ? 1 : 0) - (a.tracked ? 1 : 0))
      || (b.count - a.count)
    );

    const host = document.getElementById('synList');
    host.innerHTML = '';
    for (const { syn, count, level, tracked } of allSyns) {
      const div = document.createElement('div');
      let cls = 'syn-item';
      if (level >= syn.levels.length) { cls += ' gold-tier'; }
      else if (level > 0) { cls += ' active'; }
      if (tracked) { cls += ' tracked'; }
      div.className = cls;
      if (count === 0 && !tracked) { div.style.opacity = '0.58'; }
      const stepsHtml = syn.levels.map((lv) => `<span class="${count >= lv ? 'lit' : ''}">${lv}</span>`).join('/');
      div.innerHTML = `
        <span class="syn-dot" style="background:${syn.color}"></span>
        <span class="syn-name">${syn.name}${tracked ? '<span class="syn-track-bell" title="已开启商店刷牌提示">🔔</span>' : ''}</span>
        <span class="syn-steps">${count} (${stepsHtml})</span>
      `;
      div.title = '点击查看该羁绊全部战机并开启/关闭刷牌提示';
      div.onclick = () => this.openSynergyModal(syn.id);
      host.appendChild(div);
    }
  }

  getActiveGuideRecommendedGearSets() {
    const advSet = new Set();
    const baseSet = new Set();
    const itemToUnits = {};
    if (!this.activeGuideId) {
      return { advSet, baseSet, itemToUnits };
    }
    const guide = GUIDE_COMPS.find((c) => c.id === this.activeGuideId);
    if (!guide) {
      return { advSet, baseSet, itemToUnits };
    }
    for (const rec of guide.gearRecs) {
      const uName = UNIT_MAP[rec.unitId]?.name || '';
      for (const advId of rec.items) {
        advSet.add(advId);
        if (!itemToUnits[advId]) { itemToUnits[advId] = []; }
        itemToUnits[advId].push(`${uName}➜${ADV_ITEMS[advId].name}`);
        const adv = ADV_ITEMS[advId];
        if (adv && adv.recipe && adv.recipe[0] !== 'any') {
          for (const bId of adv.recipe) {
            baseSet.add(bId);
            if (!itemToUnits[bId]) { itemToUnits[bId] = []; }
            const partnerId = adv.recipe[0] === bId ? adv.recipe[1] : adv.recipe[0];
            itemToUnits[bId].push(`+${BASE_ITEMS[partnerId].name}➜${adv.name}(${uName})`);
          }
        }
      }
    }
    return { advSet, baseSet, itemToUnits };
  }

  renderEquipment() {
    const grid = document.getElementById('equipGrid');
    grid.innerHTML = '';
    const { advSet, baseSet, itemToUnits } = this.getActiveGuideRecommendedGearSets();
    const slotsCount = Math.max(8, this.items.length);
    for (let i = 0; i < slotsCount; i++) {
      const id = this.items[i];
      const cell = document.createElement('div');
      cell.className = 'equip-slot';
      if (id && ALL_ITEMS[id]) {
        const it = ALL_ITEMS[id];
        if (it.tier === 'adv') { cell.classList.add('adv'); }
        if (this.selectedItemIdx === i) { cell.classList.add('selected'); }
        const isRec = advSet.has(id) || baseSet.has(id);
        cell.innerHTML = `
          <img src="${ASSETS[it.icon]}" alt="${it.name}" title="${it.name}：${it.desc}" />
          ${isRec ? '<span class="equip-rec-tag" title="当前攻略推荐装备">⭐推</span>' : ''}
        `;
        cell.onclick = () => {
          this.wrenchMode = false;
          this.selectedSlot = null;
          this.selectedItemIdx = this.selectedItemIdx === i ? null : i;
          this.renderEquipment();
          this.renderBoard();
        };
      }
      grid.appendChild(cell);
    }

    const wrenchBtn = document.getElementById('btnWrench');
    wrenchBtn.className = `wrench-btn ${this.wrenchMode ? 'selected' : ''}`;

    const tip = document.getElementById('equipTip');
    const inlineHost = document.getElementById('equipInlineRecipes');
    inlineHost.innerHTML = '';

    if (this.wrenchMode) {
      tip.innerHTML = '<b style="color:var(--gold)">🔧 拆装模式：</b>点击任意已穿戴装备的战机，免费卸下全部装备！';
    } else if (this.selectedItemIdx !== null && this.items[this.selectedItemIdx]) {
      const selId = this.items[this.selectedItemIdx];
      const it = ALL_ITEMS[selId];
      const recHints = itemToUnits[selId] ? Array.from(new Set(itemToUnits[selId])).slice(0, 2).join('；') : '';
      tip.innerHTML = `<b style="color:var(--gold)">${it.name}</b>：${it.desc}${recHints ? `<div style="color:#86efac;margin-top:2px">⭐攻略建议：${recHints}</div>` : ''}`;
      if (it.tier === 'base') {
        const recipes = getRecipesForBaseItem(selId).filter((r) => r.isDedicated);
        const ownedBaseSet = new Set(this.items.filter((x, idx) => idx !== this.selectedItemIdx && BASE_ITEMS[x]));
        for (const x of this.getAllUnitsWithLoc()) {
          for (const eq of x.unit.items) {
            if (BASE_ITEMS[eq]) { ownedBaseSet.add(eq); }
          }
        }
        inlineHost.innerHTML = recipes.map((r) => {
          const ready = ownedBaseSet.has(r.otherId);
          return `
            <div class="inline-rec-row" style="${ready ? 'border-color:#4ade80;background:rgba(74,222,128,0.12)' : ''}" title="${it.name} + ${r.other.name} = ${r.adv.name}（${r.adv.desc}）">
              <span>+</span>
              <img src="${ASSETS[r.other.icon]}" />
              <span style="color:var(--muted)">${r.other.name.slice(0, 4)}</span>
              <span style="color:var(--primary)">➜</span>
              <img src="${ASSETS[r.adv.icon]}" />
              <b>${r.adv.name}</b>
              ${ready ? '<span style="color:#4ade80;margin-left:auto;font-weight:900">可合</span>' : ''}
            </div>
          `;
        }).join('');
      }
    } else {
      tip.textContent = '点击装备查看 A+B 合成路径与穿戴；点「合成表」看全图鉴！';
    }
  }

  renderShop() {
    const need = LEVEL_XP[this.level] || 999;
    document.getElementById('shopLevel').textContent = `Lv.${this.level}`;
    document.getElementById('shopXpText').textContent = this.level >= 10 ? 'MAX' : `${this.xp}/${need}`;
    document.getElementById('shopXpFill').style.width = this.level >= 10 ? '100%' : `${Math.min(100, (this.xp / need) * 100)}%`;

    const odds = this.getShopOdds();
    const colors = ['var(--cost-1)', 'var(--cost-2)', 'var(--cost-3)', 'var(--cost-4)', 'var(--cost-5)'];
    document.getElementById('shopOdds').innerHTML = odds.map((p, i) => `<span style="color:${colors[i]}">${i + 1}费${p}%</span>`).join('');

    const xpCost = Math.max(1, ECON.buyXpCost - (this.globalBuffs.xpRebate || 0));
    const btnXp = document.getElementById('btnBuyXp');
    btnXp.textContent = this.level >= 10 ? '✨ 满编Lv.10' : `⬆️ 升级经验 (${xpCost}币) [F]`;
    btnXp.disabled = this.level >= 10 || this.gold < xpCost;

    document.getElementById('rerollCostTxt').textContent = this.freeRerolls > 0 ? `免费刷新 ×${this.freeRerolls}` : `消耗 ${ECON.rerollCost} 星币`;
    document.getElementById('btnReroll').disabled = this.freeRerolls <= 0 && this.gold < ECON.rerollCost;

    const lockBtn = document.getElementById('btnLockShop');
    lockBtn.className = `mini-ctrl-btn ${this.shopLocked ? 'locked' : ''}`;
    lockBtn.textContent = this.shopLocked ? '🔒 已锁' : '🔓 锁定';

    const sellBtn = document.getElementById('btnSellUnit');
    sellBtn.className = `mini-ctrl-btn ${this.selectedSlot ? 'sell-active' : ''}`;

    const owned1 = {};
    const owned2 = {};
    for (const x of this.getAllUnitsWithLoc()) {
      if (x.unit.stars === 1) { owned1[x.unit.defId] = (owned1[x.unit.defId] || 0) + 1; }
      if (x.unit.stars === 2) { owned2[x.unit.defId] = (owned2[x.unit.defId] || 0) + 1; }
    }

    const activeGuide = this.activeGuideId ? GUIDE_COMPS.find((c) => c.id === this.activeGuideId) : null;
    const guideAllUnits = activeGuide ? new Set([...activeGuide.frontUnits, ...activeGuide.backUnits]) : null;
    const guideCarries = activeGuide ? new Set(activeGuide.carries) : null;

    const host = document.getElementById('shopCards');
    host.innerHTML = '';
    this.shop.forEach((offer, idx) => {
      const def = UNIT_MAP[offer.defId];
      const card = document.createElement('div');
      const hasCopy = (owned1[def.id] || 0) >= 1 || (owned2[def.id] || 0) >= 1;
      const starPlan = !offer.sold ? this.getShopInstantStarUpInfo(def.id) : null;

      const matchedSyns = !offer.sold ? def.synergies.filter((s) => this.trackedSynergies.has(s)) : [];
      const isGuideCarry = !offer.sold && guideCarries && guideCarries.has(def.id);
      const isGuideUnit = !offer.sold && guideAllUnits && guideAllUnits.has(def.id);

      let extraCls = '';
      if ((hasCopy || (starPlan && starPlan.affordable)) && !offer.sold) { extraCls += ' pair-glow'; }
      if (matchedSyns.length > 0) { extraCls += ' syn-tracked'; }
      if (isGuideCarry) { extraCls += ' guide-carry'; }
      else if (isGuideUnit) { extraCls += ' guide-tracked'; }

      const hintChips = [];
      if (isGuideCarry) {
        hintChips.push('<span class="hint-chip carry">👑 攻略主C</span>');
      } else if (isGuideUnit) {
        hintChips.push('<span class="hint-chip guide">⭐ 攻略阵容</span>');
      }
      if (matchedSyns.length > 0) {
        hintChips.push(`<span class="hint-chip syn">🔔 ${SYNERGIES[matchedSyns[0]].name}</span>`);
      }

      let upgradeBadgeHtml = '';
      if (starPlan) {
        if (starPlan.affordable) {
          const lbl = starPlan.count > 1
            ? `⚡${starPlan.count}张升${starPlan.targetStars}★`
            : `⚡直升${starPlan.targetStars}★`;
          upgradeBadgeHtml = `<span class="sc-upgrade-badge" title="点击直接买齐 ${starPlan.count} 张（${starPlan.totalCost}币）立即升至 ${starPlan.targetStars}★！">${lbl}</span>`;
        } else {
          upgradeBadgeHtml = `<span class="sc-upgrade-badge" style="background:rgba(147,155,184,0.85);color:#11131c" title="卡池齐备但星币不足（需 ${starPlan.totalCost} 币升 ${starPlan.targetStars}★）">需${starPlan.totalCost}币升星</span>`;
        }
      }

      card.className = `shop-card c${def.cost} ${offer.sold ? 'sold' : ''}${extraCls}`;
      const synPills = def.synergies.map((s) => `<span class="sc-syn-pill">${SYNERGIES[s].name}</span>`).join('');
      card.innerHTML = `
        ${hintChips.length > 0 ? `<div class="sc-hint-strip">${hintChips.join('')}</div>` : ''}
        <span class="sc-cost">🪙${def.cost}</span>
        ${upgradeBadgeHtml}
        <div class="sc-top" style="${hintChips.length > 0 ? 'margin-top:13px' : ''}">
          <img class="sc-img" src="${ASSETS[def.icon]}" alt="${def.name}" />
          <div class="sc-meta">
            <div class="sc-name" style="color:${def.cost === 5 ? 'var(--gold)' : '#fff'}">${def.name}</div>
            <div class="sc-row-tag ${def.prefRow === 'back' ? 'back' : ''}">${def.prefRow === 'front' ? '✈️ 推荐前台' : '🛰️ 推荐后台'}</div>
          </div>
        </div>
        <div class="sc-syns">${synPills}</div>
      `;
      card.onclick = () => this.buyShopSlot(idx);
      host.appendChild(card);
    });
  }

  // ==================== 2-ROW RECOMMENDED GEAR & ONE-CLICK CRAFT ====================
  isUnitDeployed(unit) {
    if (!unit) {
      return false;
    }
    return this.front.some((u) => u && u.uid === unit.uid)
      || this.back.some((u) => u && u.uid === unit.uid);
  }

  canCraftAdvGear(advId, unit) {
    const adv = ADV_ITEMS[advId];
    if (!adv || !adv.recipe || adv.recipe[0] === 'any') {
      return false;
    }
    const [aId, bId] = adv.recipe;
    const pool = [...this.items];
    if (unit && Array.isArray(unit.items)) {
      pool.push(...unit.items);
    }
    if (aId === bId) {
      return pool.filter((x) => x === aId).length >= 2;
    }
    return pool.includes(aId) && pool.includes(bId);
  }

  craftRecommendedGear(advId, unit) {
    if (this.phase !== 'prep') {
      return;
    }
    const adv = ADV_ITEMS[advId];
    if (!adv || !this.canCraftAdvGear(advId, unit)) {
      this.toast('散件不足', '当前装备库与该战机缺少合成所需散件');
      return;
    }
    const [aId, bId] = adv.recipe;
    const consumeOne = (targetId) => {
      // Prefer consuming base component from unit first (if present), else from Armory
      if (unit && Array.isArray(unit.items)) {
        const ui = unit.items.indexOf(targetId);
        if (ui !== -1) {
          unit.items.splice(ui, 1);
          return true;
        }
      }
      const ii = this.items.indexOf(targetId);
      if (ii !== -1) {
        this.items.splice(ii, 1);
        return true;
      }
      return false;
    };

    consumeOne(aId);
    consumeOne(bId);
    SFX.craft();
    Platform.unlockAchievements('gear_synthesis');

    const deployed = this.isUnitDeployed(unit);
    if (deployed && unit && unit.items.length < 3) {
      unit.items.push(advId);
      this.checkUnitGearAchievements(unit);
      this.toast(`⚡ 一键合成并穿戴 · ${adv.name}`, `已直接装备至上阵战机【${UNIT_MAP[unit.defId].name}】！`);
    } else {
      this.items.push(advId);
      const reason = deployed ? '战机装备槽已满' : '战机当前未上阵';
      this.toast(`⚡ 一键合成存入军械库 · ${adv.name}`, `${reason}，已放入军械库供随时穿戴！`);
    }

    this.selectedItemIdx = null;
    this.renderAll();
  }

  getUnitRecommendedGearRows(defId) {
    const def = UNIT_MAP[defId];
    if (!def) {
      return { row1: { label: '', isGuide: false, items: [] }, row2: { label: '', isGuide: false, items: [] } };
    }
    // Priority: 1. 攻略推荐装备 -> 2. 战机推荐装备 -> 3. 次选推荐装备
    let guideItems = [];
    if (this.activeGuideId) {
      const g = GUIDE_COMPS.find((c) => c.id === this.activeGuideId);
      const hit = g && g.gearRecs.find((r) => r.unitId === defId);
      if (hit && hit.items.length > 0) {
        guideItems = [...hit.items];
      }
    }
    const unitRecs = [...(def.recGear || [])];
    const unitAlts = [...(def.altGear || [])];

    if (guideItems.length > 0) {
      // Row 1: Guide Recommended (fill up to 3 with unitRecs if guide has < 3)
      const r1 = [];
      for (const id of [...guideItems, ...unitRecs]) {
        if (!r1.includes(id) && r1.length < 3) {
          r1.push(id);
        }
      }
      // Row 2: Remaining unitRecs then unitAlts
      const r2 = [];
      for (const id of [...unitRecs, ...unitAlts]) {
        if (!r1.includes(id) && !r2.includes(id) && r2.length < 3) {
          r2.push(id);
        }
      }
      return {
        row1: { label: '⭐ 攻略推荐神装', isGuide: true, items: r1 },
        row2: { label: '🔥 战机 / 次选推荐', isGuide: false, items: r2 },
      };
    }

    // No guide rec for this unit -> Row 1: 战机推荐装备, Row 2: 次选推荐装备
    const r1 = unitRecs.slice(0, 3);
    const r2 = unitAlts.filter((id) => !r1.includes(id)).slice(0, 3);
    return {
      row1: { label: '🔥 战机推荐装备', isGuide: false, items: r1 },
      row2: { label: '💡 次选推荐装备', isGuide: false, items: r2 },
    };
  }

  renderInspector() {
    if (this.phase === 'combat') {
      return;
    }
    const body = document.getElementById('rightPanelBody');
    let unit = this.inspectedUnit;
    // Keep inspectedUnit fresh if it's still owned; otherwise auto-pick first deployed unit!
    if (unit && !this.getAllUnitsWithLoc().some((x) => x.unit.uid === unit.uid)) {
      unit = this.front.find(Boolean) || this.back.find(Boolean) || this.bench.find(Boolean) || null;
      this.inspectedUnit = unit;
    }
    if (!unit) {
      unit = this.front.find(Boolean) || this.back.find(Boolean) || this.bench.find(Boolean) || null;
      this.inspectedUnit = unit;
    }

    if (!unit) {
      body.innerHTML = `<div class="skill-box">点击任意战机查看两行推荐装备与一键合成按钮！</div>`;
      return;
    }

    const def = UNIT_MAP[unit.defId];
    const deployed = this.isUnitDeployed(unit);
    const mult = unit.stars === 3 ? 3.1 : (unit.stars === 2 ? 1.78 : 1.0);
    const rows = this.getUnitRecommendedGearRows(unit.defId);

    const renderGearRow = (rowObj) => {
      const chipsHtml = rowObj.items.map((advId) => {
        const adv = ADV_ITEMS[advId];
        const craftable = this.canCraftAdvGear(advId, unit);
        const [aId, bId] = adv.recipe;
        const subHtml = aId !== 'any'
          ? `<img src="${ASSETS[BASE_ITEMS[aId].icon]}" title="${BASE_ITEMS[aId].name}" />+<img src="${ASSETS[BASE_ITEMS[bId].icon]}" title="${BASE_ITEMS[bId].name}" />`
          : '任意2件';
        return `
          <div class="rec-gear-chip ${craftable ? 'craftable' : ''}" title="${adv.name}：${adv.desc}">
            <div class="rec-gear-top">
              <img src="${ASSETS[adv.icon]}" />
              <span class="rec-gear-name">${adv.name}</span>
            </div>
            <div class="rec-gear-sub">${subHtml}</div>
            ${craftable ? `<button class="craft-now-btn" data-craft-adv="${advId}">⚡合成</button>` : ''}
          </div>
        `;
      }).join('');
      return `
        <div class="rec-row-block ${rowObj.isGuide ? 'guide-row' : ''}">
          <div class="rec-row-lbl">
            <span>${rowObj.label}</span>
            <span style="color:var(--muted);font-weight:600">${deployed ? '合成直接穿戴' : '合成入库'}</span>
          </div>
          <div class="rec-row-chips">${chipsHtml}</div>
        </div>
      `;
    };

    const synHtml = def.synergies.map((s) => `<span class="mini-tag">${SYNERGIES[s].name}</span>`).join('');
    const gearHtml = unit.items.length > 0
      ? unit.items.map((id) => `<div style="display:flex;align-items:center;gap:5px;margin-top:3px"><img src="${ASSETS[ALL_ITEMS[id].icon]}" style="width:20px;height:20px;border-radius:4px;border:1px solid var(--gold)"/><span style="color:var(--gold);font-size:10.5px;font-weight:800">${ALL_ITEMS[id].name}</span></div>`).join('')
      : '<div style="font-size:10.5px;color:var(--muted);margin-top:2px">未穿戴装备（点下方⚡合成或左侧装备穿戴）</div>';

    const maxedCnt = this.getMaxed3StarDefIds().size;
    body.innerHTML = `
      <div class="inspect-card">
        <div class="inspect-top">
          <img class="inspect-portrait" src="${ASSETS[def.icon]}" />
          <div style="min-width:0">
            <div class="inspect-title" style="color:${def.isMars ? 'var(--gold)' : '#fff'}">${def.name} <span style="color:var(--gold)">${'★'.repeat(unit.stars)}</span></div>
            <div class="inspect-tags">
              ${synHtml}
              <span class="mini-tag" style="color:${deployed ? '#86efac' : 'var(--muted)'}">${deployed ? '已上阵' : '备战中'}</span>
            </div>
          </div>
        </div>
        <div class="stat-grid">
          <div><span>基础攻击</span><strong>${Math.round(def.atk * mult)}</strong></div>
          <div><span>攻速</span><strong>${def.rate.toFixed(1)}/s</strong></div>
          <div><span>提供护盾</span><strong>${Math.round(def.hp * mult)}</strong></div>
          <div><span>赋能位置</span><strong>${def.prefRow === 'front' ? '前台' : '后台'}</strong></div>
        </div>
        <div class="rec-gear-rows">
          ${renderGearRow(rows.row1)}
          ${renderGearRow(rows.row2)}
        </div>
        <div class="skill-box">
          <b>⚡ ${def.skillName}</b>：${def.skillDesc}
        </div>
        <div>
          <div style="font-size:10.5px;font-weight:800;color:var(--primary)">⚙️ 已装配模组 (${unit.items.length}/3)${maxedCnt > 0 ? ` · 已剔除满星×${maxedCnt}` : ''}</div>
          ${gearHtml}
        </div>
      </div>
    `;

    body.querySelectorAll('[data-craft-adv]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        this.craftRecommendedGear(btn.getAttribute('data-craft-adv'), unit);
      };
    });
  }

  renderCombatHud(snap) {
    document.getElementById('combatShieldTxt').textContent = `${snap.shield}/${snap.maxShield}`;
    document.getElementById('combatShieldFill').style.width = `${Math.min(100, (snap.shield / Math.max(1, snap.maxShield)) * 100)}%`;

    document.getElementById('combatEnergyTxt').textContent = snap.overdrive ? '暴走!' : `${snap.energy}%`;
    document.getElementById('combatEnergyFill').style.width = `${snap.energy}%`;

    document.getElementById('combatTimer').textContent = `⏱${snap.timeLeft.toFixed(0)}s·敌${snap.enemiesLeft}`;
    document.getElementById('bombCountTxt').textContent = snap.bombs;
    document.getElementById('btnBomb').disabled = snap.bombs <= 0;

    const bossWrap = document.getElementById('bossBarWrap');
    if (snap.boss) {
      bossWrap.classList.add('show');
      document.getElementById('bossNameLabel').textContent = `👑 ${snap.boss.name}`;
      const barCountEl = document.getElementById('bossBarCount');
      barCountEl.textContent = `×${snap.boss.curBar}/${snap.boss.bars}管`;
      document.getElementById('bossHpText').textContent = `${Math.round(snap.boss.curBarPct)}%`;

      const fillEl = document.getElementById('bossHpFill');
      fillEl.className = `bar-fill boss-fill bar-${snap.boss.curBar}`;
      fillEl.style.width = `${snap.boss.curBarPct}%`;

      const trackEl = document.getElementById('bossBarTrack');
      trackEl.className = snap.boss.curBar > 1
        ? `bar-track boss-track under-${snap.boss.curBar - 1}`
        : 'bar-track boss-track';
    } else {
      bossWrap.classList.remove('show');
    }

    const sup = document.getElementById('supportStrip');
    sup.innerHTML = snap.backUnits.map((b) => `
      <div class="sup-chip">
        <img src="${ASSETS[b.icon]}" />
        <div>
          <div style="font-weight:700;color:#dbe4ff">${b.name.slice(0, 4)}</div>
          <div class="sup-cd"><div style="width:${b.pct}%"></div></div>
        </div>
      </div>
    `).join('');

    const maxD = Math.max(1, snap.dpsList[0]?.dmg || 1);
    document.getElementById('rightPanelBody').innerHTML = snap.dpsList.map((d) => `
      <div class="dps-row">
        <div class="dps-top">
          <span class="dps-name"><img src="${ASSETS[d.icon]}" />${d.name} ${'★'.repeat(d.stars)}</span>
          <strong style="color:var(--gold)">${Math.round(d.dmg)}</strong>
        </div>
        <div class="dps-bar"><div style="width:${Math.min(100, (d.dmg / maxD) * 100)}%"></div></div>
      </div>
    `).join('');
  }

  openOddsModal() {
    const rows = [];
    for (let lv = 1; lv <= 10; lv++) {
      const odds = this.getShopOddsForLevel(lv);
      const isCur = lv === this.level;
      rows.push(`
        <tr class="${isCur ? 'cur-lvl' : ''}">
          <td>Lv.${lv}${isCur ? ' ◀' : ''}</td>
          <td>${LEVEL_CAP[lv]}人</td>
          <td style="color:var(--cost-1)">${odds[0]}%</td>
          <td style="color:var(--cost-2)">${odds[1]}%</td>
          <td style="color:var(--cost-3)">${odds[2]}%</td>
          <td style="color:var(--cost-4)">${odds[3]}%</td>
          <td style="color:var(--cost-5)">${odds[4]}%</td>
        </tr>
      `);
    }
    const maxed = Array.from(this.getMaxed3StarDefIds()).map((id) => UNIT_MAP[id].name);
    document.getElementById('oddsModalBody').innerHTML = `
      <p style="font-size:11px;color:var(--muted);margin-bottom:8px">
        以下为编队 Lv.1~Lv.10 各费用战机的刷新概率${this.env.effect.highTierBoost ? '（已叠加「战神降临纪元」高费加成）' : ''}。
        <br/><b style="color:#86efac">三星剔除规则：</b>上阵或备战中已拥有 3★ 满星战机时，刷新卡池将不再出现该战机！${maxed.length > 0 ? `<br/>当前已剔除：<b>${maxed.join('、')}</b>` : ''}
      </p>
      <table class="odds-table">
        <thead>
          <tr><th>等级</th><th>人口</th><th>1费</th><th>2费</th><th>3费</th><th>4费</th><th>5费</th></tr>
        </thead>
        <tbody>${rows.join('')}</tbody>
      </table>
    `;
    this.showModal('oddsModal');
  }

  openSynergyModal(synId) {
    this.viewingSynId = synId;
    const syn = SYNERGIES[synId];
    if (!syn) {
      return;
    }
    const { list } = this.computeSynergies();
    const curHit = list.find((x) => x.syn.id === synId);
    const curCount = curHit ? curHit.count : 0;
    const isTracked = this.trackedSynergies.has(synId);

    document.getElementById('synModalTitle').textContent = `✦ ${syn.name} [${syn.kind}] · 当前 ${curCount} 架上阵`;
    const btnTrack = document.getElementById('btnToggleSynTrack');
    btnTrack.textContent = isTracked ? '🔕 关闭羁绊刷牌提示（已开启）' : '🔔 开启商店刷牌提示';
    btnTrack.className = isTracked ? 'btn-gold' : 'btn-primary';
    btnTrack.style.padding = '6px 14px';
    btnTrack.style.fontSize = '12px';

    const ownedDefIds = new Set(this.getAllUnitsWithLoc().map((x) => x.unit.defId));
    const deployedDefIds = new Set([...this.front, ...this.back].filter(Boolean).map((u) => u.defId));
    const synUnits = UNITS.filter((u) => u.synergies.includes(synId)).sort((a, b) => a.cost - b.cost);

    const tiersHtml = syn.levels.map((lv, idx) => {
      const lit = curCount >= lv;
      return `
        <div class="syn-tier-row ${lit ? 'active' : ''}">
          <span class="syn-tier-num">${lv} 羁绊</span>
          <span>${syn.bonuses[idx].text}</span>
        </div>
      `;
    }).join('');

    const unitsHtml = synUnits.map((u) => {
      const isDep = deployedDefIds.has(u.id);
      const isOwn = ownedDefIds.has(u.id);
      const costCol = `var(--cost-${u.cost})`;
      const otherSyns = u.synergies.filter((s) => s !== synId).map((s) => SYNERGIES[s].name).join(' · ');
      return `
        <div class="roster-card ${isOwn ? 'owned' : ''}">
          ${isDep ? '<span class="roster-own-tag">已上阵</span>' : (isOwn ? '<span class="roster-own-tag">备战中</span>' : '')}
          <img src="${ASSETS[u.icon]}" style="border:1.5px solid ${costCol}" />
          <div style="min-width:0">
            <div style="font-weight:800;font-size:12.5px;color:${u.cost === 5 ? 'var(--gold)' : '#fff'}">${u.name}</div>
            <div style="font-size:10.5px;color:${costCol};font-weight:700">🪙${u.cost}费 · ${u.prefRow === 'front' ? '✈️前台' : '🛰️后台'}</div>
            <div style="font-size:10px;color:var(--muted);margin-top:2px">${otherSyns}</div>
          </div>
        </div>
      `;
    }).join('');

    document.getElementById('synModalBody').innerHTML = `
      <p style="font-size:12.5px;color:#dbe4ff;margin-bottom:4px">${syn.desc}</p>
      <p style="font-size:11.5px;color:var(--cyan)">提示：开启上方「🔔 商店刷牌提示」后，商店每次刷出本羁绊战机都会亮起<b>青蓝色霓虹边框 + 🔔 羁绊提示角标</b>！</p>
      <div class="syn-tier-list">${tiersHtml}</div>
      <div style="font-size:12.5px;font-weight:800;color:var(--gold);margin-bottom:8px">✈️ 属于【${syn.name}】的全部战机（共 ${synUnits.length} 架）</div>
      <div class="unit-roster-grid">${unitsHtml}</div>
    `;
    this.showModal('synergyModal');
  }

  toggleCurrentSynTrack() {
    if (!this.viewingSynId) {
      return;
    }
    const syn = SYNERGIES[this.viewingSynId];
    if (this.trackedSynergies.has(this.viewingSynId)) {
      this.trackedSynergies.delete(this.viewingSynId);
      this.toast(`🔕 已关闭羁绊提示`, `不再在商店高亮【${syn.name}】战机`);
    } else {
      this.trackedSynergies.add(this.viewingSynId);
      SFX.buy();
      this.toast(`🔔 已开启羁绊提示 · ${syn.name}`, '商店刷出该羁绊战机时将亮起青蓝霓虹提示！');
    }
    this.openSynergyModal(this.viewingSynId);
    this.renderSynergies();
    this.renderShop();
  }

  openRecipeModal() {
    // Count all base items currently in inventory + equipped on units
    const ownedCounts = {};
    for (const id of this.items) {
      if (BASE_ITEMS[id]) {
        ownedCounts[id] = (ownedCounts[id] || 0) + 1;
      }
    }
    for (const x of this.getAllUnitsWithLoc()) {
      for (const id of x.unit.items) {
        if (BASE_ITEMS[id]) {
          ownedCounts[id] = (ownedCounts[id] || 0) + 1;
        }
      }
    }

    const dedicated = Object.values(ADV_ITEMS).filter((a) => a.id !== 'omni');
    const cardsHtml = dedicated.map((adv) => {
      const [aId, bId] = adv.recipe;
      const itemA = BASE_ITEMS[aId];
      const itemB = BASE_ITEMS[bId];
      const canCraft = aId === bId
        ? (ownedCounts[aId] || 0) >= 2
        : ((ownedCounts[aId] || 0) >= 1 && (ownedCounts[bId] || 0) >= 1);
      return `
        <div class="recipe-card ${canCraft ? 'craftable' : ''}">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <b style="color:var(--gold);font-size:13px">${adv.name}</b>
            ${canCraft ? '<span style="font-size:10px;font-weight:900;color:#4ade80;background:rgba(74,222,128,0.16);padding:2px 6px;border-radius:4px">✅ 材料齐备可合成</span>' : ''}
          </div>
          <div class="recipe-formula">
            <div class="recipe-icon-box">
              <img src="${ASSETS[itemA.icon]}" />
              <span>${itemA.name}</span>
            </div>
            <span class="recipe-op">+</span>
            <div class="recipe-icon-box">
              <img src="${ASSETS[itemB.icon]}" />
              <span>${itemB.name}</span>
            </div>
            <span class="recipe-op">➜</span>
            <div class="recipe-icon-box result">
              <img src="${ASSETS[adv.icon]}" />
              <span style="color:var(--gold);font-weight:800">${adv.name}</span>
            </div>
          </div>
          <div style="font-size:11px;color:#cbd5e1;line-height:1.4">${adv.desc}</div>
        </div>
      `;
    }).join('');

    const omni = ADV_ITEMS.omni;
    document.getElementById('recipeModalBody').innerHTML = `
      <p style="font-size:12px;color:var(--muted);margin-bottom:10px">
        操作说明：在左侧军械库点选简易装备 <b>A</b>，再点击已穿戴简易装备 <b>B</b> 的战机，即可当场自动锻造为对应的<b>战神进阶装</b>！选中简易装备时，场上可合成战机也会实时浮现合成预览。
      </p>
      <div class="recipe-grid">${cardsHtml}</div>
      <div class="recipe-card" style="margin-top:9px;border-style:dashed">
        <div style="display:flex;align-items:center;gap:10px">
          <img src="${ASSETS[omni.icon]}" style="width:36px;height:36px;border-radius:7px;border:1.5px solid var(--primary)" />
          <div>
            <b style="color:var(--primary-bright);font-size:13px">其余任意 2 件简易装备 ➜ ${omni.name}</b>
            <div style="font-size:11px;color:var(--muted);margin-top:2px">${omni.desc}</div>
          </div>
        </div>
      </div>
    `;
    this.showModal('recipeModal');
  }

  openGuideModal(selectId = null) {
    if (selectId) {
      this.viewingGuideId = selectId;
    } else if (this.activeGuideId) {
      this.viewingGuideId = this.activeGuideId;
    }
    const comp = GUIDE_COMPS.find((c) => c.id === this.viewingGuideId) || GUIDE_COMPS[0];
    const isTracking = this.activeGuideId === comp.id;

    const ownedDefIds = new Set(this.getAllUnitsWithLoc().map((x) => x.unit.defId));
    const allCompUnits = [...comp.frontUnits, ...comp.backUnits];
    const ownedCount = allCompUnits.filter((id) => ownedDefIds.has(id)).length;

    const tabsHtml = GUIDE_COMPS.map((g) => {
      const cls = `guide-tab ${g.id === comp.id ? 'active' : ''} ${this.activeGuideId === g.id ? 'tracked' : ''}`;
      return `<button class="${cls}" data-guide-tab="${g.id}">${this.activeGuideId === g.id ? '⭐ ' : ''}${g.name}</button>`;
    }).join('');

    const renderUnitChip = (uId) => {
      const u = UNIT_MAP[uId];
      const isCarry = comp.carries.includes(uId);
      const owned = ownedDefIds.has(uId);
      return `
        <div class="guide-unit-chip ${isCarry ? 'carry' : ''} ${owned ? 'owned' : ''}">
          <img src="${ASSETS[u.icon]}" />
          <div>
            <div style="font-weight:800;color:${isCarry ? 'var(--gold)' : '#fff'}">${isCarry ? '👑' : ''}${u.name}</div>
            <div style="font-size:10px;color:var(--muted)">${u.cost}费 ${owned ? '<b style="color:#4ade80">✓已有</b>' : ''}</div>
          </div>
        </div>
      `;
    };

    const gearRowsHtml = comp.gearRecs.map((rec) => {
      const u = UNIT_MAP[rec.unitId];
      const itemsHtml = rec.items.map((advId) => {
        const adv = ADV_ITEMS[advId];
        const [aId, bId] = adv.recipe;
        const subHtml = aId !== 'any'
          ? `<img class="sub-ic" src="${ASSETS[BASE_ITEMS[aId].icon]}" title="${BASE_ITEMS[aId].name}" />+<img class="sub-ic" src="${ASSETS[BASE_ITEMS[bId].icon]}" title="${BASE_ITEMS[bId].name}" />`
          : '';
        return `
          <div class="guide-gear-item" title="${adv.name}：${adv.desc}">
            <img class="adv-ic" src="${ASSETS[adv.icon]}" />
            <div>
              <div style="font-weight:800;color:var(--gold)">${adv.name}</div>
              <div style="display:flex;align-items:center;gap:2px;font-size:9.5px;color:var(--muted);margin-top:1px">${subHtml}</div>
            </div>
          </div>
        `;
      }).join('');

      return `
        <div class="guide-gear-row">
          <div style="display:flex;align-items:center;gap:7px;min-width:138px">
            <img src="${ASSETS[u.icon]}" style="width:36px;height:36px;border-radius:7px;border:1.5px solid var(--gold)" />
            <div>
              <div style="font-weight:800;font-size:12.5px">${u.name}</div>
              <div style="font-size:10.5px;color:#86efac">${rec.role}</div>
            </div>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;flex:1">${itemsHtml}</div>
        </div>
      `;
    }).join('');

    document.getElementById('guideModalBody').innerHTML = `
      <div class="guide-tabs">${tabsHtml}</div>
      <div class="guide-panel">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap">
          <div>
            <span style="font-size:11px;font-weight:900;padding:2px 8px;border-radius:999px;background:rgba(255,224,138,0.16);color:${comp.color};border:1px solid ${comp.color}">${comp.badge}</span>
            <h3 style="font-size:17px;font-weight:900;margin-top:5px;color:#fff">${comp.name} <span style="font-size:12px;color:#86efac">（阵容进度 ${ownedCount}/${allCompUnits.length}）</span></h3>
            <p style="font-size:12px;color:var(--muted);margin-top:3px">${comp.summary}</p>
          </div>
          <button class="${isTracking ? 'btn-ghost' : 'btn-gold'}" id="btnToggleGuideTrack" style="padding:8px 16px;font-size:12.5px">
            ${isTracking ? '✅ 正在追踪此攻略（点击关闭）' : '⭐ 启用此攻略追踪（商店+装备提示）'}
          </button>
        </div>

        <div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap">
          ${comp.synergies.map((s) => `<span class="mini-tag" style="font-size:11px;padding:2px 7px">✦ ${s}</span>`).join('')}
        </div>

        <div style="margin-top:11px">
          <div style="font-size:11.5px;font-weight:800;color:var(--cyan)">✈️ 推荐前台领航编队</div>
          <div class="guide-lineup-row">${comp.frontUnits.map(renderUnitChip).join('')}</div>
        </div>

        <div style="margin-top:9px">
          <div style="font-size:11.5px;font-weight:800;color:var(--primary)">🛰️ 推荐后台支援编队</div>
          <div class="guide-lineup-row">${comp.backUnits.map(renderUnitChip).join('')}</div>
        </div>

        <div style="margin-top:12px">
          <div style="font-size:12px;font-weight:800;color:var(--gold)">⚙️ 核心战机装备推荐（含 A + B 合成配方）</div>
          <div class="guide-gear-grid">${gearRowsHtml}</div>
        </div>

        <div class="skill-box" style="margin-top:11px">
          <b>💡 运营节奏攻略：</b>${comp.tips}<br/>
          <span style="color:#86efac">追踪效果：商店刷出攻略战机将显示<b>翡翠/金色「⭐ 攻略阵容 / 👑 攻略主C」</b>专属光晕（区别于青蓝色的「🔔 羁绊提示」），军械库也会自动标注「⭐推」推荐散件与神装！</span>
        </div>
      </div>
    `;

    document.querySelectorAll('[data-guide-tab]').forEach((btn) => {
      btn.onclick = () => this.openGuideModal(btn.getAttribute('data-guide-tab'));
    });
    document.getElementById('btnToggleGuideTrack').onclick = () => {
      if (this.activeGuideId === comp.id) {
        this.activeGuideId = null;
        this.toast('📘 已关闭攻略追踪', '可随时重新选择推荐阵容');
      } else {
        this.activeGuideId = comp.id;
        SFX.starUp(2);
        this.toast(`⭐ 已启用攻略 · ${comp.name}`, '商店将用翡翠/金色提示阵容战机，军械库自动标注推荐装备！');
      }
      this.openGuideModal(comp.id);
      this.renderTopBar();
      this.renderShop();
      this.renderEquipment();
      this.renderInspector();
    };

    this.showModal('guideModal');
  }

  openLadderModal() {
    const cur = Platform.profile.maxRankIdx || 1;
    const grid = document.getElementById('ladderGrid');
    grid.innerHTML = RANKS.map((r) => {
      const cls = r.idx === cur ? 'current' : (r.idx < cur ? 'reached' : '');
      return `
        <div class="ladder-item ${cls}">
          <span style="color:${r.color};font-weight:800">${r.title}</span>
          <span style="font-size:9.5px;color:var(--muted)">${r.idx === cur ? '当前' : `难×${r.hpMult}`}</span>
        </div>
      `;
    }).join('');
    this.showModal('ladderModal');
  }

  openAchModal() {
    const unlocked = new Set(Platform.profile.unlockedAchievements || []);
    document.getElementById('achCountTxt').textContent = `${unlocked.size}/${ACHIEVEMENTS_DEF.length}`;
    const tierBadge = { bronze: '铜', silver: '银', gold: '金', platinum: '铂金' };
    document.getElementById('achGrid').innerHTML = ACHIEVEMENTS_DEF.map((a) => {
      const ok = unlocked.has(a.key);
      return `
        <div class="ach-item ${ok ? 'unlocked' : ''}">
          <div class="ach-title">${ok ? '✅' : '🔒'} ${a.title} <span style="font-size:10px;color:var(--primary)">[${tierBadge[a.tier]}]</span></div>
          <div class="ach-desc">${a.description}</div>
        </div>
      `;
    }).join('');
    this.showModal('achModal');
  }

  showModal(id) {
    document.getElementById(id).classList.add('show');
  }

  hideModal(id) {
    document.getElementById(id).classList.remove('show');
  }

  toast(title, msg, isAch = false) {
    const host = document.getElementById('toastHost');
    const el = document.createElement('div');
    el.className = `toast ${isAch ? 'ach' : ''}`;
    el.innerHTML = `<b>${title}</b><div>${msg}</div>`;
    host.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => el.remove(), 260);
    }, isAch ? 4200 : 2800);
  }

  bindUI() {
    document.getElementById('btnStartGame').onclick = () => this.startNewRun();
    document.getElementById('btnPlayAgain').onclick = () => this.startNewRun();
    document.getElementById('btnBackHome').onclick = () => {
      this.hideModal('settleModal');
      this.showModal('startModal');
    };

    document.getElementById('btnStartGuide').onclick = () => this.openGuideModal();
    document.getElementById('btnGuide').onclick = () => this.openGuideModal();
    document.getElementById('btnPrepGuide').onclick = () => this.openGuideModal();
    document.getElementById('btnRecipeBook').onclick = () => this.openRecipeModal();
    document.getElementById('btnToggleSynTrack').onclick = () => this.toggleCurrentSynTrack();
    document.getElementById('btnOddsTable').onclick = () => this.openOddsModal();
    document.getElementById('btnSkipCutscene').onclick = () => this.hidePlaneTransition();

    document.getElementById('btnStartLadder').onclick = () => this.openLadderModal();
    document.getElementById('btnTopRank').onclick = () => this.openLadderModal();
    document.getElementById('btnStartAch').onclick = () => this.openAchModal();
    document.getElementById('btnAch').onclick = () => this.openAchModal();
    document.getElementById('btnHelp').onclick = () => this.showModal('helpModal');
    document.getElementById('btnEnvInfo').onclick = () => {
      this.toast(`${this.env.icon} ${this.env.name}`, this.env.desc);
    };

    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.onclick = () => this.hideModal(btn.getAttribute('data-close'));
    });

    document.getElementById('btnMute').onclick = () => {
      SFX.unlock();
      const muted = SFX.toggle();
      document.getElementById('btnMute').textContent = muted ? '🔇' : '🔊';
    };

    document.getElementById('btnReroll').onclick = () => this.rollShop(false);
    document.getElementById('btnBuyXp').onclick = () => this.buyXp();
    document.getElementById('btnLockShop').onclick = () => {
      this.shopLocked = !this.shopLocked;
      SFX.buy();
      this.renderShop();
    };
    document.getElementById('btnSellUnit').onclick = () => this.sellSelectedUnit();
    document.getElementById('btnWrench').onclick = () => {
      this.wrenchMode = !this.wrenchMode;
      this.selectedItemIdx = null;
      this.selectedSlot = null;
      this.renderEquipment();
      this.renderBoard();
    };
    document.getElementById('btnAutoDeploy').onclick = () => this.autoDeployBest();
    document.getElementById('btnStartWave').onclick = () => this.handleStageActionClick();

    // Combat HUD buttons
    document.getElementById('btnBomb').onclick = () => this.combat.triggerBomb();
    document.getElementById('btnAutoPilot').onclick = () => {
      this.combat.autoPilot = !this.combat.autoPilot;
      const b = document.getElementById('btnAutoPilot');
      b.className = `toggle-pill ${this.combat.autoPilot ? 'on' : ''}`;
      b.textContent = `🤖 领航:${this.combat.autoPilot ? '开' : '关'}`;
    };
    document.getElementById('btnSpeed').onclick = () => {
      this.combat.speedMult = this.combat.speedMult === 1 ? 2 : 1;
      const b = document.getElementById('btnSpeed');
      b.className = `toggle-pill ${this.combat.speedMult === 2 ? 'on' : ''}`;
      b.textContent = `⏩${this.combat.speedMult}x`;
    };

    // Global Hotkeys
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && this.phase === 'prep') {
        const blockingModal = ['strategyModal', 'supplyModal', 'encounterModal', 'oddsModal'].some(
          (id) => document.getElementById(id).classList.contains('show')
        ) || document.getElementById('planeCutscene').classList.contains('show');
        if (!blockingModal) {
          e.preventDefault();
          this.handleStageActionClick();
        }
      } else if (e.code === 'KeyD' && this.phase === 'prep') {
        this.rollShop(false);
      } else if (e.code === 'KeyF' && this.phase === 'prep') {
        this.buyXp();
      } else if (e.code === 'KeyB' && this.phase === 'combat') {
        this.combat.triggerBomb();
      }
    });

    window.addEventListener('resize', () => {
      if (this.phase === 'combat') {
        this.combat.resize();
      }
    });
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.GAME = new ThunderCurrencyWars();
});
