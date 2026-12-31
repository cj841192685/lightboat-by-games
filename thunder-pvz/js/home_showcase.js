// ==================== CINEMATIC THUNDER FIGHTER DEEP-SPACE DEFENSE DIORAMA ====================
// 100% original Thunder Fighter sci-fi spectacle:
// - Seamless full-bleed cosmic nebula + glowing Earth orbital horizon (zero rigid grid box!)
// - Curved Quantum Planetary Defense Barrier arcing ahead of the Federation Carrier Bastion
// - Proportional-scaled V-wedge Starfleet (Hero Fighters + Legendary Mars Titans with ion plumes)
// - Rich continuous authentic Clover bullet symphony (Aurora beams, crescent sword waves,
//   homing light feathers, lightning orbs, triple pulses & Boss return volleys)
// - Colossal Chapter Boss emerging from a layered Crimson-Amethyst Deep-Space Warp Gate

import { Sprites } from './engine.js';
import { UNIT_MAP, ALL_BULLET_SPRITES } from './data_units.js';
import { ENEMIES } from './data_enemies.js';

export class HomeShowcase {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.running = false;
    this.rafId = null;
    this.lastTs = 0;
    this.t = 0;
    this.fireTimer = 0.25;
    this.volleyStep = 0;
    this.overdriveFlash = 0;

    this.bossId = 'boss11';
    this.titanId = 'm02';

    // 3-layer parallax cosmic starfield + subtle twinkling
    this.stars = Array.from({ length: 140 }, (_, i) => {
      const layer = i % 3;
      return {
        x: Math.random(),
        y: Math.random(),
        r: layer === 0 ? 0.7 : layer === 1 ? 1.25 : 2.0,
        spd: layer === 0 ? 0.005 : layer === 1 ? 0.014 : 0.032,
        a: layer === 0 ? 0.28 : layer === 1 ? 0.56 : 0.88,
        tw: Math.random() * Math.PI * 2,
        col: i % 10 === 0 ? '#ffe08a' : i % 6 === 0 ? '#b7a7ff' : i % 13 === 0 ? '#7dd3fc' : '#e2ecff',
      };
    });

    this.shots = [];
    this.beams = [];
    this.orbs = [];
    this.sparks = [];
    this.ripples = [];
    this.enemyShots = [];
    this._featheredCarrier = null;

    this.canvas.addEventListener('pointerdown', () => {
      if (this.running) this.triggerShowcaseOverdrive();
    });

    this._onResize = () => {
      if (this.running) this.resize();
    };
    this._ro = null;
  }

  configure({ bossId = 'boss11', titanId = 'm02' } = {}) {
    this.bossId = ENEMIES[bossId] ? bossId : 'boss11';
    const pickedTitan = UNIT_MAP[titanId] ? titanId : 'm02';
    this.titanId = (pickedTitan === 'm03' || pickedTitan === 'm08') ? 'm02' : pickedTitan;

    ['./assets/maps/bg_01.jpg', './assets/maps/planet.png', './assets/maps/carrier.png'].forEach(p => Sprites.get(p));
    ['p05', 'p01', 'p03', 'p14', 'm03', 'm02', 'm08', this.titanId].forEach(id => {
      if (UNIT_MAP[id]) Sprites.get(UNIT_MAP[id].sprite);
    });
    ['b04', 'a08', 'b02', this.bossId].forEach(id => {
      if (ENEMIES[id]) Sprites.get(ENEMIES[id].sprite);
    });
    ALL_BULLET_SPRITES.forEach(s => Sprites.get(s));
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.resize();
    window.addEventListener('resize', this._onResize);
    if (typeof ResizeObserver !== 'undefined') {
      const target = this.canvas.parentElement || this.canvas;
      this._ro = new ResizeObserver(() => {
        if (this.running) this.resize();
      });
      this._ro.observe(target);
    }
    this.lastTs = performance.now();
    // Pre-seed live mid-flight spectacle so frame 1 is immediately cinematic!
    this.fireLaneSalvo(0);
    this.fireLaneSalvo(2);
    this.fireLaneSalvo(4);
    for (let k = 0; k < 14; k++) this.update(0.035);
    this.loop(this.lastTs);
  }

  stop() {
    this.running = false;
    window.removeEventListener('resize', this._onResize);
    if (this._ro) {
      this._ro.disconnect();
      this._ro = null;
    }
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const parent = this.canvas.parentElement;
    const w = Math.max(280, Math.min(window.innerWidth || 1280, parent?.clientWidth || this.canvas.clientWidth || window.innerWidth || 1280));
    const h = Math.max(320, Math.min(window.innerHeight || 720, parent?.clientHeight || this.canvas.clientHeight || window.innerHeight || 720));
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    this.w = w;
    this.h = h;
    this.dpr = dpr;
  }

  getLayout() {
    const w = this.w, h = this.h;
    const isNarrow = w < 640;
    const sc = isNarrow
      ? Math.max(0.42, Math.min(0.80, w / 680))
      : Math.max(0.76, Math.min(1.42, Math.min(w / 1260, h / 720)));
    const dockH = isNarrow ? Math.min(250, h * 0.34) : 152;
    const skyReserve = isNarrow ? Math.min(245, h * 0.30) : Math.min(245, h * 0.29);
    const bandTop = Math.max(skyReserve, h * 0.30);
    const bandBottom = Math.max(bandTop + 140, h - dockH - 12);
    const bandH = Math.max(140, bandBottom - bandTop);
    const cy = bandTop + bandH * 0.50;
    const laneH = bandH / 5;
    const laneY = (r) => bandTop + (r + 0.5) * laneH;
    const wallX = w * 0.11;
    const rightX = w * 0.89;
    return { w, h, sc, dockH, bandTop, bandBottom, bandH, cy, laneH, laneY, wallX, rightX };
  }

  // Sweeping dynamic V-wedge Starfleet formation (heroic scale + organic space depth!)
  getSquadron(L) {
    const t = this.t;
    const { w } = L;
    return [
      { id: 'p05', lane: 0, x: w * 0.175, y: L.laneY(0.15) + Math.sin(t * 2.4) * 4, isTitan: false, sz: 68 },
      { id: 'p01', lane: 1, x: w * 0.145, y: L.laneY(1.15) + Math.sin(t * 2.8 + 1.1) * 4, isTitan: false, sz: 62 },
      { id: 'm03', lane: 1, x: w * 0.255, y: L.laneY(1.05) + Math.sin(t * 2.1 + 2.0) * 5, isTitan: true, sz: 92 },
      { id: this.titanId, lane: 2, x: w * 0.295, y: L.laneY(2.05) + Math.sin(t * 1.9 + 0.4) * 5, isTitan: true, sz: 108, isFlagship: true },
      { id: 'p03', lane: 3, x: w * 0.155, y: L.laneY(3.05) + Math.sin(t * 2.6 + 3.1) * 4, isTitan: false, sz: 64 },
      { id: 'p14', lane: 3, x: w * 0.245, y: L.laneY(3.15) + Math.sin(t * 2.5 + 4.0) * 4, isTitan: false, sz: 66 },
      { id: 'm08', lane: 4, x: w * 0.195, y: L.laneY(4.0) + Math.sin(t * 2.2 + 5.0) * 4.5, isTitan: true, sz: 90 },
    ];
  }

  // Colossal Boss flanked by 3 clean, generously spaced escort warships
  getEnemyFleet(L) {
    const t = this.t;
    const { w } = L;
    const bossY = L.laneY(2.0) + Math.sin(t * 0.85) * L.laneH * 0.72;
    return {
      boss: { id: this.bossId, x: w * 0.825, y: bossY, lane: 2, sz: 176 },
      escorts: [
        { id: 'b04', lane: 1, x: w * 0.695 + Math.sin(t * 1.05) * 14, y: L.laneY(0.85) + Math.sin(t * 2.5) * 4, hasShield: true, sz: 72 },
        { id: 'a08', lane: 3, x: w * 0.715 + Math.cos(t * 0.9) * 12, y: L.laneY(3.15) + Math.sin(t * 2.3 + 1.5) * 4, hasShield: false, sz: 74 },
        { id: 'b02', lane: 4, x: w * 0.675 + Math.sin(t * 1.2 + 2.1) * 15, y: L.laneY(4.1) + Math.cos(t * 2.6 + 0.8) * 4, hasShield: false, sz: 64 },
      ],
    };
  }

  fireLaneSalvo(stepOverride = null) {
    const L = this.getLayout();
    const sc = L.sc;
    const squad = this.getSquadron(L);
    const fleet = this.getEnemyFleet(L);
    const step = stepOverride !== null ? stepOverride : (this.volleyStep++ % 5);

    if (step === 0) {
      // 暗夜神锋 sweeping 4-blade golden sword wave + 雷霆突击 triple pulse!
      const p01 = squad[1], m03 = squad[2];
      const tgt = fleet.escorts[0];
      this.shots.push({ x: p01.x + 28 * sc, y: p01.y, vx: 660 * sc, vy: 0, tx: tgt.x - 24 * sc, sprite: './assets/bullets/b_p01.png', size: 48 * sc, color: '#b7a7ff' });
      this.shots.push({ x: m03.x + 34 * sc, y: m03.y, vx: 610 * sc, vy: 0, tx: fleet.boss.x - 36 * sc, sprite: './assets/bullets/b_m03.png', size: 84 * sc, color: '#ffe08a', pierce: true });
    } else if (step === 1) {
      // 极光幻影 golden Aurora Beam + 怒火凤凰 blazing Phoenix missile!
      const p05 = squad[0], p03 = squad[4];
      const tgt0 = fleet.escorts[0], tgt3 = fleet.escorts[1];
      this.beams.push({ x1: p05.x + 28 * sc, y1: p05.y, x2: tgt0.x - 18 * sc, y2: tgt0.y, sprite: './assets/bullets/b_p05.png', width: 24 * sc, life: 0.56, maxLife: 0.56 });
      this.burst(tgt0.x - 22 * sc, tgt0.y, '#38bdf8', 11);
      this.shots.push({ x: p03.x + 28 * sc, y: p03.y, vx: 540 * sc, vy: 0, tx: tgt3.x - 20 * sc, sprite: './assets/bullets/b_p03.png', size: 52 * sc, color: '#fb923c' });
    } else if (step === 2) {
      // Center Flagship Titan 5-way fan + twin homing Mars missiles!
      const flagship = squad[3];
      const def = UNIT_MAP[flagship.id];
      for (const ang of [-0.15, -0.075, 0, 0.075, 0.15]) {
        this.shots.push({
          x: flagship.x + 36 * sc, y: flagship.y, vx: Math.cos(ang) * 650 * sc, vy: Math.sin(ang) * 650 * sc,
          tx: fleet.boss.x - 32 * sc, sprite: def.bulletSprite || './assets/bullets/b_m02.png', size: 50 * sc, color: '#38e0ff',
        });
      }
      for (const side of [-1, 1]) {
        this.shots.push({
          x: flagship.x + 24 * sc, y: flagship.y + side * 20 * sc, vx: 420 * sc, vy: side * 145 * sc,
          homing: true, target: fleet.boss, sprite: './assets/bullets/b_m02_mis.png', size: 46 * sc, color: '#b7a7ff',
        });
      }
    } else if (step === 3) {
      // 超荷风暴 jagged chain lightning + virtual-electron plasma orb!
      const p14 = squad[5];
      const tgt3 = fleet.escorts[1];
      this.beams.push({ x1: p14.x + 26 * sc, y1: p14.y, x2: tgt3.x - 16 * sc, y2: tgt3.y, sprite: './assets/bullets/b_p14.png', width: 24 * sc, life: 0.50, maxLife: 0.50 });
      this.beams.push({ x1: tgt3.x, y1: tgt3.y, x2: fleet.boss.x - 24 * sc, y2: fleet.boss.y, sprite: './assets/bullets/b_p14.png', width: 18 * sc, life: 0.42, maxLife: 0.42 });
      this.orbs.push({ x: tgt3.x, y: tgt3.y, sprite: './assets/bullets/b_p14_orb.png', radius: 52 * sc, life: 0.46, maxLife: 0.46 });
      this.burst(tgt3.x, tgt3.y, '#60a5fa', 12);
    } else {
      // 幻翎千影 4 radiant light feathers sweeping across space + Boss crimson counter-bolts!
      const m08 = squad[6];
      const allTgts = [fleet.escorts[2], fleet.boss, fleet.escorts[1], fleet.escorts[0]];
      allTgts.forEach((tgt, i) => {
        this.shots.push({
          x: m08.x + 28 * sc, y: m08.y + (i - 1.5) * 11 * sc, vx: 470 * sc, vy: (i - 1.5) * 85 * sc,
          homing: true, target: tgt, sprite: i % 2 === 0 ? './assets/bullets/b_m08_bz.png' : './assets/bullets/b_m08.png', size: 48 * sc, color: '#f9a8d4',
        });
      });
      for (const offset of [-24, 0, 24]) {
        this.enemyShots.push({
          x: fleet.boss.x - 58 * sc, y: fleet.boss.y + offset * sc,
          vx: -390 * sc, vy: offset * 0.7, color: '#ff5c7a', r: 6.5 * sc,
        });
      }
    }
  }

  triggerShowcaseOverdrive() {
    const L = this.getLayout();
    const sc = L.sc;
    const fleet = this.getEnemyFleet(L);
    this.overdriveFlash = 1.0;
    for (let r = 0; r < 5; r++) {
      this.beams.push({
        x1: L.wallX + 24 * sc, y1: L.laneY(r), x2: fleet.boss.x, y2: L.laneY(r),
        sprite: './assets/bullets/b_p05.png', width: 18 * sc, life: 0.48, maxLife: 0.48,
      });
    }
    this.fireLaneSalvo(0);
    this.fireLaneSalvo(2);
    this.fireLaneSalvo(4);
  }

  burst(x, y, color, count = 10) {
    const sc = this.getLayout().sc;
    this.ripples.push({ x, y, r: 9 * sc, maxR: 52 * sc, color, life: 0.38, maxLife: 0.38 });
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (55 + Math.random() * 165) * sc;
      this.sparks.push({ x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r: (1.6 + Math.random() * 2.5) * sc, color, life: 0.32 + Math.random() * 0.30, maxLife: 0.62 });
    }
  }

  loop(ts) {
    if (!this.running) return;
    const dt = Math.min(0.05, Math.max(0, (ts - this.lastTs) / 1000));
    this.lastTs = ts;
    this.update(dt);
    this.render();
    this.rafId = requestAnimationFrame((n) => this.loop(n));
  }

  update(dt) {
    this.t += dt;
    if (this.overdriveFlash > 0) this.overdriveFlash = Math.max(0, this.overdriveFlash - dt * 2.2);

    for (const st of this.stars) {
      st.x -= st.spd * dt;
      if (st.x < 0) { st.x = 1; st.y = Math.random(); }
    }

    this.fireTimer -= dt;
    if (this.fireTimer <= 0) {
      this.fireTimer = 0.44;
      this.fireLaneSalvo();
    }

    const L = this.getLayout();
    const sc = L.sc;

    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      if (s.homing && s.target) {
        const dx = s.target.x - s.x, dy = s.target.y - s.y;
        const d = Math.hypot(dx, dy) || 1;
        const spd = 610 * sc;
        s.vx += ((dx / d) * spd - s.vx) * Math.min(1, dt * 8.5);
        s.vy += ((dy / d) * spd - s.vy) * Math.min(1, dt * 8.5);
        if (d < 34 * sc) {
          this.burst(s.target.x - 16 * sc, s.target.y, s.color, 9);
          this.shots.splice(i, 1);
          continue;
        }
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (!s.homing && s.x >= (s.tx || L.rightX)) {
        this.burst(s.x, s.y, s.color, 9);
        this.shots.splice(i, 1);
        continue;
      }
      if (s.x > this.w + 60 || s.y < -60 || s.y > this.h + 60) {
        this.shots.splice(i, 1);
      }
    }

    for (let i = this.enemyShots.length - 1; i >= 0; i--) {
      const es = this.enemyShots[i];
      es.x += es.vx * dt;
      es.y += (es.vy || 0) * dt;
      if (es.x <= L.wallX + 36 * sc) {
        this.burst(es.x, es.y, '#38bdf8', 8);
        this.enemyShots.splice(i, 1);
      }
    }

    for (let i = this.beams.length - 1; i >= 0; i--) {
      this.beams[i].life -= dt;
      if (this.beams[i].life <= 0) this.beams.splice(i, 1);
    }
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      this.orbs[i].life -= dt;
      if (this.orbs[i].life <= 0) this.orbs.splice(i, 1);
    }
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      this.ripples[i].life -= dt;
      if (this.ripples[i].life <= 0) this.ripples.splice(i, 1);
    }
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.x += sp.vx * dt; sp.y += sp.vy * dt; sp.life -= dt;
      if (sp.life <= 0) this.sparks.splice(i, 1);
    }
  }

  drawAspect(ctx, img, maxDim) {
    const sc = Math.min(maxDim / img.width, maxDim / img.height);
    const w = img.width * sc, h = img.height * sc;
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
  }

  // Feather the right/top/bottom edges of carrier.png once so it melts organically into space with ZERO hard clip seam!
  getFeatheredCarrier(img) {
    if (this._featheredCarrier) return this._featheredCarrier;
    const off = document.createElement('canvas');
    off.width = img.width;
    off.height = img.height;
    const octx = off.getContext('2d');
    octx.drawImage(img, 0, 0);
    octx.globalCompositeOperation = 'destination-in';
    // Horizontal right-edge smooth fade
    const hMask = octx.createLinearGradient(0, 0, img.width, 0);
    hMask.addColorStop(0, 'rgba(255,255,255,1)');
    hMask.addColorStop(0.58, 'rgba(255,255,255,0.95)');
    hMask.addColorStop(0.84, 'rgba(255,255,255,0.38)');
    hMask.addColorStop(1, 'rgba(255,255,255,0)');
    octx.fillStyle = hMask;
    octx.fillRect(0, 0, img.width, img.height);
    // Vertical top & bottom smooth fade
    const vMask = octx.createLinearGradient(0, 0, 0, img.height);
    vMask.addColorStop(0, 'rgba(255,255,255,0)');
    vMask.addColorStop(0.14, 'rgba(255,255,255,1)');
    vMask.addColorStop(0.86, 'rgba(255,255,255,1)');
    vMask.addColorStop(1, 'rgba(255,255,255,0)');
    octx.fillStyle = vMask;
    octx.fillRect(0, 0, img.width, img.height);
    this._featheredCarrier = off;
    return off;
  }

  drawThrusterPlume(ctx, x, y, len, w, colorInner, colorOuter) {
    const flicker = 0.84 + 0.16 * Math.sin(this.t * 36 + y);
    const L = len * flicker;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createLinearGradient(x, y, x - L, y);
    g.addColorStop(0, colorInner);
    g.addColorStop(0.45, colorOuter);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x, y - w * 0.5);
    ctx.lineTo(x - L, y);
    ctx.lineTo(x, y + w * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  drawHexAura(ctx, x, y, r, color, pulse = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.38);
    ctx.rotate(this.t * 0.25);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const px = Math.cos(a) * (r + pulse), py = Math.sin(a) * (r + pulse);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = color.replace('1)', '0.10)');
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  drawBossBadge(ctx, x, y, name, sc) {
    ctx.save();
    const label = `👑 ${name}`;
    ctx.font = `800 ${Math.round(12 * sc)}px "PingFang SC", "Microsoft YaHei", sans-serif`;
    const tw = ctx.measureText(label).width;
    const pw = tw + 24 * sc;
    const ph = 24 * sc;
    const bx = x - pw / 2;
    const by = y - ph / 2;

    ctx.fillStyle = 'rgba(26, 14, 26, 0.80)';
    ctx.strokeStyle = 'rgba(255, 92, 122, 0.62)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(bx, by, pw, ph, ph / 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffd4dd';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x, y + 0.5);
    ctx.restore();
  }

  render() {
    const ctx = this.ctx;
    const L = this.getLayout();
    const { w, h, sc } = L;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 1. Deep Cosmic Space Backdrop (#090b15 + Thunder Fighter bg_01.jpg + Twin Nebula Atmosphere!)
    ctx.fillStyle = '#090b15';
    ctx.fillRect(0, 0, w, h);
    const bgImg = Sprites.get('./assets/maps/bg_01.jpg');
    if (bgImg) {
      ctx.save();
      ctx.globalAlpha = 0.52;
      // Cover fit without distortion
      const scaleCover = Math.max(w / bgImg.width, h / bgImg.height);
      const dw = bgImg.width * scaleCover, dh = bgImg.height * scaleCover;
      ctx.drawImage(bgImg, (w - dw) / 2, (h - dh) / 2, dw, dh);
      ctx.restore();
    }

    // Twin dramatic space nebulae (Federation sapphire-violet left vs Invasion crimson-amethyst right)
    const leftNeb = ctx.createRadialGradient(w * 0.22, L.cy, 20, w * 0.22, L.cy, w * 0.44);
    leftNeb.addColorStop(0, 'rgba(99, 102, 241, 0.22)');
    leftNeb.addColorStop(0.5, 'rgba(56, 189, 248, 0.08)');
    leftNeb.addColorStop(1, 'rgba(9, 11, 21, 0)');
    ctx.fillStyle = leftNeb;
    ctx.fillRect(0, 0, w, h);

    const rightNeb = ctx.createRadialGradient(w * 0.85, L.cy, 30, w * 0.85, L.cy, w * 0.42);
    rightNeb.addColorStop(0, 'rgba(255, 76, 118, 0.26)');
    rightNeb.addColorStop(0.45, 'rgba(139, 92, 246, 0.14)');
    rightNeb.addColorStop(1, 'rgba(9, 11, 21, 0)');
    ctx.fillStyle = rightNeb;
    ctx.fillRect(0, 0, w, h);

    // Soft top & edge vignette for crisp Hero Title contrast
    const topVig = ctx.createLinearGradient(0, 0, 0, h * 0.34);
    topVig.addColorStop(0, 'rgba(8, 10, 18, 0.72)');
    topVig.addColorStop(1, 'rgba(8, 10, 18, 0)');
    ctx.fillStyle = topVig;
    ctx.fillRect(0, 0, w, h * 0.34);

    // 2. 3-Layer Drifting & Twinkling Parallax Starfield
    for (const st of this.stars) {
      const tw = 0.75 + 0.25 * Math.sin(this.t * 2.2 + st.tw);
      ctx.globalAlpha = st.a * tw;
      ctx.fillStyle = st.col;
      ctx.fillRect(st.x * w, st.y * h, st.r, st.r);
    }
    ctx.globalAlpha = 1;

    // 3. Glowing Earth Orbital Horizon (Upper-Left — completely unobstructed!)
    const planetImg = Sprites.get('./assets/maps/planet.png');
    if (planetImg) {
      ctx.save();
      const px = w * 0.125, py = h * 0.25;
      const pRad = Math.min(w, h) * 0.22;
      const pGlow = ctx.createRadialGradient(px, py, pRad * 0.4, px, py, pRad * 1.55);
      pGlow.addColorStop(0, 'rgba(96, 165, 250, 0.28)');
      pGlow.addColorStop(0.6, 'rgba(129, 140, 248, 0.10)');
      pGlow.addColorStop(1, 'rgba(96, 165, 250, 0)');
      ctx.fillStyle = pGlow;
      ctx.beginPath();
      ctx.arc(px, py, pRad * 1.55, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 0.78;
      ctx.translate(px, py);
      ctx.rotate(this.t * 0.01);
      this.drawAspect(ctx, planetImg, pRad * 2.05);
      ctx.restore();
    }

    // 4. Right Deep-Space Crimson Invasion Warp Gate (Layered rotating energy rings)
    const riftX = w * 0.875, riftY = L.cy;
    ctx.save();
    ctx.translate(riftX, riftY);
    const riftCore = ctx.createRadialGradient(0, 0, 10 * sc, 0, 0, 220 * sc);
    riftCore.addColorStop(0, 'rgba(255, 110, 140, 0.36)');
    riftCore.addColorStop(0.42, 'rgba(168, 85, 247, 0.18)');
    riftCore.addColorStop(1, 'rgba(9, 11, 21, 0)');
    ctx.fillStyle = riftCore;
    ctx.beginPath();
    ctx.arc(0, 0, 220 * sc, 0, Math.PI * 2);
    ctx.fill();

    for (let ring = 0; ring < 3; ring++) {
      ctx.save();
      ctx.rotate(this.t * (ring % 2 === 0 ? 0.32 : -0.46) + ring * 0.9);
      ctx.strokeStyle = ring === 0
        ? 'rgba(255, 92, 122, 0.38)'
        : ring === 1
          ? 'rgba(183, 167, 255, 0.26)'
          : 'rgba(255, 224, 138, 0.18)';
      ctx.lineWidth = (2.2 - ring * 0.4) * sc;
      ctx.setLineDash([34 * sc, 20 * sc]);
      ctx.beginPath();
      ctx.ellipse(0, 0, (66 + ring * 30) * sc, (145 + ring * 36) * sc, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // 5. Federation Orbital Carrier Bastion on Lower-Left Flank (Feathered seamless edge blend!)
    const carrierImg = Sprites.get('./assets/maps/carrier.png');
    if (carrierImg) {
      const feathered = this.getFeatheredCarrier(carrierImg);
      ctx.save();
      ctx.globalAlpha = 0.72;
      ctx.translate(w * 0.045, L.cy + 28 * sc);
      this.drawAspect(ctx, feathered, Math.min(w * 0.30, L.bandH * 1.15));
      ctx.restore();
    }

    // 6. Curved Quantum Planetary Defense Barrier Arc + Feathered Orbital Flight Lines (ZERO rigid box!)
    ctx.save();
    // Subtle luminous curved barrier protecting left flank
    const arcX = w * 0.105;
    const arcGrad = ctx.createLinearGradient(arcX, L.bandTop, arcX, L.bandBottom);
    arcGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
    arcGrad.addColorStop(0.22, 'rgba(183, 167, 255, 0.42)');
    arcGrad.addColorStop(0.5, 'rgba(125, 211, 252, 0.72)');
    arcGrad.addColorStop(0.78, 'rgba(183, 167, 255, 0.42)');
    arcGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.strokeStyle = arcGrad;
    ctx.lineWidth = 2.4 * sc;
    ctx.beginPath();
    ctx.moveTo(arcX - 24 * sc, L.bandTop);
    ctx.quadraticCurveTo(arcX + 38 * sc, L.cy, arcX - 24 * sc, L.bandBottom);
    ctx.stroke();

    // Soft feathered horizontal laser-trajectory guide rails (fade to 0 at both ends — no hard walls!)
    for (let r = 0; r < 5; r++) {
      const ry = L.laneY(r);
      const railGrad = ctx.createLinearGradient(w * 0.12, ry, w * 0.86, ry);
      railGrad.addColorStop(0, 'rgba(183, 167, 255, 0)');
      railGrad.addColorStop(0.18, 'rgba(183, 167, 255, 0.09)');
      railGrad.addColorStop(0.55, 'rgba(183, 167, 255, 0.05)');
      railGrad.addColorStop(0.85, 'rgba(255, 92, 122, 0.08)');
      railGrad.addColorStop(1, 'rgba(255, 92, 122, 0)');
      ctx.strokeStyle = railGrad;
      ctx.lineWidth = 1;
      ctx.setLineDash([10, 14]);
      ctx.beginPath();
      ctx.moveTo(w * 0.12, ry);
      ctx.lineTo(w * 0.86, ry);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();

    // 7. Heroic Thunder Fighter & Mars Titan V-Wedge Fleet!
    const squad = this.getSquadron(L);
    for (const u of squad) {
      const def = UNIT_MAP[u.id];
      const img = def ? Sprites.get(def.sprite) : null;
      const drawSz = u.sz * sc;

      if (u.isTitan) {
        // Luminous radial starlight wing-aura for bipedal Mars Titans (no awkward jet cones!)
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const auraR = (u.isFlagship ? 70 : 54) * sc;
        const g = ctx.createRadialGradient(u.x, u.y, 4 * sc, u.x, u.y, auraR);
        g.addColorStop(0, u.isFlagship ? 'rgba(255, 224, 138, 0.28)' : 'rgba(183, 167, 255, 0.24)');
        g.addColorStop(0.55, u.isFlagship ? 'rgba(183, 167, 255, 0.12)' : 'rgba(56, 189, 248, 0.09)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(u.x, u.y, auraR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Holographic hex-pad beneath Titans
        this.drawHexAura(
          ctx,
          u.x,
          u.y + drawSz * 0.35,
          (u.isFlagship ? 44 : 34) * sc,
          u.isFlagship ? 'rgba(255, 224, 138, 1)' : 'rgba(183, 167, 255, 1)',
          Math.sin(this.t * 3 + u.lane) * 2
        );
      } else {
        // Sleek twin ion thruster exhaust behind aircraft fighters
        this.drawThrusterPlume(
          ctx,
          u.x - drawSz * 0.32,
          u.y - 5 * sc,
          36 * sc,
          6 * sc,
          'rgba(186, 230, 253, 0.72)',
          'rgba(99, 102, 241, 0.28)'
        );
        this.drawThrusterPlume(
          ctx,
          u.x - drawSz * 0.32,
          u.y + 5 * sc,
          36 * sc,
          6 * sc,
          'rgba(186, 230, 253, 0.72)',
          'rgba(99, 102, 241, 0.28)'
        );
      }
      if (!img) continue;

      ctx.save();
      ctx.translate(u.x, u.y);
      if (this.overdriveFlash > 0) {
        ctx.strokeStyle = `rgba(255, 224, 138, ${this.overdriveFlash})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, drawSz * 0.56, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (!u.isTitan) ctx.rotate(Math.PI / 2);
      ctx.shadowColor = u.isFlagship
        ? 'rgba(255, 224, 138, 0.72)'
        : u.isTitan
          ? 'rgba(183, 167, 255, 0.62)'
          : 'rgba(125, 211, 252, 0.45)';
      ctx.shadowBlur = u.isFlagship ? 24 : 16;
      this.drawAspect(ctx, img, drawSz);
      ctx.restore();
    }

    // 8. Enemy Escort Warships & Colossal Chapter Boss on Right Flank!
    const fleet = this.getEnemyFleet(L);
    for (const e of fleet.escorts) {
      const def = ENEMIES[e.id];
      const img = def ? Sprites.get(def.sprite) : null;
      if (!img) continue;
      const drawSz = e.sz * sc;

      // Crimson thruster glow behind enemy ships
      this.drawThrusterPlume(ctx, e.x + drawSz * 0.34, e.y, -38 * sc, 12 * sc, 'rgba(255, 150, 170, 0.55)', 'rgba(255, 92, 122, 0.25)');

      ctx.save();
      ctx.translate(e.x, e.y);
      if (e.hasShield) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.88)';
        ctx.lineWidth = 2.6 * sc;
        ctx.shadowColor = 'rgba(56, 189, 248, 0.7)';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(-6 * sc, 0, drawSz * 0.56, Math.PI * 0.62, Math.PI * 1.38);
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
      ctx.rotate(Math.PI / 2);
      ctx.shadowColor = 'rgba(255, 92, 122, 0.42)';
      ctx.shadowBlur = 14;
      this.drawAspect(ctx, img, drawSz);
      ctx.restore();
    }

    const bossDef = ENEMIES[fleet.boss.id];
    const bossImg = bossDef ? Sprites.get(bossDef.sprite) : null;
    if (bossImg) {
      const bossSz = fleet.boss.sz * sc;
      ctx.save();
      ctx.translate(fleet.boss.x, fleet.boss.y);
      // Boss subtle pulsing threat aura ring
      const pulseR = bossSz * 0.54 + Math.sin(this.t * 2.8) * 4 * sc;
      ctx.strokeStyle = 'rgba(255, 92, 122, 0.42)';
      ctx.lineWidth = 2 * sc;
      ctx.beginPath();
      ctx.arc(0, 0, pulseR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.rotate(Math.PI / 2);
      ctx.shadowColor = 'rgba(255, 76, 118, 0.78)';
      ctx.shadowBlur = 32;
      this.drawAspect(ctx, bossImg, bossSz);
      ctx.restore();

      // Single sleek minimalist Boss callout pill (zero cluttered mini HP bars!)
      this.drawBossBadge(ctx, fleet.boss.x, fleet.boss.y - bossSz * 0.58 - 10 * sc, bossDef.name, sc);
    }

    // 9. Authentic Clover Beams, Plasma Orbs, Bullets, Enemy Shots, Shield Ripples & Sparks!
    for (const b of this.beams) {
      const a = Math.max(0, b.life / b.maxLife);
      const bImg = Sprites.get(b.sprite);
      const dx = b.x2 - b.x1, dy = b.y2 - b.y1;
      const len = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(b.x1, b.y1);
      ctx.rotate(ang + Math.PI / 2);
      ctx.globalCompositeOperation = 'lighter';
      if (bImg && len > 6) ctx.drawImage(bImg, -b.width / 2, -len, b.width, len);
      ctx.restore();
    }

    for (const o of this.orbs) {
      const a = Math.max(0, o.life / o.maxLife);
      const oImg = Sprites.get(o.sprite);
      if (!oImg) continue;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(o.x, o.y);
      ctx.rotate((1 - a) * 3.5);
      ctx.globalCompositeOperation = 'lighter';
      this.drawAspect(ctx, oImg, o.radius * 2 * (0.7 + 0.5 * (1 - a)));
      ctx.restore();
    }

    for (const s of this.shots) {
      const img = Sprites.get(s.sprite);
      if (!img) continue;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(Math.atan2(s.vy, s.vx) + Math.PI / 2);
      ctx.globalCompositeOperation = 'lighter';
      this.drawAspect(ctx, img, s.size);
      ctx.restore();
    }

    for (const es of this.enemyShots) {
      ctx.save();
      ctx.translate(es.x, es.y);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = es.color;
      ctx.beginPath();
      ctx.arc(0, 0, es.r || 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(0, 0, (es.r || 6.5) * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const r of this.ripples) {
      const a = Math.max(0, r.life / r.maxLife);
      ctx.save();
      ctx.globalAlpha = a * 0.78;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 2.2 * sc;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r + (r.maxR - r.r) * (1 - a), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const sp of this.sparks) {
      ctx.globalAlpha = Math.max(0, sp.life / sp.maxLife);
      ctx.fillStyle = sp.color;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = 1;
    ctx.restore();
  }
}
