// ==================== PROCEDURAL WEB AUDIO ARCADE SOUNDSCAPE & DYNAMIC PULSE BGM ====================

class ArcadeAudio {
  constructor() {
    this.ctx = null;
    this.masterNode = null;
    this.noiseBuffer = null;
    this.muted = false;
    this.crystalCombo = 0;
    this.lastCrystalTs = 0;
    this.lastCrystalSoundTs = 0;
    this.lastShotTs = 0;
    this.lastHitTs = 0;
    this.lastCritTs = 0;
    this.lastExplosionTs = 0;
    this.lastBigExplosionTs = 0;
    this.bgmTimer = null;
    this.bgmStep = 0;
    this.bgmIntensity = 0; // 0 = normal battle, 1 = huge wave / intense, 2 = boss / overdrive fury
    this.bgmWanted = false;
    this.bgmPaused = false;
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
      // Master DynamicsCompressorNode prevents distortion during dense Overdrive & Musou salvos
      if (typeof this.ctx.createDynamicsCompressor === 'function') {
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-14, this.ctx.currentTime);
        comp.knee.setValueAtTime(12, this.ctx.currentTime);
        comp.ratio.setValueAtTime(8, this.ctx.currentTime);
        comp.attack.setValueAtTime(0.003, this.ctx.currentTime);
        comp.release.setValueAtTime(0.15, this.ctx.currentTime);
        comp.connect(this.ctx.destination);
        this.masterNode = comp;
      } else {
        this.masterNode = this.ctx.destination;
      }
      // Pre-generate reusable 1.5s white noise buffer once (zero GC per explosion!)
      const nLen = Math.max(1, Math.floor(this.ctx.sampleRate * 1.5));
      const nBuf = this.ctx.createBuffer(1, nLen, this.ctx.sampleRate);
      const ch = nBuf.getChannelData(0);
      for (let i = 0; i < nLen; i++) ch[i] = Math.random() * 2 - 1;
      this.noiseBuffer = nBuf;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) {
      this.stopBgm(true);
    } else {
      this.ensure();
      if (this.bgmWanted && !this.bgmPaused) {
        this.startBgm(Boolean(this.bgmIntensity));
      }
    }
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
    g.connect(this.masterNode || ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.025);
  }

  noise({ duration = 0.18, gain = 0.09, filterFreq = 900, filterType = 'lowpass', delay = 0 }) {
    const ctx = this.ensure();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const maxOffset = Math.max(0, this.noiseBuffer.duration - duration - 0.05);
    const offset = Math.random() * maxOffset;
    const flt = ctx.createBiquadFilter();
    flt.type = filterType;
    flt.frequency.setValueAtTime(filterFreq, now);
    if (filterType === 'lowpass') {
      flt.frequency.exponentialRampToValueAtTime(120, now + duration);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(flt);
    flt.connect(g);
    g.connect(this.masterNode || ctx.destination);
    src.start(now, offset, duration + 0.02);
  }

  // Electronic-Rock Arcade BGM: punchy kick/snare/hi-hat groove + driving synth bass + catchy syncopated lead!
  // Seamlessly escalates across 3 intensity tiers: 0=Normal, 1=HugeWave/MidBoss, 2=Overdrive/Boss!
  startBgm(intense = 0) {
    this.bgmWanted = true;
    this.bgmPaused = false;
    this.bgmIntensity = typeof intense === 'number' ? intense : (intense ? 2 : 0);
    if (this.bgmTimer || this.muted) return;
    this.ensure();
    // 16-step A-minor heroic electronic rock groove (138ms per 16th note ≈ 108.7 BPM)
    const bassNormal = [110, 0, 110, 110, 130.81, 0, 146.83, 0, 110, 0, 110, 130.81, 164.81, 0, 146.83, 130.81];
    const bassBoss   = [98, 98, 196, 98, 116.54, 116.54, 130.81, 146.83, 110, 110, 220, 110, 164.81, 146.83, 130.81, 116.54];
    const leadNormal = [440, 0, 523.25, 0, 659.25, 587.33, 523.25, 0, 440, 0, 659.25, 783.99, 659.25, 0, 587.33, 523.25];
    const leadBoss   = [587.33, 0, 659.25, 783.99, 880, 783.99, 659.25, 587.33, 783.99, 0, 880, 1046.5, 987.77, 880, 783.99, 659.25];

    this.bgmTimer = setInterval(() => {
      if (this.muted || this.bgmPaused || !this.ctx || this.ctx.state !== 'running') return;
      const step = this.bgmStep++ % 16;
      const lvl = this.bgmIntensity;

      // 1. Kick drum (four-on-the-floor + syncopated double-kick in Boss/Overdrive!)
      const isKick = (step % 4 === 0) || (lvl >= 1 && step === 10) || (lvl >= 2 && step === 14);
      if (isKick) {
        this.tone({
          type: 'sine',
          freq: lvl >= 2 ? 155 : 138,
          endFreq: 42,
          duration: 0.11,
          gain: lvl >= 2 ? 0.052 : lvl === 1 ? 0.042 : 0.032,
        });
      }

      // 2. Crisp electronic Snare on backbeats 4 & 12
      if (step === 4 || step === 12) {
        this.noise({
          duration: 0.085,
          gain: lvl >= 2 ? 0.028 : lvl === 1 ? 0.022 : 0.015,
          filterFreq: 2200,
          filterType: 'bandpass',
        });
        this.tone({
          type: 'triangle',
          freq: 220,
          endFreq: 115,
          duration: 0.06,
          gain: lvl >= 1 ? 0.020 : 0.013,
        });
      }

      // 3. Closed Hi-hat pulse (8th notes normally, driving 16ths in intense/boss!)
      if (step % 2 === 1 || (lvl >= 2 && step % 2 === 0)) {
        this.noise({
          duration: 0.032,
          gain: lvl >= 2 ? 0.011 : 0.007,
          filterFreq: 7200,
          filterType: 'highpass',
        });
      }

      // 4. Driving electric synth bass
      const bNote = (lvl >= 2 ? bassBoss : bassNormal)[step];
      if (bNote > 0) {
        this.tone({
          type: 'sawtooth',
          freq: bNote,
          endFreq: bNote * 0.98,
          duration: 0.125,
          gain: lvl >= 2 ? 0.028 : lvl === 1 ? 0.022 : 0.017,
          filterFreq: lvl >= 2 ? 620 : lvl === 1 ? 480 : 360,
        });
      }

      // 5. Catchy syncopated heroic lead riff
      const lNote = (lvl >= 2 ? leadBoss : leadNormal)[step];
      if (lNote > 0 && (lvl >= 1 || step % 2 === 0 || step === 5 || step === 11)) {
        this.tone({
          type: lvl >= 2 ? 'sawtooth' : 'triangle',
          freq: lNote,
          endFreq: lNote * 1.005,
          duration: lvl >= 2 ? 0.115 : 0.10,
          gain: lvl >= 2 ? 0.018 : lvl === 1 ? 0.014 : 0.011,
          filterFreq: lvl >= 2 ? 2200 : 1450,
        });
        // Power-chord fifth stab on bar downbeats during intense / boss / overdrive!
        if (lvl >= 1 && (step === 0 || step === 8)) {
          this.tone({
            type: 'sawtooth',
            freq: lNote * 0.75,
            duration: 0.16,
            gain: lvl >= 2 ? 0.015 : 0.010,
            filterFreq: 1300,
          });
        }
      }
    }, 138);
  }

  pauseBgm() {
    this.bgmPaused = true;
  }

  resumeBgm() {
    this.bgmPaused = false;
    if (this.bgmWanted && !this.muted && !this.bgmTimer) {
      this.startBgm(this.bgmIntensity);
    }
  }

  setBgmIntensity(intense) {
    this.bgmIntensity = typeof intense === 'number' ? intense : (intense ? 2 : 0);
  }

  stopBgm(keepWanted = false) {
    if (!keepWanted) {
      this.bgmWanted = false;
      this.bgmPaused = false;
    }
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

  // Crisp metallic bullet-impact SFX chain (45ms throttle prevents audio buzz!)
  playHit(isArmor = false, isCrit = false) {
    const now = performance.now();
    if (now - this.lastHitTs < 45) return;
    this.lastHitTs = now;
    if (isCrit) {
      this.tone({ type: 'triangle', freq: 1180, endFreq: 1760, duration: 0.075, gain: 0.056 });
      this.tone({ type: 'square', freq: 420, endFreq: 180, duration: 0.055, gain: 0.032, filterFreq: 1900 });
      this.noise({ duration: 0.045, gain: 0.036, filterFreq: 3200, filterType: 'bandpass' });
    } else if (isArmor) {
      // Heavy metallic clank on armored hull
      this.tone({ type: 'square', freq: 920, endFreq: 480, duration: 0.055, gain: 0.032, filterFreq: 2100 });
      this.tone({ type: 'triangle', freq: 1420, endFreq: 980, duration: 0.04, gain: 0.024 });
    } else {
      // Tight kinetic alloy hit pop
      this.tone({ type: 'triangle', freq: 460 + Math.random() * 120, endFreq: 170, duration: 0.042, gain: 0.034 });
      this.noise({ duration: 0.032, gain: 0.024, filterFreq: 2400, filterType: 'bandpass' });
    }
  }

  // Distinct heavy armor-plate shatter SFX!
  playArmorBreak() {
    this.noise({ duration: 0.19, gain: 0.088, filterFreq: 2400, filterType: 'bandpass' });
    this.tone({ type: 'sawtooth', freq: 620, endFreq: 160, duration: 0.16, gain: 0.068, filterFreq: 1800 });
    this.tone({ type: 'triangle', freq: 1174.66, endFreq: 1567.98, duration: 0.12, gain: 0.055, delay: 0.035 });
  }

  // Air-drop / UP weapon capsule arrival ping!
  playDropAlert(isUp = false) {
    if (isUp) {
      [783.99, 1046.5, 1318.51].forEach((f, i) => {
        this.tone({ type: 'triangle', freq: f, endFreq: f * 1.06, duration: 0.12, gain: 0.065, delay: i * 0.045 });
      });
    } else {
      this.tone({ type: 'sine', freq: 659.25, endFreq: 987.77, duration: 0.14, gain: 0.06 });
      this.tone({ type: 'triangle', freq: 1318.51, duration: 0.12, gain: 0.05, delay: 0.06 });
    }
  }

  // High-reward ascending chime for mid-air manual crystal snatch (+25% bonus!)
  playGrabCrystal() {
    const scale = [659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98];
    const f = scale[(this.crystalCombo++) % scale.length];
    this.tone({ type: 'sine', freq: f, endFreq: f * 1.25, duration: 0.11, gain: 0.082 });
    this.tone({ type: 'triangle', freq: f * 1.5, endFreq: f * 1.8, duration: 0.12, gain: 0.055, delay: 0.035 });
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
    if (now - this.lastCrystalSoundTs < 48) return;
    this.lastCrystalSoundTs = now;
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
    const now = performance.now();
    if (big) {
      if (now - this.lastBigExplosionTs < 90) return;
      this.lastBigExplosionTs = now;
      this.noise({ duration: 0.45, gain: 0.14, filterFreq: 680 });
      this.tone({ type: 'sawtooth', freq: 145, endFreq: 30, duration: 0.44, gain: 0.12, filterFreq: 550 });
      this.tone({ type: 'triangle', freq: 320, endFreq: 95, duration: 0.22, gain: 0.06, delay: 0.05 });
    } else {
      if (now - this.lastExplosionTs < 55) return;
      this.lastExplosionTs = now;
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

  // Grand orchestral Mars Titan Fusion shockwave chord fanfare!
  playFusion(isHybrid = false) {
    if (isHybrid) {
      [440, 554.37, 659.25, 987.77].forEach((f, i) => {
        this.tone({ type: 'triangle', freq: f, endFreq: f * 1.05, duration: 0.16, gain: 0.075, delay: i * 0.04 });
      });
      return;
    }
    // Deep awakening shockwave boom + triumphant brass-synth power chord + shimmering arpeggio!
    this.noise({ duration: 0.52, gain: 0.14, filterFreq: 1350 });
    this.tone({ type: 'sine', freq: 130, endFreq: 38, duration: 0.52, gain: 0.14 });
    this.tone({ type: 'sawtooth', freq: 196, endFreq: 261.63, duration: 0.55, gain: 0.095, filterFreq: 1100 });
    [261.63, 392.0, 523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, i) => {
      this.tone({ type: i < 3 ? 'sawtooth' : 'triangle', freq: f, endFreq: f * 1.03, duration: 0.38, gain: 0.078, delay: 0.03 + i * 0.042, filterFreq: 2400 });
    });
  }

  // Crisp quantum phase-shift swoosh for Tactical Warp!
  playWarp() {
    this.tone({ type: 'sine', freq: 320, endFreq: 1380, duration: 0.16, gain: 0.085 });
    this.tone({ type: 'triangle', freq: 920, endFreq: 420, duration: 0.14, gain: 0.06, delay: 0.06 });
    this.noise({ duration: 0.12, gain: 0.055, filterFreq: 2400 });
  }

  // Iconic Thunder Fighter "UP!" weapon power-up chime
  playUpCapsule() {
    [587.33, 739.99, 880, 1174.66, 1479.98].forEach((f, i) => {
      this.tone({ type: 'triangle', freq: f, duration: 0.14, gain: 0.078, delay: i * 0.038 });
    });
  }

  // Commander Active Tactical Skill SFX
  playActiveSkill(skillId) {
    if (skillId === 'blackhole') {
      this.tone({ type: 'sawtooth', freq: 180, endFreq: 48, duration: 0.55, gain: 0.11, filterFreq: 520 });
      this.tone({ type: 'sine', freq: 520, endFreq: 160, duration: 0.48, gain: 0.075, delay: 0.05 });
    } else if (skillId === 'timestop') {
      this.tone({ type: 'sine', freq: 1480, endFreq: 240, duration: 0.42, gain: 0.09 });
      this.tone({ type: 'triangle', freq: 740, endFreq: 180, duration: 0.38, gain: 0.07, delay: 0.06 });
    } else if (skillId === 'railgun') {
      this.noise({ duration: 0.45, gain: 0.14, filterFreq: 1800 });
      this.tone({ type: 'sawtooth', freq: 960, endFreq: 120, duration: 0.42, gain: 0.12, filterFreq: 2400 });
    } else {
      [440, 554.37, 659.25, 880].forEach((f, i) => {
        this.tone({ type: 'sine', freq: f, duration: 0.25, gain: 0.075, delay: i * 0.045 });
      });
    }
  }

  // Heavy metallic armor shatter for Boss Sub-Turret break / Meteor Counter-Stun!
  playBossBreak() {
    this.noise({ duration: 0.38, gain: 0.13, filterFreq: 1500 });
    this.tone({ type: 'sawtooth', freq: 380, endFreq: 75, duration: 0.34, gain: 0.11 });
    this.tone({ type: 'triangle', freq: 1046.5, endFreq: 1567.98, duration: 0.22, gain: 0.085, delay: 0.07 });
  }
}

export const AudioFX = new ArcadeAudio();
