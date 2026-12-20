// ==================== WEB AUDIO SYNTHESIZER ====================

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.lastShootTime = 0;
    this.lastHitTime = 0;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggle() {
    this.muted = !this.muted;
    return this.muted;
  }

  tone(freq, endFreq, dur, type = 'sine', gain = 0.08, delay = 0) {
    if (this.muted || !this.ctx) {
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
    g.gain.linearRampToValueAtTime(gain, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  shoot() {
    const now = performance.now();
    if (now - this.lastShootTime < 85) {
      return;
    }
    this.lastShootTime = now;
    this.tone(720 + Math.random() * 140, 320, 0.055, 'triangle', 0.028);
  }

  hit() {
    const now = performance.now();
    if (now - this.lastHitTime < 65) {
      return;
    }
    this.lastHitTime = now;
    this.tone(240, 110, 0.045, 'square', 0.022);
  }

  coin() {
    this.tone(987, 1318, 0.08, 'sine', 0.065);
    this.tone(1318, 1760, 0.11, 'sine', 0.055, 0.055);
  }

  buy() {
    this.tone(523, 784, 0.08, 'triangle', 0.065);
  }

  reroll() {
    this.tone(360, 560, 0.06, 'sine', 0.05);
    this.tone(480, 680, 0.06, 'sine', 0.045, 0.045);
  }

  starUp(stars) {
    const notes = stars >= 3 ? [523, 659, 784, 1046, 1318] : [523, 659, 784, 1046];
    notes.forEach((n, i) => {
      this.tone(n, n * 1.02, 0.16, 'triangle', 0.085, i * 0.065);
    });
  }

  craft() {
    this.tone(440, 880, 0.12, 'sawtooth', 0.05);
    this.tone(660, 1320, 0.18, 'triangle', 0.075, 0.08);
  }

  explode(big = false) {
    if (this.muted || !this.ctx) {
      return;
    }
    const dur = big ? 0.34 : 0.14;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.8);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = big ? 520 : 880;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(big ? 0.14 : 0.055, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    src.start();
  }

  overdrive() {
    [392, 523, 659, 784, 1046].forEach((n, i) => {
      this.tone(n, n * 1.08, 0.22, 'sawtooth', 0.05, i * 0.05);
    });
  }

  bomb() {
    this.explode(true);
    this.tone(180, 48, 0.45, 'sawtooth', 0.11);
    this.tone(880, 1760, 0.32, 'sine', 0.07, 0.08);
  }

  rankUp() {
    [523, 659, 784, 1046, 1318, 1568].forEach((n, i) => {
      this.tone(n, n, 0.28, 'triangle', 0.09, i * 0.08);
    });
  }

  damage() {
    this.tone(160, 72, 0.16, 'sawtooth', 0.08);
  }

  victory() {
    [523, 659, 784, 1046].forEach((n, i) => {
      this.tone(n, n, 0.22, 'triangle', 0.08, i * 0.09);
    });
  }

  warpTransition() {
    this.tone(140, 880, 0.65, 'sawtooth', 0.065);
    this.tone(220, 1320, 0.72, 'triangle', 0.06, 0.14);
    [523, 659, 784, 1046, 1318].forEach((n, i) => {
      this.tone(n, n * 1.04, 0.25, 'sine', 0.06, 0.35 + i * 0.09);
    });
  }
}

const SFX = new SoundEngine();
