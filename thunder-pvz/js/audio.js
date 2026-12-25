// ==================== PROCEDURAL WEB AUDIO ARCADE SOUNDSCAPE & DYNAMIC PULSE BGM ====================

class ArcadeAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.crystalCombo = 0;
    this.lastCrystalTs = 0;
    this.lastShotTs = 0;
    this.lastCritTs = 0;
    this.bgmTimer = null;
    this.bgmStep = 0;
    this.bgmIntensity = 0; // 0 = normal battle, 1 = boss/overdrive tension
    try {
      this.muted = localStorage.getItem('thunder_pvz_muted') === '1';
    } catch (_) {}
  }

  ensure() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) this.stopBgm();
    try {
      localStorage.setItem('thunder_pvz_muted', this.muted ? '1' : '0');
    } catch (_) {}
    return this.muted;
  }

  tone({ type = 'sine', freq = 440, endFreq = null, duration = 0.12, gain = 0.08, delay = 0, filterFreq = null }) {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + Math.min(0.015, duration * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    if (filterFreq) {
      const flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(filterFreq, now);
      osc.connect(flt);
      flt.connect(g);
    } else {
      osc.connect(g);
    }
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.025);
  }

  noise({ duration = 0.18, gain = 0.09, filterFreq = 900, delay = 0 }) {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(filterFreq, now);
    flt.frequency.exponentialRampToValueAtTime(120, now + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(flt);
    flt.connect(g);
    g.connect(ctx.destination);
    src.start(now);
  }

  // Subtle low-profile sci-fi arpeggio bass pulse during battle (zero audio fatigue!)
  startBgm(intense = false) {
    this.bgmIntensity = intense ? 1 : 0;
    if (this.bgmTimer || this.muted) return;
    const bassNormal = [110, 110, 130.81, 146.83, 110, 110, 164.81, 146.83];
    const bassBoss   = [98, 98, 116.54, 130.81, 146.83, 130.81, 116.54, 110];
    const arpNotes   = [440, 523.25, 659.25, 587.33, 440, 659.25, 783.99, 659.25];
    this.bgmTimer = setInterval(() => {
      if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
      const idx = this.bgmStep++ % 8;
      const notes = this.bgmIntensity ? bassBoss : bassNormal;
      const f = notes[idx];
      this.tone({
        type: 'sawtooth',
        freq: f,
        endFreq: f * 0.96,
        duration: 0.16,
        gain: this.bgmIntensity ? 0.022 : 0.015,
        filterFreq: this.bgmIntensity ? 460 : 320,
      });
      if (idx % 2 === 0) {
        const af = arpNotes[(this.bgmStep + idx) % arpNotes.length];
        this.tone({
          type: 'triangle',
          freq: af,
          duration: 0.11,
          gain: this.bgmIntensity ? 0.013 : 0.009,
          filterFreq: 1200,
        });
      }
    }, 235);
  }

  setBgmIntensity(intense) {
    this.bgmIntensity = intense ? 1 : 0;
  }

  stopBgm() {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  playShot(kind = 'plasma') {
    const now = performance.now();
    const minGap = this.bgmIntensity ? 32 : 52;
    if (now - this.lastShotTs < minGap) return;
    this.lastShotTs = now;
    const pitchBoost = this.bgmIntensity ? 1.12 : 1.0;
    if (kind === 'laser') {
      this.tone({ type: 'sawtooth', freq: 780 * pitchBoost, endFreq: 260 * pitchBoost, duration: 0.085, gain: 0.042, filterFreq: 2100 });
    } else if (kind === 'frost') {
      this.tone({ type: 'triangle', freq: 1180 * pitchBoost, endFreq: 720 * pitchBoost, duration: 0.075, gain: 0.044 });
    } else if (kind === 'missile') {
      this.tone({ type: 'sawtooth', freq: 240 * pitchBoost, endFreq: 105, duration: 0.12, gain: 0.046, filterFreq: 900 });
    } else if (kind === 'lightning') {
      this.tone({ type: 'square', freq: 1460 * pitchBoost, endFreq: 420, duration: 0.065, gain: 0.036, filterFreq: 2400 });
    } else {
      this.tone({ type: 'triangle', freq: 640 * pitchBoost, endFreq: 310 * pitchBoost, duration: 0.055, gain: 0.036 });
    }
  }

  playCrit() {
    const now = performance.now();
    if (now - this.lastCritTs < 90) return;
    this.lastCritTs = now;
    this.tone({ type: 'sine', freq: 1240, endFreq: 1680, duration: 0.075, gain: 0.042 });
  }

  playShieldBreak() {
    this.tone({ type: 'triangle', freq: 1480, endFreq: 420, duration: 0.16, gain: 0.075 });
    this.tone({ type: 'sine', freq: 980, endFreq: 1960, duration: 0.10, gain: 0.05, delay: 0.03 });
    this.noise({ duration: 0.14, gain: 0.065, filterFreq: 2800 });
  }

  playCombo(comboCount) {
    const tier = Math.min(4, Math.floor(comboCount / 10));
    const root = 523.25 * Math.pow(1.122, tier);
    this.tone({ type: 'triangle', freq: root, duration: 0.11, gain: 0.07 });
    this.tone({ type: 'triangle', freq: root * 1.25, duration: 0.12, gain: 0.07, delay: 0.055 });
    this.tone({ type: 'sine', freq: root * 1.5, duration: 0.18, gain: 0.08, delay: 0.11 });
  }

  playSynergy() {
    [440, 554.37, 659.25, 880].forEach((f, i) => {
      this.tone({ type: 'sine', freq: f, duration: 0.22, gain: 0.05, delay: i * 0.04 });
    });
  }

  playSupplyCrate() {
    [587.33, 739.99, 880, 1174.66].forEach((f, i) => {
      this.tone({ type: 'triangle', freq: f, duration: 0.18, gain: 0.075, delay: i * 0.05 });
    });
  }

  playBossInterrupt() {
    this.noise({ duration: 0.32, gain: 0.12, filterFreq: 1200 });
    this.tone({ type: 'sawtooth', freq: 520, endFreq: 110, duration: 0.28, gain: 0.10 });
    this.tone({ type: 'triangle', freq: 880, endFreq: 1320, duration: 0.26, gain: 0.085, delay: 0.08 });
  }

  playCrystal() {
    const now = performance.now();
    if (now - this.lastCrystalTs < 1400) {
      this.crystalCombo = Math.min(7, this.crystalCombo + 1);
    } else {
      this.crystalCombo = 0;
    }
    this.lastCrystalTs = now;
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
    const f = scale[this.crystalCombo % scale.length];
    this.tone({ type: 'sine', freq: f, endFreq: f * 1.15, duration: 0.13, gain: 0.075 });
    this.tone({ type: 'triangle', freq: f * 1.5, duration: 0.09, gain: 0.032, delay: 0.03 });
  }

  playDeploy(isTitan = false) {
    if (isTitan) {
      this.tone({ type: 'sawtooth', freq: 140, endFreq: 55, duration: 0.28, gain: 0.11, filterFreq: 650 });
      this.tone({ type: 'triangle', freq: 440, endFreq: 880, duration: 0.22, gain: 0.07, delay: 0.05 });
      this.noise({ duration: 0.2, gain: 0.08, filterFreq: 700 });
    } else {
      this.tone({ type: 'triangle', freq: 280, endFreq: 520, duration: 0.1, gain: 0.075 });
    }
  }

  playOverclock() {
    this.tone({ type: 'sine', freq: 523, duration: 0.09, gain: 0.07 });
    this.tone({ type: 'sine', freq: 659, duration: 0.1, gain: 0.07, delay: 0.06 });
    this.tone({ type: 'triangle', freq: 1046, duration: 0.18, gain: 0.08, delay: 0.12 });
  }

  playRecycle() {
    this.tone({ type: 'sine', freq: 480, endFreq: 220, duration: 0.12, gain: 0.065 });
  }

  playError() {
    this.tone({ type: 'sawtooth', freq: 175, endFreq: 130, duration: 0.11, gain: 0.055 });
  }

  playExplosion(big = false) {
    if (big) {
      this.noise({ duration: 0.45, gain: 0.14, filterFreq: 680 });
      this.tone({ type: 'sawtooth', freq: 145, endFreq: 30, duration: 0.44, gain: 0.12, filterFreq: 550 });
      this.tone({ type: 'triangle', freq: 320, endFreq: 95, duration: 0.22, gain: 0.06, delay: 0.05 });
    } else {
      this.noise({ duration: 0.15, gain: 0.068, filterFreq: 1150 });
      this.tone({ type: 'sine', freq: 190, endFreq: 58, duration: 0.11, gain: 0.052 });
    }
  }

  playOverdrive() {
    [330, 440, 554, 659, 880].forEach((f, i) => {
      this.tone({ type: 'sawtooth', freq: f, endFreq: f * 1.08, duration: 0.18, gain: 0.062, delay: i * 0.045, filterFreq: 1800 });
    });
    this.noise({ duration: 0.35, gain: 0.09, filterFreq: 1400, delay: 0.08 });
  }

  playBossWarning() {
    for (let i = 0; i < 3; i++) {
      this.tone({ type: 'sawtooth', freq: 220, endFreq: 330, duration: 0.22, gain: 0.082, delay: i * 0.28, filterFreq: 900 });
    }
  }

  // Iconic PvZ-inspired "A Huge Wave Is Approaching!" twin sci-fi war-horn + siren fanfare
  playHugeWaveHorn(isFinal = false) {
    // Deep cinematic brass horn swell
    this.tone({ type: 'sawtooth', freq: 110, endFreq: 116.54, duration: 0.65, gain: 0.11, delay: 0, filterFreq: 520 });
    this.tone({ type: 'sawtooth', freq: 164.81, endFreq: 146.83, duration: 0.72, gain: 0.085, delay: 0.06, filterFreq: 760 });
    this.tone({ type: 'sawtooth', freq: isFinal ? 130.81 : 123.47, endFreq: 98, duration: 0.95, gain: 0.115, delay: 0.72, filterFreq: 620 });
    // Twin pulsing radar alert pings
    const pings = isFinal ? [587.33, 880, 587.33, 987.77] : [523.25, 783.99, 523.25];
    pings.forEach((f, idx) => {
      this.tone({ type: 'triangle', freq: f, endFreq: f * 1.06, duration: 0.18, gain: 0.078, delay: 0.12 + idx * 0.32 });
    });
    this.noise({ duration: 0.45, gain: 0.065, filterFreq: 480, delay: 0.05 });
  }

  playMower() {
    this.tone({ type: 'sawtooth', freq: 180, endFreq: 760, duration: 0.45, gain: 0.095 });
    this.noise({ duration: 0.35, gain: 0.08, filterFreq: 1600 });
  }

  playVictory() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone({ type: 'triangle', freq: f, duration: 0.26, gain: 0.09, delay: i * 0.11 });
    });
  }

  playDefeat() {
    [392, 349, 311, 233].forEach((f, i) => {
      this.tone({ type: 'sawtooth', freq: f, duration: 0.26, gain: 0.07, delay: i * 0.14, filterFreq: 800 });
    });
  }

  playClick() {
    this.tone({ type: 'sine', freq: 660, endFreq: 880, duration: 0.045, gain: 0.045 });
  }
}

export const AudioFX = new ArcadeAudio();
