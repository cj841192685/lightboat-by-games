// ==================== QINGZHOU PLATFORM BRIDGE (CLOUD SAVE + 3 LEADERBOARDS + ACHIEVEMENTS) ====================
import { ACHIEVEMENTS, getBeijingDateStr } from './data_stages.js';

const LOCAL_PROFILE_KEY = 'thunder_pvz_profile_v1';
const LOCAL_ENDLESS_KEY = 'thunder_pvz_endless_run_v1';
const EARLIER_EPOCH_CAP = 2147483647; // Year 2038 signed int32 max -> strictly higher for earlier timestamp!

export function assetUrl(path) {
  if (!path) return '';
  if (typeof window !== 'undefined' && typeof window.qzAsset === 'function') {
    const rel = path.replace(/^\.\/assets\//, '').replace(/^assets\//, '');
    try {
      const mapped = window.qzAsset(rel);
      if (mapped) return mapped;
    } catch (_) {}
  }
  return path;
}

class QingzhouPlatform {
  constructor() {
    this.profile = this.defaultProfile();
    this.cloudReady = false;
    this.onAchievementToast = null;
    this.onSyncStatus = null;
    this.reqSeq = 1;
    this.pending = new Map();

    window.addEventListener('message', (ev) => {
      const msg = ev.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.requestId && this.pending.has(msg.requestId)) {
        const resolve = this.pending.get(msg.requestId);
        this.pending.delete(msg.requestId);
        resolve(msg);
      }
    });
  }

  defaultProfile() {
    return {
      maxStageCleared: 0,       // 0..100
      maxStageReachedAt: 0,     // ms timestamp when player FIRST reached maxStageCleared
      stageStars: {},           // { "1": 3, "2": 2, ... }
      bestEndlessWave: 0,       // highest endless wave cleared
      bestEndlessAt: 0,         // ms timestamp when player FIRST reached bestEndlessWave
      dailyRecords: {},         // { "2026-12-25": { score, won, clearSec, mowersLeft } }
      savedDeck: ['p06', 'p01', 'p02', 'p07', 'p08', 'p03', 'p05', 'm00'],
      savedSkills: ['blackhole', 'railgun'],
      autoMagnet: true,
      tutorialSeen: false,
      totalKills: 0,
      totalBattles: 0,
      unlockedAchievements: [],
      updatedAt: Date.now(),
    };
  }

  mergeProfiles(local, cloud) {
    const base = this.defaultProfile();
    if (!cloud || typeof cloud !== 'object') return { ...base, ...local };
    if (!local || typeof local !== 'object') return { ...base, ...cloud };

    // Campaign progress: higher stage wins; identical stage keeps EARLIER timestamp!
    let maxStage = local.maxStageCleared || 0;
    let maxStageAt = local.maxStageReachedAt || 0;
    if ((cloud.maxStageCleared || 0) > maxStage) {
      maxStage = cloud.maxStageCleared;
      maxStageAt = cloud.maxStageReachedAt || Date.now();
    } else if ((cloud.maxStageCleared || 0) === maxStage && maxStage > 0) {
      maxStageAt = Math.min(maxStageAt || Date.now(), cloud.maxStageReachedAt || Date.now());
    }

    // Endless progress: higher wave wins; identical wave keeps EARLIER timestamp!
    let bestWave = local.bestEndlessWave || 0;
    let bestWaveAt = local.bestEndlessAt || 0;
    if ((cloud.bestEndlessWave || 0) > bestWave) {
      bestWave = cloud.bestEndlessWave;
      bestWaveAt = cloud.bestEndlessAt || Date.now();
    } else if ((cloud.bestEndlessWave || 0) === bestWave && bestWave > 0) {
      bestWaveAt = Math.min(bestWaveAt || Date.now(), cloud.bestEndlessAt || Date.now());
    }

    // Merge stars (take max per stage)
    const stars = { ...(cloud.stageStars || {}) };
    for (const [k, v] of Object.entries(local.stageStars || {})) {
      stars[k] = Math.max(stars[k] || 0, v || 0);
    }

    // Merge daily records (keep higher score per date, keep last 14 days to stay tiny)
    const daily = { ...(cloud.dailyRecords || {}) };
    for (const [d, rec] of Object.entries(local.dailyRecords || {})) {
      if (!daily[d] || (rec.score || 0) > (daily[d].score || 0)) {
        daily[d] = rec;
      }
    }
    const recentDates = Object.keys(daily).sort().slice(-14);
    const trimmedDaily = {};
    recentDates.forEach(d => { trimmedDaily[d] = daily[d]; });

    const ach = Array.from(new Set([
      ...(local.unlockedAchievements || []),
      ...(cloud.unlockedAchievements || []),
    ]));

    const preferLocal = (local.updatedAt || 0) >= (cloud.updatedAt || 0);
    return {
      ...base,
      ...cloud,
      ...local,
      maxStageCleared: maxStage,
      maxStageReachedAt: maxStageAt,
      stageStars: stars,
      bestEndlessWave: bestWave,
      bestEndlessAt: bestWaveAt,
      dailyRecords: trimmedDaily,
      totalKills: Math.max(local.totalKills || 0, cloud.totalKills || 0),
      totalBattles: Math.max(local.totalBattles || 0, cloud.totalBattles || 0),
      tutorialSeen: Boolean(local.tutorialSeen || cloud.tutorialSeen),
      unlockedAchievements: ach,
      autoMagnet: preferLocal
        ? (local.autoMagnet !== undefined ? local.autoMagnet : (cloud.autoMagnet !== undefined ? cloud.autoMagnet : base.autoMagnet))
        : (cloud.autoMagnet !== undefined ? cloud.autoMagnet : (local.autoMagnet !== undefined ? local.autoMagnet : base.autoMagnet)),
      savedDeck: preferLocal
        ? (local.savedDeck || cloud.savedDeck || base.savedDeck)
        : (cloud.savedDeck || local.savedDeck || base.savedDeck),
      savedSkills: preferLocal
        ? (local.savedSkills || cloud.savedSkills || base.savedSkills)
        : (cloud.savedSkills || local.savedSkills || base.savedSkills),
      updatedAt: Date.now(),
    };
  }

  loadLocal() {
    try {
      const raw = localStorage.getItem(LOCAL_PROFILE_KEY);
      if (raw) {
        this.profile = { ...this.defaultProfile(), ...JSON.parse(raw) };
      }
    } catch (_) {}
  }

  saveLocal() {
    try {
      this.profile.updatedAt = Date.now();
      localStorage.setItem(LOCAL_PROFILE_KEY, JSON.stringify(this.profile));
    } catch (_) {}
  }

  postRequest(payload, timeoutMs = 2200) {
    const requestId = `qz-${this.reqSeq++}-${Date.now()}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (this.pending.has(requestId)) {
          this.pending.delete(requestId);
          resolve({ ok: false, error: 'timeout' });
        }
      }, timeoutMs);
      this.pending.set(requestId, (resp) => {
        clearTimeout(timer);
        resolve(resp);
      });
      try {
        window.parent.postMessage({ ...payload, requestId }, '*');
      } catch (_) {
        clearTimeout(timer);
        this.pending.delete(requestId);
        resolve({ ok: false, error: 'post_failed' });
      }
    });
  }

  async initCloud() {
    this.loadLocal();
    const sdk = typeof window !== 'undefined' ? window.qzCloudSave : null;
    try {
      let res = null;
      if (sdk && typeof sdk.load === 'function') {
        res = await sdk.load('default');
      } else {
        res = await this.postRequest({ type: 'QINGZHOU_LOAD_PROGRESS', slot: 'default' }, 1800);
      }
      if (res && res.ok !== false && res.exists && res.data) {
        this.profile = this.mergeProfiles(this.profile, res.data);
        this.saveLocal();
        this.cloudReady = true;
      } else if (res && res.ok !== false) {
        this.cloudReady = true;
      }
      if (sdk && typeof sdk.onExternalUpdate === 'function') {
        sdk.onExternalUpdate(async (ev) => {
          if (ev && ev.slot === 'default') {
            const fresh = await sdk.load('default').catch(() => null);
            if (fresh && fresh.exists && fresh.data) {
              this.profile = this.mergeProfiles(this.profile, fresh.data);
              this.saveLocal();
            }
          }
        });
      }
    } catch (_) {}
    if (this.onSyncStatus) this.onSyncStatus(this.cloudReady);
    return this.profile;
  }

  buildSummary() {
    const p = this.profile;
    return `闯关 ${p.maxStageCleared}/100 · 无尽 ${p.bestEndlessWave}波`;
  }

  saveProfile(immediate = false) {
    this.saveLocal();
    const sdk = typeof window !== 'undefined' ? window.qzCloudSave : null;
    const summary = this.buildSummary();
    if (sdk) {
      try {
        if (!immediate && typeof sdk.scheduleSave === 'function') {
          sdk.scheduleSave(() => ({ ...this.profile }), {
            slot: 'default',
            delayMs: 350,
            summary,
            onConflict: (localData, cloudData) => this.mergeProfiles(localData, cloudData),
          });
          return;
        }
        if (typeof sdk.save === 'function') {
          sdk.save({ ...this.profile }, {
            slot: 'default',
            summary,
            useOptimisticLock: true,
            onConflict: (localData, cloudData) => this.mergeProfiles(localData, cloudData),
          }).catch(() => {});
          return;
        }
      } catch (_) {}
    }
    this.postRequest({
      type: 'QINGZHOU_SAVE_PROGRESS',
      slot: 'default',
      data: { ...this.profile },
      summary,
    }, 2000).catch(() => {});
  }

  // ---------- ENDLESS RUN CHECKPOINT (SLOT 'endless_run') ----------
  saveEndlessCheckpoint(snap) {
    if (!snap) return;
    const data = { ...snap, savedAt: Date.now() };
    try { localStorage.setItem(LOCAL_ENDLESS_KEY, JSON.stringify(data)); } catch (_) {}
    const sdk = typeof window !== 'undefined' ? window.qzCloudSave : null;
    const summary = `无尽断点 · 第 ${snap.waveNum} 波 · ${snap.energy} 星能`;
    if (sdk && typeof sdk.save === 'function') {
      sdk.save(data, { slot: 'endless_run', summary }).catch(() => {});
    } else {
      this.postRequest({ type: 'QINGZHOU_SAVE_PROGRESS', slot: 'endless_run', data, summary }, 2000).catch(() => {});
    }
  }

  async loadEndlessCheckpoint() {
    let localSnap = null;
    try {
      const raw = localStorage.getItem(LOCAL_ENDLESS_KEY);
      if (raw) localSnap = JSON.parse(raw);
    } catch (_) {}
    const sdk = typeof window !== 'undefined' ? window.qzCloudSave : null;
    try {
      let res = null;
      if (sdk && typeof sdk.load === 'function') {
        res = await sdk.load('endless_run');
      } else {
        res = await this.postRequest({ type: 'QINGZHOU_LOAD_PROGRESS', slot: 'endless_run' }, 1500);
      }
      if (res && res.exists && res.data && res.data.active) {
        if (!localSnap || (res.data.savedAt || 0) >= (localSnap.savedAt || 0)) {
          return res.data;
        }
      }
    } catch (_) {}
    return localSnap && localSnap.active ? localSnap : null;
  }

  clearEndlessCheckpoint() {
    try { localStorage.removeItem(LOCAL_ENDLESS_KEY); } catch (_) {}
    const sdk = typeof window !== 'undefined' ? window.qzCloudSave : null;
    if (sdk && typeof sdk.remove === 'function') {
      sdk.remove('endless_run').catch(() => {});
    } else {
      this.postRequest({ type: 'QINGZHOU_DELETE_PROGRESS', slot: 'endless_run' }, 1500).catch(() => {});
    }
  }

  // ---------- 3 LEADERBOARDS ----------
  // 1. Campaign Progress Board ('default'): higher stage wins; same stage EARLIER achiever wins!
  async submitCampaignProgress(stageNum, starsCount) {
    const prev = this.profile.maxStageCleared || 0;
    const sKey = String(stageNum);
    this.profile.stageStars[sKey] = Math.max(this.profile.stageStars[sKey] || 0, starsCount);
    const isNewBest = stageNum > prev;
    if (isNewBest) {
      this.profile.maxStageCleared = stageNum;
      this.profile.maxStageReachedAt = Date.now();
    }
    this.saveProfile(true);
    if (!isNewBest) return { submitted: false, reason: 'not_new_best' };

    const totalStars = Object.values(this.profile.stageStars).reduce((a, b) => a + b, 0);
    const secScore = Math.max(1, EARLIER_EPOCH_CAP - Math.floor(this.profile.maxStageReachedAt / 1000));
    const summary = `第 ${stageNum} 关 · ★${totalStars}`;

    try {
      if (window.qzLeaderboard && typeof window.qzLeaderboard.submit === 'function') {
        await window.qzLeaderboard.submit({
          boardKey: 'default',
          score: stageNum,
          secondaryScore: secScore,
          summary,
          meta: { stars: totalStars, reachedAt: this.profile.maxStageReachedAt },
          boardTitle: '闯关进度榜',
          scoreMode: 'high_score',
          scoreUnit: '关',
          resetPeriod: 'none',
        });
      } else {
        window.parent.postMessage({
          type: 'QINGZHOU_SUBMIT_SCORE',
          score: stageNum,
          summary,
        }, '*');
      }
      return { submitted: true, score: stageNum, summary };
    } catch (_) {
      return { submitted: false };
    }
  }

  // 2. Daily Challenge Board ('daily', resets 00:00 Beijing Time)
  async submitDailyScore(dateStr, score, { won, clearSec, clearSeconds, mowersLeft = 0, wavesCleared = 0, totalWaves = 8 } = {}) {
    const rawSec = Number.isFinite(clearSec) ? clearSec : (Number.isFinite(clearSeconds) ? clearSeconds : 0);
    const safeSec = Math.max(0, Math.round(rawSec));
    const roundedScore = Math.round(score || 0);
    const prev = this.profile.dailyRecords[dateStr];
    const isNewBest = !prev || roundedScore > (prev.score || 0) || (roundedScore === (prev.score || 0) && Boolean(won) && !prev.won);
    const bestScore = isNewBest ? roundedScore : (prev.score || 0);
    if (isNewBest) {
      this.profile.dailyRecords[dateStr] = { score: roundedScore, won: Boolean(won), clearSec: safeSec, mowersLeft };
    }
    this.saveProfile(true);

    const secScore = won
      ? Math.max(1, 100000 - Math.round(rawSec * 10))
      : Math.max(1, wavesCleared * 100 + mowersLeft * 10);
    const summary = won
      ? `通关 · ${mowersLeft}/5防线 · ${safeSec}s`
      : `推进 ${wavesCleared}/${totalWaves}波`;

    if (!isNewBest) {
      return { submitted: false, reason: 'not_new_best', score: bestScore, summary };
    }

    try {
      if (window.qzLeaderboard && typeof window.qzLeaderboard.submit === 'function') {
        await window.qzLeaderboard.submit({
          boardKey: 'daily',
          score: roundedScore,
          secondaryScore: secScore,
          summary,
          meta: { date: dateStr, won: Boolean(won), clearSec: safeSec, mowersLeft },
          boardTitle: '每日挑战榜',
          scoreMode: 'high_score',
          scoreUnit: '分',
          resetPeriod: 'daily',
        });
        return { submitted: true, score: bestScore, summary };
      }
    } catch (_) {}
    return { submitted: false, score: bestScore, summary };
  }

  // 3. Endless Board ('endless'): higher wave wins; same wave EARLIER achiever wins!
  async submitEndlessWave(waveNum, totalKills = 0) {
    const prev = this.profile.bestEndlessWave || 0;
    const isNewBest = waveNum > prev;
    if (isNewBest) {
      this.profile.bestEndlessWave = waveNum;
      this.profile.bestEndlessAt = Date.now();
    }
    this.saveProfile(true);
    if (!isNewBest) return { submitted: false, reason: 'not_new_best' };

    const secScore = Math.max(1, EARLIER_EPOCH_CAP - Math.floor(this.profile.bestEndlessAt / 1000));
    const summary = `坚守 ${waveNum} 波 · 击毁 ${totalKills}`;

    try {
      if (window.qzLeaderboard && typeof window.qzLeaderboard.submit === 'function') {
        await window.qzLeaderboard.submit({
          boardKey: 'endless',
          score: waveNum,
          secondaryScore: secScore,
          summary,
          meta: { kills: totalKills, reachedAt: this.profile.bestEndlessAt },
          boardTitle: '无尽防线榜',
          scoreMode: 'high_score',
          scoreUnit: '波',
          resetPeriod: 'none',
        });
        return { submitted: true, score: waveNum, summary };
      }
    } catch (_) {}
    return { submitted: false };
  }

  async fetchLeaderboard(boardKey = 'default', limit = 50) {
    if (window.qzLeaderboard && typeof window.qzLeaderboard.get === 'function') {
      try {
        const res = await window.qzLeaderboard.get(boardKey, { limit });
        if (res) return { ok: true, live: true, data: res };
      } catch (_) {}
    }
    // Local graceful preview when running standalone outside Qingzhou iframe
    const p = this.profile;
    const today = getBeijingDateStr();
    const myDaily = p.dailyRecords[today];
    let localEntry = null;
    if (boardKey === 'default' && p.maxStageCleared > 0) {
      localEntry = { rank: 1, playerName: '我（本地预览）', score: p.maxStageCleared, summary: `第 ${p.maxStageCleared} 关`, isMe: true };
    } else if (boardKey === 'daily' && myDaily) {
      const secVal = myDaily.clearSec != null && Number.isFinite(Number(myDaily.clearSec)) ? Math.round(Number(myDaily.clearSec)) : null;
      const dailySummary = myDaily.won
        ? (secVal !== null ? `通关 · ${secVal}s` : '通关')
        : '挑战中';
      localEntry = { rank: 1, playerName: '我（本地预览）', score: myDaily.score, summary: dailySummary, isMe: true };
    } else if (boardKey === 'endless' && p.bestEndlessWave > 0) {
      localEntry = { rank: 1, playerName: '我（本地预览）', score: p.bestEndlessWave, summary: `坚守 ${p.bestEndlessWave} 波`, isMe: true };
    }
    return {
      ok: true,
      live: false,
      data: {
        entries: localEntry ? [localEntry] : [],
        myRank: localEntry ? 1 : null,
        myRecord: localEntry,
        totalPlayers: localEntry ? 1 : 0,
      },
    };
  }

  unlockAchievements(keys) {
    const arr = Array.isArray(keys) ? keys : [keys];
    const newly = [];
    for (const k of arr) {
      if (!this.profile.unlockedAchievements.includes(k)) {
        this.profile.unlockedAchievements.push(k);
        newly.push(k);
      }
    }
    if (!newly.length) return;
    this.saveProfile(false);
    try {
      if (newly.length === 1) {
        window.parent.postMessage({ type: 'QINGZHOU_UNLOCK_ACHIEVEMENT', key: newly[0] }, '*');
      } else {
        window.parent.postMessage({ type: 'QINGZHOU_UNLOCK_ACHIEVEMENT', keys: newly }, '*');
      }
    } catch (_) {}
    if (this.onAchievementToast) {
      newly.forEach(k => {
        const def = ACHIEVEMENTS.find(a => a.key === k);
        if (def) this.onAchievementToast(def);
      });
    }
  }
}

export const Platform = new QingzhouPlatform();
