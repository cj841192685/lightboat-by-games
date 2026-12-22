// Complete Slay the Spire Game Engine for Thunder Spire
// Manages: Run state, Procedural Branching Map, Combat Turn Loop, Orbs, Stances, Relics, Potions, Shop, Rest, Events, Scoring, Cloud Save

const Engine = (() => {
  let uidSeq = 1;
  let onStateChange = () => {};
  let onVfx = () => {};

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
      const j = Math.floor(Math.random() * (i + 1));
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
    const r = Math.random();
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
      const w = a.classBias === classId ? 22 : 10;
      weighted.push({ item: a, w });
    }
    const totalW = weighted.reduce((s, x) => s + x.w, 0);
    let roll = Math.random() * totalW;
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
    AudioSFX.power();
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
      grantRandomRelic(['uncommon', 'rare']);
      grantRandomRelic(['common', 'uncommon']);
      if (run.potions.length < 4) run.potions.push(null);
      grantRandomPotion();
      grantRandomPotion();
    }

    if (run.hextechs.length >= 3) PlatformSDK.unlockAchievement('hextech_awakening');
    AudioSFX.stance(def.tier === 'prismatic' ? 'divinity' : 'calm');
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
    const startCols = startPresets[Math.floor(Math.random() * startPresets.length)];

    // Trace 5 balanced paths (covering every start lane + 1-2 rich mid-map branches)
    const traceStarts = [...startCols];
    while (traceStarts.length < 5) {
      traceStarts.push(startCols[Math.floor(Math.random() * startCols.length)]);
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
        let roll = Math.random() * sumW;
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
          n.type = Math.random() < 0.25 ? 'event' : 'monster';
        } else {
          const prevTypes = new Set();
          grid[r - 1].forEach(pn => { if (pn.next.includes(n.id)) prevTypes.add(pn.type); });
          const rowTypes = new Set(grid[r].filter(x => x.active && x !== n).map(x => x.type));
          const roll = Math.random();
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
    const bossGroup = bossPool[Math.floor(Math.random() * bossPool.length)].slice();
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
  function startNewRun(pilotId, ascension = 0, useHextech = state.selectedHextech) {
    const pilot = getPilot(pilotId);
    const asc = Math.max(0, Math.min(10, ascension));
    const maxHp = Math.max(45, pilot.maxHp - (asc >= 5 ? 5 : 0));
    const deck = pilot.starterDeck.map(cid => ({ uid: nextUid(), id: cid, upgraded: false }));
    if (asc >= 6) deck.push({ uid: nextUid(), id: 'cu_clumsy', upgraded: false });

    const startRelic = RELICS[pilot.relicId];
    state.run = {
      pilotId: pilot.id,
      pilotName: pilot.name,
      classId: pilot.classId,
      ascension: asc,
      hextechEnabled: !!useHextech,
      hextechs: [],
      hextechDraft: null,
      act: 1,
      floor: 0,
      hp: maxHp,
      maxHp,
      gold: pilot.gold,
      deck,
      relics: [{ id: startRelic.id, counter: startRelic.counter || 0, used: false }],
      potions: [null, null, null],
      shopRemovals: 0,
      map: generateActMap(1, asc),
      blessingPending: true,
      seenEvents: [],
      endless: false,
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
        cardsPlayed: 0,
        goldEarned: pilot.gold,
      },
    };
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

  function resumeSavedRun() {
    const saved = PlatformSDK.getMeta().activeRun;
    if (!saved || !saved.map) return false;
    state.run = JSON.parse(JSON.stringify(saved));
    if (!Array.isArray(state.run.hextechs)) state.run.hextechs = [];
    state.run.startTime = Date.now() - (state.run.elapsedMs || 0);
    if (!state.run.map.bossTid || !state.run.map.bossGroup) {
      const effAct = (((state.run.act || 1) - 1) % 3) + 1;
      const bossPool = ENCOUNTERS[effAct].boss;
      const bg = bossPool[Math.floor(Math.random() * bossPool.length)].slice();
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
    if (state.run.blessingPending) {
      state.blessing = { options: buildBlessingOptions() };
      state.screen = 'blessing';
    } else if (state.run.hextechDraft && state.run.hextechDraft.choices?.length) {
      state.blessing = null;
      state.hextechDraft = state.run.hextechDraft;
      state.screen = 'hextech';
    } else {
      state.blessing = null;
      state.screen = 'map';
    }
    AudioSFX.click();
    emit('resume_run');
    return true;
  }

  function persistRun() {
    if (!state.run) return;
    state.run.elapsedMs = Date.now() - state.run.startTime;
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
      state.run.hp = Math.min(state.run.maxHp, state.run.hp + 2);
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
      state.event = generateRandomEvent(state.run);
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
    const pick = cands[Math.floor(Math.random() * cands.length)];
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
      const basics = state.run.deck.filter(c => c.id.endsWith('_strike') || c.id.endsWith('_defend'));
      const pool = [...getClassRewardPool(state.run.classId).uncommon, ...getClassRewardPool(state.run.classId).rare];
      for (let i = 0; i < Math.min(3, basics.length); i++) {
        const idx = state.run.deck.indexOf(basics[i]);
        const newId = pool[Math.floor(Math.random() * pool.length)];
        state.run.deck[idx] = { uid: nextUid(), id: newId, upgraded: true };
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
    const pick = pool[Math.floor(Math.random() * pool.length)];
    return grantRelic(pick.id);
  }

  function grantRandomPotion() {
    if (hasRelic('boss_sozu')) return null;
    const slot = state.run.potions.findIndex(p => p === null);
    if (slot < 0) return null;
    const keys = Object.keys(POTIONS);
    const id = keys[Math.floor(Math.random() * keys.length)];
    state.run.potions[slot] = id;
    return POTIONS[id];
  }

  function rollCardChoices(count = 3, forceRare = false) {
    const pool = getClassRewardPool(state.run.classId);
    const chosen = [];
    const used = new Set();
    const upgradeChance = state.run.act >= 3 ? 0.30 : state.run.act === 2 ? 0.16 : 0.05;
    for (let i = 0; i < count; i++) {
      let list;
      if (forceRare) {
        list = pool.rare;
      } else {
        const r = Math.random();
        const rareP = state.run.act >= 3 ? 0.22 : state.run.act === 2 ? 0.14 : 0.08;
        const uncomP = 0.40;
        list = r < rareP ? pool.rare : r < rareP + uncomP ? pool.uncommon : pool.common;
      }
      const cands = list.filter(id => !used.has(id));
      const cid = cands.length ? cands[Math.floor(Math.random() * cands.length)] : pool.common[0];
      used.add(cid);
      const def = CARDS[cid];
      const forceUp = !!(hasHextech('hx_p_level_up') && def && def.up);
      chosen.push({ uid: nextUid(), id: cid, upgraded: forceUp || Math.random() < upgradeChance });
    }
    return chosen;
  }

  // =========================================================================
  // COMBAT ENGINE (Authentic Slay the Spire Mechanics)
  // =========================================================================
  function startCombat(kind, forcedGroup = null) {
    const run = state.run;
    const enemies = spawnEncounterEnemies(run.act, kind, run.floor, run.ascension, forcedGroup, !!run.hextechEnabled);
    const combatDeck = run.deck.map(c => ({ ...c, tempZero: false, combatZero: false, decay: 0, retainBonus: 0 }));

    // Innate cards move to top of draw pile
    const innates = [];
    const rest = [];
    combatDeck.forEach(c => {
      const def = CARDS[c.id];
      const isInnate = def.innate || (c.upgraded && def.up && def.up.innate);
      if (isInnate) innates.push(c); else rest.push(c);
    });
    const drawPile = [...shuffle(rest), ...shuffle(innates)]; // pop() draws from end!

    const hasEnergyBossRelic = hasRelic('boss_overdrive') || hasRelic('boss_coffee') || hasRelic('boss_sozu') || hasRelic('boss_philo');
    const lastStandHx = getHextech('hx_g_last_stand');
    const baseEnergy = 3 + (hasEnergyBossRelic ? 1 : 0) + (hasHextech('hx_p_urf') ? 1 : 0);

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
      selectedCardIndex: -1,
      actingEnemyUid: null,
      cardsPlayedTurn: 0,
      cardsPlayedCombat: 0,
      attacksPlayedTurn: 0,
      skillsPlayedTurn: 0,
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
      vampDmgPool: 0,
      vampHealedCombat: 0,
      activeCardCost: null,
      activeCardBaseCost: null,
      firstAttackUsed: false,
      clawBonus: 0,
      vaultExtraTurn: false,
      logs: [`进入战斗！迎战 ${enemies.map(e => e.name).join(' + ')}`],
    };

    const cb = state.combat;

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
      const bonus = Math.min(4, Math.floor(earned / 180));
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
      cb.block += run.relics.length;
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
    startPlayerTurn();
  }

  function combatLog(msg) {
    if (!state.combat) return;
    state.combat.logs.unshift(msg);
    if (state.combat.logs.length > 30) state.combat.logs.length = 30;
  }

  function aliveEnemies() {
    return state.combat ? state.combat.enemies.filter(e => e.hp > 0) : [];
  }

  function startPlayerTurn() {
    const cb = state.combat;
    if (!cb || cb.phase === 'ended') return;
    cb.turn += 1;
    cb.phase = 'player';
    cb.selectedCardIndex = -1;
    cb.actingEnemyUid = null;
    cb.cardsPlayedTurn = 0;
    cb.attacksPlayedTurn = 0;
    cb.skillsPlayedTurn = 0;
    cb.damageDealtTurn = 0;
    cb.blockGainedTurn = 0;
    cb.discardedThisTurn = false;
    cb.stanceSwitchedThisTurn = false;
    cb.watcherHxDrawsTurn = 0;
    cb.silentHxPoisonTurn = 0;
    cb.doubleTroubleUsed = false;
    cb.axiomUsedTurn = false;
    cb.playerStatus.noDraw = 0;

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
        cb.block = Math.max(0, cb.block - 15);
      } else {
        cb.block = 0;
      }
    }

    // Energy
    const keepEnergy = hasRelic('ice_cream') ? cb.energy : 0;
    cb.energy = keepEnergy + cb.baseEnergy;
    if (cb.turn === 1 && hasRelic('lantern')) cb.energy += 1;
    if (cb.turn === 1 && hasHextech('hx_g_binary')) cb.energy += 1;
    if (cb.turn % 3 === 1 && hasHextech('hx_s_thrill') && cb.enemies.length === 1) {
      cb.energy += 1;
      combatLog('🎯 狩猎律动（单挑锁定）：触发 +1 能量并抽 1 牌！');
    }
    if (hasHextech('hx_g_battery')) {
      if (cb.turn === 1) {
        cb.energy += 2;
        combatLog('🔋 蓝电池超频！首回合额外获得 +2 能量！');
      } else if (cb.carryBattery) {
        cb.energy += 1;
        vfx({ type: 'float_player', text: '🔋 +1⚡', color: '#38bdf8' });
      }
      cb.carryBattery = false;
    }
    if (cb.playerStatus.energyNext > 0) {
      cb.energy += cb.playerStatus.energyNext;
      cb.playerStatus.energyNext = 0;
    }

    // Plasma Orbs start-of-turn energy + Loop front orb trigger
    const plasmaCount = cb.orbs.filter(o => o.type === 'plasma').length;
    if (plasmaCount > 0) cb.energy += plasmaCount;
    if (cb.playerStatus.loop > 0 && cb.orbs.length > 0) {
      for (let i = 0; i < cb.playerStatus.loop; i++) triggerOrbPassive(cb.orbs[0]);
    }

    // Start-of-turn relics, Hextechs & powers
    if (cb.turn === 2 && hasRelic('horn_cleat')) gainBlockRaw(14);
    if (cb.turn === 3 && hasHextech('hx_s_second_wind')) {
      healInCombat(5);
      cb.energy += 1;
      combatLog('🍃 复苏之风触发！恢复 5 HP 并获得 +1 能量！');
    }
    if (cb.turn === 4 && hasHextech('hx_s_ascension1')) {
      cb.playerStatus.str = (cb.playerStatus.str || 0) + 2;
      cb.playerStatus.dex = (cb.playerStatus.dex || 0) + 2;
      combatLog('🚀 飞升协议启动！获得 +2 火力与 +2 机动！');
    }
    if (cb.playerStatus.demonForm > 0) cb.playerStatus.str = (cb.playerStatus.str || 0) + cb.playerStatus.demonForm;
    if (cb.playerStatus.fumes > 0) aliveEnemies().forEach(e => applyEnemyDebuff(e, 'poison', cb.playerStatus.fumes));
    if (cb.playerStatus.bias > 0) cb.playerStatus.focus = (cb.playerStatus.focus || 0) - cb.playerStatus.bias;
    if (cb.playerStatus.devotion > 0) gainMantra(cb.playerStatus.devotion);
    if (hasRelic('hourglass')) {
      aliveEnemies().forEach(e => dealDirectEnemyDamage(e, 3, '⏳'));
    }
    if (cb.turn === 1 && hasHextech('hx_p_glass_cannon')) {
      combatLog('☄️ 超新星重炮轨道齐射！对全体敌机造成 14 点轰炸伤害！');
      aliveEnemies().forEach(e => dealDirectEnemyDamage(e, 14, '☄️'));
    }

    // Roll enemy intents for this turn
    rollAllEnemyIntents();

    // Check if start-of-turn damage killed everyone before Scry/Draw
    if (checkCombatVictory()) return;

    // Draw cards (with optional Foresight scry-before-draw!)
    let drawN = 5;
    if (cb.turn === 1 && hasRelic('pilot_lia')) drawN += 2;
    if (cb.turn === 1 && hasRelic('bag_prep')) drawN += 2;
    if (cb.turn === 1 && hasHextech('hx_s_metabolic')) drawN += 1;
    if (cb.turn % 3 === 1 && hasHextech('hx_s_thrill') && cb.enemies.length === 1) drawN += 1;
    if (cb.turn === 1 && hasHextech('hx_p_level_up')) drawN += 1;
    if (cb.turn === 1 && hasHextech('hx_p_think_fast')) drawN += 2;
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
      if (cb.turn === 1 && hasHextech('hx_g_binary')) {
        const rarePool = getClassRewardPool(state.run.classId).rare;
        const cid = rarePool[Math.floor(Math.random() * rarePool.length)];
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
          const chosen = cands[Math.floor(Math.random() * cands.length)];
          chosen.tempZero = true;
          combatLog(`⏱️ 伺机待发再充能：【${CARDS[chosen.id].name}】本回合费用归 0！`);
        }
      }
      // Roy's Turn 1 & Every 2nd Turn Weapon Upgrade (Turns 1, 3, 5, 7...)
      if (hasRelic('pilot_roy') && cb.turn % 2 === 1) {
        upgradeRandomHandCard(1);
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
        e.intent = tpl.nextIntent(e, cb.turn, helper);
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
        card.sneckoCost = Math.floor(Math.random() * 4);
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
      const idx = Math.floor(Math.random() * cands.length);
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
    const str = cb.playerStatus.str || 0;
    const strMult = opts.strMult || 1;
    d += str * strMult;
    if (opts.isShiv) d += (cb.playerStatus.accuracy || 0);
    if (opts.isExhaustAttack && hasRelic('pilot_brad')) d += 4;
    if (!cb.firstAttackUsed && hasRelic('akabeko')) d += 8;
    if (hasHextech('hx_s_feather') && typeof effCost === 'number' && effCost <= 1) d += 2;

    const pen = getRelic('pen_nib');
    if (pen && pen.counter === 9) d *= 2;

    if (cb.stance === 'wrath') d *= 2;
    else if (cb.stance === 'divinity') d *= 3;

    if (hasHextech('hx_p_echo_matrix') && typeof baseCost === 'number' && baseCost >= 2) d *= 1.15;
    if (hasHextech('hx_p_glass_cannon')) d *= 1.40;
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
    let b = baseBlk + (cb.playerStatus.dex || 0);
    if (hasHextech('hx_s_feather') && typeof effCost === 'number') {
      if (effCost === 0) b += 2;
      else if (effCost === 1) b += 1;
    }
    if (hasHextech('hx_p_echo_matrix') && typeof baseCost === 'number' && baseCost >= 2) b = Math.round(b * 1.15);
    if (cb.playerStatus.frail > 0) b *= 0.75;
    b = Math.max(0, Math.floor(b));
    if (hasHextech('hx_s_first_aid') && b > 0) b = Math.max(b + 1, Math.round(b * 1.15));
    return b;
  }

  function rollHextechCrit(dmg, enemy) {
    if (dmg <= 0 || !enemy) return { dmg, crit: false };
    const hasG = hasHextech('hx_g_lotus');
    const hasP = hasHextech('hx_p_jeweled_gauntlet');
    if (!hasG && !hasP) return { dmg, crit: false };
    const chance = (hasG && hasP) ? 0.70 : hasP ? 0.55 : 0.35;
    const mult = (hasG && hasP) ? 2.05 : hasP ? 1.90 : 1.65;
    if (Math.random() < chance) {
      const critDmg = Math.max(dmg + 1, Math.round(dmg * mult));
      if (hasP) gainBlockRaw(3);
      vfx({ type: 'crit_enemy', enemyUid: enemy.uid, dmg: critDmg });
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
        const eff = calcAttackDamage(realBase, hoverEnemy || null, {
          strMult: (u && def.up && def.up.strMult) || def.strMult || 1,
          isShiv: !!def.isShiv,
          isExhaustAttack: !!def.exhaust,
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
        const eff = calcCardBlock(baseBlk, { cardCost: effCardCost, baseCost: origCost });
        const cls = eff > baseBlk ? 'val-up' : eff < baseBlk ? 'val-down' : 'val-num';
        text = text.replace(/\{blk\}/g, `<span class="${cls}">${eff}</span>`);
      } else {
        text = text.replace(/\{blk\}/g, `<span class="val-num">${baseBlk}</span>`);
      }
    }
    text = text.replace(/\{m\}/g, `<span class="val-num">${mVal}</span>`);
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
    let baseDmg = (u && def.up && def.up.dmg !== undefined) ? def.up.dmg : def.dmg;
    let hits = (u && def.up && def.up.hits !== undefined) ? def.up.hits : (def.hits || 1);

    if (def.cost === 'X') {
      hits = cb.energy + ((u && def.up && def.up.xBonus) || 0);
    } else if (inst.id === 'ic_bodyslam') {
      baseDmg = cb.block;
    } else if (inst.id === 'sig_balier') {
      const blkBase = (u && def.up && def.up.blk !== undefined) ? def.up.blk : def.blk;
      baseDmg = cb.block + calcCardBlock(blkBase);
    } else if (inst.id === 'si_finisher') {
      hits = Math.max(1, cb.attacksPlayedTurn);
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

    const effCardCost = def.cost === 'X' ? cb.energy : getCardCost(inst, cb);
    const origCost = def.cost === 'X' ? cb.energy : ((u && def.up && def.up.cost !== undefined) ? def.up.cost : def.cost);
    const perHit = calcAttackDamage(realBase, targetEnemy || null, {
      strMult: (u && def.up && def.up.strMult) || def.strMult || 1,
      isShiv: !!def.isShiv,
      isExhaustAttack: !!def.exhaust,
      cardCost: effCardCost,
      baseCost: origCost,
    });
    const isEcho = cb.playerStatus.echoForm > 0 && cb.cardsPlayedTurn === 0;
    const totalHits = hits * (isEcho ? 2 : 1);
    return { perHit, hits: totalHits, total: perHit * totalHits };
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

  function dealDirectEnemyDamage(enemy, dmg, icon = '⚡') {
    if (!state.combat || state.combat.phase === 'ended' || !enemy || enemy.hp <= 0 || dmg <= 0) return false;
    let rem = dmg;
    if (enemy.block > 0) {
      const abs = Math.min(enemy.block, rem);
      enemy.block -= abs;
      rem -= abs;
    }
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
    state.combat.damageDealtTurn += dmg;
    if (hasHextech('hx_g_vamp') && state.combat.vampHealedCombat < 10) {
      state.combat.vampDmgPool = (state.combat.vampDmgPool || 0) + dmg;
      while (state.combat.vampDmgPool >= 45 && state.combat.vampHealedCombat < 10) {
        state.combat.vampDmgPool -= 45;
        state.combat.vampHealedCombat += 2;
        healInCombat(2);
        gainBlockRaw(2);
      }
    }
    if (dmg > state.run.stats.maxSingleHit) state.run.stats.maxSingleHit = dmg;
    if (dmg >= 60) PlatformSDK.unlockAchievement('overkill_strike');
    if (state.combat.stance === 'divinity' && state.combat.damageDealtTurn >= 80) {
      PlatformSDK.unlockAchievement('swordholder_divinity');
    }
    vfx({ type: 'hit_enemy', enemyUid: enemy.uid, dmg, icon });

    if (enemy.hp <= 0) {
      handleEnemyDeath(enemy);
      return true;
    }
    return false;
  }

  function handleEnemyDeath(enemy) {
    const tpl = ENEMY_TEMPLATES[enemy.tid];
    const ctx = makeCombatContext();
    if (tpl && tpl.onPhaseDeath && tpl.onPhaseDeath(enemy, ctx)) {
      return; // Awakened One Phase 2 revival!
    }
    if (tpl && tpl.onDeath) tpl.onDeath(enemy, ctx);
    // Hextech Thrill of the Hunt kill trigger!
    if (hasHextech('hx_s_thrill') && state.combat && state.combat.phase === 'player') {
      state.combat.energy += 1;
      drawCards(1);
      healInCombat(2);
      combatLog('🎯 狩猎律动触发！击杀敌机 +1 能量、抽 1 张牌并回复 2 HP！');
    }
    // Corpse Explosion!
    if (enemy.status.corpse > 0) {
      const expDmg = enemy.maxHp * enemy.status.corpse;
      combatLog(`💥 尸爆病毒引爆！对全体敌机造成 ${expDmg} 点毁灭伤害！`);
      aliveEnemies().forEach(other => dealDirectEnemyDamage(other, expDmg, '💥'));
    }
    vfx({ type: 'enemy_die', enemyUid: enemy.uid });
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
    if (cb.playerStatus.artifact > 0 && ['weak', 'frail', 'vuln', 'hex'].includes(key) || (cb.playerStatus.artifact > 0 && val < 0)) {
      cb.playerStatus.artifact -= 1;
      vfx({ type: 'float_player', text: '人工制品抵消!', color: '#ffe08a' });
      return;
    }
    cb.playerStatus[key] = (cb.playerStatus[key] || 0) + val;
  }

  function loseHpDirect(amount) {
    const cb = state.combat;
    if (!cb || amount <= 0) return 0;
    let loss = amount;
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
        cb.energy += 2;
        gainBlockRaw(15);
        cb.playerStatus.str = (cb.playerStatus.str || 0) + 2;
        cb.playerStatus.dex = (cb.playerStatus.dex || 0) + 2;
        vfx({ type: 'stance_flash', stance: 'divinity' });
        combatLog('🔥 海克斯【背水一战】触发！免死回复至 30% HP（+2 能量与 15 护盾），整局永久 +2 火力、+2 机动！');
        AudioSFX.stance('divinity');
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
        if (alive.length) dealDirectEnemyDamage(alive[Math.floor(Math.random() * alive.length)], dmg, '⚡');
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
          if (alive.length) dealDirectEnemyDamage(alive[Math.floor(Math.random() * alive.length)], dmg, '🌩');
        }
      } else if (orb.type === 'frost') {
        const blk = Math.max(0, 5 + focus);
        if (blk > 0) gainBlockRaw(blk);
      } else if (orb.type === 'dark') {
        const alive = aliveEnemies().sort((a, b) => a.hp - b.hp);
        if (alive.length) dealDirectEnemyDamage(alive[0], orb.darkDmg, '🕳');
      } else if (orb.type === 'plasma') {
        cb.energy += 2;
        vfx({ type: 'float_player', text: '+2 ⚡', color: '#ffe08a' });
      }

      // Natalie Overdrive every 2 evokes
      if (hasRelic('pilot_natalie') && cb.evokeCounter % 2 === 0) {
        cb.energy += 1;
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
      cb.energy += 2;
      vfx({ type: 'float_player', text: '退出平静 +2⚡', color: '#38bdf8' });
    }
    if (newStance === 'divinity') {
      cb.energy += 3;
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
      gainBlockRaw(overflow * 2);
      combatLog(`🌸 芳华新生：溢出治疗 ${overflow} 转化为 ${overflow * 2} 护盾！`);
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
      const cid = all[Math.floor(Math.random() * all.length)];
      addTempCardToHand(cid, 1);
    }
  }

  function triggerDiscardHooks() {
    const cb = state.combat;
    if (!cb || cb.phase === 'ended') return;
    if (hasHextech('hx_g_class_silent') && (cb.silentHxPoisonTurn || 0) < 3) {
      const a = aliveEnemies();
      if (a.length) {
        cb.silentHxPoisonTurn = (cb.silentHxPoisonTurn || 0) + 1;
        applyEnemyDebuff(a[Math.floor(Math.random() * a.length)], 'poison', 1);
      }
    }
    if (hasRelic('pilot_rosina') && !cb.discardedThisTurn) {
      cb.discardedThisTurn = true;
      cb.energy += 1;
      drawCards(1);
      combatLog('♊ 罗西纳「同步本能」触发！+1 能量，抽 1 张牌！');
    }
  }

  function makeCombatContext(targetEnemy = null) {
    const cb = state.combat;
    return {
      combat: cb,
      player: { hp: state.run.hp, maxHp: state.run.maxHp, get block() { return cb.block; }, status: cb.playerStatus },
      target: targetEnemy,
      aliveEnemies,
      log: combatLog,
      hitTarget(baseDmg, opts = {}) {
        if (!state.combat || state.combat.phase === 'ended') return false;
        const tgt = targetEnemy && targetEnemy.hp > 0 ? targetEnemy : aliveEnemies()[0];
        if (!tgt) return false;
        let dmg = calcAttackDamage(baseDmg, tgt, opts);
        const cr = rollHextechCrit(dmg, tgt);
        dmg = cr.dmg;
        AudioSFX.attack(dmg >= 18 || cr.crit);
        const killed = dealDirectEnemyDamage(tgt, dmg, cr.crit ? '💥' : '⚔');
        if (!state.combat || state.combat.phase === 'ended') return killed;
        if (tgt.status.thorns > 0) loseHpDirect(tgt.status.thorns);
        if (!state.combat || state.combat.phase === 'ended') return killed;
        if (tgt.status.blockReturn > 0) gainBlockRaw(tgt.status.blockReturn);
        return killed;
      },
      hitAll(baseDmg, opts = {}) {
        if (!state.combat || state.combat.phase === 'ended') return;
        AudioSFX.attack(true);
        for (const e of aliveEnemies()) {
          if (!state.combat || state.combat.phase === 'ended') break;
          const cr = rollHextechCrit(calcAttackDamage(baseDmg, e, opts), e);
          dealDirectEnemyDamage(e, cr.dmg, '💥');
          if (!state.combat || state.combat.phase === 'ended') break;
          if (e.status.thorns > 0) loseHpDirect(e.status.thorns);
          if (!state.combat || state.combat.phase === 'ended') break;
          if (e.status.blockReturn > 0) gainBlockRaw(e.status.blockReturn);
        }
      },
      hitRandom(baseDmg, opts = {}) {
        if (!state.combat || state.combat.phase === 'ended') return;
        const alive = aliveEnemies();
        if (!alive.length) return;
        const e = alive[Math.floor(Math.random() * alive.length)];
        const cr = rollHextechCrit(calcAttackDamage(baseDmg, e, opts), e);
        AudioSFX.attack(cr.crit);
        dealDirectEnemyDamage(e, cr.dmg, cr.crit ? '💥' : '✨');
        if (!state.combat || state.combat.phase === 'ended') return;
        if (e.status.thorns > 0) loseHpDirect(e.status.thorns);
      },
      gainBlock(baseBlk, opts = {}) {
        const amt = opts.raw ? baseBlk : calcCardBlock(baseBlk);
        gainBlockRaw(amt);
      },
      gainEnergy(n) { cb.energy += n; vfx({ type: 'float_player', text: `+${n} ⚡`, color: '#ffe08a' }); },
      draw: drawCards,
      addPlayerStatus(k, v) { cb.playerStatus[k] = (cb.playerStatus[k] || 0) + v; },
      debuffTarget(k, v) { const tgt = targetEnemy && targetEnemy.hp > 0 ? targetEnemy : aliveEnemies()[0]; if (tgt) applyEnemyDebuff(tgt, k, v); },
      debuffAll(k, v) { aliveEnemies().forEach(e => applyEnemyDebuff(e, k, v)); },
      debuffRandom(k, v) { const a = aliveEnemies(); if (a.length) applyEnemyDebuff(a[Math.floor(Math.random() * a.length)], k, v); },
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
        addTempCardToHand(all[Math.floor(Math.random() * all.length)], 1, tempZero);
      },
      addCardToDiscard(cid) { cb.discardPile.push({ uid: nextUid(), id: cid, upgraded: false }); },
      upgradeRandomHand: upgradeRandomHandCard,
      upgradeEntireCombatDeck() {
        [...cb.hand, ...cb.drawPile, ...cb.discardPile].forEach(c => {
          if (CARDS[c.id] && CARDS[c.id].up) c.upgraded = true;
        });
        AudioSFX.upgrade();
      },
      makeRandomHandZeroCost() {
        const cands = cb.hand.filter(c => getCardCost(c, cb) > 0);
        if (cands.length) cands[Math.floor(Math.random() * cands.length)].combatZero = true;
      },
      channelOrb,
      evokeOrb,
      addOrbSlots(n) { cb.orbSlots = Math.min(6, (cb.orbSlots || 3) + n); },
      triggerDarkOrbs() { cb.orbs.filter(o => o.type === 'dark').forEach(o => triggerOrbPassive(o)); },
      enterStance,
      gainMantra,
      exhaustRandomHand() {
        if (!cb.hand.length) return;
        const idx = Math.floor(Math.random() * cb.hand.length);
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
        triggerDiscardHooks();
      },
      discardAllHand() {
        const snap = cb.hand.splice(0, cb.hand.length);
        for (const card of snap) {
          cb.discardPile.push(card);
          triggerDiscardHooks();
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
        openPicker({
          title,
          subtitle: '请选择 1 张手牌',
          cards: cb.hand,
          minSelect: 1,
          maxSelect: 1,
          onConfirm: (idxs) => { onPick(idxs[0] ?? -1); checkCombatVictory(); emit('picker_done'); }
        });
      },
      pickHandCards(count, title, onPick) {
        if (aliveEnemies().length === 0) return;
        const realN = Math.min(count, cb.hand.length);
        if (realN <= 0) { onPick([]); return; }
        openPicker({
          title,
          subtitle: `请选择 ${realN} 张手牌`,
          cards: cb.hand,
          minSelect: realN,
          maxSelect: realN,
          onConfirm: (idxs) => {
            onPick(idxs.slice().sort((a, b) => b - a));
            checkCombatVictory();
            emit('picker_done');
          }
        });
      },
      pickDiscardCard(title, onPick) {
        if (aliveEnemies().length === 0) return;
        if (!cb.discardPile.length) { onPick(-1); return; }
        openPicker({
          title,
          subtitle: '从弃牌堆中选择 1 张牌回手',
          cards: cb.discardPile,
          minSelect: 1,
          maxSelect: 1,
          onConfirm: (idxs) => { onPick(idxs[0] ?? -1); emit('picker_done'); }
        });
      },
      pickDrawCards(count, title, onPick) {
        if (aliveEnemies().length === 0) return;
        const realN = Math.min(count, cb.drawPile.length);
        if (realN <= 0) { onPick([]); return; }
        openPicker({
          title,
          subtitle: `从抽牌堆中选择最多 ${realN} 张牌入手`,
          cards: cb.drawPile,
          minSelect: 1,
          maxSelect: realN,
          onConfirm: (idxs) => {
            onPick(idxs.slice().sort((a, b) => b - a));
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
        const dmg = calcEnemyIntentDamage(enemy, baseDmg);
        let hpLost = 0;
        if (dmg > 0) {
          let rem = dmg;
          if (cb.block > 0) {
            const abs = Math.min(cb.block, rem);
            cb.block -= abs;
            rem -= abs;
            vfx({ type: 'shield_pulse' });
            if (rem === 0) {
              AudioSFX.blockHit();
              vfx({ type: 'float_player', text: `格挡 ${abs}`, color: '#60a5fa' });
            }
          }
          if (rem > 0) hpLost = loseHpDirect(rem);
        }
        vfx({ type: 'enemy_attack', enemyUid: enemy.uid });
        return hpLost;
      },
      enemyGainBlock(enemy, blk) { enemy.block += blk; vfx({ type: 'float_enemy', enemyUid: enemy.uid, text: `+${blk}🛡`, color: '#60a5fa' }); },
      enemyGainStatus(enemy, k, v) { enemy.status[k] = (enemy.status[k] || 0) + v; vfx({ type: 'float_enemy', enemyUid: enemy.uid, text: `+${v} ${k==='str'?'火力':k}`, color: '#ffe08a' }); },
      enemyHeal(enemy, v) { enemy.hp = Math.min(enemy.maxHp, enemy.hp + v); vfx({ type: 'float_enemy', enemyUid: enemy.uid, text: `+${v}HP`, color: '#4ade80' }); },
      stealGold(enemy, v) { const s = Math.min(state.run.gold, v); state.run.gold -= s; },
      spawnEnemy(tid) {
        if (cb.enemies.filter(e => e.hp > 0).length >= 3) return;
        const tpl = ENEMY_TEMPLATES[tid];
        if (!tpl) return;
        const maxHp = tpl.hp[0] + Math.floor(Math.random() * (tpl.hp[1] - tpl.hp[0] + 1));
        const ne = { uid: nextUid(), tid, name: tpl.name, sprite: tpl.sprite, hp: maxHp, maxHp, block: 0, status: {}, seed: Math.floor(Math.random()*99), intent: null };
        if (tpl.init) tpl.init(ne);
        ne.intent = tpl.nextIntent(ne, cb.turn, makeCombatContext());
        cb.enemies.push(ne);
      }
    };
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

    // Remove from hand and pay energy
    cb.hand.splice(handIndex, 1);
    cb.selectedCardIndex = -1;
    const xVal = isX ? cb.energy : 0;
    cb.energy -= isX ? xVal : cost;
    inst.tempZero = false;

    const u = !!inst.upgraded;
    const isEcho = cb.playerStatus.echoForm > 0 && cb.cardsPlayedTurn === 0;
    const plays = isEcho ? 2 : 1;
    const baseOrigCost = isX ? xVal : ((u && def.up && def.up.cost !== undefined) ? def.up.cost : def.cost);
    const dtPreview = (hasHextech('hx_g_double_trouble') && !cb.doubleTroubleUsed && def.type === 'attack' && !isX && cost <= 1)
      ? previewCardAttackDamage(inst, target || aliveEnemies()[0] || null)
      : null;

    // Pain curse in hand check
    cb.hand.forEach(hc => { if (hc.id === 'cu_pain') loseHpDirect(1); });
    if (cb.phase === 'ended') return true;

    // Execute card effect (1× or 2× for Echo Form!)
    cb.activeCardCost = isX ? xVal : cost;
    cb.activeCardBaseCost = baseOrigCost;
    const ctx = makeCombatContext(target);
    for (let p = 0; p < plays; p++) {
      if (def.fx) def.fx(ctx, u, xVal, inst);
      if (cb.phase === 'ended' || state.picker) break;
    }
    cb.activeCardCost = null;
    cb.activeCardBaseCost = null;
    if (cb.phase === 'ended') return true;

    // Hextech Double Trouble: extra 75% follow-up hit on first 0/1-cost Attack each turn!
    if (dtPreview && dtPreview.total > 0 && aliveEnemies().length > 0) {
      cb.doubleTroubleUsed = true;
      const chaseDmg = Math.max(4, Math.round(dtPreview.total * 0.75));
      if (def.target === 'all') {
        aliveEnemies().forEach(e => dealDirectEnemyDamage(e, chaseDmg, '👯'));
      } else {
        const dtTgt = (target && target.hp > 0) ? target : aliveEnemies()[0];
        if (dtTgt) dealDirectEnemyDamage(dtTgt, chaseDmg, '👯');
      }
      combatLog(`👯 双倍麻烦追加 75% 追击（${chaseDmg} 伤）！`);
    }

    // Track counters & relics
    cb.cardsPlayedTurn += 1;
    cb.cardsPlayedCombat = (cb.cardsPlayedCombat || 0) + 1;
    state.run.stats.cardsPlayed += 1;
    // Hextech card-play hooks
    if (hasHextech('hx_g_class_silent') && !isX && cost === 0 && (cb.silentHxPoisonTurn || 0) < 3) {
      const a = aliveEnemies();
      if (a.length) {
        cb.silentHxPoisonTurn = (cb.silentHxPoisonTurn || 0) + 1;
        applyEnemyDebuff(a[Math.floor(Math.random() * a.length)], 'poison', 1);
      }
    }
    if (hasHextech('hx_p_divine_oracle') && cb.cardsPlayedCombat % 2 === 0) {
      gainMantra(1);
    }
    if (hasHextech('hx_p_urf') && cb.cardsPlayedTurn === 3) {
      const cands = cb.hand.filter(c => getCardCost(c, cb) > 0);
      if (cands.length) {
        const chosen = cands[Math.floor(Math.random() * cands.length)];
        chosen.tempZero = true;
        combatLog(`⚡ 无限火力触发：【${CARDS[chosen.id].name}】本回合费用变为 0！`);
      }
    }
    if (hasHextech('hx_g_axiom') && !cb.axiomUsedTurn && cb.cardsPlayedTurn >= 5) {
      cb.axiomUsedTurn = true;
      cb.energy += 1;
      drawCards(2);
      combatLog('🌀 公理圆弧充能完毕！获得 +1 能量并抽 2 张牌！');
    }
    if (def.type === 'attack') {
      cb.attacksPlayedTurn += 1;
      cb.firstAttackUsed = true;
      const pen = getRelic('pen_nib');
      if (pen) pen.counter = (pen.counter + 1) % 10;
      if (cb.attacksPlayedTurn % 3 === 0) {
        if (hasRelic('shuriken')) cb.playerStatus.str = (cb.playerStatus.str || 0) + 1;
        if (hasRelic('kunai')) cb.playerStatus.dex = (cb.playerStatus.dex || 0) + 1;
        if (hasRelic('ornamental_fan')) gainBlockRaw(4);
      }
    } else if (def.type === 'skill') {
      cb.skillsPlayedTurn += 1;
      if (hasRelic('pilot_luoji')) gainMantra(1);
      if (cb.skillsPlayedTurn % 3 === 0) {
        if (hasRelic('pilot_lia')) gainBlockRaw(6);
        if (hasRelic('letter_opener')) aliveEnemies().forEach(e => dealDirectEnemyDamage(e, 5, '⚡'));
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
    // Mar's Killing Field on 4th card
    if (hasRelic('pilot_mar') && cb.cardsPlayedTurn === 4) {
      cb.playerStatus.str = (cb.playerStatus.str || 0) + 2;
      cb.playerStatus.strDown = (cb.playerStatus.strDown || 0) + 2;
      addTempCardToHand('si_shiv', 1);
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

    // Check victory before Time Eater / Vault
    if (checkCombatVictory()) return true;

    // Vault extra turn?
    if (cb.vaultExtraTurn) {
      cb.vaultExtraTurn = false;
      combatLog('⏭ 跃迁穹顶发动！跳过敌方行动，立刻进入额外回合！');
      endPlayerTurn(true);
      return true;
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
        if (!state.picker) endPlayerTurn(false);
        return true;
      }
    }

    emit('card_played');
    return true;
  }

  function endPlayerTurn(skipEnemies = false) {
    const cb = state.combat;
    if (!cb || cb.phase !== 'player') return;
    state.picker = null;
    cb.selectedCardIndex = -1;
    AudioSFX.turnEnd();

    // Debbie leftover energy -> Random Orb + 4 Block!
    if (hasRelic('pilot_debbie') && cb.energy > 0) {
      const rem = cb.energy;
      const types = ['lightning', 'frost', 'dark'];
      for (let i = 0; i < rem; i++) {
        channelOrb(types[Math.floor(Math.random() * types.length)]);
        gainBlockRaw(4);
      }
      combatLog(`🧬 黛比「质能转化」：${rem} 点剩余能量转化为 ${rem} 枚僚机与 ${rem * 4} 护盾！`);
    }

    // End-of-turn player powers, Hextechs & relics
    if (hasHextech('hx_g_battery') && cb.energy > 0) cb.carryBattery = true;
    if (hasHextech('hx_p_fortress_god')) gainBlockRaw(7);
    if (cb.playerStatus.metallicize > 0) gainBlockRaw(cb.playerStatus.metallicize);
    if (hasRelic('orichalcum') && cb.block === 0) gainBlockRaw(6);
    if (cb.playerStatus.strDown > 0) {
      cb.playerStatus.str = (cb.playerStatus.str || 0) - cb.playerStatus.strDown;
      cb.playerStatus.strDown = 0;
    }
    if (cb.playerStatus.wraithDown > 0) cb.playerStatus.dex = (cb.playerStatus.dex || 0) - cb.playerStatus.wraithDown;
    if (cb.stance === 'divinity') cb.stance = 'none';

    // Trigger all Orb end-of-turn passives
    cb.orbs.forEach(o => triggerOrbPassive(o));
    if (checkCombatVictory()) return;

    // Handle Hand: Burns deal dmg, Ethereal exhausts, Retain / Pyramid keeps, others discard
    const nextHand = [];
    for (const card of cb.hand) {
      const def = CARDS[card.id];
      if (card.id === 'st_burn') loseHpDirect(2);
      if (card.id === 'st_burn_p') loseHpDirect(4);
      if (cb.phase === 'ended') return;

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

    // Decrement player turn-end durations
    ['weak', 'frail', 'vuln', 'intangible'].forEach(k => {
      if (cb.playerStatus[k] > 0) cb.playerStatus[k] -= 1;
    });

    if (skipEnemies) {
      startPlayerTurn();
      return;
    }

    // ---- ENEMY TURN ----
    cb.phase = 'enemy';
    cb.actingEnemyUid = null;
    emit('enemy_turn');

    const ctx = makeCombatContext();
    const enemies = aliveEnemies();
    const delay = isFastMode() ? 95 : 220;

    enemies.forEach((e, idx) => {
      setTimeout(() => {
        if (!state.combat || state.combat.phase === 'ended' || e.hp <= 0) return;
        cb.actingEnemyUid = e.uid;

        // Enemy block resets unless barricade
        if (!e.status.barricade) e.block = 0;

        // Poison ticks at start of enemy turn!
        if (e.status.poison > 0) {
          const pDmg = e.status.poison;
          e.status.poison -= 1;
          combatLog(`☣ ${e.name} 受到 ${pDmg} 点腐蚀伤害！`);
          dealDirectEnemyDamage(e, pDmg, '☣');
          if (e.hp <= 0) {
            cb.actingEnemyUid = null;
            checkCombatVictory();
            emit('enemy_tick');
            return;
          }
        }

        // Execute Enemy Intent
        if (e.intent && e.intent.fn) {
          e.intent.fn(ctx);
        }
        if (!state.combat || state.combat.phase === 'ended') return;

        // Enemy end-of-turn powers
        if (e.status.metallicize > 0) e.block += e.status.metallicize;
        if (e.status.ritual > 0) e.status.str = (e.status.str || 0) + e.status.ritual;
        if (e.status.regen > 0) e.hp = Math.min(e.maxHp, e.hp + e.status.regen);
        if (e.status.strBack > 0) {
          e.status.str = (e.status.str || 0) + e.status.strBack;
          e.status.strBack = 0;
        }
        ['weak', 'vuln', 'intangible'].forEach(k => {
          if (e.status[k] > 0) e.status[k] -= 1;
        });

        emit('enemy_tick');
      }, delay * (idx + 1));
    });

    setTimeout(() => {
      if (!state.combat || state.combat.phase === 'ended') return;
      cb.actingEnemyUid = null;
      if (checkCombatVictory()) return;
      startPlayerTurn();
    }, delay * (enemies.length + 1) + (isFastMode() ? 60 : 120));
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
      persistRun();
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
    emit('potion');
  }

  function checkCombatVictory() {
    const cb = state.combat;
    if (!cb || cb.phase === 'ended') return false;
    if (aliveEnemies().length > 0) return false;

    cb.phase = 'ended';
    const run = state.run;
    run.stats.combatsWon += 1;
    PlatformSDK.unlockAchievement('first_blood');

    // End-of-combat healing relics & Hextechs
    if (hasRelic('pilot_roy')) run.hp = Math.min(run.maxHp, run.hp + 6);
    if (hasRelic('meat_on_bone') && run.hp <= run.maxHp * 0.5) run.hp = Math.min(run.maxHp, run.hp + 12);
    const cel1 = getHextech('hx_s_celestial1');
    if (cel1) {
      const healAmt = cb.enemies.length * 3;
      const before = run.hp;
      run.hp = Math.min(run.maxHp, run.hp + healAmt);
      const overflow = healAmt - (run.hp - before);
      if (overflow > 0) cel1.overflowBlock = Math.min(12, (cel1.overflowBlock || 0) + overflow);
    }

    // Rewards
    const baseGold = cb.kind === 'boss' ? 100 : cb.kind === 'elite' ? 42 : 20;
    const rawGold = baseGold + Math.floor(Math.random() * 14);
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
      if (run.act === 1) PlatformSDK.unlockAchievement('act1_clear');
      if (run.act === 2) PlatformSDK.unlockAchievement('act2_clear');
      if (run.act >= 3 && !run.endless) {
        // ACT 3 VICTORY!!
        AudioSFX.victory();
        finishRun(true);
        return true;
      }
    }

    if (run.floor >= 35) PlatformSDK.unlockAchievement('ascension_master');

    const potionDrop = (!hasRelic('boss_sozu') && Math.random() < (cb.kind === 'elite' ? 0.65 : 0.40))
      ? Object.keys(POTIONS)[Math.floor(Math.random() * Object.keys(POTIONS).length)]
      : null;

    const rewardCardCnt = hasHextech('hx_g_golden_ticket') ? 4 : 3;
    state.reward = {
      kind: cb.kind,
      gold: finalGold,
      goldClaimed: false,
      cards: rollCardChoices(rewardCardCnt, cb.kind === 'boss'),
      cardClaimed: false,
      relics: relicDrops,
      potionId: potionDrop,
      potionClaimed: false,
      isBossTransition: cb.kind === 'boss',
    };
    state.combat = null;
    state.screen = 'reward';
    AudioSFX.victory();
    persistRun();
    emit('combat_win');
    return true;
  }

  // =========================================================================
  // REWARDS, BOSS RELICS, SHOP, REST, CHEST, EVENTS
  // =========================================================================
  function claimRewardGold() {
    if (!state.reward || state.reward.goldClaimed) return;
    state.reward.goldClaimed = true;
    gainGold(state.reward.gold);
    persistRun();
    emit('reward');
  }

  function claimRewardCard(idx) {
    if (!state.reward || state.reward.cardClaimed) return;
    const c = state.reward.cards[idx];
    if (!c) return;
    state.reward.cardClaimed = true;
    state.reward.cardSkipped = false;
    if (hasHextech('hx_p_level_up') && CARDS[c.id] && CARDS[c.id].up) c.upgraded = true;
    state.run.deck.push(c);
    AudioSFX.upgrade();
    persistRun();
    emit('reward');
  }

  function skipRewardCard() {
    if (!state.reward || state.reward.cardClaimed) return;
    state.reward.cardClaimed = true;
    state.reward.cardSkipped = true;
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
    AudioSFX.click();
    persistRun();
    emit('reward');
  }

  function finishRewardScreen() {
    if (!state.reward) { state.screen = 'map'; emit('map'); return; }
    if (!state.reward.goldClaimed && state.reward.gold > 0) claimRewardGold();
    const isBoss = state.reward.isBossTransition;
    state.reward = null;

    if (isBoss) {
      // Offer 3 Boss Relics!
      const owned = new Set(state.run.relics.map(r => r.id));
      const pool = shuffle(Object.values(RELICS).filter(r => r.tier === 'boss' && !owned.has(r.id)));
      state.bossRelicChoices = pool.slice(0, 3);
      state.screen = 'boss_relic';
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
    advanceToNextAct();
  }

  function advanceToNextAct() {
    const run = state.run;
    run.act += 1;
    // Post-boss heal (full at A0-3, 75% missing HP at A4+)
    if (run.ascension >= 4) {
      run.hp = Math.min(run.maxHp, run.hp + Math.round((run.maxHp - run.hp) * 0.75));
    } else {
      run.hp = run.maxHp;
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

  function enterEndlessSpire() {
    if (!state.run) return;
    state.run.endless = true;
    state.runResult = null;
    // Offer boss relics then start Act 4!
    const owned = new Set(state.run.relics.map(r => r.id));
    const pool = shuffle(Object.values(RELICS).filter(r => r.tier === 'boss' && !owned.has(r.id)));
    if (pool.length) {
      state.bossRelicChoices = pool.slice(0, 3);
      state.screen = 'boss_relic';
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
    if (hasHextech('hx_g_golden_ticket') && paid > 0 && Math.random() < 0.5) {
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
    const shopRelics = relicPool.map(r => ({
      relic: r,
      price: Math.round((r.tier === 'rare' ? 225 : r.tier === 'uncommon' ? 165 : 125) * disc),
      sold: false,
    }));
    const potPool = shuffle(Object.keys(POTIONS)).slice(0, 3);
    const shopPotions = potPool.map(id => ({
      potionId: id,
      price: Math.round(45 * disc),
      sold: false,
    }));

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
    openPicker({
      title: '黑市卡牌移除服务',
      subtitle: `选择 1 张卡牌永久从牌库中移除（精简牌库核心策略！）`,
      cards: state.run.deck,
      minSelect: 1,
      maxSelect: 1,
      allowCancel: true,
      onConfirm: (idxs) => {
        if (idxs.length) {
          state.run.gold -= state.shop.removePrice;
          state.run.shopRemovals += 1;
          state.shop.removedHere = true;
          removeCardFromDeck(state.run.deck[idxs[0]].uid);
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
    const g = 35 + Math.floor(Math.random() * 35);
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
        allowCancel: !!(opt.goldCost || opt.hpCost),
        showUpgradePreview: true,
        onConfirm: (idxs) => {
          if (idxs.length) {
            if (opt.goldCost) state.run.gold = Math.max(0, state.run.gold - opt.goldCost);
            if (opt.hpCost) damageOutCombat(opt.hpCost);
            cands[idxs[0]].upgraded = true;
            AudioSFX.upgrade();
            const prefix = opt.hpCost ? `失去 ${opt.hpCost} HP，` : opt.goldCost ? `花费 ${opt.goldCost} 星币，` : '';
            ev.resolvedText = `${prefix}已将【${CARDS[cands[idxs[0]].id].name}+】强化完成！`;
          } else {
            ev.resolvedText = '放弃了强化。';
          }
          persistRun();
          emit('event');
        }
      });
      return;
    }
    if (opt.action === 'duplicate') {
      const costHint = opt.hpCost ? `（失去 ${opt.hpCost} HP）` : opt.goldCost ? `（花费 ${opt.goldCost} 星币）` : '';
      openPicker({
        title: '量子镜像：复制卡牌',
        subtitle: `选择 1 张卡牌加入精确副本${costHint}`,
        cards: state.run.deck,
        minSelect: 1,
        maxSelect: 1,
        allowCancel: !!(opt.goldCost || opt.hpCost),
        onConfirm: (idxs) => {
          if (idxs.length) {
            if (opt.goldCost) state.run.gold = Math.max(0, state.run.gold - opt.goldCost);
            if (opt.hpCost) damageOutCombat(opt.hpCost);
            const orig = state.run.deck[idxs[0]];
            state.run.deck.push({ uid: nextUid(), id: orig.id, upgraded: orig.upgraded });
            AudioSFX.power();
            const prefix = opt.hpCost ? `承受 ${opt.hpCost} HP 量子过载，` : opt.goldCost ? `花费 ${opt.goldCost} 星币，` : '';
            ev.resolvedText = `${prefix}已成功复制【${CARDS[orig.id].name}${orig.upgraded ? '+' : ''}】！`;
          } else {
            ev.resolvedText = '取消了复制。';
          }
          persistRun();
          emit('event');
        }
      });
      return;
    }
    if (opt.action === 'remove') {
      openPicker({
        title: '量子分解：移除卡牌',
        subtitle: opt.goldCost ? `选择 1 张卡牌永久移除（花费 ${opt.goldCost} 星币）` : opt.hpCost ? `选择 1 张卡牌永久移除（失去 ${opt.hpCost} HP）` : '选择 1 张卡牌永久移除',
        cards: state.run.deck,
        minSelect: 1,
        maxSelect: 1,
        allowCancel: !!(opt.goldCost || opt.hpCost),
        onConfirm: (idxs) => {
          if (idxs.length) {
            if (opt.goldCost) state.run.gold = Math.max(0, state.run.gold - opt.goldCost);
            if (opt.hpCost) damageOutCombat(opt.hpCost);
            const orig = state.run.deck[idxs[0]];
            removeCardFromDeck(orig.uid);
            AudioSFX.click();
            const prefix = opt.hpCost ? `承受 ${opt.hpCost} HP 损耗，` : opt.goldCost ? `支付 ${opt.goldCost} 星币，` : '';
            ev.resolvedText = `${prefix}已彻底净化【${CARDS[orig.id].name}】！`;
          } else {
            ev.resolvedText = '取消了移除。';
          }
          persistRun();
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
    state.picker = { ...cfg, selected: [] };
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
    const run = state.run;
    if (!run) return;
    if (state.combat) state.combat.phase = 'ended';
    run.elapsedMs = Date.now() - run.startTime;
    const { total, breakdown, elapsedSec } = calculateScore(run, won);

    if (won) {
      PlatformSDK.unlockAchievement('spire_victor');
      if (run.deck.length <= 12) PlatformSDK.unlockAchievement('minimalist');
      if (elapsedSec <= 600) PlatformSDK.unlockAchievement('speed_climber');
      if (run.ascension >= 1) PlatformSDK.unlockAchievement('ascension_master');
    } else {
      AudioSFX.defeat();
    }

    const rec = {
      score: total,
      floor: run.floor,
      ascension: run.ascension,
      won,
      endless: run.endless,
      elapsedMs: run.elapsedMs,
      pilotId: run.pilotId,
      pilotName: run.pilotName,
      classId: run.classId,
      deckSize: run.deck.length,
      date: Date.now(),
    };
    PlatformSDK.recordFinishedRun(rec);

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
    playCard,
    selectHandCard(idx) {
      if (!state.combat || state.combat.phase !== 'player') return;
      state.combat.selectedCardIndex = (state.combat.selectedCardIndex === idx) ? -1 : idx;
      AudioSFX.click();
      emit('select_card');
    },
    endPlayerTurn: () => endPlayerTurn(false),
    usePotion,
    discardPotion,
    claimRewardGold,
    claimRewardCard,
    skipRewardCard,
    claimRewardPotion,
    finishRewardScreen,
    pickBossRelic,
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
