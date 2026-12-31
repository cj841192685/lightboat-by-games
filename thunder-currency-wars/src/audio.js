// ==================== WEB AUDIO SYNTHESIZER & DYNAMIC PROCEDURAL BGM ====================

const SFX_MUTE_STORAGE_KEY = 'thunder_cw_muted_v1';

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.bgmGain = null;
    this.sfxGain = null;
    this.muted = false;
    try {
      this.muted = window.localStorage.getItem(SFX_MUTE_STORAGE_KEY) === '1';
    } catch (_) {
      this.muted = false;
    }

    this.lastShootTime = 0;
    this.lastHitTime = 0;
    this.lastCritTime = 0;
    this.lastExplodeTime = 0;
    this.lastExplodeBig = false;
    this.lastCoinTime = 0;
    this.lastCoinComboTime = 0;
    this.coinCombo = 0;
    this.lastKillTime = 0;
    this.killStreak = 0;
    this.lastGrazeTime = 0;
    this._noiseBufCache = {};

    // Procedural 3-tier BGM sequencer state
    this.bgmMode = 'off'; // off | home | prep | combat | boss | overdrive
    this.bgmStep = 0;
    this.bgmNextTime = 0;
    this.bgmTimer = null;

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx || !this.bgmGain) {
          return;
        }
        const now = this.ctx.currentTime;
        if (document.hidden) {
          this.bgmGain.gain.setTargetAtTime(0.0001, now, 0.08);
        } else if (!this.muted && this.bgmMode !== 'off') {
          this.bgmGain.gain.setTargetAtTime(this.getBgmVolumeForMode(this.bgmMode), now, 0.15);
          this.bgmNextTime = Math.max(this.bgmNextTime, this.ctx.currentTime + 0.05);
        }
      });
    }
  }

  getBgmVolumeForMode(mode) {
    if (mode === 'boss' || mode === 'overdrive') { return 0.19; }
    if (mode === 'combat') { return 0.16; }
    if (mode === 'prep') { return 0.125; }
    if (mode === 'home') { return 0.095; }
    return 0.0001;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0.0001 : 1.0;
        this.masterGain.connect(this.ctx.destination);

        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = 1.0;
        this.sfxGain.connect(this.masterGain);

        this.bgmGain = this.ctx.createGain();
        this.bgmGain.gain.value = this.muted ? 0.0001 : this.getBgmVolumeForMode(this.bgmMode);
        this.bgmGain.connect(this.masterGain);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.bgmMode !== 'off' && !this.bgmTimer) {
      this.startBgmScheduler();
    }
  }

  toggle() {
    this.muted = !this.muted;
    try {
      window.localStorage.setItem(SFX_MUTE_STORAGE_KEY, this.muted ? '1' : '0');
    } catch (_) {}
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.setTargetAtTime(this.muted ? 0.0001 : 1.0, now, 0.04);
      if (!this.muted && this.bgmGain && this.bgmMode !== 'off') {
        this.bgmGain.gain.setTargetAtTime(this.getBgmVolumeForMode(this.bgmMode), now, 0.1);
        this.bgmNextTime = Math.max(this.bgmNextTime, now + 0.05);
      }
    }
    return this.muted;
  }

  setBgmMode(mode) {
    const next = mode || 'off';
    if (this.bgmMode === next) {
      return;
    }
    this.bgmMode = next;
    this.bgmStep = 0;
    if (this.ctx && this.bgmGain) {
      const now = this.ctx.currentTime;
      const targetVol = (this.muted || next === 'off' || (typeof document !== 'undefined' && document.hidden))
        ? 0.0001
        : this.getBgmVolumeForMode(next);
      this.bgmGain.gain.setTargetAtTime(targetVol, now, 0.18);
      this.bgmNextTime = Math.max(this.bgmNextTime, now + 0.04);
    }
    if (next === 'off') {
      this.stopBgmScheduler();
    } else if (this.ctx && !this.bgmTimer) {
      this.startBgmScheduler();
    }
  }

  startBgmScheduler() {
    if (this.bgmTimer || !this.ctx) {
      return;
    }
    this.bgmNextTime = this.ctx.currentTime + 0.06;
    this.bgmTimer = setInterval(() => this.tickBgm(), 75);
  }

  stopBgmScheduler() {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  bgmNote(freq, dur, type, vol, time, cutoff = 1800, endFreq = null) {
    if (!this.ctx || !this.bgmGain || freq <= 0) {
      return;
    }
    const osc = this.ctx.createOscillator();
    const flt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), time + dur);
    }
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(cutoff, time);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(vol, time + Math.min(0.015, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    osc.connect(flt);
    flt.connect(g);
    g.connect(this.bgmGain);
    osc.start(time);
    osc.stop(time + dur + 0.03);
  }

  bgmDrum(kind, time, vol = 0.16) {
    if (!this.ctx || !this.bgmGain) {
      return;
    }
    if (kind === 'kick') {
      this.bgmNote(132, 0.13, 'sine', vol, time, 480, 42);
      return;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(false);
    const flt = this.ctx.createBiquadFilter();
    flt.type = kind === 'snare' ? 'bandpass' : 'highpass';
    flt.frequency.value = kind === 'snare' ? 1450 : 6200;
    const g = this.ctx.createGain();
    const dur = kind === 'snare' ? 0.11 : 0.045;
    g.gain.setValueAtTime(vol * (kind === 'snare' ? 0.65 : 0.35), time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(this.bgmGain);
    src.start(time);
    src.stop(time + dur + 0.02);
  }

  tickBgm() {
    if (!this.ctx || this.ctx.state !== 'running' || this.muted || this.bgmMode === 'off') {
      return;
    }
    if (typeof document !== 'undefined' && document.hidden) {
      return;
    }
    const now = this.ctx.currentTime;
    if (this.bgmNextTime < now - 0.25) {
      this.bgmNextTime = now + 0.04;
    }
    const mode = this.bgmMode;
    const bpm = (mode === 'boss' || mode === 'overdrive') ? 144 : (mode === 'combat' ? 124 : (mode === 'prep' ? 96 : 84));
    const stepDur = (60 / bpm) / 4; // 16th-note resolution

    while (this.bgmNextTime < now + 0.16) {
      const s = this.bgmStep % 32;
      const t = this.bgmNextTime;

      if (mode === 'prep' || mode === 'home') {
        // Calm futuristic sci-fi tech groove (D minor pentatonic / Dorian shimmer)
        const bassSeq = [73.42, 0, 0, 0, 73.42, 0, 87.31, 0, 98.0, 0, 0, 0, 65.41, 0, 82.41, 0];
        const arpSeq = [293.66, 0, 349.23, 0, 440.0, 0, 523.25, 0, 440.0, 0, 392.0, 0, 349.23, 0, 329.63, 0];
        const bFreq = bassSeq[s % 16];
        if (bFreq > 0) {
          this.bgmNote(bFreq, stepDur * 3.2, 'triangle', 0.22, t, 420);
        }
        if (s % 4 === 0 && mode === 'prep') {
          this.bgmDrum('kick', t, 0.12);
        }
        if (s % 4 === 2 && mode === 'prep') {
          this.bgmDrum('hat', t, 0.08);
        }
        const aFreq = arpSeq[s % 16];
        if (aFreq > 0 && (mode === 'prep' || s % 4 === 0)) {
          this.bgmNote(aFreq, stepDur * 2.1, 'sine', mode === 'prep' ? 0.11 : 0.08, t, 1400);
        }
        if (s === 0 || s === 16) {
          const padRoot = s === 0 ? 146.83 : 130.81;
          this.bgmNote(padRoot, stepDur * 14, 'sine', 0.08, t, 680);
          this.bgmNote(padRoot * 1.5, stepDur * 14, 'triangle', 0.055, t, 820);
        }
      } else if (mode === 'combat') {
        // Driving 124 BPM Synthwave air-combat groove
        const bar = Math.floor(s / 8);
        const bassRoots = [73.42, 87.31, 98.0, 82.41]; // D2, F2, G2, E2
        const bRoot = bassRoots[bar % 4];
        if (s % 2 === 0) {
          this.bgmNote(s % 4 === 2 ? bRoot * 2 : bRoot, stepDur * 1.55, 'sawtooth', 0.16, t, 760);
        }
        if (s % 4 === 0) { this.bgmDrum('kick', t, 0.24); }
        if (s % 8 === 4) { this.bgmDrum('snare', t, 0.19); }
        if (s % 2 === 1) { this.bgmDrum('hat', t, 0.1); }
        const leadMap = [
          587.33, 0, 523.25, 0, 440.0, 0, 523.25, 587.33,
          659.25, 0, 587.33, 0, 523.25, 0, 440.0, 0,
          587.33, 0, 698.46, 0, 659.25, 0, 587.33, 523.25,
          440.0, 0, 493.88, 0, 523.25, 0, 659.25, 0,
        ];
        const lFreq = leadMap[s];
        if (lFreq > 0) {
          this.bgmNote(lFreq, stepDur * 1.75, 'triangle', 0.13, t, 2200);
        }
      } else {
        // Boss / Overdrive 144 BPM high-energy turbo track!
        const bar = Math.floor(s / 8);
        const bassRoots = [73.42, 73.42, 98.0, 110.0]; // D2, D2, G2, A2
        const bRoot = bassRoots[bar % 4];
        this.bgmNote(s % 2 === 0 ? bRoot : bRoot * 2, stepDur * 0.92, 'sawtooth', 0.17, t, 1150);
        if (s % 4 === 0) { this.bgmDrum('kick', t, 0.28); }
        if (s % 8 === 4 || (s === 30)) { this.bgmDrum('snare', t, 0.22); }
        this.bgmDrum('hat', t, s % 2 === 0 ? 0.08 : 0.13);
        const riff = [
          587.33, 659.25, 698.46, 587.33, 880.0, 0, 783.99, 698.46,
          659.25, 0, 587.33, 659.25, 523.25, 587.33, 440.0, 0,
          587.33, 698.46, 880.0, 1046.5, 987.77, 880.0, 783.99, 698.46,
          880.0, 0, 987.77, 0, 1174.66, 0, 880.0, 0,
        ];
        const rFreq = riff[s];
        if (rFreq > 0) {
          this.bgmNote(rFreq, stepDur * 1.15, 'sawtooth', 0.115, t, 2600);
          this.bgmNote(rFreq * 0.5, stepDur * 1.15, 'triangle', 0.08, t, 1400);
        }
      }

      this.bgmStep = (this.bgmStep + 1) % 64;
      this.bgmNextTime += stepDur;
    }
  }

  tone(freq, endFreq, dur, type = 'sine', gain = 0.08, delay = 0, cutoff = 0) {
    if (this.muted || !this.ctx || !this.sfxGain) {
      return;
    }
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    if (cutoff > 0) {
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(cutoff, now);
      osc.connect(flt);
      flt.connect(g);
    } else {
      osc.connect(g);
    }
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + dur + 0.025);
  }

  // Softened low-pass shooting sound (zero harsh ear fatigue!)
  shoot() {
    const now = performance.now();
    if (now - this.lastShootTime < 92) {
      return;
    }
    this.lastShootTime = now;
    const startF = 510 + Math.random() * 90;
    this.tone(startF, 210, 0.052, 'triangle', 0.024, 0, 1250);
  }

  hit() {
    const now = performance.now();
    if (now - this.lastHitTime < 68) {
      return;
    }
    this.lastHitTime = now;
    this.tone(210, 92, 0.048, 'triangle', 0.032, 0, 950);
  }

  critHit() {
    const now = performance.now();
    if (now - this.lastCritTime < 72) {
      return;
    }
    this.lastCritTime = now;
    // Punchy low impact + crisp harmonic ping
    this.tone(185, 68, 0.095, 'sawtooth', 0.055, 0, 680);
    this.tone(1240, 1780, 0.065, 'triangle', 0.042, 0.008, 3200);
  }

  killCombo() {
    if (this.muted || !this.ctx) {
      return;
    }
    const now = performance.now();
    if (now - this.lastKillTime <= 950) {
      this.killStreak = Math.min(10, this.killStreak + 1);
    } else {
      this.killStreak = 0;
    }
    this.lastKillTime = now;
    const semis = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24][this.killStreak] || 0;
    const f = 440 * Math.pow(2, semis / 12);
    this.tone(f, f * 1.12, 0.11, 'triangle', 0.044, 0, 2400);
  }

  coin() {
    if (this.muted || !this.ctx) {
      return;
    }
    const now = performance.now();
    if (now - this.lastCoinTime < 36) {
      return;
    }
    if (now - this.lastCoinComboTime <= 520) {
      this.coinCombo = Math.min(12, this.coinCombo + 1);
    } else {
      this.coinCombo = 0;
    }
    this.lastCoinTime = now;
    this.lastCoinComboTime = now;
    const semis = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21][this.coinCombo] || 0;
    const pitch = Math.pow(2, semis / 12);
    const f1 = Math.min(2800, 987 * pitch);
    const f2 = Math.min(3680, 1480 * pitch);
    this.tone(f1, f2, 0.072, 'sine', 0.058);
    this.tone(f2, Math.min(4100, f2 * 1.2), 0.11, 'triangle', 0.042, 0.036, 4600);
  }

  graze(isAce = false) {
    if (this.muted || !this.ctx) {
      return;
    }
    const now = performance.now();
    if (now - this.lastGrazeTime < 68) {
      return;
    }
    this.lastGrazeTime = now;
    const base = (isAce ? 1680 : 1420) + Math.random() * 160;
    this.tone(base, base * 1.45, 0.058, 'triangle', isAce ? 0.044 : 0.032, 0, 3600);
    if (isAce) {
      this.tone(2460, 2960, 0.055, 'sine', 0.028, 0.022);
    }
  }

  // Sparkling jackpot chime when rolling 5-cost legendary or听牌 2★/3★ shop card!
  shopJackpot() {
    if (this.muted || !this.ctx) {
      return;
    }
    [1046.5, 1318.5, 1568.0, 2093.0].forEach((n, i) => {
      this.tone(n, n * 1.015, 0.22, 'sine', 0.062, i * 0.042);
      this.tone(n * 1.5, n * 1.51, 0.16, 'triangle', 0.026, i * 0.042 + 0.01, 4200);
    });
  }

  // Metallic resonance chord for 3★ / 5-cost Mars / Max Synergy / Adv Gear hype banner!
  hypeChord(tier = 'gold') {
    if (this.muted || !this.ctx) {
      return;
    }
    const notes = tier === 'prismatic'
      ? [261.63, 392.0, 523.25, 659.25, 783.99, 1046.5, 1567.98]
      : [293.66, 440.0, 587.33, 739.99, 880.0, 1174.66];
    this.tone(110, 52, 0.36, 'sine', 0.095, 0);
    notes.forEach((n, i) => {
      this.tone(n, n * 1.008, 0.48, i < 2 ? 'sawtooth' : 'triangle', i < 2 ? 0.038 : 0.062, i * 0.032, 3400);
    });
  }

  undo() {
    this.tone(480, 740, 0.08, 'sine', 0.06);
    this.tone(740, 1046, 0.12, 'triangle', 0.055, 0.055);
  }

  phaseBreak() {
    if (this.muted || !this.ctx) {
      return;
    }
    this.explode(true);
    this.tone(260, 54, 0.42, 'sawtooth', 0.095, 0, 900);
    [587, 880, 1175, 1568].forEach((n, i) => {
      this.tone(n, n * 1.12, 0.2, 'triangle', 0.058, 0.03 + i * 0.045, 3200);
    });
  }

  bossWarn() {
    if (this.muted || !this.ctx) {
      return;
    }
    [0, 0.24, 0.48].forEach((delay) => {
      this.tone(330, 560, 0.13, 'sawtooth', 0.064, delay, 1500);
      this.tone(560, 275, 0.12, 'square', 0.042, delay + 0.11, 1300);
    });
  }

  laserWarn() {
    if (this.muted || !this.ctx) {
      return;
    }
    this.tone(420, 1180, 0.28, 'sine', 0.055, 0);
    this.tone(620, 1480, 0.26, 'triangle', 0.04, 0.16, 2600);
    this.tone(880, 1760, 0.22, 'sine', 0.036, 0.36);
  }

  laserFire() {
    if (this.muted || !this.ctx) {
      return;
    }
    this.tone(310, 88, 0.46, 'sawtooth', 0.088, 0, 1200);
    this.tone(860, 220, 0.38, 'square', 0.042, 0.02, 1800);
    this.explode(false);
  }

  buy() {
    this.tone(523, 784, 0.078, 'triangle', 0.065, 0, 2800);
  }

  reroll() {
    this.tone(350, 540, 0.055, 'sine', 0.048);
    this.tone(480, 680, 0.06, 'sine', 0.045, 0.04);
  }

  starUp(stars) {
    if (stars >= 3) {
      this.hypeChord('prismatic');
      return;
    }
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((n, i) => {
      this.tone(n, n * 1.015, 0.18, 'triangle', 0.082, i * 0.052, 3400);
    });
  }

  craft() {
    this.tone(440, 880, 0.12, 'sawtooth', 0.046, 0, 2000);
    this.tone(660, 1320, 0.2, 'triangle', 0.075, 0.07, 3400);
    this.tone(1320, 1760, 0.22, 'sine', 0.055, 0.14);
  }

  getNoiseBuffer(big) {
    const dur = big ? 0.34 : 0.14;
    const key = `${this.ctx.sampleRate}_${big ? 'big' : 'small'}`;
    if (!this._noiseBufCache[key]) {
      const len = Math.floor(this.ctx.sampleRate * dur);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.8);
      }
      this._noiseBufCache[key] = buf;
    }
    return this._noiseBufCache[key];
  }

  explode(big = false) {
    if (this.muted || !this.ctx || !this.sfxGain) {
      return;
    }
    const now = performance.now();
    if (now - this.lastExplodeTime < 68 && (!big || this.lastExplodeBig)) {
      return;
    }
    this.lastExplodeTime = now;
    this.lastExplodeBig = Boolean(big);

    const dur = big ? 0.36 : 0.14;
    const src = this.ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(big);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = big ? 560 : 880;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(big ? 0.14 : 0.052, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start();
    if (big) {
      this.tone(140, 42, 0.3, 'sine', 0.1, 0);
    }
  }

  overdrive() {
    [392, 523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((n, i) => {
      this.tone(n, n * 1.06, 0.24, 'sawtooth', 0.048, i * 0.042, 2600);
    });
  }

  bomb() {
    this.explode(true);
    this.tone(185, 44, 0.48, 'sawtooth', 0.115, 0, 860);
    this.tone(880, 1760, 0.34, 'sine', 0.072, 0.07);
    this.tone(1320, 2240, 0.28, 'triangle', 0.048, 0.14, 3800);
  }

  rankUp() {
    [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((n, i) => {
      this.tone(n, n * 1.01, 0.28, 'triangle', 0.088, i * 0.072, 3400);
    });
  }

  damage() {
    this.tone(165, 68, 0.17, 'sawtooth', 0.082, 0, 900);
  }

  victory() {
    [523.25, 659.25, 783.99, 1046.5].forEach((n, i) => {
      this.tone(n, n, 0.22, 'triangle', 0.08, i * 0.082, 3000);
    });
  }

  warpTransition() {
    this.tone(140, 880, 0.65, 'sawtooth', 0.06, 0, 2200);
    this.tone(220, 1320, 0.72, 'triangle', 0.058, 0.14, 2800);
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((n, i) => {
      this.tone(n, n * 1.04, 0.25, 'sine', 0.06, 0.34 + i * 0.085);
    });
  }
}

const SFX = new SoundEngine();
