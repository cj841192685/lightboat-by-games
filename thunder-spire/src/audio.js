// Web Audio API sci-fi arcade synthesizer + adaptive Synthwave BGM for Thunder Spire
const AudioSFX = (() => {
  const MUTE_KEY = 'thunder_spire_muted';
  let ctx = null;
  let muted = false;
  try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch {}

  let lastHoverAt = 0;
  let bgmMode = 'none'; // none | explore | combat | boss
  let bgmTimer = null;
  let bgmStep = 0;
  let bgmMaster = null;
  let userUnlocked = false;

  function ensure() {
    if (muted) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
      } catch {
        return null;
      }
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (!bgmMaster && ctx) {
      bgmMaster = ctx.createGain();
      bgmMaster.gain.setValueAtTime(muted ? 0.0001 : 0.42, ctx.currentTime);
      bgmMaster.connect(ctx.destination);
    }
    return ctx;
  }

  function tone(freq, dur, type = 'triangle', vol = 0.12, endFreq = null, delay = 0, dest = null) {
    const c = ensure();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + Math.min(0.015, dur * 0.22));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(dest || c.destination);
    osc.start(now);
    osc.stop(now + dur + 0.025);
  }

  function filteredTone(freq, dur, type, vol, cutoff, endFreq = null, delay = 0, dest = null) {
    const c = ensure();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const filter = c.createBiquadFilter();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
    }
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + Math.min(0.025, dur * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest || c.destination);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  function noise(dur, vol = 0.1, delay = 0, filterFreq = 600, filterType = 'highpass', dest = null) {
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
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);
    const gain = c.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest || c.destination);
    src.start(now);
  }

  // ===== ADAPTIVE PROCEDURAL COSMIC SYNTHWAVE BGM =====
  // Soft volumes routed through bgmMaster so SFX always stay crisp on top
  const BGM_TRACKS = {
    explore: {
      stepMs: 325, // ~92 BPM eighth-note dreamy cosmic drift
      bass: [146.83, 0, 0, 0, 110.00, 0, 0, 0, 116.54, 0, 0, 0, 130.81, 0, 0, 0],
      arp:  [293.66, 349.23, 440.00, 523.25, 440.00, 349.23, 329.63, 440.00, 349.23, 440.00, 587.33, 523.25, 392.00, 440.00, 523.25, 440.00],
      pad:  [293.66, 0, 0, 0, 0, 0, 0, 0, 233.08, 0, 0, 0, 261.63, 0, 0, 0],
      bassVol: 0.055, arpVol: 0.032, padVol: 0.028, cutoff: 760, hat: false,
    },
    combat: {
      stepMs: 254, // ~118 BPM punchy Synthwave groove
      bass: [110.00, 110.00, 0, 110.00, 130.81, 130.81, 0, 130.81, 98.00, 98.00, 0, 98.00, 123.47, 110.00, 98.00, 82.41],
      arp:  [440.00, 523.25, 659.25, 523.25, 523.25, 659.25, 783.99, 659.25, 392.00, 493.88, 587.33, 493.88, 493.88, 587.33, 659.25, 587.33],
      pad:  [220.00, 0, 0, 0, 261.63, 0, 0, 0, 196.00, 0, 0, 0, 246.94, 0, 0, 0],
      bassVol: 0.072, arpVol: 0.034, padVol: 0.024, cutoff: 1120, hat: true,
    },
    boss: {
      stepMs: 226, // ~132 BPM high-energy heroic Boss synthwave
      bass: [82.41, 82.41, 164.81, 82.41, 87.31, 87.31, 174.61, 87.31, 98.00, 98.00, 196.00, 98.00, 110.00, 98.00, 87.31, 73.42],
      arp:  [329.63, 493.88, 659.25, 783.99, 349.23, 523.25, 698.46, 880.00, 392.00, 587.33, 783.99, 987.77, 659.25, 587.33, 493.88, 440.00],
      pad:  [164.81, 0, 0, 0, 174.61, 0, 0, 0, 196.00, 0, 0, 0, 220.00, 0, 0, 0],
      bassVol: 0.082, arpVol: 0.038, padVol: 0.03, cutoff: 1450, hat: true,
    },
  };

  function tickBgm() {
    if (muted || !userUnlocked || bgmMode === 'none') return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const c = ensure();
    if (!c || c.state !== 'running' || !bgmMaster) return;
    const tr = BGM_TRACKS[bgmMode];
    if (!tr) return;
    const i = bgmStep % 16;
    const stepSec = tr.stepMs / 1000;

    if (tr.bass[i]) {
      filteredTone(tr.bass[i], stepSec * 0.92, bgmMode === 'explore' ? 'triangle' : 'sawtooth', tr.bassVol, tr.cutoff * 0.62, null, 0, bgmMaster);
    }
    if (tr.arp[i]) {
      filteredTone(tr.arp[i], stepSec * (bgmMode === 'explore' ? 1.55 : 0.78), bgmMode === 'explore' ? 'sine' : 'triangle', tr.arpVol, tr.cutoff, null, 0, bgmMaster);
    }
    if (tr.pad[i]) {
      filteredTone(tr.pad[i], stepSec * 3.6, 'sine', tr.padVol, 620, null, 0, bgmMaster);
    }
    if (tr.hat && i % 2 === 1) {
      noise(0.035, bgmMode === 'boss' ? 0.022 : 0.015, 0, 5600, 'highpass', bgmMaster);
    }
    if (bgmMode === 'boss' && (i === 0 || i === 8)) {
      tone(98, 0.14, 'sine', 0.075, 36, 0, bgmMaster);
    } else if (bgmMode === 'combat' && i % 4 === 0) {
      tone(88, 0.11, 'sine', 0.052, 38, 0, bgmMaster);
    }
    bgmStep = (bgmStep + 1) % 64;
  }

  function restartBgmLoop() {
    if (bgmTimer) { clearInterval(bgmTimer); bgmTimer = null; }
    if (muted || !userUnlocked || bgmMode === 'none') return;
    const tr = BGM_TRACKS[bgmMode];
    if (!tr) return;
    bgmTimer = setInterval(tickBgm, tr.stepMs);
  }

  function unlockFromGesture() {
    if (!userUnlocked) {
      userUnlocked = true;
      if (!muted) {
        ensure();
        restartBgmLoop();
      }
    } else if (!muted && ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('pointerdown', unlockFromGesture, { passive: true });
    window.addEventListener('keydown', unlockFromGesture, { passive: true });
  }

  const COMBO_RATIOS = [1.0, 1.122, 1.26, 1.335, 1.498, 1.682, 1.888, 2.0, 2.245];

  return {
    setMuted(v) {
      muted = !!v;
      try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch {}
      if (bgmMaster && ctx) {
        bgmMaster.gain.setTargetAtTime(muted ? 0.0001 : 0.42, ctx.currentTime, 0.04);
      }
      if (muted && bgmTimer) { clearInterval(bgmTimer); bgmTimer = null; }
      else if (!muted && userUnlocked) restartBgmLoop();
    },
    isMuted() { return muted; },
    toggleMute() {
      this.setMuted(!muted);
      return muted;
    },
    setBgmMode(mode) {
      const next = BGM_TRACKS[mode] ? mode : 'none';
      if (bgmMode === next) return;
      bgmMode = next;
      bgmStep = 0;
      restartBgmLoop();
    },
    hover() {
      const now = performance.now();
      if (now - lastHoverAt < 65) return;
      lastHoverAt = now;
      tone(660, 0.038, 'sine', 0.03, 840);
    },
    click() { tone(520, 0.055, 'triangle', 0.068, 740); },
    cardPlay() {
      tone(340, 0.08, 'triangle', 0.06, 780);
      noise(0.06, 0.04, 0, 1800);
    },
    error() { tone(180, 0.14, 'sawtooth', 0.08, 120); },
    draw() { tone(380, 0.055, 'sine', 0.042, 610); },
    attack(heavy = false) {
      if (heavy) {
        tone(220, 0.22, 'sawtooth', 0.14, 54);
        tone(440, 0.16, 'square', 0.09, 108, 0.02);
        tone(95, 0.24, 'sine', 0.15, 36, 0);
        noise(0.18, 0.14, 0, 320);
      } else {
        tone(480, 0.11, 'sawtooth', 0.09, 140);
        noise(0.08, 0.08, 0, 900);
      }
    },
    comboHit(stepIdx = 0, heavy = false, isCrit = false) {
      const ratio = COMBO_RATIOS[Math.min(stepIdx, COMBO_RATIOS.length - 1)];
      const baseF = (heavy ? 240 : 420) * ratio;
      tone(baseF, heavy ? 0.18 : 0.11, 'sawtooth', heavy ? 0.12 : 0.085, Math.max(70, baseF * 0.34));
      tone(520 * ratio, 0.09, 'triangle', 0.06, 720 * ratio, 0.012);
      noise(heavy ? 0.13 : 0.07, heavy ? 0.11 : 0.07, 0, heavy ? 420 : 950);
      if (isCrit) this.crit();
    },
    crit() {
      // Metallic resonance + bright harmonic ring
      tone(1046, 0.22, 'triangle', 0.11, 1568);
      tone(1568, 0.28, 'sine', 0.095, 2093, 0.025);
      tone(523, 0.14, 'square', 0.07, 261, 0);
      noise(0.12, 0.09, 0.01, 2200, 'bandpass');
    },
    shield() {
      tone(340, 0.14, 'triangle', 0.095, 680);
      tone(680, 0.17, 'sine', 0.068, 1020, 0.045);
    },
    shieldBreak() {
      // Crystalline shatter burst
      noise(0.22, 0.15, 0, 2600, 'bandpass');
      [1480, 1175, 880, 622].forEach((f, i) => tone(f, 0.12, 'triangle', 0.085, f * 0.62, i * 0.025));
      tone(170, 0.18, 'sawtooth', 0.1, 58, 0.01);
    },
    killExplosion(isMajor = false) {
      // Deep Sub-bass drop + explosion rumble + metallic triumph chime
      tone(isMajor ? 128 : 108, isMajor ? 0.56 : 0.38, 'sine', isMajor ? 0.22 : 0.18, 26);
      tone(isMajor ? 220 : 185, isMajor ? 0.38 : 0.26, 'sawtooth', 0.13, 38, 0.02);
      noise(isMajor ? 0.45 : 0.30, isMajor ? 0.18 : 0.14, 0.01, 340, 'lowpass');
      if (isMajor) {
        [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.34, 'triangle', 0.08, f * 1.02, 0.12 + i * 0.06));
      } else {
        tone(587, 0.2, 'triangle', 0.075, 880, 0.09);
      }
    },
    hextechDraft(tier = 'silver') {
      if (tier === 'prismatic') {
        [523, 659, 784, 988, 1175, 1568].forEach((f, i) => {
          tone(f, 0.42, 'triangle', 0.085, f * 1.03, i * 0.055);
          tone(f * 0.5, 0.38, 'sine', 0.05, f * 0.5, i * 0.055);
        });
      } else if (tier === 'gold') {
        [440, 554, 659, 880, 1109].forEach((f, i) => tone(f, 0.32, 'triangle', 0.08, f * 1.02, i * 0.05));
      } else {
        [392, 494, 587, 784].forEach((f, i) => tone(f, 0.24, 'sine', 0.075, f * 1.02, i * 0.05));
      }
    },
    statusInject() {
      tone(240, 0.14, 'sawtooth', 0.085, 145);
      tone(310, 0.12, 'square', 0.055, 180, 0.05);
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
