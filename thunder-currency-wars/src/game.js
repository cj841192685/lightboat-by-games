// ==================== GAME CONTROLLER & CURRENCY WARS LOGIC ====================

const DETAIL_MODE_STORAGE_KEY = 'thunder_cw_detail_mode_v1';

function stripStagePrefix(name) {
  return String(name || '').replace(/^(?:🎁|📦|⚔️?|👑)\s*/u, '');
}

class ThunderCurrencyWars {
  constructor() {
    this.uidSeq = 1;
    this.phase = 'home'; // home | prep | combat | settle
    this.detailedMode = false;
    try {
      this.detailedMode = window.localStorage.getItem(DETAIL_MODE_STORAGE_KEY) === '1';
    } catch (_) {
      this.detailedMode = false;
    }
    this.showAllSynergies = false;
    this.inspectorExpanded = false;
    this._hudSupKey = '';
    this._hudDpsKey = '';
    this._hudDpsNodes = new Map();
    this.shopRollSeq = 0;
    this._lastRenderedShopRollSeq = -1;
    this.hypeTimer = null;
    this.undoSellState = null;
    this.undoSellInterval = null;
    this.promoAnimTimer = null;
    this.combat = new CombatEngine(document.getElementById('battleCanvas'), {
      onHudUpdate: (snap) => this.renderCombatHud(snap),
      onPauseChange: (paused, source) => {
        if (source !== 'auto') {
          this.userPausedCombat = Boolean(paused);
          if (!paused) {
            this.autoPausedCombat = false;
          }
        }
        this.syncPauseBtn(paused);
      },
      onManualChange: (isManual, aceCrit, shiftPrec) => this.updateCombatPilotHint(isManual, aceCrit, shiftPrec),
      onOverdrive: () => {
        Platform.unlockAchievements('overdrive_storm');
      },
      onBattleEnd: (res) => this.onBattleEnd(res),
    });

    this.resetRunState();
    this.bindUI();
    this.syncDetailedMode();
    this.syncMenuMuteUI();
    this.syncModalBodyState();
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
      this.refreshProfileDisplays();
    };
    // Instant local check so Resume button renders with zero flicker
    Platform.loadLocal();
    Platform.loadLocalRunCheckpoint();
    this.refreshProfileDisplays();
    this.refreshStartResumeButton();
    this.renderTopBar();

    await Platform.initCloud();
    await Platform.loadRunCheckpoint();
    this.refreshProfileDisplays();
    this.refreshStartResumeButton();
    this.renderTopBar();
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
      const p3 = PLANE_DIFF[3] || { hpMult: 1.85, dmgMult: 2.0, rateMult: 1.2 };
      const eff3 = getEffectiveRankMults(rank, 3);
      const combHp = (p3.hpMult * eff3.hpMult).toFixed(2);
      const combDmg = (p3.dmgMult * eff3.dmgMult).toFixed(2);
      const combRate = (p3.rateMult * eff3.rateMult).toFixed(2);
      startDiff.textContent = `位面Ⅲ总倍率：血量 ×${combHp} · 火力 ×${combDmg} · 射速 ×${combRate}`;
    }
    const menuRankText = document.getElementById('menuRankText');
    if (menuRankText) {
      menuRankText.textContent = rank.title;
      menuRankText.style.color = rank.color;
    }
    const menuAchCount = document.getElementById('menuAchCount');
    if (menuAchCount) {
      const unlockedCnt = (Platform.profile.unlockedAchievements || []).length;
      menuAchCount.textContent = `${unlockedCnt}/${ACHIEVEMENTS_DEF.length}`;
    }
  }

  syncDetailedMode() {
    document.body.classList.toggle('detailed-mode', Boolean(this.detailedMode));
    const sw = document.getElementById('menuDetailSwitch');
    if (sw) {
      sw.textContent = this.detailedMode ? '开' : '关';
      sw.classList.toggle('on', Boolean(this.detailedMode));
    }
  }

  toggleDetailedMode() {
    this.detailedMode = !this.detailedMode;
    try {
      window.localStorage.setItem(DETAIL_MODE_STORAGE_KEY, this.detailedMode ? '1' : '0');
    } catch (_) {}
    this.syncDetailedMode();
    SFX.buy();
    if (this.phase === 'prep' || this.phase === 'combat') {
      this.renderScout();
      this.renderShop();
      this.renderInspector();
    }
  }

  syncMenuMuteUI() {
    const lbl = document.getElementById('menuMuteLabel');
    const sw = document.getElementById('menuMuteSwitch');
    const isOn = !SFX.muted;
    if (lbl) {
      lbl.textContent = isOn ? '🔊 音效与BGM：开' : '🔇 音效与BGM：关';
    }
    if (sw) {
      sw.textContent = isOn ? '开' : '关';
      sw.classList.toggle('on', isOn);
    }
  }

  closeTopMenu() {
    const wrap = document.getElementById('topMenuWrap');
    if (wrap) {
      wrap.classList.remove('open');
    }
  }

  resetRunState() {
    this.runRank = getRankByIdx(Platform.profile.maxRankIdx);
    this.env = ENVIRONMENTS[0];
    this.envRerollsLeft = 1;
    this.envDraftChoices = null;

    this.stageIdx = 0; // 0..17 (Golden 18 stages!)
    this.maxCmdHp = ECON.startCommanderHp;
    this.cmdHp = this.maxCmdHp;
    this.gold = ECON.startGold;
    this.maxInterest = ECON.baseMaxInterest;
    this.freeRerollsPerRound = 0;
    this.freeRerolls = 0;

    // Authentic HSR Currency Wars: start at Lv.3 (Lv.N = N deploy cap!)
    this.level = ECON.startLevel || 3;
    this.xp = 0;
    this.streak = 0; // >0 win streak, <0 loss streak
    this.maxWinStreak = 0;
    this.totalKills = 0;
    this.totalGoldEarned = 0;
    this.suppliesClaimed = 0;
    this.totalGraze = 0;
    this.totalAceGraze = 0;
    this.lastRoundGraze = 0;
    this.missedInterestCount = 0;
    this.lastFailReason = null;
    this.lastBossRemainPct = 0;
    this.lastBossName = '';
    this.totalDamageMap = {};
    this.seenFiveCostDefs = new Set();
    this.seenMaxSynergies = new Set();
    this.justMergedUid = null;
    this.justMergedAt = 0;
    this.onboardingBubbleStage = 'off'; // 'buy_2star' | 'launch_1_1' | 'off'
    this.runInitialized = false;
    this.pendingStrategyChoice = false;
    this.pendingStrategyPicks = null;
    this.pendingLossAirdrop = false;
    if (this.runSaveDebounceTimer) {
      clearTimeout(this.runSaveDebounceTimer);
      this.runSaveDebounceTimer = null;
    }
    this.clearUndoSell();

    this.front = [null, null, null, null];
    this.back = [null, null, null, null, null, null];
    this.bench = new Array(9).fill(null);
    this.items = [];
    this.shop = [];
    this.shopLocked = false;
    this.strategies = [];
    this.activeEncounterTier = null;
    this.activeEncounterAffix = null;
    this.cachedEncounterAffixes = null;
    this.cachedEncounterStageId = null;
    this.cachedSupplyBundles = null;
    this.cachedSupplyStageId = null;
    this.stageHistory = {};
    this.cutsceneTimer = null;

    this.globalBuffs = {
      dmg: 0, rate: 0, shield: 0, critRate: 0, critDmg: 0,
      odDur: 0, backAmp: 0, frontAmp: 0, winGold: 0,
      extraBomb: 0, bombDmg: 0, xpRebate: 0, goldDrop: 0, fullMagnet: false,
      lastStand: false, goblinVault: false, noInterest: false, rerollCost1: false, lowCostOverclock: false,
    };

    this.selectedSlot = null; // { zone: 'front'|'back'|'bench', idx }
    this.selectedItemIdx = null;
    this.showAllSynergies = false;
    this.inspectorExpanded = false;
    this.inspectedUnit = null;
    if (this.touchDrag) {
      this.cancelTouchDrag();
    }
    this.dragState = null; // { type: 'unit'|'item', zone?, idx?, itemIdx? }
    this.touchDrag = null;
    this.suppressTouchClickUntil = 0;
    this.hoveredSynergyId = null;
    this.openDrawer = null; // 'syn'|'armory'|'inspect'|null
    this.tutActive = false;
    this.tutStep = 0;
    this.pendingTutorial = false;
    this.tutStartTimer = null;
    this.showFirstCombatTip = false;
    this.combatTipTimer = null;
    this.combatTipFadeTimer = null;
    this.lastDpsList = [];
    this.lastDpsStageLabel = '';
    this.lastDpsWon = null;
    this.lastDpsDuration = 0;
    this.rightPanelTab = 'inspect'; // 'inspect' | 'dps'
    this.previewShopDefId = null;
    this.previewShopLocked = false;
    this.userPausedCombat = false;
    this.autoPausedCombat = false;
    this.trackedSynergies = new Set();
    this.activeGuideId = null;
    this.viewingGuideId = GUIDE_COMPS[0].id;
    this.viewingSynId = null;
  }

  startNewRun(forceTutorial = false) {
    if (this.combat) {
      this.combat.stop();
    }
    this.clearUndoSell();
    if (this.promoAnimTimer) {
      clearInterval(this.promoAnimTimer);
      this.promoAnimTimer = null;
    }
    SFX.unlock();
    SFX.victory();
    SFX.setBgmMode('prep');
    const preservedGuideId = this.activeGuideId;
    this.resetRunState();
    if (preservedGuideId && GUIDE_COMPS.some((g) => g.id === preservedGuideId)) {
      this.activeGuideId = preservedGuideId;
    }
    // NEVER force-popup the 7-step blocking spotlight tutorial on normal start! Only when explicitly requested.
    this.pendingTutorial = Boolean(forceTutorial);
    this.phase = 'prep';
    this.hideModal('startModal');
    this.hideModal('settleModal');
    this.hideModal('helpModal');
    this.hideModal('lossAirdropModal');
    this.closeMobileDrawer();

    // 15-Second Opening Dopamine Hook:
    // Full sensible 3/3 Lv.3 formation (front: 雷霆突击 + 雷霆尖锋, back: 怒火凤凰 -> 地球联邦2 active!)
    // PLUS a 2nd copy of 雷霆突击 on bench[0] so buying the guaranteed 3rd copy in Turn-1 shop IMMEDIATELY explodes into 2★!
    const s1 = this.createUnit('p01');
    const s2 = this.createUnit('p02');
    const s3 = this.createUnit('p03');
    const sPair = this.createUnit('p01');
    this.front[1] = s1;
    this.front[2] = s2;
    this.back[1] = s3;
    this.bench[0] = sPair;
    this.inspectedUnit = s1;
    this.grantRandomBaseItem();

    this.rollShop(true, { guaranteeDefId: 'p01', silentJackpot: true });
    this.setPrepView();
    this.renderAll();

    // Open 3-choose-1 Investment Environment draft!
    this.openEnvDraftModal(true);
  }

  openEnvDraftModal(freshPick = true) {
    if (freshPick || !this.envDraftChoices) {
      const pool = [...ENVIRONMENTS];
      const picks = [];
      for (let i = 0; i < 3 && pool.length > 0; i++) {
        const r = Math.floor(Math.random() * pool.length);
        picks.push(pool.splice(r, 1)[0]);
      }
      this.envDraftChoices = picks;
    }
    const btnRef = document.getElementById('btnRefreshEnv');
    if (btnRef) {
      btnRef.disabled = this.envRerollsLeft <= 0;
      btnRef.textContent = this.envRerollsLeft > 0
        ? `🔄 免费重抽环境 (${this.envRerollsLeft}次)`
        : '🔄 重抽机会已用完';
    }
    const grid = document.getElementById('envGrid');
    grid.innerHTML = '';
    for (const env of this.envDraftChoices) {
      const card = document.createElement('button');
      card.className = 'strat-card tier-gold';
      card.style.borderColor = env.color;
      card.innerHTML = `
        <div>
          <div class="strat-tier" style="color:${env.color}">${env.icon} 星海投资环境</div>
          <div class="strat-name" style="margin-top:6px">${env.name}</div>
          <div class="strat-desc" style="margin-top:10px">${env.desc}</div>
        </div>
        <div style="font-size:12px;font-weight:900;color:${env.color}">选择此环境开局 →</div>
      `;
      card.onclick = () => this.selectRunEnvironment(env);
      grid.appendChild(card);
    }
    this.showModal('envModal');
  }

  selectRunEnvironment(env) {
    this.env = env;
    this.maxCmdHp = ECON.startCommanderHp + (env.effect.startHp || 0);
    this.cmdHp = this.maxCmdHp;
    this.gold = ECON.startGold + (env.effect.startGold || 0);
    this.maxInterest = env.effect.maxInterest || ECON.baseMaxInterest;
    this.freeRerollsPerRound = env.effect.freeRerollsPerRound || 0;
    this.freeRerolls = this.freeRerollsPerRound;
    if (env.effect.startItems) {
      for (let i = 0; i < env.effect.startItems; i++) {
        this.grantRandomBaseItem();
      }
    }
    this.envDraftChoices = null;
    this.runInitialized = true;
    this.rollShop(true, { guaranteeDefId: 'p01', silentJackpot: false });
    SFX.craft();
    SFX.setBgmMode('prep');
    this.hideModal('envModal');
    if (this.pendingTutorial) {
      this.pendingTutorial = false;
      this.onboardingBubbleStage = 'off';
      this.renderAll();
      this.scheduleRunSave(true);
      if (this.tutStartTimer) { clearTimeout(this.tutStartTimer); }
      this.tutStartTimer = setTimeout(() => {
        this.tutStartTimer = null;
        this.startTutorial(0);
      }, 220);
    } else {
      // Lightweight non-blocking 1-line guide bubble pointing directly at the guaranteed 3rd copy!
      this.onboardingBubbleStage = 'buy_2star';
      this.renderAll();
      this.scheduleRunSave(true);
      this.toast(`${env.icon} 投资环境已锁定 · ${env.name}`, env.desc);
    }
  }

  // ==================== MID-RUN CHECKPOINT SAVE / RESUME & RETURN HOME ====================

  buildRunSnapshot() {
    const cloneUnit = (u) => (u ? {
      uid: u.uid,
      defId: u.defId,
      stars: u.stars,
      items: Array.isArray(u.items) ? [...u.items] : [],
    } : null);
    return {
      stageIdx: this.stageIdx,
      runRankIdx: this.runRank ? this.runRank.idx : (Platform.profile.maxRankIdx || 1),
      envId: this.env ? this.env.id : ENVIRONMENTS[0].id,
      cmdHp: this.cmdHp,
      maxCmdHp: this.maxCmdHp,
      gold: this.gold,
      maxInterest: this.maxInterest,
      freeRerollsPerRound: this.freeRerollsPerRound,
      freeRerolls: this.freeRerolls,
      level: this.level,
      xp: this.xp,
      streak: this.streak,
      maxWinStreak: this.maxWinStreak,
      front: this.front.map(cloneUnit),
      back: this.back.map(cloneUnit),
      bench: this.bench.map(cloneUnit),
      items: [...this.items],
      shop: this.shop.map((o) => ({ defId: o.defId, sold: Boolean(o.sold) })),
      shopLocked: Boolean(this.shopLocked),
      strategies: [...this.strategies],
      globalBuffs: { ...this.globalBuffs },
      stageHistory: { ...this.stageHistory },
      activeGuideId: this.activeGuideId || null,
      trackedSynergies: Array.from(this.trackedSynergies),
      totalKills: this.totalKills || 0,
      totalGoldEarned: this.totalGoldEarned || 0,
      suppliesClaimed: this.suppliesClaimed || 0,
      totalGraze: this.totalGraze || 0,
      totalAceGraze: this.totalAceGraze || 0,
      lastRoundGraze: this.lastRoundGraze || 0,
      missedInterestCount: this.missedInterestCount || 0,
      seenFiveCostDefs: Array.from(this.seenFiveCostDefs || []),
      seenMaxSynergies: Array.from(this.seenMaxSynergies || []),
      totalDamageMap: JSON.parse(JSON.stringify(this.totalDamageMap || {})),
      lastDpsList: Array.isArray(this.lastDpsList) ? this.lastDpsList.map((d) => ({ ...d })) : [],
      lastDpsStageLabel: this.lastDpsStageLabel || '',
      lastDpsWon: this.lastDpsWon,
      lastDpsDuration: this.lastDpsDuration || 0,
      pendingStrategyChoice: Boolean(this.pendingStrategyChoice),
      pendingStrategyPicks: Array.isArray(this.pendingStrategyPicks) ? [...this.pendingStrategyPicks] : null,
      pendingLossAirdrop: Boolean(this.pendingLossAirdrop),
      cachedSupplyStageId: this.cachedSupplyStageId || null,
      cachedSupplyBundles: Array.isArray(this.cachedSupplyBundles) ? JSON.parse(JSON.stringify(this.cachedSupplyBundles)) : null,
      uidSeq: this.uidSeq,
      savedAt: Date.now(),
    };
  }

  scheduleRunSave(immediate = false) {
    if (!this.runInitialized || this.cmdHp <= 0) {
      return;
    }
    if (this.phase !== 'prep' && this.phase !== 'combat') {
      return;
    }
    if (immediate) {
      if (this.runSaveDebounceTimer) {
        clearTimeout(this.runSaveDebounceTimer);
        this.runSaveDebounceTimer = null;
      }
      Platform.saveRunCheckpoint(this.buildRunSnapshot(), { immediate: true });
      return;
    }
    if (this.runSaveDebounceTimer) {
      clearTimeout(this.runSaveDebounceTimer);
    }
    this.runSaveDebounceTimer = setTimeout(() => {
      this.runSaveDebounceTimer = null;
      if (this.runInitialized && this.cmdHp > 0 && (this.phase === 'prep' || this.phase === 'combat')) {
        Platform.saveRunCheckpoint(this.buildRunSnapshot(), { immediate: false });
      }
    }, 280);
  }

  refreshStartResumeButton() {
    const btnResume = document.getElementById('btnResumeGame');
    const btnStart = document.getElementById('btnStartGame');
    const ctaBlock = document.getElementById('heroCtaBlock');
    if (!btnResume || !btnStart) {
      return;
    }
    const snap = Platform.cachedRunCheckpoint || Platform.loadLocalRunCheckpoint();
    if (Platform.isValidRunSnapshot(snap)) {
      const stage = STAGES[snap.stageIdx] || STAGES[0];
      btnResume.style.display = 'inline-flex';
      btnResume.textContent = `▶️ 继续征程（${stage.id} · ❤️${snap.cmdHp} · Lv.${snap.level || 3}）`;
      btnStart.className = 'btn-ghost btn-new-run';
      btnStart.removeAttribute('style');
      btnStart.textContent = '🚀 开启新挑战';
      if (ctaBlock) { ctaBlock.classList.add('has-resume'); }
    } else {
      btnResume.style.display = 'none';
      btnStart.className = 'btn-gold btn-hero-launch';
      btnStart.removeAttribute('style');
      btnStart.textContent = '🚀 立即出击 · 冲刺星海';
      if (ctaBlock) { ctaBlock.classList.remove('has-resume'); }
    }
  }

  resumeSavedRun() {
    if (this.combat) {
      this.combat.stop();
    }
    const snap = Platform.cachedRunCheckpoint || Platform.loadLocalRunCheckpoint();
    if (!Platform.isValidRunSnapshot(snap)) {
      this.startNewRun(false);
      return;
    }
    SFX.unlock();
    SFX.victory();
    this.resetRunState();

    let maxUidNum = Math.max(1, Number(snap.uidSeq) || 1);
    const restoreUnit = (raw) => {
      if (!raw || typeof raw !== 'object' || !UNIT_MAP[raw.defId]) {
        return null;
      }
      const m = typeof raw.uid === 'string' ? raw.uid.match(/^u(\d+)$/) : null;
      if (m) {
        maxUidNum = Math.max(maxUidNum, Number(m[1]) + 1);
      }
      const uid = raw.uid || `u${maxUidNum++}`;
      const stars = Math.max(1, Math.min(3, Number(raw.stars) || 1));
      const items = (Array.isArray(raw.items) ? raw.items : []).filter((id) => Boolean(ALL_ITEMS[id])).slice(0, 3);
      return { uid, defId: raw.defId, stars, items };
    };
    const restoreArr = (arr, len) => Array.from({ length: len }, (_, i) => (
      Array.isArray(arr) && arr[i] ? restoreUnit(arr[i]) : null
    ));

    this.runRank = getRankByIdx(snap.runRankIdx || Platform.profile.maxRankIdx);
    this.env = ENVIRONMENTS.find((e) => e.id === snap.envId) || ENVIRONMENTS[0];
    this.stageIdx = Math.max(0, Math.min(STAGES.length - 1, Number(snap.stageIdx) || 0));
    this.maxCmdHp = Math.max(1, Number(snap.maxCmdHp) || ECON.startCommanderHp);
    this.cmdHp = Math.max(1, Math.min(this.maxCmdHp, Number(snap.cmdHp) || this.maxCmdHp));
    this.gold = Math.max(0, Number(snap.gold) || 0);
    this.maxInterest = Math.max(1, Number(snap.maxInterest) || ECON.baseMaxInterest);
    this.freeRerollsPerRound = Math.max(0, Number(snap.freeRerollsPerRound) || 0);
    this.freeRerolls = Math.max(0, Number(snap.freeRerolls) || 0);
    this.level = Math.max(1, Math.min(10, Number(snap.level) || ECON.startLevel));
    this.xp = Math.max(0, Number(snap.xp) || 0);
    this.streak = Number(snap.streak) || 0;
    this.maxWinStreak = Math.max(0, Number(snap.maxWinStreak) || 0);

    this.front = restoreArr(snap.front, 4);
    this.back = restoreArr(snap.back, 6);
    this.bench = restoreArr(snap.bench, 9);
    this.uidSeq = Math.max(maxUidNum, Number(snap.uidSeq) || 1);
    this.items = (Array.isArray(snap.items) ? snap.items : []).filter((id) => Boolean(ALL_ITEMS[id]));
    this.shop = (Array.isArray(snap.shop) && snap.shop.length > 0)
      ? snap.shop.filter((o) => o && UNIT_MAP[o.defId]).map((o) => ({ defId: o.defId, sold: Boolean(o.sold) }))
      : [];
    this.shopLocked = Boolean(snap.shopLocked);
    this.strategies = (Array.isArray(snap.strategies) ? snap.strategies : []).filter((id) => STRATEGIES.some((s) => s.id === id));
    this.globalBuffs = { ...this.globalBuffs, ...(snap.globalBuffs || {}) };
    this.stageHistory = snap.stageHistory && typeof snap.stageHistory === 'object' ? { ...snap.stageHistory } : {};
    this.activeGuideId = snap.activeGuideId && GUIDE_COMPS.some((g) => g.id === snap.activeGuideId) ? snap.activeGuideId : null;
    this.trackedSynergies = new Set((Array.isArray(snap.trackedSynergies) ? snap.trackedSynergies : []).filter((id) => Boolean(SYNERGIES[id])));
    this.totalKills = Number(snap.totalKills) || 0;
    this.totalGoldEarned = Number(snap.totalGoldEarned) || 0;
    this.suppliesClaimed = Number(snap.suppliesClaimed) || 0;
    this.totalGraze = Number(snap.totalGraze) || 0;
    this.totalAceGraze = Number(snap.totalAceGraze) || 0;
    this.lastRoundGraze = Number(snap.lastRoundGraze) || 0;
    this.missedInterestCount = Number(snap.missedInterestCount) || 0;
    this.seenFiveCostDefs = new Set(Array.isArray(snap.seenFiveCostDefs) ? snap.seenFiveCostDefs : []);
    this.seenMaxSynergies = new Set(Array.isArray(snap.seenMaxSynergies) ? snap.seenMaxSynergies : []);
    this.totalDamageMap = snap.totalDamageMap && typeof snap.totalDamageMap === 'object'
      ? JSON.parse(JSON.stringify(snap.totalDamageMap))
      : {};
    this.lastDpsList = Array.isArray(snap.lastDpsList) ? snap.lastDpsList : [];
    this.lastDpsStageLabel = snap.lastDpsStageLabel || '';
    this.lastDpsWon = snap.lastDpsWon ?? null;
    this.lastDpsDuration = Number(snap.lastDpsDuration) || 0;
    this.pendingStrategyChoice = Boolean(snap.pendingStrategyChoice);
    this.pendingStrategyPicks = Array.isArray(snap.pendingStrategyPicks) ? [...snap.pendingStrategyPicks] : null;
    this.pendingLossAirdrop = Boolean(snap.pendingLossAirdrop);
    this.cachedSupplyStageId = snap.cachedSupplyStageId || null;
    this.cachedSupplyBundles = Array.isArray(snap.cachedSupplyBundles) ? snap.cachedSupplyBundles : null;

    // Safeguard: ensure at least 1 ship exists on board or bench
    if (this.getAllUnitsWithLoc().length === 0) {
      this.front[1] = this.createUnit('p01');
    }
    this.inspectedUnit = this.front.find(Boolean) || this.back.find(Boolean) || this.bench.find(Boolean) || null;
    this.runInitialized = true;
    this.phase = 'prep';
    SFX.setBgmMode('prep');

    if (this.shop.length === 0) {
      this.rollShop(true, { silentJackpot: true });
    }

    this.hideModal('startModal');
    this.hideModal('settleModal');
    this.hideModal('helpModal');
    this.hideModal('homeConfirmModal');
    this.hideModal('envModal');
    this.hideModal('lossAirdropModal');
    this.closeMobileDrawer();
    this.setPrepView();
    this.renderAll();

    if (this.pendingStrategyChoice) {
      this.openStrategyModal();
    } else if (this.pendingLossAirdrop) {
      this.openLossAirdropModal();
    }

    const curStage = STAGES[this.stageIdx] || STAGES[0];
    this.toast(`▶️ 已继续征程 · ${curStage.id}`, `❤️ ${this.cmdHp}/${this.maxCmdHp} · 🪙 ${this.gold} 星币 · Lv.${this.level} 棋盘已无缝恢复！`);
  }

  hideTutorialSilently() {
    if (this.tutStartTimer) {
      clearTimeout(this.tutStartTimer);
      this.tutStartTimer = null;
    }
    this.tutActive = false;
    const layer = document.getElementById('tutLayer');
    if (layer) { layer.classList.remove('show'); }
    const goldWrap = document.getElementById('goldWrap');
    if (goldWrap) { goldWrap.classList.remove('open'); }
  }

  requestReturnHome() {
    this.hideModal('helpModal');
    if (this.phase === 'home') {
      this.refreshStartResumeButton();
      this.showModal('startModal');
      return;
    }
    if (this.phase === 'combat' && this.combat && this.combat.running) {
      const stage = STAGES[this.stageIdx] || STAGES[0];
      const desc = document.getElementById('homeConfirmDesc');
      if (desc) {
        desc.innerHTML = `当前正在进行 <b>${stage.id} ${stripStagePrefix(stage.name)}</b> 空战！返回大厅将中止本波作战并安全退回本波备战状态（所有战机、装备与星币已自动保存，随时可点击「▶️ 继续征程」续玩）。`;
      }
      this.showModal('homeConfirmModal');
      return;
    }
    if (this.phase === 'prep') {
      if (this.runInitialized && this.cmdHp > 0) {
        this.scheduleRunSave(true);
      }
      this.hideTutorialSilently();
      this.hidePlaneTransition();
      this.clearUndoSell();
      this.closeMobileDrawer();
      ['envModal', 'strategyModal', 'supplyModal', 'encounterModal', 'lossAirdropModal', ...this.getClosableModalIds()].forEach((id) => {
        this.hideModal(id);
      });
      this.phase = 'home';
      SFX.setBgmMode('home');
      this.refreshStartResumeButton();
      this.showModal('startModal');
      if (this.runInitialized) {
        this.toast('🏠 进度已自动保存', '随时点击「▶️ 继续征程」即可恢复当前棋盘！');
      }
      return;
    }
    this.hideModal('settleModal');
    this.phase = 'home';
    SFX.setBgmMode('home');
    this.refreshStartResumeButton();
    this.showModal('startModal');
  }

  confirmCombatReturnHome() {
    if (this.combat && this.combat.running) {
      this.combat.stop();
    }
    this.activeEncounterTier = null;
    this.activeEncounterAffix = null;
    this.userPausedCombat = false;
    this.autoPausedCombat = false;
    this.phase = 'prep';
    this.setPrepView();
    this.renderAll();
    if (this.runInitialized && this.cmdHp > 0) {
      this.scheduleRunSave(true);
    }
    this.hideModal('homeConfirmModal');
    this.phase = 'home';
    SFX.setBgmMode('home');
    this.refreshStartResumeButton();
    this.showModal('startModal');
    this.toast('🏠 已安全退回大厅', '已保留当前波次开战前的完整编队与经济进度！');
  }

  restartRunNow() {
    if (this.combat && this.combat.running) {
      this.combat.stop();
    }
    this.activeEncounterTier = null;
    this.activeEncounterAffix = null;
    this.userPausedCombat = false;
    this.autoPausedCombat = false;
    this.clearUndoSell();
    this.hideTutorialSilently();
    this.hidePlaneTransition();
    this.closeMobileDrawer();
    ['homeConfirmModal', 'helpModal', 'strategyModal', 'supplyModal', 'encounterModal', 'envModal', 'settleModal', 'lossAirdropModal'].forEach((id) => {
      this.hideModal(id);
    });
    this.startNewRun(false);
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

  getRerollCost() {
    if (this.globalBuffs && this.globalBuffs.rerollCost1) {
      return 1;
    }
    if (this.env && this.env.effect && typeof this.env.effect.rerollCostOverride === 'number') {
      return this.env.effect.rerollCostOverride;
    }
    return ECON.rerollCost;
  }

  getCurrentInterest() {
    if (this.globalBuffs && this.globalBuffs.noInterest) {
      return 0;
    }
    return Math.min(this.maxInterest, Math.floor(this.gold / 10));
  }

  getShopOddsForLevel(lvl) {
    const odds = [...(SHOP_ODDS[lvl] || SHOP_ODDS[10])];
    if (this.env && this.env.effect && this.env.effect.highTierBoost && lvl >= 5) {
      // Shift +9% to 4-cost and +7% to 5-cost from lower tiers while strictly preserving sum === 100%!
      const add4 = 9;
      const add5 = 7;
      let toDeduct = add4 + add5;
      const floors = [2, 4, 6];
      for (let i = 0; i < 3 && toDeduct > 0; i++) {
        const take = Math.min(toDeduct, Math.max(0, odds[i] - floors[i]));
        odds[i] -= take;
        toDeduct -= take;
      }
      const actualAdded = (add4 + add5) - toDeduct;
      const real5 = Math.min(add5, actualAdded);
      const real4 = Math.max(0, actualAdded - real5);
      odds[3] += real4;
      odds[4] += real5;
    }
    return odds;
  }

  getShopOdds() {
    return this.getShopOddsForLevel(this.level);
  }

  getOwnedEquivCopies(defId) {
    let total = 0;
    for (const x of this.getAllUnitsWithLoc()) {
      if (x.unit.defId !== defId) {
        continue;
      }
      total += x.unit.stars >= 3 ? 9 : (x.unit.stars === 2 ? 3 : 1);
    }
    return total;
  }

  getPoolTotalForCost(cost) {
    const map = ECON.poolCopiesByCost || { '1': 22, '2': 18, '3': 15, '4': 12, '5': 9 };
    return Number(map[String(cost)] || 12);
  }

  getPoolRemaining(defId, extraUsedMap = null) {
    const def = UNIT_MAP[defId];
    if (!def) {
      return 0;
    }
    const maxCopies = this.getPoolTotalForCost(def.cost);
    const owned = this.getOwnedEquivCopies(defId);
    const inShop = extraUsedMap ? (extraUsedMap[defId] || 0) : 0;
    return Math.max(0, maxCopies - owned - inShop);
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

  pickUnitByOdds(extraUsedMap = null) {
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
    // Authentic HSR Finite Shared Pool + 3★ Exclusion!
    const maxed = this.getMaxed3StarDefIds();
    const weightedPick = (candidates) => {
      const entries = candidates
        .map((u) => ({ u, rem: this.getPoolRemaining(u.id, extraUsedMap) }))
        .filter((e) => e.rem > 0);
      if (entries.length === 0) {
        return null;
      }
      const sumW = entries.reduce((s, e) => s + e.rem, 0);
      let roll = Math.random() * sumW;
      for (const e of entries) {
        roll -= e.rem;
        if (roll <= 0) {
          return e.u;
        }
      }
      return entries[entries.length - 1].u;
    };

    let chosen = weightedPick(UNITS.filter((u) => u.cost === cost && !maxed.has(u.id)));
    if (!chosen) {
      chosen = weightedPick(UNITS.filter((u) => !maxed.has(u.id)));
    }
    if (!chosen) {
      const fallback = UNITS.filter((u) => u.cost === cost);
      chosen = fallback[Math.floor(Math.random() * fallback.length)] || UNITS[0];
    }
    return chosen;
  }

  clearShopPreview() {
    this.previewShopDefId = null;
    this.previewShopLocked = false;
  }

  rollShop(free = false, opts = {}) {
    if (!free) {
      const rCost = this.getRerollCost();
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
    this.clearShopPreview();
    this.shop = [];
    const usedInThisRoll = {};
    for (let i = 0; i < 5; i++) {
      const def = this.pickUnitByOdds(usedInThisRoll);
      usedInThisRoll[def.id] = (usedInThisRoll[def.id] || 0) + 1;
      this.shop.push({ defId: def.id, sold: false });
    }
    // Guarantee Turn-1 3rd copy of starter pair so player experiences instant 2★ explosion within 15s!
    if (opts && opts.guaranteeDefId && !this.shop.some((o) => o.defId === opts.guaranteeDefId)) {
      this.shop[0] = { defId: opts.guaranteeDefId, sold: false };
    }
    this.shopLocked = false;
    this.shopRollSeq = (this.shopRollSeq || 0) + 1;

    // Detect Jackpot rolls (5-Cost Legendary Mars OR 2/3, 8/9听牌/instant star-up card) -> play crisp jackpot chime!
    if (!opts || !opts.silentJackpot) {
      let hasJackpot = false;
      for (const offer of this.shop) {
        const def = UNIT_MAP[offer.defId];
        if (!def) { continue; }
        const owned = this.getOwnedEquivCopies(def.id);
        const starPlan = this.getShopInstantStarUpInfo(def.id);
        if (def.cost >= 5 || owned === 2 || owned === 8 || Boolean(starPlan)) {
          hasJackpot = true;
          break;
        }
      }
      if (hasJackpot) {
        SFX.shopJackpot();
      }
    }

    this.renderAll();
    if (!free) {
      this.scheduleRunSave();
    }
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
    const calcInterestHurt = (count, totalCost) => {
      if (count <= 1 || this.gold < totalCost) {
        return false;
      }
      const curInt = Math.min(this.maxInterest, Math.floor(this.gold / 10));
      const singleInt = Math.min(this.maxInterest, Math.floor((this.gold - def.cost) / 10));
      const multiInt = Math.min(this.maxInterest, Math.floor((this.gold - totalCost) / 10));
      return curInt > multiInt && singleInt > multiInt;
    };
    // Check direct 3★ first!
    const needFor3 = 9 - ownedEquiv;
    if (needFor3 >= 1 && needFor3 <= shopIndices.length) {
      const totalCost = needFor3 * def.cost;
      return {
        targetStars: 3,
        count: needFor3,
        totalCost,
        affordable: this.gold >= totalCost,
        hurtsInterest: calcInterestHurt(needFor3, totalCost),
        shopIndices,
        hasExisting: ownedEquiv > 0,
        mergesIntoOwnedSlot: ownedEquiv > 0,
      };
    }
    // Check direct 2★! Note: buying 3 copies when owned1 === 0 creates a BRAND-NEW 2★ unit (needs a slot even if owned2 >= 1!)
    const needFor2 = 3 - owned1;
    if (needFor2 >= 1 && needFor2 <= shopIndices.length) {
      const totalCost = needFor2 * def.cost;
      return {
        targetStars: 2,
        count: needFor2,
        totalCost,
        affordable: this.gold >= totalCost,
        hurtsInterest: calcInterestHurt(needFor2, totalCost),
        shopIndices,
        hasExisting: ownedEquiv > 0,
        mergesIntoOwnedSlot: owned1 > 0,
      };
    }
    return null;
  }

  trimBenchSafely() {
    while (this.bench.length > 9) {
      const overflow = this.bench.pop();
      if (!overflow) {
        continue;
      }
      const emptyIdx = this.bench.findIndex((x) => !x);
      if (emptyIdx !== -1) {
        this.bench[emptyIdx] = overflow;
      } else {
        // Failsafe: never silently destroy a unit — refund full equivalent gold & return gear!
        const def = UNIT_MAP[overflow.defId];
        if (overflow.items && overflow.items.length > 0) {
          this.items.push(...overflow.items);
        }
        if (def) {
          const refund = getUnitSellRefund(def, overflow.stars);
          this.gold += refund;
          this.toast(`💰 备战席已满折算`, `${def.name} 自动折算为 +${refund} 星币`);
        }
      }
    }
  }

  buyShopSlot(idx, forceInstantStar = false) {
    if (this.phase !== 'prep') {
      return;
    }
    const offer = this.shop[idx];
    if (!offer || offer.sold) {
      return;
    }
    const def = UNIT_MAP[offer.defId];

    // Clicking card body or pressing 1~5 ALWAYS buys strictly 1 card safely (never stealth-breaks interest!).
    // Multi-card instant star-up ONLY executes when explicitly clicking the dedicated bottom gold button (forceInstantStar === true)!
    const starPlan = this.getShopInstantStarUpInfo(def.id);
    if (forceInstantStar && starPlan && starPlan.affordable && starPlan.count >= 2) {
      const emptyBenchIdx = this.bench.findIndex((x) => !x);
      const canAutoDeploy = !this.isDefIdDeployed(def.id)
        && this.getDeployedCount() < this.getMaxDeploy()
        && this.findEmptyPreferredSlot(def) !== null;
      const needsNewSlot = !starPlan.mergesIntoOwnedSlot;
      if (needsNewSlot && emptyBenchIdx === -1 && !canAutoDeploy) {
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
        if (k === 0 && needsNewSlot && canAutoDeploy) {
          const target = this.findEmptyPreferredSlot(def);
          this.setSlot(target.zone, target.idx, u);
        } else if (k === 0 && needsNewSlot && emptyBenchIdx !== -1) {
          this.bench[emptyBenchIdx] = u;
        } else {
          this.bench.push(u);
        }
      }

      this.tryMergeUnits(def.id);
      this.trimBenchSafely();
      Platform.unlockAchievements('instant_star_buy');
      this.toast(
        `⚡ 一键直购升 ${starPlan.targetStars}★ · ${def.name}`,
        `已购齐 ${starPlan.count} 张（共扣 ${starPlan.totalCost} 星币）直接升星！`
      );
      this.checkNewFiveCostHype(def);
      this.checkSynergyAchievements();
      this.clearShopPreview();
      this.rightPanelTab = 'inspect';
      this.inspectedUnit = this.getAllUnitsWithLoc().find((x) => x.unit.defId === def.id)?.unit || null;
      this.renderAll();
      this.scheduleRunSave();
      this.notifyTutorialAction('buy');
      return;
    }

    if (this.gold < def.cost) {
      this.toast('星币不足', `招募 ${def.name} 需要 ${def.cost} 星币`);
      return;
    }

    // Standard single-copy safe purchase (only pays def.cost; naturally auto-merges if this is the 3rd/9th copy!)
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
    this.trimBenchSafely();

    this.checkNewFiveCostHype(def);
    this.checkSynergyAchievements();
    this.clearShopPreview();
    this.rightPanelTab = 'inspect';
    this.inspectedUnit = this.getAllUnitsWithLoc().find((x) => x.unit.defId === def.id)?.unit || newUnit;
    this.renderAll();
    this.scheduleRunSave();
    this.notifyTutorialAction('buy');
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
          // Priority: front > back > bench (lower slot index kept so bench 0..8 beats temp overflow!)
          const prio = { front: 0, back: 1, bench: 2 };
          matches.sort((a, b) => (prio[a.zone] - prio[b.zone]) || (a.idx - b.idx));
          const keep = matches[0];
          const consumed = matches.slice(1, 3);

          // Collect all items safely & detect any auto-synthesized advanced gear
          const allItems = [...keep.unit.items];
          for (const c of consumed) {
            allItems.push(...c.unit.items);
            this.setSlot(c.zone, c.idx, null);
          }
          const beforeAdv = {};
          for (const id of allItems) {
            if (ADV_ITEMS[id]) { beforeAdv[id] = (beforeAdv[id] || 0) + 1; }
          }
          keep.unit.stars = star + 1;
          keep.unit.items = [];
          for (const itId of allItems) {
            this.equipItemOnUnit(keep.unit, itId, true);
          }
          const afterAdv = {};
          for (const id of keep.unit.items) {
            if (ADV_ITEMS[id]) { afterAdv[id] = (afterAdv[id] || 0) + 1; }
          }
          const synthesizedNames = [];
          for (const [id, cnt] of Object.entries(afterAdv)) {
            const diff = cnt - (beforeAdv[id] || 0);
            for (let k = 0; k < diff; k++) {
              synthesizedNames.push(ADV_ITEMS[id].name);
            }
          }

          const def = UNIT_MAP[defId];
          this.justMergedUid = keep.unit.uid;
          this.justMergedAt = Date.now();
          SFX.starUp(keep.unit.stars);
          const starStr = '★'.repeat(keep.unit.stars);
          this.toast(`✨ 三合一升星 · ${def.name} ${starStr}`, '战力与弹幕形态大幅进化！');

          // Advance lightweight Turn-1 onboarding bubble after player experiences their first 2★ explosion!
          if (this.onboardingBubbleStage === 'buy_2star') {
            this.onboardingBubbleStage = 'launch_1_1';
          }

          if (synthesizedNames.length > 0) {
            SFX.craft();
            this.toast(`⚙️ 升星触发装备合成`, `散件自动锻造为：${synthesizedNames.join('、')}！`);
          }

          if (keep.unit.stars >= 3) {
            Platform.unlockAchievements('three_star_ace');
            if (def.isMars) {
              Platform.unlockAchievements('mars_three_star');
            }
            this.showHypeBanner({
              img: ASSETS[def.sprite],
              kicker: def.isMars ? '👑 MYTHIC 3★ MARS WARLORD' : '✨ 3★ ULTIMATE EVOLUTION',
              title: `${def.name} ★★★ 终极觉醒！`,
              sub: '高能核爆弹幕形态已解锁 · 全场战力颠覆！',
              tier: 'prismatic',
            });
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
    this.scheduleRunSave();
  }

  gainXp(amount, levelUpDirect = false) {
    if (this.level >= 10) {
      return;
    }
    if (levelUpDirect) {
      // Preserve & carry over existing XP when leveling directly (e.g. fast_level strategy)!
      this.level = Math.min(10, this.level + 1);
      while (this.level < 10 && this.xp >= LEVEL_XP[this.level]) {
        this.xp -= LEVEL_XP[this.level];
        this.level++;
      }
      if (this.level >= 10) {
        this.xp = 0;
      }
      SFX.starUp(2);
      this.toast(`⬆️ 编队晋升 Lv.${this.level}`, `最大出战人口提升至 ${this.getMaxDeploy()}！（原有经验已完整保留）`);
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

  unequipAllFromUnit(unit) {
    if (this.phase !== 'prep' || !unit || unit.items.length === 0) {
      return;
    }
    this.items.push(...unit.items);
    unit.items = [];
    SFX.reroll();
    this.toast('🔧 拆装完成', `${UNIT_MAP[unit.defId].name} 的装备已全部卸回军械库`);
    this.renderAll();
    this.scheduleRunSave();
  }

  handleSlotClick(zone, idx) {
    if (this.phase !== 'prep') {
      return;
    }
    const unit = this.getSlot(zone, idx);
    this.clearShopPreview();
    if (unit) {
      this.rightPanelTab = 'inspect';
    }

    // 1. Equip selected inventory item onto clicked unit
    if (this.selectedItemIdx !== null) {
      if (unit) {
        const itemId = this.items[this.selectedItemIdx];
        if (itemId && this.equipItemOnUnit(unit, itemId, false)) {
          this.items.splice(this.selectedItemIdx, 1);
          this.selectedItemIdx = null;
          this.inspectedUnit = unit;
          this.renderAll();
          this.scheduleRunSave();
          return;
        }
      }
      this.selectedItemIdx = null;
      this.renderAll();
      return;
    }

    // 2. Move / Swap units
    if (!this.selectedSlot) {
      if (unit) {
        this.selectedSlot = { zone, idx };
        this.inspectedUnit = unit;
        this.syncSelectionOnly();
      }
      return;
    }

    const src = this.selectedSlot;
    if (src.zone === zone && src.idx === idx) {
      this.selectedSlot = null;
      this.syncSelectionOnly();
      return;
    }
    this.moveOrSwapUnits(src.zone, src.idx, zone, idx);
  }

  syncSelectionOnly() {
    this.renderBoard();
    this.renderInspector();
    // Update sell button visibility in shop dock without re-rendering shop cards (zero flicker!)
    const sellBtn = document.getElementById('btnSellUnit');
    const subCtrlRow = document.getElementById('shopSubCtrlRow');
    const selUnit = this.selectedSlot ? this.getSlot(this.selectedSlot.zone, this.selectedSlot.idx) : null;
    if (sellBtn) {
      if (selUnit) {
        sellBtn.style.display = 'inline-flex';
        sellBtn.className = 'mini-ctrl-btn sell-active';
        sellBtn.textContent = `💰 售+${getUnitSellRefund(UNIT_MAP[selUnit.defId], selUnit.stars)}`;
        if (subCtrlRow) { subCtrlRow.classList.remove('no-sell'); }
      } else {
        sellBtn.style.display = 'none';
        sellBtn.className = 'mini-ctrl-btn';
        sellBtn.textContent = '💰 出售';
        if (subCtrlRow) { subCtrlRow.classList.add('no-sell'); }
      }
    }
  }

  moveOrSwapUnits(srcZone, srcIdx, dstZone, dstIdx) {
    if (srcZone === dstZone && srcIdx === dstIdx) {
      this.selectedSlot = null;
      this.renderAll();
      return false;
    }
    const srcUnit = this.getSlot(srcZone, srcIdx);
    const dstUnit = this.getSlot(dstZone, dstIdx);
    if (!srcUnit) {
      this.selectedSlot = null;
      this.renderAll();
      return false;
    }

    const movingToBoard = (dstZone === 'front' || dstZone === 'back') && srcZone === 'bench' && !dstUnit;
    if (movingToBoard && this.getDeployedCount() >= this.getMaxDeploy()) {
      this.toast('出战人口已满', `当前 Lv.${this.level} 最多出战 ${this.getMaxDeploy()} 架，可先升级或拖拽替换已有战机`);
      this.selectedSlot = null;
      this.renderAll();
      return false;
    }

    // Strict Unique-Deployment Invariant: at most 1 copy of each fighter across front + back combined!
    const srcIsBoard = srcZone === 'front' || srcZone === 'back';
    const dstIsBoard = dstZone === 'front' || dstZone === 'back';
    if (!srcIsBoard && dstIsBoard) {
      const ignoreUid = dstUnit ? dstUnit.uid : null;
      if (this.isDefIdDeployed(srcUnit.defId, ignoreUid)) {
        this.toast('⚠️ 同名战机限上阵 1 架', `场上已部署【${UNIT_MAP[srcUnit.defId].name}】，前台与后台合计同种战机仅可上阵 1 架！`);
        this.selectedSlot = null;
        this.renderAll();
        return false;
      }
    } else if (srcIsBoard && !dstIsBoard && dstUnit) {
      if (this.isDefIdDeployed(dstUnit.defId, srcUnit.uid)) {
        this.toast('⚠️ 同名战机限上阵 1 架', `场上已部署【${UNIT_MAP[dstUnit.defId].name}】，前台与后台合计同种战机仅可上阵 1 架！`);
        this.selectedSlot = null;
        this.renderAll();
        return false;
      }
    }

    this.setSlot(dstZone, dstIdx, srcUnit);
    this.setSlot(srcZone, srcIdx, dstUnit || null);
    this.selectedSlot = null;
    this.inspectedUnit = srcUnit;
    SFX.buy();
    this.checkSynergyAchievements();
    this.renderAll();
    this.scheduleRunSave();
    return true;
  }

  quickToggleUnitRow(unit) {
    if (this.phase !== 'prep' || !unit) {
      return;
    }
    const loc = this.getAllUnitsWithLoc().find((x) => x.unit.uid === unit.uid);
    if (!loc) {
      return;
    }
    const def = UNIT_MAP[unit.defId];
    if (loc.zone === 'bench') {
      if (this.isDefIdDeployed(unit.defId)) {
        this.toast('⚠️ 同名战机限上阵 1 架', `场上已部署【${def.name}】`);
        return;
      }
      if (this.getDeployedCount() >= this.getMaxDeploy()) {
        this.toast('出战人口已满', `升级到 Lv.${Math.min(10, this.level + 1)} 或替换已有战机`);
        return;
      }
      const target = this.findEmptyPreferredSlot(def);
      if (target) {
        this.moveOrSwapUnits('bench', loc.idx, target.zone, target.idx);
      }
      return;
    }
    const otherZone = loc.zone === 'front' ? 'back' : 'front';
    const emptyIdx = this[otherZone].findIndex((x) => !x);
    if (emptyIdx !== -1) {
      this.moveOrSwapUnits(loc.zone, loc.idx, otherZone, emptyIdx);
    } else {
      this.toast(`${otherZone === 'front' ? '前台' : '后台'}席位已满`, '可直接拖拽到目标战机上互换位置');
    }
  }

  getUnitLocation(unit) {
    if (!unit) {
      return null;
    }
    return this.getAllUnitsWithLoc().find((x) => x.unit.uid === unit.uid) || null;
  }

  updateDragVisuals(activeUnit = null) {
    const overlay = document.getElementById('sellDropOverlay');
    const txt = document.getElementById('sellDropText');
    if (!overlay) {
      return;
    }
    if (activeUnit) {
      const def = UNIT_MAP[activeUnit.defId];
      const refund = getUnitSellRefund(def, activeUnit.stars);
      txt.textContent = `松手出售【${def.name} ${'★'.repeat(activeUnit.stars)}】返还 +${refund} 星币（装备自动退库）`;
      overlay.classList.add('active');
    } else {
      overlay.classList.remove('active', 'drag-over');
    }
  }

  applyUnitDragPreferredHints(def, srcZone) {
    if (!def) {
      return;
    }
    const canAddToBoard = srcZone !== 'bench'
      || (!this.isDefIdDeployed(def.id) && this.getDeployedCount() < this.getMaxDeploy());
    document.querySelectorAll('.unit-slot').forEach((el) => {
      if (el.classList.contains('occupied')) {
        return;
      }
      const dz = el.dataset.zone;
      const dstIsBoard = dz === 'front' || dz === 'back';
      const canPlaceHere = !dstIsBoard || canAddToBoard;
      if (!canPlaceHere) {
        return;
      }
      if (dstIsBoard && dz === def.prefRow) {
        el.classList.add('target-pref');
        el.innerHTML = '<span class="slot-empty-label pref-drop">✓ 赋能位</span>';
      } else {
        el.classList.add('target-hint');
      }
    });
  }

  createTouchDragGhost(type, data, stars = 1) {
    const ghost = document.createElement('div');
    if (type === 'unit') {
      ghost.className = 'touch-drag-ghost unit-ghost';
      ghost.innerHTML = `
        <span class="tdg-stars">${'★'.repeat(Math.max(1, stars))}</span>
        <img src="${ASSETS[data.sprite]}" alt="${data.name}" />
        <span class="tdg-name">${data.name}</span>
      `;
    } else {
      ghost.className = `touch-drag-ghost item-ghost${data.tier === 'adv' ? ' adv' : ''}`;
      ghost.innerHTML = `
        <img src="${ASSETS[data.icon]}" alt="${data.name}" />
        <span class="tdg-name">${data.name}</span>
      `;
    }
    document.body.appendChild(ghost);
    return ghost;
  }

  cancelTouchDrag() {
    const td = this.touchDrag;
    if (!td) {
      return;
    }
    if (td.ghostEl && td.ghostEl.parentNode) {
      td.ghostEl.remove();
    }
    if (td.sourceEl) {
      td.sourceEl.classList.remove('dragging');
    }
    if (td.hoverEl) {
      td.hoverEl.classList.remove('drag-over');
    }
    const leftPanel = document.getElementById('leftPanel');
    if (leftPanel) {
      leftPanel.classList.remove('touch-drag-passthrough');
    }
    const wasActive = td.active;
    const hadDrawerClosed = td.drawerAutoClosed;
    this.touchDrag = null;
    if (wasActive) {
      this.dragState = null;
      this.selectedItemIdx = null;
      this.updateDragVisuals(null);
      if (hadDrawerClosed) {
        this.closeMobileDrawer();
      }
    }
  }

  handleTouchDragPointerDown(e, payload) {
    if (e.pointerType !== 'touch' || this.phase !== 'prep' || this.hasOpenModal()) {
      return;
    }
    if (this.touchDrag) {
      return;
    }
    this.touchDrag = {
      ...payload,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      active: false,
      drawerAutoClosed: false,
      ghostEl: null,
      hoverEl: null,
    };
  }

  handleTouchDragPointerMove(e) {
    const td = this.touchDrag;
    if (!td || e.pointerId !== td.pointerId) {
      return;
    }
    if (this.phase !== 'prep' || this.hasOpenModal()) {
      this.cancelTouchDrag();
      return;
    }

    const dist = Math.hypot(e.clientX - td.startX, e.clientY - td.startY);
    if (!td.active) {
      if (dist <= 12) {
        return;
      }
      td.active = true;
      this.setSynergyHoverHighlight(null);
      if (td.type === 'unit') {
        const curUnit = this.getSlot(td.zone, td.idx);
        if (!curUnit) {
          this.cancelTouchDrag();
          return;
        }
        const def = UNIT_MAP[curUnit.defId];
        this.dragState = { type: 'unit', zone: td.zone, idx: td.idx };
        this.selectedSlot = null;
        this.selectedItemIdx = null;
        this.inspectedUnit = curUnit;
        if (td.sourceEl) {
          td.sourceEl.classList.add('dragging');
        }
        this.updateDragVisuals(curUnit);
        this.applyUnitDragPreferredHints(def, td.zone);
        td.ghostEl = this.createTouchDragGhost('unit', def, curUnit.stars);
      } else if (td.type === 'item') {
        const itemId = this.items[td.itemIdx];
        const it = itemId ? ALL_ITEMS[itemId] : null;
        if (!it) {
          this.cancelTouchDrag();
          return;
        }
        this.dragState = { type: 'item', itemIdx: td.itemIdx };
        this.selectedSlot = null;
        this.selectedItemIdx = td.itemIdx;
        if (td.sourceEl) {
          td.sourceEl.classList.add('dragging');
        }
        td.ghostEl = this.createTouchDragGhost('item', it, 0);
        this.renderBoard();
      }
    }

    if (e.cancelable) {
      e.preventDefault();
    }
    if (td.ghostEl) {
      td.ghostEl.style.left = `${e.clientX}px`;
      td.ghostEl.style.top = `${e.clientY - 36}px`;
    }

    // Auto-collapse mobile armory drawer as soon as dragged item leaves armory grid or drawer bounds!
    if (td.type === 'item' && this.openDrawer === 'armory' && !td.drawerAutoClosed) {
      const leftPanel = document.getElementById('leftPanel');
      const equipGrid = document.getElementById('equipGrid');
      let leftDrawerBounds = false;
      if (leftPanel) {
        const r = leftPanel.getBoundingClientRect();
        const pad = 6;
        if (e.clientX > r.right - pad || e.clientX < r.left + pad || e.clientY > r.bottom - pad || e.clientY < r.top + pad) {
          leftDrawerBounds = true;
        }
      }
      if (!leftDrawerBounds && equipGrid && dist > 26) {
        const gr = equipGrid.getBoundingClientRect();
        if (e.clientX > gr.right + 8 || e.clientX < gr.left - 8 || e.clientY > gr.bottom + 8 || e.clientY < gr.top - 8) {
          leftDrawerBounds = true;
        }
      }
      if (leftDrawerBounds && leftPanel) {
        td.drawerAutoClosed = true;
        leftPanel.classList.add('touch-drag-passthrough');
        const backdrop = document.getElementById('drawerBackdrop');
        if (backdrop) {
          backdrop.classList.remove('show');
        }
      }
    }

    const hit = document.elementFromPoint(e.clientX, e.clientY);
    if (td.hoverEl) {
      td.hoverEl.classList.remove('drag-over');
      td.hoverEl = null;
    }
    if (hit) {
      if (td.type === 'unit') {
        const sellHit = hit.closest('#sellDropOverlay');
        const slotHit = hit.closest('.unit-slot');
        if (sellHit) {
          sellHit.classList.add('drag-over');
          td.hoverEl = sellHit;
        } else if (slotHit) {
          slotHit.classList.add('drag-over');
          td.hoverEl = slotHit;
        }
      } else if (td.type === 'item') {
        const slotHit = hit.closest('.unit-slot.occupied');
        if (slotHit) {
          slotHit.classList.add('drag-over');
          td.hoverEl = slotHit;
        }
      }
    }
  }

  handleTouchDragPointerEnd(e, isCancel = false) {
    const td = this.touchDrag;
    if (!td || e.pointerId !== td.pointerId) {
      return;
    }
    if (!td.active) {
      this.touchDrag = null;
      return;
    }
    if (e.cancelable) {
      e.preventDefault();
    }
    this.suppressTouchClickUntil = Date.now() + 380;

    const hit = !isCancel ? document.elementFromPoint(e.clientX, e.clientY) : null;
    if (td.ghostEl && td.ghostEl.parentNode) {
      td.ghostEl.remove();
    }
    if (td.sourceEl) {
      td.sourceEl.classList.remove('dragging');
    }
    if (td.hoverEl) {
      td.hoverEl.classList.remove('drag-over');
    }
    const leftPanel = document.getElementById('leftPanel');
    if (leftPanel) {
      leftPanel.classList.remove('touch-drag-passthrough');
    }

    this.touchDrag = null;
    this.dragState = null;
    this.updateDragVisuals(null);
    if (td.drawerAutoClosed) {
      this.closeMobileDrawer();
    }

    if (td.type === 'unit') {
      const sellHit = hit && hit.closest('#sellDropOverlay');
      const slotHit = hit && hit.closest('.unit-slot');
      if (sellHit) {
        this.sellSelectedUnit({ zone: td.zone, idx: td.idx });
      } else if (slotHit) {
        const dstZone = slotHit.dataset.zone;
        const dstIdx = Number(slotHit.dataset.idx);
        if (dstZone && !Number.isNaN(dstIdx)) {
          this.moveOrSwapUnits(td.zone, td.idx, dstZone, dstIdx);
        } else {
          this.renderBoard();
        }
      } else {
        this.renderBoard();
      }
    } else if (td.type === 'item') {
      const slotHit = hit && hit.closest('.unit-slot.occupied');
      if (slotHit) {
        const dstZone = slotHit.dataset.zone;
        const dstIdx = Number(slotHit.dataset.idx);
        const dstUnit = this.getSlot(dstZone, dstIdx);
        const itemId = this.items[td.itemIdx];
        if (dstUnit && itemId && this.equipItemOnUnit(dstUnit, itemId, false)) {
          this.items.splice(td.itemIdx, 1);
          this.selectedItemIdx = null;
          this.inspectedUnit = dstUnit;
          this.renderAll();
          this.scheduleRunSave();
          return;
        }
      }
      this.selectedItemIdx = null;
      this.renderEquipment();
      this.renderBoard();
    }
  }

  getCurrentSquadEstimate(isBoss = false) {
    const { active } = this.computeSynergies();
    return estimateSquadCombatStats({
      frontUnits: this.front.filter(Boolean),
      backUnits: this.back.filter(Boolean),
      syns: active,
      globalBuffs: this.globalBuffs,
      env: this.env,
      gold: this.gold,
      cmdHp: this.cmdHp,
      isBoss,
    });
  }

  getNextRoundIncomeBreakdown() {
    const stage = STAGES[this.stageIdx];
    const base = stage ? stage.baseGold : 5;
    const interest = this.getCurrentInterest();
    const nextWinStreak = this.streak >= 0 ? this.streak + 1 : 1;
    const streakGold = getStreakGold(nextWinStreak) + (nextWinStreak >= 2 ? (this.env.effect.winStreakGold || 0) : 0);
    let mintGold = 0;
    for (const u of [...this.front, ...this.back].filter(Boolean)) {
      for (const itId of u.items) {
        if (ALL_ITEMS[itId] && ALL_ITEMS[itId].stats.roundGold) {
          mintGold += ALL_ITEMS[itId].stats.roundGold;
        }
      }
    }
    const winGold = stage && stage.type === 'supply' ? 0 : (ECON.winBaseBonusGold + (this.globalBuffs.winGold || 0));
    const total = base + interest + streakGold + mintGold + winGold;
    const nextThresholdGold = (interest + 1) * 10;
    const needForNextInterest = interest < this.maxInterest ? Math.max(0, nextThresholdGold - this.gold) : 0;
    return { base, interest, streakGold, mintGold, winGold, total, needForNextInterest };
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
          if (advId !== 'omni') {
            this.showHypeBanner({
              img: ASSETS[adv.icon],
              kicker: '⚙️ ULTIMATE GEAR FORGED',
              title: `神装锻造 · ${adv.name}`,
              sub: adv.desc,
              tier: 'gold',
            });
          }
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
        this.toast('装备槽已满', '每架战机最多穿戴 3 件装备，点选该战机后可在右侧「🔧 卸装」重配');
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

  showHypeBanner({ img, kicker, title, sub, tier = 'gold' }) {
    const el = document.getElementById('hypeBanner');
    if (!el) {
      return;
    }
    if (this.hypeTimer) {
      clearTimeout(this.hypeTimer);
      this.hypeTimer = null;
    }
    const imgEl = document.getElementById('hypeImg');
    if (imgEl && img) { imgEl.src = img; }
    document.getElementById('hypeKicker').textContent = kicker || '✨ LEGENDARY MOMENT';
    document.getElementById('hypeTitle').textContent = title || '';
    document.getElementById('hypeSub').textContent = sub || '';

    el.classList.remove('show', 'tier-gold', 'tier-prismatic', 'tier-cyan');
    void el.offsetWidth;
    el.classList.add('show', `tier-${tier}`);

    // Non-blocking micro screen shake + metallic resonance chord!
    const app = document.getElementById('app');
    if (app) {
      app.classList.remove('hype-shake');
      void app.offsetWidth;
      app.classList.add('hype-shake');
      setTimeout(() => app.classList.remove('hype-shake'), 280);
    }
    SFX.hypeChord(tier === 'prismatic' ? 'prismatic' : 'gold');

    this.hypeTimer = setTimeout(() => {
      el.classList.remove('show');
      this.hypeTimer = null;
    }, 920);
  }

  checkNewFiveCostHype(def) {
    if (!def || def.cost < 5 || !this.seenFiveCostDefs) {
      return;
    }
    if (!this.seenFiveCostDefs.has(def.id)) {
      this.seenFiveCostDefs.add(def.id);
      this.showHypeBanner({
        img: ASSETS[def.sprite],
        kicker: '👑 5-COST LEGENDARY MARS MECHA',
        title: `传奇战神降临 · ${def.name}`,
        sub: def.skillDesc,
        tier: 'prismatic',
      });
    }
  }

  clearUndoSell() {
    if (this.undoSellInterval) {
      clearInterval(this.undoSellInterval);
      this.undoSellInterval = null;
    }
    this.undoSellState = null;
    const bar = document.getElementById('undoSellBar');
    if (bar) { bar.classList.remove('show'); }
  }

  showUndoSellBar(snapshot) {
    this.clearUndoSell();
    this.undoSellState = snapshot;
    const bar = document.getElementById('undoSellBar');
    const txt = document.getElementById('undoSellText');
    const fill = document.getElementById('undoSellTimerFill');
    if (!bar || !txt || !fill) {
      return;
    }
    const def = UNIT_MAP[snapshot.unit.defId];
    const starStr = '★'.repeat(snapshot.unit.stars);
    txt.textContent = `已出售【${def.name} ${starStr}】(+${snapshot.refund}币)`;
    fill.style.width = '100%';
    bar.classList.add('show');

    const totalMs = 3500;
    const startedAt = Date.now();
    this.undoSellInterval = setInterval(() => {
      if (!this.undoSellState || this.phase !== 'prep') {
        this.clearUndoSell();
        return;
      }
      const left = Math.max(0, totalMs - (Date.now() - startedAt));
      fill.style.width = `${(left / totalMs) * 100}%`;
      if (left <= 0) {
        this.clearUndoSell();
      }
    }, 50);
  }

  undoLastSell() {
    if (this.phase !== 'prep' || !this.undoSellState) {
      this.clearUndoSell();
      return;
    }
    const snap = this.undoSellState;
    const def = UNIT_MAP[snap.unit.defId];
    if (this.gold < snap.refund) {
      this.toast('星币不足，无法撤销', `撤销出售需要退回 ${snap.refund} 星币`);
      return;
    }

    // Find restore slot (prefer original slot if still empty & legal, else any empty bench slot)
    let dstZone = null;
    let dstIdx = -1;
    const origIsBoard = snap.zone === 'front' || snap.zone === 'back';
    if (!this.getSlot(snap.zone, snap.idx) && (!origIsBoard || (this.getDeployedCount() < this.getMaxDeploy() && !this.isDefIdDeployed(snap.unit.defId)))) {
      dstZone = snap.zone;
      dstIdx = snap.idx;
    } else {
      const bi = this.bench.findIndex((x) => !x);
      if (bi !== -1) {
        dstZone = 'bench';
        dstIdx = bi;
      }
    }
    if (!dstZone) {
      this.toast('机库已满，无法撤销', '请先腾出 1 个空位再撤销出售');
      return;
    }

    this.gold -= snap.refund;
    const restoredItems = [];
    for (const itId of snap.unit.items) {
      const idxInInv = this.items.lastIndexOf(itId);
      if (idxInInv !== -1) {
        this.items.splice(idxInInv, 1);
        restoredItems.push(itId);
      }
    }
    const restored = {
      uid: snap.unit.uid,
      defId: snap.unit.defId,
      stars: snap.unit.stars,
      items: restoredItems,
    };
    this.setSlot(dstZone, dstIdx, restored);
    this.inspectedUnit = restored;
    this.clearUndoSell();
    SFX.undo();
    this.toast(`↩️ 已无损撤销出售`, `【${def.name} ${'★'.repeat(restored.stars)}】与全部装备已完美还原！`);
    this.renderAll();
    this.scheduleRunSave();
  }

  sellSelectedUnit(explicitLoc = null) {
    if (this.phase !== 'prep') {
      return;
    }
    const loc = explicitLoc || this.selectedSlot;
    if (!loc) {
      this.toast('请先选中战机', '点选任意战机后再按 [E] 或拖到底栏出售（右键用于查看详情，不会误卖）');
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
    const refund = getUnitSellRefund(def, unit.stars);
    const shouldProtect = unit.stars >= 2 || def.cost >= 5;
    const undoSnap = shouldProtect
      ? {
        unit: { uid: unit.uid, defId: unit.defId, stars: unit.stars, items: [...unit.items] },
        zone: loc.zone,
        idx: loc.idx,
        refund,
      }
      : null;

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
    this.toast(`💰 出售 ${def.name}`, `回收 +${refund} 星币，装备已退回军械库${shouldProtect ? '（3.5秒内可一键撤销）' : ''}`);
    if (undoSnap) {
      this.showUndoSellBar(undoSnap);
    }
    this.renderAll();
    this.scheduleRunSave();
  }

  autoDeployBest() {
    if (this.phase !== 'prep') {
      return;
    }
    const allLoc = this.getAllUnitsWithLoc();
    if (allLoc.length === 0) {
      return;
    }

    const activeGuide = this.activeGuideId ? GUIDE_COMPS.find((c) => c.id === this.activeGuideId) : null;
    const guideCarries = activeGuide ? new Set(activeGuide.carries) : null;
    const guideAll = activeGuide ? new Set([...activeGuide.frontUnits, ...activeGuide.backUnits]) : null;

    const unitPowerScore = (u) => {
      const def = UNIT_MAP[u.defId];
      const advItems = u.items.filter((id) => Boolean(ADV_ITEMS[id])).length;
      const baseItems = u.items.length - advItems;
      let score = u.stars * 28 + def.cost * 8 + advItems * 14 + baseItems * 6;
      if (def.isMars) { score += 10; }
      if (guideCarries && guideCarries.has(u.defId)) {
        score += 36;
      } else if (guideAll && guideAll.has(u.defId)) {
        score += 22;
      }
      for (const sId of def.synergies) {
        if (this.trackedSynergies.has(sId)) {
          score += 7;
        }
      }
      return score;
    };

    const evalSynergyScore = (defIdList) => {
      const counts = {};
      for (const dId of defIdList) {
        for (const sId of UNIT_MAP[dId].synergies) {
          counts[sId] = (counts[sId] || 0) + 1;
        }
      }
      let total = 0;
      for (const [sId, cnt] of Object.entries(counts)) {
        const syn = SYNERGIES[sId];
        if (!syn) {
          continue;
        }
        let activeLv = 0;
        for (let i = 0; i < syn.levels.length; i++) {
          if (cnt >= syn.levels[i]) {
            activeLv = i + 1;
          }
        }
        if (activeLv > 0) {
          total += activeLv * 26 + (activeLv >= syn.levels.length ? 16 : 0);
          if (sId === 'mars') {
            total += activeLv * 12;
          }
        }
        const nextThreshold = syn.levels.find((lv) => lv > cnt);
        if (nextThreshold && cnt === nextThreshold - 1) {
          total += 6;
        }
      }
      return total;
    };

    // Keep the strongest single instance per unique defId as board candidate; duplicates go straight to bench
    const bestByDef = new Map();
    const dupBench = [];
    for (const x of allLoc) {
      const u = x.unit;
      const prev = bestByDef.get(u.defId);
      if (!prev) {
        bestByDef.set(u.defId, u);
      } else {
        const curRank = u.stars * 100 + u.items.filter((id) => Boolean(ADV_ITEMS[id])).length * 10 + u.items.length;
        const prevRank = prev.stars * 100 + prev.items.filter((id) => Boolean(ADV_ITEMS[id])).length * 10 + prev.items.length;
        if (curRank > prevRank) {
          dupBench.push(prev);
          bestByDef.set(u.defId, u);
        } else {
          dupBench.push(u);
        }
      }
    }

    const remaining = Array.from(bestByDef.values());
    const cap = Math.min(10, this.getMaxDeploy());
    const chosenFront = [];
    const chosenBack = [];
    const chosenDefIds = [];

    const pickRowForUnit = (def) => {
      if (def.prefRow === 'front') {
        if (chosenFront.length < 4) { return 'front'; }
        if (chosenBack.length < 6) { return 'back'; }
        return null;
      }
      if (chosenBack.length < 6) { return 'back'; }
      if (chosenFront.length < 4) { return 'front'; }
      return null;
    };

    // Step 1: Guarantee at least 1 frontline lead (prefer prefRow === 'front', seeded by power + synergy partners)
    if (cap >= 1 && remaining.length > 0) {
      const frontPool = remaining.filter((u) => UNIT_MAP[u.defId].prefRow === 'front');
      const seedPool = frontPool.length > 0 ? frontPool : remaining;
      let bestSeed = seedPool[0];
      let bestSeedScore = -Infinity;
      for (const u of seedPool) {
        const def = UNIT_MAP[u.defId];
        let partnerBonus = 0;
        for (const sId of def.synergies) {
          const partners = remaining.filter((o) => o !== u && UNIT_MAP[o.defId].synergies.includes(sId)).length;
          if (partners > 0) {
            partnerBonus += 6 + Math.min(2, partners) * 3;
          }
        }
        const sc = unitPowerScore(u) + evalSynergyScore([u.defId]) + partnerBonus;
        if (sc > bestSeedScore) {
          bestSeedScore = sc;
          bestSeed = u;
        }
      }
      chosenFront.push(bestSeed);
      chosenDefIds.push(bestSeed.defId);
      remaining.splice(remaining.indexOf(bestSeed), 1);
    }

    // Step 2: Greedy seat-by-seat selection maximizing power + marginal synergy tiers + 1-step pair lookahead!
    while (chosenDefIds.length < cap && remaining.length > 0) {
      const curSynScore = evalSynergyScore(chosenDefIds);
      const seatsLeft = cap - chosenDefIds.length;
      const curCounts = {};
      for (const dId of chosenDefIds) {
        for (const sId of UNIT_MAP[dId].synergies) {
          curCounts[sId] = (curCounts[sId] || 0) + 1;
        }
      }

      let bestIdx = -1;
      let bestRow = null;
      let bestScore = -Infinity;

      for (let i = 0; i < remaining.length; i++) {
        const u = remaining[i];
        const def = UNIT_MAP[u.defId];
        const row = pickRowForUnit(def);
        if (!row) {
          continue;
        }
        const marginalSyn = evalSynergyScore([...chosenDefIds, u.defId]) - curSynScore;
        const empBonus = row === def.prefRow ? 10 : -8;

        let lookahead = 0;
        if (seatsLeft >= 2) {
          for (const sId of def.synergies) {
            const syn = SYNERGIES[sId];
            if (!syn) { continue; }
            const nextCnt = (curCounts[sId] || 0) + 1;
            if (syn.levels.includes(nextCnt + 1)) {
              const hasPartner = remaining.some((o, oi) => oi !== i && UNIT_MAP[o.defId].synergies.includes(sId));
              if (hasPartner) {
                lookahead += 9;
              }
            }
          }
        }

        const totalScore = unitPowerScore(u) + marginalSyn + empBonus + lookahead;
        if (totalScore > bestScore) {
          bestScore = totalScore;
          bestIdx = i;
          bestRow = row;
        }
      }

      if (bestIdx === -1) {
        break;
      }
      const picked = remaining.splice(bestIdx, 1)[0];
      if (bestRow === 'front') {
        chosenFront.push(picked);
      } else {
        chosenBack.push(picked);
      }
      chosenDefIds.push(picked.defId);
    }

    // Assign slots centered nicely (front: [1, 2, 0, 3], back: [2, 3, 1, 4, 0, 5])
    this.front = [null, null, null, null];
    this.back = [null, null, null, null, null, null];
    this.bench = new Array(9).fill(null);

    const frontOrder = [1, 2, 0, 3];
    chosenFront.forEach((u, i) => {
      if (i < frontOrder.length) {
        this.front[frontOrder[i]] = u;
      }
    });
    const backOrder = [2, 3, 1, 4, 0, 5];
    chosenBack.forEach((u, i) => {
      if (i < backOrder.length) {
        this.back[backOrder[i]] = u;
      }
    });

    const leftover = [...remaining, ...dupBench].sort((a, b) => unitPowerScore(b) - unitPowerScore(a));
    leftover.forEach((u, i) => {
      if (i < 9) {
        this.bench[i] = u;
      } else {
        this.bench.push(u);
      }
    });
    this.trimBenchSafely();

    this.selectedSlot = null;
    this.clearShopPreview();
    SFX.buy();
    this.checkSynergyAchievements();
    this.renderAll();

    const { list } = this.computeSynergies();
    const activeNames = list.filter((x) => x.level > 0).map((x) => `${x.syn.name}(${x.count})`);
    const synTxt = activeNames.length > 0 ? `激活 ${activeNames.slice(0, 3).join(' · ')}${activeNames.length > 3 ? '…' : ''}` : '已按最优战力与推荐排站位';
    this.toast(`⚡ 智能编队完成（${chosenDefIds.length}/${cap} 人口）`, activeGuide ? `贴合【${activeGuide.name}】· ${synTxt}` : synTxt);
    this.scheduleRunSave();
  }

  quickFillSpareSlots() {
    if (this.phase !== 'prep') {
      return;
    }
    const spare = this.getMaxDeploy() - this.getDeployedCount();
    if (spare <= 0) {
      return;
    }
    const benchEntries = [];
    this.bench.forEach((u, idx) => {
      if (u && !this.isDefIdDeployed(u.defId)) {
        benchEntries.push({ unit: u, idx });
      }
    });
    if (benchEntries.length === 0) {
      this.toast('备战席无可上阵战机', '当前暂无未重名的备战战机，可在下方商店招募新战机上阵');
      return;
    }

    const activeGuide = this.activeGuideId ? GUIDE_COMPS.find((c) => c.id === this.activeGuideId) : null;
    const guideAll = activeGuide ? new Set([...activeGuide.frontUnits, ...activeGuide.backUnits]) : null;
    const scoreOf = (u) => {
      const def = UNIT_MAP[u.defId];
      const advCnt = u.items.filter((id) => Boolean(ADV_ITEMS[id])).length;
      return u.stars * 25 + def.cost * 8 + advCnt * 12 + u.items.length * 4 + (guideAll && guideAll.has(u.defId) ? 20 : 0);
    };
    benchEntries.sort((a, b) => scoreOf(b.unit) - scoreOf(a.unit));

    const deployedNames = [];
    let left = spare;
    for (const entry of benchEntries) {
      if (left <= 0) {
        break;
      }
      if (this.isDefIdDeployed(entry.unit.defId)) {
        continue;
      }
      const def = UNIT_MAP[entry.unit.defId];
      const target = this.findEmptyPreferredSlot(def);
      if (!target) {
        break;
      }
      this.setSlot(target.zone, target.idx, entry.unit);
      this.bench[entry.idx] = null;
      this.inspectedUnit = entry.unit;
      deployedNames.push(def.name);
      left--;
    }

    if (deployedNames.length > 0) {
      this.selectedSlot = null;
      this.clearShopPreview();
      SFX.buy();
      this.checkSynergyAchievements();
      this.renderAll();
      this.scheduleRunSave();
      this.toast(`⚡ 快捷补齐上阵 +${deployedNames.length} 架`, `已自动部署至推荐排：${deployedNames.join('、')}`);
    }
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
    if ([...this.front, ...this.back].some((u) => u && UNIT_MAP[u.defId]?.isMars)) {
      Platform.unlockAchievements('mars_awakening');
    }
    // Trigger cinematic hype banner the first time any max-tier synergy is activated this run!
    if (this.runInitialized && this.seenMaxSynergies) {
      for (const x of list) {
        if (x.level >= x.syn.levels.length && !this.seenMaxSynergies.has(x.syn.id)) {
          this.seenMaxSynergies.add(x.syn.id);
          const repUnit = [...this.front, ...this.back].find((u) => u && UNIT_MAP[u.defId]?.synergies.includes(x.syn.id));
          const repSprite = repUnit ? ASSETS[UNIT_MAP[repUnit.defId].sprite] : ASSETS.sp_m02;
          const bonusTxt = x.syn.bonuses[x.level - 1]?.text || x.syn.desc;
          this.showHypeBanner({
            img: repSprite,
            kicker: '✦ MAX SYNERGY ACTIVATED',
            title: `顶阶大羁绊 · ${x.syn.name}(${x.count})`,
            sub: bonusTxt,
            tier: 'cyan',
          });
          break;
        }
      }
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
      return { status: 'invalid' };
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
      return { status: 'refunded', def, gold: def.cost };
    }
    this.tryMergeUnits(defId);
    this.trimBenchSafely();
    this.checkNewFiveCostHype(def);
    this.checkSynergyAchievements();
    return { status: 'granted', def };
  }

  grantRandomMars() {
    const maxed = this.getMaxed3StarDefIds();
    const allMars = UNITS.filter((u) => u.isMars);
    const avail = allMars.filter((u) => !maxed.has(u.id));
    const pool = avail.length > 0 ? avail : allMars;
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
      this.cachedSupplyBundles = generateSupplyBundles(stage.plane, Boolean(stage.isPreBoss), this.getMaxed3StarDefIds());
      this.scheduleRunSave(true);
    }
    document.getElementById('supplyModalTitle').textContent = `📦 ${stage.id} ${stripStagePrefix(stage.name)} · 三选一`;
    const grid = document.getElementById('supplyGrid');
    grid.innerHTML = '';

    const activeGuide = this.activeGuideId ? GUIDE_COMPS.find((c) => c.id === this.activeGuideId) : null;
    const guideAllUnits = activeGuide ? new Set([...activeGuide.frontUnits, ...activeGuide.backUnits]) : null;
    const guideCarries = activeGuide ? new Set(activeGuide.carries) : null;

    const tierColor = { silver: '#93c5fd', gold: '#ffe08a', prismatic: '#f472b6' };
    for (const pack of this.cachedSupplyBundles) {
      const card = document.createElement('button');
      card.className = `strat-card tier-${pack.tier}`;

      const packCounts = {};
      for (const uId of pack.units) {
        packCounts[uId] = (packCounts[uId] || 0) + 1;
      }
      const unitChips = pack.units.map((uId) => {
        const u = UNIT_MAP[uId];
        const owned = this.getOwnedEquivCopies(uId);
        const addCnt = packCounts[uId] || 1;
        let tagsHtml = '';
        if (owned < 9 && owned + addCnt >= 9) {
          tagsHtml += '<em class="chip-tag star">⚡升3★</em>';
        } else if (owned < 3 && owned + addCnt >= 3) {
          tagsHtml += '<em class="chip-tag star">⚡升2★</em>';
        } else if (owned > 0 && owned < 3) {
          tagsHtml += `<em class="chip-tag owned">已有 ${owned}/3</em>`;
        } else if (owned >= 3 && owned < 9) {
          tagsHtml += `<em class="chip-tag owned">已有 ${owned}/9</em>`;
        }
        if (guideCarries && guideCarries.has(uId)) {
          tagsHtml += '<em class="chip-tag guide">👑主C</em>';
        } else if (guideAllUnits && guideAllUnits.has(uId)) {
          tagsHtml += '<em class="chip-tag guide">⭐攻略</em>';
        }
        return `<span class="pack-chip" style="border-color:var(--cost-${u.cost})"><img src="${ASSETS[u.icon]}" /><span>${u.name}</span>${tagsHtml}</span>`;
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
    let mintGold = 0;
    for (const u of [...this.front, ...this.back].filter(Boolean)) {
      for (const itId of u.items) {
        if (ALL_ITEMS[itId] && ALL_ITEMS[itId].stats.roundGold) {
          mintGold += ALL_ITEMS[itId].stats.roundGold;
        }
      }
    }
    for (const uId of pack.units) {
      this.grantUnitSafely(uId);
    }
    for (const itId of pack.items) {
      this.items.push(itId);
    }
    const gainedGold = stage.baseGold + interest + (pack.gold || 0) + mintGold;
    this.gold += gainedGold;
    this.totalGoldEarned += gainedGold;
    this.freeRerolls += (pack.freeRolls || 0) + this.freeRerollsPerRound;

    this.cachedSupplyBundles = null;
    this.cachedSupplyStageId = null;
    this.suppliesClaimed = (this.suppliesClaimed || 0) + 1;
    if (this.suppliesClaimed >= 3) {
      Platform.unlockAchievements('supply_collector');
    }
    this.stageHistory[stage.id] = 'supply';
    this.stageIdx = Math.min(STAGES.length - 1, this.stageIdx + 1);
    this.gainXp(ECON.passiveXpPerRound, false);
    if (!this.shopLocked) {
      this.rollShop(true);
    } else {
      this.shopLocked = false;
    }

    SFX.craft();
    this.hideModal('supplyModal');
    this.renderAll();
    this.scheduleRunSave(true);
    const mintTxt = mintGold > 0 ? ` + 印钞${mintGold}` : '';
    this.toast(`📦 补给领取成功 · ${pack.name}`, `含战机与装备打包 + 利息${mintTxt}总计 +${gainedGold} 星币，已推进至 ${STAGES[this.stageIdx].id}！`);
  }

  openEncounterModal() {
    const stage = STAGES[this.stageIdx];
    const est = this.getCurrentSquadEstimate(false);
    // Assign 3 distinct special enemy affixes per encounter stage (cached so peeking doesn't re-roll)
    if (this.cachedEncounterStageId !== stage.id || !Array.isArray(this.cachedEncounterAffixes)) {
      const pool = [...ENCOUNTER_AFFIXES];
      const picked = [];
      for (let i = 0; i < ENCOUNTER_TIERS.length; i++) {
        const idx = Math.floor(Math.random() * pool.length);
        picked.push(pool.splice(idx, 1)[0] || ENCOUNTER_AFFIXES[i % ENCOUNTER_AFFIXES.length]);
      }
      this.cachedEncounterStageId = stage.id;
      this.cachedEncounterAffixes = picked;
    }

    document.getElementById('encounterModalTitle').textContent = `⚔️ ${stage.id} ${stripStagePrefix(stage.name)} · 自选悬赏难度`;
    document.getElementById('encounterLead').innerHTML =
      `你当前预计实战输出 <b style="color:var(--gold)">${formatCompactNum(est.totalDps)}/s</b> · 护盾 <b style="color:var(--cyan)">${formatCompactNum(est.maxShield)}</b>。每档均附带不同敌方词条，高危风险大但回报拉满：`;
    const grid = document.getElementById('encounterGrid');
    grid.innerHTML = '';

    ENCOUNTER_TIERS.forEach((tier, tIdx) => {
      const affix = this.cachedEncounterAffixes[tIdx] || ENCOUNTER_AFFIXES[0];
      const reqDps = getStageRequiredDps(stage, this.runRank, tier, affix);
      const ratio = est.totalDps / Math.max(1, reqDps);
      const assess = ratio >= 1.2
        ? { cls: 'ok', txt: '✅ 火力压制 · 稳拿' }
        : (ratio >= 0.95 ? { cls: 'even', txt: '⚖️ 势均力敌 · 可拼' } : { cls: 'warn', txt: '⚠️ 火力偏低 · 搏命' });

      const card = document.createElement('button');
      card.className = `strat-card ${tier.tierClass}`;
      const rewards = [
        `<span class="pack-chip gold-chip">🪙 +${tier.bonusGold} 星币</span>`,
        tier.rewardBase > 0 ? `<span class="pack-chip">⚙️ 散件 ×${tier.rewardBase}</span>` : '',
        tier.rewardAdv > 0 ? `<span class="pack-chip adv-gear">👑 进阶神装 ×${tier.rewardAdv}</span>` : '',
        tier.rewardUnitCost > 0 ? `<span class="pack-chip">✈️ ${tier.rewardUnitCost}费+战机</span>` : '',
      ].join('');
      const tierDesc = buildEncounterTierDesc(tier);

      card.innerHTML = `
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
            <span class="strat-tier" style="color:${tier.color}">⚔️ ${tier.badge}</span>
            <span class="readiness-pill ${assess.cls}">${assess.txt}</span>
          </div>
          <div class="enc-stars-row">
            <div class="strat-name">${tier.name}</div>
            <span class="enc-stars" title="危险星级">${tier.stars || '★★★'}</span>
          </div>
          <div class="enc-affix-chip">${affix.icon} <b>敌方词条 · ${affix.name}</b>：${affix.desc}</div>
          <div style="font-size:11px;color:#ffb3be;margin-top:5px;font-weight:700" class="num-tab">需求输出 ${formatCompactNum(reqDps)}/s · 血量×${(tier.hpMult * (affix.hpMult || 1)).toFixed(2)} · 火力×${tier.dmgMult}</div>
          <div class="pack-items-row">${rewards}</div>
          <div class="strat-desc" style="margin-top:7px">${tierDesc}</div>
        </div>
        <div style="font-size:12px;font-weight:900;color:${tier.color}">接受悬赏立即出击 →</div>
      `;
      card.onclick = () => {
        this.activeEncounterTier = tier;
        this.activeEncounterAffix = affix;
        this.hideModal('encounterModal');
        this.startWaveCombat();
      };
      grid.appendChild(card);
    });
    this.showModal('encounterModal');
  }

  getBestDuplicateTarget() {
    const all = this.getAllUnitsWithLoc();
    const maxedDefIds = this.getMaxed3StarDefIds();
    const byDef = new Map();

    for (const x of all) {
      const u = x.unit;
      if (u.stars >= 3 || maxedDefIds.has(u.defId)) {
        continue;
      }
      const def = UNIT_MAP[u.defId];
      if (!def) {
        continue;
      }
      let entry = byDef.get(u.defId);
      if (!entry) {
        entry = {
          defId: u.defId,
          def,
          maxStars: u.stars,
          star1Count: 0,
          ownedEquiv: this.getOwnedEquivCopies(u.defId),
          isDeployed: false,
          itemCount: 0,
        };
        byDef.set(u.defId, entry);
      }
      if (u.stars > entry.maxStars) { entry.maxStars = u.stars; }
      if (u.stars === 1) { entry.star1Count++; }
      if (x.zone === 'front' || x.zone === 'back') { entry.isDeployed = true; }
      entry.itemCount += u.items.length;
    }

    const candidates = Array.from(byDef.values());
    if (candidates.length === 0) {
      return null;
    }

    // Priority: 1) Ready for 3★ (8/9) -> 2) Ready for 2★ (2/3) -> 3) Bench 1★ pair merge (5/9) -> 4) Highest stars -> 5) Highest cost -> 6) Deployed/Items
    candidates.sort((a, b) => {
      const readyTier = (e) => {
        if (e.ownedEquiv === 8) { return 3; }
        if (e.ownedEquiv === 2) { return 2; }
        if (e.star1Count >= 2) { return 1; }
        return 0;
      };
      return (readyTier(b) - readyTier(a))
        || (b.maxStars - a.maxStars)
        || (b.def.cost - a.def.cost)
        || ((b.isDeployed ? 1 : 0) - (a.isDeployed ? 1 : 0))
        || (b.itemCount - a.itemCount);
    });
    return candidates[0];
  }

  duplicateBestUnit() {
    const target = this.getBestDuplicateTarget();
    if (!target) {
      this.gold += 18;
      this.totalGoldEarned += 18;
      SFX.coin();
      return '当前全部战机均已满 3★，自动补偿 +18 星币！';
    }

    const beforeMaxStar = target.maxStars;
    const res = this.grantUnitSafely(target.defId);
    if (res && res.status === 'refunded') {
      return `机库已满且未触发合成，复制目标【${target.def.name}】自动折算为 +${res.gold} 星币！`;
    }

    const afterUnits = this.getAllUnitsWithLoc().filter((x) => x.unit.defId === target.defId);
    const afterMaxStar = afterUnits.reduce((m, x) => Math.max(m, x.unit.stars), 1);
    const afterEquiv = this.getOwnedEquivCopies(target.defId);
    if (afterMaxStar > beforeMaxStar) {
      return `成功复制【${target.def.name}】并直接触发三合一升至 ${'★'.repeat(afterMaxStar)}！`;
    }
    const nextCap = afterEquiv < 3 ? 3 : 9;
    return `成功复制 1 架【${target.def.name}】（当前拥有 ${afterEquiv}/${nextCap}）！`;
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
    // Project best backline unit as temporary combat vanguard WITHOUT permanently mutating this.front / this.back!
    let combatFront = frontUnits;
    let combatBack = backUnits;
    let tempVanguardDef = null;
    if (combatFront.length === 0 && combatBack.length > 0) {
      const ranked = [...combatBack].sort((a, b) => {
        const da = UNIT_MAP[a.defId];
        const db = UNIT_MAP[b.defId];
        return (b.stars - a.stars) || ((db ? db.cost : 0) - (da ? da.cost : 0)) || (b.items.length - a.items.length);
      });
      const vanguard = ranked[0];
      tempVanguardDef = UNIT_MAP[vanguard.defId] || null;
      combatFront = [vanguard];
      combatBack = combatBack.filter((u) => u.uid !== vanguard.uid);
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
    this.clearShopPreview();
    this.clearUndoSell();
    this.clearNonAchToasts();
    if (this.onboardingBubbleStage !== 'off') {
      this.onboardingBubbleStage = 'off';
      this.renderOnboardingBubble();
    }
    if (tempVanguardDef) {
      this.toast('✈️ 临时前台领航', `前台空缺，已临时调度【${tempVanguardDef.name}】出击领航（战后自动归位后台）`);
    }
    this.userPausedCombat = false;
    this.autoPausedCombat = false;
    this.syncPauseBtn(false);
    if (this.tutActive) {
      this.finishTutorial(true);
    }
    this.scheduleRunSave(true);
    this.phase = 'combat';

    this.setCombatView();
    const { active } = this.computeSynergies();
    const stage = STAGES[this.stageIdx];

    this.combat.startBattle({
      stage,
      rank: this.runRank,
      encounterTier: this.activeEncounterTier,
      encounterAffix: this.activeEncounterAffix,
      syns: active,
      globalBuffs: this.globalBuffs,
      env: this.env,
      gold: this.gold,
      cmdHp: this.cmdHp,
      frontUnits: combatFront,
      backUnits: combatBack,
    });
  }

  onBattleEnd(res) {
    this.userPausedCombat = false;
    this.autoPausedCombat = false;
    this.clearShopPreview();
    const stage = STAGES[this.stageIdx];
    this.totalKills += res.kills;
    const roundGraze = Number(res.grazeCount) || 0;
    this.lastRoundGraze = roundGraze;
    this.totalGraze = (this.totalGraze || 0) + roundGraze;
    this.totalAceGraze = (this.totalAceGraze || 0) + (Number(res.aceGrazeCount) || 0);
    this.lastDpsList = res.dpsList || [];
    this.lastDpsStageLabel = `${stage.id} ${stripStagePrefix(stage.name)}`;
    this.lastDpsDuration = res.elapsed || stage.duration || 1;
    for (const d of res.dpsList) {
      if (!this.totalDamageMap[d.defId]) {
        this.totalDamageMap[d.defId] = { defId: d.defId, name: d.name, icon: d.icon, stars: d.stars || 1, dmg: 0 };
      }
      this.totalDamageMap[d.defId].dmg += d.dmg;
      this.totalDamageMap[d.defId].stars = Math.max(this.totalDamageMap[d.defId].stars || 1, d.stars || 1);
      if (!this.totalDamageMap[d.defId].icon && d.icon) {
        this.totalDamageMap[d.defId].icon = d.icon;
      }
    }

    // Track real missed-interest moments (holding 7/8/9, 17/18/19... below cap!) for smart settlement recap
    const interest = this.getCurrentInterest();
    if (!this.globalBuffs.noInterest && interest < this.maxInterest && (this.gold % 10) >= 7) {
      this.missedInterestCount = (this.missedInterestCount || 0) + 1;
    }

    // Mint / Goldcrown / Bountygun passive round income (deployed units only!)
    let mintGold = 0;
    for (const u of [...this.front, ...this.back].filter(Boolean)) {
      for (const itId of u.items) {
        if (ALL_ITEMS[itId] && ALL_ITEMS[itId].stats.roundGold) {
          mintGold += ALL_ITEMS[itId].stats.roundGold;
        }
      }
    }

    let streakBonus = 0;
    let cmdLoss = 0;
    let encExtraGold = 0;
    let goblinGold = 0;
    const encTier = this.activeEncounterTier;
    this.activeEncounterTier = null;
    this.activeEncounterAffix = null;
    this.cachedEncounterStageId = null;
    this.cachedEncounterAffixes = null;

    // Reward stages never punish commander HP even on timeout!
    const effectiveWin = res.won || stage.type === 'reward';
    this.lastDpsWon = effectiveWin;
    let triggered3LossAirdrop = false;

    if (effectiveWin) {
      Platform.unlockAchievements('first_sortie');
      if (stage.type !== 'reward') {
        this.streak = this.streak >= 0 ? this.streak + 1 : 1;
        this.maxWinStreak = Math.max(this.maxWinStreak, this.streak);
        if (this.maxWinStreak >= 5) {
          Platform.unlockAchievements('win_streak_5');
        }
      }
      streakBonus = getStreakGold(this.streak) + (this.streak >= 2 ? (this.env.effect.winStreakGold || 0) : 0);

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
          const maxC = encTier.rewardUnitCost >= 4 ? 5 : Math.min(4, minC + 1);
          const maxed = this.getMaxed3StarDefIds();
          const allTier = UNITS.filter((u) => u.cost >= minC && u.cost <= maxC);
          const avail = allTier.filter((u) => !maxed.has(u.id));
          const pool = avail.length > 0 ? avail : allTier;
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
      streakBonus = getStreakGold(this.streak);
      if (this.globalBuffs.goblinVault) {
        streakBonus *= 2;
        goblinGold = 6;
        this.grantRandomBaseItem();
      }
      this.lastFailReason = res.failReason || 'shield';
      if (res.bossRemainPct > 0) {
        this.lastBossRemainPct = res.bossRemainPct;
        this.lastBossName = res.bossName || (stage.boss ? stage.boss.name : '');
      }
      const baseLoss = stage.type === 'boss'
        ? ECON.defeatCmdLossBase.boss
        : (stage.type === 'encounter' ? ECON.defeatCmdLossBase.encounter : ECON.defeatCmdLossBase.normal);
      const mult = encTier ? encTier.cmdLossMult : 1.0;
      cmdLoss = Math.max(6, Math.round(baseLoss * mult * (0.35 + res.remRatio * 0.65)));
      this.cmdHp = Math.max(0, this.cmdHp - cmdLoss);
      if (this.cmdHp > 0 && this.streak <= -3 && Math.abs(this.streak) % 3 === 0) {
        triggered3LossAirdrop = true;
      }
      SFX.damage();
    }

    const winGold = effectiveWin ? (ECON.winBaseBonusGold + (this.globalBuffs.winGold || 0)) : 0;
    const roundTotalGold = stage.baseGold + interest + streakBonus + res.goldEarned + mintGold + winGold + encExtraGold + goblinGold;
    this.gold += roundTotalGold;
    this.totalGoldEarned += roundTotalGold;

    // Check defeat!
    if (this.cmdHp <= 0) {
      this.finishRun(false);
      return;
    }

    // Check final victory (cleared 3-6 Boss!)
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

    // Record true stage outcome before advancing roadmap!
    this.stageHistory[stage.id] = effectiveWin ? 'win' : 'lose';

    const prevPlane = stage.plane;
    if (effectiveWin || this.stageIdx < STAGES.length - 1) {
      this.stageIdx = Math.min(STAGES.length - 1, this.stageIdx + 1);
    }
    const nextPlane = STAGES[this.stageIdx].plane;

    // Passive XP per round & refresh free rerolls
    this.gainXp(ECON.passiveXpPerRound, false);
    this.freeRerolls += this.freeRerollsPerRound;
    let unlockedLockedShop = false;
    if (!this.shopLocked) {
      this.rollShop(true);
    } else {
      this.shopLocked = false;
      unlockedLockedShop = true;
    }

    this.phase = 'prep';
    SFX.setBgmMode('prep');
    this.userPausedCombat = false;
    this.autoPausedCombat = false;
    this.clearShopPreview();
    this.setPrepView();
    this.renderAll();

    const parts = [];
    if (stage.baseGold > 0) { parts.push(`基础${stage.baseGold}`); }
    if (interest > 0) { parts.push(`利息${interest}`); }
    if (winGold > 0) { parts.push(`胜场${winGold}`); }
    if (streakBonus > 0) { parts.push(`${this.streak < 0 ? '连败' : '连胜'}${streakBonus}`); }
    if (goblinGold > 0) { parts.push(`地精宝箱${goblinGold}+1散件`); }
    if (mintGold > 0) { parts.push(`派息${mintGold}`); }
    if (encExtraGold > 0) { parts.push(`悬赏${encExtraGold}`); }
    if (res.goldEarned > 0) { parts.push(`拾取${res.goldEarned}`); }
    const breakdown = parts.length > 0 ? `（${parts.join(' + ')}）` : '';
    const failTag = res.failReason === 'shield' ? '护盾耗尽' : (res.failReason === 'timeout' ? '作战超时' : '未能清场');
    const summaryLine = effectiveWin
      ? `收益 +${roundTotalGold} 星币${breakdown}${unlockedLockedShop ? ' · 锁定商店已保留并解锁' : ''}`
      : `${failTag} · 指挥官 -${cmdLoss} HP · 补贴 +${roundTotalGold} 星币${breakdown}`;
    this.toast(effectiveWin ? `✅ ${stage.id} ${stage.type === 'reward' ? '金库爆金满载而归！' : '战斗胜利！'}` : `⚠️ ${stage.id} 航道受挫（${failTag}）`, summaryLine);

    if (triggered3LossAirdrop) {
      this.pendingLossAirdrop = true;
    }

    if (nextPlane > prevPlane) {
      this.scheduleRunSave(true);
      this.showPlaneTransition(prevPlane, nextPlane, effectiveWin);
    } else if (stage.triggerStrategy) {
      this.pendingStrategyChoice = true;
      this.pendingStrategyPicks = null;
      this.openStrategyModal();
      this.scheduleRunSave(true);
    } else if (this.pendingLossAirdrop) {
      this.openLossAirdropModal();
      this.scheduleRunSave(true);
    } else {
      this.scheduleRunSave(true);
    }
  }

  openLossAirdropModal() {
    const lossCnt = Math.max(3, Math.abs(this.streak || 3));
    document.getElementById('lossAirdropTitle').textContent = `🪂 ${lossCnt} 连败紧急军工空投 · 逆风收菜翻盘！`;
    const grid = document.getElementById('lossAirdropGrid');
    grid.innerHTML = '';

    const options = [
      {
        id: 'adv_gear_drop',
        tier: 'prismatic',
        color: '#f472b6',
        kicker: '⚙️ 战力立竿见影',
        name: '战神神装急救箱',
        desc: '立即空投 1 件随机战神进阶神装 + 1 件简易散件，直接武装核心主C瞬间锁血反杀！',
        cta: '领取成品神装 + 散件 →',
        apply: () => {
          const advId = this.grantRandomAdvItem();
          const baseId = this.grantRandomBaseItem();
          const advName = ADV_ITEMS[advId]?.name || '进阶神装';
          const baseName = BASE_ITEMS[baseId]?.name || '简易散件';
          return `空投到账：【${advName}】+【${baseName}】已存入军械库！`;
        },
      },
      {
        id: 'gold_roll_drop',
        tier: 'gold',
        color: '#ffe08a',
        kicker: '🪙 经济梭哈翻盘',
        name: '军工黑市翻盘基金',
        desc: '立即获得 +12 星币 + 3 次免费刷新商店！立刻大搜追二追三或拉人口翻盘！',
        cta: '领取 +12 星币 + 3 免费刷 →',
        apply: () => {
          this.gold += 12;
          this.totalGoldEarned += 12;
          this.freeRerolls += 3;
          return '空投到账：+12 星币 + 3 次免费刷新！祝你一把搜出三星战神！';
        },
      },
    ];

    for (const opt of options) {
      const card = document.createElement('button');
      card.className = `strat-card tier-${opt.tier}`;
      card.innerHTML = `
        <div>
          <div class="strat-tier" style="color:${opt.color}">${opt.kicker}</div>
          <div class="strat-name" style="margin-top:5px">${opt.name}</div>
          <div class="strat-desc" style="margin-top:9px">${opt.desc}</div>
        </div>
        <div style="font-size:12px;font-weight:900;color:${opt.color}">${opt.cta}</div>
      `;
      card.onclick = () => {
        const msg = opt.apply();
        this.pendingLossAirdrop = false;
        SFX.craft();
        this.hideModal('lossAirdropModal');
        this.renderAll();
        this.scheduleRunSave(true);
        this.toast('🪂 紧急军工空投已领取！', msg);
      };
      grid.appendChild(card);
    }
    this.showModal('lossAirdropModal');
  }

  openStrategyModal() {
    const avail = STRATEGIES.filter((s) => !this.strategies.includes(s.id));
    let picks = [];
    if (Array.isArray(this.pendingStrategyPicks) && this.pendingStrategyPicks.length > 0) {
      picks = this.pendingStrategyPicks
        .map((id) => avail.find((s) => s.id === id))
        .filter(Boolean);
    }
    if (picks.length === 0) {
      const copy = [...avail];
      for (let i = 0; i < 3 && copy.length > 0; i++) {
        const r = Math.floor(Math.random() * copy.length);
        picks.push(copy.splice(r, 1)[0]);
      }
      this.pendingStrategyPicks = picks.map((p) => p.id);
    }
    const grid = document.getElementById('strategyGrid');
    grid.innerHTML = '';
    const tierName = { silver: '白银策略', gold: '黄金策略', prismatic: '棱彩终极策略' };
    const tierColor = { silver: '#93c5fd', gold: '#ffe08a', prismatic: '#f472b6' };

    for (const st of picks) {
      const card = document.createElement('button');
      card.className = `strat-card tier-${st.tier}`;
      let displayDesc = st.desc;
      if (st.id === 'fast_level' && this.level >= 10) {
        displayDesc = '你已达满级 Lv.10！选择此策略将自动转化为立即获得 +20 星币 + 3 次免费刷新！';
      } else if (st.id === 'star_dup') {
        const dupTgt = this.getBestDuplicateTarget();
        if (!dupTgt) {
          displayDesc = '当前全部战机均已满 3★！选择此策略将自动补偿 +18 星币！';
        } else {
          const nextCap = dupTgt.ownedEquiv < 3 ? 3 : 9;
          const willMerge = dupTgt.ownedEquiv === 8 || dupTgt.ownedEquiv === 2 || dupTgt.star1Count >= 2;
          displayDesc = `立即复制 1 架【${dupTgt.def.name}】（当前 ${dupTgt.ownedEquiv}/${nextCap}${willMerge ? '，可立刻三合一升星！' : ''}）；备战满席时安全折算星币不吞卡！`;
        }
      }
      card.innerHTML = `
        <div>
          <div class="strat-tier" style="color:${tierColor[st.tier]}">✦ ${tierName[st.tier]}</div>
          <div class="strat-name" style="margin-top:4px">${st.name}</div>
          <div class="strat-desc" style="margin-top:8px">${displayDesc}</div>
        </div>
        <div style="font-size:11px;font-weight:800;color:${tierColor[st.tier]}">点击选择此策略 →</div>
      `;
      card.onclick = () => {
        const customToast = st.apply(this);
        this.strategies.push(st.id);
        this.pendingStrategyChoice = false;
        this.pendingStrategyPicks = null;
        SFX.craft();
        this.hideModal('strategyModal');
        this.renderAll();
        this.scheduleRunSave(true);
        this.toast(`📊 激活策略 · ${st.name}`, customToast || st.desc);
        if (this.pendingLossAirdrop) {
          this.openLossAirdropModal();
        }
      };
      grid.appendChild(card);
    }
    this.showModal('strategyModal');
  }

  finishRun(won) {
    this.clearNonAchToasts();
    this.clearUndoSell();
    this.phase = 'settle';
    SFX.setBgmMode('home');
    this.runInitialized = false;
    this.pendingStrategyChoice = false;
    this.pendingStrategyPicks = null;
    this.pendingLossAirdrop = false;
    if (this.runSaveDebounceTimer) {
      clearTimeout(this.runSaveDebounceTimer);
      this.runSaveDebounceTimer = null;
    }
    Platform.clearRunCheckpoint();
    this.setPrepView();

    const prof = Platform.profile;
    prof.totalRuns = (prof.totalRuns || 0) + 1;
    const oldRankIdx = prof.maxRankIdx || 1;
    let newRankIdx = oldRankIdx;
    let promoMsg = '🛡️ 战败永不掉段保底已生效 · 保留当前职级，整备再战！';

    if (won) {
      prof.totalClears = (prof.totalClears || 0) + 1;
      prof.bestHp = Math.max(prof.bestHp || 0, this.cmdHp);
      Platform.unlockAchievements('first_clear');
      if (this.cmdHp >= this.maxCmdHp) {
        Platform.unlockAchievements('perfect_victory');
      }

      const pt = ECON.rankPromoThresholds || { highHp: 70, midHp: 40, highJumpMaxRankIdx: 15, midJumpMaxRankIdx: 18 };
      let step = 1;
      if (this.cmdHp >= pt.highHp && oldRankIdx <= pt.highJumpMaxRankIdx) {
        step = 3;
      } else if ((this.cmdHp >= pt.midHp && oldRankIdx <= pt.highJumpMaxRankIdx)
        || (this.cmdHp >= pt.highHp && oldRankIdx <= pt.midJumpMaxRankIdx)) {
        step = 2;
      }
      newRankIdx = Math.min(RANKS.length, oldRankIdx + step);
      if (newRankIdx > oldRankIdx) {
        prof.maxRankIdx = newRankIdx;
        prof.rankReachedAt = Date.now();
        promoMsg = step >= 3
          ? '🔥 剩血 ≥70 完美制霸 · 星铁连跳 +3 职级！'
          : (step === 2 ? '✨ 剩血 ≥40 强势通关 · 连跳 +2 职级！' : '🎉 通关黄金 18 关 · 职级晋升 +1！');
        SFX.rankUp();
      } else {
        promoMsg = '👑 已登顶全服最高职级 A8 财富造物主·20阶！';
        SFX.rankUp();
      }
    } else if (oldRankIdx <= 6) {
      // Friendly early progression for A1~A2 players who defeated Plane 1 (1-6) / Plane 2 (2-6) Boss!
      const bossesDefeated = (this.stageHistory['1-6'] === 'win' ? 1 : 0) + (this.stageHistory['2-6'] === 'win' ? 1 : 0);
      if (bossesDefeated > 0) {
        prof.rankPoints = (prof.rankPoints || 0) + bossesDefeated;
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
    }

    if (prof.maxRankIdx >= 13) { Platform.unlockAchievements('rank_purple_gold'); }
    if (prof.maxRankIdx >= 19) { Platform.unlockAchievements('rank_emperor'); }
    if (prof.maxRankIdx >= 22) { Platform.unlockAchievements('rank_creator'); }

    // Build sorted TOP5 Total Damage list across the whole run!
    const dmgEntries = Object.entries(this.totalDamageMap || {})
      .map(([defId, v]) => {
        const def = UNIT_MAP[defId];
        return {
          defId,
          name: v.name || (def ? def.name : defId),
          icon: v.icon || (def ? def.icon : 'ic_p01'),
          stars: v.stars || 1,
          dmg: v.dmg || 0,
        };
      })
      .filter((x) => x.dmg > 0)
      .sort((a, b) => b.dmg - a.dmg);

    const mvpEntry = dmgEntries[0] || null;
    const mvpName = mvpEntry ? mvpEntry.name : '雷霆编队';
    const mvpDefId = mvpEntry ? mvpEntry.defId : null;
    const bestDmg = mvpEntry ? mvpEntry.dmg : 0;

    const note = won ? `剩血${this.cmdHp} · MVP:${mvpName}` : `止步${STAGES[this.stageIdx].id}`;
    Platform.saveProgress();
    const submitted = Platform.submitRankScore(note);
    this.refreshProfileDisplays();
    this.refreshStartResumeButton();
    this.renderTopBar();

    const curStage = STAGES[this.stageIdx] || STAGES[0];
    const cleanStageName = stripStagePrefix(curStage.name);
    const reachedStages = won ? STAGES.length : Math.min(STAGES.length, this.stageIdx + 1);
    const oldR = getRankByIdx(oldRankIdx);
    const newR = getRankByIdx(prof.maxRankIdx);
    const banner = document.getElementById('settleBanner');
    banner.className = `settle-banner ${won ? 'win' : 'lose'}`;
    document.getElementById('settleTitle').textContent = won ? '🏆 三大位面全通 · 星海制霸！' : '💥 舰队撤离 · 深度复盘结算';
    document.getElementById('settleSub').textContent = won
      ? `全通黄金 ${STAGES.length}/${STAGES.length} 关击溃摩根虚空主宰，MVP 核心输出：${mvpName}！`
      : `止步 ${curStage.id} ${cleanStageName}（已推进 ${reachedStages}/${STAGES.length} 关）· 本局 MVP：${mvpName}！`;

    document.getElementById('settlePromoTag').textContent = promoMsg;
    const transEl = document.getElementById('settleRankTransition');
    const promoBox = document.getElementById('rankPromoBox');
    if (this.promoAnimTimer) {
      clearInterval(this.promoAnimTimer);
      this.promoAnimTimer = null;
    }
    if (newRankIdx > oldRankIdx) {
      // Multi-Step Rank Promotion Animation!
      const steps = newRankIdx - oldRankIdx;
      let curStep = 0;
      transEl.textContent = `${oldR.title}  ➜  ${getRankByIdx(oldRankIdx + 1).title}`;
      if (steps > 1) {
        this.promoAnimTimer = setInterval(() => {
          curStep++;
          const targetIdx = Math.min(newRankIdx, oldRankIdx + curStep);
          const rCur = getRankByIdx(targetIdx);
          transEl.textContent = `${oldR.title}  ➜  ${rCur.title}${curStep < steps ? ' ⬆️' : ' ✨'}`;
          if (promoBox) {
            promoBox.classList.remove('promo-step-flash');
            void promoBox.offsetWidth;
            promoBox.classList.add('promo-step-flash');
          }
          SFX.buy();
          if (curStep >= steps) {
            clearInterval(this.promoAnimTimer);
            this.promoAnimTimer = null;
          }
        }, 380);
      } else if (promoBox) {
        promoBox.classList.remove('promo-step-flash');
        void promoBox.offsetWidth;
        promoBox.classList.add('promo-step-flash');
      }
    } else {
      transEl.textContent = `${newR.title}（榜分 ${submitted.score}）`;
    }
    document.getElementById('settleCloudNote').textContent =
      `已保存云端进度并上报排行榜（当前段位：${newR.title} · 同段位先达者排名更高）`;

    // Smart Death-Cause / Regret Hooks driven by REAL run telemetry!
    const hookHost = document.getElementById('settleHookCard');
    if (hookHost) {
      const hooks = [];
      // 1. Check closest near-3★ or near-2★ high-cost unit!
      const ownedDefs = Array.from(new Set(this.getAllUnitsWithLoc().map((x) => x.unit.defId)));
      let bestNear = null;
      for (const dId of ownedDefs) {
        const eq = this.getOwnedEquivCopies(dId);
        const uDef = UNIT_MAP[dId];
        if (!uDef) { continue; }
        if (eq === 8 || eq === 7) {
          const prio = (eq === 8 ? 100 : 60) + uDef.cost * 8;
          if (!bestNear || prio > bestNear.prio) {
            bestNear = { prio, text: `💔 差临门一脚：机库已有 <b>${eq}/9</b>，仅差 <b>${9 - eq} 张</b>即可合出 <b>3★ ${uDef.name}</b>！` };
          }
        } else if (eq === 2 && uDef.cost >= 4) {
          const prio = 40 + uDef.cost * 5;
          if (!bestNear || prio > bestNear.prio) {
            bestNear = { prio, text: `💔 听牌遗憾：机库已有 <b>2/3</b>，仅差 <b>1 张</b>即可合出 <b>2★ ${uDef.name}</b>！` };
          }
        }
      }
      if (!won && this.lastBossRemainPct > 0 && this.lastBossName) {
        hooks.push(`🔥 决战惜败：<b>${this.lastBossName}</b> 仅剩 <b>${this.lastBossRemainPct}%</b> 血量，差一点点就能当场击溃！`);
      }
      if (bestNear) {
        hooks.push(bestNear.text);
      }
      if (this.missedInterestCount >= 2 && !this.globalBuffs.noInterest) {
        hooks.push(`🪙 经济复盘：本局共有 <b>${this.missedInterestCount}</b> 个回合距下一档利息仅差 1~3 星币，卡整十存款可多滚巨额复利！`);
      }
      if (!won) {
        if (this.lastFailReason === 'shield') {
          hooks.push('🛡️ 战败诊断：编队护盾被密集弹幕击穿——下局优先合【绝对壁垒核心/原力月光护盾】，或拖拽激活「👑 王牌手操」躲弹擦弹！');
        } else if (this.lastFailReason === 'timeout') {
          hooks.push('⚡ 战败诊断：作战超时未能清场——下局优先追出核心 3★ 主C 并锻造【弑神重炮/反重力推进器】拉高爆发！');
        }
      } else {
        const nextR = getRankByIdx(Math.min(RANKS.length, prof.maxRankIdx + 1));
        if (prof.maxRankIdx < RANKS.length) {
          hooks.push(`🚀 乘胜追击：距离下一职级 <b>${nextR.title}</b> 仅一步之遥，趁手感火热再来一局连跳冲榜！`);
        }
        if ((this.totalAceGraze || 0) > 0) {
          hooks.push(`👑 王牌操作高光：本局触发 <b>${this.totalAceGraze} 次</b>王牌手操擦弹，打出极致暴击压制！`);
        }
      }

      if (hooks.length > 0) {
        hookHost.style.display = 'block';
        hookHost.className = `settle-hook-card${won ? ' win-hook' : ''}`;
        hookHost.innerHTML = `
          <div class="sh-title">${won ? '✨ 制霸高光与冲段预告' : '🔥 精准战局复盘 · 差一点就翻盘！'}</div>
          <div class="sh-list">${hooks.slice(0, 3).map((h) => `<div class="sh-item">${h}</div>`).join('')}</div>
        `;
      } else {
        hookHost.style.display = 'none';
      }
    }

    // Animated TOP5 Total Damage Progress Bars!
    const top5Host = document.getElementById('settleDpsTop5');
    if (top5Host) {
      const top5 = dmgEntries.slice(0, 5);
      if (top5.length > 0) {
        const totalAll = Math.max(1, dmgEntries.reduce((s, d) => s + d.dmg, 0));
        const maxOne = Math.max(1, top5[0].dmg);
        top5Host.style.display = 'block';
        top5Host.innerHTML = `
          <div class="sd-hdr">
            <span>📊 全场总输出 TOP ${top5.length}</span>
            <span class="num-tab" style="font-size:11px;color:var(--text-soft)">总伤害 ${formatCompactNum(totalAll)}</span>
          </div>
          ${top5.map((d, idx) => {
            const pct = Math.max(4, Math.round((d.dmg / maxOne) * 100));
            const share = Math.round((d.dmg / totalAll) * 100);
            return `
              <div class="sd-row ${idx === 0 ? 'top1' : ''}">
                <div class="sd-top">
                  <span class="sd-name"><img src="${ASSETS[d.icon]}" />${idx === 0 ? '👑 ' : `#${idx + 1} `}${d.name} <small style="color:var(--gold)">${'★'.repeat(d.stars)}</small></span>
                  <strong class="num-tab" style="color:${idx === 0 ? 'var(--gold)' : 'var(--text)'}">${formatCompactNum(d.dmg)} <small style="color:var(--muted)">(${share}%)</small></strong>
                </div>
                <div class="sd-track"><div class="sd-fill" data-target-w="${pct}%"></div></div>
              </div>
            `;
          }).join('')}
        `;
        // Trigger smooth staggered bar fill animation!
        setTimeout(() => {
          top5Host.querySelectorAll('.sd-fill').forEach((bar, i) => {
            setTimeout(() => {
              bar.style.width = bar.getAttribute('data-target-w') || '0%';
            }, i * 85);
          });
        }, 120);
      } else {
        top5Host.style.display = 'none';
      }
    }

    const firstStatHtml = won
      ? `<div class="s-stat"><div class="sl">剩余指挥官HP</div><div class="sv">${this.cmdHp}</div></div>`
      : `<div class="s-stat"><div class="sl">航线推进</div><div class="sv">${curStage.id} · ${reachedStages}/${STAGES.length}</div></div>`;
    document.getElementById('settleStats').innerHTML = `
      ${firstStatHtml}
      <div class="s-stat"><div class="sl">最高连胜</div><div class="sv">${this.maxWinStreak} 连胜</div></div>
      <div class="s-stat"><div class="sl">累计收益</div><div class="sv">${this.totalGoldEarned} 币</div></div>
      <div class="s-stat"><div class="sl">击毁敌舰</div><div class="sv">${this.totalKills}</div></div>
      <div class="s-stat wide-mob graze-stat"><div class="sl">⚡ 累计擦弹</div><div class="sv txt-cyan">${this.totalGraze || 0} 次</div></div>
    `;

    // Render Share-Ready Final Squad Lineup & Active Synergies Showcase!
    const lineupHost = document.getElementById('settleLineup');
    if (lineupHost) {
      const deployedList = [
        ...this.front.filter(Boolean).map((u) => ({ u, row: 'front' })),
        ...this.back.filter(Boolean).map((u) => ({ u, row: 'back' })),
      ];
      const finalUnits = deployedList.length > 0
        ? deployedList
        : this.bench.filter(Boolean).slice(0, 5).map((u) => ({ u, row: 'bench' }));

      // Determine crowned MVP on the final board (prefer whole-run MVP if deployed, else top-dmg deployed unit)
      let boardMvpUid = null;
      if (mvpDefId) {
        const hit = finalUnits.find((x) => x.u.defId === mvpDefId);
        if (hit) { boardMvpUid = hit.u.uid; }
      }
      if (!boardMvpUid && finalUnits.length > 0) {
        let topBoardDmg = 0;
        for (const x of finalUnits) {
          const d = this.totalDamageMap[x.u.defId]?.dmg || 0;
          if (d > topBoardDmg) {
            topBoardDmg = d;
            boardMvpUid = x.u.uid;
          }
        }
        if (!boardMvpUid && bestDmg === 0) {
          boardMvpUid = finalUnits[0].u.uid;
        }
      }

      const { list: synList } = this.computeSynergies();
      const activeSyns = synList.filter((x) => x.level > 0);
      const synBadgesHtml = activeSyns.length > 0
        ? activeSyns.map((x) => {
          const isMax = x.level >= x.syn.levels.length;
          return `<span class="settle-syn-pill ${isMax ? 'max-tier' : ''}" style="border-color:${x.syn.color}"><i class="syn-dot" style="background:${x.syn.color}"></i>${x.syn.name} <b>${x.count}</b></span>`;
        }).join('')
        : '<span class="settle-syn-empty">自由编队出战</span>';

      const unitCardsHtml = finalUnits.map(({ u, row }) => {
        const def = UNIT_MAP[u.defId];
        if (!def) { return ''; }
        const isMvp = u.uid === boardMvpUid;
        const rowLbl = row === 'front' ? '前' : (row === 'back' ? '后' : '备');
        const gearIcons = (u.items || []).map((id) => (
          ALL_ITEMS[id] ? `<img src="${ASSETS[ALL_ITEMS[id].icon]}" title="${ALL_ITEMS[id].name}" />` : ''
        )).join('');
        return `
          <div class="settle-unit-tile cost-${def.cost} ${isMvp ? 'is-mvp' : ''}">
            ${isMvp ? '<span class="settle-mvp-tag">👑 MVP</span>' : ''}
            <span class="settle-row-tag ${row}">${rowLbl}</span>
            <div class="settle-unit-av-wrap">
              <img class="settle-unit-av" src="${ASSETS[def.icon]}" alt="${def.name}" />
              <span class="settle-unit-stars ${u.stars >= 3 ? 's3' : ''}">${'★'.repeat(u.stars)}</span>
              ${gearIcons ? `<div class="settle-unit-gears">${gearIcons}</div>` : ''}
            </div>
            <div class="settle-unit-name" style="color:${def.cost === 5 ? 'var(--gold)' : '#eef2ff'}">${def.name}</div>
          </div>
        `;
      }).join('');

      const progressPillHtml = won
        ? `<span class="settle-progress-pill win">✓ 全通 ${STAGES.length}/${STAGES.length} 关</span>`
        : `<span class="settle-progress-pill lose">📍 止步 ${curStage.id} · 已推进 ${reachedStages}/${STAGES.length} 关</span>`;
      const defeatTipHtml = won
        ? ''
        : '<div class="settle-defeat-tip">🛡️ <b>战败不掉段保底护航</b>：你的职级完好无损！下局前期可稳守 <b>50 星币吃满 +5 利息</b>，优先将核心战机摆在推荐排激活 <b>+25% 位置赋能</b> 并合成 2~3 件推荐神装，轻松逆袭通关！</div>';

      lineupHost.innerHTML = `
        <div class="settle-lineup-hdr">
          <div class="settle-lineup-title-wrap">
            <span class="settle-lineup-title">${won ? '✈️ 最终决战阵容一览' : '📋 战败复盘 · 最终阵容与羁绊'}</span>
            ${progressPillHtml}
          </div>
          <span class="settle-lineup-meta num-tab">${this.env.icon} ${this.env.name} · Lv.${this.level} · ${finalUnits.length} 架出战</span>
        </div>
        <div class="settle-syn-row">${synBadgesHtml}</div>
        <div class="settle-unit-grid">${unitCardsHtml}</div>
        ${defeatTipHtml}
      `;
    }
    this.showModal('settleModal');
  }

  // ==================== VIEW & RENDERING ====================

  showPlaneTransition(fromPlane, toPlane, bossDefeated = true) {
    const prevInfo = PLANE_DIFF[fromPlane] || PLANE_DIFF[1];
    const nextInfo = PLANE_DIFF[toPlane] || PLANE_DIFF[2];
    const el = document.getElementById('planeCutscene');
    el.style.backgroundImage = `url(${ASSETS[nextInfo.bg]})`;
    const badgeEl = document.getElementById('csClearedBadge');
    badgeEl.className = bossDefeated ? 'cs-cleared' : 'cs-cleared forced';
    badgeEl.textContent = bossDefeated
      ? `✓ ${prevInfo.name} 已征服`
      : `⚠️ ${prevInfo.name} 强行突围（首领未击溃）`;
    document.getElementById('csNextTitle').textContent = nextInfo.name;
    document.getElementById('csBossImg').src = ASSETS[nextInfo.bossSprite];
    document.getElementById('csDiffCard').innerHTML = `
      <div style="font-weight:900;color:var(--gold);margin-bottom:3px">⚠️ 下一阶段难度全面升级！</div>
      <div>敌舰血量倍率：<b>×${nextInfo.hpMult.toFixed(2)}</b> ｜ 敌舰火力：<b>×${nextInfo.dmgMult.toFixed(2)}</b> ｜ 弹幕射速：<b>×${nextInfo.rateMult.toFixed(2)}</b></div>
      <div style="color:var(--primary-bright);margin-top:3px">本阶段终极首领：<b>${nextInfo.bossName}</b> · 补给与悬赏掉落全面升级！</div>
    `;
    SFX.warpTransition();
    if (toPlane >= 3 && bossDefeated) {
      Platform.unlockAchievements('plane_three_arrival');
    }
    el.classList.add('show');
    this.cancelTouchDrag();
    this.setSynergyHoverHighlight(null);
    this.syncModalBodyState();
    this.syncCombatAutoPause();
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
    this.syncModalBodyState();
    this.syncCombatAutoPause();
    if (this.phase === 'prep' && this.pendingLossAirdrop) {
      this.openLossAirdropModal();
    }
  }

  syncPauseBtn(paused) {
    const btn = document.getElementById('btnPause');
    if (!btn) {
      return;
    }
    btn.className = `toggle-pill ${paused ? 'on' : ''}`;
    btn.textContent = paused ? '▶' : '⏸';
    btn.title = paused ? '快捷键 [P]：继续战斗' : '快捷键 [P]：暂停战斗';
  }

  updateCombatPilotHint(isManual = false, aceCritBonus = 0, shiftPrecision = false) {
    const el = document.getElementById('combatPilotHint');
    if (!el) {
      return;
    }
    const active = Boolean(isManual);
    const critPct = Math.round((aceCritBonus || 0) * 100);
    el.classList.toggle('manual-active', active);
    el.classList.toggle('ace-active', active);
    if (shiftPrecision) {
      el.textContent = critPct > 0 ? `🎯 精密微调 · 暴击+${critPct}%` : '🎯 Shift 精密微调中';
    } else if (active) {
      el.textContent = critPct > 0 ? `👑 王牌手操 · 暴击+${critPct}%` : '👑 王牌手操 · 擦弹爆币';
    } else if (window.innerWidth <= 920) {
      el.textContent = '🤖 领航 · 滑动触发王牌手操';
    } else {
      el.textContent = '🤖 领航 · 拖拽/WASD触发王牌手操';
    }
  }

  syncCombatAutoPause() {
    if (this.phase !== 'combat' || !this.combat || !this.combat.running) {
      this.autoPausedCombat = false;
      return;
    }
    const shouldAutoPause = Boolean(document.hidden || this.hasOpenModal() || this.openDrawer);
    if (shouldAutoPause) {
      if (!this.combat.paused) {
        this.autoPausedCombat = true;
        this.combat.setPaused(true, 'auto');
      } else if (!this.userPausedCombat) {
        this.autoPausedCombat = true;
      }
    } else if (this.autoPausedCombat) {
      this.autoPausedCombat = false;
      if (!this.userPausedCombat && this.combat.paused) {
        this.combat.setPaused(false, 'auto');
      }
    }
  }

  setPrepView() {
    document.getElementById('prepView').style.display = 'flex';
    document.getElementById('combatView').classList.remove('active');
    document.getElementById('shopDock').classList.remove('hidden-in-combat');
    const rpTabs = document.getElementById('rightPanelTabs');
    if (rpTabs) { rpTabs.style.display = 'flex'; }
    document.getElementById('rightPanelTitle').style.display = 'none';
    document.getElementById('rightPanelSub').style.display = 'none';
    this.rightPanelTab = 'inspect';
    const mobTabs = document.getElementById('mobileDrawerTabs');
    if (mobTabs) { mobTabs.classList.remove('in-combat'); }
    const btnMobArm = document.getElementById('btnMobArmory');
    if (btnMobArm) { btnMobArm.disabled = false; }
    const btnMobIns = document.getElementById('btnMobInspect');
    if (btnMobIns) { btnMobIns.textContent = '🔍 战机详情'; }
  }

  setCombatView() {
    this.cancelTouchDrag();
    this.setSynergyHoverHighlight(null);
    this.closeTopMenu();
    const goldWrap = document.getElementById('goldWrap');
    if (goldWrap) { goldWrap.classList.remove('open'); }
    this.closeMobileDrawer();
    document.getElementById('prepView').style.display = 'none';
    document.getElementById('combatView').classList.add('active');
    document.getElementById('shopDock').classList.add('hidden-in-combat');
    const rpTabs = document.getElementById('rightPanelTabs');
    if (rpTabs) { rpTabs.style.display = 'none'; }
    const rpTitle = document.getElementById('rightPanelTitle');
    rpTitle.style.display = 'inline';
    rpTitle.textContent = '📊 实时 DPS 统计';
    const rpSub = document.getElementById('rightPanelSub');
    rpSub.style.display = 'inline';
    rpSub.textContent = '全编队输出排行';
    const mobTabs = document.getElementById('mobileDrawerTabs');
    if (mobTabs) { mobTabs.classList.add('in-combat'); }
    const btnMobArm = document.getElementById('btnMobArmory');
    if (btnMobArm) { btnMobArm.disabled = true; }
    const btnMobIns = document.getElementById('btnMobInspect');
    if (btnMobIns) { btnMobIns.textContent = '📊 实时 DPS'; }
    this.updateCombatPilotHint(false);
    this._hudSupKey = '';
    this._hudDpsKey = '';
    this._hudDpsNodes = new Map();
    document.getElementById('rightPanelBody').innerHTML = '<div class="dps-empty-card">🚀 编队已进入航道，实时输出统计中...</div>';
  }

  renderOnboardingBubble() {
    const el = document.getElementById('onboardingBubble');
    const txt = document.getElementById('onboardingBubbleText');
    if (!el || !txt) {
      return;
    }
    if (this.phase !== 'prep' || this.tutActive || this.onboardingBubbleStage === 'off' || this.stageIdx > 0) {
      el.style.display = 'none';
      return;
    }
    if (this.onboardingBubbleStage === 'buy_2star') {
      txt.innerHTML = '⚡ <b>开局15秒爽升星</b>：下方商店已刷出第 3 张<b>【雷霆突击】</b>，点一下直接三合一金光炸裂 <b>2★</b>！';
      el.style.display = 'flex';
    } else if (this.onboardingBubbleStage === 'launch_1_1') {
      txt.innerHTML = '🚀 <b>2★ 战机已就绪！</b>按 <code>Space</code> 或点右下角<b>出击迎战</b>，首战爽赢后 1-2 金库狂喷金币雨！';
      el.style.display = 'flex';
    } else {
      el.style.display = 'none';
    }
  }

  renderAll() {
    this.renderTopBar();
    this.renderScout();
    this.renderOnboardingBubble();
    this.renderBoard();
    this.renderSynergies();
    this.renderEquipment();
    this.renderShop();
    this.renderInspector();
  }

  renderTopBar() {
    const stage = STAGES[this.stageIdx];
    const rank = getRankByIdx(Platform.profile.maxRankIdx);
    const menuRankText = document.getElementById('menuRankText');
    if (menuRankText) {
      menuRankText.textContent = rank.title;
      menuRankText.style.color = rank.color;
    }
    const menuAchCount = document.getElementById('menuAchCount');
    if (menuAchCount) {
      const unlockedCnt = (Platform.profile.unlockedAchievements || []).length;
      menuAchCount.textContent = `${unlockedCnt}/${ACHIEVEMENTS_DEF.length}`;
    }

    document.getElementById('topStageId').textContent = stage.id;
    document.getElementById('topStageName').textContent = stripStagePrefix(stage.name);
    document.getElementById('topEnvIcon').textContent = this.env.icon;
    document.getElementById('topEnvName').textContent = this.env.name;
    const stratCntEl = document.getElementById('topStratCount');
    if (stratCntEl) { stratCntEl.textContent = `${this.strategies.length}/3`; }
    const stratPill = document.getElementById('btnRunStrat');
    if (stratPill) {
      stratPill.classList.toggle('has-strat', this.strategies.length > 0);
      stratPill.title = `${this.env.name}：${this.env.desc}（已选策略 ${this.strategies.length}/3，点击查看详情）`;
    }

    // Commander HP bar + low-HP alert
    const hpPct = Math.max(0, Math.min(100, (this.cmdHp / Math.max(1, this.maxCmdHp)) * 100));
    document.getElementById('topHp').textContent = `${this.cmdHp}/${this.maxCmdHp}`;
    document.getElementById('topHpBarFill').style.width = `${hpPct}%`;
    document.getElementById('topHpBox').classList.toggle('low-hp', this.cmdHp <= 35);

    // Gold + 5-Pip Visual Interest Gauge (handles all_in_gamble no-interest rule cleanly!)
    const curInt = this.getCurrentInterest();
    const noInt = Boolean(this.globalBuffs && this.globalBuffs.noInterest);
    document.getElementById('topGold').textContent = this.gold;
    document.getElementById('topInterest').textContent = noInt ? '🚫无息' : `+${curInt}息`;
    const pipCount = noInt ? 0 : Math.max(5, this.maxInterest);
    document.getElementById('topInterestPips').innerHTML = Array.from({ length: pipCount }, (_, i) => (
      `<span class="int-pip ${i < curInt ? 'lit' : ''}"></span>`
    )).join('');

    // Income Forecast Popover
    const inc = this.getNextRoundIncomeBreakdown();
    document.getElementById('incomePopover').innerHTML = `
      <div class="inc-title">
        <span>🪙 预计下轮总收入</span>
        <span class="num-tab">+${inc.total} 币</span>
      </div>
      <div class="inc-row"><span>关卡基础工资</span><b class="num-tab">+${inc.base}</b></div>
      <div class="inc-row"><span>${noInt ? '存款利息（孤注一掷已关闭）' : `存款利息（每10币+1，上限+${this.maxInterest}）`}</span><b class="num-tab txt-ok">${noInt ? '0' : `+${inc.interest}`}</b></div>
      <div class="inc-row"><span>胜利 / 连胜奖励</span><b class="num-tab">+${inc.winGold + inc.streakGold}</b></div>
      ${inc.mintGold > 0 ? `<div class="inc-row"><span>印钞 / 金冠派息</span><b class="num-tab txt-gold">+${inc.mintGold}</b></div>` : ''}
      <div class="inc-divider"></div>
      <div class="inc-next-hint">${noInt
        ? '🎲 孤注一掷生效中：刷新仅 1 星币，无需存钱，每回合拉满梭哈追三！'
        : (inc.needForNextInterest > 0
          ? `💡 再存 <b>${inc.needForNextInterest}</b> 星币即可升至 <b>+${inc.interest + 1} 息</b>！`
          : `✨ 已吃满当前最高利息（+${this.maxInterest} 币/轮）！`)}</div>
    `;

    // Conditional Streak Pill: ONLY shown when |streak| >= 1 (zero clutter at 0 streak!)
    const stEl = document.getElementById('topStreak');
    const stGold = getStreakGold(this.streak) + (this.streak >= 2 ? (this.env.effect.winStreakGold || 0) : 0);
    const envWinTxt = this.env.effect.winStreakGold ? `（当前环境2连胜+额外+${this.env.effect.winStreakGold}币）` : '';
    stEl.title = `连胜/连败星币阶梯：2~3连 +1币｜4连 +2币｜5连+ +3币${envWinTxt}`;
    if (Math.abs(this.streak) < 1) {
      stEl.style.display = 'none';
      stEl.textContent = '';
    } else {
      stEl.style.display = 'inline-flex';
      if (this.streak >= 2) {
        stEl.className = 'streak-box';
        stEl.innerHTML = `<span class="lbl-full">🔥 ${this.streak}连胜 +${stGold}币</span><span class="lbl-short">🔥${this.streak} +${stGold}</span>`;
      } else if (this.streak === 1) {
        stEl.className = 'streak-box mild';
        stEl.innerHTML = '<span class="lbl-full">🔥 1连胜</span><span class="lbl-short">🔥1</span>';
      } else if (this.streak === -1) {
        stEl.className = 'streak-box loss mild';
        stEl.innerHTML = '<span class="lbl-full">💧 1连败</span><span class="lbl-short">💧1</span>';
      } else {
        stEl.className = 'streak-box loss';
        stEl.innerHTML = `<span class="lbl-full">💧 ${Math.abs(this.streak)}连败 +${stGold}币</span><span class="lbl-short">💧${Math.abs(this.streak)} +${stGold}</span>`;
      }
    }

    const guideBtn = document.getElementById('btnGuide');
    const guideTxt = document.getElementById('topGuideText');
    if (this.activeGuideId) {
      const g = GUIDE_COMPS.find((c) => c.id === this.activeGuideId);
      guideBtn.className = 'guide-pill tracking';
      guideTxt.innerHTML = `<span class="lbl-full">${g ? `⭐ ${g.name.slice(0, 6)}` : '⭐ 攻略追踪中'}</span><span class="lbl-short">⭐攻略</span>`;
    } else {
      guideBtn.className = 'guide-pill';
      guideTxt.innerHTML = '<span class="lbl-full">阵容攻略</span><span class="lbl-short">攻略</span>';
    }
  }

  renderScout() {
    const stage = STAGES[this.stageIdx];
    const prep = document.getElementById('prepView');
    prep.style.backgroundImage = `url(${ASSETS[stage.bg]})`;

    // Render 10-Stage Minimalist Dotted Plane Timeline (Airy & De-Tabled!)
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
      const hist = this.stageHistory[s.id];
      const isLost = isDone && hist === 'lose';
      const isSupplyDone = isDone && hist === 'supply';
      const m = typeMeta[s.type] || typeMeta.normal;
      const isMilestone = s.type !== 'normal' || Boolean(s.triggerStrategy);
      const ic = s.triggerStrategy ? '📊' : m.ic;
      const lbl = s.triggerStrategy ? '策略' : m.lbl;
      const statusTxt = isDone ? (isLost ? ' · 航道受挫' : (isSupplyDone ? ' · 已领补给' : ' · 已通关')) : '';
      const tip = `${s.id} ${s.name}${statusTxt}：${s.affix}`;

      if (isCur) {
        return `
          <div class="rm-node current type-${s.type}" title="${tip}">
            <span class="rm-ic">${ic}</span>
            <span class="rm-lbl num-tab">${s.id} ${lbl}</span>
          </div>
        `;
      }
      if (isDone) {
        return `
          <div class="rm-node ${isLost ? 'lost' : 'done'} type-${s.type}" title="${tip}">
            <span class="rm-ic">${isLost ? '✗' : '✓'}</span>
          </div>
        `;
      }
      if (isMilestone) {
        return `
          <div class="rm-node milestone type-${s.type}" title="${tip}">
            <span class="rm-ic">${ic}</span>
          </div>
        `;
      }
      return `
        <div class="rm-node dot type-normal" title="${tip}">
          <span class="rm-dot-pip"></span>
        </div>
      `;
    }).join('');

    const badge = document.getElementById('scoutBadge');
    badge.className = `scout-badge ${stage.type}`;
    const badgeLabels = {
      boss: '👑 首领战',
      reward: '🎁 奖励关',
      supply: '📦 补给站',
      encounter: '⚔️ 遭遇战',
      normal: stage.triggerStrategy ? '📊 策略战' : '🛸 常规战',
    };
    badge.textContent = badgeLabels[stage.type] || '🛸 常规战';
    document.getElementById('scoutTitle').textContent = `${stage.id} ${stripStagePrefix(stage.name)}`;

    // Human-readable reward summary instead of obscure raw multipliers!
    const rewardLabel = stage.rewardItem === 'adv'
      ? '+1进阶神装'
      : (stage.rewardItem === 'base2' ? '+2散件' : (stage.rewardItem === 'base' ? '+1散件' : ''));
    const stratLabel = stage.triggerStrategy ? ' · 通关选投资策略' : '';
    document.getElementById('scoutAffix').textContent = stage.type === 'supply'
      ? '免费三选一打包补给（含战机、装备与星币）'
      : `通关保底：+${stage.baseGold}币${rewardLabel ? ` ${rewardLabel}` : ''}${stratLabel}${stage.type === 'reward' ? ' · 必不扣血' : ''}`;

    const icons = document.getElementById('scoutIcons');
    icons.innerHTML = '';
    if (stage.type !== 'supply') {
      const shown = new Set();
      if (stage.boss) { shown.add(stage.boss.sprite); }
      for (const g of stage.enemies) { shown.add(g.sprite); }
      for (const spKey of shown) {
        const img = document.createElement('img');
        img.src = ASSETS[spKey];
        icons.appendChild(img);
      }
    }

    // Tactical Readiness Assessment: Concise Human Conclusion (Default) vs Detailed Numbers Mode!
    const est = this.getCurrentSquadEstimate(stage.type === 'boss');
    const rCard = document.getElementById('readinessCard');
    const rBadge = document.getElementById('readinessBadge');
    const rNums = document.getElementById('readinessNums');
    const rFill = document.getElementById('readinessFill');
    if (stage.type === 'supply') {
      rBadge.className = 'readiness-pill ok';
      rBadge.textContent = '📦 免费补给';
      rNums.textContent = '无需战斗 · 点击领取';
      rFill.className = 'readiness-fill ok';
      rFill.style.width = '100%';
      if (rCard) {
        rCard.classList.remove('shield-thin');
        rCard.title = '免费三选一打包补给站，无需战斗即可领取并推进波次';
      }
    } else {
      const reqDps = getStageRequiredDps(stage, this.runRank, null);
      const ratio = est.totalDps / Math.max(1, reqDps);
      const maxBulletDmg = getStageMaxBulletDmg(stage, this.runRank, null);
      const hitsToBreak = maxBulletDmg > 0 ? Math.floor(est.maxShield / maxBulletDmg) : 99;
      const isThinShield = stage.type !== 'reward' && hitsToBreak < 14;

      let cls = 'ok';
      let conciseBadge = '✅ 稳赢';
      let conciseAdvice = '火力充足 · 可存钱吃息';
      let detailBadge = '✅ 火力压制';
      if (stage.type === 'reward') {
        cls = 'ok';
        conciseBadge = '🎁 福利关';
        conciseAdvice = '必不扣血 · 尽情刷币';
        detailBadge = '🎁 福利爆币关';
      } else if (ratio < 0.95) {
        cls = 'warn';
        conciseBadge = '⚠️ 偏弱';
        conciseAdvice = '火力偏低 · 建议买机或合装';
        detailBadge = '⚠️ 火力偏低';
      } else if (ratio < 1.20) {
        cls = 'even';
        conciseBadge = '⚖️ 势均力敌';
        conciseAdvice = '势均力敌 · 补机更稳';
        detailBadge = '⚖️ 势均力敌';
      }

      const shieldTagHtml = isThinShield
        ? `<span class="shield-warn-tag" title="本关最高单发敌弹约 ${maxBulletDmg} 伤害，当前护盾仅能承受约 ${hitsToBreak} 发，建议补充护盾装或绝对零度羁绊">🛡️ 护盾偏薄</span>`
        : '';

      rBadge.className = `readiness-pill ${cls}`;
      if (this.detailedMode) {
        rBadge.textContent = detailBadge;
        rNums.innerHTML = isThinShield
          ? `<span>输出 ${formatCompactNum(est.totalDps)}/s · 线 ${formatCompactNum(reqDps)}/s</span>${shieldTagHtml}`
          : `输出 ${formatCompactNum(est.totalDps)}/s · 通关线 ${formatCompactNum(reqDps)}/s`;
      } else {
        rBadge.textContent = conciseBadge;
        rNums.innerHTML = `<span>${conciseAdvice}</span>${shieldTagHtml}`;
      }
      rFill.className = `readiness-fill ${cls}`;
      rFill.style.width = `${Math.max(8, Math.min(100, Math.round((ratio / 1.4) * 100)))}%`;
      if (rCard) {
        rCard.classList.toggle('shield-thin', isThinShield);
        rCard.title = isThinShield
          ? `火力评估：输出 ${formatCompactNum(est.totalDps)}/s · 通关线 ${formatCompactNum(reqDps)}/s\n🛡️ 护盾偏薄提醒：本关敌方最高单发弹幕约 ${maxBulletDmg} 伤，当前护盾 ${formatCompactNum(est.maxShield)} 约可承伤 ${hitsToBreak} 发，建议及时补充金魂/月光护盾装或激活绝对零度羁绊`
          : `实时火力评估：输出 ${formatCompactNum(est.totalDps)}/s · 通关线 ${formatCompactNum(reqDps)}/s\n生存评估：编队护盾 ${formatCompactNum(est.maxShield)}，约可承受本关最高单发敌弹（${maxBulletDmg}伤）${hitsToBreak} 发`;
      }
    }

    // Dynamic Primary Action Button label (hides [Space] hint cleanly on mobile!)
    const btnStart = document.getElementById('btnStartWave');
    const kbdSp = '<span class="kbd-hint"> [Space]</span>';
    if (stage.type === 'supply') {
      btnStart.innerHTML = `📦 领取打包补给${kbdSp}`;
    } else if (stage.type === 'encounter') {
      btnStart.innerHTML = `⚔️ 选择遭遇难度${kbdSp}`;
    } else if (stage.type === 'reward') {
      btnStart.innerHTML = `🎁 出击福利关${kbdSp}`;
    } else if (stage.type === 'boss') {
      btnStart.innerHTML = `👑 决战位面首领${kbdSp}`;
    } else {
      btnStart.innerHTML = `🚀 出击迎战${kbdSp}`;
    }
  }

  renderBoard() {
    const activeUnitForHint = (() => {
      if (this.dragState && this.dragState.type === 'unit') {
        return this.getSlot(this.dragState.zone, this.dragState.idx);
      }
      if (this.selectedSlot) {
        return this.getSlot(this.selectedSlot.zone, this.selectedSlot.idx);
      }
      return null;
    })();
    const activeItemIdx = (this.dragState && this.dragState.type === 'item')
      ? this.dragState.itemIdx
      : this.selectedItemIdx;

    const renderZone = (elId, zone, arr, emptyText) => {
      const host = document.getElementById(elId);
      host.innerHTML = '';
      arr.forEach((unit, idx) => {
        const slot = document.createElement('div');
        const isSel = this.selectedSlot && this.selectedSlot.zone === zone && this.selectedSlot.idx === idx;
        let canPlaceHere = false;
        let isPreferredDrop = false;
        if (activeUnitForHint && !unit) {
          const srcZone = (this.dragState && this.dragState.type === 'unit')
            ? this.dragState.zone
            : this.selectedSlot.zone;
          const dstIsBoard = zone === 'front' || zone === 'back';
          const srcIsBench = srcZone === 'bench';
          if (srcIsBench && dstIsBoard) {
            canPlaceHere = !this.isDefIdDeployed(activeUnitForHint.defId) && this.getDeployedCount() < this.getMaxDeploy();
          } else {
            canPlaceHere = true;
          }
          if (canPlaceHere && dstIsBoard && UNIT_MAP[activeUnitForHint.defId].prefRow === zone) {
            isPreferredDrop = true;
          }
        }
        const isItemTarget = activeItemIdx !== null && unit;
        let cls = 'unit-slot';
        let isJustMerged = false;
        if (unit) {
          const def = UNIT_MAP[unit.defId];
          cls += ` occupied cost-${def.cost}`;
          if (unit.stars >= 3) {
            cls += ' star-3';
          }
          if (this.justMergedUid === unit.uid && (Date.now() - this.justMergedAt) < 750) {
            cls += ' merge-pop-2';
            isJustMerged = true;
          }
          if (this.hoveredSynergyId && def.synergies.includes(this.hoveredSynergyId)) {
            cls += ' syn-highlight';
          }
          slot.dataset.defId = unit.defId;
        }
        if (isSel) { cls += ' selected'; }
        if (isPreferredDrop) { cls += ' target-pref'; }
        else if (canPlaceHere || isItemTarget) { cls += ' target-hint'; }
        slot.className = cls;

        if (unit) {
          const def = UNIT_MAP[unit.defId];
          const isBoard = zone === 'front' || zone === 'back';
          const empowered = isBoard && def.prefRow === zone;
          const misplaced = isBoard && def.prefRow !== zone;
          const itemsHtml = unit.items.map((id) => `<img src="${ASSETS[ALL_ITEMS[id].icon]}" title="${ALL_ITEMS[id].name}" />`).join('');

          // Live A+B Synthesis Preview overlay when selecting or dragging a base item!
          let craftOverlay = '';
          if (activeItemIdx !== null && this.items[activeItemIdx]) {
            const selId = this.items[activeItemIdx];
            const selItem = ALL_ITEMS[selId];
            if (selItem && selItem.tier === 'base') {
              const existBaseId = unit.items.find((id) => ALL_ITEMS[id] && ALL_ITEMS[id].tier === 'base');
              if (existBaseId) {
                const advId = synthesizeItem(existBaseId, selId);
                const adv = ADV_ITEMS[advId];
                craftOverlay = `
                  <div class="slot-craft-hint" title="松手或点击立即合成：${BASE_ITEMS[existBaseId].name} + ${selItem.name} = ${adv.name}">
                    <img src="${ASSETS[adv.icon]}" />
                    <span>⚡${adv.name}</span>
                  </div>
                `;
              }
            }
          }

          const posBadge = empowered
            ? '<span class="slot-empower" title="位于推荐排，已激活 +25% 攻击位置赋能">✓赋能</span>'
            : (misplaced
              ? `<span class="slot-misplaced" title="建议移至${def.prefRow === 'front' ? '前台' : '后台'}激活 +25% 位置赋能">⇄宜${def.prefRow === 'front' ? '前' : '后'}</span>`
              : '');

          slot.innerHTML = `
            ${isJustMerged ? '<div class="merge-pulse-ring"></div>' : ''}
            <span class="slot-stars ${unit.stars >= 3 ? 's3' : ''}">${'★'.repeat(unit.stars)}</span>
            ${posBadge}
            <img class="slot-sprite" src="${ASSETS[def.sprite]}" alt="${def.name}" />
            <div class="slot-items">${itemsHtml}</div>
            <div class="slot-name">${def.name}</div>
            ${craftOverlay}
          `;

          // Direct Manipulation: HTML5 Drag & Drop for every unit!
          slot.draggable = true;
          slot.ondragstart = (e) => {
            if (this.phase !== 'prep') { e.preventDefault(); return; }
            this.dragState = { type: 'unit', zone, idx };
            this.selectedSlot = null;
            this.selectedItemIdx = null;
            this.inspectedUnit = unit;
            slot.classList.add('dragging');
            try { e.dataTransfer.setData('text/plain', `unit:${zone}:${idx}`); e.dataTransfer.effectAllowed = 'move'; } catch (_) {}
            this.updateDragVisuals(unit);
            // Highlight preferred row drop targets softly without detaching dragged DOM node
            setTimeout(() => this.applyUnitDragPreferredHints(def, zone), 0);
          };
          slot.ondragend = () => {
            slot.classList.remove('dragging');
            this.dragState = null;
            this.updateDragVisuals(null);
            this.renderBoard();
          };
          // Mobile Native Touch Pointer Drag & Drop (>12px drag; <12px stays tap-select)
          slot.onpointerdown = (e) => this.handleTouchDragPointerDown(e, {
            type: 'unit',
            zone,
            idx,
            unit,
            sourceEl: slot,
          });
        } else {
          slot.innerHTML = isPreferredDrop
            ? '<span class="slot-empty-label pref-drop">✓ 赋能位</span>'
            : '<span class="slot-empty-dot" aria-hidden="true"></span>';
        }

        slot.dataset.zone = zone;
        slot.dataset.idx = String(idx);

        slot.ondragover = (e) => {
          if (!this.dragState) { return; }
          e.preventDefault();
          slot.classList.add('drag-over');
        };
        slot.ondragleave = () => {
          slot.classList.remove('drag-over');
        };
        slot.ondrop = (e) => {
          e.preventDefault();
          slot.classList.remove('drag-over');
          const ds = this.dragState;
          this.dragState = null;
          this.updateDragVisuals(null);
          if (!ds) { return; }
          if (ds.type === 'unit') {
            this.moveOrSwapUnits(ds.zone, ds.idx, zone, idx);
          } else if (ds.type === 'item' && unit) {
            const itemId = this.items[ds.itemIdx];
            if (itemId && this.equipItemOnUnit(unit, itemId, false)) {
              this.items.splice(ds.itemIdx, 1);
              this.selectedItemIdx = null;
              this.inspectedUnit = unit;
              this.renderAll();
              this.scheduleRunSave();
            } else {
              this.renderBoard();
            }
          }
        };

        slot.onclick = () => {
          if (this.suppressTouchClickUntil && Date.now() < this.suppressTouchClickUntil) {
            return;
          }
          this.handleSlotClick(zone, idx);
        };
        slot.ondblclick = () => {
          if (zone === 'bench' && unit) {
            this.quickToggleUnitRow(unit);
          }
        };
        slot.oncontextmenu = (e) => {
          e.preventDefault();
          if (unit) {
            // Right-click NEVER accidentally sells! Selects & inspects unit details cleanly.
            this.clearShopPreview();
            this.rightPanelTab = 'inspect';
            this.selectedSlot = { zone, idx };
            this.inspectedUnit = unit;
            this.syncSelectionOnly();
          }
        };
        host.appendChild(slot);
      });
    };

    renderZone('frontSlots', 'front', this.front, '');
    renderZone('backSlots', 'back', this.back, '');
    renderZone('benchSlots', 'bench', this.bench, '');

    const frontCnt = this.front.filter(Boolean).length;
    const backCnt = this.back.filter(Boolean).length;
    const benchCnt = this.bench.filter(Boolean).length;
    const deployed = frontCnt + backCnt;
    const maxDep = this.getMaxDeploy();

    document.getElementById('frontCapTxt').textContent = `${frontCnt}/4`;
    document.getElementById('backCapTxt').textContent = `${backCnt}/6`;
    document.getElementById('benchCapTxt').textContent = `${benchCnt}/9`;
    document.getElementById('deployCount').textContent = `${deployed} / ${maxDep}`;

    // Gentle Pokayoke reminder + one-click quick deploy when spare pop & bench units exist!
    const spare = maxDep - deployed;
    const hasDeployableBench = this.bench.some((u) => u && !this.isDefIdDeployed(u.defId));
    const warnEl = document.getElementById('deployWarnPill');
    if (spare > 0 && hasDeployableBench) {
      warnEl.style.display = 'inline-flex';
      warnEl.classList.add('clickable');
      warnEl.textContent = `还可上阵 +${spare} 架`;
      warnEl.title = '点击一键将备战席最强未重名战机部署到推荐排！';
    } else if (spare > 0) {
      warnEl.style.display = 'inline-flex';
      warnEl.classList.remove('clickable');
      warnEl.textContent = `空余 ${spare} 人口`;
      warnEl.title = '当前还有空余人口，可在下方商店招募战机上阵';
    } else {
      warnEl.style.display = 'none';
      warnEl.classList.remove('clickable');
    }

    const stage = STAGES[this.stageIdx];
    const est = this.getCurrentSquadEstimate(stage && stage.type === 'boss');
    document.getElementById('powerShieldEst').textContent = `🛡️ ${formatCompactNum(est.maxShield)}`;
  }

  renderSynergies() {
    const { list } = this.computeSynergies();
    const countMap = Object.fromEntries(list.map((x) => [x.syn.id, x]));
    const activeCount = list.filter((x) => x.level > 0).length;
    document.getElementById('synActiveCount').textContent = `${activeCount} 激活`;
    const mobSyn = document.getElementById('mobSynBadge');
    if (mobSyn) { mobSyn.textContent = String(activeCount); }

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

    const primarySyns = allSyns.filter((x) => x.count >= 1 || x.tracked);
    const hiddenSyns = allSyns.filter((x) => x.count === 0 && !x.tracked);
    const displaySyns = this.showAllSynergies ? [...primarySyns, ...hiddenSyns] : primarySyns;

    const host = document.getElementById('synList');
    const prevSynScroll = host.scrollTop;
    host.innerHTML = '';
    for (const { syn, count, level, tracked } of displaySyns) {
      const div = document.createElement('div');
      let cls = 'syn-item';
      if (level >= syn.levels.length) { cls += ' gold-tier'; }
      else if (level > 0) { cls += ' active'; }
      if (tracked) { cls += ' tracked'; }
      if (count === 0 && !tracked) { cls += ' muted-syn'; }
      div.className = cls;
      const stepsHtml = syn.levels.map((lv) => `<span class="${count >= lv ? 'lit' : ''}">${lv}</span>`).join('/');
      const activeText = level > 0 && syn.bonuses[level - 1]
        ? `<div class="syn-active-desc">${syn.bonuses[level - 1].text}</div>`
        : '';
      div.innerHTML = `
        <div class="syn-row-top">
          <span class="syn-dot" style="background:${syn.color}"></span>
          <span class="syn-name">${syn.name}${tracked ? '<span class="syn-track-bell" title="已开启商店刷牌提示">🔔</span>' : ''}</span>
          <span class="syn-steps num-tab">${count} (${stepsHtml})</span>
        </div>
        ${activeText}
      `;
      div.title = '悬停点亮对应战机 · 点击查看详情并开启/关闭商店追踪';
      div.onmouseenter = () => this.setSynergyHoverHighlight(syn.id);
      div.onmouseleave = () => {
        if (this.hoveredSynergyId === syn.id) {
          this.setSynergyHoverHighlight(null);
        }
      };
      div.onclick = () => this.openSynergyModal(syn.id);
      host.appendChild(div);
    }

    if (hiddenSyns.length > 0) {
      const foldBtn = document.createElement('button');
      foldBtn.type = 'button';
      foldBtn.className = 'syn-fold-btn';
      foldBtn.id = 'btnToggleAllSynergies';
      foldBtn.textContent = this.showAllSynergies
        ? '收起未上阵羁绊 ▴'
        : `展开其余 ${hiddenSyns.length} 项未上阵羁绊 ▾`;
      foldBtn.onclick = () => {
        this.showAllSynergies = !this.showAllSynergies;
        this.renderSynergies();
      };
      host.appendChild(foldBtn);
    }
    host.scrollTop = prevSynScroll;
    host.onmouseleave = () => this.setSynergyHoverHighlight(null);

    // Populate Mobile Compact Synergy Strip right above the board (<=920px)!
    const mobStrip = document.getElementById('mobSynStrip');
    if (mobStrip) {
      const synShortNames = {
        federation: '联邦', alien: '异种', phoenix: '凤凰', frost: '零度', night: '暗夜',
        mars: '战神', laser: '激光', barrage: '弹幕', overdrive: '暴走', wealth: '财富',
      };
      const stripItems = primarySyns.slice(0, 8);
      if (stripItems.length === 0) {
        mobStrip.innerHTML = '<span class="mob-syn-chip">✦ 上阵战机激活星海羁绊</span>';
      } else {
        mobStrip.innerHTML = '';
        for (const { syn, count, level } of stripItems) {
          const nextLv = syn.levels.find((lv) => lv > count) || syn.levels[syn.levels.length - 1];
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = `mob-syn-chip${level >= syn.levels.length ? ' max-tier' : (level > 0 ? ' active' : '')}`;
          chip.innerHTML = `<i style="background:${syn.color}"></i><span>${synShortNames[syn.id] || syn.name.slice(0, 2)}</span><strong class="num-tab">${count}/${nextLv}</strong>`;
          chip.onclick = () => this.openSynergyModal(syn.id);
          mobStrip.appendChild(chip);
        }
      }
    }
  }

  setSynergyHoverHighlight(synId) {
    this.hoveredSynergyId = synId || null;
    document.querySelectorAll('.unit-slot').forEach((el) => {
      if (!synId) {
        el.classList.remove('syn-highlight');
        return;
      }
      const defId = el.dataset.defId;
      const def = defId ? UNIT_MAP[defId] : null;
      const match = Boolean(def && def.synergies.includes(synId));
      el.classList.toggle('syn-highlight', match);
    });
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

  findBestSmartCraftOption() {
    const deployedUnits = [...this.front, ...this.back].filter(Boolean);
    if (deployedUnits.length === 0) {
      return null;
    }
    const activeGuide = this.activeGuideId ? GUIDE_COMPS.find((c) => c.id === this.activeGuideId) : null;
    const guideCarries = activeGuide ? new Set(activeGuide.carries) : null;
    const guideAll = activeGuide ? new Set([...activeGuide.frontUnits, ...activeGuide.backUnits]) : null;

    const candidates = [];
    for (const unit of deployedUnits) {
      const def = UNIT_MAP[unit.defId];
      if (!def) { continue; }
      const rows = this.getUnitRecommendedGearRows(unit.defId);
      const seenAdv = new Set();
      const recEntries = [
        ...rows.row1.items.map((id, idx) => ({ advId: id, isPrimary: true, isGuideRec: rows.row1.isGuide, order: idx })),
        ...rows.row2.items.map((id, idx) => ({ advId: id, isPrimary: false, isGuideRec: false, order: idx })),
      ];

      for (const rec of recEntries) {
        if (seenAdv.has(rec.advId)) { continue; }
        seenAdv.add(rec.advId);
        const adv = ADV_ITEMS[rec.advId];
        if (!adv || !adv.recipe || adv.recipe[0] === 'any') { continue; }
        if (!this.canCraftAdvGear(rec.advId, unit)) { continue; }

        // Ensure unit can immediately equip the crafted item (either <3 items or consumes 1 base item already on unit)
        const [aId, bId] = adv.recipe;
        const usesUnitBase = unit.items.includes(aId) || unit.items.includes(bId);
        if (unit.items.length >= 3 && !usesUnitBase) {
          continue;
        }

        const isGuideCarry = Boolean(guideCarries && guideCarries.has(unit.defId));
        const isGuideUnit = Boolean(guideAll && guideAll.has(unit.defId));
        const dupCount = unit.items.filter((id) => id === rec.advId).length;

        let score = 0;
        if (isGuideCarry && rec.isGuideRec) { score += 1000; }
        else if (isGuideCarry && rec.isPrimary) { score += 860; }
        else if (isGuideUnit && rec.isGuideRec) { score += 720; }
        else if (isGuideUnit && rec.isPrimary) { score += 620; }
        else if (rec.isPrimary) { score += 420; }
        else { score += 220; }

        score += unit.stars * 60 + def.cost * 12;
        if (usesUnitBase) { score += 18; }
        if (dupCount > 0) { score -= 50 * dupCount; }
        score -= rec.order * 4;

        candidates.push({ unit, def, advId: rec.advId, adv, score });
      }
    }

    if (candidates.length === 0) {
      return null;
    }
    candidates.sort((a, b) => b.score - a.score);
    return { ...candidates[0], totalOptions: candidates.length };
  }

  renderEquipment() {
    const grid = document.getElementById('equipGrid');
    const prevEquipScroll = grid.scrollTop;
    grid.innerHTML = '';
    const cntTxt = document.getElementById('armoryCountTxt');
    if (cntTxt) { cntTxt.textContent = `(${this.items.length})`; }
    const mobArmHdr = document.getElementById('mobArmoryHdrCount');
    if (mobArmHdr) { mobArmHdr.textContent = `(${this.items.length})`; }
    const mobIt = document.getElementById('mobItemBadge');
    if (mobIt) { mobIt.textContent = String(this.items.length); }

    // One-Click Smart Recommended Craft CTA right above Armory Grid!
    const smartHost = document.getElementById('armorySmartCraft');
    const smart = this.findBestSmartCraftOption();
    const mobArmBtn = document.getElementById('btnMobArmory');
    if (mobArmBtn) {
      mobArmBtn.classList.toggle('has-craft', Boolean(smart));
    }
    if (smartHost) {
      if (smart) {
        const [aId, bId] = smart.adv.recipe;
        const recipeTxt = aId !== 'any' ? `${BASE_ITEMS[aId].name} + ${BASE_ITEMS[bId].name}` : '任意2件';
        smartHost.style.display = 'block';
        smartHost.innerHTML = `
          <button type="button" class="smart-craft-btn" id="btnSmartCraft" title="一键消耗散件（${recipeTxt}）合成【${smart.adv.name}】并直接穿戴到【${smart.def.name}】！\n${smart.adv.desc}">
            <img src="${ASSETS[smart.adv.icon]}" alt="${smart.adv.name}" />
            <span class="scb-body">
              <span class="scb-title">⚡ 合成·${smart.adv.name}</span>
              <span class="scb-target">→ 穿戴至 ${smart.def.name}</span>
            </span>
            ${smart.totalOptions > 1 ? `<span class="scb-more num-tab" title="当前共 ${smart.totalOptions} 种可合推荐神装，点选任意战机可自选">+${smart.totalOptions - 1}</span>` : ''}
          </button>
        `;
        const smartBtn = document.getElementById('btnSmartCraft');
        if (smartBtn) {
          smartBtn.onclick = () => {
            this.inspectedUnit = smart.unit;
            this.craftRecommendedGear(smart.advId, smart.unit);
          };
        }
      } else {
        smartHost.style.display = 'none';
        smartHost.innerHTML = '';
      }
    }

    const { advSet, baseSet, itemToUnits } = this.getActiveGuideRecommendedGearSets();
    const slotsCount = this.items.length <= 4 ? 4 : Math.ceil(this.items.length / 4) * 4;
    for (let i = 0; i < slotsCount; i++) {
      const id = this.items[i];
      const cell = document.createElement('div');
      cell.className = 'equip-slot';
      if (id && ALL_ITEMS[id]) {
        const it = ALL_ITEMS[id];
        cell.classList.add('has-item');
        if (it.tier === 'adv') { cell.classList.add('adv'); }
        if (this.selectedItemIdx === i) { cell.classList.add('selected'); }
        const isRec = advSet.has(id) || baseSet.has(id);
        cell.innerHTML = `
          <img src="${ASSETS[it.icon]}" alt="${it.name}" title="${it.name}：${it.desc}" />
          ${isRec ? '<span class="equip-rec-tag" title="当前攻略推荐装备">推</span>' : ''}
        `;
        cell.draggable = true;
        cell.ondragstart = (e) => {
          if (this.phase !== 'prep') { e.preventDefault(); return; }
          this.dragState = { type: 'item', itemIdx: i };
          this.selectedSlot = null;
          this.selectedItemIdx = i;
          try { e.dataTransfer.setData('text/plain', `item:${i}`); e.dataTransfer.effectAllowed = 'copyMove'; } catch (_) {}
          setTimeout(() => this.renderBoard(), 0);
        };
        cell.ondragend = () => {
          this.dragState = null;
          this.selectedItemIdx = null;
          this.renderEquipment();
          this.renderBoard();
        };
        cell.onpointerdown = (e) => this.handleTouchDragPointerDown(e, {
          type: 'item',
          itemIdx: i,
          itemId: id,
          sourceEl: cell,
        });
        cell.onclick = () => {
          if (this.suppressTouchClickUntil && Date.now() < this.suppressTouchClickUntil) {
            return;
          }
          this.selectedSlot = null;
          const nextSelected = this.selectedItemIdx === i ? null : i;
          this.selectedItemIdx = nextSelected;
          const wasMobileArmory = window.innerWidth <= 920 && this.openDrawer === 'armory';
          if (nextSelected !== null && wasMobileArmory) {
            this.closeMobileDrawer();
            this.toast('⚙️ 已选中装备', '点击棋盘战机穿戴（点空白取消）');
          }
          this.renderEquipment();
          this.renderBoard();
        };
      }
      grid.appendChild(cell);
    }

    const tip = document.getElementById('equipTip');
    const inlineHost = document.getElementById('equipInlineRecipes');
    inlineHost.innerHTML = '';

    if (this.selectedItemIdx !== null && this.items[this.selectedItemIdx]) {
      const selId = this.items[this.selectedItemIdx];
      const it = ALL_ITEMS[selId];
      const recHints = itemToUnits[selId] ? Array.from(new Set(itemToUnits[selId])).slice(0, 2).join('；') : '';
      tip.innerHTML = `<b style="color:var(--gold)">${it.name}</b>：${it.desc}${recHints ? `<div style="color:#86efac;margin-top:2px">⭐ 攻略建议：${recHints}</div>` : ''}`;
      if (it.tier === 'base') {
        const recipes = getRecipesForBaseItem(selId).filter((r) => r.isDedicated);
        const targetUnit = this.inspectedUnit && this.getAllUnitsWithLoc().some((x) => x.unit.uid === this.inspectedUnit.uid)
          ? this.inspectedUnit
          : (this.front.find(Boolean) || this.back.find(Boolean) || this.bench.find(Boolean) || null);
        for (const r of recipes) {
          let craftUnit = null;
          if (this.canCraftAdvGear(r.advId, targetUnit)) {
            craftUnit = targetUnit;
          } else {
            const holder = this.getAllUnitsWithLoc().find((x) => x.unit.items.includes(r.otherId) && this.canCraftAdvGear(r.advId, x.unit));
            if (holder) {
              craftUnit = holder.unit;
            }
          }
          const ready = Boolean(craftUnit || this.canCraftAdvGear(r.advId, null));
          const row = document.createElement('div');
          row.className = `inline-rec-row${ready ? ' craftable' : ''}`;
          const craftTargetName = craftUnit ? UNIT_MAP[craftUnit.defId].name : '军械库';
          row.title = ready
            ? `点击立即为【${craftTargetName}】合成：${it.name} + ${r.other.name} ➜ ${r.adv.name}（${r.adv.desc}）`
            : `${it.name} + ${r.other.name} ➜ ${r.adv.name}（${r.adv.desc}）`;
          row.innerHTML = `
            <span class="ir-op">+</span>
            <img src="${ASSETS[r.other.icon]}" alt="${r.other.name}" title="${r.other.name}" />
            <span class="ir-op">➜</span>
            <img class="ir-adv" src="${ASSETS[r.adv.icon]}" alt="${r.adv.name}" />
            <b class="inline-rec-name">${r.adv.name}</b>
            ${ready ? '<span class="inline-rec-craft-tag">⚡可合</span>' : ''}
          `;
          if (ready) {
            row.onclick = (e) => {
              e.stopPropagation();
              this.craftRecommendedGear(r.advId, craftUnit);
            };
          }
          inlineHost.appendChild(row);
        }
      }
    } else {
      tip.textContent = '拖至战机穿戴 · 2 件散件自动合成神装';
    }
    grid.scrollTop = prevEquipScroll;
  }

  renderShop() {
    const need = LEVEL_XP[this.level] || 999;
    document.getElementById('shopLevel').textContent = `Lv.${this.level}`;
    document.getElementById('shopCapHint').textContent = `· ${this.getMaxDeploy()}人口`;
    document.getElementById('shopXpText').textContent = this.level >= 10 ? 'MAX' : `${this.xp}/${need}`;
    document.getElementById('shopXpFill').style.width = this.level >= 10 ? '100%' : `${Math.min(100, (this.xp / need) * 100)}%`;

    const odds = this.getShopOdds();
    const colors = ['var(--cost-1)', 'var(--cost-2)', 'var(--cost-3)', 'var(--cost-4)', 'var(--cost-5)'];
    document.getElementById('shopOdds').innerHTML = odds.map((p, i) => `<span style="color:${colors[i]}">${p}%</span>`).join('');

    const xpCost = Math.max(1, ECON.buyXpCost - (this.globalBuffs.xpRebate || 0));
    const btnXp = document.getElementById('btnBuyXp');
    btnXp.innerHTML = this.level >= 10
      ? '✨ 满编 Lv.10'
      : `<span class="lbl-full">⬆️ 升级 (${xpCost}币)</span><span class="lbl-short">⬆️ 升级(${xpCost}币)</span><span class="kbd-hint"> [F]</span>`;
    btnXp.disabled = this.level >= 10 || this.gold < xpCost;

    const rerollCost = this.getRerollCost();
    document.getElementById('rerollCostTxt').textContent = this.freeRerolls > 0 ? `免费 ×${this.freeRerolls}` : `${rerollCost} 星币`;
    document.getElementById('btnReroll').disabled = this.freeRerolls <= 0 && this.gold < rerollCost;

    const lockBtn = document.getElementById('btnLockShop');
    lockBtn.className = `mini-ctrl-btn ${this.shopLocked ? 'locked' : ''}`;
    lockBtn.textContent = this.shopLocked ? '🔒 已锁' : '🔓 锁定';

    // Context-aware sell button: ONLY visible when a board/bench unit is selected!
    const sellBtn = document.getElementById('btnSellUnit');
    const subCtrlRow = document.getElementById('shopSubCtrlRow');
    const selUnit = this.selectedSlot ? this.getSlot(this.selectedSlot.zone, this.selectedSlot.idx) : null;
    if (selUnit) {
      sellBtn.style.display = 'inline-flex';
      sellBtn.className = 'mini-ctrl-btn sell-active';
      sellBtn.textContent = `💰 售+${getUnitSellRefund(UNIT_MAP[selUnit.defId], selUnit.stars)}`;
      if (subCtrlRow) { subCtrlRow.classList.remove('no-sell'); }
    } else {
      sellBtn.style.display = 'none';
      sellBtn.className = 'mini-ctrl-btn';
      sellBtn.textContent = '💰 出售';
      if (subCtrlRow) { subCtrlRow.classList.add('no-sell'); }
    }

    // Current deployed synergies to compute instant "Buy & Deploy activates X!" feedforward!
    const { list: synList } = this.computeSynergies();
    const synCountMap = Object.fromEntries(synList.map((x) => [x.syn.id, x.count]));
    const deployedSet = new Set([...this.front, ...this.back].filter(Boolean).map((u) => u.defId));

    const activeGuide = this.activeGuideId ? GUIDE_COMPS.find((c) => c.id === this.activeGuideId) : null;
    const guideAllUnits = activeGuide ? new Set([...activeGuide.frontUnits, ...activeGuide.backUnits]) : null;
    const guideCarries = activeGuide ? new Set(activeGuide.carries) : null;

    const host = document.getElementById('shopCards');
    const shouldAnimateFlip = this._lastRenderedShopRollSeq !== this.shopRollSeq;
    this._lastRenderedShopRollSeq = this.shopRollSeq;
    host.innerHTML = '';
    this.shop.forEach((offer, idx) => {
      const def = UNIT_MAP[offer.defId];
      const card = document.createElement('div');
      const ownedCopies = this.getOwnedEquivCopies(def.id);
      const starPlan = !offer.sold ? this.getShopInstantStarUpInfo(def.id) : null;
      const matchedSyns = !offer.sold ? def.synergies.filter((s) => this.trackedSynergies.has(s)) : [];
      const isGuideCarry = !offer.sold && guideCarries && guideCarries.has(def.id);
      const isGuideUnit = !offer.sold && guideAllUnits && guideAllUnits.has(def.id);

      const synShortNames = {
        federation: '联邦', alien: '异种', phoenix: '凤凰', frost: '零度', night: '暗夜',
        mars: '战神', laser: '激光', barrage: '弹幕', overdrive: '暴走', wealth: '财富',
      };
      let prioCls = '';
      let topBadgeHtml = this.detailedMode
        ? `<span class="sc-role-pill ${def.prefRow === 'back' ? 'back' : ''}"><span class="lbl-full">${def.prefRow === 'front' ? '✈️ 前台' : '🛰️ 后台'}</span><span class="lbl-short">${def.prefRow === 'front' ? '前' : '后'}</span></span>`
        : `<span class="sc-role-muted" title="${def.prefRow === 'front' ? '推荐前台主战' : '推荐后台支援'}">${def.prefRow === 'front' ? '前' : '后'}</span>`;

      const isSingleBuyInstantStar = Boolean(starPlan && starPlan.count === 1 && starPlan.affordable);
      const isMultiStarOption = Boolean(starPlan && starPlan.count >= 2 && starPlan.affordable);
      const isJackpotCard = !offer.sold && (def.cost >= 5 || ownedCopies === 2 || ownedCopies === 8 || Boolean(starPlan));

      if (isSingleBuyInstantStar) {
        prioCls = ' prio-star buy-to-2star-pulse';
        topBadgeHtml = `<span class="sc-priority-badge star" title="点击买下这张卡立刻三合一升至 ${starPlan.targetStars}★！"><span class="lbl-full">⚡买下即合${starPlan.targetStars}★!</span><span class="lbl-short">⚡合${starPlan.targetStars}★!</span></span>`;
      } else if (isMultiStarOption) {
        prioCls = ' prio-star';
        topBadgeHtml = `<span class="sc-priority-badge star"><span class="lbl-full">✨可买齐升${starPlan.targetStars}★</span><span class="lbl-short">✨可升${starPlan.targetStars}★</span></span>`;
      } else if (isGuideCarry) {
        prioCls = ' prio-guide';
        topBadgeHtml = '<span class="sc-priority-badge carry"><span class="lbl-full">👑 攻略主C</span><span class="lbl-short">👑主C</span></span>';
      } else if (isGuideUnit) {
        prioCls = ' prio-guide';
        topBadgeHtml = '<span class="sc-priority-badge guide"><span class="lbl-full">⭐ 攻略</span><span class="lbl-short">⭐攻略</span></span>';
      } else if (matchedSyns.length > 0) {
        prioCls = ' prio-syn';
        const sId0 = matchedSyns[0];
        topBadgeHtml = `<span class="sc-priority-badge syn"><span class="lbl-full">🔔 ${SYNERGIES[sId0].name}</span><span class="lbl-short">🔔${synShortNames[sId0] || SYNERGIES[sId0].name.slice(0, 2)}</span></span>`;
      } else if (starPlan && !starPlan.affordable) {
        const diff = starPlan.totalCost - this.gold;
        topBadgeHtml = `<span class="sc-priority-badge star-lack"><span class="lbl-full">差${diff}币升${starPlan.targetStars}★</span><span class="lbl-short">差${diff}币</span></span>`;
      }

      // Bottom Feedforward Cue or Dedicated Multi-Card Instant Star-Up Button!
      let cueHtml = '';
      let cueCls = '';
      let instantBtnHtml = '';
      if (isMultiStarOption) {
        const hurts = Boolean(starPlan.hurtsInterest && !this.globalBuffs.noInterest);
        const btnFull = hurts
          ? `⚠️破息·买${starPlan.count}升${starPlan.targetStars}★(${starPlan.totalCost}币)`
          : `⚡一键买齐升${starPlan.targetStars}★(${starPlan.totalCost}币)`;
        const btnShort = hurts
          ? `⚠️破息升${starPlan.targetStars}★`
          : `⚡齐升${starPlan.targetStars}★`;
        instantBtnHtml = `<button type="button" class="sc-instant-star-btn${hurts ? ' hurts-interest' : ''}" title="${hurts ? `警告：一次购齐 ${starPlan.count} 张共花 ${starPlan.totalCost} 币会跌破当前利息档！点卡片本体仅稳买 1 张保息` : `点击一次购齐 ${starPlan.count} 张（共 ${starPlan.totalCost} 币）直接升至 ${starPlan.targetStars}★！`}"><span class="lbl-full">${btnFull}</span><span class="lbl-short">${btnShort}</span></button>`;
      } else if (ownedCopies > 0) {
        const nextTarget = ownedCopies < 3 ? 3 : 9;
        const nextStar = ownedCopies < 3 ? '2★' : '3★';
        cueHtml = `<span class="lbl-full">已有 ${ownedCopies}/${nextTarget} → 升${nextStar}</span><span class="lbl-short">${ownedCopies}/${nextTarget}→${nextStar}</span>`;
        cueCls = ' gold';
      } else if (!deployedSet.has(def.id)) {
        let activatedFull = null;
        let activatedShort = null;
        for (const sId of def.synergies) {
          const syn = SYNERGIES[sId];
          const curC = synCountMap[sId] || 0;
          if (syn.levels.includes(curC + 1)) {
            activatedFull = `${syn.name}(${curC + 1})`;
            activatedShort = `${synShortNames[sId] || syn.name.slice(0, 2)}${curC + 1}`;
            break;
          }
        }
        if (activatedFull) {
          cueHtml = `<span class="lbl-full">✨ 激活 ${activatedFull}</span><span class="lbl-short">✨${activatedShort}</span>`;
          cueCls = ' hot';
        } else if (this.detailedMode) {
          const rem = this.getPoolRemaining(def.id);
          const tot = this.getPoolTotalForCost(def.cost);
          cueHtml = `<span class="lbl-full">${def.prefRow === 'front' ? '前台主战' : '后台免伤'} · 池余 ${rem}/${tot}</span><span class="lbl-short">池${rem}</span>`;
        }
      } else if (this.detailedMode) {
        const rem = this.getPoolRemaining(def.id);
        cueHtml = `<span class="lbl-full">牌库余 ${rem}/${this.getPoolTotalForCost(def.cost)}</span><span class="lbl-short">池${rem}</span>`;
      }

      card.className = `shop-card c${def.cost}${offer.sold ? ' sold' : ''}${prioCls}${isJackpotCard ? ' jackpot-shimmer' : ''}${shouldAnimateFlip && !offer.sold ? ' card-flip-in' : ''}`;
      card.style.setProperty('--card-idx', String(idx));

      const synPills = def.synergies.map((s) => {
        const synObj = SYNERGIES[s];
        const isLit = (synCountMap[s] || 0) > 0;
        const shortName = synShortNames[s] || synObj.name.slice(0, 2);
        return `<span class="sc-syn-pill ${isLit ? 'lit' : ''}"><i class="sc-syn-dot" style="background:${synObj.color}"></i><span class="lbl-full">${synObj.name}</span><span class="lbl-short">${shortName}</span></span>`;
      }).join('');

      const costBadgeHtml = `<span class="sc-cost num-tab" title="单张招募价：${def.cost} 星币"><span class="lbl-full">🪙${def.cost}</span><span class="lbl-short">${def.cost}币</span></span>`;

      card.innerHTML = `
        <div class="sc-header-row">
          ${topBadgeHtml}
          <span class="sc-header-right">
            ${costBadgeHtml}
            ${offer.sold ? '' : '<button type="button" class="sc-info-btn" title="买前预览该战机属性、技能与推荐神装（右键亦可）">ⓘ</button>'}
          </span>
        </div>
        <div class="sc-main">
          <img class="sc-img" src="${ASSETS[def.icon]}" alt="${def.name}" />
          <div class="sc-meta">
            <div class="sc-name" style="color:${def.cost === 5 ? 'var(--gold)' : '#fff'}">${def.name}</div>
            <div class="sc-syns">${synPills}</div>
          </div>
        </div>
        ${instantBtnHtml || (cueHtml ? `<div class="sc-foot-cue${cueCls}">${cueHtml}</div>` : '<div class="sc-foot-cue empty"></div>')}
      `;
      if (!offer.sold) {
        card.title = isMultiStarOption
          ? `点击卡面或按 [${idx + 1}] 稳妥单买 1 张 ${def.name}（${def.cost} 币，绝不误破利息）；点底部金色按钮一次买齐 ${starPlan.count} 张直升 ${starPlan.targetStars}★`
          : `点击或按 [${idx + 1}] 招募 ${def.name}（${def.cost} 星币）`;
      }
      card.onclick = () => this.buyShopSlot(idx, false);
      if (!offer.sold) {
        const starBtn = card.querySelector('.sc-instant-star-btn');
        if (starBtn) {
          starBtn.onpointerdown = (e) => e.stopPropagation();
          starBtn.onclick = (e) => {
            e.stopPropagation();
            this.buyShopSlot(idx, true);
          };
        }
        const infoBtn = card.querySelector('.sc-info-btn');
        if (infoBtn) {
          infoBtn.onpointerdown = (e) => e.stopPropagation();
          infoBtn.onclick = (e) => {
            e.stopPropagation();
            this.openShopUnitPreview(def.id, true);
          };
        }
        card.onmouseenter = () => {
          if (this.phase === 'prep' && this.rightPanelTab === 'inspect' && !this.previewShopLocked && !this.dragState) {
            this.previewShopDefId = def.id;
            this.renderInspector();
          }
        };
        card.onmouseleave = () => {
          if (!this.previewShopLocked && this.previewShopDefId === def.id) {
            this.previewShopDefId = null;
            this.renderInspector();
          }
        };
        card.oncontextmenu = (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.openShopUnitPreview(def.id, true);
        };
      }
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
    if (advId !== 'omni') {
      this.showHypeBanner({
        img: ASSETS[adv.icon],
        kicker: '⚙️ ULTIMATE GEAR FORGED',
        title: `神装锻造 · ${adv.name}`,
        sub: adv.desc,
        tier: 'gold',
      });
    }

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
    this.scheduleRunSave();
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

  openShopUnitPreview(defId, lock = false) {
    if (this.phase !== 'prep' || !UNIT_MAP[defId]) {
      return;
    }
    this.previewShopDefId = defId;
    this.previewShopLocked = Boolean(lock);
    this.rightPanelTab = 'inspect';
    this.renderInspector();
    if (lock && window.innerWidth <= 920) {
      this.openMobileDrawer('inspect', true);
    }
  }

  renderLastRoundDps(body) {
    if (!this.lastDpsList || this.lastDpsList.length === 0) {
      body.innerHTML = `
        <div class="dps-empty-card">
          <div style="font-size:22px;margin-bottom:6px">📊</div>
          <div style="font-weight:800;color:var(--text-soft);margin-bottom:4px">暂无上轮战斗数据</div>
          <div>完成首场空战后，可随时切回此处复盘上一波各战机的总伤害、秒伤与输出占比！</div>
        </div>
      `;
      return;
    }
    const totalD = Math.max(1, this.lastDpsList.reduce((s, d) => s + d.dmg, 0));
    const maxD = Math.max(1, this.lastDpsList[0]?.dmg || 1);
    const dur = Math.max(1, this.lastDpsDuration || 1);
    const statusBadge = this.lastDpsWon === false
      ? '<span style="color:var(--coral)">⚠️ 受挫</span>'
      : '<span style="color:var(--emerald)">✅ 胜利</span>';
    const rowsHtml = this.lastDpsList.map((d, idx) => {
      const share = Math.round((d.dmg / totalD) * 100);
      const dpsVal = formatCompactNum(d.dmg / dur);
      return `
        <div class="dps-row">
          <div class="dps-top">
            <span class="dps-name"><img src="${ASSETS[d.icon]}" />${idx === 0 ? '👑 ' : ''}${d.name} ${'★'.repeat(d.stars)}</span>
            <strong class="num-tab" style="color:var(--gold)">${formatCompactNum(d.dmg)} <small style="color:var(--muted);font-weight:700">${dpsVal}/s · ${share}%</small></strong>
          </div>
          <div class="dps-bar"><div style="width:${Math.min(100, (d.dmg / maxD) * 100)}%"></div></div>
        </div>
      `;
    }).join('');
    body.innerHTML = `
      <div class="dps-recap-banner">
        <div class="dps-recap-top">
          <span>📋 ${this.lastDpsStageLabel || '上轮战报'}</span>
          ${statusBadge}
        </div>
        <div class="dps-recap-sub num-tab">总伤害 ${formatCompactNum(totalD)} · 用时 ${dur.toFixed(1)}s · 均伤 ${formatCompactNum(totalD / dur)}/s · ⚡ 上轮擦弹 <b style="color:var(--cyan)">${this.lastRoundGraze || 0}</b> 次</div>
      </div>
      ${rowsHtml}
    `;
  }

  renderShopPreviewInspector(body, def) {
    const ownedCopies = this.getOwnedEquivCopies(def.id);
    const poolRem = this.getPoolRemaining(def.id);
    const poolTot = this.getPoolTotalForCost(def.cost);
    const rows = this.getUnitRecommendedGearRows(def.id);
    const synHtml = def.synergies.map((s) => `<span class="mini-tag">${SYNERGIES[s].name}</span>`).join('');
    const showFull = Boolean(this.inspectorExpanded || this.detailedMode);

    const renderMiniRecStrip = (rowObj) => {
      const miniHtml = rowObj.items.map((advId) => {
        const adv = ADV_ITEMS[advId];
        const [aId, bId] = adv.recipe;
        const recTxt = aId !== 'any' ? `${BASE_ITEMS[aId].name} + ${BASE_ITEMS[bId].name}` : '任意2件';
        return `
          <div class="rec-mini-chip" title="${adv.name}（${recTxt}）：${adv.desc}">
            <img src="${ASSETS[adv.icon]}" alt="${adv.name}" />
            <span>${adv.name}</span>
          </div>
        `;
      }).join('');
      return `
        <div class="rec-mini-block">
          <div class="rec-mini-hdr">
            <span>${rowObj.label}</span>
            <span class="rec-mini-hint">悬停看配方</span>
          </div>
          <div class="rec-mini-strip">${miniHtml}</div>
        </div>
      `;
    };

    const renderPreviewGearRow = (rowObj) => {
      const chipsHtml = rowObj.items.map((advId) => {
        const adv = ADV_ITEMS[advId];
        const [aId, bId] = adv.recipe;
        const subHtml = aId !== 'any'
          ? `<img src="${ASSETS[BASE_ITEMS[aId].icon]}" title="${BASE_ITEMS[aId].name}" />+<img src="${ASSETS[BASE_ITEMS[bId].icon]}" title="${BASE_ITEMS[bId].name}" />`
          : '任意2件';
        return `
          <div class="rec-gear-chip" title="${adv.name}：${adv.desc}">
            <div class="rec-gear-top">
              <img src="${ASSETS[adv.icon]}" />
              <span class="rec-gear-name">${adv.name}</span>
            </div>
            <div class="rec-gear-sub">${subHtml}</div>
          </div>
        `;
      }).join('');
      return `
        <div class="rec-row-block ${rowObj.isGuide ? 'guide-row' : ''}">
          <div class="rec-row-lbl">
            <span>${rowObj.label}</span>
            <span style="color:var(--muted);font-weight:600">招募后可一键合成</span>
          </div>
          <div class="rec-row-chips">${chipsHtml}</div>
        </div>
      `;
    };

    const detailsHtml = showFull
      ? `
        <div class="stat-grid num-tab">
          <div><span>1★ 攻击</span><strong>${def.atk}</strong></div>
          <div><span>基础攻速</span><strong>${Number(def.rate.toFixed(2))}/s</strong></div>
          <div><span>1★ 护盾</span><strong>${def.hp}</strong></div>
          <div><span>推荐站位</span><strong style="color:${def.prefRow === 'front' ? 'var(--cyan)' : 'var(--violet-bright)'}">${def.prefRow === 'front' ? '✈️ 前台' : '🛰️ 后台'}</strong></div>
          <div><span>已拥有</span><strong>${ownedCopies} 张</strong></div>
          <div><span>公共牌库</span><strong>余 ${poolRem}/${poolTot}</strong></div>
        </div>
        <div class="rec-gear-rows">
          ${renderPreviewGearRow(rows.row1)}
          ${renderPreviewGearRow(rows.row2)}
        </div>
      `
      : renderMiniRecStrip(rows.row1);

    const toggleBtnHtml = !this.detailedMode
      ? `<button type="button" class="inspect-expand-btn" data-toggle-inspect-detail>${this.inspectorExpanded ? '收起详细属性 ▴' : '展开属性与全套推荐 ▾'}</button>`
      : '';

    body.innerHTML = `
      <div class="inspect-card">
        <div class="shop-preview-banner">
          <span>🛒 商店预览 · 点击商店卡招募</span>
          ${this.previewShopLocked ? '<button class="spb-close" id="btnCloseShopPreview">返回</button>' : ''}
        </div>
        <div class="inspect-top">
          <img class="inspect-portrait" src="${ASSETS[def.icon]}" style="border-color:var(--cost-${def.cost})" />
          <div style="min-width:0;flex:1">
            <div class="inspect-title" style="color:${def.isMars ? 'var(--gold)' : '#fff'}">${def.name} <span style="color:var(--gold);font-size:12px">🪙${def.cost}费</span></div>
            <div class="inspect-tags">
              ${synHtml}
              <span class="mini-tag" style="color:${def.prefRow === 'front' ? 'var(--cyan)' : 'var(--violet-bright)'}">${def.prefRow === 'front' ? '✈️ 宜前台' : '🛰️ 宜后台'}</span>
            </div>
          </div>
        </div>
        <div class="skill-box compact-skill" title="${def.skillName}：${def.skillDesc}">
          <b>⚡ ${def.skillName}</b>：${def.skillDesc}
        </div>
        ${detailsHtml}
        ${toggleBtnHtml}
      </div>
    `;

    const closeBtn = document.getElementById('btnCloseShopPreview');
    if (closeBtn) {
      closeBtn.onclick = () => {
        this.previewShopDefId = null;
        this.previewShopLocked = false;
        this.renderInspector();
      };
    }
    const toggleBtn = body.querySelector('[data-toggle-inspect-detail]');
    if (toggleBtn) {
      toggleBtn.onclick = () => {
        this.inspectorExpanded = !this.inspectorExpanded;
        this.renderInspector();
      };
    }
  }

  renderInspector() {
    if (this.phase === 'combat') {
      return;
    }
    const tabInspect = document.getElementById('btnRpTabInspect');
    const tabDps = document.getElementById('btnRpTabDps');
    if (tabInspect && tabDps) {
      tabInspect.classList.toggle('active', this.rightPanelTab === 'inspect');
      tabDps.classList.toggle('active', this.rightPanelTab === 'dps');
      tabDps.classList.toggle('has-data', this.lastDpsList.length > 0);
    }

    const body = document.getElementById('rightPanelBody');
    if (this.rightPanelTab === 'dps') {
      this.renderLastRoundDps(body);
      return;
    }

    if (this.previewShopDefId && UNIT_MAP[this.previewShopDefId]) {
      this.renderShopPreviewInspector(body, UNIT_MAP[this.previewShopDefId]);
      return;
    }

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
      body.innerHTML = `<div class="skill-box">点击任意战机查看快捷操作、推荐神装与一键合成！</div>`;
      return;
    }

    const def = UNIT_MAP[unit.defId];
    const loc = this.getUnitLocation(unit);
    const deployed = this.isUnitDeployed(unit);
    const mult = getUnitStarMult(def, unit.stars);
    const isEmpowered = loc && (loc.zone === 'front' || loc.zone === 'back') && def.prefRow === loc.zone;
    const refund = getUnitSellRefund(def, unit.stars);
    const ownedCopies = this.getOwnedEquivCopies(def.id);
    const poolRem = this.getPoolRemaining(def.id);
    const poolTot = this.getPoolTotalForCost(def.cost);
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
            ${craftable ? `<button class="craft-now-btn" data-craft-adv="${advId}">⚡ 合成</button>` : ''}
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

    // Compact Mode Recommended Gear Block: ONLY craftable buttons (or 3 compact preview icons when none craftable)
    const allRecIds = Array.from(new Set([...rows.row1.items, ...rows.row2.items]));
    const craftableRecIds = allRecIds.filter((advId) => this.canCraftAdvGear(advId, unit));
    let compactGearHtml = '';
    if (craftableRecIds.length > 0) {
      const craftBtns = craftableRecIds.map((advId) => {
        const adv = ADV_ITEMS[advId];
        const [aId, bId] = adv.recipe;
        const recTxt = aId !== 'any' ? `${BASE_ITEMS[aId].name}+${BASE_ITEMS[bId].name}` : '任意2件';
        return `
          <button type="button" class="inspect-craft-action" data-craft-adv="${advId}" title="${adv.name}（${recTxt}）：${adv.desc}">
            <img src="${ASSETS[adv.icon]}" alt="${adv.name}" />
            <span class="ica-main">⚡ 合成【${adv.name}】</span>
            <span class="ica-sub">${deployed ? '直穿' : '入库'}</span>
          </button>
        `;
      }).join('');
      compactGearHtml = `
        <div class="inspect-craft-block">
          <div class="rec-mini-hdr">
            <span class="txt-ok">⚡ 可立即合成推荐神装</span>
            <span class="rec-mini-hint">${deployed ? '合成直接穿戴' : '合成存入军械库'}</span>
          </div>
          <div class="inspect-craft-list">${craftBtns}</div>
        </div>
      `;
    } else {
      const miniHtml = rows.row1.items.map((advId) => {
        const adv = ADV_ITEMS[advId];
        const [aId, bId] = adv.recipe;
        const recTxt = aId !== 'any' ? `${BASE_ITEMS[aId].name} + ${BASE_ITEMS[bId].name}` : '任意2件';
        return `
          <div class="rec-mini-chip" title="${adv.name}（${recTxt}）：${adv.desc}">
            <img src="${ASSETS[adv.icon]}" alt="${adv.name}" />
            <span>${adv.name}</span>
          </div>
        `;
      }).join('');
      compactGearHtml = `
        <div class="rec-mini-block">
          <div class="rec-mini-hdr">
            <span>${rows.row1.label}</span>
            <span class="rec-mini-hint">悬停看配方</span>
          </div>
          <div class="rec-mini-strip">${miniHtml}</div>
        </div>
      `;
    }

    const synHtml = def.synergies.map((s) => `<span class="mini-tag">${SYNERGIES[s].name}</span>`).join('');
    const gearHtml = unit.items.length > 0
      ? unit.items.map((id) => {
        const it = ALL_ITEMS[id];
        return `
          <div class="equipped-item-row" title="${it.name}：${it.desc}">
            <img src="${ASSETS[it.icon]}" alt="${it.name}" />
            <div class="equipped-item-info">
              <div class="equipped-item-name">${it.name}</div>
              <div class="equipped-item-desc">${it.desc}</div>
            </div>
          </div>
        `;
      }).join('')
      : '<div class="equipped-empty-hint">尚未装配（拖入散件或点一键合成）</div>';

    const quickMoveLabel = !loc
      ? '⇄ 调遣'
      : (loc.zone === 'bench'
        ? '⬆️ 一键上阵'
        : (loc.zone === 'front' ? '🛰️ 移至后台' : '✈️ 移至前台'));

    const expandedDetailsHtml = this.inspectorExpanded
      ? `
        <div class="stat-grid num-tab">
          <div><span>基础攻击</span><strong>${Math.round(def.atk * mult)}</strong></div>
          <div><span>基础攻速</span><strong>${Number(def.rate.toFixed(2))}/s</strong></div>
          <div><span>提供护盾</span><strong>${Math.round(def.hp * mult)}</strong></div>
          <div><span>推荐站位</span><strong style="color:${def.prefRow === 'front' ? 'var(--cyan)' : 'var(--violet-bright)'}">${def.prefRow === 'front' ? '✈️ 前台' : '🛰️ 后台'}</strong></div>
          <div><span>已拥有</span><strong>${ownedCopies} 张</strong></div>
          <div><span>公共牌库</span><strong>余 ${poolRem}/${poolTot}</strong></div>
        </div>
        <div class="skill-box">
          <b>⚡ ${def.skillName}</b>：${def.skillDesc}
        </div>
        <div class="rec-gear-rows">
          ${renderGearRow(rows.row1)}
          ${renderGearRow(rows.row2)}
        </div>
      `
      : compactGearHtml;

    body.innerHTML = `
      <div class="inspect-card">
        <div class="inspect-top">
          <img class="inspect-portrait" src="${ASSETS[def.icon]}" style="border-color:var(--cost-${def.cost})" />
          <div style="min-width:0;flex:1">
            <div class="inspect-title" style="color:${def.isMars ? 'var(--gold)' : '#fff'}">${def.name} <span style="color:var(--gold)">${'★'.repeat(unit.stars)}</span></div>
            <div class="inspect-tags">
              ${synHtml}
              <span class="mini-tag ${isEmpowered ? 'emp-tag' : ''}" style="color:${isEmpowered ? '#86efac' : (deployed ? 'var(--gold)' : 'var(--muted)')}">${isEmpowered ? '✓ 已赋能' : (deployed ? '已上阵' : '备战中')}</span>
            </div>
          </div>
        </div>
        <div class="inspect-quick-actions">
          <button class="iq-btn" id="btnInspectMove">${quickMoveLabel}</button>
          <button class="iq-btn sell num-tab" id="btnInspectSell">💰 出售 +${refund}币</button>
        </div>
        ${expandedDetailsHtml}
        <div class="equipped-section">
          <div class="equipped-hdr">
            <span>⚙️ 已穿戴装备 (${unit.items.length}/3)</span>
            ${unit.items.length > 0 ? '<button class="inspect-unequip-btn" id="btnInspectUnequip" title="免费将该战机全部装备卸回军械库">🔧 卸装</button>' : ''}
          </div>
          ${gearHtml}
        </div>
        <button type="button" class="inspect-expand-btn" data-toggle-inspect-detail>
          ${this.inspectorExpanded ? '收起详细属性 ▴' : '展开属性与全套推荐 ▾'}
        </button>
      </div>
    `;

    const moveBtn = document.getElementById('btnInspectMove');
    if (moveBtn) {
      moveBtn.onclick = () => this.quickToggleUnitRow(unit);
    }
    const sellInspectBtn = document.getElementById('btnInspectSell');
    if (sellInspectBtn && loc) {
      sellInspectBtn.onclick = () => this.sellSelectedUnit(loc);
    }
    const unequipBtn = document.getElementById('btnInspectUnequip');
    if (unequipBtn) {
      unequipBtn.onclick = () => this.unequipAllFromUnit(unit);
    }
    const toggleBtn = body.querySelector('[data-toggle-inspect-detail]');
    if (toggleBtn) {
      toggleBtn.onclick = () => {
        this.inspectorExpanded = !this.inspectorExpanded;
        this.renderInspector();
      };
    }

    body.querySelectorAll('[data-craft-adv]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        this.craftRecommendedGear(btn.getAttribute('data-craft-adv'), unit);
      };
    });
  }

  renderCombatHud(snap) {
    if (this.phase !== 'combat') {
      return;
    }
    document.getElementById('combatShieldTxt').textContent = `${formatCompactNum(snap.shield)}/${formatCompactNum(snap.maxShield)}`;
    document.getElementById('combatShieldFill').style.width = `${Math.min(100, (snap.shield / Math.max(1, snap.maxShield)) * 100)}%`;

    document.getElementById('combatEnergyTxt').textContent = snap.overdrive ? '⚡ 暴走!' : `${snap.energy}%`;
    document.getElementById('combatEnergyFill').style.width = `${snap.energy}%`;

    document.getElementById('combatTimer').textContent = `⏱ ${snap.timeLeft.toFixed(0)}s · 剩余敌舰 ${snap.enemiesLeft}`;
    this.updateCombatPilotHint(snap.manualControl, snap.aceCritBonus, snap.shiftPrecision);
    document.getElementById('bombCountTxt').textContent = snap.bombs;
    document.getElementById('btnBomb').disabled = snap.bombs <= 0;

    const bossWrap = document.getElementById('bossBarWrap');
    if (snap.boss) {
      bossWrap.classList.add('show');
      document.getElementById('bossNameLabel').textContent = `👑 ${snap.boss.name}`;
      const barCountEl = document.getElementById('bossBarCount');
      barCountEl.textContent = `第${snap.boss.curBar}/${snap.boss.bars}管`;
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

    // Incremental support-strip updates (avoids rebuilding Base64 <img> DOM 12.5x/sec!)
    const sup = document.getElementById('supportStrip');
    const backCnt = snap.backUnits.length;
    const isCompactSup = backCnt >= 5;
    const supKey = `${isCompactSup ? '1' : '0'}:${snap.backUnits.map((b, idx) => b.uid || `${b.name}_${idx}`).join('|')}`;
    if (supKey !== this._hudSupKey) {
      this._hudSupKey = supKey;
      sup.classList.toggle('compact-strip', isCompactSup);
      if (isCompactSup) {
        sup.style.setProperty('--sup-cols', String(backCnt));
      } else {
        sup.style.removeProperty('--sup-cols');
      }
      sup.innerHTML = snap.backUnits.map((b) => `
        <div class="sup-chip" title="${b.name}">
          <img src="${ASSETS[b.icon]}" />
          <div class="sup-info">
            <div class="sup-name">${b.name.slice(0, isCompactSup ? 2 : 4)}</div>
            <div class="sup-cd"><div style="width:${b.pct}%"></div></div>
          </div>
        </div>
      `).join('');
    } else {
      const cdBars = sup.querySelectorAll('.sup-cd > div');
      for (let i = 0; i < snap.backUnits.length; i++) {
        if (cdBars[i]) {
          cdBars[i].style.width = `${snap.backUnits[i].pct}%`;
        }
      }
    }

    // Incremental live DPS list updates (preserves decoded Base64 <img> elements in-place!)
    const rpBody = document.getElementById('rightPanelBody');
    const totalD = Math.max(1, snap.dpsList.reduce((s, d) => s + d.dmg, 0));
    const maxD = Math.max(1, snap.dpsList[0]?.dmg || 1);
    const dpsKey = snap.dpsList.map((d) => `${d.uid}:${d.stars}`).sort().join('|');
    if (dpsKey !== this._hudDpsKey || this._hudDpsNodes.size !== snap.dpsList.length) {
      this._hudDpsKey = dpsKey;
      this._hudDpsNodes = new Map();
      rpBody.innerHTML = '';
      for (const d of snap.dpsList) {
        const share = Math.round((d.dmg / totalD) * 100);
        const row = document.createElement('div');
        row.className = 'dps-row';
        row.innerHTML = `
          <div class="dps-top">
            <span class="dps-name"><img src="${ASSETS[d.icon]}" />${d.name} ${'★'.repeat(d.stars)}</span>
            <strong class="num-tab" style="color:var(--gold)"><span class="dps-val">${formatCompactNum(d.dmg)}</span> <small class="dps-share" style="color:var(--muted);font-weight:700">${share}%</small></strong>
          </div>
          <div class="dps-bar"><div style="width:${Math.min(100, (d.dmg / maxD) * 100)}%"></div></div>
        `;
        rpBody.appendChild(row);
        this._hudDpsNodes.set(d.uid, {
          row,
          valEl: row.querySelector('.dps-val'),
          shareEl: row.querySelector('.dps-share'),
          barEl: row.querySelector('.dps-bar > div'),
        });
      }
    } else {
      for (let i = 0; i < snap.dpsList.length; i++) {
        const d = snap.dpsList[i];
        const entry = this._hudDpsNodes.get(d.uid);
        if (!entry) {
          continue;
        }
        const share = Math.round((d.dmg / totalD) * 100);
        entry.valEl.textContent = formatCompactNum(d.dmg);
        entry.shareEl.textContent = `${share}%`;
        entry.barEl.style.width = `${Math.min(100, (d.dmg / maxD) * 100)}%`;
        if (rpBody.children[i] !== entry.row) {
          rpBody.appendChild(entry.row);
        }
      }
    }
  }

  openOddsModal() {
    const rows = [];
    for (let lv = 3; lv <= 10; lv++) {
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
    const poolMap = ECON.poolCopiesByCost || { '1': 22, '2': 18, '3': 15, '4': 12, '5': 9 };
    const maxed = Array.from(this.getMaxed3StarDefIds()).map((id) => UNIT_MAP[id].name);
    document.getElementById('oddsModalBody').innerHTML = `
      <p class="modal-lead">
        对齐星铁「货币战争」节奏：开局即 <b>Lv.3（3人口）</b>，等级等于可上阵人数${this.env.effect.highTierBoost ? '（已激活「战神降临纪元」高费加成）' : ''}。<br/>
        <b>公共限量牌库：</b>1费 ${poolMap['1']} 张 · 2费 ${poolMap['2']} 张 · 3费 ${poolMap['3']} 张 · 4费 ${poolMap['4']} 张 · <b>5费战神 ${poolMap['5']} 张</b>（买走同费卡可压缩分母提高目标卡出现率）。<br/>
        <b style="color:#86efac">三星剔除机制：</b>已合成 3★ 的战机将不再占用商店刷新位！${maxed.length > 0 ? ` 当前已剔除：<b>${maxed.join('、')}</b>` : ''}
      </p>
      <table class="odds-table num-tab">
        <thead>
          <tr><th>等级</th><th>可上阵</th><th>1费</th><th>2费</th><th>3费</th><th>4费</th><th>5费</th></tr>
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
    btnTrack.textContent = isTracked ? '🔕 关闭刷牌提示' : '🔔 开启商店追踪';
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
    this.scheduleRunSave();
  }

  openRecipeModal() {
    // Only mark craftable when components are actually combinable (both in Armory OR same unit + Armory)!
    const allUnits = this.getAllUnitsWithLoc().map((x) => x.unit);

    const dedicated = Object.values(ADV_ITEMS).filter((a) => a.id !== 'omni');
    const cardsHtml = dedicated.map((adv) => {
      const [aId, bId] = adv.recipe;
      const itemA = BASE_ITEMS[aId];
      const itemB = BASE_ITEMS[bId];
      const canCraft = this.canCraftAdvGear(adv.id, null)
        || allUnits.some((u) => this.canCraftAdvGear(adv.id, u));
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
      this.scheduleRunSave();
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

  openRunInfoModal() {
    const env = this.env || ENVIRONMENTS[0];
    const envEff = env.effect || {};
    const gb = this.globalBuffs || {};
    const tierName = { silver: '白银策略', gold: '黄金策略', prismatic: '棱彩终极策略' };
    const tierColor = { silver: '#93c5fd', gold: '#ffe08a', prismatic: '#f472b6' };

    const chosenStrats = this.strategies
      .map((id) => STRATEGIES.find((s) => s.id === id))
      .filter(Boolean);

    const stratCardsHtml = chosenStrats.length > 0
      ? chosenStrats.map((st) => `
          <div class="run-strat-item tier-${st.tier}">
            <div class="strat-tier" style="color:${tierColor[st.tier]}">✦ ${tierName[st.tier]}</div>
            <div style="font-size:13.5px;font-weight:900;color:#fff">${st.name}</div>
            <div style="font-size:11.5px;color:var(--text-soft);line-height:1.45">${st.desc}</div>
          </div>
        `).join('')
      : '<div class="run-strat-empty">尚未解锁投资策略（通关 <b>1-2、2-2、3-2</b> 爆金福利关后立即触发三选一永久投资策略！）</div>';

    const totalShieldPct = Math.round(((gb.shield || 0) + (envEff.shieldMult ? envEff.shieldMult - 1 : 0)) * 100);
    const totalExtraBomb = (envEff.extraBomb || 0) + (gb.extraBomb || 0);
    const energyPct = Math.round(((envEff.energyMult || 1) - 1) * 100);

    const buffCards = [
      { lbl: '全队增伤', val: `+${Math.round((gb.dmg || 0) * 100)}%`, on: (gb.dmg || 0) > 0 },
      { lbl: '全队攻速', val: `+${Math.round((gb.rate || 0) * 100)}%`, on: (gb.rate || 0) > 0 },
      { lbl: '编队护盾', val: `+${totalShieldPct}%`, on: totalShieldPct > 0 },
      { lbl: '暴击 / 暴伤', val: `+${Math.round((gb.critRate || 0) * 100)}% / +${Math.round((gb.critDmg || 0) * 100)}%`, on: (gb.critRate || 0) > 0 || (gb.critDmg || 0) > 0 },
      { lbl: '前台 / 后台增幅', val: `+${Math.round((gb.frontAmp || 0) * 100)}% / +${Math.round((gb.backAmp || 0) * 100)}%`, on: (gb.frontAmp || 0) > 0 || (gb.backAmp || 0) > 0 },
      { lbl: '暴走充能 / 时长', val: `+${energyPct}% / +${Math.round((gb.odDur || 0) * 100)}%`, on: energyPct > 0 || (gb.odDur || 0) > 0 },
      { lbl: '额外爆弹 / 爆伤', val: `+${totalExtraBomb}枚 / +${Math.round((gb.bombDmg || 0) * 100)}%`, on: totalExtraBomb > 0 || (gb.bombDmg || 0) > 0 },
      { lbl: '利息上限 / 免刷', val: `+${this.maxInterest}息 / ${this.freeRerollsPerRound}次`, on: this.maxInterest > ECON.baseMaxInterest || this.freeRerollsPerRound > 0 },
    ];

    const utilTags = [];
    if (envEff.lootMult && envEff.lootMult > 1) { utilTags.push(`💎 战利品爆率 ×${envEff.lootMult.toFixed(1)}`); }
    if (envEff.highTierBoost) { utilTags.push('👑 高费/5费战神刷新提前'); }
    if (envEff.winStreakGold) { utilTags.push(`🔥 2连胜+额外 +${envEff.winStreakGold} 星币`); }
    if (gb.winGold > 0) { utilTags.push(`🪙 胜场掠夺 +${gb.winGold} 星币`); }
    if (gb.xpRebate > 0) { utilTags.push(`⬆️ 买经验返还 ${gb.xpRebate} 星币`); }
    if (gb.goldDrop > 0) { utilTags.push(`💰 击杀掉币 +${Math.round(gb.goldDrop * 100)}%`); }
    if (gb.fullMagnet) { utilTags.push('🧲 全屏超导磁铁'); }
    if (gb.lastStand) { utilTags.push('🩸 背水一战（≤40血全队+35%增伤）'); }
    if (gb.goblinVault) { utilTags.push('🎁 连败地精宝箱（战败+6币+1散件且连败翻倍）'); }
    if (gb.noInterest) { utilTags.push('🎲 孤注一掷（1币刷店 · 无利息）'); }
    if (gb.lowCostOverclock) { utilTags.push('⚡ 低费超限（1~2费3★ +45%伤/+30%速）'); }

    document.getElementById('runInfoModalBody').innerHTML = `
      <div class="run-sec-title">
        <span>🌌 本局投资环境</span>
        <span style="font-size:11.5px;color:var(--muted);font-weight:700">全局生效</span>
      </div>
      <div class="run-env-card" style="border-color:${env.color}">
        <div class="run-env-icon">${env.icon}</div>
        <div>
          <div style="font-size:15px;font-weight:900;color:${env.color}">${env.name}</div>
          <div style="font-size:12px;color:var(--text-soft);margin-top:3px;line-height:1.5">${env.desc}</div>
        </div>
      </div>

      <div class="run-sec-title">
        <span>📊 已选永久投资策略</span>
        <span class="hdr-badge gold num-tab">${chosenStrats.length} / 3</span>
      </div>
      <div class="run-strat-grid">${stratCardsHtml}</div>

      <div class="run-sec-title">
        <span>⚡ 当前累计全局属性加成（环境 + 策略）</span>
      </div>
      <div class="run-buff-grid num-tab">
        ${buffCards.map((c) => `
          <div class="run-buff-card ${c.on ? 'active' : ''}">
            <div class="run-buff-lbl">${c.lbl}</div>
            <div class="run-buff-val">${c.val}</div>
          </div>
        `).join('')}
      </div>
      ${utilTags.length > 0 ? `<div class="run-util-chips">${utilTags.map((t) => `<span class="run-util-chip">${t}</span>`).join('')}</div>` : ''}
    `;
    this.showModal('runInfoModal');
  }

  getClosableModalIds() {
    return [
      'guideModal',
      'recipeModal',
      'oddsModal',
      'synergyModal',
      'ladderModal',
      'achModal',
      'helpModal',
      'encounterModal',
      'supplyModal',
      'runInfoModal',
      'homeConfirmModal',
    ];
  }

  hasOpenModal() {
    return Boolean(document.querySelector('.overlay.show, #planeCutscene.show'));
  }

  syncModalBodyState() {
    document.body.classList.toggle('modal-open', this.hasOpenModal());
  }

  showModal(id) {
    this.closeTopMenu();
    const el = document.getElementById(id);
    if (el) {
      el.classList.add('show');
    }
    this.cancelTouchDrag();
    this.setSynergyHoverHighlight(null);
    this.syncModalBodyState();
    this.syncCombatAutoPause();
  }

  hideModal(id) {
    const el = document.getElementById(id);
    if (el) {
      el.classList.remove('show');
    }
    this.syncModalBodyState();
    this.syncCombatAutoPause();
  }

  toast(title, msg, isAch = false) {
    const host = document.getElementById('toastHost');
    if (!host) {
      return;
    }
    const allToasts = Array.from(host.querySelectorAll('.toast'));
    while (allToasts.length >= 2) {
      const oldest = allToasts.shift();
      if (oldest) {
        oldest.remove();
      }
    }
    const el = document.createElement('div');
    el.className = `toast ${isAch ? 'ach' : ''}`;
    el.innerHTML = `<b>${title}</b><div>${msg}</div>`;
    host.appendChild(el);
    setTimeout(() => {
      if (!el.isConnected) {
        return;
      }
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => {
        if (el.isConnected) {
          el.remove();
        }
      }, 260);
    }, isAch ? 4200 : 2800);
  }

  clearNonAchToasts() {
    const host = document.getElementById('toastHost');
    if (!host) {
      return;
    }
    host.querySelectorAll('.toast:not(.ach)').forEach((el) => el.remove());
  }

  openMobileDrawer(mode, forceOpen = false) {
    if (mode === 'armory' && this.phase === 'combat') {
      return;
    }
    this.closeTopMenu();
    const goldWrap = document.getElementById('goldWrap');
    if (goldWrap) { goldWrap.classList.remove('open'); }
    const left = document.getElementById('leftPanel');
    const right = document.getElementById('rightPanel');
    const backdrop = document.getElementById('drawerBackdrop');
    const wasSame = this.openDrawer === mode;
    left.classList.remove('drawer-open', 'mob-only-syn', 'mob-only-armory');
    right.classList.remove('drawer-open');
    document.querySelectorAll('.mob-tab-btn').forEach((b) => b.classList.remove('active'));

    if (wasSame && !forceOpen) {
      this.closeMobileDrawer();
      return;
    }
    this.openDrawer = mode;
    if (mode === 'syn') {
      left.classList.add('drawer-open', 'mob-only-syn');
      document.getElementById('btnMobSyn').classList.add('active');
    } else if (mode === 'armory') {
      left.classList.add('drawer-open', 'mob-only-armory');
      document.getElementById('btnMobArmory').classList.add('active');
    } else if (mode === 'inspect') {
      right.classList.add('drawer-open');
      document.getElementById('btnMobInspect').classList.add('active');
    }
    backdrop.classList.add('show');
    this.syncCombatAutoPause();
  }

  closeMobileDrawer() {
    this.openDrawer = null;
    document.getElementById('leftPanel').classList.remove('drawer-open', 'mob-only-syn', 'mob-only-armory');
    document.getElementById('rightPanel').classList.remove('drawer-open');
    document.getElementById('drawerBackdrop').classList.remove('show');
    document.querySelectorAll('.mob-tab-btn').forEach((b) => b.classList.remove('active'));
    this.syncCombatAutoPause();
  }

  pulseShopAndDeployHint() {
    const targets = [
      document.getElementById('shopCards'),
      document.getElementById('deployWarnPill'),
    ].filter(Boolean);
    targets.forEach((el) => el.classList.add('tut-nudge-pulse'));
    setTimeout(() => {
      targets.forEach((el) => el.classList.remove('tut-nudge-pulse'));
    }, 3600);
  }

  // ==================== 7-STEP INTERACTIVE SPOTLIGHT ONBOARDING TUTORIAL ====================

  getTutorialSteps() {
    const isMobile = window.innerWidth <= 920;
    const deployed = this.getDeployedCount();
    const maxDep = this.getMaxDeploy();
    const hasSparePop = deployed < maxDep;
    return [
      {
        id: 'readiness',
        selector: '#enemyScout',
        prefer: 'bottom',
        title: '① 先看能不能打过：战备评估条',
        body: '左边是本关奖励与敌舰预览，右边 <b>战备评估条</b> 直接告诉你结论：<b style="color:var(--emerald)">✅ 稳赢</b> 可存钱吃利息，<b style="color:var(--coral)">⚠️ 偏弱</b> 就该买机或合装变强（悬停可看精确数值，右上 <b>☰</b> 可开详细模式）！',
      },
      {
        id: 'buy_unit',
        selector: '#shopCards',
        prefer: 'top',
        trigger: 'buy',
        title: '② 买战机填满人口 · 3架同名自动升星',
        body: '开局 <b>Lv.3 可上阵 3 架战机（等级 = 人口）</b>。点击高亮商店里任意一张战机购买——现在买 1 架填满 3/3 人口！凑齐 <b>3 架同名战机自动三合一升 2★</b>，商店够数可一键买齐直升！',
        actionHint: '👆 试试直接点击高亮区域的任意一张战机购买（会自动进入下一步，也可直接点下方按钮）',
      },
      {
        id: 'board_pos',
        selector: '#boardSection',
        prefer: isMobile ? 'top' : 'right',
        title: '③ 前台主战 · 后台免伤 · 站对位 +25%',
        body: '<b>✈️ 前台（最多4席）</b>亲自入场迎敌躲弹；<b>🛰️ 后台（最多6席）</b>全程免伤自动齐射。<br/>支持 <b>鼠标/手指拖拽换位</b>（拖到底栏可出售）；点选或拖拽战机时，推荐空槽会自动亮起 <b style="color:var(--emerald)">✓ 赋能位</b> 引导！',
      },
      {
        id: 'interest',
        selector: '#goldWrap',
        prefer: isMobile ? 'bottom' : 'bottom',
        openIncome: true,
        title: '④ 存钱吃利息：钱滚钱的致胜关键',
        body: '每存满 <b>10 星币</b>，每回合白拿 <b>+1 利息</b>（存 50 币吃满 <b>+5 息</b>，金豆就是利息进度）！点星币随时展开「下回合预计收入」。前期稳赢时尽量存钱吃利息，后期买经验冲 9~10 人口！',
      },
      {
        id: 'syn_armory',
        selector: isMobile ? '#mobileDrawerTabs' : '#leftPanel',
        prefer: isMobile ? 'bottom' : 'right',
        title: '⑤ 星海羁绊 & 军械库一键合神装',
        body: '左侧默认只展示已上阵的 <b>✦ 星海羁绊</b>（点底部可展开全部）；<b>⚙️ 军械库</b> 里的 2 件散件拖到同一战机自动合神装，材料齐备时顶部还会亮起 <b>⚡ 一键合成</b> 直达按钮！',
      },
      {
        id: 'guide',
        selector: '#btnGuide',
        prefer: 'bottom',
        title: '⑥ 新手防迷路神器：一键抄作业追踪',
        body: '不知道买什么阵容或给谁戴什么装备？点顶部 <b>📘 阵容攻略</b> 选一套喜欢的强力流派开启追踪，商店会自动用翡翠/金色高亮你要买的战机，军械库自动标出推荐装备！',
      },
      {
        id: 'launch',
        selector: '#btnStartWave',
        prefer: 'top',
        trigger: 'start_wave',
        title: hasSparePop
          ? '⑦ 买满人口再出击！自动领航 + 清屏爆弹'
          : (isMobile ? '⑦ 出击首战！自动领航 + 一键爆弹' : '⑦ 出击首战！自动领航 + [B] 全屏清弹'),
        body: hasSparePop
          ? `检测到你当前仅上阵 <b>${deployed}/${maxDep} 人口</b>！建议先在下方商店买满 ${maxDep} 架战机（或把备战机拖上阵），再点 <b>🚀 出击迎战</b> 确保首战稳赢！开战默认开启 <b>🤖 智能领航</b>，危机时点 <b>💥 爆弹</b> 清屏！`
          : (isMobile
            ? '准备完成！点击高亮的 <b>🚀 出击迎战</b> 进入 9:16 竖版弹幕空战！战机默认开启 <b>🤖 智能领航</b> 自动躲弹，随时可按住屏幕滑动接管，危机时点 <b>💥 爆弹</b> 一键清屏！'
            : '准备完成！点击高亮的 <b>🚀 出击迎战</b>（或按 Space）进入 9:16 竖版弹幕空战！战机默认开启 <b>🤖 智能领航</b> 自动躲弹，随时可拖拽/WASD接管，危机时点 <b>💥 爆弹</b> 清屏！'),
        actionHint: hasSparePop
          ? `💡 先完成引导去下方商店买满 ${maxDep} 人口再出击，不盲目送掉首战！`
          : '🚀 点击高亮的【出击迎战】立即体验首场弹幕空战！',
      },
    ];
  }

  startTutorial(stepIdx = 0) {
    if (this.phase !== 'prep') {
      return;
    }
    if (this.tutStartTimer) {
      clearTimeout(this.tutStartTimer);
      this.tutStartTimer = null;
    }
    this.closeMobileDrawer();
    this.tutActive = true;
    this.tutStep = Math.max(0, stepIdx);
    this.showFirstCombatTip = true;
    document.getElementById('tutLayer').classList.add('show');
    this.renderTutorialStep();
  }

  renderTutorialStep() {
    if (!this.tutActive) {
      return;
    }
    const steps = this.getTutorialSteps();
    if (this.tutStep < 0) { this.tutStep = 0; }
    if (this.tutStep >= steps.length) {
      this.finishTutorial(true);
      return;
    }
    const step = steps[this.tutStep];

    // Toggle Income Forecast Popover automatically on Step 4 so humans see real math!
    const goldWrap = document.getElementById('goldWrap');
    if (goldWrap) {
      goldWrap.classList.toggle('open', Boolean(step.openIncome));
    }

    document.getElementById('tutStepPill').textContent = `🎓 新手教学 ${this.tutStep + 1} / ${steps.length}`;
    document.getElementById('tutTitle').textContent = step.title;
    document.getElementById('tutBody').innerHTML = step.body;

    const hintEl = document.getElementById('tutActionHint');
    if (step.actionHint) {
      hintEl.style.display = 'block';
      hintEl.textContent = step.actionHint;
    } else {
      hintEl.style.display = 'none';
    }

    document.getElementById('tutDots').innerHTML = steps.map((_, i) => (
      `<span class="tut-dot ${i < this.tutStep ? 'done' : (i === this.tutStep ? 'cur' : '')}"></span>`
    )).join('');

    const prevBtn = document.getElementById('btnTutPrev');
    prevBtn.style.visibility = this.tutStep === 0 ? 'hidden' : 'visible';
    const nextBtn = document.getElementById('btnTutNext');
    const hasSparePop = this.getDeployedCount() < this.getMaxDeploy();
    nextBtn.textContent = this.tutStep === steps.length - 1
      ? (hasSparePop ? '✅ 完成引导 · 去买满人口' : '🚀 立即出击首战！')
      : '下一步 →';

    this.positionTutorialStep();
  }

  positionTutorialStep() {
    if (!this.tutActive) {
      return;
    }
    const steps = this.getTutorialSteps();
    const step = steps[this.tutStep];
    if (!step) {
      return;
    }
    const target = document.querySelector(step.selector);
    const spot = document.getElementById('tutSpotlight');
    const card = document.getElementById('tutCard');
    const mTop = document.getElementById('tutMaskTop');
    const mBottom = document.getElementById('tutMaskBottom');
    const mLeft = document.getElementById('tutMaskLeft');
    const mRight = document.getElementById('tutMaskRight');
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 6;
    const setMaskRect = (el, x, y, w, h) => {
      if (!el) { return; }
      const rw = Math.max(0, Math.round(w));
      const rh = Math.max(0, Math.round(h));
      if (rw <= 0 || rh <= 0) {
        el.classList.remove('active');
        return;
      }
      el.style.left = `${Math.max(0, Math.round(x))}px`;
      el.style.top = `${Math.max(0, Math.round(y))}px`;
      el.style.width = `${rw}px`;
      el.style.height = `${rh}px`;
      el.classList.add('active');
    };

    if (target) {
      // Ensure target is visible on scrollable mobile prep view
      try {
        target.scrollIntoView({ behavior: 'instant', block: 'nearest', inline: 'nearest' });
      } catch (_) {}
      const rect = target.getBoundingClientRect();
      let left = rect.left;
      let top = rect.top;
      let right = rect.right;
      let bottom = rect.bottom;
      // On Step 4 (Interest), expand spotlight cleanly around BOTH Gold Pill & open Income Popover!
      if (step.openIncome) {
        const pop = document.getElementById('incomePopover');
        if (pop) {
          const pr = pop.getBoundingClientRect();
          if (pr.width > 0 && pr.height > 0) {
            left = Math.min(left, pr.left);
            top = Math.min(top, pr.top);
            right = Math.max(right, pr.right);
            bottom = Math.max(bottom, pr.bottom);
          }
        }
      }
      const sx = Math.max(4, left - pad);
      const sy = Math.max(4, top - pad);
      const sw = Math.min(vw - sx - 4, (right - left) + pad * 2);
      const sh = Math.min(vh - sy - 4, (bottom - top) + pad * 2);

      spot.style.left = `${sx}px`;
      spot.style.top = `${sy}px`;
      spot.style.width = `${Math.max(24, sw)}px`;
      spot.style.height = `${Math.max(24, sh)}px`;

      // Intercept stray clicks outside spotlight & tut-card!
      // Interactive steps (buy_unit / launch) leave exact spotlight opening clickable; passive steps block full backdrop.
      if (step.trigger) {
        setMaskRect(mTop, 0, 0, vw, sy);
        setMaskRect(mBottom, 0, sy + sh, vw, vh - (sy + sh));
        setMaskRect(mLeft, 0, sy, sx, sh);
        setMaskRect(mRight, sx + sw, sy, vw - (sx + sw), sh);
      } else {
        setMaskRect(mTop, 0, 0, vw, vh);
        setMaskRect(mBottom, 0, 0, 0, 0);
        setMaskRect(mLeft, 0, 0, 0, 0);
        setMaskRect(mRight, 0, 0, 0, 0);
      }

      // Measure card size after text update
      const cw = Math.min(356, vw - 24);
      const ch = Math.max(175, card.offsetHeight || 210);
      const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
      const gap = 14;
      const effBottom = sy + sh;

      const candidates = {
        bottom: {
          x: clamp(sx + sw / 2 - cw / 2, 12, vw - cw - 12),
          y: effBottom + gap,
          fits: effBottom + gap + ch <= vh - 12,
        },
        top: {
          x: clamp(sx + sw / 2 - cw / 2, 12, vw - cw - 12),
          y: sy - ch - gap,
          fits: sy - ch - gap >= 12,
        },
        right: {
          x: sx + sw + gap,
          y: clamp(sy + sh / 2 - ch / 2, 12, vh - ch - 12),
          fits: sx + sw + gap + cw <= vw - 12,
        },
        left: {
          x: sx - cw - gap,
          y: clamp(sy + sh / 2 - ch / 2, 12, vh - ch - 12),
          fits: sx - cw - gap >= 12,
        },
      };

      const order = [step.prefer, 'bottom', 'top', 'right', 'left'];
      let chosen = null;
      for (const dir of order) {
        if (candidates[dir] && candidates[dir].fits) {
          chosen = candidates[dir];
          break;
        }
      }
      if (!chosen) {
        // Fallback: place in the half of viewport with MORE free space!
        const spaceBelow = vh - (sy + sh);
        const spaceAbove = sy;
        chosen = {
          x: clamp((vw - cw) / 2, 12, vw - cw - 12),
          y: spaceAbove > spaceBelow ? 14 : Math.max(14, vh - ch - 14),
        };
      }
      card.style.left = `${Math.round(chosen.x)}px`;
      card.style.top = `${Math.round(chosen.y)}px`;
    } else {
      setMaskRect(mTop, 0, 0, vw, vh);
      setMaskRect(mBottom, 0, 0, 0, 0);
      setMaskRect(mLeft, 0, 0, 0, 0);
      setMaskRect(mRight, 0, 0, 0, 0);
      spot.style.left = '50%';
      spot.style.top = '50%';
      spot.style.width = '0px';
      spot.style.height = '0px';
      card.style.left = `${Math.max(12, Math.round((vw - 340) / 2))}px`;
      card.style.top = `${Math.max(16, Math.round((vh - 220) / 2))}px`;
    }
  }

  nextTutorialStep() {
    if (!this.tutActive) {
      return;
    }
    const steps = this.getTutorialSteps();
    if (this.tutStep >= steps.length - 1) {
      const hasSparePop = this.getDeployedCount() < this.getMaxDeploy();
      this.finishTutorial(true);
      if (hasSparePop) {
        this.pulseShopAndDeployHint();
        this.toast(
          '🎓 引导完成 · 请先买满人口',
          `当前仅上阵 ${this.getDeployedCount()}/${this.getMaxDeploy()}，请先在下方商店买满人口（或将备战机上阵）再点击出击！`
        );
      } else {
        this.handleStageActionClick();
      }
      return;
    }
    this.tutStep++;
    SFX.buy();
    this.renderTutorialStep();
  }

  prevTutorialStep() {
    if (!this.tutActive || this.tutStep <= 0) {
      return;
    }
    this.tutStep--;
    SFX.reroll();
    this.renderTutorialStep();
  }

  notifyTutorialAction(actionName) {
    if (!this.tutActive) {
      return;
    }
    const steps = this.getTutorialSteps();
    const cur = steps[this.tutStep];
    if (cur && cur.trigger === actionName) {
      this.toast('✅ 操作成功！', '太棒了，继续看下一步核心技巧！');
      setTimeout(() => {
        if (this.tutActive && this.getTutorialSteps()[this.tutStep]?.trigger === actionName) {
          this.tutStep++;
          this.renderTutorialStep();
        }
      }, 360);
    }
  }

  finishTutorial(completed = true) {
    if (this.tutStartTimer) {
      clearTimeout(this.tutStartTimer);
      this.tutStartTimer = null;
    }
    this.tutActive = false;
    document.getElementById('tutLayer').classList.remove('show');
    const goldWrap = document.getElementById('goldWrap');
    if (goldWrap) { goldWrap.classList.remove('open'); }
    if (!Platform.profile.tutorialDone) {
      Platform.profile.tutorialDone = true;
      Platform.saveProgress();
    }
    if (completed) {
      SFX.victory();
    }
  }

  bindUI() {
    document.getElementById('btnResumeGame').onclick = () => this.resumeSavedRun();
    document.getElementById('btnStartGame').onclick = () => this.startNewRun(false);
    document.getElementById('btnStartTutorial').onclick = () => this.startNewRun(true);
    document.getElementById('btnUndoSell').onclick = () => this.undoLastSell();
    document.getElementById('btnCloseOnboardBubble').onclick = () => {
      this.onboardingBubbleStage = 'off';
      this.renderOnboardingBubble();
    };
    document.getElementById('btnPlayAgain').onclick = () => this.startNewRun(false);
    document.getElementById('btnBackHome').onclick = () => {
      this.hideModal('settleModal');
      this.phase = 'home';
      this.refreshStartResumeButton();
      this.showModal('startModal');
    };
    document.getElementById('btnMenuHome').onclick = () => {
      this.closeTopMenu();
      this.requestReturnHome();
    };
    document.getElementById('btnHelpBackHome').onclick = () => this.requestReturnHome();
    document.getElementById('btnHelpRestart').onclick = () => this.restartRunNow();
    document.getElementById('btnHomeSaveBack').onclick = () => this.confirmCombatReturnHome();
    document.getElementById('btnHomeCancel').onclick = () => this.hideModal('homeConfirmModal');
    document.getElementById('btnHomeRestart').onclick = () => this.restartRunNow();

    const flushCheckpointSync = () => {
      if (this.runInitialized && this.cmdHp > 0 && (this.phase === 'prep' || this.phase === 'combat')) {
        Platform.saveRunCheckpoint(this.buildRunSnapshot(), { immediate: true });
      }
    };
    window.addEventListener('beforeunload', flushCheckpointSync);
    window.addEventListener('pagehide', flushCheckpointSync);

    // Interactive Tutorial Controls + Replay from Help Modal + Stray-Click Blocker Masks
    document.querySelectorAll('.tut-mask').forEach((mask) => {
      mask.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      mask.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const card = document.getElementById('tutCard');
        if (card) {
          card.classList.remove('nudge');
          void card.offsetWidth;
          card.classList.add('nudge');
        }
      });
    });
    document.getElementById('btnTutNext').onclick = (e) => { e.stopPropagation(); this.nextTutorialStep(); };
    document.getElementById('btnTutPrev').onclick = (e) => { e.stopPropagation(); this.prevTutorialStep(); };
    document.getElementById('btnTutSkip').onclick = (e) => {
      e.stopPropagation();
      this.finishTutorial(false);
      this.toast('🎓 已跳过新手引导', '随时点右上角 ☰ 菜单 → 玩法速览 即可重新启动互动教学！');
    };
    document.getElementById('btnReplayTutorial').onclick = () => {
      if (this.combat) {
        this.combat.stop();
      }
      this.hideModal('helpModal');
      if (this.phase === 'prep') {
        this.startTutorial(0);
      } else {
        this.startNewRun(true);
      }
    };

    document.getElementById('btnRefreshEnv').onclick = () => {
      if (this.envRerollsLeft > 0) {
        this.envRerollsLeft--;
        SFX.reroll();
        this.openEnvDraftModal(true);
      }
    };

    document.getElementById('btnStartGuide').onclick = () => this.openGuideModal();
    document.getElementById('btnGuide').onclick = () => this.openGuideModal();
    document.getElementById('btnRecipeBook').onclick = () => this.openRecipeModal();
    document.getElementById('btnToggleSynTrack').onclick = () => this.toggleCurrentSynTrack();
    document.getElementById('btnOddsTable').onclick = () => this.openOddsModal();
    document.getElementById('btnSkipCutscene').onclick = () => this.hidePlaneTransition();

    document.getElementById('btnStartLadder').onclick = () => this.openLadderModal();
    document.getElementById('btnStartAch').onclick = () => this.openAchModal();
    document.getElementById('btnRunStrat').onclick = () => this.openRunInfoModal();

    // Topbar ☰ More Menu Popover
    const topMenuWrap = document.getElementById('topMenuWrap');
    const topMenuPopover = document.getElementById('topMenuPopover');
    const goldWrap = document.getElementById('goldWrap');
    document.getElementById('btnTopMenu').onclick = (e) => {
      e.stopPropagation();
      this.closeMobileDrawer();
      goldWrap.classList.remove('open');
      topMenuWrap.classList.toggle('open');
    };
    topMenuPopover.onclick = (e) => {
      e.stopPropagation();
    };
    document.getElementById('btnMenuRank').onclick = () => {
      this.closeTopMenu();
      this.openLadderModal();
    };
    document.getElementById('btnMenuAch').onclick = () => {
      this.closeTopMenu();
      this.openAchModal();
    };
    document.getElementById('btnMenuDetailMode').onclick = () => {
      this.toggleDetailedMode();
    };
    document.getElementById('btnMenuMute').onclick = () => {
      SFX.unlock();
      SFX.toggle();
      this.syncMenuMuteUI();
    };
    document.getElementById('btnMenuHelp').onclick = () => {
      this.closeTopMenu();
      this.showModal('helpModal');
    };

    document.getElementById('btnRpTabInspect').onclick = () => {
      this.rightPanelTab = 'inspect';
      this.renderInspector();
    };
    document.getElementById('btnRpTabDps').onclick = () => {
      this.rightPanelTab = 'dps';
      this.clearShopPreview();
      this.renderInspector();
    };
    document.getElementById('topStreak').onclick = () => {
      const envWinTxt = this.env.effect.winStreakGold ? `；当前环境2连胜+额外+${this.env.effect.winStreakGold}币` : '';
      this.toast('🔥 连胜 / 连败星币阶梯', `2~3连：+1 星币 ｜ 4连：+2 星币 ｜ 5连及以上：+3 星币${envWinTxt}`);
    };

    // Click toggle for Gold Income Forecast Popover (mobile friendly!)
    document.getElementById('btnGoldForecast').onclick = (e) => {
      e.stopPropagation();
      this.closeMobileDrawer();
      this.closeTopMenu();
      goldWrap.classList.toggle('open');
    };
    document.addEventListener('click', () => {
      this.closeTopMenu();
      if (this.tutActive && this.getTutorialSteps()[this.tutStep]?.openIncome) {
        return;
      }
      goldWrap.classList.remove('open');
    });

    // Mobile drawer tabs (exclusive Synergy / Armory / Inspector modes + click-through prevention!)
    document.getElementById('btnMobSyn').onclick = (e) => { e.stopPropagation(); this.openMobileDrawer('syn'); };
    document.getElementById('btnMobArmory').onclick = (e) => { e.stopPropagation(); this.openMobileDrawer('armory'); };
    document.getElementById('btnMobInspect').onclick = (e) => { e.stopPropagation(); this.openMobileDrawer('inspect'); };
    const drawerBackdrop = document.getElementById('drawerBackdrop');
    drawerBackdrop.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    drawerBackdrop.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.closeMobileDrawer();
    });
    document.querySelectorAll('[data-close-drawer]').forEach((btn) => {
      btn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.closeMobileDrawer();
      };
    });

    // Drag-to-Sell Drop Zone on Bottom Shop Dock!
    const sellOverlay = document.getElementById('sellDropOverlay');
    sellOverlay.ondragover = (e) => {
      if (this.dragState && this.dragState.type === 'unit') {
        e.preventDefault();
        sellOverlay.classList.add('drag-over');
      }
    };
    sellOverlay.ondragleave = () => {
      sellOverlay.classList.remove('drag-over');
    };
    sellOverlay.ondrop = (e) => {
      e.preventDefault();
      const ds = this.dragState;
      this.dragState = null;
      this.updateDragVisuals(null);
      if (ds && ds.type === 'unit') {
        this.sellSelectedUnit({ zone: ds.zone, idx: ds.idx });
      }
    };

    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.onclick = () => this.hideModal(btn.getAttribute('data-close'));
    });

    // Backdrop click-to-close on non-mandatory modals only (start/env/strategy/settle stay protected!)
    this.getClosableModalIds().forEach((id) => {
      const overlay = document.getElementById(id);
      if (overlay) {
        overlay.addEventListener('click', (e) => {
          if (e.target === overlay) {
            this.hideModal(id);
          }
        });
      }
    });

    const shopCardsEl = document.getElementById('shopCards');
    if (shopCardsEl) {
      shopCardsEl.addEventListener('mouseleave', () => {
        if (!this.previewShopLocked && this.previewShopDefId) {
          this.clearShopPreview();
          this.renderInspector();
        }
      });
    }

    const prepViewEl = document.getElementById('prepView');
    if (prepViewEl) {
      prepViewEl.addEventListener('click', (e) => {
        if (this.phase !== 'prep' || this.selectedItemIdx === null) {
          return;
        }
        if (e.target.closest('.unit-slot') || e.target.closest('.equip-slot') || e.target.closest('button')) {
          return;
        }
        this.selectedItemIdx = null;
        this.renderEquipment();
        this.renderBoard();
      });
    }

    document.getElementById('deployWarnPill').onclick = () => this.quickFillSpareSlots();

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.combat) {
        this.combat.keys = {};
        this.combat.pointerActive = false;
        this.combat.activePointerId = null;
      }
      this.syncCombatAutoPause();
    });

    document.getElementById('btnReroll').onclick = () => this.rollShop(false);
    document.getElementById('btnBuyXp').onclick = () => this.buyXp();
    document.getElementById('btnLockShop').onclick = () => {
      this.shopLocked = !this.shopLocked;
      SFX.buy();
      this.renderShop();
      this.scheduleRunSave();
    };
    document.getElementById('btnSellUnit').onclick = () => this.sellSelectedUnit();
    document.getElementById('btnAutoDeploy').onclick = () => this.autoDeployBest();
    document.getElementById('btnStartWave').onclick = () => this.handleStageActionClick();

    // Combat HUD buttons
    document.getElementById('btnBomb').onclick = () => this.combat.triggerBomb();
    document.getElementById('btnPause').onclick = () => this.combat.togglePause();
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
      b.textContent = `⏩ ${this.combat.speedMult}x`;
    };

    // Global Touch Pointer Drag listeners (mobile drag-to-swap / drag-to-equip / drag-to-sell!)
    window.addEventListener('pointermove', (e) => this.handleTouchDragPointerMove(e), { passive: false });
    window.addEventListener('pointerup', (e) => this.handleTouchDragPointerEnd(e, false));
    window.addEventListener('pointercancel', (e) => this.handleTouchDragPointerEnd(e, true));

    // Global Hotkeys (strict modal anti-penetration + 1~5 / Esc / E / P support!)
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        if (e.repeat) { return; }
        // Close top-most open non-mandatory modal first
        const closable = this.getClosableModalIds();
        for (let i = closable.length - 1; i >= 0; i--) {
          const id = closable[i];
          const el = document.getElementById(id);
          if (el && el.classList.contains('show')) {
            e.preventDefault();
            this.hideModal(id);
            return;
          }
        }
        // Mandatory modals stay protected from Esc
        if (this.hasOpenModal()) {
          return;
        }
        if (topMenuWrap && topMenuWrap.classList.contains('open')) {
          e.preventDefault();
          this.closeTopMenu();
          return;
        }
        if (this.tutActive) {
          this.finishTutorial(false);
          return;
        }
        if (this.openDrawer) {
          this.closeMobileDrawer();
          return;
        }
        if (this.previewShopDefId || this.selectedSlot || this.selectedItemIdx !== null) {
          this.previewShopDefId = null;
          this.previewShopLocked = false;
          this.selectedSlot = null;
          this.selectedItemIdx = null;
          this.renderAll();
        }
        return;
      }

      // Block ALL underlying game hotkeys whenever ANY modal or cutscene is open!
      if (this.hasOpenModal()) {
        return;
      }

      if (this.tutActive) {
        if (e.code === 'ArrowRight' || e.code === 'Enter') {
          e.preventDefault();
          this.nextTutorialStep();
          return;
        }
        if (e.code === 'ArrowLeft') {
          e.preventDefault();
          this.prevTutorialStep();
          return;
        }
      }

      if (this.phase === 'prep' && !this.tutActive && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const digitMatch = /^Digit([1-5])$/.exec(e.code);
        if (digitMatch) {
          if (e.repeat) { return; }
          e.preventDefault();
          this.buyShopSlot(Number(digitMatch[1]) - 1);
          return;
        }
      }

      if (e.code === 'Space' && this.phase === 'prep' && !this.tutActive) {
        if (e.repeat) { return; }
        e.preventDefault();
        this.handleStageActionClick();
      } else if (e.code === 'KeyD' && this.phase === 'prep' && !this.tutActive) {
        if (e.repeat) { return; }
        this.rollShop(false);
      } else if (e.code === 'KeyF' && this.phase === 'prep' && !this.tutActive) {
        if (e.repeat) { return; }
        this.buyXp();
      } else if (e.code === 'KeyE' && this.phase === 'prep' && !this.tutActive) {
        if (e.repeat) { return; }
        e.preventDefault();
        this.sellSelectedUnit();
      } else if (e.code === 'KeyB' && this.phase === 'combat') {
        if (e.repeat) { return; }
        this.combat.triggerBomb();
      } else if (e.code === 'KeyP' && this.phase === 'combat') {
        if (e.repeat) { return; }
        e.preventDefault();
        this.combat.togglePause();
      }
    });

    window.addEventListener('resize', () => {
      if (this.phase === 'combat') {
        this.combat.resize();
        this.updateCombatPilotHint(this.combat.isManualControlling());
      }
      if (this.tutActive) {
        this.positionTutorialStep();
      }
    });
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.GAME = new ThunderCurrencyWars();
});

