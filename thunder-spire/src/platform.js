// Qingzhou Chuangyou Platform Integration: Multi-Leaderboard, Cloud Save, Achievements
const PlatformSDK = (() => {
  const LOCAL_KEY = 'thunder_spire_save_v1';
  const ACHIEVEMENT_DEFS = [
    { key: 'first_blood', title: '星海首胜', desc: '首次击败雷霆尖塔的敌方编队', tier: 'bronze', icon: 'crosshair' },
    { key: 'elite_hunter', title: '精英猎手', desc: '击溃精英守卫并缴获星核遗物', tier: 'bronze', icon: 'target' },
    { key: 'act1_clear', title: '突破外环星港', desc: '击败第 1 幕首领，进入绯红要塞', tier: 'bronze', icon: 'rocket' },
    { key: 'act2_clear', title: '攻克绯红要塞', desc: '击败第 2 幕首领，直抵终焉尖塔', tier: 'silver', icon: 'flame' },
    { key: 'spire_victor', title: '尖塔征服者', desc: '击败第 3 幕终焉首领，征服雷霆尖塔！', tier: 'gold', icon: 'trophy' },
    { key: 'perfect_boss', title: '零损王牌', desc: '无伤击败任意一幕的首领（未损失生命）', tier: 'gold', icon: 'shield' },
    { key: 'block_fortress', title: '绝对壁垒', desc: '单回合内累计获得 50 点及以上护盾', tier: 'silver', icon: 'shield' },
    { key: 'overkill_strike', title: '歼星重击', desc: '单次攻击造成 60 点及以上超高伤害', tier: 'silver', icon: 'zap' },
    { key: 'poison_master', title: '天蝎蚀星', desc: '令单个敌人叠加 30 层及以上腐蚀', tier: 'silver', icon: 'skull' },
    { key: 'orb_architect', title: '矩阵架构师', desc: '单场战斗累计激发 8 次及以上僚机充能球', tier: 'silver', icon: 'sparkles' },
    { key: 'swordholder_divinity', title: '执剑威慑时刻', desc: '进入「执剑神性」姿态并单回合打出 80+ 伤害', tier: 'gold', icon: 'crown' },
    { key: 'minimalist', title: '极简构筑师', desc: '以 12 张或更少卡牌通关第 3 幕', tier: 'platinum', icon: 'gem' },
    { key: 'relic_hoarder', title: '星核收藏家', desc: '单局同时持有 10 件及以上星核遗物', tier: 'silver', icon: 'award' },
    { key: 'speed_climber', title: '极速破塔', desc: '在 10 分钟（600 秒）内通关全部 3 幕', tier: 'gold', icon: 'timer' },
    { key: 'multi_pilot_ace', title: '全能舰队统帅', desc: '使用至少 3 名不同流派的驾驶员完成通关', tier: 'gold', icon: 'medal' },
    { key: 'ascension_master', title: '星穹登神者', desc: '通关进阶模式（A1+）或闯入无尽星渊第 35 层', tier: 'platinum', icon: 'crown' },
    { key: 'hextech_awakening', title: '海克斯觉醒', desc: '在海克斯科技模式中单局集齐 3 枚海克斯强化', tier: 'silver', icon: 'zap' },
    { key: 'prismatic_overlord', title: '棱彩超频主宰', desc: '携带棱彩海克斯击败至少 1 名位面首领', tier: 'gold', icon: 'sparkles' },
    { key: 'spire_heart_slayer', title: '终焉核粉碎者', desc: '击败第 4 幕隐藏终极首领「星海终焉核」，达成真结局！', tier: 'platinum', icon: 'crown' },
    { key: 'daily_challenger', title: '每日星海先锋', desc: '完成一次每日固定种子挑战并结算成绩', tier: 'silver', icon: 'calendar' },
  ];

  const BOARD_DEFS = [
    { key: 'default', title: '星海积分总榜', scoreMode: 'high_score', scoreUnit: '分', resetPeriod: 'none', desc: '按杀戮尖塔复合积分排行' },
    { key: 'ascension', title: '进阶攀登榜', scoreMode: 'high_score', scoreUnit: '阶', resetPeriod: 'none', desc: '按最高通关进阶等级排行（同阶按积分决胜）' },
    { key: 'speedrun', title: '极速通关榜', scoreMode: 'low_time', scoreUnit: '秒', resetPeriod: 'none', desc: '通关 3 幕最短用时竞速排行' },
    { key: 'endless', title: '无尽星渊榜', scoreMode: 'high_score', scoreUnit: '层', resetPeriod: 'none', desc: '无尽模式最高突破层数排行' },
    { key: 'daily', title: '今日巅峰榜', scoreMode: 'high_score', scoreUnit: '分', resetPeriod: 'daily', desc: '每日北京时间 0 点重置的当日最高分' },
  ];

  function defaultMeta() {
    return {
      version: 1,
      bestScore: 0,
      bestFloor: 0,
      bestAscension: 0,
      maxAscUnlocked: 0,
      bestSpeedSec: 0,
      totalRuns: 0,
      totalWins: 0,
      clearedPilots: {},   // pilotId -> maxAscensionCleared + 1
      clearedClasses: {},  // classId -> true
      achievements: {},    // key -> timestamp
      recentRuns: [],      // last 12 runs
      activeRun: null,     // mid-run snapshot
      updatedAt: 0,
    };
  }

  let meta = defaultMeta();
  let toastQueue = [];
  let toastBusy = false;

  function mergeMeta(localD, cloudD) {
    const a = localD || defaultMeta();
    const b = cloudD || defaultMeta();
    const out = defaultMeta();
    out.bestScore = Math.max(a.bestScore || 0, b.bestScore || 0);
    out.bestFloor = Math.max(a.bestFloor || 0, b.bestFloor || 0);
    out.bestAscension = Math.max(a.bestAscension || 0, b.bestAscension || 0);
    out.maxAscUnlocked = Math.max(a.maxAscUnlocked || 0, b.maxAscUnlocked || 0);
    const sa = a.bestSpeedSec || 0, sb = b.bestSpeedSec || 0;
    out.bestSpeedSec = (sa && sb) ? Math.min(sa, sb) : (sa || sb);
    out.totalRuns = Math.max(a.totalRuns || 0, b.totalRuns || 0);
    out.totalWins = Math.max(a.totalWins || 0, b.totalWins || 0);
    out.clearedPilots = { ...(b.clearedPilots || {}), ...(a.clearedPilots || {}) };
    for (const k of Object.keys(b.clearedPilots || {})) {
      out.clearedPilots[k] = Math.max(out.clearedPilots[k] || 0, b.clearedPilots[k] || 0);
    }
    out.clearedClasses = { ...(b.clearedClasses || {}), ...(a.clearedClasses || {}) };
    out.achievements = { ...(b.achievements || {}), ...(a.achievements || {}) };
    // Keep newer activeRun by timestamp
    const atA = a.activeRun?.savedAt || 0;
    const atB = b.activeRun?.savedAt || 0;
    out.activeRun = atA >= atB ? a.activeRun : b.activeRun;
    if ((a.updatedAt || 0) > (b.updatedAt || 0) && a.activeRun === null && (a.updatedAt || 0) > atB) {
      out.activeRun = null;
    }
    out.recentRuns = (a.recentRuns || []).length >= (b.recentRuns || []).length ? (a.recentRuns || []) : (b.recentRuns || []);
    out.updatedAt = Math.max(a.updatedAt || 0, b.updatedAt || 0, Date.now());
    return out;
  }

  function saveLocal() {
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(meta));
    } catch (e) {}
  }

  function loadLocal() {
    try {
      const raw = localStorage.getItem(LOCAL_KEY);
      if (raw) return mergeMeta(JSON.parse(raw), defaultMeta());
    } catch (e) {}
    return defaultMeta();
  }

  async function init(onExternalReload) {
    meta = loadLocal();
    if (window.qzCloudSave && typeof window.qzCloudSave.load === 'function') {
      try {
        const res = await window.qzCloudSave.load('default');
        if (res && res.ok && res.exists && res.data) {
          meta = mergeMeta(meta, res.data);
          saveLocal();
        }
      } catch (e) {}
      if (typeof window.qzCloudSave.onExternalUpdate === 'function') {
        try {
          window.qzCloudSave.onExternalUpdate(async () => {
            try {
              const res = await window.qzCloudSave.load('default');
              if (res && res.ok && res.exists && res.data) {
                meta = mergeMeta(meta, res.data);
                saveLocal();
                if (onExternalReload) onExternalReload(meta);
              }
            } catch (e) {}
          });
        } catch (e) {}
      }
    }
    return meta;
  }

  function scheduleCloudSave(summaryText) {
    meta.updatedAt = Date.now();
    saveLocal();
    if (window.qzCloudSave && typeof window.qzCloudSave.scheduleSave === 'function') {
      try {
        window.qzCloudSave.scheduleSave(() => meta, {
          slot: 'default',
          delayMs: 350,
          summary: summaryText || `最高${meta.bestScore}分 · 通关${meta.totalWins}次 · A${meta.maxAscUnlocked}`,
          onConflict: (localData, cloudData) => mergeMeta(localData, cloudData),
        });
      } catch (e) {}
    }
  }

  function showAchievementToast(def) {
    toastQueue.push(def);
    drainToasts();
  }

  function drainToasts() {
    if (toastBusy || !toastQueue.length) return;
    const host = document.getElementById('ach-toast-host');
    if (!host) return;
    toastBusy = true;
    const def = toastQueue.shift();
    const el = document.createElement('div');
    el.className = `ach-toast tier-${def.tier}`;
    el.innerHTML = `
      <div class="ach-toast-badge">${def.tier === 'platinum' ? '💎' : def.tier === 'gold' ? '🏆' : def.tier === 'silver' ? '🥈' : '🥉'}</div>
      <div class="ach-toast-body">
        <div class="ach-toast-tag">成就解锁 · ${def.tier.toUpperCase()}</div>
        <div class="ach-toast-title">${def.title}</div>
        <div class="ach-toast-desc">${def.desc}</div>
      </div>`;
    host.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => {
        el.remove();
        toastBusy = false;
        drainToasts();
      }, 320);
    }, 3000);
  }

  function unlockAchievement(key) {
    const def = ACHIEVEMENT_DEFS.find(a => a.key === key);
    if (!def) return false;
    const isNew = !meta.achievements[key];
    if (isNew) {
      meta.achievements[key] = Date.now();
      saveLocal();
      showAchievementToast(def);
      scheduleCloudSave();
    }
    try {
      window.parent.postMessage({ type: 'QINGZHOU_UNLOCK_ACHIEVEMENT', key }, '*');
    } catch (e) {}
    return isNew;
  }

  async function submitRunResults({ score, floor, ascension, won, elapsedMs, pilotName, pilotId, deckSize, endless, isDaily, dailyDate, dailyMutatorName, heartCleared }) {
    const tagExtra = heartCleared ? ' · 真结局' : isDaily ? ` · 每日(${dailyDate || ''})` : '';
    const summaryMain = `${pilotName} · ${won ? '通关' : '第' + floor + '层'} · A${ascension}${tagExtra}`;
    // 1. Backward-compatible main board submission
    try {
      window.parent.postMessage({
        type: 'QINGZHOU_SUBMIT_SCORE',
        score: Math.round(score),
        summary: summaryMain,
      }, '*');
    } catch (e) {}

    // 2. Multi-board SDK submissions
    const lb = window.qzLeaderboard;
    if (lb && typeof lb.submit === 'function') {
      const tasks = [];
      tasks.push(lb.submit({
        boardKey: 'default',
        score: Math.round(score),
        secondaryScore: floor,
        summary: summaryMain,
        meta: { pilotId, pilotName, ascension, floor, won, deckSize },
        boardTitle: '星海积分总榜',
        scoreMode: 'high_score',
        scoreUnit: '分',
        resetPeriod: 'none',
      }).catch(() => {}));

      tasks.push(lb.submit({
        boardKey: 'daily',
        score: Math.round(score),
        secondaryScore: floor,
        summary: isDaily ? `[每日挑战] ${pilotName} · ${dailyMutatorName || ''} · ${won ? '通关' : '第' + floor + '层'}` : summaryMain,
        meta: { pilotId, pilotName, ascension, floor, isDaily: !!isDaily, dailyDate: dailyDate || null, heartCleared: !!heartCleared },
        boardTitle: '今日巅峰榜',
        scoreMode: 'high_score',
        scoreUnit: '分',
        resetPeriod: 'daily',
      }).catch(() => {}));

      if (won) {
        tasks.push(lb.submit({
          boardKey: 'ascension',
          score: ascension,
          secondaryScore: Math.round(score),
          summary: `A${ascension} · ${pilotName} · ${Math.round(score)}分`,
          meta: { pilotId, pilotName, score: Math.round(score) },
          boardTitle: '进阶攀登榜',
          scoreMode: 'high_score',
          scoreUnit: '阶',
          resetPeriod: 'none',
        }).catch(() => {}));

        if (!endless && !heartCleared && elapsedMs > 5000) {
          tasks.push(lb.submit({
            boardKey: 'speedrun',
            durationMs: Math.round(elapsedMs),
            score: Math.round(elapsedMs / 1000),
            summary: `${pilotName} · A${ascension} · ${Math.round(elapsedMs / 1000)}秒`,
            meta: { pilotId, pilotName, ascension, score: Math.round(score) },
            boardTitle: '极速通关榜',
            scoreMode: 'low_time',
            scoreUnit: '秒',
            resetPeriod: 'none',
          }).catch(() => {}));
        }
      }

      if (endless || floor > 30) {
        tasks.push(lb.submit({
          boardKey: 'endless',
          score: floor,
          secondaryScore: Math.round(score),
          summary: `第${floor}层 · ${pilotName} · ${Math.round(score)}分`,
          meta: { pilotId, pilotName, ascension, score: Math.round(score) },
          boardTitle: '无尽星渊榜',
          scoreMode: 'high_score',
          scoreUnit: '层',
          resetPeriod: 'none',
        }).catch(() => {}));
      }
      await Promise.allSettled(tasks);
    }
  }

  async function fetchLeaderboard(boardKey) {
    if (window.qzLeaderboard && typeof window.qzLeaderboard.get === 'function') {
      try {
        const res = await window.qzLeaderboard.get(boardKey, { limit: 30 });
        if (res && (res.records || res.items || res.ok)) {
          return { online: true, data: res };
        }
      } catch (e) {}
    }
    return { online: false, data: null };
  }

  return {
    ACHIEVEMENT_DEFS,
    BOARD_DEFS,
    getMeta() { return meta; },
    init,
    scheduleCloudSave,
    unlockAchievement,
    submitRunResults,
    fetchLeaderboard,
    saveActiveRun(runSnapshot) {
      meta.activeRun = runSnapshot ? { ...JSON.parse(JSON.stringify(runSnapshot)), savedAt: Date.now() } : null;
      scheduleCloudSave(runSnapshot ? `${runSnapshot.pilotName} · 第${runSnapshot.floor}层 · HP ${runSnapshot.hp}/${runSnapshot.maxHp}` : undefined);
    },
    recordFinishedRun(rec) {
      const recent = meta.recentRuns || [];
      const existingIdx = rec.runId ? recent.findIndex(r => r && r.runId === rec.runId) : -1;
      const alreadyRecorded = existingIdx >= 0 || !!rec.alreadyRecorded;
      const prevWon = existingIdx >= 0 ? !!recent[existingIdx].won : !!rec.alreadyRecordedWon;
      if (!alreadyRecorded) {
        meta.totalRuns = (meta.totalRuns || 0) + 1;
      }
      if (rec.score > (meta.bestScore || 0)) meta.bestScore = rec.score;
      if (rec.floor > (meta.bestFloor || 0)) meta.bestFloor = rec.floor;
      if (rec.won) {
        if (!prevWon) {
          meta.totalWins = (meta.totalWins || 0) + 1;
        }
        if (rec.ascension >= (meta.maxAscUnlocked || 0) && meta.maxAscUnlocked < 10) {
          meta.maxAscUnlocked = rec.ascension + 1;
        }
        if (rec.ascension > (meta.bestAscension || 0)) meta.bestAscension = rec.ascension;
        const sec = Math.round((rec.elapsedMs || 0) / 1000);
        if (!rec.endless && !rec.heartCleared && sec > 0 && (!meta.bestSpeedSec || sec < meta.bestSpeedSec)) meta.bestSpeedSec = sec;
        meta.clearedPilots[rec.pilotId] = Math.max(meta.clearedPilots[rec.pilotId] || 0, rec.ascension + 1);
        meta.clearedClasses[rec.classId] = true;
      }
      const cleanRec = { ...rec };
      delete cleanRec.alreadyRecorded;
      delete cleanRec.alreadyRecordedWon;
      let nextRec = cleanRec;
      if (existingIdx >= 0) {
        const prev = recent[existingIdx];
        nextRec = {
          ...prev,
          ...cleanRec,
          won: !!(prev.won || cleanRec.won),
          heartCleared: !!(prev.heartCleared || cleanRec.heartCleared),
          score: Math.max(prev.score || 0, cleanRec.score || 0),
          floor: Math.max(prev.floor || 0, cleanRec.floor || 0),
        };
        recent.splice(existingIdx, 1);
      }
      meta.recentRuns = [nextRec, ...recent].slice(0, 12);
      meta.activeRun = null;
      scheduleCloudSave();
    }
  };
})();
