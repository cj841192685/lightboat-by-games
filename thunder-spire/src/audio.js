// Web Audio API sci-fi arcade synthesizer for Thunder Spire
const AudioSFX = (() => {
  let ctx = null;
  let muted = false;

  function ensure() {
    if (muted) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, dur, type = 'triangle', vol = 0.12, endFreq = null, delay = 0) {
    const c = ensure();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + Math.min(0.015, dur * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function noise(dur, vol = 0.1, delay = 0, highpass = 600) {
    const c = ensure();
    if (!c) return;
    const now = c.currentTime + delay;
    const bufSize = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, bufSize, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufSize);
    const src = c.createBufferSource();
    src.buffer = buf;
    const filter = c.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(highpass, now);
    const gain = c.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    src.start(now);
  }

  return {
    setMuted(v) { muted = !!v; },
    isMuted() { return muted; },
    toggleMute() { muted = !muted; return muted; },
    hover() { tone(660, 0.04, 'sine', 0.035, 820); },
    click() { tone(520, 0.06, 'triangle', 0.07, 740); },
    error() { tone(180, 0.14, 'sawtooth', 0.08, 120); },
    draw() { tone(360, 0.06, 'sine', 0.045, 580); },
    attack(heavy = false) {
      if (heavy) {
        tone(220, 0.22, 'sawtooth', 0.14, 58);
        tone(440, 0.16, 'square', 0.09, 110, 0.02);
        noise(0.18, 0.14, 0, 320);
      } else {
        tone(480, 0.11, 'sawtooth', 0.09, 140);
        noise(0.08, 0.08, 0, 900);
      }
    },
    shield() {
      tone(340, 0.15, 'triangle', 0.1, 680);
      tone(680, 0.18, 'sine', 0.07, 1020, 0.05);
    },
    power() {
      [440, 554, 659, 880].forEach((f, i) => tone(f, 0.22, 'triangle', 0.08, f * 1.04, i * 0.05));
    },
    poison() {
      tone(290, 0.18, 'sine', 0.08, 190);
      noise(0.16, 0.06, 0.02, 1800);
    },
    orb() {
      tone(520, 0.16, 'sine', 0.08, 880);
      tone(780, 0.14, 'triangle', 0.06, 1170, 0.04);
    },
    evoke() {
      tone(640, 0.18, 'sawtooth', 0.1, 1280);
      tone(320, 0.24, 'triangle', 0.1, 160, 0.05);
      noise(0.12, 0.09, 0.03, 700);
    },
    stance(st) {
      if (st === 'wrath') {
        tone(190, 0.26, 'sawtooth', 0.12, 340);
        tone(380, 0.22, 'square', 0.07, 180, 0.06);
      } else if (st === 'divinity') {
        [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.35, 'triangle', 0.09, f, i * 0.045));
      } else {
        tone(440, 0.22, 'sine', 0.08, 523);
        tone(659, 0.24, 'sine', 0.06, 784, 0.06);
      }
    },
    hit() {
      tone(140, 0.18, 'sawtooth', 0.14, 55);
      noise(0.14, 0.14, 0, 260);
    },
    blockHit() {
      tone(580, 0.12, 'triangle', 0.11, 320);
      tone(840, 0.08, 'sine', 0.07, 620, 0.02);
    },
    heal() {
      [523, 659, 784].forEach((f, i) => tone(f, 0.18, 'sine', 0.08, f * 1.06, i * 0.06));
    },
    gold() {
      tone(988, 0.08, 'sine', 0.09, 1318);
      tone(1318, 0.14, 'triangle', 0.08, 1568, 0.06);
    },
    upgrade() {
      tone(440, 0.1, 'square', 0.07, 660);
      tone(880, 0.24, 'triangle', 0.1, 1320, 0.08);
    },
    turnEnd() {
      tone(320, 0.12, 'sine', 0.07, 220);
    },
    victory() {
      [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.3, 'triangle', 0.1, f, i * 0.09));
    },
    defeat() {
      [330, 294, 247, 196].forEach((f, i) => tone(f, 0.35, 'sawtooth', 0.08, f * 0.92, i * 0.12));
    }
  };
})();
