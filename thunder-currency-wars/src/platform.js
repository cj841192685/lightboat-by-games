// ==================== QINGZHOU PLATFORM BRIDGE & CLOUD SAVE ====================

const LOCAL_SAVE_KEY = 'thunder_currency_wars_save_v1';
const LOCAL_RUN_SAVE_KEY = 'thunder_cw_run_v1';

class PlatformBridge {
  constructor() {
    this.reqSeq = 1;
    this.pending = new Map();
    this.cloudReady = false;
    this.profile = this.defaultProfile();
    this.onAchievementToast = null;
    this.saveProgressTimer = null;
    this.runSaveTimer = null;
    this.pendingRunPayload = null;
    this.cachedRunCheckpoint = null;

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
      tutorialDone: false,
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

  normalizeCloudLoadResp(res) {
    if (!res || typeof res !== 'object') {
      return { ok: false, exists: false, data: null };
    }
    if ('ok' in res || 'exists' in res) {
      const exists = Boolean(res.exists !== undefined ? res.exists : (res.data != null));
      return {
        ok: res.ok !== false,
        exists,
        data: res.data ?? null,
      };
    }
    return { ok: true, exists: true, data: res };
  }

  async cloudSaveSlot(slot, data, summary = '') {
    const sdk = typeof window !== 'undefined' ? window.qzCloudSave : null;
    if (sdk && typeof sdk === 'object') {
      try {
        if (typeof sdk.saveProgress === 'function') {
          const r = await sdk.saveProgress({ slot, data, summary });
          if (!r || r.ok !== false) {
            return r || { ok: true };
          }
        } else if (typeof sdk.save === 'function') {
          const r = sdk.save.length >= 2
            ? await sdk.save(data, { slot, summary })
            : await sdk.save({ slot, data, summary });
          if (!r || r.ok !== false) {
            return r || { ok: true };
          }
        }
      } catch (_) {}
    }
    return this.postRequest({
      type: 'QINGZHOU_SAVE_PROGRESS',
      slot,
      data,
      summary,
    }, 2500);
  }

  async cloudLoadSlot(slot, timeoutMs = 1800) {
    const sdk = typeof window !== 'undefined' ? window.qzCloudSave : null;
    if (sdk && typeof sdk === 'object') {
      try {
        if (typeof sdk.loadProgress === 'function') {
          const r = await sdk.loadProgress({ slot });
          const norm = this.normalizeCloudLoadResp(r);
          if (norm.ok) {
            return norm;
          }
        } else if (typeof sdk.load === 'function') {
          const r = await sdk.load(slot);
          const norm = this.normalizeCloudLoadResp(r);
          if (norm.ok) {
            return norm;
          }
        }
      } catch (_) {}
    }
    const resp = await this.postRequest({
      type: 'QINGZHOU_LOAD_PROGRESS',
      slot,
    }, timeoutMs);
    return this.normalizeCloudLoadResp(resp);
  }

  async initCloud() {
    this.loadLocal();
    const res = await this.cloudLoadSlot('default', 1800);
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
        tutorialDone: Boolean(local.tutorialDone || cloud.tutorialDone),
        unlockedAchievements: mergedAch,
      };
      this.saveLocal();
      this.cloudReady = true;
    }
    return this.profile;
  }

  scheduleSaveProgress(delayMs = 450) {
    if (this.saveProgressTimer) {
      clearTimeout(this.saveProgressTimer);
    }
    this.saveProgressTimer = setTimeout(() => {
      this.saveProgressTimer = null;
      this.saveProgress();
    }, delayMs);
  }

  async saveProgress() {
    if (this.saveProgressTimer) {
      clearTimeout(this.saveProgressTimer);
      this.saveProgressTimer = null;
    }
    this.saveLocal();
    const rank = getRankByIdx(this.profile.maxRankIdx);
    const summary = `${rank.title} · 通关 ${this.profile.totalClears} 次`;
    try {
      await this.cloudSaveSlot('default', this.profile, summary);
    } catch (_) {}
  }

  // ==================== MID-RUN CHECKPOINT SAVE (LOCAL + CLOUD 'run' SLOT) ====================

  isValidRunSnapshot(snap) {
    if (!snap || typeof snap !== 'object' || snap.cleared || snap.active === false) {
      return false;
    }
    if (typeof snap.stageIdx !== 'number' || snap.stageIdx < 0 || snap.stageIdx >= STAGES.length) {
      return false;
    }
    if (typeof snap.cmdHp !== 'number' || snap.cmdHp <= 0) {
      return false;
    }
    if (!Array.isArray(snap.front) || !Array.isArray(snap.back) || !Array.isArray(snap.bench)) {
      return false;
    }
    return true;
  }

  loadLocalRunCheckpoint() {
    try {
      const raw = localStorage.getItem(LOCAL_RUN_SAVE_KEY);
      if (!raw) {
        return null;
      }
      const parsed = JSON.parse(raw);
      if (this.isValidRunSnapshot(parsed)) {
        this.cachedRunCheckpoint = parsed;
        return parsed;
      }
    } catch (_) {}
    return null;
  }

  saveRunCheckpoint(snapshot, options = {}) {
    if (!this.isValidRunSnapshot(snapshot)) {
      return;
    }
    const immediate = Boolean(options && options.immediate);
    const stamped = {
      ...snapshot,
      active: true,
      cleared: false,
      version: 1,
      savedAt: snapshot.savedAt || Date.now(),
    };
    this.cachedRunCheckpoint = stamped;
    try {
      localStorage.setItem(LOCAL_RUN_SAVE_KEY, JSON.stringify(stamped));
    } catch (_) {}

    const stage = STAGES[stamped.stageIdx] || STAGES[0];
    const summary = `${stage.id} · ❤️${stamped.cmdHp} · Lv.${stamped.level || 3}`;
    this.pendingRunPayload = { data: stamped, summary };

    const flushCloud = () => {
      if (this.runSaveTimer) {
        clearTimeout(this.runSaveTimer);
        this.runSaveTimer = null;
      }
      const pending = this.pendingRunPayload;
      this.pendingRunPayload = null;
      if (!pending) {
        return;
      }
      this.cloudSaveSlot('run', pending.data, pending.summary).catch(() => {});
    };

    if (immediate) {
      flushCloud();
    } else {
      if (this.runSaveTimer) {
        clearTimeout(this.runSaveTimer);
      }
      this.runSaveTimer = setTimeout(flushCloud, 900);
    }
  }

  async loadRunCheckpoint() {
    const localSnap = this.loadLocalRunCheckpoint();
    let localTs = localSnap ? (Number(localSnap.savedAt) || 0) : 0;

    try {
      const res = await this.cloudLoadSlot('run', 1800);
      if (res && res.ok && res.exists && res.data && typeof res.data === 'object') {
        const cloud = res.data;
        const cloudTs = Number(cloud.savedAt || cloud.updatedAt) || 0;
        if (cloud.cleared || cloud.active === false) {
          if (cloudTs >= localTs) {
            this.cachedRunCheckpoint = null;
            try { localStorage.removeItem(LOCAL_RUN_SAVE_KEY); } catch (_) {}
            return null;
          }
        } else if (this.isValidRunSnapshot(cloud)) {
          if (!localSnap || cloudTs >= localTs) {
            this.cachedRunCheckpoint = cloud;
            try { localStorage.setItem(LOCAL_RUN_SAVE_KEY, JSON.stringify(cloud)); } catch (_) {}
            return cloud;
          }
        }
      }
    } catch (_) {}

    this.cachedRunCheckpoint = localSnap;
    return localSnap;
  }

  clearRunCheckpoint() {
    if (this.runSaveTimer) {
      clearTimeout(this.runSaveTimer);
      this.runSaveTimer = null;
    }
    this.pendingRunPayload = null;
    this.cachedRunCheckpoint = null;
    try {
      localStorage.removeItem(LOCAL_RUN_SAVE_KEY);
    } catch (_) {}

    const sdk = typeof window !== 'undefined' ? window.qzCloudSave : null;
    if (sdk && typeof sdk.clear === 'function') {
      try {
        Promise.resolve(sdk.clear('run')).catch(() => {});
        return;
      } catch (_) {}
    }
    this.cloudSaveSlot('run', { active: false, cleared: true, updatedAt: Date.now() }, '无进行中对局').catch(() => {});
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
      this.scheduleSaveProgress(450);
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
