// ==================== QINGZHOU PLATFORM BRIDGE & CLOUD SAVE ====================

const LOCAL_SAVE_KEY = 'thunder_currency_wars_save_v1';

class PlatformBridge {
  constructor() {
    this.reqSeq = 1;
    this.pending = new Map();
    this.cloudReady = false;
    this.profile = this.defaultProfile();
    this.onAchievementToast = null;

    window.addEventListener('message', (ev) => {
      const msg = ev.data;
      if (!msg || typeof msg !== 'object') {
        return;
      }
      if (msg.requestId && this.pending.has(msg.requestId)) {
        const resolver = this.pending.get(msg.requestId);
        this.pending.delete(msg.requestId);
        resolver(msg);
      }
    });
  }

  defaultProfile() {
    return {
      maxRankIdx: 1, // 1..41 (A1 青铜Ⅰ .. A8 财富造物主·20阶)
      rankReachedAt: Date.now(),
      rankPoints: 0, // Partial promotion progress for A1~A3
      totalRuns: 0,
      totalClears: 0,
      bestHp: 0,
      unlockedAchievements: [],
      history: [],
    };
  }

  loadLocal() {
    try {
      const raw = localStorage.getItem(LOCAL_SAVE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        this.profile = { ...this.defaultProfile(), ...parsed };
      }
    } catch (_) {}
  }

  saveLocal() {
    try {
      localStorage.setItem(LOCAL_SAVE_KEY, JSON.stringify(this.profile));
    } catch (_) {}
  }

  postRequest(payload, timeoutMs = 2500) {
    const requestId = `req-${this.reqSeq++}-${Date.now()}`;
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
        resolve({ ok: false, error: 'postMessage_failed' });
      }
    });
  }

  async initCloud() {
    this.loadLocal();
    const res = await this.postRequest({
      type: 'QINGZHOU_LOAD_PROGRESS',
      slot: 'default',
    }, 1800);
    if (res && res.ok && res.exists && res.data && typeof res.data === 'object') {
      const cloud = res.data;
      // Merge conservatively: keep higher rank (if same rank, keep earlier timestamp!)
      const local = this.profile;
      let bestRank = local.maxRankIdx;
      let bestAt = local.rankReachedAt;
      if ((cloud.maxRankIdx || 1) > bestRank) {
        bestRank = cloud.maxRankIdx;
        bestAt = cloud.rankReachedAt || Date.now();
      } else if ((cloud.maxRankIdx || 1) === bestRank) {
        bestAt = Math.min(bestAt || Date.now(), cloud.rankReachedAt || Date.now());
      }
      const mergedAch = Array.from(new Set([
        ...(local.unlockedAchievements || []),
        ...(cloud.unlockedAchievements || []),
      ]));
      this.profile = {
        ...this.defaultProfile(),
        ...cloud,
        maxRankIdx: bestRank,
        rankReachedAt: bestAt,
        totalRuns: Math.max(local.totalRuns || 0, cloud.totalRuns || 0),
        totalClears: Math.max(local.totalClears || 0, cloud.totalClears || 0),
        bestHp: Math.max(local.bestHp || 0, cloud.bestHp || 0),
        unlockedAchievements: mergedAch,
      };
      this.saveLocal();
      this.cloudReady = true;
    }
    return this.profile;
  }

  async saveProgress() {
    this.saveLocal();
    const rank = getRankByIdx(this.profile.maxRankIdx);
    const summary = `${rank.title} · 通关 ${this.profile.totalClears} 次`;
    try {
      await this.postRequest({
        type: 'QINGZHOU_SAVE_PROGRESS',
        slot: 'default',
        data: this.profile,
        summary,
      }, 2500);
    } catch (_) {}
  }

  submitRankScore(extraNote = '') {
    // STRICT RANK LEADERBOARD ENCODING:
    // Higher rank => strictly higher integer score (rank.idx * 100)
    // Identical rank => IDENTICAL integer score, so Qingzhou leaderboard
    // breaks ties by earliest submission timestamp (先达到这个段位的排名越高)!
    const rank = getRankByIdx(this.profile.maxRankIdx);
    const score = rank.scoreValue;
    const summary = extraNote ? `${rank.title} · ${extraNote}` : rank.title;
    try {
      window.parent.postMessage({
        type: 'QINGZHOU_SUBMIT_SCORE',
        score: Math.round(score),
        summary,
      }, '*');
    } catch (_) {}
    return { score, summary };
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
    if (newly.length > 0) {
      this.saveLocal();
      try {
        if (newly.length === 1) {
          window.parent.postMessage({ type: 'QINGZHOU_UNLOCK_ACHIEVEMENT', key: newly[0] }, '*');
        } else {
          window.parent.postMessage({ type: 'QINGZHOU_UNLOCK_ACHIEVEMENT', keys: newly }, '*');
        }
      } catch (_) {}
      if (this.onAchievementToast) {
        newly.forEach((k) => {
          const def = ACHIEVEMENTS_DEF.find((a) => a.key === k);
          if (def) {
            this.onAchievementToast(def);
          }
        });
      }
    }
  }
}

const Platform = new PlatformBridge();
