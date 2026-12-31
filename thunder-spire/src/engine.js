// Complete Slay the Spire Game Engine for Thunder Spire
// Manages: Run state, Procedural Branching Map, Combat Turn Loop, Orbs, Stances, Relics, Potions, Shop, Rest, Events, Scoring, Cloud Save

const Engine = (() => {
  let uidSeq = 1;
  let onStateChange = () => {};
  let onVfx = () => {};
  let combatTimers = [];
  let combatSessionId = 0;

  function clearCombatTimers(bumpSession = true) {
    if (bumpSession) combatSessionId += 1;
    while (combatTimers.length) clearTimeout(combatTimers.pop());
  }
  function scheduleCombatTimer(fn, ms, sessionOverride = null) {
    const sid = sessionOverride !== null ? sessionOverride : combatSessionId;
    const id = setTimeout(() => {
      const idx = combatTimers.indexOf(id);
      if (idx >= 0) combatTimers.splice(idx, 1);
      if (sid !== combatSessionId) return;
      fn();
    }, ms);
    combatTimers.push(id);
    return id;
  }

  // Deterministic Beijing-date Daily Challenge PRNG (Mulberry32)
  function getBeijingDateStr() {
    const now = new Date();
    const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
    const bj = new Date(utcMs + 8 * 3600000);
    const y = bj.getFullYear();
    const m = String(bj.getMonth() + 1).padStart(2, '0');
    const d = String(bj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function hashSeedStr(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32Step(seed) {
    let t = (seed + 0x6D2B79F5) >>> 0;
    const nextSeed = t;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return { val: ((t ^ (t >>> 14)) >>> 0) / 4294967296, nextSeed };
  }

  function rng() {
    if (state.run && state.run.isDaily && typeof state.run.rngState === 'number') {
      const step = mulberry32Step(state.run.rngState);
      state.run.rngState = step.nextSeed;
      return step.val;
    }
    return Math.random();
  }

  const DAILY_MUTATORS = [
    { id: 'overclock', name: '⚡ 极速超频', desc: '每场首回合 +1 能量并额外抽 1 张牌，全体敌机生命 +15%。' },
    { id: 'rich', name: '💎 富豪航道', desc: '开局额外获得 +150 星币、黑市永久 8 折，但所有敌机开场 +1 火力。' },
    { id: 'draft', name: '🃏 王牌扩编', desc: '开局额外获得 2 张已升级的本职业非普通牌，但所有精英开场 +10 护盾。' },
    { id: 'duel', name: '🔥 狂热对决', desc: '每场战斗你与所有敌机开场均永久获得 +2 火力！' },
    { id: 'prismatic', name: '🌈 棱彩降临', desc: '第 1 幕海克斯强化必定为棱彩级！冲击超高上限！' },
  ];

  function getDailyChallengeInfo() {
    const dateStr = getBeijingDateStr();
    const baseSeed = hashSeedStr(`thunder_spire_daily_${dateStr}`);
    const s1 = mulberry32Step(baseSeed);
    const s2 = mulberry32Step(s1.nextSeed);
    const pilot = PILOTS[Math.floor(s1.val * PILOTS.length)];
    const mutator = DAILY_MUTATORS[Math.floor(s2.val * DAILY_MUTATORS.length)];
    return { dateStr, seed: s2.nextSeed, pilot, mutator };
  }

  const ASCENSION_DESC = [
    '标准星海难度',
    'A1：精英守卫出现率提升',
    'A2：银河黑市所有商品物价 +15%',
    'A3：精英与首领开场 +1 火力',
    'A4：首领生命 +8%，战后仅回复 75% 已损生命',
    'A5：初始最大生命值 -5',
    'A6：开局牌库混入 1 张「诅咒·失重」',
    'A7：所有普通敌机开场 +1 火力',
    'A8：所有精英守卫开场额外获得 +8 护盾',
    'A9：初始战术药剂槽减少至 2 格',
    'A10：所有位面首领开场额外再 +1 火力',
  ];

  const FAST_MODE_KEY = 'thunder_spire_fast_mode';
  let fastMode = false;
  try { fastMode = localStorage.getItem(FAST_MODE_KEY) === '1'; } catch {}
  function isFastMode() { return fastMode; }
  function toggleFastMode() {
    fastMode = !fastMode;
    try { localStorage.setItem(FAST_MODE_KEY, fastMode ? '1' : '0'); } catch {}
    AudioSFX.click();
    emit('speed_toggle');
    return fastMode;
  }

  const state = {
    screen: 'title', // title | blessing | hextech | map | combat | reward | shop | rest | event | chest | boss_relic | gameover | victory
    selectedPilotId: 0,
    selectedAscension: 0,
    selectedHextech: true,
    run: null,
    blessing: null,
    hextechDraft: null,
    combat: null,
    reward: null,
    shop: null,
    event: null,
    bossRelicChoices: null,
    picker: null, // interactive card picker { title, subtitle, cards, maxSelect, minSelect, mode, onConfirm }
    runResult: null,
  };

  function nextUid() { return `u${uidSeq++}_${Math.random().toString(36).slice(2,5)}`; }

  function emit(reason = 'update') { onStateChange(state, reason); }
  function vfx(evt) { onVfx(evt); }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function getPilot(id) { return PILOTS.find(p => p.id === id) || PILOTS[0]; }
  function hasRelic(id) { return !!(state.run && state.run.relics.some(r => r.id === id)); }
  function getRelic(id) { return state.run ? state.run.relics.find(r => r.id === id) : null; }
  function hasHextech(id) { return !!(state.run && Array.isArray(state.run.hextechs) && state.run.hextechs.some(h => h.id === id)); }
  function getHextech(id) { return (state.run && Array.isArray(state.run.hextechs)) ? state.run.hextechs.find(h => h.id === id) : null; }
  function countHextechTier(tier) {
    if (!state.run || !Array.isArray(state.run.hextechs)) return 0;
    return state.run.hextechs.filter(h => HEXTECH_AUGMENTS[h.id]?.tier === tier).length;
  }

  // =========================================================================
  // HEXTECH AUGMENT DRAFT SYSTEM (Silver / Gold / Prismatic + Per-Slot Rerolls)
  // =========================================================================
  function rollHextechTier(stage) {
    if (stage === 1 && state.run?.isDaily && state.run.dailyMutator === 'prismatic') return 'prismatic';
    const r = rng();
    if (stage <= 1) return r < 0.55 ? 'silver' : r < 0.90 ? 'gold' : 'prismatic';
    if (stage === 2) return r < 0.20 ? 'silver' : r < 0.75 ? 'gold' : 'prismatic';
    if (stage === 3) return r < 0.05 ? 'silver' : r < 0.50 ? 'gold' : 'prismatic';
    return r < 0.30 ? 'gold' : 'prismatic';
  }

  function pickWeightedHextech(tier, excludeIds, classId) {
    const cands = Object.values(HEXTECH_AUGMENTS).filter(a => {
      if (a.tier !== tier || excludeIds.has(a.id)) return false;
      if (a.classBias && a.classBias !== classId) return false;
      return true;
    });
    if (!cands.length) return null;
    const weighted = [];
    for (const a of cands) {
      const w = a.classBias === classId ? 22 : a.tfExclusive ? 13 : 10;
      weighted.push({ item: a, w });
    }
    const totalW = weighted.reduce((s, x) => s + x.w, 0);
    let roll = rng() * totalW;
    for (const x of weighted) {
      roll -= x.w;
      if (roll <= 0) return x.item.id;
    }
    return weighted[weighted.length - 1].item.id;
  }

  function openHextechDraft(stage = 1, forcedTier = null) {
    const run = state.run;
    if (!run) return;
    if (!Array.isArray(run.hextechs)) run.hextechs = [];
    const tier = forcedTier || rollHextechTier(stage);
    const owned = new Set(run.hextechs.map(h => h.id));
    const choices = [];
    for (let i = 0; i < 3; i++) {
      const id = pickWeightedHextech(tier, owned, run.classId);
      if (id) {
        choices.push(id);
        owned.add(id);
      }
    }
    if (!choices.length) {
      state.screen = 'map';
      persistRun();
      emit('map');
      return;
    }
    const draft = {
      stage,
      tier,
      choices,
      rerolls: choices.map(() => 1),
      seen: choices.slice(),
    };
    run.hextechDraft = draft;
    state.hextechDraft = draft;
    state.screen = 'hextech';
    AudioSFX.hextechDraft(tier);
    persistRun();
    emit('hextech_open');
  }

  function rerollHextechSlot(slotIdx) {
    const draft = state.hextechDraft;
    const run = state.run;
    if (!draft || !run || state.screen !== 'hextech') return false;
    if (slotIdx < 0 || slotIdx >= draft.choices.length) return false;
    if ((draft.rerolls[slotIdx] || 0) <= 0) { AudioSFX.error(); return false; }

    const exclude = new Set([
      ...(run.hextechs || []).map(h => h.id),
      ...draft.choices,
      ...(draft.seen || []),
    ]);
    let nextId = pickWeightedHextech(draft.tier, exclude, run.classId);
    if (!nextId) {
      // Fallback: only exclude owned + currently shown
      const minEx = new Set([...(run.hextechs || []).map(h => h.id), ...draft.choices]);
      nextId = pickWeightedHextech(draft.tier, minEx, run.classId);
    }
    if (!nextId) { AudioSFX.error(); return false; }

    draft.rerolls[slotIdx] -= 1;
    draft.choices[slotIdx] = nextId;
    if (!Array.isArray(draft.seen)) draft.seen = [];
    draft.seen.push(nextId);
    run.hextechDraft = draft;
    AudioSFX.draw();
    persistRun();
    emit('hextech_reroll');
    return true;
  }

  function pickHextech(slotIdx) {
    const draft = state.hextechDraft;
    const run = state.run;
    if (!draft || !run || state.screen !== 'hextech') return false;
    const hid = draft.choices[slotIdx];
    const def = hid && HEXTECH_AUGMENTS[hid];
    if (!def) return false;

    if (!Array.isArray(run.hextechs)) run.hextechs = [];
    run.hextechs.push({ id: hid, counter: 0, used: false, overflowBlock: 0 });
    run.hextechDraft = null;
    state.hextechDraft = null;

    // Immediate on-pick Hextech effects
    if (hid === 'hx_s_cyber') {
      gainMaxHp(run.relics.length * 2);
    } else if (hid === 'hx_s_windfall') {
      gainGold(110);
      grantRandomPotion();
    } else if (hid === 'hx_s_smart_shop') {
      gainGold(40);
    } else if (hid === 'hx_s_item_bag') {
      grantRandomRelic(['common']);
      gainGold(35);
      grantRandomPotion();
    } else if (hid === 'hx_g_compound') {
      gainGold(80);
    } else if (hid === 'hx_g_golden_ticket') {
      gainGold(80);
    } else if (hid === 'hx_g_smithy') {
      upgradeRandomDeckCard();
      upgradeRandomDeckCard();
      AudioSFX.upgrade();
    } else if (hid === 'hx_p_level_up') {
      run.deck.forEach(c => { if (CARDS[c.id] && CARDS[c.id].up) c.upgraded = true; });
      AudioSFX.upgrade();
    } else if (hid === 'hx_p_cruel_pact') {
      const costHp = Math.max(1, Math.round(run.maxHp * 0.20));
      damageOutCombat(costHp);
      grantRandomRelic(['rare']);
      grantRandomRelic(['uncommon']);
      gainGold(120);
    } else if (hid === 'hx_p_prism_ticket') {
      gainGold(200);
      grantRandomRelic(['uncommon', 'rare']);
    } else if (hid === 'hx_p_pandora_relics') {
      grantRandomRelic(['rare']);
      grantRandomRelic(['common', 'uncommon']);
      if (run.potions.length < 4) run.potions.push(null);
      grantRandomPotion();
    } else if (hid === 'hx_s_tf_weapon_up') {
      const atkCands = shuffle(run.deck.filter(c => !c.upgraded && CARDS[c.id]?.type === 'attack' && CARDS[c.id]?.up));
      atkCands.slice(0, 2).forEach(c => { c.upgraded = true; });
      if (atkCands.length) AudioSFX.upgrade();
    } else if (hid === 'hx_g_tf_airdrop') {
      gainGold(120);
      grantRandomPotion();
    } else if (hid === 'hx_p_tf_mars_fusion') {
      gainMaxHp(15);
    }

    if (run.hextechs.length >= 3) PlatformSDK.unlockAchievement('hextech_awakening');
    AudioSFX.stance(def.tier === 'prismatic' ? 'divinity' : 'calm');
    if (run.quickAutoEnterCombat) {
      run.quickAutoEnterCombat = false;
      state.screen = 'map';
      const firstReach = getReachableNodeIds();
      if (firstReach.length > 0) {
        enterMapNode(firstReach[0]);
        return true;
      }
    }
    state.screen = 'map';
    persistRun();
    emit('hextech_picked');
    return true;
  }

  // =========================================================================
  // MAP GENERATION (Strict Planar Non-Crossing DAG: 10 Floors × 4 Balanced Lanes)
  // =========================================================================
  function generateActMap(act, asc) {
    const rows = 10;
    const cols = 4;
    const grid = [];

    for (let r = 0; r < rows; r++) {
      const rowNodes = [];
      for (let c = 0; c < cols; c++) {
        rowNodes.push({
          id: `a${act}_r${r}_c${c}`,
          row: r,
          col: c,
          type: 'monster',
          next: [],
          active: false,
          visited: false,
        });
      }
      grid.push(rowNodes);
    }

    const bossNode = {
      id: `a${act}_r9_boss`,
      row: 9,
      col: 1.5,
      type: 'boss',
      next: [],
      active: true,
      visited: false,
    };

    const edgeSet = new Set();
    const hasEdge = (r, c1, c2) => edgeSet.has(`${r}:${c1}>${c2}`);
    const addEdge = (r, c1, c2) => {
      edgeSet.add(`${r}:${c1}>${c2}`);
      grid[r][c1].active = true;
      grid[r + 1][c2].active = true;
      const tid = grid[r + 1][c2].id;
      if (!grid[r][c1].next.includes(tid)) grid[r][c1].next.push(tid);
    };
    const canMove = (r, c, nc) => {
      if (nc < 0 || nc >= cols) return false;
      // Strict Planar Rule: never cross an existing diagonal edge!
      if (nc === c + 1 && hasEdge(r, c + 1, c)) return false;
      if (nc === c - 1 && hasEdge(r, c - 1, c)) return false;
      return true;
    };

    // Symmetric well-spread starting lanes on Floor 1
    const startPresets = [[0, 1, 3], [0, 2, 3], [0, 1, 2, 3]];
    const startCols = startPresets[Math.floor(rng() * startPresets.length)];

    // Trace 5 balanced paths (covering every start lane + 1-2 rich mid-map branches)
    const traceStarts = [...startCols];
    while (traceStarts.length < 5) {
      traceStarts.push(startCols[Math.floor(rng() * startCols.length)]);
    }

    for (let p = 0; p < traceStarts.length; p++) {
      let col = traceStarts[p];
      grid[0][col].active = true;
      for (let r = 0; r < 8; r++) {
        const opts = [];
        for (const delta of [-1, 0, 1]) {
          const nc = col + delta;
          if (!canMove(r, col, nc)) continue;
          // Prefer keeping clean balanced columns & slight preference for straight/unoccupied lanes
          let w = delta === 0 ? 1.55 : 1.0;
          if (!grid[r + 1][nc].active) w += 0.9;
          // Prevent Row 0 starting columns from immediately collapsing too early
          if (r === 0 && delta !== 0) w *= 0.65;
          opts.push({ nc, w });
        }
        const sumW = opts.reduce((s, o) => s + o.w, 0);
        let roll = rng() * sumW;
        let nextCol = col;
        for (const o of opts) {
          roll -= o.w;
          if (roll <= 0) { nextCol = o.nc; break; }
        }
        addEdge(r, col, nextCol);
        col = nextCol;
      }
      if (!grid[8][col].next.includes(bossNode.id)) {
        grid[8][col].next.push(bossNode.id);
      }
    }

    // Assign node types with authentic Slay the Spire pacing rules & balanced caps
    const eliteChance = asc >= 1 ? 0.24 : 0.18;
    let eliteCount = 0, shopCount = 0, midRestCount = 0;
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < cols; c++) {
        const n = grid[r][c];
        if (!n.active) continue;
        if (r === 0) {
          n.type = 'monster';
        } else if (r === 4) {
          n.type = 'chest';
        } else if (r === 8) {
          n.type = 'rest';
        } else if (r === 1) {
          // Floor 2: healthy ~75% Monster / ~25% Event split so players draft core cards before elites & boss
          n.type = rng() < 0.25 ? 'event' : 'monster';
        } else {
          const prevTypes = new Set();
          grid[r - 1].forEach(pn => { if (pn.next.includes(n.id)) prevTypes.add(pn.type); });
          const rowTypes = new Set(grid[r].filter(x => x.active && x !== n).map(x => x.type));
          const roll = rng();
          let acc = 0;
          if (r >= 3 && r <= 7 && eliteCount < 3 && !prevTypes.has('elite') && roll < (acc += eliteChance)) {
            n.type = 'elite';
            eliteCount++;
          } else if (r >= 2 && r <= 7 && shopCount < 2 && !prevTypes.has('shop') && !rowTypes.has('shop') && roll < (acc += 0.16)) {
            n.type = 'shop';
            shopCount++;
          } else if (r >= 3 && r <= 6 && midRestCount < 2 && !prevTypes.has('rest') && !rowTypes.has('rest') && roll < (acc += 0.13)) {
            // Never place rest on row 7 (since row 8 is guaranteed Pre-Boss Rest!)
            n.type = 'rest';
            midRestCount++;
          } else if (roll < acc + (prevTypes.has('event') ? 0.08 : 0.22)) {
            n.type = 'event';
          } else {
            n.type = 'monster';
          }
        }
      }
    }

    // Guarantee at least 2 elites and 2 well-spaced shops per act
    const actNodes = [];
    for (let r = 0; r < 9; r++) grid[r].forEach(n => { if (n.active) actNodes.push(n); });
    if (actNodes.filter(n => n.type === 'elite').length < 2) {
      const cands = actNodes.filter(n => (n.row === 5 || n.row === 6 || n.row === 3) && n.type === 'monster');
      for (const cand of cands) {
        if (actNodes.filter(n => n.type === 'elite').length >= 2) break;
        cand.type = 'elite';
      }
    }
    if (actNodes.filter(n => n.type === 'shop').length < 2) {
      const shopRows = new Set(actNodes.filter(n => n.type === 'shop').map(n => n.row));
      const cands = actNodes.filter(n => (n.row === 3 || n.row === 6 || n.row === 2 || n.row === 7) && n.type !== 'elite' && n.type !== 'shop' && n.type !== 'rest' && !shopRows.has(n.row));
      for (const cand of cands) {
        if (actNodes.filter(n => n.type === 'shop').length >= 2) break;
        cand.type = 'shop';
        shopRows.add(cand.row);
      }
    }

    const effAct = ((act - 1) % 3) + 1;
    const bossPool = ENCOUNTERS[effAct].boss;
    const bossGroup = bossPool[Math.floor(rng() * bossPool.length)].slice();
    const bossTid = bossGroup[0];

    return {
      act,
      nodes: [...actNodes, bossNode],
      currentNodeId: null,
      visitedPath: [],
      bossGroup,
      bossTid,
    };
  }

  function buildBlessingOptions() {
    return [
      { id: 'maxhp', icon: '💚', title: '舰体扩容', tag: '稳健开局', tone: 'good', desc: '永久 +7 最大生命值并立即回复 7 HP。' },
      { id: 'gold', icon: '◈', title: '银河军费', tag: '黑市扫货', tone: 'gold', desc: '立即获得 +100 星币，抢先在银河黑市构筑核心牌组！' },
      { id: 'smith', icon: '⚒️', title: '精炼起手', tag: '精准强化', tone: 'primary', desc: '从初始牌库任选 1 张卡牌永久升级为 + 版本。' },
      { id: 'relic', icon: '☠', title: '星核豪赌', tag: '高危高回报', tone: 'risk', desc: '承受 14 点装甲损毁，随机获得 1 件非普通或稀有星核遗物！' },
    ];
  }

  function chooseBlessing(idx) {
    if (!state.run || state.screen !== 'blessing' || !state.blessing) return;
    const opt = state.blessing.options[idx];
    if (!opt) return;

    const complete = () => {
      state.run.blessingPending = false;
      state.blessing = null;
      if (state.run.hextechEnabled) {
        openHextechDraft(1);
      } else {
        state.screen = 'map';
        persistRun();
        emit('blessing_done');
      }
    };

    if (opt.id === 'maxhp') {
      gainMaxHp(7);
      complete();
      return;
    }
    if (opt.id === 'gold') {
      gainGold(100);
      complete();
      return;
    }
    if (opt.id === 'smith') {
      const upgradable = state.run.deck.filter(c => !c.upgraded && CARDS[c.id] && CARDS[c.id].up);
      if (!upgradable.length) { complete(); return; }
      openPicker({
        title: '星穹启航赐福：精炼起手卡牌',
        subtitle: '选择 1 张初始卡牌永久升级为 + 版本',
        cards: upgradable,
        minSelect: 1,
        maxSelect: 1,
        allowCancel: true,
        showUpgradePreview: true,
        onConfirm: (idxs) => {
          if (idxs.length) {
            upgradable[idxs[0]].upgraded = true;
            AudioSFX.upgrade();
            complete();
          } else {
            emit('picker_cancel');
          }
        }
      });
      return;
    }
    if (opt.id === 'relic') {
      damageOutCombat(14);
      grantRandomRelic(['uncommon', 'rare']);
      complete();
      return;
    }
  }

  // =========================================================================
  // RUN LIFECYCLE
  // =========================================================================
  function startNewRun(pilotId, ascension = 0, useHextech = state.selectedHextech, dailyOpts = null) {
    clearCombatTimers();
    const pilot = getPilot(pilotId);
    const asc = dailyOpts ? 0 : Math.max(0, Math.min(10, ascension));
    const maxHp = Math.max(45, pilot.maxHp - (asc >= 5 ? 5 : 0));
    const deck = pilot.starterDeck.map(cid => ({ uid: nextUid(), id: cid, upgraded: false }));
    if (asc >= 6) deck.push({ uid: nextUid(), id: 'cu_clumsy', upgraded: false });

    const startRelic = RELICS[pilot.relicId];
    const startPotSlots = asc >= 9 ? [null, null] : [null, null, null];
    const startGold = pilot.gold + (dailyOpts && dailyOpts.mutator.id === 'rich' ? 150 : 0);

    state.run = {
      runId: `run_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      recordedRunId: null,
      recordedWon: false,
      savedScreen: 'blessing',
      pendingShop: null,
      pendingEvent: null,
      pendingRest: false,
      pilotId: pilot.id,
      pilotName: pilot.name,
      classId: pilot.classId,
      ascension: asc,
      hextechEnabled: dailyOpts ? true : !!useHextech,
      isDaily: !!dailyOpts,
      dailyDate: dailyOpts ? dailyOpts.dateStr : null,
      dailyMutator: dailyOpts ? dailyOpts.mutator.id : null,
      dailyMutatorName: dailyOpts ? dailyOpts.mutator.name : null,
      rngState: dailyOpts ? dailyOpts.seed : null,
      hextechs: [],
      hextechDraft: null,
      pendingReward: null,
      pendingBossRelics: null,
      pendingActAdvance: false,
      heartCleared: false,
      isAct4Core: false,
      act: 1,
      floor: 0,
      hp: maxHp,
      maxHp,
      gold: startGold,
      deck,
      relics: [{ id: startRelic.id, counter: startRelic.counter || 0, used: false }],
      potions: startPotSlots,
      shopRemovals: 0,
      map: null,
      blessingPending: true,
      seenEvents: [],
      endless: false,
      rareOffset: 0,
      quickAutoEnterCombat: false,
      lastDamageSource: null,
      startTime: Date.now(),
      elapsedMs: 0,
      stats: {
        combatsWon: 0,
        elitesSlain: 0,
        bossesSlain: 0,
        perfectBosses: 0,
        maxSingleHit: 0,
        maxBlockTurn: 0,
        maxPoisonEnemy: 0,
        maxCombo: 0,
        cardsPlayed: 0,
        goldEarned: startGold,
      },
    };
    // Daily 'draft' mutator: add 2 upgraded uncommon class cards using deterministic rng
    if (dailyOpts && dailyOpts.mutator.id === 'draft') {
      const unc = shuffle(getClassRewardPool(pilot.classId).uncommon).slice(0, 2);
      unc.forEach(cid => state.run.deck.push({ uid: nextUid(), id: cid, upgraded: true }));
    }
    state.run.map = generateActMap(1, asc);
    state.combat = null;
    state.hextechDraft = null;
    state.reward = null;
    state.shop = null;
    state.event = null;
    state.picker = null;
    state.bossRelicChoices = null;
    state.runResult = null;
    state.blessing = { options: buildBlessingOptions() };
    state.screen = 'blessing';
    persistRun();
    AudioSFX.click();
    emit('new_run');
  }

  function startDailyRun() {
    const info = getDailyChallengeInfo();
    startNewRun(info.pilot.id, 0, true, info);
  }

  function quickStartRun(pilotId = state.selectedPilotId, ascension = state.selectedAscension, useHextech = state.selectedHextech) {
    startNewRun(pilotId, ascension, useHextech, null);
    if (!state.run) return;
    // Auto-apply balanced starter blessing (+7 Max HP) and jump straight into Hextech Draft or Floor 1 Combat!
    gainMaxHp(7);
    state.run.blessingPending = false;
    state.blessing = null;
    if (state.run.hextechEnabled) {
      state.run.quickAutoEnterCombat = true;
      openHextechDraft(1);
    } else {
      state.screen = 'map';
      const firstReach = getReachableNodeIds();
      if (firstReach.length > 0) {
        enterMapNode(firstReach[0]);
      } else {
        persistRun();
        emit('map');
      }
    }
  }

  function quickEnterFirstFloor() {
    if (!state.run || state.screen !== 'map') return false;
    const reach = getReachableNodeIds();
    if (!reach.length) return false;
    const pick = reach[Math.floor(rng() * reach.length)];
    enterMapNode(pick);
    return true;
  }

  function resumeSavedRun() {
    clearCombatTimers();
    const saved = PlatformSDK.getMeta().activeRun;
    if (!saved || !saved.map) return false;
    state.run = JSON.parse(JSON.stringify(saved));
    if (!state.run.runId) state.run.runId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    if (!Array.isArray(state.run.hextechs)) state.run.hextechs = [];
    state.run.startTime = Date.now() - (state.run.elapsedMs || 0);
    if (!state.run.map.bossTid || !state.run.map.bossGroup) {
      const effAct = (((state.run.act || 1) - 1) % 3) + 1;
      const bossPool = ENCOUNTERS[effAct].boss;
      const bg = bossPool[Math.floor(rng() * bossPool.length)].slice();
      state.run.map.bossGroup = bg;
      state.run.map.bossTid = bg[0];
    }
    state.combat = null;
    state.reward = null;
    state.shop = null;
    state.event = null;
    state.picker = null;
    state.bossRelicChoices = null;
    state.runResult = null;
    state.hextechDraft = null;
    state.blessing = null;

    if (state.run.isAct4Core) {
      AudioSFX.stance('divinity');
      startCombat('boss', ['boss_spire_core']);
      return true;
    } else if (state.run.blessingPending || state.run.savedScreen === 'blessing') {
      state.blessing = { options: buildBlessingOptions() };
      state.screen = 'blessing';
    } else if (state.run.hextechDraft && state.run.hextechDraft.choices?.length) {
      state.hextechDraft = state.run.hextechDraft;
      state.screen = 'hextech';
    } else if (state.run.pendingReward) {
      state.reward = state.run.pendingReward;
      state.screen = 'reward';
    } else if (Array.isArray(state.run.pendingBossRelics) && state.run.pendingBossRelics.length) {
      state.bossRelicChoices = state.run.pendingBossRelics.map(id => RELICS[id]).filter(Boolean);
      if (state.bossRelicChoices.length) {
        state.screen = 'boss_relic';
      } else {
        state.run.pendingBossRelics = null;
        advanceToNextAct();
        return true;
      }
    } else if (state.run.pendingActAdvance) {
      advanceToNextAct();
      return true;
    } else if (state.run.savedScreen === 'rest' || state.run.pendingRest) {
      state.screen = 'rest';
    } else if ((state.run.savedScreen === 'shop' || state.run.pendingShop) && state.run.pendingShop) {
      const restoredShop = state.run.pendingShop;
      if (Array.isArray(restoredShop.relics)) {
        restoredShop.relics.forEach(it => {
          if (it && it.relic && it.relic.id && RELICS[it.relic.id]) it.relic = RELICS[it.relic.id];
        });
      }
      state.shop = restoredShop;
      state.screen = 'shop';
    } else if ((state.run.savedScreen === 'event' || state.run.pendingEvent) && state.run.pendingEvent && state.run.pendingEvent.id) {
      const pe = state.run.pendingEvent;
      const restoredEv = generateRandomEvent(state.run, pe.id, rng, pe.allyId);
      if (restoredEv) {
        restoredEv.resolvedText = pe.resolvedText || null;
        state.event = restoredEv;
        state.screen = 'event';
      } else {
        state.run.pendingEvent = null;
        state.screen = 'map';
      }
    } else {
      // Defensive recovery: if saved on a completed dead-end Boss node, never softlock!
      const curNode = state.run.map.nodes.find(n => n.id === state.run.map.currentNodeId);
      if (curNode && curNode.type === 'boss' && (!curNode.next || curNode.next.length === 0)) {
        const owned = new Set(state.run.relics.map(r => r.id));
        const pool = shuffle(Object.values(RELICS).filter(r => r.tier === 'boss' && !owned.has(r.id)));
        if (pool.length) {
          state.bossRelicChoices = pool.slice(0, 3);
          state.run.pendingBossRelics = state.bossRelicChoices.map(r => r.id);
          state.run.pendingActAdvance = true;
          state.screen = 'boss_relic';
          persistRun();
        } else {
          advanceToNextAct();
          return true;
        }
      } else {
        state.screen = 'map';
      }
    }
    AudioSFX.click();
    emit('resume_run');
    return true;
  }

  function persistRun() {
    if (!state.run) return;
    state.run.elapsedMs = Date.now() - state.run.startTime;
    if (state.run.isAct4Core) {
      state.run.savedScreen = 'act4_core';
    } else if (state.screen !== 'combat') {
      state.run.savedScreen = state.screen;
    }
    state.run.pendingShop = (state.screen === 'shop' && state.shop) ? state.shop : null;
    state.run.pendingRest = (state.screen === 'rest');
    state.run.pendingEvent = (state.screen === 'event' && state.event)
      ? { id: state.event.id, resolvedText: state.event.resolvedText || null, allyId: state.event.allyId ?? null }
      : null;
    PlatformSDK.saveActiveRun(state.run);
  }

  function getReachableNodeIds() {
    if (!state.run || !state.run.map) return [];
    const map = state.run.map;
    if (!map.currentNodeId) {
      return map.nodes.filter(n => n.row === 0).map(n => n.id);
    }
    const cur = map.nodes.find(n => n.id === map.currentNodeId);
    return cur ? cur.next.slice() : [];
  }

  function enterMapNode(nodeId) {
    if (!state.run || state.screen !== 'map') return;
    const reachable = getReachableNodeIds();
    if (!reachable.includes(nodeId)) return;
    const node = state.run.map.nodes.find(n => n.id === nodeId);
    if (!node) return;

    state.run.map.currentNodeId = node.id;
    node.visited = true;
    if (!Array.isArray(state.run.map.visitedPath)) state.run.map.visitedPath = [];
    state.run.map.visitedPath.push(node.id);
    state.run.floor += 1;
    // Per-floor Hextech passives!
    if (hasHextech('hx_s_metabolic')) {
      state.run.hp = Math.min(state.run.maxHp, state.run.hp + 3);
    }
    if (hasHextech('hx_p_march') && state.run.floor % 2 === 0) {
      state.run.maxHp += 2;
      state.run.hp = Math.min(state.run.maxHp, state.run.hp + 2);
      upgradeRandomDeckCard();
    }
    AudioSFX.click();

    if (node.type === 'monster') {
      const kind = (state.run.floor % 10 <= 2) ? 'easy' : 'normal';
      startCombat(kind);
    } else if (node.type === 'elite') {
      startCombat('elite');
    } else if (node.type === 'boss') {
      startCombat('boss', state.run.map.bossGroup || null);
    } else if (node.type === 'rest') {
      state.screen = 'rest';
      persistRun();
      emit('rest');
    } else if (node.type === 'shop') {
      openShop();
    } else if (node.type === 'chest') {
      openChest();
    } else if (node.type === 'event') {
      state.event = generateRandomEvent(state.run, null, rng);
      state.event.resolvedText = null;
      state.screen = 'event';
      persistRun();
      emit('event');
    }
  }

  // =========================================================================
  // HELPERS (Deck, Gold, Relics, Potions, Out-of-combat HP)
  // =========================================================================
  function addCardToDeck(cardId, upgraded = false) {
    const def = CARDS[cardId];
    const autoUp = !!(hasHextech('hx_p_level_up') && def && def.up);
    const inst = { uid: nextUid(), id: cardId, upgraded: !!(upgraded || autoUp) };
    state.run.deck.push(inst);
    return inst;
  }

  function removeCardFromDeck(uid) {
    const idx = state.run.deck.findIndex(c => c.uid === uid);
    if (idx < 0) return false;
    const [removed] = state.run.deck.splice(idx, 1);
    if (removed.id === 'cu_parasite') {
      state.run.maxHp = Math.max(10, state.run.maxHp - 3);
      state.run.hp = Math.min(state.run.hp, state.run.maxHp);
    }
    return true;
  }

  function upgradeRandomDeckCard() {
    const cands = state.run.deck.filter(c => !c.upgraded && CARDS[c.id] && CARDS[c.id].up);
    if (!cands.length) return null;
    const pick = cands[Math.floor(rng() * cands.length)];
    pick.upgraded = true;
    return pick;
  }

  function gainGold(amount) {
    if (amount <= 0) return;
    state.run.gold += amount;
    state.run.stats.goldEarned += amount;
    AudioSFX.gold();
  }

  function healOutCombat(amount) {
    if (amount <= 0) return;
    state.run.hp = Math.min(state.run.maxHp, state.run.hp + amount);
    AudioSFX.heal();
  }

  function damageOutCombat(amount) {
    if (amount <= 0) return;
    state.run.hp = Math.max(1, state.run.hp - amount);
    AudioSFX.hit();
  }

  function gainMaxHp(amount) {
    state.run.maxHp += amount;
    state.run.hp = Math.min(state.run.maxHp, state.run.hp + amount);
    AudioSFX.heal();
  }

  function grantRelic(relicId) {
    const def = RELICS[relicId];
    if (!def || hasRelic(relicId)) return null;
    state.run.relics.push({ id: relicId, counter: def.counter || 0, used: false });
    if (relicId === 'lee_waffle') {
      state.run.maxHp += 7;
      state.run.hp = state.run.maxHp;
    } else if (relicId === 'boss_astrolabe') {
      const allBasics = state.run.deck.filter(c => c.id.endsWith('_strike') || c.id.endsWith('_defend'));
      const ordered = [
        ...shuffle(allBasics.filter(c => !c.upgraded)),
        ...shuffle(allBasics.filter(c => c.upgraded)),
      ];
      const pool = [...getClassRewardPool(state.run.classId).uncommon, ...getClassRewardPool(state.run.classId).rare];
      for (let i = 0; i < Math.min(3, ordered.length); i++) {
        const idx = state.run.deck.indexOf(ordered[i]);
        if (idx >= 0) {
          const newId = pool[Math.floor(rng() * pool.length)];
          state.run.deck[idx] = { uid: nextUid(), id: newId, upgraded: true };
        }
      }
    }
    if (state.run.relics.length >= 10) PlatformSDK.unlockAchievement('relic_hoarder');
    if (hasHextech('hx_s_cyber')) {
      state.run.maxHp += 2;
      state.run.hp = Math.min(state.run.maxHp, state.run.hp + 2);
    }
    AudioSFX.power();
    return def;
  }

  function grantRandomRelic(allowedTiers = ['common', 'uncommon', 'rare']) {
    const owned = new Set(state.run.relics.map(r => r.id));
    const pool = Object.values(RELICS).filter(r => allowedTiers.includes(r.tier) && !owned.has(r.id));
    if (!pool.length) {
      gainGold(50);
      return null;
    }
    const pick = pool[Math.floor(rng() * pool.length)];
    return grantRelic(pick.id);
  }

  function grantRandomPotion() {
    if (hasRelic('boss_sozu')) return null;
    const slot = state.run.potions.findIndex(p => p === null);
    if (slot < 0) return null;
    const keys = Object.keys(POTIONS);
    const id = keys[Math.floor(rng() * keys.length)];
    state.run.potions[slot] = id;
    return POTIONS[id];
  }

  function rollCardChoices(count = 3, forceRare = false, excludeIds = null) {
    const pool = getClassRewardPool(state.run.classId);
    const chosen = [];
    const used = new Set(excludeIds || []);
    const upgradeChance = state.run.act >= 3 ? 0.30 : state.run.act === 2 ? 0.16 : 0.05;
    if (typeof state.run.rareOffset !== 'number') state.run.rareOffset = 0;

    for (let i = 0; i < count; i++) {
      let list;
      let pickedRarity = 'common';
      if (forceRare) {
        list = pool.rare;
        pickedRarity = 'rare';
      } else {
        const r = rng();
        const baseRare = state.run.act >= 3 ? 0.22 : state.run.act === 2 ? 0.14 : 0.08;
        const rareP = Math.min(0.65, baseRare + state.run.rareOffset * 0.03);
        const uncomP = 0.40;
        if (r < rareP) {
          list = pool.rare;
          pickedRarity = 'rare';
          state.run.rareOffset = 0;
        } else if (r < rareP + uncomP) {
          list = pool.uncommon;
          pickedRarity = 'uncommon';
          state.run.rareOffset += 1;
        } else {
          list = pool.common;
          pickedRarity = 'common';
          state.run.rareOffset += 1;
        }
      }
      let cands = list.filter(id => !used.has(id));
      if (!cands.length) cands = [...pool.uncommon, ...pool.common, ...pool.rare].filter(id => !used.has(id));
      const cid = cands.length ? cands[Math.floor(rng() * cands.length)] : pool.common[0];
      used.add(cid);
      const def = CARDS[cid];
      const forceUp = !!(hasHextech('hx_p_level_up') && def && def.up);
      chosen.push({ uid: nextUid(), id: cid, upgraded: forceUp || rng() < upgradeChance });
    }
    return chosen;
  }

  // =========================================================================
  // COMBAT ENGINE (Authentic Slay the Spire Mechanics)
  // =========================================================================
  function startCombat(kind, forcedGroup = null) {
    clearCombatTimers();
    const run = state.run;
    const enemies = spawnEncounterEnemies(run.act, kind, run.floor, run.ascension, forcedGroup, !!run.hextechEnabled, rng);
    const combatDeck = run.deck.map(c => ({ ...c, tempZero: false, combatZero: false, decay: 0, retainBonus: 0 }));

    // Daily Challenge Mutators on enemies
    if (run.isDaily && run.dailyMutator === 'overclock') {
      enemies.forEach(e => { e.maxHp = Math.round(e.maxHp * 1.15); e.hp = e.maxHp; });
    }
    if (run.isDaily && run.dailyMutator === 'rich') {
      enemies.forEach(e => { e.status.str = (e.status.str || 0) + 1; });
    }
    if (run.isDaily && run.dailyMutator === 'draft') {
      enemies.forEach(e => { if (e.isElite) e.block += 10; });
    }
    if (run.isDaily && run.dailyMutator === 'duel') {
      enemies.forEach(e => { e.status.str = (e.status.str || 0) + 2; });
    }

    // Innate cards move to top of draw pile
    const innates = [];
    const rest = [];
    combatDeck.forEach(c => {
      const def = CARDS[c.id];
      const isInnate = def.innate || (c.upgraded && def.up && def.up.innate);
      if (isInnate) innates.push(c); else rest.push(c);
    });
    const drawPile = [...shuffle(rest), ...shuffle(innates)]; // pop() draws from end!

    // P0: Count ALL owned Energy Boss Relics instead of boolean OR!
    const energyBossRelicCount = ['boss_overdrive', 'boss_coffee', 'boss_sozu', 'boss_philo'].filter(id => hasRelic(id)).length;
    const lastStandHx = getHextech('hx_g_last_stand');
    const baseEnergy = 3 + energyBossRelicCount + (hasHextech('hx_p_urf') ? 1 : 0) + (hasHextech('hx_p_tf_ace_formation') ? 1 : 0);

    // Prismatic Resonance: Elites & Bosses resonate with +15% HP per Prismatic Augment owned!
    const prismCnt = countHextechTier('prismatic');
    if (prismCnt > 0 && (kind === 'elite' || kind === 'boss')) {
      const mult = 1 + prismCnt * 0.15;
      enemies.forEach(e => {
        e.maxHp = Math.round(e.maxHp * mult);
        e.hp = e.maxHp;
        e.prismaticResonance = prismCnt;
      });
    }

    state.combat = {
      kind, // easy | normal | elite | boss
      turn: 0,
      enemyTurn: 1,
      phase: 'player', // player | enemy | ended
      hpAtStart: run.hp,
      hpLostThisCombat: 0,
      baseEnergy,
      energy: baseEnergy,
      block: 0,
      playerStatus: {},
      stance: 'none', // none | calm | wrath | divinity
      mantra: 0,
      orbSlots: (run.classId === 'defect' ? 3 : 0) + (hasHextech('hx_g_class_defect') ? 1 : 0),
      orbs: [], // { type: 'lightning'|'frost'|'dark'|'plasma', darkDmg: 6 }
      drawPile,
      hand: [],
      discardPile: [],
      exhaustPile: [],
      enemies,
      startedSolo: enemies.length === 1,
      endingPlayerTurn: false,
      killsThisCombat: 0,
      selectedCardIndex: -1,
      actingEnemyUid: null,
      cardsPlayedTurn: 0,
      cardsPlayedCombat: 0,
      comboCount: 0,
      discardsThisTurn: 0,
      hitBurstIdx: 0,
      maxPendingHitDelay: 0,
      attacksPlayedTurn: 0,
      skillsPlayedTurn: 0,
      luojiMantraTurn: 0,
      damageDealtTurn: 0,
      blockGainedTurn: 0,
      orbsEvokedCombat: 0,
      evokeCounter: 0,
      discardedThisTurn: false,
      stanceSwitchedThisTurn: false,
      watcherHxDrawsTurn: 0,
      silentHxPoisonTurn: 0,
      doubleTroubleUsed: false,
      axiomUsedTurn: false,
      carryBattery: false,
      carryIceCream: null,
      vampDmgPool: 0,
      vampHealedCombat: 0,
      activeCardCost: null,
      activeCardBaseCost: null,
      activeCardDef: null,
      activeCardInst: null,
      aceFormationActive: hasHextech('hx_p_tf_ace_formation'),
      tfWingmanAtkCount: 0,
      tfCrystalStacks: 0,
      marsAtkUsedTurn: false,
      marsSkillUsedTurn: false,
      enemyAttackedThisTurn: false,
      hpLostDuringEnemyTurn: 0,
      grazeTriggered: false,
      firstAttackUsed: false,
      clawBonus: 0,
      vaultExtraTurn: false,
      logs: [`进入战斗！迎战 ${enemies.map(e => e.name).join(' + ')}`],
    };

    const cb = state.combat;

    if (run.isDaily && run.dailyMutator === 'duel') {
      cb.playerStatus.str = (cb.playerStatus.str || 0) + 2;
    }

    // ---- Start-of-Combat Relics ----
    if (hasRelic('pilot_balier')) {
      cb.block += 10;
      cb.playerStatus.metallicize = (cb.playerStatus.metallicize || 0) + 2;
    }
    if (hasRelic('pilot_brad')) cb.playerStatus.str = (cb.playerStatus.str || 0) + 2;
    if (hasRelic('pilot_mirna')) {
      enemies.forEach(e => { applyEnemyDebuff(e, 'weak', 1); applyEnemyDebuff(e, 'poison', 3); });
    }
    if (hasRelic('pilot_natalie')) channelOrb('lightning');
    if (hasRelic('pilot_tardis')) { channelOrb('dark'); channelOrb('frost'); }
    if (hasRelic('pilot_debbie')) cb.playerStatus.focus = (cb.playerStatus.focus || 0) + 1;
    if (hasRelic('pilot_luoji')) cb.mantra = 3;
    if (hasRelic('pilot_elena')) addTempCardToHand('wt_miracle', 1);
    if (hasRelic('pilot_victoria')) {
      const earned = Math.max(run.gold, run.stats?.goldEarned || 0);
      const bonus = Math.min(4, Math.floor(earned / 220));
      if (bonus > 0) cb.playerStatus.str = (cb.playerStatus.str || 0) + bonus;
    }

    if (hasRelic('vajra')) cb.playerStatus.str = (cb.playerStatus.str || 0) + 1;
    if (hasRelic('oddly_smooth')) cb.playerStatus.dex = (cb.playerStatus.dex || 0) + 1;
    if (hasRelic('anchor')) cb.block += 10;
    if (hasRelic('data_disk')) cb.playerStatus.focus = (cb.playerStatus.focus || 0) + 1;
    if (hasRelic('teardrop')) cb.stance = 'calm';
    if (hasRelic('boss_philo')) enemies.forEach(e => { e.status.str = (e.status.str || 0) + 1; });
    if (hasRelic('boss_overdrive')) {
      cb.drawPile.unshift({ uid: nextUid(), id: 'st_wound', upgraded: false });
      cb.drawPile.unshift({ uid: nextUid(), id: 'st_wound', upgraded: false });
      cb.drawPile = shuffle(cb.drawPile);
    }

    // ---- Start-of-Combat Hextech Augments ----
    if (hasHextech('hx_s_cyber')) {
      cb.block += Math.max(4, run.relics.length * 2);
    }
    if (hasHextech('hx_s_ascension1')) {
      cb.playerStatus.str = (cb.playerStatus.str || 0) + 1;
    }
    if (hasHextech('hx_s_tf_shield_cap')) {
      cb.block += 10;
    }
    const cel1 = getHextech('hx_s_celestial1');
    if (cel1 && cel1.overflowBlock > 0) {
      cb.block += cel1.overflowBlock;
      cel1.overflowBlock = 0;
    }
    if (lastStandHx && lastStandHx.used) {
      cb.playerStatus.str = (cb.playerStatus.str || 0) + 2;
      cb.playerStatus.dex = (cb.playerStatus.dex || 0) + 2;
    }
    if (hasHextech('hx_g_class_defect')) {
      if (cb.orbSlots < 1) cb.orbSlots = 3;
      cb.playerStatus.focus = (cb.playerStatus.focus || 0) + 1;
      channelOrb('frost');
    }
    if (hasHextech('hx_p_cruel_pact')) {
      cb.playerStatus.str = (cb.playerStatus.str || 0) + 3;
    }
    if (hasHextech('hx_p_march')) {
      cb.playerStatus.str = (cb.playerStatus.str || 0) + (1 + Math.floor(run.floor / 6));
    }
    if (hasHextech('hx_p_echo_matrix')) {
      cb.playerStatus.echoForm = (cb.playerStatus.echoForm || 0) + 1;
    }
    if (hasHextech('hx_p_glass_cannon')) {
      cb.playerStatus.vuln = (cb.playerStatus.vuln || 0) + 1;
    }
    if (hasHextech('hx_p_fortress_god')) {
      cb.playerStatus.barricade = (cb.playerStatus.barricade || 0) + 1;
    }
    if (hasHextech('hx_p_divine_oracle')) {
      cb.mantra = (cb.mantra || 0) + 4;
    }

    state.screen = 'combat';
    startPlayerTurn(false);
  }

  function addCrystalEnergyCharge(n) {
    const cb = state.combat;
    if (!cb || cb.phase === 'ended' || n <= 0 || !hasHextech('hx_p_tf_crystal_storm')) return;
    cb.tfCrystalStacks = (cb.tfCrystalStacks || 0) + n;
    while (cb.tfCrystalStacks >= 6 && cb.phase !== 'ended' && aliveEnemies().length > 0) {
      cb.tfCrystalStacks -= 6;
      combatLog('💠 星海晶核风暴爆发！对全体敌机倾泻 14 点星海弹幕并回复 5 点护盾！');
      aliveEnemies().forEach(e => dealDirectEnemyDamage(e, 14, '💠'));
      gainBlockRaw(5);
    }
  }

  function gainCombatEnergy(n, showFloat = false) {
    const cb = state.combat;
    if (!cb || cb.phase === 'ended' || n <= 0) return;
    cb.energy += n;
    if (showFloat) vfx({ type: 'float_player', text: `+${n} ⚡`, color: '#ffe08a' });
    addCrystalEnergyCharge(n);
  }

  function combatLog(msg) {
    if (!state.combat) return;
    state.combat.logs.unshift(msg);
    if (state.combat.logs.length > 30) state.combat.logs.length = 30;
  }

  function emitRelicProc(id, label = '') {
    vfx({ type: 'relic_proc', id, label });
  }

  function emitHexProc(id, label = '') {
    vfx({ type: 'hex_proc', id, label });
  }

  function bumpCombo(n = 1) {
    const cb = state.combat;
    if (!cb || n <= 0) return;
    cb.comboCount = (cb.comboCount || 0) + n;
    if (state.run && state.run.stats && cb.comboCount > (state.run.stats.maxCombo || 0)) {
      state.run.stats.maxCombo = cb.comboCount;
    }
    if (cb.comboCount >= 3) {
      vfx({ type: 'combo_pop', count: cb.comboCount });
    }
  }

  function aliveEnemies() {
    return state.combat ? state.combat.enemies.filter(e => e.hp > 0) : [];
  }

  function startPlayerTurn(isVaultExtraTurn = false) {
    const cb = state.combat;
    if (!cb || cb.phase === 'ended' || cb.phase === 'victory_delay') return;
    cb.turn += 1;
    cb.phase = 'player';
    cb.endingPlayerTurn = false;
    cb.selectedCardIndex = -1;
    cb.actingEnemyUid = null;
    cb.cardsPlayedTurn = 0;
    cb.comboCount = 0;
    cb.discardsThisTurn = 0;
    cb.hitBurstIdx = 0;
    cb.maxPendingHitDelay = 0;
    cb.attacksPlayedTurn = 0;
    cb.skillsPlayedTurn = 0;
    cb.luojiMantraTurn = 0;
    cb.damageDealtTurn = 0;
    cb.blockGainedTurn = 0;
    cb.discardedThisTurn = false;
    cb.stanceSwitchedThisTurn = false;
    cb.watcherHxDrawsTurn = 0;
    cb.silentHxPoisonTurn = 0;
    cb.doubleTroubleUsed = false;
    cb.axiomUsedTurn = false;
    cb.marsAtkUsedTurn = false;
    cb.marsSkillUsedTurn = false;
    cb.playerStatus.noDraw = 0;
    cb.playerStatus.tfOverdrive = 0;

    // Reset Heart/Core Invincible cap at the start of every player turn
    aliveEnemies().forEach(e => {
      if (e.invincibleCap > 0) e.status.invincible = e.invincibleCap;
    });

    // Blasphemy backlash
    if (cb.playerStatus.blasphemy > 0) {
      cb.playerStatus.blasphemy = 0;
      loseHpDirect(35);
      if (cb.phase === 'ended') return;
    }

    // Block decay (only between turns, never wipe Turn-1 start-of-combat block from Anchor/Balier/Hextech!)
    if (cb.turn > 1) {
      if (cb.playerStatus.barricade > 0 || cb.playerStatus.blur > 0) {
        if (cb.playerStatus.blur > 0) cb.playerStatus.blur -= 1;
      } else if (hasRelic('calipers')) {
        const afterCal = Math.max(0, cb.block - 15);
        cb.block = hasHextech('hx_s_tf_shield_cap') ? Math.max(afterCal, Math.min(8, cb.block)) : afterCal;
      } else if (hasHextech('hx_s_tf_shield_cap')) {
        cb.block = Math.min(8, cb.block);
      } else {
        cb.block = 0;
      }
    }

    // Energy
    const keepEnergy = hasRelic('ice_cream') ? (typeof cb.carryIceCream === 'number' ? cb.carryIceCream : cb.energy) : 0;
    cb.carryIceCream = null;
    cb.energy = keepEnergy;
    gainCombatEnergy(cb.baseEnergy);
    if (cb.turn === 1 && hasRelic('lantern')) gainCombatEnergy(1);
    if (cb.turn === 1 && state.run.isDaily && state.run.dailyMutator === 'overclock') gainCombatEnergy(1);
    if (cb.turn === 1 && hasHextech('hx_g_binary')) gainCombatEnergy(1);
    const soloThrill = cb.turn % 3 === 1 && hasHextech('hx_s_thrill') && cb.startedSolo;
    if (soloThrill) {
      gainCombatEnergy(1);
      combatLog('🎯 狩猎律动（单挑锁定）：触发 +1 能量并抽 1 牌！');
    }
    if (cb.grazeTriggered) {
      cb.grazeTriggered = false;
      gainCombatEnergy(1);
      gainBlockRaw(3);
      combatLog('✈️ 擦弹充能模组触发！零损格挡奖励 +1 能量与 +3 护盾！');
    }
    if (hasHextech('hx_g_battery')) {
      if (cb.turn === 1) {
        gainCombatEnergy(2);
        combatLog('🔋 蓝电池超频！首回合额外获得 +2 能量！');
      } else if (cb.carryBattery) {
        gainCombatEnergy(1);
        vfx({ type: 'float_player', text: '🔋 +1⚡', color: '#38bdf8' });
      }
      cb.carryBattery = false;
    }
    if (cb.playerStatus.energyNext > 0) {
      const en = cb.playerStatus.energyNext;
      cb.playerStatus.energyNext = 0;
      gainCombatEnergy(en);
    }

    // Plasma Orbs start-of-turn energy + Loop front orb trigger
    const plasmaCount = cb.orbs.filter(o => o.type === 'plasma').length;
    if (plasmaCount > 0) gainCombatEnergy(plasmaCount);
    if (cb.playerStatus.loop > 0 && cb.orbs.length > 0) {
      for (let i = 0; i < cb.playerStatus.loop; i++) triggerOrbPassive(cb.orbs[0]);
    }

    // Start-of-turn relics, Hextechs & powers
    if (cb.turn === 2 && hasRelic('horn_cleat')) { gainBlockRaw(14); emitRelicProc('horn_cleat', '二段电磁盾 +14🛡'); }
    if (cb.turn === 2 && hasHextech('hx_s_second_wind')) {
      healInCombat(6);
      gainBlockRaw(6);
      gainCombatEnergy(1);
      emitHexProc('hx_s_second_wind', '🍃 复苏之风!');
      combatLog('🍃 复苏之风触发！恢复 6 HP、获得 6 护盾并 +1 能量！');
    }
    if (cb.turn === 3 && hasHextech('hx_s_ascension1')) {
      cb.playerStatus.str = (cb.playerStatus.str || 0) + 2;
      cb.playerStatus.dex = (cb.playerStatus.dex || 0) + 2;
      emitHexProc('hx_s_ascension1', '🚀 飞升协议 +2/+2!');
      combatLog('🚀 飞升协议启动！获得 +2 火力与 +2 机动！');
    }
    if (cb.playerStatus.demonForm > 0) cb.playerStatus.str = (cb.playerStatus.str || 0) + cb.playerStatus.demonForm;
    if (cb.playerStatus.fumes > 0) aliveEnemies().forEach(e => applyEnemyDebuff(e, 'poison', cb.playerStatus.fumes));
    if (cb.playerStatus.bias > 0) cb.playerStatus.focus = (cb.playerStatus.focus || 0) - cb.playerStatus.bias;
    if (cb.playerStatus.devotion > 0) gainMantra(cb.playerStatus.devotion);
    if (hasRelic('hourglass')) {
      emitRelicProc('hourglass', '⏳ 沙漏 3伤');
      aliveEnemies().forEach(e => dealDirectEnemyDamage(e, 3, '⏳'));
    }
    if (cb.turn === 1 && hasHextech('hx_p_glass_cannon')) {
      emitHexProc('hx_p_glass_cannon', '☄️ 轨道轰炸!');
      combatLog('☄️ 超新星重炮轨道齐射！对全体敌机造成 14 点轰炸伤害！');
      aliveEnemies().forEach(e => dealDirectEnemyDamage(e, 14, '☄️'));
    }

    // Roll enemy intents ONLY if NOT a Vault extra turn!
    if (!isVaultExtraTurn) {
      rollAllEnemyIntents();
    }

    // Check if start-of-turn damage killed everyone before Scry/Draw
    if (checkCombatVictory()) return;

    // Draw cards (with optional Foresight scry-before-draw!)
    let drawN = 5;
    if (cb.turn === 1 && hasRelic('pilot_lia')) drawN += 2;
    if (cb.turn === 1 && hasRelic('bag_prep')) drawN += 2;
    if (cb.turn === 1 && state.run.isDaily && state.run.dailyMutator === 'overclock') drawN += 1;
    if (cb.turn === 1 && hasHextech('hx_s_metabolic')) drawN += 1;
    if (soloThrill) drawN += 1;
    if (cb.turn === 1 && hasHextech('hx_p_level_up')) drawN += 1;
    if (cb.turn === 1 && hasHextech('hx_p_think_fast')) drawN += 2;
    if (cb.turn === 1 && hasHextech('hx_p_tf_ace_formation')) drawN += 2;
    if (hasRelic('boss_snecko')) drawN += 2;
    if (cb.playerStatus.drawNext > 0) {
      drawN += cb.playerStatus.drawNext;
      cb.playerStatus.drawNext = 0;
    }

    const finishTurnStart = () => {
      drawCards(drawN);
      if (cb.turn === 1 && hasHextech('hx_s_prep')) {
        upgradeRandomHandCard(2);
        gainBlockRaw(5);
        combatLog('🔧 战备整训：手牌中 2 张牌临时升级为 +，并获得 5 护盾！');
      }
      if (cb.turn === 1 && hasHextech('hx_g_tf_smart_bomb')) {
        addTempCardToHand('tf_smart_bomb', 1);
        combatLog('💣 终极雷霆爆弹已装载入手牌！');
      }
      if (cb.turn === 1 && hasHextech('hx_g_binary')) {
        const rarePool = getClassRewardPool(state.run.classId).rare;
        const cid = rarePool[Math.floor(rng() * rarePool.length)];
        addTempCardToHand(cid, 1, true, true);
        combatLog(`📡 二进制空投：免费获得 0 费升级金卡【${CARDS[cid].name}+】！`);
      }
      if (cb.turn === 1 && hasHextech('hx_g_class_iron')) {
        gainBlockRaw(4);
        addTempCardToHand('ic_truegrit', 1, true, false);
        combatLog('🌋 铁壁过载：获得 4 护盾并空投 0 费「钢铁毅力」！');
      }
      if (hasHextech('hx_g_class_silent')) {
        const inst = { uid: nextUid(), id: 'si_shiv', upgraded: false, tempZero: false };
        if (cb.hand.length < 10) cb.hand.push(inst);
        else cb.discardPile.push(inst);
      }
      if (cb.turn === 1 && hasHextech('hx_p_think_fast')) {
        cb.hand.forEach(c => { c.tempZero = true; });
        combatLog('⏱️ 伺机待发·棱彩生效！首回合全部手牌费用归 0！');
      } else if (cb.turn > 1 && cb.turn % 4 === 0 && hasHextech('hx_p_think_fast')) {
        const cands = cb.hand.filter(c => getCardCost(c, cb) > 0);
        if (cands.length) {
          const chosen = cands[Math.floor(rng() * cands.length)];
          chosen.tempZero = true;
          combatLog(`⏱️ 伺机待发再充能：【${CARDS[chosen.id].name}】本回合费用归 0！`);
        }
      }
      // Roy's Turn 1 & Every 2nd Turn Weapon Upgrade (Turns 1, 3, 5, 7...)
      if (hasRelic('pilot_roy') && cb.turn % 2 === 1) {
        upgradeRandomHandCard(1);
        emitRelicProc('pilot_roy', '🌟 武器升级+');
        combatLog('🌟 希望之光触发！随机手牌临时升级为 +');
      }
      if (checkCombatVictory()) return;
      emit('turn_start');
    };

    if (cb.playerStatus.foresight > 0) {
      if (cb.drawPile.length === 0 && cb.discardPile.length > 0) {
        cb.drawPile = shuffle(cb.discardPile);
        cb.discardPile = [];
      }
      if (cb.drawPile.length > 0) {
        makeCombatContext().scry(cb.playerStatus.foresight, finishTurnStart);
        return;
      }
    }

    finishTurnStart();
  }

  function rollAllEnemyIntents() {
    const cb = state.combat;
    const helper = makeCombatContext();
    cb.enemies.forEach(e => {
      if (e.hp <= 0) return;
      const tpl = ENEMY_TEMPLATES[e.tid];
      if (tpl && tpl.nextIntent) {
        e.intent = tpl.nextIntent(e, cb.enemyTurn, helper);
      }
    });
  }

  function drawCards(n) {
    const cb = state.combat;
    if (!cb || cb.playerStatus.noDraw > 0) return;
    for (let i = 0; i < n; i++) {
      if (cb.hand.length >= 10) break;
      if (cb.drawPile.length === 0) {
        if (cb.discardPile.length === 0) break;
        cb.drawPile = shuffle(cb.discardPile);
        cb.discardPile = [];
      }
      const card = cb.drawPile.pop();
      if (hasRelic('boss_snecko') && CARDS[card.id] && CARDS[card.id].cost >= 0) {
        card.sneckoCost = Math.floor(rng() * 4);
      }
      cb.hand.push(card);
    }
    AudioSFX.draw();
  }

  function addTempCardToHand(cardId, count = 1, tempZero = false, upgraded = false) {
    const cb = state.combat;
    if (!cb || cb.phase === 'ended') return;
    for (let i = 0; i < count; i++) {
      const def = CARDS[cardId];
      const isUp = !!(upgraded && def && def.up);
      const inst = { uid: nextUid(), id: cardId, upgraded: isUp, tempZero };
      if (cb.hand.length < 10) cb.hand.push(inst);
      else cb.discardPile.push(inst);
    }
  }

  function upgradeRandomHandCard(count = 1) {
    const cb = state.combat;
    if (!cb || cb.phase === 'ended') return;
    const cands = cb.hand.filter(c => !c.upgraded && CARDS[c.id] && CARDS[c.id].up);
    for (let i = 0; i < Math.min(count, cands.length); i++) {
      const idx = Math.floor(rng() * cands.length);
      cands.splice(idx, 1)[0].upgraded = true;
    }
  }

  // ---- DAMAGE & BLOCK CALCULATIONS (Exact Slay the Spire + Hextech Order!) ----
  function calcAttackDamage(baseDmg, targetEnemy, opts = {}) {
    const cb = state.combat;
    if (!cb) return baseDmg;
    let d = baseDmg;
    const effCost = opts.cardCost !== undefined ? opts.cardCost : cb.activeCardCost;
    const baseCost = opts.baseCost !== undefined ? opts.baseCost : cb.activeCardBaseCost;
    const isSig = opts.isSig !== undefined ? opts.isSig : !!(cb.activeCardInst && cb.activeCardInst.id.startsWith('sig_'));
    const isExhaustAtk = opts.isExhaustAttack !== undefined
      ? opts.isExhaustAttack
      : !!(cb.activeCardDef && cb.activeCardDef.exhaust && !(cb.activeCardInst?.upgraded && cb.activeCardDef.up && cb.activeCardDef.up.exhaust === false));
    const str = cb.playerStatus.str || 0;
    const strMult = opts.strMult || 1;
    d += str * strMult;
    if (opts.isShiv) d += (cb.playerStatus.accuracy || 0);
    if (isExhaustAtk && hasRelic('pilot_brad')) d += 4;
    if (!cb.firstAttackUsed && hasRelic('akabeko')) d += 8;
    if (!cb.firstAttackUsed && hasHextech('hx_s_tf_weapon_up')) d += 6;
    if (hasHextech('hx_s_feather') && typeof effCost === 'number' && effCost <= 1) d += 2;

    const pen = getRelic('pen_nib');
    if (pen && pen.counter === 9) d *= 2;

    if (cb.stance === 'wrath') d *= 2;
    else if (cb.stance === 'divinity') d *= 3;

    if (cb.playerStatus.tfOverdrive > 0) d *= 1.5;
    if (isSig && hasHextech('hx_p_tf_ace_formation')) d *= 1.4;
    if (hasHextech('hx_p_echo_matrix') && typeof baseCost === 'number' && baseCost >= 2) d *= 1.15;
    if (hasHextech('hx_p_glass_cannon')) d *= 1.50;
    if (hasHextech('hx_p_fortress_god') && cb.block >= 25) d *= 1.35;

    if (cb.playerStatus.weak > 0) d *= 0.75;
    if (targetEnemy) {
      if (targetEnemy.status.vuln > 0) d *= (hasRelic('paper_phrog') ? 1.75 : 1.5);
      if (targetEnemy.status.slow > 0) d *= (1 + cb.cardsPlayedTurn * 0.1);
      if (targetEnemy.status.intangible > 0) d = Math.min(1, d);
    }
    return Math.max(0, Math.floor(d));
  }

  function calcCardBlock(baseBlk, opts = {}) {
    const cb = state.combat;
    if (!cb) return baseBlk;
    const effCost = opts.cardCost !== undefined ? opts.cardCost : cb.activeCardCost;
    const baseCost = opts.baseCost !== undefined ? opts.baseCost : cb.activeCardBaseCost;
    const isSig = opts.isSig !== undefined ? opts.isSig : !!(cb.activeCardInst && cb.activeCardInst.id.startsWith('sig_'));
    let b = baseBlk + (cb.playerStatus.dex || 0);
    if (hasHextech('hx_s_feather') && typeof effCost === 'number') {
      if (effCost === 0) b += 2;
      else if (effCost === 1) b += 1;
    }
    if (isSig && hasHextech('hx_p_tf_ace_formation')) b = Math.round(b * 1.4);
    if (hasHextech('hx_p_echo_matrix') && typeof baseCost === 'number' && baseCost >= 2) b = Math.round(b * 1.15);
    if (cb.playerStatus.frail > 0) b *= 0.75;
    b = Math.max(0, Math.floor(b));
    if (hasHextech('hx_s_first_aid') && b > 0) b = Math.max(b + 2, Math.round(b * 1.25));
    return b;
  }

  function rollHextechCrit(dmg, enemy) {
    if (dmg <= 0 || !enemy) return { dmg, crit: false };
    const hasG = hasHextech('hx_g_lotus');
    const hasP = hasHextech('hx_p_jeweled_gauntlet');
    if (!hasG && !hasP) return { dmg, crit: false };
    const chance = (hasG && hasP) ? 0.60 : hasP ? 0.40 : 0.35;
    const mult = (hasG && hasP) ? 1.90 : hasP ? 1.75 : 1.65;
    if (rng() < chance) {
      let critDmg = Math.max(dmg + 1, Math.round(dmg * mult));
      if (enemy.status.intangible > 0) critDmg = Math.min(1, critDmg);
      if (hasP) gainBlockRaw(2);
      emitHexProc(hasP ? 'hx_p_jeweled_gauntlet' : 'hx_g_lotus', '💥 珠光暴击!');
      return { dmg: critDmg, crit: true };
    }
    return { dmg, crit: false };
  }

  function calcEnemyIntentDamage(enemy, baseDmg) {
    const cb = state.combat;
    if (!cb || !enemy) return baseDmg;
    let d = baseDmg + (enemy.status.str || 0);
    if (enemy.status.weak > 0) d *= 0.75;
    if (cb.stance === 'wrath') d *= 2;
    if (cb.playerStatus.vuln > 0) d *= 1.5;
    if (cb.playerStatus.intangible > 0) d = Math.min(1, d);
    return Math.max(0, Math.floor(d));
  }

  function formatCardDesc(inst, combatRef, hoverEnemy) {
    const def = CARDS[inst.id];
    if (!def) return '';
    const u = !!inst.upgraded;
    let text = (u && def.descUp) ? def.descUp : def.desc;
    const baseDmg = (u && def.up && def.up.dmg !== undefined) ? def.up.dmg : def.dmg;
    const baseBlk = (u && def.up && def.up.blk !== undefined) ? def.up.blk : def.blk;
    const mVal = def.m ? def.m(u) : '';

    if (baseDmg !== undefined) {
      let realBase = baseDmg;
      if (def.isClaw && combatRef) realBase += (combatRef.clawBonus || 0);
      if (inst.id === 'wt_windmill') realBase += (inst.retainBonus || 0);
      if (inst.id === 'si_glass') realBase = Math.max(2, realBase - (inst.decay || 0));
      if (combatRef) {
        const effCardCost = def.cost === 'X' ? combatRef.energy : getCardCost(inst, combatRef);
        const origCost = def.cost === 'X' ? combatRef.energy : ((u && def.up && def.up.cost !== undefined) ? def.up.cost : def.cost);
        const isExh = !!(def.exhaust && !(u && def.up && def.up.exhaust === false));
        const eff = calcAttackDamage(realBase, hoverEnemy || null, {
          strMult: (u && def.up && def.up.strMult) || def.strMult || 1,
          isShiv: !!def.isShiv,
          isExhaustAttack: isExh,
          isSig: inst.id.startsWith('sig_'),
          cardCost: effCardCost,
          baseCost: origCost,
        });
        const cls = eff > baseDmg ? 'val-up' : eff < baseDmg ? 'val-down' : 'val-num';
        text = text.replace(/\{dmg\}/g, `<span class="${cls}">${eff}</span>`);
      } else {
        text = text.replace(/\{dmg\}/g, `<span class="val-num">${realBase}</span>`);
      }
    }
    if (baseBlk !== undefined) {
      if (combatRef) {
        const effCardCost = def.cost === 'X' ? combatRef.energy : getCardCost(inst, combatRef);
        const origCost = def.cost === 'X' ? combatRef.energy : ((u && def.up && def.up.cost !== undefined) ? def.up.cost : def.cost);
        const eff = calcCardBlock(baseBlk, { cardCost: effCardCost, baseCost: origCost, isSig: inst.id.startsWith('sig_') });
        const cls = eff > baseBlk ? 'val-up' : eff < baseBlk ? 'val-down' : 'val-num';
        text = text.replace(/\{blk\}/g, `<span class="${cls}">${eff}</span>`);
      } else {
        text = text.replace(/\{blk\}/g, `<span class="val-num">${baseBlk}</span>`);
      }
    }
    text = text.replace(/\{m\}/g, `<span class="val-num">${mVal}</span>`);
    if (inst.id === 'ic_bodyslam' && combatRef) {
      const effCardCost = getCardCost(inst, combatRef);
      const origCost = (u && def.up && def.up.cost !== undefined) ? def.up.cost : def.cost;
      const rawSlam = combatRef.block;
      const eff = calcAttackDamage(rawSlam, hoverEnemy || null, { cardCost: effCardCost, baseCost: origCost });
      const cls = eff > rawSlam ? 'val-up' : eff < rawSlam ? 'val-down' : 'val-num';
      text += `<span class="x-live-tag">（当前造成 <span class="${cls}">${eff}</span> 伤害）</span>`;
    }
    if (inst.id === 'sig_balier' && combatRef) {
      const effCardCost = getCardCost(inst, combatRef);
      const origCost = (u && def.up && def.up.cost !== undefined) ? def.up.cost : def.cost;
      const gainB = calcCardBlock(baseBlk, { cardCost: effCardCost, baseCost: origCost, isSig: true });
      const rawSlam = combatRef.block + gainB;
      const eff = calcAttackDamage(rawSlam, hoverEnemy || null, { cardCost: effCardCost, baseCost: origCost, isSig: true });
      const cls = eff > rawSlam ? 'val-up' : eff < rawSlam ? 'val-down' : 'val-num';
      text += `<span class="x-live-tag">（当前造成 <span class="${cls}">${eff}</span> 伤害）</span>`;
    }
    if (inst.id === 'si_finisher' && combatRef) {
      text += `<span class="x-live-tag">（当前 ${combatRef.attacksPlayedTurn || 0} 击）</span>`;
    }
    if (def.cost === 'X' && combatRef) {
      const xBonus = (u && def.up && def.up.xBonus) || 0;
      const xStr = xBonus > 0 ? `${combatRef.energy}→${combatRef.energy + xBonus}` : `${combatRef.energy}`;
      text += `<span class="x-live-tag">（当前 X=${xStr}）</span>`;
    }
    return text;
  }

  function previewCardAttackDamage(inst, targetEnemy) {
    const cb = state.combat;
    const def = inst && CARDS[inst.id];
    if (!cb || !def || def.type !== 'attack') return null;
    const u = !!inst.upgraded;
    const effCardCost = def.cost === 'X' ? cb.energy : getCardCost(inst, cb);
    const origCost = def.cost === 'X' ? cb.energy : ((u && def.up && def.up.cost !== undefined) ? def.up.cost : def.cost);
    let baseDmg = (u && def.up && def.up.dmg !== undefined) ? def.up.dmg : def.dmg;
    let hits = (u && def.up && def.up.hits !== undefined) ? def.up.hits : (def.hits || 1);

    if (def.cost === 'X') {
      hits = cb.energy + ((u && def.up && def.up.xBonus) || 0);
    } else if (inst.id === 'ic_bodyslam') {
      baseDmg = cb.block;
    } else if (inst.id === 'sig_balier') {
      const blkBase = (u && def.up && def.up.blk !== undefined) ? def.up.blk : def.blk;
      baseDmg = cb.block + calcCardBlock(blkBase, { cardCost: effCardCost, baseCost: origCost, isSig: true });
    } else if (inst.id === 'si_finisher') {
      hits = cb.attacksPlayedTurn || 0;
    } else if (inst.id === 'ic_fiend') {
      hits = Math.max(0, cb.hand.length - 1);
    } else if (inst.id === 'wt_bowling') {
      hits = Math.max(1, aliveEnemies().length);
    } else if (inst.id === 'sig_luoji' && cb.stance === 'divinity') {
      hits = 2;
    }

    if (baseDmg === undefined) return null;
    let realBase = baseDmg;
    if (def.isClaw) realBase += (cb.clawBonus || 0);
    if (inst.id === 'wt_windmill') realBase += (inst.retainBonus || 0);
    if (inst.id === 'si_glass') realBase = Math.max(2, realBase - (inst.decay || 0));

    const isExh = !!(def.exhaust && !(u && def.up && def.up.exhaust === false));
    const perHit = calcAttackDamage(realBase, targetEnemy || null, {
      strMult: (u && def.up && def.up.strMult) || def.strMult || 1,
      isShiv: !!def.isShiv,
      isExhaustAttack: isExh,
      isSig: inst.id.startsWith('sig_'),
      cardCost: effCardCost,
      baseCost: origCost,
    });
    const isEcho = (cb.playerStatus.echoForm || 0) > 0 && cb.cardsPlayedTurn < cb.playerStatus.echoForm;
    const isMars = hasHextech('hx_p_tf_mars_fusion') && !cb.marsAtkUsedTurn;
    const mult = 1 + (isEcho ? 1 : 0) + (isMars ? 1 : 0);
    const totalHits = (inst.id === 'ic_fiend') ? hits : hits * mult;
    return { perHit, hits: totalHits, total: perHit * totalHits, isRandomTarget: !!def.isRandomTarget };
  }

  function gainBlockRaw(amount) {
    const cb = state.combat;
    if (!cb || amount <= 0) return;
    cb.block += amount;
    cb.blockGainedTurn += amount;
    if (cb.blockGainedTurn > state.run.stats.maxBlockTurn) state.run.stats.maxBlockTurn = cb.blockGainedTurn;
    if (cb.blockGainedTurn >= 50 || cb.block >= 50) PlatformSDK.unlockAchievement('block_fortress');
    vfx({ type: 'float_player', text: `+${amount} 🛡`, color: '#60a5fa' });
    vfx({ type: 'shield_pulse' });
    AudioSFX.shield();
  }

  function dealDirectEnemyDamage(enemy, dmg, icon = '⚡', opts = {}) {
    if (!state.combat || state.combat.phase === 'ended' || state.combat.phase === 'victory_delay' || !enemy || enemy.hp <= 0 || dmg <= 0) return false;
    // P0: Enforce intangible damage cap on ALL direct damage sources too!
    if (enemy.status.intangible > 0) dmg = Math.min(1, dmg);
    const hpBefore = enemy.hp;
    const blockBefore = enemy.block;
    const hadBlock = enemy.block > 0;
    let rem = dmg;
    if (enemy.block > 0) {
      const abs = Math.min(enemy.block, rem);
      enemy.block -= abs;
      rem -= abs;
    }
    const shieldBroke = hadBlock && enemy.block === 0;
    // Act 4 Core Boss: per-turn Invincible HP damage cap!
    if (rem > 0 && typeof enemy.status.invincible === 'number' && enemy.invincibleCap > 0) {
      const allowed = Math.max(0, enemy.status.invincible);
      if (rem > allowed) {
        rem = allowed;
        if (allowed === 0) vfx({ type: 'float_enemy', enemyUid: enemy.uid, text: '🛡️ 受击上限!', color: '#ffe08a' });
      }
      enemy.status.invincible = Math.max(0, enemy.status.invincible - rem);
    }
    const effectiveDmg = dmg;
    if (rem > 0) {
      enemy.hp = Math.max(0, enemy.hp - rem);
      const tpl = ENEMY_TEMPLATES[enemy.tid];
      if (tpl && tpl.onDamaged) tpl.onDamaged(enemy, rem, makeCombatContext());
      if (!state.combat || state.combat.phase === 'ended') return false;
      if (enemy.status.curlUp > 0) {
        enemy.block += enemy.status.curlUp;
        enemy.status.curlUp = 0;
        combatLog(`${enemy.name} 蜷缩护甲！获得护盾`);
      }
      if (enemy.status.shifting > 0) {
        enemy.status.str = (enemy.status.str || 0) - rem;
        enemy.status.strBack = (enemy.status.strBack || 0) + rem;
      }
    }
    const cb = state.combat;
    cb.damageDealtTurn += effectiveDmg;
    // P1: hx_g_vamp only counts actual HP healed toward the 10 HP cap!
    if (hasHextech('hx_g_vamp')) {
      cb.vampDmgPool = (cb.vampDmgPool || 0) + effectiveDmg;
      while (cb.vampDmgPool >= 45) {
        cb.vampDmgPool -= 45;
        if ((cb.vampHealedCombat || 0) < 10) {
          const before = state.run.hp;
          const canHeal = Math.min(2, 10 - (cb.vampHealedCombat || 0));
          healInCombat(canHeal);
          cb.vampHealedCombat = (cb.vampHealedCombat || 0) + Math.max(0, state.run.hp - before);
        }
        gainBlockRaw(2);
      }
    }
    if (effectiveDmg > state.run.stats.maxSingleHit) state.run.stats.maxSingleHit = effectiveDmg;
    if (effectiveDmg >= 60) PlatformSDK.unlockAchievement('overkill_strike');
    if (cb.stance === 'divinity' && cb.damageDealtTurn >= 80) {
      PlatformSDK.unlockAchievement('swordholder_divinity');
    }

    // Staggered multi-hit choreography (65ms intervals, 40ms in fast mode) + ascending pitch SFX + stepped HP visual
    const stepIdx = opts.stagger ? (cb.hitBurstIdx++) : 0;
    const stepGap = isFastMode() ? 40 : 65;
    const delayMs = stepIdx * stepGap;
    if (delayMs > (cb.maxPendingHitDelay || 0)) cb.maxPendingHitDelay = delayMs;
    const isCrit = !!opts.crit;
    const hpAfter = enemy.hp;
    const blockAfter = enemy.block;
    const playSfx = !!opts.playSfx;

    if (stepIdx > 0) {
      bumpCombo(1);
    }

    const fireHitFx = () => {
      if (playSfx) AudioSFX.comboHit(stepIdx, effectiveDmg >= 18, isCrit);
      else if (isCrit) AudioSFX.crit();
      if (shieldBroke) AudioSFX.shieldBreak();
      vfx({
        type: 'hit_enemy',
        enemyUid: enemy.uid,
        dmg: effectiveDmg,
        icon,
        crit: isCrit,
        shieldBroke,
        stepIdx,
        hpAfter,
        blockAfter,
        isHeavy: effectiveDmg >= 22 || isCrit,
      });
    };

    if (delayMs > 0) {
      // Hold enemy visual HP at pre-hit value until this staggered hit lands!
      vfx({ type: 'enemy_hp_hold', enemyUid: enemy.uid, hp: hpBefore, block: blockBefore, stepIdx });
      scheduleCombatTimer(fireHitFx, delayMs);
    } else {
      fireHitFx();
    }

    if (enemy.hp <= 0) {
      return handleEnemyDeath(enemy, delayMs);
    }
    return false;
  }

  function handleEnemyDeath(enemy, killDelayMs = 0) {
    const tpl = ENEMY_TEMPLATES[enemy.tid];
    const ctx = makeCombatContext();
    if (tpl && tpl.onPhaseDeath && tpl.onPhaseDeath(enemy, ctx)) {
      return false; // Awakened One Phase 2 revival — NOT a real death, no kill rewards!
    }
    enemy.dying = true;
    enemy.diedAt = Date.now() + killDelayMs;
    if (state.combat) state.combat.killsThisCombat = (state.combat.killsThisCombat || 0) + 1;
    if (tpl && tpl.onDeath) tpl.onDeath(enemy, ctx);
    // Hextech Thrill of the Hunt kill trigger!
    if (hasHextech('hx_s_thrill') && state.combat && state.combat.phase !== 'ended' && state.combat.phase !== 'victory_delay') {
      healInCombat(2);
      emitHexProc('hx_s_thrill', '🎯 狩猎律动!');
      if (state.combat.phase === 'player' && !state.combat.endingPlayerTurn) {
        gainCombatEnergy(1);
        drawCards(1);
        combatLog('🎯 狩猎律动触发！击杀敌机 +1 能量、抽 1 张牌并回复 2 HP！');
      } else {
        combatLog('🎯 狩猎律动触发！击杀敌机回复 2 HP！');
      }
    }
    // Corpse Explosion!
    if (enemy.status.corpse > 0) {
      const expDmg = enemy.maxHp * enemy.status.corpse;
      combatLog(`💥 尸爆病毒引爆！对全体敌机造成 ${expDmg} 点毁灭伤害！`);
      aliveEnemies().forEach(other => dealDirectEnemyDamage(other, expDmg, '💥'));
    }

    const isMajor = !!(enemy.isBoss || enemy.isElite);
    const fireDeath = () => {
      AudioSFX.killExplosion(isMajor);
      vfx({ type: 'enemy_die', enemyUid: enemy.uid, isMajor });
    };
    if (killDelayMs > 0) scheduleCombatTimer(fireDeath, killDelayMs);
    else fireDeath();

    // Smoothly fade out and remove dead enemy corpse after explosion animation finishes!
    const combatRef = state.combat;
    scheduleCombatTimer(() => {
      enemy.dying = false;
      if (state.combat === combatRef && combatRef && combatRef.phase !== 'ended') {
        if (enemy.isSummon) {
          const sIdx = combatRef.enemies.indexOf(enemy);
          if (sIdx >= 0) combatRef.enemies.splice(sIdx, 1);
        }
        if (combatRef.phase === 'player' || combatRef.phase === 'enemy') {
          emit('enemy_dissolved');
        }
      }
    }, killDelayMs + 450);

    return true;
  }

  function applyEnemyDebuff(enemy, key, val) {
    if (!enemy || enemy.hp <= 0) return;
    if (key === 'poison' && hasRelic('snecko_skull')) val += 1;
    if (enemy.status.artifact > 0 && ['vuln', 'weak', 'poison', 'strLossTemp'].includes(key)) {
      enemy.status.artifact -= 1;
      vfx({ type: 'float_enemy', enemyUid: enemy.uid, text: '人工制品抵消!', color: '#ffe08a' });
      return;
    }
    if (key === 'strLossTemp') {
      enemy.status.str = (enemy.status.str || 0) - val;
      enemy.status.strBack = (enemy.status.strBack || 0) + val;
      return;
    }
    enemy.status[key] = (enemy.status[key] || 0) + val;
    if (key === 'poison') {
      AudioSFX.poison();
      if (enemy.status.poison > state.run.stats.maxPoisonEnemy) state.run.stats.maxPoisonEnemy = enemy.status.poison;
      if (enemy.status.poison >= 30) PlatformSDK.unlockAchievement('poison_master');
    }
  }

  function debuffPlayer(key, val) {
    const cb = state.combat;
    if (!cb) return;
    if (cb.playerStatus.artifact > 0 && (['weak', 'frail', 'vuln', 'hex', 'strDown', 'bias', 'wraithDown', 'noDraw'].includes(key) || val < 0)) {
      cb.playerStatus.artifact -= 1;
      vfx({ type: 'float_player', text: '人工制品抵消!', color: '#ffe08a' });
      return;
    }
    cb.playerStatus[key] = (cb.playerStatus[key] || 0) + val;
  }

  function damagePlayerRespectBlock(dmg, sourceInfo = null) {
    const cb = state.combat;
    if (!cb || cb.phase === 'ended' || cb.phase === 'victory_delay' || dmg <= 0) return 0;
    if (cb.playerStatus.intangible > 0) dmg = Math.min(1, dmg);
    let rem = dmg;
    const hadBlock = cb.block > 0;
    if (hadBlock) {
      const abs = Math.min(cb.block, rem);
      cb.block -= abs;
      rem -= abs;
      vfx({ type: 'shield_pulse' });
      if (rem === 0) {
        AudioSFX.blockHit();
        vfx({ type: 'float_player', text: `格挡 ${abs}`, color: '#60a5fa' });
      }
      if (cb.block === 0) {
        AudioSFX.shieldBreak();
        vfx({ type: 'player_shield_break' });
        // Thunder Fighter Prismatic: Phoenix Core shield-break AoE counter!
        if (hasHextech('hx_p_tf_phoenix_core') && aliveEnemies().length > 0) {
          emitHexProc('hx_p_tf_phoenix_core', '🔥 凤凰破盾反冲!');
          combatLog('🔥 永烬凤凰核心反击！护盾击破引发 12 点全体烈焰反冲！');
          aliveEnemies().forEach(en => dealDirectEnemyDamage(en, 12, '🔥'));
          checkCombatVictory();
        }
      }
    }
    if (rem > 0 && state.combat && state.combat.phase !== 'ended' && state.combat.phase !== 'victory_delay') {
      return loseHpDirect(rem, sourceInfo);
    }
    return 0;
  }

  function loseHpDirect(amount, sourceInfo = null) {
    const cb = state.combat;
    if (!cb || cb.phase === 'ended' || cb.phase === 'victory_delay' || amount <= 0) return 0;
    let loss = amount;
    if (cb.playerStatus.intangible > 0) loss = Math.min(1, loss);
    if (hasRelic('tungsten_rod')) loss = Math.max(0, loss - 1);
    if (loss <= 0) return 0;
    if (cb.playerStatus.buffer > 0) {
      cb.playerStatus.buffer -= 1;
      vfx({ type: 'float_player', text: '相位缓冲免疫!', color: '#38bdf8' });
      AudioSFX.blockHit();
      return 0;
    }
    state.run.hp = Math.max(0, state.run.hp - loss);
    cb.hpLostThisCombat += loss;
    if (sourceInfo) {
      state.run.lastDamageSource = {
        ...sourceInfo,
        dmg: loss,
        floor: state.run.floor,
        act: state.run.act,
        turn: cb.turn,
      };
    } else if (cb.actingEnemyUid) {
      const ae = cb.enemies.find(x => x.uid === cb.actingEnemyUid);
      if (ae) {
        state.run.lastDamageSource = {
          enemyTid: ae.tid,
          enemyName: ae.name,
          intentLabel: ae.intent?.label || '攻击',
          dmg: loss,
          floor: state.run.floor,
          act: state.run.act,
          turn: cb.turn,
        };
      }
    }
    vfx({ type: 'hit_player', dmg: loss });
    AudioSFX.hit();

    if (state.run.hp <= 0) {
      // Check Clark's Ash Rebirth Relic
      const clarkR = getRelic('pilot_clark');
      if (clarkR && !clarkR.used) {
        clarkR.used = true;
        state.run.hp = Math.max(1, Math.round(state.run.maxHp * 0.25));
        cb.playerStatus.str = (cb.playerStatus.str || 0) + 3;
        combatLog('💀 灰烬重燃触发！克拉克免死复活并获得 +3 火力！');
        AudioSFX.stance('divinity');
        return loss;
      }
      // Check Fairy in a Bottle potion
      const fairyIdx = state.run.potions.indexOf('fairy');
      if (fairyIdx >= 0) {
        state.run.potions[fairyIdx] = null;
        state.run.hp = Math.max(1, Math.round(state.run.maxHp * 0.30));
        combatLog('🧚 瓶中星灵碎裂！将你从死亡边缘拉回至 30% 生命！');
        AudioSFX.heal();
        return loss;
      }
      // Check Hextech Last Stand revive!
      const ls = getHextech('hx_g_last_stand');
      if (ls && !ls.used) {
        ls.used = true;
        state.run.hp = Math.max(1, Math.round(state.run.maxHp * 0.30));
        gainCombatEnergy(2);
        gainBlockRaw(15);
        cb.playerStatus.str = (cb.playerStatus.str || 0) + 2;
        cb.playerStatus.dex = (cb.playerStatus.dex || 0) + 2;
        vfx({ type: 'stance_flash', stance: 'divinity' });
        combatLog('🔥 海克斯【背水一战】触发！免死回复至 30% HP（+2 能量与 15 护盾），整局永久 +2 火力、+2 机动！');
        AudioSFX.stance('divinity');
        return loss;
      }
      // Check Thunder Fighter Prismatic: Phoenix Core revive!
      const phx = getHextech('hx_p_tf_phoenix_core');
      if (phx && !phx.used) {
        phx.used = true;
        state.run.hp = Math.max(1, Math.round(state.run.maxHp * 0.45));
        vfx({ type: 'stance_flash', stance: 'divinity' });
        combatLog('🔥 永烬凤凰涅槃重生！抵消致死、回复至 45% 最大生命并对全场降下 35 点天火焚毁！');
        AudioSFX.stance('divinity');
        aliveEnemies().forEach(en => dealDirectEnemyDamage(en, 35, '🔥'));
        checkCombatVictory();
        return loss;
      }
      finishRun(false);
    }
    return loss;
  }

  // ---- ORB / WINGMAN DRONE SYSTEM (Defect) ----
  function channelOrb(type) {
    const cb = state.combat;
    if (!cb) return;
    if (cb.orbSlots <= 0) cb.orbSlots = 3; // Allow any pilot who gets Focus/Orb card to use slots!
    if (cb.orbs.length >= cb.orbSlots) {
      evokeOrb(1);
    }
    cb.orbs.push({ type, darkDmg: 6 });
    AudioSFX.orb();
  }

  function triggerOrbPassive(orb) {
    const cb = state.combat;
    const focus = cb.playerStatus.focus || 0;
    if (orb.type === 'lightning') {
      const dmg = Math.max(0, 3 + focus);
      if (cb.playerStatus.electro > 0) {
        aliveEnemies().forEach(e => dealDirectEnemyDamage(e, dmg, '⚡'));
      } else {
        const alive = aliveEnemies();
        if (alive.length) dealDirectEnemyDamage(alive[Math.floor(rng() * alive.length)], dmg, '⚡');
      }
    } else if (orb.type === 'frost') {
      const blk = Math.max(0, 2 + focus);
      if (blk > 0) gainBlockRaw(blk);
    } else if (orb.type === 'dark') {
      orb.darkDmg += Math.max(0, 6 + focus);
    }
  }

  function evokeOrb(times = 1) {
    const cb = state.combat;
    if (!cb || cb.orbs.length === 0) return;
    const orb = cb.orbs.shift();
    const focus = cb.playerStatus.focus || 0;
    for (let t = 0; t < times; t++) {
      cb.orbsEvokedCombat += 1;
      cb.evokeCounter += 1;
      if (cb.orbsEvokedCombat >= 8) PlatformSDK.unlockAchievement('orb_architect');

      if (orb.type === 'lightning') {
        const dmg = Math.max(0, 8 + focus);
        if (cb.playerStatus.electro > 0) {
          aliveEnemies().forEach(e => dealDirectEnemyDamage(e, dmg, '🌩'));
        } else {
          const alive = aliveEnemies();
          if (alive.length) dealDirectEnemyDamage(alive[Math.floor(rng() * alive.length)], dmg, '🌩');
        }
      } else if (orb.type === 'frost') {
        const blk = Math.max(0, 5 + focus);
        if (blk > 0) gainBlockRaw(blk);
      } else if (orb.type === 'dark') {
        const alive = aliveEnemies().sort((a, b) => a.hp - b.hp);
        if (alive.length) dealDirectEnemyDamage(alive[0], orb.darkDmg, '🕳');
      } else if (orb.type === 'plasma') {
        gainCombatEnergy(2, true);
      }

      // Natalie Overdrive every 2 evokes
      if (hasRelic('pilot_natalie') && cb.evokeCounter % 2 === 0) {
        gainCombatEnergy(1);
        drawCards(1);
        combatLog('⚡ 娜塔莉「能量倾泻」超级暴走！+1 能量，抽 1 张牌！');
      }
      // Tardis Chain Explosion on every evoke
      if (hasRelic('pilot_tardis')) {
        aliveEnemies().forEach(e => dealDirectEnemyDamage(e, 4, '💥'));
      }
    }
    AudioSFX.evoke();
  }

  // ---- STANCE & MANTRA SYSTEM (Watcher) ----
  function enterStance(newStance) {
    const cb = state.combat;
    if (!cb || cb.stance === newStance) return;
    const oldStance = cb.stance;
    cb.stance = newStance;

    if (oldStance === 'calm') {
      gainCombatEnergy(2);
      vfx({ type: 'float_player', text: '退出平静 +2⚡', color: '#38bdf8' });
    }
    if (newStance === 'divinity') {
      gainCombatEnergy(3);
      vfx({ type: 'float_player', text: '执剑神性 3×伤 +3⚡', color: '#ffe08a' });
      vfx({ type: 'stance_flash', stance: 'divinity' });
    } else if (newStance === 'wrath') {
      vfx({ type: 'stance_flash', stance: 'wrath' });
    }
    if (newStance === 'wrath' && cb.playerStatus.rushdown > 0) {
      drawCards(cb.playerStatus.rushdown);
    }
    if (cb.playerStatus.mentalFortress > 0) {
      gainBlockRaw(cb.playerStatus.mentalFortress);
    }
    // Hextech Watcher Synergy: 神谕律动
    if (hasHextech('hx_g_class_watcher')) {
      gainBlockRaw(3);
      if (newStance !== 'divinity') gainMantra(1);
      if ((cb.watcherHxDrawsTurn || 0) < 1) {
        cb.watcherHxDrawsTurn = (cb.watcherHxDrawsTurn || 0) + 1;
        drawCards(1);
      }
    }
    // Elena first stance switch heal
    if (hasRelic('pilot_elena') && !cb.stanceSwitchedThisTurn) {
      cb.stanceSwitchedThisTurn = true;
      healInCombat(3);
    }
    // Flurry of Blows returns from discard to hand
    for (let i = cb.discardPile.length - 1; i >= 0; i--) {
      if (cb.discardPile[i].id === 'wt_flurry' && cb.hand.length < 10) {
        cb.hand.push(cb.discardPile.splice(i, 1)[0]);
      }
    }
    AudioSFX.stance(newStance);
  }

  function gainMantra(n) {
    const cb = state.combat;
    if (!cb || n <= 0) return;
    cb.mantra += n;
    vfx({ type: 'float_player', text: `+${n} 威慑`, color: '#c084fc' });
    if (cb.mantra >= 10) {
      cb.mantra -= 10;
      combatLog('⚔ 威慑度满值！踏入「执剑神性」（本回合 3 倍伤害 + 3 能量）！');
      enterStance('divinity');
    }
  }

  function healInCombat(n, forceOverflowBlock = false) {
    const run = state.run;
    const before = run.hp;
    run.hp = Math.min(run.maxHp, run.hp + n);
    const healed = run.hp - before;
    const overflow = n - healed;
    if (healed > 0) {
      vfx({ type: 'float_player', text: `+${healed} HP`, color: '#4ade80' });
      AudioSFX.heal();
    }
    if (overflow > 0 && (forceOverflowBlock || hasRelic('pilot_elena'))) {
      gainBlockRaw(overflow);
      combatLog(`🌸 芳华新生：溢出治疗 ${overflow} 转化为 ${overflow} 护盾！`);
    }
  }

  function triggerExhaustHooks() {
    const cb = state.combat;
    if (!cb || cb.phase === 'ended') return;
    if (hasRelic('pilot_clark')) gainBlockRaw(3);
    if (cb.playerStatus.feelNoPain > 0) gainBlockRaw(cb.playerStatus.feelNoPain);
    if (cb.playerStatus.darkEmbrace > 0) drawCards(cb.playerStatus.darkEmbrace);
    if (hasHextech('hx_g_class_iron')) {
      aliveEnemies().forEach(e => dealDirectEnemyDamage(e, 5, '🌋'));
      gainBlockRaw(3);
    }
    if (hasRelic('dead_branch')) {
      const pool = getClassRewardPool(state.run.classId);
      const all = [...pool.common, ...pool.uncommon, ...pool.rare];
      const cid = all[Math.floor(rng() * all.length)];
      addTempCardToHand(cid, 1);
    }
  }

  function triggerDiscardHooks(discardedCard = null) {
    const cb = state.combat;
    if (!cb || cb.phase === 'ended' || cb.phase === 'victory_delay') return;
    cb.discardsThisTurn = (cb.discardsThisTurn || 0) + 1;
    if (hasHextech('hx_g_class_silent') && (cb.silentHxPoisonTurn || 0) < 3) {
      const a = aliveEnemies();
      if (a.length) {
        cb.silentHxPoisonTurn = (cb.silentHxPoisonTurn || 0) + 1;
        applyEnemyDebuff(a[Math.floor(rng() * a.length)], 'poison', 1);
        emitHexProc('hx_g_class_silent', '🗡️ 毒刃腐蚀');
      }
    }
    if (hasRelic('pilot_rosina') && !cb.discardedThisTurn) {
      cb.discardedThisTurn = true;
      gainCombatEnergy(1);
      gainBlockRaw(3);
      drawCards(1);
      emitRelicProc('pilot_rosina', '♊ 同步本能 +1⚡');
      combatLog('♊ 罗西纳「同步本能」触发！+1 能量、+3 护盾，抽 1 张牌！');
    }
    if (discardedCard) {
      const dDef = CARDS[discardedCard.id];
      if (dDef && typeof dDef.onDiscard === 'function') {
        dDef.onDiscard(makeCombatContext(), !!discardedCard.upgraded, discardedCard);
        AudioSFX.orb();
        vfx({
          type: 'float_player',
          text: discardedCard.id === 'si_reflex'
            ? `⚡ 神经反射 +${discardedCard.upgraded ? 3 : 2}牌!`
            : discardedCard.id === 'si_tactician'
              ? `🔋 战术回流 +${discardedCard.upgraded ? 2 : 1}⚡!`
              : `🔄 ${dDef.name}!`,
          color: '#38bdf8',
        });
      }
    }
  }

  function makeCombatContext(targetEnemy = null) {
    const cb = state.combat;
    return {
      combat: cb,
      rng,
      player: { hp: state.run.hp, maxHp: state.run.maxHp, get block() { return cb.block; }, status: cb.playerStatus },
      target: targetEnemy,
      aliveEnemies,
      log: combatLog,
      hitTarget(baseDmg, opts = {}) {
        if (!state.combat || state.combat.phase === 'ended' || state.combat.phase === 'victory_delay') return false;
        const tgt = targetEnemy && targetEnemy.hp > 0 ? targetEnemy : aliveEnemies()[0];
        if (!tgt) return false;
        let dmg = calcAttackDamage(baseDmg, tgt, opts);
        const cr = rollHextechCrit(dmg, tgt);
        dmg = cr.dmg;
        const preThorns = tgt.status.thorns || 0;
        const killed = dealDirectEnemyDamage(tgt, dmg, cr.crit ? '💥' : '⚔', { stagger: true, playSfx: true, crit: cr.crit });
        if (!state.combat || state.combat.phase === 'ended' || state.combat.phase === 'victory_delay') return killed;
        if (preThorns > 0) damagePlayerRespectBlock(preThorns, { enemyTid: tgt.tid, enemyName: tgt.name, intentLabel: '反伤荆棘' });
        if (!state.combat || state.combat.phase === 'ended' || state.combat.phase === 'victory_delay') return killed;
        if (tgt.status.blockReturn > 0) gainBlockRaw(tgt.status.blockReturn);
        return killed;
      },
      hitAll(baseDmg, opts = {}) {
        if (!state.combat || state.combat.phase === 'ended' || state.combat.phase === 'victory_delay') return;
        const list = aliveEnemies();
        list.forEach((e, idx) => {
          if (!state.combat || state.combat.phase === 'ended' || state.combat.phase === 'victory_delay') return;
          const cr = rollHextechCrit(calcAttackDamage(baseDmg, e, opts), e);
          const preThorns = e.status.thorns || 0;
          dealDirectEnemyDamage(e, cr.dmg, cr.crit ? '💥' : '💥', { stagger: idx === 0, playSfx: idx === 0, crit: cr.crit });
          if (!state.combat || state.combat.phase === 'ended' || state.combat.phase === 'victory_delay') return;
          if (preThorns > 0) damagePlayerRespectBlock(preThorns, { enemyTid: e.tid, enemyName: e.name, intentLabel: '反伤荆棘' });
          if (!state.combat || state.combat.phase === 'ended' || state.combat.phase === 'victory_delay') return;
          if (e.status.blockReturn > 0) gainBlockRaw(e.status.blockReturn);
        });
      },
      hitRandom(baseDmg, opts = {}) {
        if (!state.combat || state.combat.phase === 'ended' || state.combat.phase === 'victory_delay') return;
        const alive = aliveEnemies();
        if (!alive.length) return;
        const e = alive[Math.floor(rng() * alive.length)];
        const cr = rollHextechCrit(calcAttackDamage(baseDmg, e, opts), e);
        const preThorns = e.status.thorns || 0;
        dealDirectEnemyDamage(e, cr.dmg, cr.crit ? '💥' : '✨', { stagger: true, playSfx: true, crit: cr.crit });
        if (!state.combat || state.combat.phase === 'ended' || state.combat.phase === 'victory_delay') return;
        if (preThorns > 0) damagePlayerRespectBlock(preThorns, { enemyTid: e.tid, enemyName: e.name, intentLabel: '反伤荆棘' });
        if (!state.combat || state.combat.phase === 'ended') return;
        if (e.status.blockReturn > 0) gainBlockRaw(e.status.blockReturn);
      },
      gainBlock(baseBlk, opts = {}) {
        const amt = opts.raw ? baseBlk : calcCardBlock(baseBlk);
        gainBlockRaw(amt);
      },
      gainEnergy(n) { gainCombatEnergy(n, true); },
      draw: drawCards,
      addPlayerStatus(k, v) { cb.playerStatus[k] = (cb.playerStatus[k] || 0) + v; },
      debuffTarget(k, v) { const tgt = targetEnemy && targetEnemy.hp > 0 ? targetEnemy : aliveEnemies()[0]; if (tgt) applyEnemyDebuff(tgt, k, v); },
      debuffAll(k, v) { aliveEnemies().forEach(e => applyEnemyDebuff(e, k, v)); },
      debuffRandom(k, v) { const a = aliveEnemies(); if (a.length) applyEnemyDebuff(a[Math.floor(rng() * a.length)], k, v); },
      setEnemyPoison(e, v) {
        if (!e) return;
        e.status.poison = v;
        if (v > state.run.stats.maxPoisonEnemy) state.run.stats.maxPoisonEnemy = v;
        if (v >= 30) PlatformSDK.unlockAchievement('poison_master');
        AudioSFX.poison();
      },
      debuffPlayer,
      loseHpDirect,
      healPlayer: healInCombat,
      gainMaxHp,
      gainGold,
      addTempCardToHand,
      addRandomClassCardToHand(cls, tempZero = false) {
        const pool = getClassRewardPool(cls);
        const all = [...pool.common, ...pool.uncommon, ...pool.rare];
        addTempCardToHand(all[Math.floor(rng() * all.length)], 1, tempZero);
      },
      addCardToDiscard(cid, sourceEnemyUid = null) {
        cb.discardPile.push({ uid: nextUid(), id: cid, upgraded: false });
        const dDef = CARDS[cid];
        if (dDef && (dDef.type === 'status' || dDef.type === 'curse')) {
          AudioSFX.statusInject();
          vfx({ type: 'status_card_inject', enemyUid: sourceEnemyUid || cb.actingEnemyUid, cardId: cid, dest: 'discard' });
        }
      },
      addCardToDrawRandom(cid, sourceEnemyUid = null) {
        const pos = Math.floor(rng() * (cb.drawPile.length + 1));
        cb.drawPile.splice(pos, 0, { uid: nextUid(), id: cid, upgraded: false });
        const dDef = CARDS[cid];
        if (dDef && (dDef.type === 'status' || dDef.type === 'curse')) {
          AudioSFX.statusInject();
          vfx({ type: 'status_card_inject', enemyUid: sourceEnemyUid || cb.actingEnemyUid, cardId: cid, dest: 'draw' });
        }
      },
      upgradeRandomHand: upgradeRandomHandCard,
      upgradeEntireCombatDeck() {
        [...cb.hand, ...cb.drawPile, ...cb.discardPile].forEach(c => {
          if (CARDS[c.id] && CARDS[c.id].up) c.upgraded = true;
        });
        AudioSFX.upgrade();
      },
      makeRandomHandZeroCost() {
        const cands = cb.hand.filter(c => getCardCost(c, cb) > 0);
        if (cands.length) cands[Math.floor(rng() * cands.length)].combatZero = true;
      },
      channelOrb,
      evokeOrb,
      addOrbSlots(n) { cb.orbSlots = Math.min(6, (cb.orbSlots || 3) + n); },
      triggerDarkOrbs() { cb.orbs.filter(o => o.type === 'dark').forEach(o => triggerOrbPassive(o)); },
      enterStance,
      gainMantra,
      exhaustRandomHand() {
        if (!cb.hand.length) return;
        const idx = Math.floor(rng() * cb.hand.length);
        const [card] = cb.hand.splice(idx, 1);
        cb.exhaustPile.push(card);
        triggerExhaustHooks();
      },
      exhaustAllHand() {
        const snap = cb.hand.splice(0, cb.hand.length);
        for (const card of snap) {
          cb.exhaustPile.push(card);
          triggerExhaustHooks();
        }
        return snap.length;
      },
      exhaustFromHand(idx) {
        if (idx < 0 || idx >= cb.hand.length) return;
        const [card] = cb.hand.splice(idx, 1);
        cb.exhaustPile.push(card);
        triggerExhaustHooks();
      },
      discardFromHand(idx) {
        if (idx < 0 || idx >= cb.hand.length) return;
        const [card] = cb.hand.splice(idx, 1);
        cb.discardPile.push(card);
        triggerDiscardHooks(card);
      },
      discardAllHand() {
        const snap = cb.hand.splice(0, cb.hand.length);
        for (const card of snap) {
          cb.discardPile.push(card);
        }
        for (const card of snap) {
          triggerDiscardHooks(card);
        }
        return snap.length;
      },
      retrieveFromDiscard(idx) {
        if (!cb || idx < 0 || idx >= cb.discardPile.length || cb.hand.length >= 10) return;
        const card = cb.discardPile.splice(idx, 1)[0];
        if (card) cb.hand.push(card);
      },
      retrieveFromDraw(idx) {
        if (!cb || idx < 0 || idx >= cb.drawPile.length || cb.hand.length >= 10) return;
        const card = cb.drawPile.splice(idx, 1)[0];
        if (card) cb.hand.push(card);
      },
      retrieveAllZeroCost() {
        if (!state.combat || state.combat.phase === 'ended') return;
        for (let i = cb.discardPile.length - 1; i >= 0; i--) {
          const card = cb.discardPile[i];
          if (card && getCardCost(card, cb) === 0 && cb.hand.length < 10) {
            cb.hand.push(cb.discardPile.splice(i, 1)[0]);
          }
        }
      },
      pickHandCard(title, onPick) {
        if (aliveEnemies().length === 0) return;
        if (!cb.hand.length) { onPick(-1); return; }
        if (cb.hand.length === 1) { onPick(0); return; }
        const snap = cb.hand.slice();
        openPicker({
          title,
          subtitle: '请选择 1 张手牌',
          cards: snap,
          minSelect: 1,
          maxSelect: 1,
          onConfirm: (idxs) => {
            const chosen = idxs[0] !== undefined ? snap[idxs[0]] : null;
            const liveIdx = chosen ? cb.hand.findIndex(c => c.uid === chosen.uid) : -1;
            onPick(liveIdx);
            checkCombatVictory();
            emit('picker_done');
          }
        });
      },
      pickHandCards(count, title, onPick) {
        if (aliveEnemies().length === 0) return;
        const realN = Math.min(count, cb.hand.length);
        if (realN <= 0) { onPick([]); return; }
        const snap = cb.hand.slice();
        openPicker({
          title,
          subtitle: `请选择 ${realN} 张手牌`,
          cards: snap,
          minSelect: realN,
          maxSelect: realN,
          onConfirm: (idxs) => {
            // Capture chosen card UIDs so cards drawn mid-discard (e.g. si_reflex) never corrupt indices!
            const chosenUids = idxs.map(i => snap[i] && snap[i].uid).filter(Boolean);
            const liveIdxs = chosenUids
              .map(uid => cb.hand.findIndex(c => c.uid === uid))
              .filter(i => i >= 0)
              .sort((a, b) => b - a);
            // If this picker is a discard picker, splice all first then invoke hooks cleanly
            if (title && title.includes('弃')) {
              const removed = [];
              liveIdxs.forEach(i => {
                if (i >= 0 && i < cb.hand.length) {
                  const [c] = cb.hand.splice(i, 1);
                  cb.discardPile.push(c);
                  removed.push(c);
                }
              });
              removed.forEach(c => triggerDiscardHooks(c));
            } else {
              onPick(liveIdxs);
            }
            checkCombatVictory();
            emit('picker_done');
          }
        });
      },
      pickDiscardCard(title, onPick) {
        if (aliveEnemies().length === 0) return;
        const excludeUid = cb.activeCardInst?.uid;
        const snap = cb.discardPile.filter(c => c && c.uid !== excludeUid);
        if (!snap.length) { onPick(-1); return; }
        openPicker({
          title,
          subtitle: '从弃牌堆中选择 1 张牌回手',
          cards: snap,
          minSelect: 1,
          maxSelect: 1,
          onConfirm: (idxs) => {
            const chosen = idxs[0] !== undefined ? snap[idxs[0]] : null;
            const liveIdx = chosen ? cb.discardPile.findIndex(c => c.uid === chosen.uid) : -1;
            onPick(liveIdx);
            emit('picker_done');
          }
        });
      },
      pickDrawCards(count, title, onPick) {
        if (aliveEnemies().length === 0) return;
        const realN = Math.min(count, cb.drawPile.length);
        if (realN <= 0) { onPick([]); return; }
        const snap = cb.drawPile.slice();
        openPicker({
          title,
          subtitle: `从抽牌堆中选择最多 ${realN} 张牌入手`,
          cards: snap,
          minSelect: 1,
          maxSelect: realN,
          onConfirm: (idxs) => {
            const liveIdxs = idxs
              .map(i => snap[i] ? cb.drawPile.findIndex(c => c.uid === snap[i].uid) : -1)
              .filter(i => i >= 0)
              .sort((a, b) => b - a);
            onPick(liveIdxs);
            emit('picker_done');
          }
        });
      },
      scry(n, afterFn) {
        if (aliveEnemies().length === 0) return;
        const top = [];
        for (let i = 0; i < n && cb.drawPile.length - 1 - i >= 0; i++) {
          const card = cb.drawPile[cb.drawPile.length - 1 - i];
          if (card) top.push(card);
        }
        if (!top.length) { if (afterFn) afterFn(); return; }
        openPicker({
          title: `星图占卜 (${top.length}张)`,
          subtitle: '点击选择要【弃掉】的牌（可全不选直接确认）',
          cards: top,
          minSelect: 0,
          maxSelect: top.length,
          allowCancel: true,
          onConfirm: (idxs) => {
            idxs.forEach(i => {
              const targetCard = top[i];
              if (!targetCard) return;
              const curIdx = cb.drawPile.findIndex(c => c && c.uid === targetCard.uid);
              if (curIdx >= 0) {
                cb.discardPile.push(cb.drawPile.splice(curIdx, 1)[0]);
              }
            });
            if (afterFn) afterFn();
            emit('scry_done');
          }
        });
      },
      // Enemy Action Helpers
      enemyAttack(enemy, baseDmg) {
        if (!state.combat || state.combat.phase === 'ended' || state.combat.phase === 'victory_delay' || !enemy || enemy.hp <= 0) return 0;
        const dmg = calcEnemyIntentDamage(enemy, baseDmg);
        // Fire visual enemy projectile BEFORE applying HP impact!
        vfx({ type: 'enemy_attack', enemyUid: enemy.uid, dmg });
        let hpLost = 0;
        if (dmg > 0) {
          cb.enemyAttackedThisTurn = true;
          hpLost = damagePlayerRespectBlock(dmg, {
            enemyTid: enemy.tid,
            enemyName: enemy.name,
            intentLabel: enemy.intent?.label || '攻击',
          });
          cb.hpLostDuringEnemyTurn = (cb.hpLostDuringEnemyTurn || 0) + hpLost;
        }
        return hpLost;
      },
      enemyGainBlock(enemy, blk) {
        if (!state.combat || state.combat.phase === 'ended' || !enemy || enemy.hp <= 0) return;
        enemy.block += blk;
        vfx({ type: 'float_enemy', enemyUid: enemy.uid, text: `+${blk}🛡`, color: '#60a5fa' });
      },
      enemyGainStatus(enemy, k, v) {
        if (!state.combat || state.combat.phase === 'ended' || !enemy || enemy.hp <= 0) return;
        enemy.status[k] = (enemy.status[k] || 0) + v;
        vfx({ type: 'float_enemy', enemyUid: enemy.uid, text: `+${v} ${k==='str'?'火力':k}`, color: '#ffe08a' });
      },
      enemyHeal(enemy, v) {
        if (!state.combat || state.combat.phase === 'ended' || !enemy || enemy.hp <= 0) return;
        enemy.hp = Math.min(enemy.maxHp, enemy.hp + v);
        vfx({ type: 'float_enemy', enemyUid: enemy.uid, text: `+${v}HP`, color: '#4ade80' });
      },
      stealGold(enemy, v) {
        if (!state.combat || state.combat.phase === 'ended' || !enemy || enemy.hp <= 0) return;
        const s = Math.min(state.run.gold, v);
        state.run.gold -= s;
      },
      spawnEnemy(tid) {
        if (cb.enemies.filter(e => e.hp > 0).length >= 3) return;
        const tpl = ENEMY_TEMPLATES[tid];
        if (!tpl) return;
        const run = state.run;
        const ne = createScaledEnemy(tid, cb.enemies.length, run.act, cb.kind, run.ascension, !!run.hextechEnabled, rng, true);
        if (run.isDaily && run.dailyMutator === 'overclock') { ne.maxHp = Math.round(ne.maxHp * 1.15); ne.hp = ne.maxHp; }
        if (run.isDaily && run.dailyMutator === 'rich') ne.status.str = (ne.status.str || 0) + 1;
        if (run.isDaily && run.dailyMutator === 'duel') ne.status.str = (ne.status.str || 0) + 2;
        const prismCnt = countHextechTier('prismatic');
        if (prismCnt > 0 && (cb.kind === 'elite' || cb.kind === 'boss')) {
          ne.maxHp = Math.round(ne.maxHp * (1 + prismCnt * 0.15));
          ne.hp = ne.maxHp;
        }
        ne.intent = tpl.nextIntent(ne, cb.enemyTurn, makeCombatContext());
        cb.enemies.push(ne);
      }
    };
  }

  function canPlayCard(handIndex) {
    const cb = state.combat;
    if (!cb || cb.phase !== 'player' || state.picker) return false;
    if (handIndex < 0 || handIndex >= cb.hand.length) return false;
    const inst = cb.hand[handIndex];
    const def = inst && CARDS[inst.id];
    if (!def || def.unplayable) return false;
    if (def.cost === 'X') return true;
    return getCardCost(inst, cb) <= cb.energy;
  }

  function playCard(handIndex, targetEnemyUid = null) {
    const cb = state.combat;
    if (!cb || cb.phase !== 'player' || state.picker) return false;
    if (handIndex < 0 || handIndex >= cb.hand.length) return false;
    if (cb.selectedCardIndex === handIndex && !targetEnemyUid) {
      cb.selectedCardIndex = -1;
      AudioSFX.click();
      emit('select_card');
      return false;
    }
    const inst = cb.hand[handIndex];
    const def = CARDS[inst.id];
    if (!def || def.unplayable) { AudioSFX.error(); return false; }

    const isX = def.cost === 'X';
    const cost = getCardCost(inst, cb);
    if (!isX && cost > cb.energy) { AudioSFX.error(); return false; }

    let target = null;
    if (def.target === 'enemy') {
      const alive = aliveEnemies();
      if (targetEnemyUid) target = alive.find(e => e.uid === targetEnemyUid);
      if (!target && alive.length === 1) target = alive[0];
      if (!target) {
        cb.selectedCardIndex = handIndex;
        AudioSFX.click();
        emit('select_card');
        return false;
      }
    }

    // Pre-compute Double Trouble BEFORE hand splice, energy spend, tempZero clear, or marsAtkUsedTurn mutate!
    let dtPerEnemy = null;
    let dtRandomInfo = null;
    if (hasHextech('hx_g_double_trouble') && !cb.doubleTroubleUsed && def.type === 'attack' && !isX && cost <= 1) {
      if (def.isRandomTarget) {
        const perMap = new Map();
        let hitsCnt = 0;
        aliveEnemies().forEach(e => {
          const pv = previewCardAttackDamage(inst, e);
          if (pv && pv.hits > 0 && pv.perHit > 0) {
            hitsCnt = Math.max(hitsCnt, pv.hits);
            perMap.set(e.uid, Math.max(1, Math.round(pv.perHit * 0.75)));
          }
        });
        if (hitsCnt > 0 && perMap.size > 0) dtRandomInfo = { hits: hitsCnt, perMap };
      } else {
        dtPerEnemy = new Map();
        aliveEnemies().forEach(e => {
          const pv = previewCardAttackDamage(inst, e);
          if (pv && pv.total > 0) dtPerEnemy.set(e.uid, Math.max(4, Math.round(pv.total * 0.75)));
        });
      }
    }

    // Remove from hand and pay energy
    cb.hand.splice(handIndex, 1);
    cb.selectedCardIndex = -1;
    cb.hitBurstIdx = 0;
    cb.maxPendingHitDelay = 0;
    const xVal = isX ? cb.energy : 0;
    const paidEnergy = isX ? xVal : cost;
    cb.energy -= paidEnergy;
    inst.tempZero = false;
    AudioSFX.cardPlay();

    const u = !!inst.upgraded;
    const isEcho = (cb.playerStatus.echoForm || 0) > 0 && cb.cardsPlayedTurn < cb.playerStatus.echoForm;
    let marsExtra = 0;
    if (hasHextech('hx_p_tf_mars_fusion')) {
      if (def.type === 'attack' && !cb.marsAtkUsedTurn) {
        cb.marsAtkUsedTurn = true;
        marsExtra = 1;
        emitHexProc('hx_p_tf_mars_fusion', '🤖 战神双发!');
        combatLog('🤖 战神双机合体触发！首张攻击牌双倍协同释放！');
      } else if (def.type === 'skill' && !cb.marsSkillUsedTurn) {
        cb.marsSkillUsedTurn = true;
        marsExtra = 1;
        emitHexProc('hx_p_tf_mars_fusion', '🤖 战神双发!');
        combatLog('🤖 战神双机合体触发！首张技能牌双倍协同释放！');
      }
    }
    const totalPlays = 1 + (isEcho ? 1 : 0) + marsExtra;
    const baseOrigCost = isX ? xVal : ((u && def.up && def.up.cost !== undefined) ? def.up.cost : def.cost);

    // Pain curse in hand check
    cb.hand.forEach(hc => { if (hc.id === 'cu_pain') loseHpDirect(1, { enemyTid: 'cu_pain', enemyName: '诅咒·痛楚', intentLabel: '手牌痛楚反噬' }); });
    if (cb.phase === 'ended' || cb.phase === 'victory_delay') return true;

    // Crystal Storm energy spend charge!
    if (paidEnergy > 0) addCrystalEnergyCharge(paidEnergy);
    if (cb.phase === 'ended' || cb.phase === 'victory_delay' || checkCombatVictory()) return true;

    // P0 3-Way Picker Fix: Step-by-step execution + deferred finalization AFTER any state.picker resolves!
    const finalizePlay = () => {
      cb.activeCardCost = null;
      cb.activeCardBaseCost = null;
      cb.activeCardDef = null;
      cb.activeCardInst = null;
      if (!state.combat || cb.phase === 'ended' || cb.phase === 'victory_delay') return;

      // Hextech Double Trouble: per-target 75% follow-up hit!
      if (dtRandomInfo && aliveEnemies().length > 0) {
        cb.doubleTroubleUsed = true;
        emitHexProc('hx_g_double_trouble', '👯 双倍追击!');
        let totalChase = 0;
        for (let i = 0; i < dtRandomInfo.hits; i++) {
          const aliveNow = aliveEnemies();
          if (!aliveNow.length) break;
          const rt = aliveNow[Math.floor(rng() * aliveNow.length)];
          const per = dtRandomInfo.perMap.get(rt.uid) || Math.max(1, Math.round((previewCardAttackDamage(inst, rt)?.perHit || 4) * 0.75));
          totalChase += per;
          dealDirectEnemyDamage(rt, per, '👯', { stagger: true, playSfx: true });
        }
        combatLog(`👯 双倍麻烦随机追击 ${dtRandomInfo.hits} 次（共 ${totalChase} 伤）！`);
      } else if (dtPerEnemy && dtPerEnemy.size > 0 && aliveEnemies().length > 0) {
        cb.doubleTroubleUsed = true;
        emitHexProc('hx_g_double_trouble', '👯 双倍追击!');
        if (def.target === 'all') {
          let maxChase = 0;
          aliveEnemies().forEach((e, idx) => {
            const cDmg = dtPerEnemy.get(e.uid) || Math.max(4, Math.round((previewCardAttackDamage(inst, e)?.total || 6) * 0.75));
            maxChase = Math.max(maxChase, cDmg);
            dealDirectEnemyDamage(e, cDmg, '👯', { stagger: idx === 0, playSfx: idx === 0 });
          });
          combatLog(`👯 双倍麻烦全体追击（最高 ${maxChase} 伤）！`);
        } else {
          const dtTgt = (target && target.hp > 0) ? target : aliveEnemies()[0];
          if (dtTgt) {
            const cDmg = dtPerEnemy.get(dtTgt.uid) || Math.max(4, Math.round((previewCardAttackDamage(inst, dtTgt)?.total || 6) * 0.75));
            dealDirectEnemyDamage(dtTgt, cDmg, '👯', { stagger: true, playSfx: true });
            combatLog(`👯 双倍麻烦追加 75% 追击（${cDmg} 伤）！`);
          }
        }
      }

      // Track counters, Combo & relics
      cb.cardsPlayedTurn += 1;
      cb.cardsPlayedCombat = (cb.cardsPlayedCombat || 0) + 1;
      state.run.stats.cardsPlayed += 1;
      bumpCombo(1);

      // Thunder Fighter Gold: Overdrive Engine (every 10 cards played in combat!)
      if (hasHextech('hx_g_tf_overdrive') && cb.cardsPlayedCombat % 10 === 0) {
        drawCards(2);
        gainCombatEnergy(1);
        cb.playerStatus.tfOverdrive = 1;
        emitHexProc('hx_g_tf_overdrive', '⚡ 雷霆暴走!');
        vfx({ type: 'stance_flash', stance: 'divinity' });
        combatLog('⚡ 雷霆暴走引擎激活！抽 2 张牌、+1 能量，本回合所有攻击伤害 +50%！');
      }
      // Thunder Fighter Gold: Subweapon Armor-Piercing Matrix (2+ base cost card played!)
      if (hasHextech('hx_g_tf_subweapon') && typeof baseOrigCost === 'number' && baseOrigCost >= 2 && aliveEnemies().length > 0) {
        emitHexProc('hx_g_tf_subweapon', '🛰️ 副炮齐射!');
        combatLog('🛰️ 副炮穿甲矩阵齐射！对全体敌机造成 7 点穿透伤害并施加 1 层易伤！');
        aliveEnemies().forEach(e => {
          dealDirectEnemyDamage(e, 7, '🛰️');
          if (e.hp > 0) applyEnemyDebuff(e, 'vuln', 1);
        });
      }

      // Hextech card-play hooks
      if (hasHextech('hx_g_class_silent') && !isX && cost === 0 && (cb.silentHxPoisonTurn || 0) < 3) {
        const a = aliveEnemies();
        if (a.length) {
          cb.silentHxPoisonTurn = (cb.silentHxPoisonTurn || 0) + 1;
          applyEnemyDebuff(a[Math.floor(rng() * a.length)], 'poison', 1);
          emitHexProc('hx_g_class_silent', '🗡️ 毒刃腐蚀');
        }
      }
      if (hasHextech('hx_p_divine_oracle') && cb.cardsPlayedCombat % 2 === 0) {
        gainMantra(1);
      }
      if (hasHextech('hx_p_urf') && cb.cardsPlayedTurn === 3) {
        const cands = cb.hand.filter(c => getCardCost(c, cb) > 0);
        if (cands.length) {
          const chosen = cands[Math.floor(rng() * cands.length)];
          chosen.tempZero = true;
          emitHexProc('hx_p_urf', '⚡ 零费超频!');
          combatLog(`⚡ 无限火力触发：【${CARDS[chosen.id].name}】本回合费用变为 0！`);
        }
      }
      if (hasHextech('hx_g_axiom') && !cb.axiomUsedTurn && cb.cardsPlayedTurn >= 5) {
        cb.axiomUsedTurn = true;
        gainCombatEnergy(1);
        drawCards(2);
        emitHexProc('hx_g_axiom', '🌀 公理圆弧!');
        combatLog('🌀 公理圆弧充能完毕！获得 +1 能量并抽 2 张牌！');
      }
      if (def.type === 'attack') {
        cb.attacksPlayedTurn += 1;
        if (!cb.firstAttackUsed && hasRelic('akabeko')) emitRelicProc('akabeko', '🐂 红牛 +8伤');
        cb.firstAttackUsed = true;
        cb.tfWingmanAtkCount = (cb.tfWingmanAtkCount || 0) + 1;
        const pen = getRelic('pen_nib');
        if (pen) {
          if (pen.counter === 9) emitRelicProc('pen_nib', '✒️ 十连双倍!');
          pen.counter = (pen.counter + 1) % 10;
        }
        // Thunder Fighter Silver: Wingman Homing Missiles every 3 attacks!
        if (hasHextech('hx_s_tf_wingman') && cb.tfWingmanAtkCount % 3 === 0) {
          emitHexProc('hx_s_tf_wingman', '🚀 追踪齐射!');
          combatLog('🚀 僚机追踪齐射！发射 2 枚追踪导弹（4×2 伤）！');
          for (let m = 0; m < 2; m++) {
            const aliveSorted = aliveEnemies().sort((a, b) => a.hp - b.hp);
            if (aliveSorted.length) dealDirectEnemyDamage(aliveSorted[0], 4, '🚀', { stagger: true, playSfx: true });
          }
        }
        if (cb.attacksPlayedTurn % 3 === 0) {
          if (hasRelic('shuriken')) { cb.playerStatus.str = (cb.playerStatus.str || 0) + 1; emitRelicProc('shuriken', '✴️ +1火力'); }
          if (hasRelic('kunai')) { cb.playerStatus.dex = (cb.playerStatus.dex || 0) + 1; emitRelicProc('kunai', '🗡️ +1机动'); }
          if (hasRelic('ornamental_fan')) { gainBlockRaw(4); emitRelicProc('ornamental_fan', '🌀 +4护盾'); }
        }
      } else if (def.type === 'skill') {
        cb.skillsPlayedTurn += 1;
        if (hasRelic('pilot_luoji') && (cb.luojiMantraTurn || 0) < 3) {
          cb.luojiMantraTurn = (cb.luojiMantraTurn || 0) + 1;
          gainMantra(1);
          emitRelicProc('pilot_luoji', '⚔ 威慑+1');
        }
        if (cb.skillsPlayedTurn % 3 === 0) {
          if (hasRelic('pilot_lia')) { gainBlockRaw(6); emitRelicProc('pilot_lia', '💠 星辰 +6盾'); }
          if (hasRelic('letter_opener')) { emitRelicProc('letter_opener', '⚡ 激光5伤'); aliveEnemies().forEach(e => dealDirectEnemyDamage(e, 5, '⚡')); }
        }
        // Enemy Enrage (Gremlin Nob!)
        aliveEnemies().forEach(e => {
          if (e.status.enrage > 0) {
            e.status.str = (e.status.str || 0) + e.status.enrage;
            vfx({ type: 'float_enemy', enemyUid: e.uid, text: `激怒 +${e.status.enrage}火力`, color: '#ff6b6b' });
          }
        });
      } else if (def.type === 'power') {
        AudioSFX.power();
        // Awakened One Curiosity!
        aliveEnemies().forEach(e => {
          if (e.status.curiosity > 0) {
            e.status.str = (e.status.str || 0) + e.status.curiosity;
            vfx({ type: 'float_enemy', enemyUid: e.uid, text: `好奇 +${e.status.curiosity}火力`, color: '#c084fc' });
          }
        });
      }

      // Hex debuff on non-attack
      if (cb.playerStatus.hex > 0 && def.type !== 'attack') {
        cb.drawPile.unshift({ uid: nextUid(), id: 'st_dazed', upgraded: false });
      }
      // After Image & A Thousand Cuts
      if (cb.playerStatus.afterImage > 0) gainBlockRaw(cb.playerStatus.afterImage);
      if (cb.playerStatus.thousandCuts > 0 && inst.id !== 'si_thousand') {
        aliveEnemies().forEach(e => dealDirectEnemyDamage(e, cb.playerStatus.thousandCuts, '🌪'));
      }
      // Mar's Killing Field on 3rd card!
      if (hasRelic('pilot_mar') && cb.cardsPlayedTurn === 3) {
        cb.playerStatus.str = (cb.playerStatus.str || 0) + 2;
        cb.playerStatus.strDown = (cb.playerStatus.strDown || 0) + 2;
        addTempCardToHand('si_shiv', 1);
        emitRelicProc('pilot_mar', '🩸 杀意领域!');
        combatLog('🩸 玛尔「杀意领域」展开！本回合 +2 火力并生成 1 张脉冲飞刃！');
      }

      // Destination: Power -> removed from cycle; Exhaust -> exhaustPile; else discardPile
      const shouldExhaust = (def.exhaust && !(u && def.up && def.up.exhaust === false)) || (cb.playerStatus.corruption > 0 && def.type === 'skill');
      if (def.type === 'power') {
        // Powers stay in play (do not return to discard)
      } else if (shouldExhaust) {
        cb.exhaustPile.push(inst);
        triggerExhaustHooks();
      } else {
        cb.discardPile.push(inst);
      }

      // Act 4 Core Boss: Beat of Death recoil (respects player block!)
      aliveEnemies().forEach(e => {
        if (e.status.beatOfDeath > 0 && cb.phase !== 'ended' && cb.phase !== 'victory_delay') {
          damagePlayerRespectBlock(e.status.beatOfDeath, { enemyTid: e.tid, enemyName: e.name, intentLabel: '心跳反伤' });
        }
      });
      if (!state.combat || cb.phase === 'ended' || cb.phase === 'victory_delay') return;

      // Check victory before Time Eater / Vault
      if (checkCombatVictory()) return;

      // Vault extra turn? (Still increments Time Eater's 12-card clock before skipping enemy turn!)
      if (cb.vaultExtraTurn) {
        cb.vaultExtraTurn = false;
        const te = aliveEnemies().find(e => typeof e.timeWarp === 'number');
        if (te) {
          te.timeWarp += 1;
          if (te.timeWarp >= 12) {
            te.timeWarp = 0;
            te.status.str = (te.status.str || 0) + 2;
            combatLog('⏰ 时空吞噬者时钟归零！首领 +2 火力，但跃迁穹顶仍跳过其行动！');
          }
        }
        combatLog('⏭ 跃迁穹顶发动！跳过敌方行动，立刻进入额外回合！');
        endPlayerTurn(true);
        return;
      }

      // Time Eater 12-card clock!
      const te = aliveEnemies().find(e => typeof e.timeWarp === 'number');
      if (te) {
        te.timeWarp += 1;
        if (te.timeWarp >= 12) {
          te.timeWarp = 0;
          te.status.str = (te.status.str || 0) + 2;
          combatLog('⏰ 时空吞噬者时钟归零！强制结束你的回合并使首领 +2 火力！');
          AudioSFX.stance('wrath');
          endPlayerTurn(false);
          return;
        }
      }

      emit('card_played');
    };

    // Bulletproof Echo Form + Picker continuation: recursively chains even if origOnConfirm opens a nested picker!
    const waitPickerThen = (nextFn) => {
      if (!state.picker) {
        nextFn();
        return;
      }
      const origOnConfirm = state.picker.onConfirm;
      state.picker.onConfirm = (sel) => {
        if (origOnConfirm) origOnConfirm(sel);
        if (state.picker) waitPickerThen(nextFn);
        else nextFn();
      };
    };

    let playIdx = 0;
    const runNextPlay = () => {
      if (!state.combat || cb.phase === 'ended' || cb.phase === 'victory_delay') {
        cb.activeCardCost = null;
        cb.activeCardBaseCost = null;
        cb.activeCardDef = null;
        cb.activeCardInst = null;
        return;
      }
      if (playIdx >= totalPlays || aliveEnemies().length === 0) {
        finalizePlay();
        return;
      }
      playIdx += 1;
      if (playIdx >= 2) {
        if (isEcho) {
          vfx({ type: 'float_player', text: `🪞 回响连发!`, color: '#c084fc' });
          combatLog(`🪞 回响形态触发！第 ${playIdx} 次释放【${def.name}${u ? '+' : ''}】！`);
        }
      }
      cb.activeCardCost = paidEnergy;
      cb.activeCardBaseCost = baseOrigCost;
      cb.activeCardDef = def;
      cb.activeCardInst = inst;
      // Retarget cleanly if previous play slew original target
      const liveTarget = (target && target.hp > 0) ? target : (def.target === 'enemy' ? aliveEnemies()[0] : null);
      const ctx = makeCombatContext(liveTarget);
      if (def.fx) def.fx(ctx, u, xVal, inst);
      if (!state.combat || cb.phase === 'ended' || cb.phase === 'victory_delay') {
        cb.activeCardCost = null;
        cb.activeCardBaseCost = null;
        cb.activeCardDef = null;
        cb.activeCardInst = null;
        return;
      }
      if (state.picker) {
        waitPickerThen(runNextPlay);
        return;
      }
      runNextPlay();
    };

    runNextPlay();
    return true;
  }

  function endPlayerTurn(skipEnemies = false) {
    const cb = state.combat;
    if (!cb || cb.phase !== 'player') return;
    cb.endingPlayerTurn = true;
    state.picker = null;
    cb.selectedCardIndex = -1;
    AudioSFX.turnEnd();

    // Evaluate Orichalcum BEFORE end-of-turn block generators (Debbie / Fortress God / Metallicize)
    if (hasRelic('orichalcum') && cb.block === 0) { gainBlockRaw(6); emitRelicProc('orichalcum', '🛡️ +6盾'); }
    // Evaluate Battery & Ice Cream BEFORE Debbie zeroes leftover energy
    if (hasHextech('hx_g_battery') && cb.energy > 0) cb.carryBattery = true;
    if (hasRelic('ice_cream')) cb.carryIceCream = cb.energy;

    // Debbie leftover energy -> Consume energy & convert to Random Orb + 4 Block!
    if (hasRelic('pilot_debbie') && cb.energy > 0) {
      const rem = cb.energy;
      cb.energy = 0;
      addCrystalEnergyCharge(rem);
      const types = ['lightning', 'frost', 'dark'];
      for (let i = 0; i < rem; i++) {
        if (!state.combat || cb.phase === 'ended' || cb.phase === 'victory_delay') return;
        channelOrb(types[Math.floor(rng() * types.length)]);
        gainBlockRaw(4);
      }
      emitRelicProc('pilot_debbie', '🧬 质能转化!');
      combatLog(`🧬 黛比「质能转化」：消耗 ${rem} 点剩余能量转化为 ${rem} 枚僚机与 ${rem * 4} 护盾！`);
      if (checkCombatVictory()) return;
    }

    // End-of-turn player powers & Hextechs
    if (hasHextech('hx_p_fortress_god')) gainBlockRaw(7);
    if (cb.playerStatus.metallicize > 0) gainBlockRaw(cb.playerStatus.metallicize);
    if (cb.playerStatus.strDown > 0) {
      cb.playerStatus.str = (cb.playerStatus.str || 0) - cb.playerStatus.strDown;
      cb.playerStatus.strDown = 0;
    }
    cb.playerStatus.tfOverdrive = 0;
    if (cb.playerStatus.wraithDown > 0) cb.playerStatus.dex = (cb.playerStatus.dex || 0) - cb.playerStatus.wraithDown;
    if (cb.stance === 'divinity') cb.stance = 'none';

    // Trigger all Orb end-of-turn passives
    cb.orbs.forEach(o => triggerOrbPassive(o));
    if (checkCombatVictory()) return;

    // Handle Hand: Burns respect player Block (StS standard!), Ethereal exhausts, Retain / Pyramid keeps, others discard
    const nextHand = [];
    for (const card of cb.hand) {
      const def = CARDS[card.id];
      if (card.id === 'st_burn') damagePlayerRespectBlock(2, { enemyTid: 'st_burn', enemyName: '系统灼伤', intentLabel: '手牌灼烧' });
      if (card.id === 'st_burn_p') damagePlayerRespectBlock(4, { enemyTid: 'st_burn_p', enemyName: '高热灼伤+', intentLabel: '手牌高热灼烧' });
      if (!state.combat || cb.phase === 'ended' || cb.phase === 'victory_delay') return;

      const isEthereal = def.ethereal && !(card.upgraded && def.up && def.up.ethereal === false);
      const isRetain = def.retain || (card.upgraded && def.up && def.up.retain === true);
      const keepPyramid = hasRelic('boss_pyramid') && def.type !== 'status' && def.type !== 'curse';

      if (isEthereal) {
        cb.exhaustPile.push(card);
        triggerExhaustHooks();
      } else if (isRetain || keepPyramid) {
        if (card.id === 'wt_windmill') card.retainBonus = (card.retainBonus || 0) + (card.upgraded ? 6 : 4);
        nextHand.push(card);
      } else {
        cb.discardPile.push(card);
      }
    }
    cb.hand = nextHand;

    // Decrement player-turn offensive/block debuffs only; vuln & intangible persist through enemy turn!
    ['weak', 'frail'].forEach(k => {
      if (cb.playerStatus[k] > 0) cb.playerStatus[k] -= 1;
    });

    if (skipEnemies) {
      startPlayerTurn(true);
      return;
    }

    // ---- SEQUENTIAL 2-PHASE ENEMY TURN QUEUE (Guarded by combatSessionId) ----
    // Phase A (130ms): Telegraph lunge + highlight + poison tick
    // Phase B (170ms): Fire projectile + resolve damage + end-of-turn buffs -> Next enemy
    cb.phase = 'enemy';
    cb.actingEnemyUid = null;
    cb.enemyAttackedThisTurn = false;
    cb.hpLostDuringEnemyTurn = 0;
    const hadVulnBeforeEnemyTurn = (cb.playerStatus.vuln || 0) > 0;
    const hadIntangibleBeforeEnemyTurn = (cb.playerStatus.intangible || 0) > 0;
    emit('enemy_turn');

    const combatRef = state.combat;
    const sid = combatSessionId;
    const ctx = makeCombatContext();
    const turnEnemies = aliveEnemies().slice();
    const teleMs = isFastMode() ? 70 : 130;
    const strikeMs = isFastMode() ? 95 : 170;

    const finishEnemyTurn = () => {
      if (sid !== combatSessionId || state.combat !== combatRef || combatRef.phase === 'ended' || combatRef.phase === 'victory_delay') return;
      combatRef.actingEnemyUid = null;
      if (checkCombatVictory()) return;
      // Decrement player vuln & intangible AFTER all enemies finish acting!
      if (hadVulnBeforeEnemyTurn && combatRef.playerStatus.vuln > 0) combatRef.playerStatus.vuln -= 1;
      if (hadIntangibleBeforeEnemyTurn && combatRef.playerStatus.intangible > 0) combatRef.playerStatus.intangible -= 1;
      // Thunder Fighter Silver: Graze Charge Module — zero HP lost after blocking enemy attacks!
      if (hasHextech('hx_s_tf_graze') && combatRef.enemyAttackedThisTurn && combatRef.hpLostDuringEnemyTurn === 0) {
        combatRef.grazeTriggered = true;
        emitHexProc('hx_s_tf_graze', '✈️ 擦弹充能!');
      }
      combatRef.enemyTurn = (combatRef.enemyTurn || 1) + 1;
      startPlayerTurn(false);
    };

    const runEnemyStep = (idx) => {
      if (sid !== combatSessionId || state.combat !== combatRef || combatRef.phase === 'ended' || combatRef.phase === 'victory_delay') return;
      if (idx >= turnEnemies.length) {
        finishEnemyTurn();
        return;
      }
      const e = turnEnemies[idx];
      if (!e || e.hp <= 0) {
        runEnemyStep(idx + 1);
        return;
      }

      // PHASE A: Telegraph highlight & lunge BEFORE resolving attack!
      combatRef.actingEnemyUid = e.uid;
      if (!e.status.barricade) e.block = 0;

      // Poison ticks at start of enemy's turn
      if (e.status.poison > 0) {
        const pDmg = e.status.poison;
        e.status.poison -= 1;
        combatLog(`☣ ${e.name} 受到 ${pDmg} 点腐蚀伤害！`);
        dealDirectEnemyDamage(e, pDmg, '☣');
        if (e.hp <= 0) {
          combatRef.actingEnemyUid = null;
          if (checkCombatVictory()) return;
          emit('enemy_tick');
          scheduleCombatTimer(() => runEnemyStep(idx + 1), strikeMs, sid);
          return;
        }
      }

      emit('enemy_telegraph');

      // PHASE B: Execute attack beam + settle damage after 130ms telegraph lunge
      scheduleCombatTimer(() => {
        if (sid !== combatSessionId || state.combat !== combatRef || combatRef.phase === 'ended' || combatRef.phase === 'victory_delay') return;
        if (e.hp <= 0) {
          combatRef.actingEnemyUid = null;
          if (checkCombatVictory()) return;
          runEnemyStep(idx + 1);
          return;
        }

        const enemyHadIntangible = (e.status.intangible || 0) > 0;
        if (e.intent && e.intent.fn) {
          e.intent.fn(ctx);
        }
        if (sid !== combatSessionId || state.combat !== combatRef || combatRef.phase === 'ended' || combatRef.phase === 'victory_delay') return;
        if (e.hp <= 0) {
          combatRef.actingEnemyUid = null;
          if (checkCombatVictory()) return;
          emit('enemy_tick');
          scheduleCombatTimer(() => runEnemyStep(idx + 1), strikeMs, sid);
          return;
        }

        // Enemy end-of-turn powers
        if (e.status.metallicize > 0) e.block += e.status.metallicize;
        if (e.status.ritual > 0) e.status.str = (e.status.str || 0) + e.status.ritual;
        if (e.status.regen > 0) e.hp = Math.min(e.maxHp, e.hp + e.status.regen);
        if (e.status.strBack > 0) {
          e.status.str = (e.status.str || 0) + e.status.strBack;
          e.status.strBack = 0;
        }
        ['weak', 'vuln'].forEach(k => {
          if (e.status[k] > 0) e.status[k] -= 1;
        });
        if (enemyHadIntangible && e.status.intangible > 0) {
          e.status.intangible -= 1;
        }

        emit('enemy_tick');
        scheduleCombatTimer(() => {
          if (sid !== combatSessionId || state.combat !== combatRef || combatRef.phase === 'ended' || combatRef.phase === 'victory_delay') return;
          combatRef.actingEnemyUid = null;
          runEnemyStep(idx + 1);
        }, strikeMs, sid);
      }, teleMs, sid);
    };

    scheduleCombatTimer(() => runEnemyStep(0), isFastMode() ? 50 : 90, sid);
  }

  function usePotion(slotIndex, targetEnemyUid = null) {
    const run = state.run;
    if (!run || slotIndex < 0 || slotIndex >= run.potions.length) return false;
    const pid = run.potions[slotIndex];
    if (!pid) return false;
    const def = POTIONS[pid];

    if (def.target === 'passive') return false;
    if (def.target === 'anytime') {
      run.potions[slotIndex] = null;
      gainMaxHp(5);
      // P0: Never overwrite pre-combat activeRun snapshot mid-combat (closes Fruit skip exploit)!
      if (state.screen !== 'combat') persistRun();
      emit('potion');
      return true;
    }
    if (state.screen !== 'combat' || !state.combat || state.combat.phase !== 'player') return false;

    const cb = state.combat;
    let tgt = null;
    if (def.target === 'enemy') {
      const alive = aliveEnemies();
      tgt = targetEnemyUid ? alive.find(e => e.uid === targetEnemyUid) : alive[0];
      if (!tgt) return false;
    }

    run.potions[slotIndex] = null;
    const ctx = makeCombatContext(tgt);
    switch (pid) {
      case 'fire': AudioSFX.attack(true); dealDirectEnemyDamage(tgt, 20, '🔥'); break;
      case 'block': gainBlockRaw(14); break;
      case 'energy': ctx.gainEnergy(2); break;
      case 'strength': cb.playerStatus.str = (cb.playerStatus.str || 0) + 2; AudioSFX.power(); break;
      case 'dexterity': cb.playerStatus.dex = (cb.playerStatus.dex || 0) + 2; AudioSFX.power(); break;
      case 'swift': drawCards(3); break;
      case 'explosive': AudioSFX.attack(true); aliveEnemies().forEach(e => dealDirectEnemyDamage(e, 12, '💣')); break;
      case 'poison': applyEnemyDebuff(tgt, 'poison', 7); break;
      case 'fear': applyEnemyDebuff(tgt, 'vuln', 3); AudioSFX.power(); break;
      case 'weak': applyEnemyDebuff(tgt, 'weak', 3); AudioSFX.power(); break;
      case 'focus': cb.playerStatus.focus = (cb.playerStatus.focus || 0) + 2; channelOrb('lightning'); break;
      case 'stance': enterStance('wrath'); drawCards(1); break;
    }
    if (checkCombatVictory()) return true;
    emit('potion');
    return true;
  }

  function discardPotion(slotIndex) {
    if (!state.run) return;
    state.run.potions[slotIndex] = null;
    AudioSFX.click();
    if (state.screen !== 'combat') persistRun();
    emit('potion');
  }

  function checkCombatVictory() {
    const cb = state.combat;
    if (!cb || cb.phase === 'ended') return false;
    if (cb.phase === 'victory_delay') return true;
    if (aliveEnemies().length > 0) return false;

    // Climax Victory Delay: lock input, fire starburst + screen shake + sub-bass boom, wait 520ms (780ms elite/boss)!
    cb.phase = 'victory_delay';
    cb.selectedCardIndex = -1;
    state.picker = null;
    const combatRef = cb;
    const sid = combatSessionId;
    const isMajor = cb.kind === 'elite' || cb.kind === 'boss';
    const extraStagger = Math.min(390, cb.maxPendingHitDelay || 0);
    const delayAfterKill = isMajor ? 780 : 520;

    const triggerClimaxFx = () => {
      if (sid !== combatSessionId || state.combat !== combatRef) return;
      vfx({ type: 'victory_climax', isMajor });
    };
    if (extraStagger > 0) scheduleCombatTimer(triggerClimaxFx, extraStagger, sid);
    else triggerClimaxFx();

    emit('victory_delay');

    scheduleCombatTimer(() => {
      if (sid !== combatSessionId || state.combat !== combatRef || combatRef.phase === 'ended') return;
      finalizeCombatVictory(combatRef);
    }, extraStagger + delayAfterKill, sid);

    return true;
  }

  function finalizeCombatVictory(cb) {
    if (!cb || cb.phase === 'ended') return;
    cb.phase = 'ended';
    clearCombatTimers(true);
    const run = state.run;
    run.stats.combatsWon += 1;
    PlatformSDK.unlockAchievement('first_blood');

    // End-of-combat healing relics & Hextechs
    if (hasRelic('pilot_roy')) run.hp = Math.min(run.maxHp, run.hp + 6);
    if (hasRelic('meat_on_bone') && run.hp <= run.maxHp * 0.5) run.hp = Math.min(run.maxHp, run.hp + 12);
    const cel1 = getHextech('hx_s_celestial1');
    if (cel1) {
      const healAmt = Math.max(1, cb.killsThisCombat || cb.enemies.length) * 3;
      const before = run.hp;
      run.hp = Math.min(run.maxHp, run.hp + healAmt);
      const overflow = healAmt - (run.hp - before);
      if (overflow > 0) cel1.overflowBlock = Math.min(12, (cel1.overflowBlock || 0) + overflow);
    }

    // Rewards (auto-credit gold immediately — zero pointless click!)
    const baseGold = cb.kind === 'boss' ? 100 : cb.kind === 'elite' ? 42 : 20;
    const rawGold = baseGold + Math.floor(rng() * 14);
    let finalGold = hasRelic('pilot_victoria') ? Math.round(rawGold * 1.35) : rawGold;
    if (hasHextech('hx_g_compound')) {
      finalGold += Math.min(45, Math.floor(run.gold * 0.10));
    }

    const relicDrops = [];
    if (cb.kind === 'elite') {
      run.stats.elitesSlain += 1;
      PlatformSDK.unlockAchievement('elite_hunter');
      const r1 = grantRandomRelic(['common', 'uncommon', 'rare']);
      if (r1) relicDrops.push(r1);
      if (hasRelic('boss_blackstar')) {
        const r2 = grantRandomRelic(['common', 'uncommon', 'rare']);
        if (r2) relicDrops.push(r2);
      }
    }
    const prismTicket = getHextech('hx_p_prism_ticket');
    if (prismTicket) {
      prismTicket.counter = (prismTicket.counter || 0) + 1;
      if (prismTicket.counter % 3 === 0) {
        const pr = grantRandomRelic(['common', 'uncommon', 'rare']);
        if (pr) relicDrops.push(pr);
      }
    }
    const smithyHx = getHextech('hx_g_smithy');
    if (smithyHx) {
      smithyHx.counter = (smithyHx.counter || 0) + 1;
      if (smithyHx.counter % 3 === 0) upgradeRandomDeckCard();
    }

    if (cb.kind === 'boss') {
      run.stats.bossesSlain += 1;
      if (countHextechTier('prismatic') > 0) PlatformSDK.unlockAchievement('prismatic_overlord');
      if (cb.hpLostThisCombat === 0) {
        run.stats.perfectBosses += 1;
        PlatformSDK.unlockAchievement('perfect_boss');
      }
      if (run.isAct4Core) {
        // ACT 4 HIDDEN CORE TRUE VICTORY!!
        run.isAct4Core = false;
        run.heartCleared = true;
        PlatformSDK.unlockAchievement('spire_heart_slayer');
        AudioSFX.victory();
        finishRun(true);
        return;
      }
      if (run.act === 1) PlatformSDK.unlockAchievement('act1_clear');
      if (run.act === 2) PlatformSDK.unlockAchievement('act2_clear');
      if (run.act >= 3 && !run.endless) {
        // ACT 3 VICTORY!!
        AudioSFX.victory();
        finishRun(true);
        return;
      }
    }

    if (run.floor >= 35) PlatformSDK.unlockAchievement('ascension_master');

    const potionDrop = (!hasRelic('boss_sozu') && rng() < (cb.kind === 'elite' ? 0.65 : 0.40))
      ? Object.keys(POTIONS)[Math.floor(rng() * Object.keys(POTIONS).length)]
      : null;

    if (finalGold > 0) gainGold(finalGold);

    const rewardCardCnt = hasHextech('hx_g_golden_ticket') ? 4 : 3;
    const rewardCards = rollCardChoices(rewardCardCnt, cb.kind === 'boss');
    state.reward = {
      kind: cb.kind,
      gold: finalGold,
      goldClaimed: true,
      autoGold: true,
      cards: rewardCards,
      seenCardIds: rewardCards.map(c => c.id),
      rerollsLeft: 1,
      cardClaimed: false,
      relics: relicDrops,
      potionId: potionDrop,
      potionClaimed: false,
      isBossTransition: cb.kind === 'boss',
    };
    run.pendingReward = state.reward;
    state.combat = null;
    state.screen = 'reward';
    AudioSFX.victory();
    vfx({ type: 'reward_gold_fly', amount: finalGold });
    persistRun();
    emit('combat_win');
  }

  // =========================================================================
  // REWARDS, BOSS RELICS, SHOP, REST, CHEST, EVENTS
  // =========================================================================
  function claimRewardGold() {
    if (!state.reward || state.reward.goldClaimed) return;
    state.reward.goldClaimed = true;
    gainGold(state.reward.gold);
    if (state.run) state.run.pendingReward = state.reward;
    persistRun();
    emit('reward');
  }

  function rerollRewardCards() {
    const rw = state.reward;
    if (!rw || rw.cardClaimed || !rw.cards.length || (rw.rerollsLeft || 0) <= 0) {
      AudioSFX.error();
      return false;
    }
    rw.rerollsLeft -= 1;
    const exclude = new Set(rw.seenCardIds || rw.cards.map(c => c.id));
    const cnt = rw.cards.length;
    const fresh = rollCardChoices(cnt, rw.kind === 'boss', exclude);
    rw.cards = fresh;
    rw.seenCardIds = [...exclude, ...fresh.map(c => c.id)];
    if (state.run) state.run.pendingReward = rw;
    AudioSFX.draw();
    persistRun();
    emit('reward');
    return true;
  }

  function claimRewardCard(idx) {
    if (!state.reward || state.reward.cardClaimed) return;
    const c = state.reward.cards[idx];
    if (!c) return;
    state.reward.cardClaimed = true;
    state.reward.cardSkipped = false;
    if (hasHextech('hx_p_level_up') && CARDS[c.id] && CARDS[c.id].up) c.upgraded = true;
    state.run.deck.push(c);
    if (state.run) state.run.pendingReward = state.reward;
    AudioSFX.upgrade();
    persistRun();
    emit('reward');
  }

  function skipRewardCard() {
    if (!state.reward || state.reward.cardClaimed) return;
    state.reward.cardClaimed = true;
    state.reward.cardSkipped = true;
    if (state.run) state.run.pendingReward = state.reward;
    AudioSFX.click();
    persistRun();
    emit('reward');
  }

  function claimRewardPotion() {
    if (!state.reward || !state.reward.potionId || state.reward.potionClaimed) return;
    const slot = state.run.potions.findIndex(p => p === null);
    if (slot < 0) { AudioSFX.error(); return; }
    state.run.potions[slot] = state.reward.potionId;
    state.reward.potionClaimed = true;
    if (state.run) state.run.pendingReward = state.reward;
    AudioSFX.click();
    persistRun();
    emit('reward');
  }

  function finishRewardScreen() {
    if (!state.reward) { state.screen = 'map'; emit('map'); return; }
    if (!state.reward.goldClaimed && state.reward.gold > 0) claimRewardGold();
    const isBoss = state.reward.isBossTransition;
    state.reward = null;
    if (state.run) state.run.pendingReward = null;

    if (isBoss) {
      // Offer 3 Boss Relics & persist boss relic state so reload NEVER softlocks!
      const owned = new Set(state.run.relics.map(r => r.id));
      const pool = shuffle(Object.values(RELICS).filter(r => r.tier === 'boss' && !owned.has(r.id)));
      state.bossRelicChoices = pool.slice(0, 3);
      state.run.pendingBossRelics = state.bossRelicChoices.map(r => r.id);
      state.run.pendingActAdvance = true;
      state.screen = 'boss_relic';
      persistRun();
      emit('boss_relic');
    } else {
      state.screen = 'map';
      persistRun();
      emit('map');
    }
  }

  function pickBossRelic(relicId) {
    if (relicId) grantRelic(relicId);
    state.bossRelicChoices = null;
    if (state.run) state.run.pendingBossRelics = null;
    advanceToNextAct();
  }

  function advanceToNextAct() {
    const run = state.run;
    run.pendingReward = null;
    run.pendingBossRelics = null;
    run.pendingActAdvance = false;
    run.act += 1;
    // Post-boss heal (full at A0-3, 75% missing HP at A4+)
    if (run.ascension >= 4) {
      run.hp = Math.min(run.maxHp, run.hp + Math.round((run.maxHp - run.hp) * 0.75));
    } else {
      run.hp = run.maxHp;
    }
    // Thunder Fighter Gold: Star Airdrop Supply -> grant 1 upgraded class rare on entering new act!
    if (hasHextech('hx_g_tf_airdrop')) {
      const rares = getClassRewardPool(run.classId).rare;
      if (rares.length) {
        const cid = rares[Math.floor(rng() * rares.length)];
        addCardToDeck(cid, true);
      }
    }
    run.map = generateActMap(run.act, run.ascension);
    AudioSFX.heal();
    if (run.hextechEnabled) {
      openHextechDraft(run.act);
    } else {
      state.screen = 'map';
      persistRun();
      emit('next_act');
    }
  }

  function enterAct4Core() {
    if (!state.run || state.run.heartCleared) return;
    const run = state.run;
    state.runResult = null;
    run.act = 4;
    run.floor = Math.max(run.floor + 1, 31);
    run.isAct4Core = true;
    run.savedScreen = 'act4_core';
    // Heal before the ultimate Act 4 Core Boss showdown!
    if (run.ascension >= 4) {
      run.hp = Math.min(run.maxHp, run.hp + Math.round((run.maxHp - run.hp) * 0.75));
    } else {
      run.hp = run.maxHp;
    }
    persistRun();
    AudioSFX.stance('divinity');
    startCombat('boss', ['boss_spire_core']);
  }

  function enterEndlessSpire() {
    if (!state.run) return;
    // Normalize act counter when transitioning from Act 4 Heart directly into Endless (so Endless starts at Act 4, not Act 5!)
    if (state.run.heartCleared && !state.run.endless && state.run.act >= 4) {
      state.run.act = 3;
    }
    state.run.endless = true;
    state.run.isAct4Core = false;
    state.runResult = null;
    // Offer boss relics then start Act 4!
    const owned = new Set(state.run.relics.map(r => r.id));
    const pool = shuffle(Object.values(RELICS).filter(r => r.tier === 'boss' && !owned.has(r.id)));
    if (pool.length) {
      state.bossRelicChoices = pool.slice(0, 3);
      state.run.pendingBossRelics = state.bossRelicChoices.map(r => r.id);
      state.run.pendingActAdvance = true;
      state.screen = 'boss_relic';
      persistRun();
      emit('boss_relic');
    } else {
      advanceToNextAct();
    }
  }

  // ---- REST SITE ----
  function restHeal() {
    if (hasRelic('boss_coffee')) { AudioSFX.error(); return; }
    const amt = Math.round(state.run.maxHp * 0.30);
    healOutCombat(amt);
    if (hasHextech('hx_g_smithy')) upgradeRandomDeckCard();
    state.screen = 'map';
    persistRun();
    emit('map');
  }

  function restSmith() {
    const upgradable = state.run.deck.filter(c => !c.upgraded && CARDS[c.id] && CARDS[c.id].up);
    if (!upgradable.length) { AudioSFX.error(); return; }
    openPicker({
      title: '锻造强化卡牌',
      subtitle: '选择 1 张卡牌永久升级为 + 版本',
      cards: upgradable,
      minSelect: 1,
      maxSelect: 1,
      allowCancel: true,
      showUpgradePreview: true,
      onConfirm: (idxs) => {
        if (idxs.length) {
          upgradable[idxs[0]].upgraded = true;
          if (hasHextech('hx_g_smithy')) upgradeRandomDeckCard();
          AudioSFX.upgrade();
          state.screen = 'map';
          persistRun();
        }
        emit('map');
      }
    });
  }

  // ---- SHOP ----
  function maybeGoldenTicketRefund(paid) {
    if (hasHextech('hx_g_golden_ticket') && paid > 0 && rng() < 0.5) {
      const back = Math.round(paid * 0.5);
      state.run.gold += back;
      state.run.stats.goldEarned += back;
      if (state.shop) state.shop.rebateMsg = `🎫 黄金门票触发免单返现！退还 +${back} 星币！`;
    } else if (state.shop) {
      state.shop.rebateMsg = '';
    }
  }

  function openShop() {
    const run = state.run;
    if (hasHextech('hx_s_smart_shop')) gainGold(25);
    let disc = hasRelic('unagi_belt') ? 0.7 : 1;
    if (hasHextech('hx_s_smart_shop')) disc *= 0.8;
    if (hasHextech('hx_p_prism_ticket')) disc *= 0.5;
    if (run.isDaily && run.dailyMutator === 'rich') disc *= 0.8;
    // P2: Ascension A2 +15% shop prices!
    if (run.ascension >= 2) disc *= 1.15;
    const remDisc = disc * (hasHextech('hx_s_windfall') ? 0.75 : 1);
    const classCards = rollCardChoices(5, false).map((c, idx) => {
      const rar = CARDS[c.id].rarity;
      const base = rar === 'rare' ? 125 : rar === 'uncommon' ? 68 : 45;
      const sale = idx === 0;
      return { card: c, price: Math.round(base * (sale ? 0.5 : 1) * disc), sale, sold: false };
    });
    const colorlessIds = shuffle(getColorlessPool()).slice(0, 2);
    const colorlessCards = colorlessIds.map(id => {
      const rar = CARDS[id].rarity;
      const base = rar === 'rare' ? 135 : 80;
      const autoUp = !!(hasHextech('hx_p_level_up') && CARDS[id] && CARDS[id].up);
      return { card: { uid: nextUid(), id, upgraded: autoUp }, price: Math.round(base * disc), sold: false };
    });
    const owned = new Set(run.relics.map(r => r.id));
    const relicPool = shuffle(Object.values(RELICS).filter(r => ['common', 'uncommon', 'rare', 'shop'].includes(r.tier) && !owned.has(r.id))).slice(0, 3);
    // P2: Tiered relic pricing (common 100 / uncommon 135 / rare 175)
    const shopRelics = relicPool.map(r => ({
      relic: r,
      price: Math.round((r.tier === 'rare' ? 175 : (r.tier === 'uncommon' || r.tier === 'shop') ? 135 : 100) * disc),
      sold: false,
    }));
    const potPool = shuffle(Object.keys(POTIONS)).slice(0, 3);
    // P2: Tiered potion pricing (common 35 / uncommon 50 / rare 65)
    const shopPotions = potPool.map(id => {
      const rar = POTIONS[id]?.rarity || 'common';
      const pBase = rar === 'rare' ? 65 : rar === 'uncommon' ? 50 : 35;
      return {
        potionId: id,
        price: Math.round(pBase * disc),
        sold: false,
      };
    });

    state.shop = {
      cards: [...classCards, ...colorlessCards],
      relics: shopRelics,
      potions: shopPotions,
      removePrice: Math.round((65 + run.shopRemovals * 20) * remDisc),
      removedHere: false,
      rebateMsg: '',
    };
    state.screen = 'shop';
    persistRun();
    emit('shop');
  }

  function buyShopCard(idx) {
    const item = state.shop?.cards[idx];
    if (!item || item.sold || state.run.gold < item.price) { AudioSFX.error(); return; }
    state.run.gold -= item.price;
    item.sold = true;
    if (hasHextech('hx_p_level_up') && CARDS[item.card.id] && CARDS[item.card.id].up) item.card.upgraded = true;
    state.run.deck.push(item.card);
    maybeGoldenTicketRefund(item.price);
    AudioSFX.gold();
    persistRun();
    emit('shop');
  }

  function buyShopRelic(idx) {
    const item = state.shop?.relics[idx];
    if (!item || item.sold || state.run.gold < item.price) { AudioSFX.error(); return; }
    state.run.gold -= item.price;
    item.sold = true;
    grantRelic(item.relic.id);
    maybeGoldenTicketRefund(item.price);
    if (item.relic.id === 'unagi_belt') {
      // Apply 30% discount to remaining items
      state.shop.cards.forEach(c => { if (!c.sold) c.price = Math.round(c.price * 0.7); });
      state.shop.relics.forEach(r => { if (!r.sold) r.price = Math.round(r.price * 0.7); });
      state.shop.potions.forEach(p => { if (!p.sold) p.price = Math.round(p.price * 0.7); });
      state.shop.removePrice = Math.round(state.shop.removePrice * 0.7);
    }
    persistRun();
    emit('shop');
  }

  function buyShopPotion(idx) {
    const item = state.shop?.potions[idx];
    if (!item || item.sold || state.run.gold < item.price || hasRelic('boss_sozu')) { AudioSFX.error(); return; }
    const slot = state.run.potions.findIndex(p => p === null);
    if (slot < 0) { AudioSFX.error(); return; }
    state.run.gold -= item.price;
    item.sold = true;
    state.run.potions[slot] = item.potionId;
    maybeGoldenTicketRefund(item.price);
    AudioSFX.gold();
    persistRun();
    emit('shop');
  }

  function buyShopRemoval() {
    if (!state.shop || state.shop.removedHere || state.run.gold < state.shop.removePrice) { AudioSFX.error(); return; }
    const snap = state.run.deck.slice();
    openPicker({
      title: '黑市卡牌移除服务',
      subtitle: `选择 1 张卡牌永久从牌库中移除（精简牌库核心策略！）`,
      cards: snap,
      minSelect: 1,
      maxSelect: 1,
      allowCancel: true,
      onConfirm: (idxs) => {
        if (idxs.length) {
          const paid = state.shop.removePrice;
          state.run.gold -= paid;
          state.run.shopRemovals += 1;
          state.shop.removedHere = true;
          removeCardFromDeck(snap[idxs[0]].uid);
          maybeGoldenTicketRefund(paid);
          AudioSFX.gold();
          persistRun();
        }
        emit('shop');
      }
    });
  }

  // ---- CHEST ----
  function openChest() {
    const r = grantRandomRelic(['common', 'uncommon', 'rare']);
    const g = 35 + Math.floor(rng() * 35);
    gainGold(g);
    state.reward = {
      kind: 'chest',
      gold: g,
      goldClaimed: true,
      cards: [],
      cardClaimed: true,
      relics: r ? [r] : [],
      potionId: null,
      potionClaimed: true,
      isBossTransition: false,
    };
    state.run.pendingReward = state.reward;
    state.screen = 'reward';
    persistRun();
    emit('chest');
  }

  // ---- EVENTS ----
  function chooseEventOption(idx) {
    const ev = state.event;
    if (!ev || ev.resolvedText) return;
    const opt = ev.options[idx];
    if (!opt) return;
    const helper = {
      run: state.run,
      pilot: getPilot(state.run.pilotId),
      rng,
      nextUid,
      addCardToDeck,
      removeCardFromDeck,
      upgradeRandomDeckCard,
      gainGold,
      healOutCombat,
      damageOutCombat,
      gainMaxHp,
      grantRandomRelic,
      grantRandomPotion,
    };
    if (opt.disabled && opt.disabled(helper)) { AudioSFX.error(); return; }
    if (opt.goldCost && state.run.gold < opt.goldCost) { AudioSFX.error(); return; }

    if (opt.action === 'smith') {
      const cands = state.run.deck.filter(c => !c.upgraded && CARDS[c.id] && CARDS[c.id].up);
      if (!cands.length) { ev.resolvedText = '没有可升级的卡牌。'; emit('event'); return; }
      const costHint = opt.hpCost ? `（失去 ${opt.hpCost} HP）` : opt.goldCost ? `（花费 ${opt.goldCost} 星币）` : '';
      openPicker({
        title: '进化舱：选择强化卡牌',
        subtitle: `选择 1 张卡牌升级为 +${costHint}`,
        cards: cands,
        minSelect: 1,
        maxSelect: 1,
        allowCancel: true,
        showUpgradePreview: true,
        onConfirm: (idxs) => {
          if (idxs.length) {
            if (opt.goldCost) state.run.gold = Math.max(0, state.run.gold - opt.goldCost);
            if (opt.hpCost) damageOutCombat(opt.hpCost);
            cands[idxs[0]].upgraded = true;
            AudioSFX.upgrade();
            const prefix = opt.hpCost ? `失去 ${opt.hpCost} HP，` : opt.goldCost ? `花费 ${opt.goldCost} 星币，` : '';
            ev.resolvedText = `${prefix}已将【${CARDS[cands[idxs[0]].id].name}+】强化完成！`;
            persistRun();
          }
          emit('event');
        }
      });
      return;
    }
    if (opt.action === 'duplicate') {
      const snap = state.run.deck.slice();
      const costHint = opt.hpCost ? `（失去 ${opt.hpCost} HP）` : opt.goldCost ? `（花费 ${opt.goldCost} 星币）` : '';
      openPicker({
        title: '量子镜像：复制卡牌',
        subtitle: `选择 1 张卡牌加入精确副本${costHint}`,
        cards: snap,
        minSelect: 1,
        maxSelect: 1,
        allowCancel: true,
        onConfirm: (idxs) => {
          if (idxs.length) {
            if (opt.goldCost) state.run.gold = Math.max(0, state.run.gold - opt.goldCost);
            if (opt.hpCost) damageOutCombat(opt.hpCost);
            const orig = snap[idxs[0]];
            state.run.deck.push({ uid: nextUid(), id: orig.id, upgraded: orig.upgraded });
            AudioSFX.power();
            const prefix = opt.hpCost ? `承受 ${opt.hpCost} HP 量子过载，` : opt.goldCost ? `花费 ${opt.goldCost} 星币，` : '';
            ev.resolvedText = `${prefix}已成功复制【${CARDS[orig.id].name}${orig.upgraded ? '+' : ''}】！`;
            persistRun();
          }
          emit('event');
        }
      });
      return;
    }
    if (opt.action === 'remove') {
      const snap = state.run.deck.slice();
      openPicker({
        title: '量子分解：移除卡牌',
        subtitle: opt.goldCost ? `选择 1 张卡牌永久移除（花费 ${opt.goldCost} 星币）` : opt.hpCost ? `选择 1 张卡牌永久移除（失去 ${opt.hpCost} HP）` : '选择 1 张卡牌永久移除',
        cards: snap,
        minSelect: 1,
        maxSelect: 1,
        allowCancel: true,
        onConfirm: (idxs) => {
          if (idxs.length) {
            if (opt.goldCost) state.run.gold = Math.max(0, state.run.gold - opt.goldCost);
            if (opt.hpCost) damageOutCombat(opt.hpCost);
            const orig = snap[idxs[0]];
            removeCardFromDeck(orig.uid);
            AudioSFX.click();
            const prefix = opt.hpCost ? `承受 ${opt.hpCost} HP 损耗，` : opt.goldCost ? `支付 ${opt.goldCost} 星币，` : '';
            ev.resolvedText = `${prefix}已彻底净化【${CARDS[orig.id].name}】！`;
            persistRun();
          }
          emit('event');
        }
      });
      return;
    }

    ev.resolvedText = opt.apply(helper);
    persistRun();
    emit('event');
  }

  function leaveEvent() {
    state.event = null;
    state.screen = 'map';
    persistRun();
    emit('map');
  }

  // ---- PICKER ----
  function openPicker(cfg) {
    state.picker = { ...cfg, cards: (cfg.cards || []).slice(), selected: [] };
    emit('picker_open');
  }

  function togglePickerIndex(idx) {
    const pk = state.picker;
    if (!pk) return;
    const pos = pk.selected.indexOf(idx);
    if (pos >= 0) {
      pk.selected.splice(pos, 1);
    } else {
      if (pk.maxSelect === 1) pk.selected = [idx];
      else if (pk.selected.length < pk.maxSelect) pk.selected.push(idx);
    }
    AudioSFX.click();
    emit('picker_select');
  }

  function confirmPicker() {
    const pk = state.picker;
    if (!pk) return;
    if (pk.selected.length < pk.minSelect) { AudioSFX.error(); return; }
    const cb = pk.onConfirm;
    const sel = pk.selected.slice();
    state.picker = null;
    if (cb) cb(sel);
  }

  function cancelPicker() {
    const pk = state.picker;
    if (!pk || (!pk.allowCancel && pk.minSelect > 0)) return;
    const cb = pk.onConfirm;
    state.picker = null;
    if (pk.minSelect === 0 && cb) cb([]);
    else emit('picker_cancel');
  }

  // =========================================================================
  // SCORING & FINISH RUN
  // =========================================================================
  function calculateScore(run, won) {
    const breakdown = [];
    const floorPts = run.floor * 18;
    breakdown.push({ label: `攀登层数 (${run.floor}层)`, pts: floorPts });

    const elitePts = run.stats.elitesSlain * 55;
    if (elitePts) breakdown.push({ label: `击杀精英 (${run.stats.elitesSlain})`, pts: elitePts });

    const bossPts = run.stats.bossesSlain * 160;
    if (bossPts) breakdown.push({ label: `击杀首领 (${run.stats.bossesSlain})`, pts: bossPts });

    const perfPts = run.stats.perfectBosses * 140;
    if (perfPts) breakdown.push({ label: `无伤首领 (${run.stats.perfectBosses})`, pts: perfPts });

    if (won) breakdown.push({ label: '征服雷霆尖塔', pts: 750 });
    if (run.heartCleared) breakdown.push({ label: '真结局 · 粉碎星海终焉核', pts: 500 });
    if (run.isDaily) breakdown.push({ label: `每日星海挑战 (${run.dailyDate || ''})`, pts: 150 });
    if (run.ascension > 0) breakdown.push({ label: `进阶加成 (A${run.ascension})`, pts: run.ascension * (won ? 180 : 60) });

    const upCount = run.deck.filter(c => c.upgraded).length;
    if (upCount >= 5) breakdown.push({ label: `精炼牌库 (${upCount}张+)`, pts: upCount * 15 });

    if (run.stats.goldEarned >= 500) breakdown.push({ label: `星海富豪 (${run.stats.goldEarned}币)`, pts: 100 });
    if (won && run.deck.length <= 12) breakdown.push({ label: `极简大师 (${run.deck.length}张)`, pts: 250 });

    const elapsedSec = Math.max(1, Math.round((run.elapsedMs || 0) / 1000));
    if (won && elapsedSec <= 600) breakdown.push({ label: `极速通关 (${elapsedSec}秒)`, pts: 200 });

    const hxList = Array.isArray(run.hextechs) ? run.hextechs : [];
    if (hxList.length > 0) {
      const prismN = hxList.filter(h => HEXTECH_AUGMENTS[h.id]?.tier === 'prismatic').length;
      const hxPts = hxList.length * 40 + prismN * 80;
      breakdown.push({ label: `海克斯强化 (${hxList.length}枚${prismN ? `·含${prismN}棱彩` : ''})`, pts: hxPts });
    }

    const total = breakdown.reduce((s, b) => s + b.pts, 0);
    return { total, breakdown, elapsedSec };
  }

  function finishRun(won) {
    clearCombatTimers(true);
    if (!won) vfx({ type: 'clear_fx' });
    const run = state.run;
    if (!run) return;
    if (state.combat) state.combat.phase = 'ended';
    run.elapsedMs = Date.now() - run.startTime;
    const { total, breakdown, elapsedSec } = calculateScore(run, won);

    if (run.isDaily) PlatformSDK.unlockAchievement('daily_challenger');
    if (won) {
      PlatformSDK.unlockAchievement('spire_victor');
      if (run.deck.length <= 12) PlatformSDK.unlockAchievement('minimalist');
      if (elapsedSec <= 600) PlatformSDK.unlockAchievement('speed_climber');
      if (run.ascension >= 1) PlatformSDK.unlockAchievement('ascension_master');
    } else {
      AudioSFX.defeat();
    }

    const rec = {
      runId: run.runId,
      alreadyRecorded: !!run.recordedRunId,
      alreadyRecordedWon: !!run.recordedWon,
      score: total,
      floor: run.floor,
      ascension: run.ascension,
      won,
      endless: run.endless,
      heartCleared: !!run.heartCleared,
      isDaily: !!run.isDaily,
      dailyDate: run.dailyDate || null,
      dailyMutatorName: run.dailyMutatorName || null,
      elapsedMs: run.elapsedMs,
      pilotId: run.pilotId,
      pilotName: run.pilotName,
      classId: run.classId,
      deckSize: run.deck.length,
      date: Date.now(),
    };
    PlatformSDK.recordFinishedRun(rec);
    run.recordedRunId = run.runId;
    if (won) run.recordedWon = true;

    // Check multi-class win achievement after recording
    const classesWon = Object.keys(PlatformSDK.getMeta().clearedClasses || {}).length;
    if (classesWon >= 3) PlatformSDK.unlockAchievement('multi_pilot_ace');

    PlatformSDK.submitRunResults(rec);

    state.runResult = { ...rec, breakdown, elapsedSec };
    state.combat = null;
    state.screen = won ? 'victory' : 'gameover';
    emit(won ? 'victory' : 'gameover');
  }

  function abandonRunToTitle(discardSave = false) {
    clearCombatTimers();
    vfx({ type: 'clear_fx' });
    if (discardSave) {
      PlatformSDK.saveActiveRun(null);
      state.run = null;
    } else if (state.run && state.screen !== 'title' && state.screen !== 'victory' && state.screen !== 'gameover') {
      // Preserve clean pre-combat snapshot when leaving mid-combat so resuming replays the fight cleanly!
      if (state.screen !== 'combat' || !PlatformSDK.getMeta().activeRun) {
        persistRun();
      }
    }
    state.combat = null;
    state.blessing = null;
    state.hextechDraft = null;
    state.reward = null;
    state.shop = null;
    state.event = null;
    state.bossRelicChoices = null;
    state.picker = null;
    state.screen = 'title';
    emit('title');
  }

  return {
    state,
    ASCENSION_DESC,
    getDailyChallengeInfo,
    startDailyRun,
    setListeners(stateCb, vfxCb) { onStateChange = stateCb; onVfx = vfxCb; },
    selectPilot(id) { state.selectedPilotId = id; AudioSFX.click(); emit('pilot_select'); },
    selectAscension(a) {
      const maxA = PlatformSDK.getMeta().maxAscUnlocked || 0;
      state.selectedAscension = Math.max(0, Math.min(maxA, a));
      AudioSFX.click();
      emit('asc_select');
    },
    toggleHextechMode() {
      state.selectedHextech = !state.selectedHextech;
      AudioSFX.click();
      emit('hextech_toggle');
    },
    startNewRun,
    quickStartRun,
    quickEnterFirstFloor,
    resumeSavedRun,
    chooseBlessing,
    openHextechDraft,
    rerollHextechSlot,
    pickHextech,
    hasHextech,
    getHextech,
    countHextechTier,
    abandonRunToTitle,
    enterMapNode,
    getReachableNodeIds,
    canPlayCard,
    playCard,
    selectHandCard(idx) {
      if (!state.combat || state.combat.phase !== 'player') return false;
      if (state.combat.selectedCardIndex === idx) {
        state.combat.selectedCardIndex = -1;
        AudioSFX.click();
        emit('select_card');
        return false;
      }
      if (!canPlayCard(idx)) {
        if (state.combat.selectedCardIndex >= 0) {
          state.combat.selectedCardIndex = -1;
          emit('select_card');
        }
        AudioSFX.error();
        return false;
      }
      state.combat.selectedCardIndex = idx;
      AudioSFX.click();
      emit('select_card');
      return true;
    },
    endPlayerTurn: () => endPlayerTurn(false),
    usePotion,
    discardPotion,
    claimRewardGold,
    rerollRewardCards,
    claimRewardCard,
    skipRewardCard,
    claimRewardPotion,
    finishRewardScreen,
    pickBossRelic,
    enterAct4Core,
    enterEndlessSpire,
    restHeal,
    restSmith,
    buyShopCard,
    buyShopRelic,
    buyShopPotion,
    buyShopRemoval,
    leaveShop() { state.shop = null; state.screen = 'map'; persistRun(); emit('map'); },
    chooseEventOption,
    leaveEvent,
    togglePickerIndex,
    confirmPicker,
    cancelPicker,
    formatCardDesc,
    calcAttackDamage,
    previewCardAttackDamage,
    calcEnemyIntentDamage,
    getPilot,
    hasRelic,
    isFastMode,
    toggleFastMode,
  };
})();
