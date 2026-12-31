// ==================== 60FPS THUNDER BULLET-HELL COMBAT ENGINE ====================

const VIRTUAL_W = 360;
const VIRTUAL_H = 640;

const IMG_CACHE = {};
function preloadAssets() {
  for (const [k, src] of Object.entries(ASSETS)) {
    const img = new Image();
    img.src = src;
    IMG_CACHE[k] = img;
  }
}

function distToSegmentSq(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 0.0001) {
    const ex = px - x1;
    const ey = py - y1;
    return { distSq: ex * ex + ey * ey, cx: x1, cy: y1, t: 0 };
  }
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  const ex = px - cx;
  const ey = py - cy;
  return { distSq: ex * ex + ey * ey, cx, cy, t };
}

class CombatEngine {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cb = callbacks;
    this.running = false;
    this.paused = false;
    this.rafId = 0;
    this.lastTs = 0;

    this.w = VIRTUAL_W;
    this.h = VIRTUAL_H;
    this.dpr = 1;
    this.scaleX = 1;
    this.scaleY = 1;
    this.autoPilot = true;
    this.speedMult = 1;

    this.pointerActive = false;
    this.activePointerId = null;
    this.pointerX = VIRTUAL_W * 0.5;
    this.pointerY = VIRTUAL_H * 0.76;
    this.dragOffX = 0;
    this.dragOffY = 0;
    this.pointerTargetX = VIRTUAL_W * 0.5;
    this.pointerTargetY = VIRTUAL_H * 0.76;
    this.keys = {};
    this.lastManualState = false;
    this.manualBufferTimer = 0;
    this.aceManualActive = false;
    this.aceFocusStacks = 0;
    this.aceFocusDecayTimer = 0;
    this.aceGrazeShards = 0;
    this.aceGrazeCount = 0;

    this.shockwaves = [];
    this.bombWaves = [];
    this.backlineFlashes = [];
    this.ultimateFx = [];
    this.bossWarningTimer = 0;
    this.bossWarningName = '';
    this.grazeFlash = 0;
    this.lastGrazeFloatAt = -1;
    this.grazeCount = 0;
    this.energySecondUsed = 0;

    this.stars = Array.from({ length: 68 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.7 + Math.random() * 1.6,
      s: 25 + Math.random() * 95,
      a: 0.25 + Math.random() * 0.65,
    }));

    this.bindInputs();
  }

  bindInputs() {
    const getPos = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const cx = e.touches ? e.touches[0].clientX : e.clientX;
      const cy = e.touches ? e.touches[0].clientY : e.clientY;
      return {
        x: ((cx - rect.left) / Math.max(1, rect.width)) * VIRTUAL_W,
        y: ((cy - rect.top) / Math.max(1, rect.height)) * VIRTUAL_H,
      };
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.running) {
        return;
      }
      SFX.unlock();
      if (this.paused) {
        this.setPaused(false, 'manual');
        return;
      }
      const p = getPos(e);
      this.pointerActive = true;
      this.activePointerId = e.pointerId;
      this.pointerX = p.x;
      this.pointerY = p.y;
      this.dragOffX = this.squadX - p.x;
      this.dragOffY = this.squadY - p.y;
      this.pointerTargetX = this.squadX;
      this.pointerTargetY = this.squadY;
      this.manualBufferTimer = 1.2;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch (_) {}
      this.notifyManualControlChange();
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.running || !this.pointerActive || this.paused) {
        return;
      }
      if (this.activePointerId !== null && e.pointerId !== this.activePointerId) {
        return;
      }
      const p = getPos(e);
      this.pointerX = p.x;
      this.pointerY = p.y;
      const minX = 28;
      const maxX = Math.max(minX, this.w - 28);
      const minY = this.h * 0.42;
      const maxY = Math.max(minY, this.h - 110);
      const rawX = p.x + this.dragOffX;
      const rawY = p.y + this.dragOffY;
      const clampedX = Math.max(minX, Math.min(maxX, rawX));
      const clampedY = Math.max(minY, Math.min(maxY, rawY));
      this.pointerTargetX = clampedX;
      this.pointerTargetY = clampedY;
      this.manualBufferTimer = 1.2;
      if (clampedX !== rawX) {
        this.dragOffX = clampedX - p.x;
      }
      if (clampedY !== rawY) {
        this.dragOffY = clampedY - p.y;
      }
    });

    const endPtr = (e) => {
      if (this.activePointerId !== null && e && e.pointerId !== undefined && e.pointerId !== this.activePointerId) {
        return;
      }
      if (this.pointerActive) {
        this.manualBufferTimer = 1.2;
      }
      this.pointerActive = false;
      this.activePointerId = null;
      this.notifyManualControlChange();
    };
    this.canvas.addEventListener('pointerup', endPtr);
    this.canvas.addEventListener('pointercancel', endPtr);

    window.addEventListener('keydown', (e) => {
      if (!this.running || this.paused) {
        return;
      }
      this.keys[e.code] = true;
      if (this.hasDirectManualInput()) {
        this.manualBufferTimer = 1.2;
      }
      this.notifyManualControlChange();
    });
    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
      this.notifyManualControlChange();
    });
    window.addEventListener('blur', () => {
      this.keys = {};
      this.pointerActive = false;
      this.activePointerId = null;
      this.notifyManualControlChange();
    });
  }

  hasDirectManualInput() {
    const k = this.keys;
    return Boolean(
      this.pointerActive
      || k['KeyW'] || k['ArrowUp']
      || k['KeyS'] || k['ArrowDown']
      || k['KeyA'] || k['ArrowLeft']
      || k['KeyD'] || k['ArrowRight']
    );
  }

  isShiftPrecision() {
    return Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight']);
  }

  isManualControlling() {
    return Boolean(this.hasDirectManualInput() || this.manualBufferTimer > 0);
  }

  getAceCritBonus() {
    return Math.min(0.15, this.aceFocusStacks * 0.015);
  }

  notifyManualControlChange() {
    const cur = Boolean(this.running && !this.paused && this.isManualControlling());
    this.aceManualActive = cur;
    if (cur !== this.lastManualState) {
      this.lastManualState = cur;
      if (this.cb.onManualChange) {
        this.cb.onManualChange(cur, this.getAceCritBonus(), this.isShiftPrecision());
      }
    }
  }

  resize() {
    const frame = this.canvas.parentElement;
    if (!frame) {
      return;
    }
    const outer = frame.parentElement;
    if (outer && outer.clientWidth > 0 && outer.clientHeight > 0) {
      const ow = Math.max(180, outer.clientWidth - 8);
      const oh = Math.max(240, outer.clientHeight - 8);
      let targetH = oh;
      let targetW = Math.floor((targetH * 9) / 16);
      if (targetW > ow) {
        targetW = ow;
        targetH = Math.floor((targetW * 16) / 9);
      }
      frame.style.width = `${targetW}px`;
      frame.style.height = `${targetH}px`;
    }
    const rect = frame.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = Math.max(180, Math.floor(rect.width));
    const cssH = Math.max(240, Math.floor(rect.height));
    this.w = VIRTUAL_W;
    this.h = VIRTUAL_H;
    this.dpr = dpr;
    this.scaleX = cssW / VIRTUAL_W;
    this.scaleY = cssH / VIRTUAL_H;
    this.canvas.width = Math.floor(cssW * dpr);
    this.canvas.height = Math.floor(cssH * dpr);
    this.ctx.setTransform(dpr * this.scaleX, 0, 0, dpr * this.scaleY, 0, 0);
    if (this.running && this.paused) {
      this.render();
    }
  }

  startBattle(ctxData) {
    this.resize();
    this.stage = ctxData.stage;
    this.rank = ctxData.rank;
    this.encounterTier = ctxData.encounterTier || null;
    this.encounterAffix = ctxData.encounterAffix || null;
    this.syns = ctxData.syns;
    this.globalBuffs = ctxData.globalBuffs;
    this.env = ctxData.env;
    this.goldAtStart = ctxData.gold;
    this.cmdHpAtStart = ctxData.cmdHp ?? 100;

    // Build frontline & backline fighter runtime objects; sort strongest frontline to index 0 as Center Flagship!
    const rawFront = ctxData.frontUnits.map((u, idx) => this.buildUnitRuntime(u, 'front', idx));
    rawFront.sort((a, b) =>
      (b.stars - a.stars)
      || ((b.def.isMars ? 1 : 0) - (a.def.isMars ? 1 : 0))
      || (b.def.cost - a.def.cost)
      || (b.atk - a.atk)
    );
    this.frontUnits = rawFront;
    this.backUnits = ctxData.backUnits.map((u, idx) => this.buildUnitRuntime(u, 'back', idx));

    const allUnits = [...this.frontUnits, ...this.backUnits];
    let totalShield = ECON.baseSquadShield;
    let itemShieldPct = 0;
    for (const u of allUnits) {
      totalShield += u.hp;
      itemShieldPct += u.hpPct || 0;
    }
    const shieldMult = Math.max(0.35, 1
      + (this.syns.frost ? this.syns.frost.shieldBonus : 0)
      + (this.syns.mars ? this.syns.mars.hpPct : 0)
      + itemShieldPct
      + (this.globalBuffs.shield || 0)
      + (this.env.effect.shieldMult ? this.env.effect.shieldMult - 1 : 0));
    this.maxShield = Math.round(totalShield * shieldMult);
    this.shield = this.maxShield;

    this.squadX = this.w * 0.5;
    this.squadY = this.h * 0.72;
    this.pointerActive = false;
    this.activePointerId = null;
    this.dragOffX = 0;
    this.dragOffY = 0;
    this.pointerTargetX = this.squadX;
    this.pointerTargetY = this.squadY;
    this.keys = {};
    this.lastManualState = false;
    this.manualBufferTimer = 0;
    this.aceManualActive = false;
    this.aceFocusStacks = 0;
    this.aceFocusDecayTimer = 0;
    this.aceGrazeShards = 0;
    this.aceGrazeCount = 0;
    this.invulnTimer = 1.0;

    this.energy = 0;
    this.energySecondUsed = 0;
    this.overdriveTimer = 0;
    this.triggeredOverdrive = false;
    this.rewardOverdriveGranted = false;
    this.tempWeaponUp = 0;
    this.bombs = 1 + (this.env.effect.extraBomb || 0) + (this.globalBuffs.extraBomb || 0);
    this.bombFlash = 0;
    this.grazeFlash = 0;
    this.lastGrazeFloatAt = -1;
    this.grazeCount = 0;
    this.bossWarningTimer = 0;
    this.bossWarningName = '';

    this.timeLeft = this.stage.duration;
    this.elapsed = 0;
    this.bgScroll = 0;
    this.shake = 0;
    this.nightSlashTimer = 2.5;
    this.frostFreezeTimer = 5.0;

    this.pBullets = [];
    this.eBullets = [];
    this.enemies = [];
    this.particles = [];
    this.shockwaves = [];
    this.bombWaves = [];
    this.backlineFlashes = [];
    this.ultimateFx = [];
    this.loots = [];
    this.floats = [];
    this.lightningArcs = [];
    this.lasers = [];
    this.goldEarnedInBattle = 0;
    this.kills = 0;
    this.damageByUid = {};
    for (const u of allUnits) {
      this.damageByUid[u.uid] = { uid: u.uid, defId: u.def.id, name: u.def.name, icon: u.def.icon, stars: u.stars, dmg: 0 };
    }

    // Mars 3-piece: instant Super Overdrive at start
    if (this.syns.mars && this.syns.mars.level >= 3) {
      this.enterOverdrive(true);
    }

    // Build wave spawn queue
    this.spawnQueue = [];
    this.totalExpectedEnemies = 0;
    const totalNormalCount = Math.max(4, this.stage.enemies.reduce((s, g) => s + g.count, 0));
    const spawnStep = Math.max(0.32, (this.stage.duration * 0.36) / totalNormalCount);
    let tCursor = 0.25;
    let seqIdx = 0;
    for (const grp of this.stage.enemies) {
      for (let i = 0; i < grp.count; i++) {
        this.spawnQueue.push({
          time: tCursor,
          kind: 'normal',
          cfg: grp,
          lane: (i + 0.5) / Math.max(1, grp.count),
          seqIdx: seqIdx++,
        });
        this.totalExpectedEnemies++;
        tCursor += spawnStep;
      }
    }
    if (this.stage.boss) {
      this.spawnQueue.push({
        time: 1.4,
        kind: 'boss',
        cfg: this.stage.boss,
        lane: 0.5,
        seqIdx: 999,
      });
      this.totalExpectedEnemies++;
    }
    this.spawnQueue.sort((a, b) => a.time - b.time);
    this.bossRef = null;
    this.initialTotalEnemyHp = Math.max(1, getStageTotalHp(this.stage, this.rank, this.encounterTier, this.encounterAffix));
    this.spawnedTotalHp = 0;

    SFX.setBgmMode(this.stage.type === 'boss' ? 'boss' : 'combat');

    this.running = true;
    this.paused = false;
    this.lastTs = performance.now();
    this.hudTick = 0;
    this.notifyManualControlChange();
    this.loop(this.lastTs);
  }

  buildUnitRuntime(inst, row, slotIdx) {
    const def = UNIT_MAP[inst.defId];
    const starMult = getUnitStarMult(def, inst.stars);
    const empowered = def.prefRow === row;
    const empAtk = empowered ? (row === 'front' ? (ECON.empowerAtkBonus + (this.globalBuffs.frontAmp || 0)) : ECON.empowerAtkBonus) : 0;
    const lastStandActive = Boolean(this.globalBuffs.lastStand && this.cmdHpAtStart <= 40);

    const baseAtk = def.atk * starMult;
    let atkPct = empAtk;
    let dmgPct = (this.globalBuffs.dmg || 0) + (lastStandActive ? 0.35 : 0);
    let ratePct = (empowered && row === 'front' ? ECON.empowerFrontRateBonus : 0) + (this.globalBuffs.rate || 0);
    if (this.globalBuffs.lowCostOverclock && inst.stars >= 3 && def.cost <= 2) {
      dmgPct += 0.45;
      ratePct += 0.3;
    }

    let extraShot = 0;
    let hpFlat = 0;
    let hpPct = 0;
    let critRate = 0.08 + (this.globalBuffs.critRate || 0);
    let critDmg = 1.55 + (this.globalBuffs.critDmg || 0);
    let rampRate = 0;
    let energyPct = 0;
    let goldDrop = def.id === 'p06' ? 0.12 : 0;
    let shieldRegen = 0;
    let shieldRegenPct = 0;
    let odShield = 0;
    let odShieldPct = 0;
    let odDmg = def.id === 'p07' ? 0.35 : 0;
    let itemBossDmg = 0;
    let chainVolt = false;
    let hasStarprism = false;

    for (const itemId of inst.items) {
      const it = ALL_ITEMS[itemId];
      if (!it) {
        continue;
      }
      if (itemId === 'starprism') {
        hasStarprism = true;
      }
      const st = it.stats;
      if (st.atkPct) { atkPct += st.atkPct; }
      if (st.ratePct) { ratePct += st.ratePct; }
      if (st.hpFlat) { hpFlat += st.hpFlat; }
      if (st.hpPct) { hpPct += st.hpPct; }
      if (st.critRate) { critRate += st.critRate; }
      if (st.critDmg) { critDmg += st.critDmg; }
      if (st.extraShot) { extraShot += st.extraShot; }
      if (st.rampRate) { rampRate += st.rampRate; }
      if (st.energyPct) { energyPct += st.energyPct; }
      if (st.goldDrop) { goldDrop += st.goldDrop; }
      if (st.shieldRegen) { shieldRegen += st.shieldRegen; }
      if (st.shieldRegenPct) { shieldRegenPct += st.shieldRegenPct; }
      if (st.odShield) { odShield += st.odShield; }
      if (st.odShieldPct) { odShieldPct += st.odShieldPct; }
      if (st.odDmg) { odDmg += st.odDmg; }
      if (st.bossDmg) { itemBossDmg += st.bossDmg; }
      if (st.goldToDmg) { dmgPct += Math.min(st.goldDmgCap || 0.5, this.goldAtStart * st.goldToDmg); }
      if (st.chainVolt) { chainVolt = true; }
    }

    if (this.syns.federation) {
      ratePct += this.syns.federation.fireRate || 0;
      extraShot += this.syns.federation.extraShot || 0;
      dmgPct += this.syns.federation.dmg || 0;
    }
    if (this.syns.alien) {
      critRate += this.syns.alien.critRate || 0;
      critDmg += this.syns.alien.critDmg || 0;
    }
    if (this.syns.barrage) {
      extraShot += this.syns.barrage.bonusProjectiles || 0;
      atkPct += this.syns.barrage.atkPct || 0;
    }
    if (this.syns.mars) {
      dmgPct += this.syns.mars.allDmg || 0;
      odDmg += this.syns.mars.overdriveBonus || 0;
    }
    if (this.syns.laser && this.syns.laser.dmg) {
      dmgPct += this.syns.laser.dmg;
    }
    if (this.syns.night && this.syns.night.dmg) {
      dmgPct += this.syns.night.dmg;
    }
    if (this.syns.wealth && this.syns.wealth.goldToDmg) {
      dmgPct += Math.min(this.syns.wealth.goldDmgCap || 0.95, this.goldAtStart * this.syns.wealth.goldToDmg);
    }
    if (this.syns.overdrive) {
      energyPct += this.syns.overdrive.energyGain || 0;
      odDmg += this.syns.overdrive.odDmg || 0;
    }
    if (row === 'back') {
      dmgPct += (this.globalBuffs.backAmp || 0);
      ratePct += (this.syns.night ? this.syns.night.supportSpeed || 0 : 0) + (this.globalBuffs.backAmp || 0) * 0.45;
    }

    const baseSalvoInterval = 2.0;
    const supportSkillInterval = def.id === 'm04' ? 4.5 : (def.id === 'p10' ? 4.0 : 0);
    const supportSkillCd = def.id === 'm04' ? 1.8 : (def.id === 'p10' ? 1.6 : 0);

    return {
      uid: inst.uid,
      def,
      stars: inst.stars,
      row,
      slotIdx,
      empowered,
      baseAtk,
      atkPct,
      dmgPct,
      atk: baseAtk * (1 + atkPct) * (1 + dmgPct),
      hp: Math.round(def.hp * starMult + hpFlat),
      hpPct,
      ratePct,
      baseRate: def.rate * (1 + ratePct),
      rampPct: 0,
      rampRate,
      rawCritRate: critRate,
      critRate: Math.min(1.0, critRate),
      critDmg,
      hasStarprism,
      extraShot,
      energyPct,
      goldDrop,
      shieldRegen,
      shieldRegenPct,
      odShield,
      odShieldPct,
      odDmg,
      itemBossDmg,
      chainVolt,
      fireCd: Math.random() * 0.25,
      baseSalvoInterval,
      supportMaxCd: row === 'back' ? Math.max(0.35, baseSalvoInterval / Math.max(0.5, 1 + ratePct)) : 0,
      supportOverflowMult: 1.0,
      supportCd: 0.35 + slotIdx * 0.28,
      supportSkillInterval,
      supportSkillCd,
      x: 0,
      y: 0,
      hitCounter: 0,
    };
  }

  stop() {
    this.running = false;
    this.paused = false;
    this.pointerActive = false;
    this.activePointerId = null;
    this.keys = {};
    this.manualBufferTimer = 0;
    this.notifyManualControlChange();
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  setPaused(paused, source = 'manual') {
    if (!this.running) {
      return false;
    }
    const next = Boolean(paused);
    if (this.paused === next) {
      return this.paused;
    }
    this.paused = next;
    this.lastTs = performance.now();
    if (this.paused) {
      this.pointerActive = false;
      this.activePointerId = null;
      this.keys = {};
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    }
    this.notifyManualControlChange();
    if (this.cb.onPauseChange) {
      this.cb.onPauseChange(this.paused, source);
    }
    if (this.paused) {
      this.render();
    } else if (!this.rafId) {
      this.rafId = requestAnimationFrame((t) => this.loop(t));
    }
    return this.paused;
  }

  togglePause() {
    return this.setPaused(!this.paused, 'manual');
  }

  triggerBomb() {
    if (!this.running || this.paused || this.bombs <= 0) {
      return false;
    }
    this.bombs--;
    this.bombFlash = 0.72;
    this.shake = 18;
    SFX.bomb();

    // Expanding golden-prismatic energy shockwave from flagship!
    this.bombWaves.push({
      x: this.squadX,
      y: this.squadY,
      r: 18,
      maxR: 780,
      life: 0.7,
      maxLife: 0.7,
      coinsConverted: 0,
      bulletHits: 0,
    });

    // Clear all lasers immediately with spark trails
    for (const ls of this.lasers) {
      this.spawnParticles(ls.originX || ls.x, ls.originY || ls.y, '#ffe08a', 8);
    }
    this.lasers = [];

    // Massive AoE damage to all enemies
    const squadPower = Math.max(260, [...this.frontUnits, ...this.backUnits].reduce((s, u) => s + u.atk * u.def.rate, 0));
    const dmg = squadPower * (ECON.bombBaseDmgMult + (this.globalBuffs.bombDmg || 0));
    for (const e of [...this.enemies]) {
      this.damageEnemy(e, dmg, this.frontUnits[0] || this.backUnits[0], true, '#ffe08a', { isProc: true });
    }
    this.addFloat(this.w * 0.5, this.h * 0.4, '💥 终极爆弹 · 敌弹转星币雨！', '#ffe08a', 16);
    return true;
  }

  enterOverdrive(silent = false, customMsg = '') {
    const dur = ECON.overdriveDurationSec * (1 + (this.globalBuffs.odDur || 0));
    this.overdriveTimer = dur;
    this.energy = 100;
    this.triggeredOverdrive = true;
    this.shake = 10;
    SFX.setBgmMode('overdrive');
    if (!silent) {
      SFX.overdrive();
    }
    let heal = 0;
    if (this.syns.overdrive && this.syns.overdrive.level >= 2) {
      heal += Math.round(this.maxShield * 0.25);
    }
    for (const u of [...this.frontUnits, ...this.backUnits]) {
      if (u.odShield) { heal += u.odShield; }
      if (u.odShieldPct) { heal += Math.round(this.maxShield * u.odShieldPct); }
    }
    if (heal > 0) {
      this.shield = Math.min(this.maxShield, this.shield + heal);
      this.addFloat(this.squadX, this.squadY - 40, `+${heal} 护盾`, '#4ade80', 13);
    }
    this.shockwaves.push({
      x: this.squadX, y: this.squadY, r: 16, maxR: 220, life: 0.42, maxLife: 0.42, color: '#ffe08a',
    });
    this.addFloat(this.w * 0.5, this.h * 0.34, customMsg || '⚡ 超级暴走 MAX OVERDRIVE ⚡', '#ffe08a', 17);
    if (this.cb.onOverdrive) {
      this.cb.onOverdrive();
    }
  }

  // FIXED SUB-STEP 2x LOOP: runs 2x update(rawDt) cleanly to eliminate bullet tunneling & AI jitter!
  loop(ts) {
    if (!this.running || this.paused) {
      this.rafId = 0;
      return;
    }
    const rawDt = Math.min(0.033, Math.max(0.001, (ts - this.lastTs) / 1000));
    this.lastTs = ts;

    const steps = this.speedMult >= 2 ? 2 : 1;
    for (let s = 0; s < steps; s++) {
      this.update(rawDt);
      if (!this.running || this.paused) {
        this.rafId = 0;
        return;
      }
    }

    this.render();

    this.hudTick += rawDt;
    if (this.hudTick >= 0.08 && this.cb.onHudUpdate) {
      this.hudTick = 0;
      this.cb.onHudUpdate(this.getHudSnapshot());
    }

    this.rafId = requestAnimationFrame((t) => this.loop(t));
  }

  getHudSnapshot() {
    return {
      shield: Math.max(0, Math.round(this.shield)),
      maxShield: this.maxShield,
      energy: Math.min(100, Math.round(this.energy)),
      overdrive: this.overdriveTimer > 0,
      bombs: this.bombs,
      manualControl: this.isManualControlling(),
      aceCritBonus: this.getAceCritBonus(),
      shiftPrecision: this.isShiftPrecision(),
      timeLeft: Math.max(0, this.timeLeft),
      enemiesLeft: this.enemies.length + this.spawnQueue.length,
      boss: this.bossRef && this.bossRef.hp > 0 ? (() => {
        const b = this.bossRef;
        const bars = b.hpBars || 1;
        const perBar = b.maxHp / bars;
        const curBar = Math.max(1, Math.min(bars, Math.ceil(b.hp / Math.max(1, perBar))));
        const curBarHp = b.hp - (curBar - 1) * perBar;
        const curBarPct = Math.max(0, Math.min(100, (curBarHp / Math.max(1, perBar)) * 100));
        return {
          name: b.name,
          hp: Math.max(0, Math.round(b.hp)),
          maxHp: Math.round(b.maxHp),
          bars,
          curBar,
          curBarPct,
        };
      })() : null,
      backUnits: this.backUnits.map((u) => ({
        uid: u.uid,
        icon: u.def.icon,
        name: u.def.name,
        pct: Math.min(100, Math.round(((u.supportMaxCd - u.supportCd) / Math.max(0.1, u.supportMaxCd)) * 100)),
      })),
      dpsList: Object.values(this.damageByUid).sort((a, b) => b.dmg - a.dmg),
    };
  }

  applyEnemyFreeze(e, duration) {
    if (!e || e.hp <= 0) {
      return false;
    }
    e.chilled = Math.max(e.chilled || 0, Math.max(2.0, duration + 1.0));
    if (e.isBoss) {
      if ((e.freezeImmunity || 0) <= 0) {
        e.frozen = Math.max(e.frozen || 0, Math.min(0.6, duration));
        e.freezeImmunity = 6.0;
        return true;
      }
      return false;
    }
    e.frozen = Math.max(e.frozen || 0, duration);
    return true;
  }

  update(dt) {
    this.elapsed += dt;
    this.timeLeft -= dt;
    this.bgScroll += dt * (this.overdriveTimer > 0 ? 225 : 86);
    if (this.invulnTimer > 0) { this.invulnTimer -= dt; }
    if (this.shake > 0) { this.shake = Math.max(0, this.shake - dt * 28); }
    if (this.bombFlash > 0) { this.bombFlash = Math.max(0, this.bombFlash - dt * 1.45); }
    if (this.grazeFlash > 0) { this.grazeFlash = Math.max(0, this.grazeFlash - dt); }
    if (this.bossWarningTimer > 0) { this.bossWarningTimer = Math.max(0, this.bossWarningTimer - dt); }

    // Manual Ace buffer countdown & Focus stack maintenance
    if (this.hasDirectManualInput()) {
      this.manualBufferTimer = 1.2;
      this.aceFocusDecayTimer = 2.5;
      if (this.aceFocusStacks < 4) {
        this.aceFocusStacks = Math.min(4, this.aceFocusStacks + dt * 2.2);
      }
    } else if (this.manualBufferTimer > 0) {
      this.manualBufferTimer = Math.max(0, this.manualBufferTimer - dt);
      if (this.manualBufferTimer <= 0) {
        this.notifyManualControlChange();
      }
    } else {
      if (this.aceFocusDecayTimer > 0) {
        this.aceFocusDecayTimer -= dt;
      } else if (this.aceFocusStacks > 0) {
        this.aceFocusStacks = Math.max(0, this.aceFocusStacks - dt * 1.8);
      }
    }
    this.aceManualActive = this.isManualControlling();

    if (this.energySecondUsed > 0) {
      const softCap = 14 * (this.env.effect.energyMult || 1.0) * (1 + (this.syns.overdrive ? (this.syns.overdrive.energyGain || 0) : 0));
      this.energySecondUsed = Math.max(0, this.energySecondUsed - softCap * dt);
    }

    // Overdrive countdown & BGM mode sync
    if (this.overdriveTimer > 0) {
      this.overdriveTimer -= dt;
      this.energy = Math.max(0, (this.overdriveTimer / (ECON.overdriveDurationSec * (1 + (this.globalBuffs.odDur || 0)))) * 100);
      if (this.overdriveTimer <= 0) {
        SFX.setBgmMode(this.stage.type === 'boss' ? 'boss' : 'combat');
      }
    }

    // Reward stage (1-2 / 2-2 / 3-2) guaranteed free Super Overdrive midway if not yet triggered!
    if (this.stage.type === 'reward' && !this.rewardOverdriveGranted && this.elapsed >= 5.5) {
      this.rewardOverdriveGranted = true;
      if (this.overdriveTimer <= 0) {
        this.enterOverdrive(false, '🎁 金库能量狂潮 · 免费超级暴走！');
      }
    }

    // Shield regen from items
    let regen = 0;
    for (const u of [...this.frontUnits, ...this.backUnits]) {
      regen += (u.shieldRegen || 0) + (u.shieldRegenPct || 0) * this.maxShield;
    }
    if (regen > 0 && this.shield > 0) {
      this.shield = Math.min(this.maxShield, this.shield + regen * dt);
    }

    // Spawn enemies from queue
    while (this.spawnQueue.length > 0 && this.spawnQueue[0].time <= this.elapsed) {
      const sp = this.spawnQueue.shift();
      this.spawnEnemy(sp);
    }

    // Move player squad
    this.updateSquadMovement(dt);

    // Position frontline: Center Flagship anchored directly on (squadX, squadY), wingmen flanking!
    const fCount = this.frontUnits.length;
    const offsets = fCount === 1
      ? [[0, 0]]
      : fCount === 2
        ? [[0, 0], [38, 12]]
        : fCount === 3
          ? [[0, 0], [-38, 14], [38, 14]]
          : [[0, 0], [-36, 12], [36, 12], [0, 26]];
    this.frontUnits.forEach((u, i) => {
      const off = offsets[i] || [0, 0];
      u.x = Math.max(22, Math.min(this.w - 22, this.squadX + off[0]));
      u.y = Math.max(88, Math.min(this.h - 104, this.squadY + off[1]));
    });

    const featherMult = [...this.frontUnits, ...this.backUnits].some((u) => u.def.id === 'm08') ? 1.25 : 1.0;

    // Frontline shooting
    for (const u of this.frontUnits) {
      u.fireCd -= dt;
      if (u.fireCd <= 0) {
        const odRate = this.overdriveTimer > 0 ? ECON.overdriveRateMult : 1.0;
        const effRate = u.def.rate * (1 + u.ratePct + u.rampPct) * odRate * featherMult;
        u.fireCd = 1 / Math.max(0.6, effRate);
        if (u.rampRate > 0) {
          u.rampPct = Math.min(ECON.gravMaxRampPct || 1.0, u.rampPct + u.rampRate);
          u.atk = u.baseAtk * (1 + u.atkPct + u.rampPct * (ECON.gravSpeedToAtkRatio || 0.35)) * (1 + u.dmgPct);
        }
        this.fireUnitWeapon(u, false);
        SFX.shoot();
      }
    }

    // Backline support units: real visual warp-in showcase (0.55s) + 5-cost full-screen FX!
    for (let i = 0; i < this.backUnits.length; i++) {
      const u = this.backUnits[i];
      u.x = this.w * ((i + 1) / (this.backUnits.length + 1));
      u.y = this.h - 100;
      const odRate = this.overdriveTimer > 0 ? ECON.overdriveRateMult : 1.0;
      const speedFactor = (1 + u.ratePct + u.rampPct) * odRate * featherMult;
      const rawCd = u.baseSalvoInterval / Math.max(0.5, speedFactor);
      u.supportMaxCd = Math.max(0.35, rawCd);
      u.supportOverflowMult = rawCd < 0.35 ? (0.35 / rawCd) : 1.0;
      u.supportCd -= dt;
      if (u.supportCd <= 0) {
        u.supportCd = u.supportMaxCd;
        if (u.rampRate > 0) {
          u.rampPct = Math.min(ECON.gravMaxRampPct || 1.0, u.rampPct + u.rampRate * 3.0 * u.supportOverflowMult);
          u.atk = u.baseAtk * (1 + u.atkPct + u.rampPct * (ECON.gravSpeedToAtkRatio || 0.35)) * (1 + u.dmgPct);
        }
        this.triggerBacklineFlash(u, i);
      }

      // Independent fixed-cooldown utility skill for p10 & m04
      if (u.supportSkillInterval > 0) {
        u.supportSkillCd -= dt;
        if (u.supportSkillCd <= 0) {
          u.supportSkillCd += u.supportSkillInterval;
          if (u.def.id === 'p10') {
            const heal = Math.round(this.maxShield * 0.05);
            this.shield = Math.min(this.maxShield, this.shield + heal);
            this.spawnLoot(u.x, this.h * 0.38, 'coin', true);
            let slowedCount = 0;
            for (const eb of this.eBullets) {
              if (!eb.p10Slowed && Math.hypot(eb.x - this.squadX, eb.y - this.squadY) < 220) {
                eb.vx *= 0.7;
                eb.vy *= 0.7;
                eb.p10Slowed = true;
                eb.color = '#67e8f9';
                slowedCount++;
                this.spawnParticles(eb.x, eb.y, '#67e8f9', 3);
              }
            }
            this.spawnParticles(this.squadX, this.squadY, '#38bdf8', 9);
            if (slowedCount > 0) {
              this.addFloat(this.squadX, this.squadY - 38, `❄️ 冰晶脉冲 · 减速${slowedCount}弹`, '#67e8f9', 11);
            }
          } else if (u.def.id === 'm04') {
            const heal = Math.round(this.maxShield * 0.06);
            this.shield = Math.min(this.maxShield, this.shield + heal);
            for (let c = 0; c < 3; c++) {
              this.spawnLoot(u.x + (c - 1) * 28, this.h * 0.36, 'coin', true);
            }
            for (const e of this.enemies) {
              this.applyEnemyFreeze(e, 1.35);
            }
            this.ultimateFx.push({ kind: 'frost_crack', life: 0.78, maxLife: 0.78, name: u.def.name });
            this.addFloat(this.w * 0.5, this.h * 0.28, '❄️ 冰河领主 · 绝对零度冰封！', '#67e8f9', 14);
          }
        }
      }
    }

    // Update active backline warp-in animations
    for (let i = this.backlineFlashes.length - 1; i >= 0; i--) {
      const bf = this.backlineFlashes[i];
      bf.t += dt;
      if (bf.t >= bf.dur) {
        this.backlineFlashes.splice(i, 1);
      }
    }
    for (let i = this.ultimateFx.length - 1; i >= 0; i--) {
      this.ultimateFx[i].life -= dt;
      if (this.ultimateFx[i].life <= 0) {
        this.ultimateFx.splice(i, 1);
      }
    }

    // Expanding flagship Bomb Shockwaves: sweep and convert ALL enemy bullets into homing golden coins & energy rain!
    for (let i = this.bombWaves.length - 1; i >= 0; i--) {
      const bw = this.bombWaves[i];
      bw.life -= dt;
      const p = 1 - Math.max(0, bw.life / bw.maxLife);
      bw.r = 18 + (bw.maxR - 18) * (1 - Math.pow(1 - p, 2.2));
      for (let k = this.eBullets.length - 1; k >= 0; k--) {
        const eb = this.eBullets[k];
        if (Math.hypot(eb.x - bw.x, eb.y - bw.y) <= bw.r + eb.r) {
          this.spawnParticles(eb.x, eb.y, '#ffe08a', 4);
          bw.bulletHits++;
          // Convert every cleared enemy bullet into auto-homing golden coins (capped +6/bomb) & energy orbs!
          if (bw.coinsConverted < 6 && bw.bulletHits % 3 === 1) {
            bw.coinsConverted++;
            this.loots.push({
              x: eb.x, y: eb.y, vx: (Math.random() - 0.5) * 90, vy: -90 - Math.random() * 60,
              gravity: 280, bounces: 0, kind: 'coin', autoHome: true, spin: Math.random() * 6,
            });
          } else {
            this.loots.push({
              x: eb.x, y: eb.y, vx: (Math.random() - 0.5) * 70, vy: -60 - Math.random() * 40,
              gravity: 220, bounces: 0, kind: 'energy', energyVal: 4, autoHome: true, spin: 0,
            });
          }
          this.eBullets.splice(k, 1);
        }
      }
      if (bw.life <= 0) {
        this.bombWaves.splice(i, 1);
      }
    }

    // Night synergy periodic dimensional slash
    if (this.syns.night && this.syns.night.slash) {
      this.nightSlashTimer -= dt;
      if (this.nightSlashTimer <= 0) {
        const isTwin = this.syns.night.level >= 3;
        this.nightSlashTimer = isTwin ? 2.8 : 4.2;
        const slashDmg = Math.max(120, [...this.frontUnits, ...this.backUnits].reduce((s, u) => s + u.atk * u.def.rate, 0) * 0.45);
        const slashOwner = this.frontUnits[0] || this.backUnits[0];
        if (isTwin) {
          for (const dir of [-1, 1]) {
            this.pBullets.push({
              x: Math.max(24, Math.min(this.w - 24, this.squadX + dir * 34)),
              y: this.squadY - 20, vx: dir * 42, vy: -530, r: 42,
              dmg: slashDmg * 0.65, color: '#ffd97d', kind: 'mars_blade',
              stars: 3, pierce: 99, slicesBullets: true, pelletCount: 2, owner: slashOwner,
            });
          }
        } else {
          this.pBullets.push({
            x: this.squadX, y: this.squadY - 20, vx: 0, vy: -520,
            r: 44, dmg: slashDmg, color: '#c084fc', kind: 'mars_blade',
            stars: 2, pierce: 99, slicesBullets: true, pelletCount: 1, owner: slashOwner,
          });
        }
      }
    }

    // Frost 3-piece periodic freeze pulse
    if (this.syns.frost && this.syns.frost.level >= 2) {
      this.frostFreezeTimer -= dt;
      if (this.frostFreezeTimer <= 0) {
        this.frostFreezeTimer = 5.0;
        for (const e of this.enemies) {
          this.applyEnemyFreeze(e, 1.4);
          e.chilled = Math.max(e.chilled || 0, 3.5);
        }
        this.ultimateFx.push({ kind: 'frost_crack', life: 0.45, maxLife: 0.45, name: '绝对零度' });
        this.addFloat(this.w * 0.5, this.h * 0.28, '❄️ 绝对零度场', '#67e8f9', 13);
      }
    }

    this.updatePlayerBullets(dt);
    this.updateEnemies(dt);
    this.updateEnemyBullets(dt);
    this.updateLoots(dt);

    // Update particles / floats / lightning arcs / shockwaves
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
      }
    }
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      f.y -= 36 * dt;
      f.life -= dt;
      if (f.life <= 0) {
        this.floats.splice(i, 1);
      }
    }
    for (let i = this.lightningArcs.length - 1; i >= 0; i--) {
      this.lightningArcs[i].life -= dt;
      if (this.lightningArcs[i].life <= 0) {
        this.lightningArcs.splice(i, 1);
      }
    }
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      if (sw.life <= 0) {
        this.shockwaves.splice(i, 1);
      } else {
        const p = 1 - sw.life / sw.maxLife;
        sw.r = 22 + (sw.maxR - 22) * (1 - Math.pow(1 - p, 2.4));
      }
    }

    if (this.shield <= 0) {
      this.finishBattle(false, 'shield');
      return;
    }
    if (this.spawnQueue.length === 0 && this.enemies.length === 0) {
      this.finishBattle(true, null);
      return;
    }
    if (this.timeLeft <= 0) {
      this.finishBattle(false, 'timeout');
    }
  }

  triggerBacklineFlash(u, slotIdx) {
    const fromSide = slotIdx % 3 === 0 ? 'left' : (slotIdx % 3 === 2 ? 'right' : 'bottom');
    const hoverX = Math.max(46, Math.min(this.w - 46,
      fromSide === 'left' ? (62 + (slotIdx % 2) * 32)
        : (fromSide === 'right' ? (this.w - 62 - (slotIdx % 2) * 32) : u.x)
    ));
    const hoverY = this.h - 148 - (slotIdx % 2) * 26;
    const startX = fromSide === 'left' ? -36 : (fromSide === 'right' ? this.w + 36 : hoverX);
    const startY = fromSide === 'bottom' ? this.h - 48 : hoverY + 46;

    // Emit bullets directly from the warp-in showcase position!
    const origX = u.x;
    const origY = u.y;
    u.x = hoverX;
    u.y = hoverY;
    this.fireUnitWeapon(u, true);
    u.x = origX;
    u.y = origY;

    this.backlineFlashes.push({
      uid: u.uid,
      sprite: u.def.sprite,
      name: u.def.name,
      skillName: u.def.skillName,
      color: u.def.color,
      isMars: Boolean(u.def.isMars),
      stars: u.stars,
      startX,
      startY,
      hoverX,
      hoverY,
      t: 0,
      dur: 0.55,
    });

    // 5-Cost Legendary Backline Full-Screen Ultimate Showcase!
    if (u.def.id === 'm04') {
      this.ultimateFx.push({ kind: 'frost_crack', life: 0.72, maxLife: 0.72, name: u.def.name });
    } else if (u.def.id === 'm08') {
      this.ultimateFx.push({ kind: 'feather_wings', life: 0.76, maxLife: 0.76, name: u.def.name });
    } else if (u.def.isMars) {
      this.ultimateFx.push({ kind: 'mars_aura', life: 0.52, maxLife: 0.52, color: u.def.color, name: u.def.name });
    }
  }

  // Upgraded Predictive AutoPilot (0.35s forward segment avoidance + safety strictly > loot!) + Shift Precision
  updateSquadMovement(dt) {
    const precision = this.isShiftPrecision();
    const speed = precision ? 148 : 365;
    let manualKey = false;
    let dx = 0;
    let dy = 0;
    if (this.keys['KeyW'] || this.keys['ArrowUp']) { dy -= 1; manualKey = true; }
    if (this.keys['KeyS'] || this.keys['ArrowDown']) { dy += 1; manualKey = true; }
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) { dx -= 1; manualKey = true; }
    if (this.keys['KeyD'] || this.keys['ArrowRight']) { dx += 1; manualKey = true; }

    if (manualKey) {
      const len = Math.hypot(dx, dy) || 1;
      this.squadX += (dx / len) * speed * dt;
      this.squadY += (dy / len) * speed * dt;
    } else if (this.pointerActive) {
      const lerp = Math.min(1, dt * (precision ? 12 : 26));
      this.squadX += (this.pointerTargetX - this.squadX) * lerp;
      this.squadY += (this.pointerTargetY - this.squadY) * lerp;
    } else if (this.autoPilot) {
      // Smooth handover blend after player releases manual control (1.2s grace buffer!)
      const handoverFactor = this.manualBufferTimer > 0.45
        ? 0.0
        : (this.manualBufferTimer > 0 ? (0.45 - this.manualBufferTimer) / 0.45 : 1.0);
      if (handoverFactor > 0.01) {
        // 1. Evaluate 0.35s predictive threat segments from ALL enemy bullets & sweeping lasers!
        let evadeX = 0;
        let evadeY = 0;
        let maxThreat = 0;
        const lookAhead = 0.35;

        for (const eb of this.eBullets) {
          const x2 = eb.x + eb.vx * lookAhead;
          const y2 = eb.y + eb.vy * lookAhead;
          const seg = distToSegmentSq(this.squadX, this.squadY, eb.x, eb.y, x2, y2);
          const dist = Math.sqrt(seg.distSq);
          const safeR = 46 + eb.r;
          if (dist < safeR) {
            const urgency = Math.pow((safeR - dist) / safeR, 1.85);
            maxThreat = Math.max(maxThreat, urgency);
            let nx = this.squadX - seg.cx;
            let ny = this.squadY - seg.cy;
            const nLen = Math.hypot(nx, ny);
            if (nLen < 1) {
              // Perpendicular to bullet velocity, preferring screen interior!
              const bSpd = Math.hypot(eb.vx, eb.vy) || 1;
              const px = -eb.vy / bSpd;
              const py = eb.vx / bSpd;
              const side = (this.squadX < this.w * 0.5 ? 1 : -1) * (px >= 0 ? 1 : -1);
              nx = px * side;
              ny = py * side * 0.5;
            } else {
              nx /= nLen;
              ny /= nLen;
            }
            const weight = urgency * 860;
            evadeX += nx * weight;
            evadeY += ny * weight * 0.72;
          }
        }

        // Sweep lasers predictive avoidance (huge priority!)
        for (const ls of this.lasers) {
          const len = this.h;
          const curAng = ls.angle ?? (Math.PI / 2);
          const futAng = ls.warn > 0 ? curAng : (curAng + (ls.sweepVel || 0) * 0.3);
          for (const ang of [curAng, futAng]) {
            const lx1 = ls.originX ?? ls.x;
            const ly1 = ls.originY ?? ls.y;
            const lx2 = lx1 + Math.cos(ang) * len;
            const ly2 = ly1 + Math.sin(ang) * len;
            const seg = distToSegmentSq(this.squadX, this.squadY, lx1, ly1, lx2, ly2);
            const dist = Math.sqrt(seg.distSq);
            const laserSafe = ls.width * 0.65 + 48;
            if (dist < laserSafe) {
              const urg = Math.min(1.8, (laserSafe - dist) / laserSafe + 0.45);
              maxThreat = Math.max(maxThreat, urg);
              let nx = this.squadX - seg.cx;
              if (Math.abs(nx) < 2) {
                nx = this.squadX >= this.w * 0.5 ? -1 : 1;
              }
              evadeX += Math.sign(nx) * urg * 980;
            }
          }
        }

        // 2. Soft wall repulsion so AI never pins itself in corners
        if (this.squadX < 58) { evadeX += (58 - this.squadX) * 6; }
        if (this.squadX > this.w - 58) { evadeX -= (this.squadX - (this.w - 58)) * 6; }

        // 3. Target alignment & loot pickup ONLY when NOT under immediate bullet threat!
        let goalX = this.w * 0.5 + Math.sin(this.elapsed * 1.1) * (this.w * 0.2);
        let goalY = this.h * 0.72;
        if (this.enemies.length > 0) {
          const focus = (this.bossRef && this.bossRef.hp > 0)
            ? this.bossRef
            : (this.enemies.find((e) => e.y >= 10) || this.enemies[0]);
          goalX = focus.x + Math.sin(this.elapsed * 1.5) * 10;
        }

        // Strict safety > 1-coin priority: only deviate for loot when threat is very low!
        if (maxThreat < 0.22) {
          let bestLoot = null;
          let bestLDist = 185;
          for (const l of this.loots) {
            if (l.autoHome) { continue; }
            const d = Math.hypot(l.x - this.squadX, l.y - this.squadY);
            if (d < bestLDist && l.y > this.h * 0.44 && l.y < this.h - 110) {
              bestLDist = d;
              bestLoot = l;
            }
          }
          if (bestLoot) {
            goalX = bestLoot.x;
            goalY = Math.max(this.h * 0.5, Math.min(this.h - 115, bestLoot.y));
          }
        }

        const goalScale = maxThreat >= 0.35 ? 0.45 : 4.2;
        const vx = ((goalX - this.squadX) * goalScale + evadeX) * handoverFactor;
        const vy = ((goalY - this.squadY) * (maxThreat >= 0.35 ? 0.5 : 3.5) + evadeY) * handoverFactor;
        const vLen = Math.hypot(vx, vy);
        const maxAutoSpeed = maxThreat >= 0.35 ? 360 : 320;
        if (vLen > 1) {
          const clamped = Math.min(maxAutoSpeed, vLen);
          this.squadX += (vx / vLen) * clamped * dt;
          this.squadY += (vy / vLen) * clamped * dt;
        }
      }
    }

    this.squadX = Math.max(28, Math.min(this.w - 28, this.squadX));
    this.squadY = Math.max(this.h * 0.42, Math.min(this.h - 110, this.squadY));
  }

  pickSupportTarget(u) {
    if (!this.enemies || this.enemies.length === 0) {
      return null;
    }
    if (u && u.def && u.def.id === 'p05') {
      let best = this.enemies[0];
      for (const e of this.enemies) {
        if (e.hp > best.hp || (e.hp === best.hp && e.isBoss && !best.isBoss)) {
          best = e;
        }
      }
      return best;
    }
    if (this.bossRef && this.bossRef.hp > 0 && this.enemies.includes(this.bossRef)) {
      return this.bossRef;
    }
    let nearest = this.enemies[0];
    let bestD = Infinity;
    for (const e of this.enemies) {
      const d = Math.hypot(e.x - u.x, e.y - u.y);
      if (d < bestD) {
        bestD = d;
        nearest = e;
      }
    }
    return nearest;
  }

  fireUnitWeapon(u, isSupport) {
    const isOd = this.overdriveTimer > 0;
    const odMult = isOd ? (ECON.overdriveDmgMult + (u.odDmg || 0)) : 1.0;
    const overflowMult = isSupport ? (u.supportOverflowMult || 1.0) : 1.0;
    const salvoFactor = isSupport ? (u.def.rate * u.baseSalvoInterval * (ECON.backlineDpsRatio || 0.88) * overflowMult) : 1.0;
    const shots = 1 + u.extraShot + (this.tempWeaponUp > 0 ? 1 : 0) + (isOd ? 1 : 0);
    const shotScale = 1 + (shots - 1) * (ECON.extraShotDmgScale || 0.22);
    const volleyDmg = u.atk * odMult * salvoFactor * shotScale;
    const pierceBase = (this.syns.laser ? this.syns.laser.pierce : 0);
    const pat = u.def.pattern;
    const col = u.def.color;
    const starScale = u.stars >= 3 ? 1.32 : (u.stars === 2 ? 1.15 : 1.0);

    let baseAng = 0;
    if (isSupport) {
      const tgt = this.pickSupportTarget(u);
      if (tgt) {
        const dx = tgt.x - u.x;
        const dy = tgt.y - (u.y - 16);
        baseAng = Math.max(-1.35, Math.min(1.35, Math.atan2(dx, Math.max(24, -dy))));
      }
    }

    const addB = (cfg) => {
      this.pBullets.push({
        x: u.x, y: u.y - 16, vx: 0, vy: -640, r: 6 * starScale,
        dmg: volleyDmg, color: col, kind: pat,
        stars: u.stars, od: isOd,
        pierce: pierceBase, homing: false, slicesBullets: false,
        pelletCount: 1,
        owner: u, ...cfg,
      });
    };

    if (pat === 'spread' || pat === 'twin') {
      const count = Math.min(7, shots + (pat === 'twin' ? 2 : 1));
      const perDmg = (volleyDmg * 1.04) / count;
      const spread = pat === 'twin' ? 0.085 : 0.095;
      for (let i = 0; i < count; i++) {
        const ang = baseAng + (i - (count - 1) / 2) * spread;
        addB({
          vx: Math.sin(ang) * 630,
          vy: -Math.cos(ang) * 630,
          dmg: perDmg,
          pelletCount: count,
          r: (u.stars >= 3 ? 9 : (u.stars === 2 ? 7.5 : 6)),
        });
      }
    } else if (pat === 'laser' || pat === 'beam') {
      const count = Math.min(4, shots);
      const perDmg = (volleyDmg * (pat === 'beam' ? 1.04 : 1.0)) / count;
      const spacing = isSupport ? 13 : 17;
      const vx = Math.sin(baseAng) * 900;
      const vy = -Math.cos(baseAng) * 900;
      const perpX = Math.cos(baseAng);
      const perpY = Math.sin(baseAng);
      for (let i = 0; i < count; i++) {
        const ox = (i - (count - 1) / 2) * spacing;
        addB({
          x: u.x + perpX * ox,
          y: u.y - 16 + perpY * ox,
          vx,
          vy,
          r: (pat === 'beam' ? 14 : 9) * starScale,
          dmg: perDmg,
          pelletCount: count,
          pierce: pierceBase + (pat === 'beam' ? 6 : 2),
          kind: pat === 'beam' ? 'beam' : 'laser',
        });
      }
    } else if (pat === 'missile' || pat === 'ghost' || pat === 'mars_feather') {
      const count = Math.min(6, shots + (pat === 'mars_feather' ? 3 : 1));
      const perDmg = (volleyDmg * 0.96) / count;
      for (let i = 0; i < count; i++) {
        const ang = baseAng + (i - (count - 1) / 2) * 0.24;
        addB({
          vx: Math.sin(ang) * 425, vy: -Math.cos(ang) * 425,
          r: (pat === 'mars_feather' ? 8.5 : 7.5) * starScale,
          dmg: perDmg,
          pelletCount: count,
          homing: true,
          burn: u.def.id === 'p03' ? 1 : 0,
          split: pat === 'ghost',
          kind: pat,
        });
      }
    } else if (pat === 'crescent' || pat === 'blade' || pat === 'mars_blade') {
      const count = Math.min(4, shots);
      const perDmg = (volleyDmg * 1.02) / count;
      for (let i = 0; i < count; i++) {
        const ang = baseAng + (i - (count - 1) / 2) * 0.10;
        addB({
          vx: Math.sin(ang) * 585, vy: -Math.cos(ang) * 585,
          r: (pat === 'mars_blade' ? 30 : 16) * starScale,
          dmg: perDmg,
          pelletCount: count,
          pierce: pierceBase + (pat === 'mars_blade' ? 8 : 2),
          slicesBullets: pat === 'mars_blade' || u.stars >= 3,
          kind: pat,
        });
      }
    } else if (pat === 'frost' || pat === 'prism' || pat === 'mars_glacier') {
      const count = Math.min(6, shots + (pat === 'mars_glacier' ? 2 : 1));
      const perDmg = (volleyDmg * 0.98) / count;
      for (let i = 0; i < count; i++) {
        const ang = baseAng + (i - (count - 1) / 2) * 0.10;
        addB({
          vx: Math.sin(ang) * 565, vy: -Math.cos(ang) * 565,
          r: (pat === 'mars_glacier' ? 12.5 : 8.5) * starScale,
          dmg: perDmg,
          pelletCount: count,
          frost: true,
          pierce: pierceBase + (pat === 'mars_glacier' ? 3 : 0),
          kind: 'frost',
        });
      }
    } else if (pat === 'flame' || pat === 'mars_phoenix') {
      const count = Math.min(5, shots + 1);
      const perDmg = (volleyDmg * 0.96) / count;
      for (let i = 0; i < count; i++) {
        const ang = baseAng + (i - (count - 1) / 2) * 0.10;
        addB({
          vx: Math.sin(ang) * 580, vy: -Math.cos(ang) * 580,
          r: (pat === 'mars_phoenix' ? 14 : 9.5) * starScale,
          dmg: perDmg,
          pelletCount: count,
          burn: pat === 'mars_phoenix' ? 3 : 2,
          pierce: pierceBase + (pat === 'mars_phoenix' ? 2 : 0),
          kind: 'flame',
        });
      }
    } else if (pat === 'volt') {
      const count = Math.min(4, shots);
      const perDmg = (volleyDmg * 0.95) / count;
      for (let i = 0; i < count; i++) {
        const ang = baseAng + (i - (count - 1) / 2) * 0.11;
        addB({
          vx: Math.sin(ang) * 660, vy: -Math.cos(ang) * 660,
          r: 9.5 * starScale, dmg: perDmg, pelletCount: count, chain: true, kind: 'volt',
        });
      }
    } else if (pat === 'mars_barrage') {
      const fanCount = Math.min(7, 4 + shots);
      const totalProj = fanCount + 2;
      const perDmg = (volleyDmg * 1.06) / totalProj;
      for (let i = 0; i < fanCount; i++) {
        const ang = baseAng + (i - (fanCount - 1) / 2) * 0.085;
        addB({
          vx: Math.sin(ang) * 685, vy: -Math.cos(ang) * 685,
          r: 8.5 * starScale, dmg: perDmg, pelletCount: totalProj, kind: 'spread',
        });
      }
      const mL = baseAng - 0.55;
      const mR = baseAng + 0.55;
      addB({ vx: Math.sin(mL) * 425, vy: -Math.cos(mL) * 425, r: 9 * starScale, dmg: perDmg * 1.15, pelletCount: totalProj, homing: true, kind: 'missile', color: '#ffd97d' });
      addB({ vx: Math.sin(mR) * 425, vy: -Math.cos(mR) * 425, r: 9 * starScale, dmg: perDmg * 1.15, pelletCount: totalProj, homing: true, kind: 'missile', color: '#ffd97d' });
    }
  }

  spawnEnemy(sp) {
    const cfg = sp.cfg;
    const isBoss = sp.kind === 'boss';
    const planeDiff = PLANE_DIFF[this.stage.plane] || PLANE_DIFF[1];
    const effRank = getEffectiveRankMults(this.rank, this.stage.plane);
    const encHpMult = this.encounterTier ? this.encounterTier.hpMult : 1.0;
    const encDmgMult = this.encounterTier ? this.encounterTier.dmgMult : 1.0;
    const affixHp = this.encounterAffix ? (this.encounterAffix.hpMult || 1.0) : 1.0;
    const affixRate = this.encounterAffix ? (this.encounterAffix.fireRateMult || 1.0) : 1.0;

    const hp = Math.round(cfg.hp * effRank.hpMult * planeDiff.hpMult * encHpMult * affixHp);
    const dmg = cfg.dmg * effRank.dmgMult * planeDiff.dmgMult * encDmgMult;
    const fireRate = cfg.fireRate * effRank.rateMult * planeDiff.rateMult * affixRate;
    const x = isBoss ? this.w * 0.5 : (this.w * 0.14 + sp.lane * this.w * 0.72);
    const targetY = isBoss ? this.h * 0.19 : (66 + (Math.random() * 0.22) * this.h);

    const isEliteOrHeavy = !isBoss && (
      ['en_08', 'en_09', 'en_10'].includes(cfg.sprite)
      || (this.stage.enemies && this.stage.enemies.length > 1 && this.stage.enemies.indexOf(cfg) > 0)
      || /首领|重装|重巡|旗舰|母舰|母船|方舟|宝库|统治|毁灭|撕裂|主力|巡洋|审判|猎杀/.test(cfg.name || '')
    );

    // Assign dynamic arcade flight behaviors (goodbye static wooden targets!)
    let moveType = 'hover';
    if (!isBoss && !isEliteOrHeavy) {
      const pool = ['swoop', 'cross', 'flank'];
      moveType = pool[(sp.seqIdx || 0) % pool.length];
    } else if (!isBoss && isEliteOrHeavy) {
      moveType = 'flank';
    }

    const hpBars = isBoss ? Math.max(1, Math.min(3, planeDiff.bossHpBars || this.stage.plane || 1)) : 1;
    const enemy = {
      id: Math.random(),
      isBoss,
      isElite: isEliteOrHeavy,
      hpBars,
      curBarIdx: hpBars,
      lootPinata: Boolean(cfg.lootPinata),
      sprite: cfg.sprite,
      name: cfg.name,
      x: moveType === 'cross' ? ((sp.seqIdx % 2 === 0) ? 28 : this.w - 28) : x,
      y: -58,
      targetY,
      baseX: x,
      moveType,
      moveAge: 0,
      crossDir: (sp.seqIdx % 2 === 0) ? 1 : -1,
      divePhase: 0,
      vx: (Math.random() - 0.5) * 70,
      hp,
      maxHp: hp,
      dmg,
      r: isBoss ? 46 : (isEliteOrHeavy ? 26 : 19),
      fireRate,
      fireCd: isBoss ? 1.55 : (0.85 + Math.random() * 0.9),
      pattern: cfg.pattern || 'aim',
      patterns: cfg.patterns || [cfg.pattern || 'aim'],
      patIdx: 0,
      score: cfg.score || 100,
      hitFlash: 0,
      burnStacks: 0,
      burnPopCd: 0,
      phoenixBurn: null,
      vuln: 0,
      frozen: 0,
      chilled: 0,
      freezeImmunity: 0,
      phase2: false,
      swayPhase: Math.random() * Math.PI * 2,
    };
    this.spawnedTotalHp += hp;
    this.enemies.push(enemy);
    if (isBoss) {
      this.bossRef = enemy;
      this.bossWarningTimer = 0.85;
      this.bossWarningName = enemy.name;
      SFX.bossWarn();
      SFX.setBgmMode('boss');
      this.shake = 12;
    }
  }

  updatePlayerBullets(dt) {
    for (let i = this.pBullets.length - 1; i >= 0; i--) {
      const b = this.pBullets[i];
      if (b.homing && this.enemies.length > 0) {
        let nearest = this.enemies[0];
        let bestD = Infinity;
        for (const e of this.enemies) {
          const d = Math.hypot(e.x - b.x, e.y - b.y);
          if (d < bestD) { bestD = d; nearest = e; }
        }
        const tx = nearest.x - b.x;
        const ty = nearest.y - b.y;
        const len = Math.hypot(tx, ty) || 1;
        b.vx += (tx / len) * 1480 * dt;
        b.vy += (ty / len) * 1480 * dt;
        const spd = Math.hypot(b.vx, b.vy);
        if (spd > 630) {
          b.vx = (b.vx / spd) * 630;
          b.vy = (b.vy / spd) * 630;
        }
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      // Smoke/ember/spark micro trails for iconic missiles, flames, and 2★/3★ shots
      if ((b.kind === 'missile' || b.kind === 'flame' || (b.stars >= 2 && Math.random() < 0.28)) && this.particles.length < 180) {
        if (b.kind === 'missile' && Math.random() < 0.55) {
          this.particles.push({
            x: b.x + (Math.random() - 0.5) * 4, y: b.y + 6,
            vx: (Math.random() - 0.5) * 20, vy: 45 + Math.random() * 35,
            r: b.stars >= 3 ? 3.2 : 2.1,
            color: Math.random() < 0.5 ? 'rgba(255, 195, 110, 0.7)' : 'rgba(200, 214, 235, 0.45)',
            life: 0.22, maxLife: 0.22,
          });
        } else if (b.kind === 'flame' && Math.random() < 0.5) {
          this.particles.push({
            x: b.x + (Math.random() - 0.5) * 6, y: b.y + 4,
            vx: (Math.random() - 0.5) * 26, vy: 35,
            r: b.stars >= 3 ? 3.5 : 2.2,
            color: Math.random() < 0.5 ? '#fde047' : '#f97316',
            life: 0.18, maxLife: 0.18,
          });
        }
      }

      if (b.slicesBullets) {
        for (let k = this.eBullets.length - 1; k >= 0; k--) {
          const eb = this.eBullets[k];
          if (Math.hypot(eb.x - b.x, eb.y - b.y) < b.r + eb.r + 6) {
            this.spawnParticles(eb.x, eb.y, '#ffe08a', 2);
            this.eBullets.splice(k, 1);
          }
        }
      }

      if (b.x < -60 || b.x > this.w + 60 || b.y < -80 || b.y > this.h + 80) {
        this.pBullets.splice(i, 1);
        continue;
      }

      let consumed = false;
      for (const e of [...this.enemies]) {
        if (!e || e.hp <= 0) {
          continue;
        }
        if (b.hitSet && b.hitSet.has(e.id)) {
          continue;
        }
        if (Math.hypot(e.x - b.x, e.y - b.y) < e.r + b.r) {
          const u = b.owner;
          const aceCrit = this.getAceCritBonus();
          const rawCrit = (u ? u.rawCritRate : 0.1) + aceCrit;
          let effCritDmg = u ? u.critDmg : 1.55;
          if (u && u.hasStarprism && rawCrit > 1.0) {
            effCritDmg += (rawCrit - 1.0) * 1.5;
          }
          const isCrit = Math.random() < Math.min(1.0, rawCrit);
          let dmg = b.dmg * (isCrit ? effCritDmg : 1.0);
          if (e.isBoss && this.syns.laser && this.syns.laser.bossDmg) {
            dmg *= (1 + this.syns.laser.bossDmg);
          }
          if (u && u.itemBossDmg && (e.isBoss || e.isElite)) {
            dmg *= (1 + u.itemBossDmg);
          }
          if (e.vuln > 0) {
            dmg *= (1 + (this.syns.alien && this.syns.alien.vuln ? this.syns.alien.vuln : 0.18));
          }
          if (this.syns.frost && this.syns.frost.dmg && (e.frozen > 0 || e.chilled > 0)) {
            dmg *= (1 + this.syns.frost.dmg);
          }
          if (this.syns.alien && this.syns.alien.level >= 2) {
            e.vuln = 3.0;
          }
          if (b.frost) {
            this.applyEnemyFreeze(e, 0.45);
          }

          this.damageEnemy(e, dmg, u, isCrit, b.color, {
            isSplit: Boolean(b.isSplitChild),
            pelletCount: b.pelletCount || 1,
          });

          // Phoenix burn-explode system
          const hasPhoenixSyn = Boolean(this.syns.phoenix);
          const innateBurner = Boolean(u && u.def && (u.def.id === 'p11' || u.def.id === 'm06'));
          const burnAdd = (b.burn || 0) + (hasPhoenixSyn ? 1 : 0);
          if (burnAdd > 0 && (hasPhoenixSyn || innateBurner)) {
            e.burnStacks += burnAdd;
            const threshold = hasPhoenixSyn ? (this.syns.phoenix.level >= 2 ? 4 : 5) : 5;
            if (e.burnStacks >= threshold && (e.burnPopCd || 0) <= 0) {
              e.burnStacks = 0;
              e.burnPopCd = 0.12;
              const rad = hasPhoenixSyn ? this.syns.phoenix.radius : 64;
              const boomDmg = hasPhoenixSyn
                ? (u ? u.atk : 40) * this.syns.phoenix.burnDmg * 2.2
                : (u ? u.atk : 40) * 0.55;
              const isPhoenix3 = Boolean(hasPhoenixSyn && this.syns.phoenix.level >= 2);
              this.spawnParticles(e.x, e.y, '#fb923c', hasPhoenixSyn ? 14 : 9);
              this.addFloat(e.x, e.y - 16, hasPhoenixSyn ? '🔥 燃爆!' : '🔥 小燃爆!', '#fb923c', hasPhoenixSyn ? 12 : 11);
              for (const other of [...this.enemies]) {
                if (Math.hypot(other.x - e.x, other.y - e.y) <= rad) {
                  this.damageEnemy(other, boomDmg, u, false, '#fb923c', { isProc: true });
                  if (isPhoenix3 && other.hp > 0) {
                    other.phoenixBurn = {
                      dur: 3.0,
                      tickCd: 0.5,
                      dps: Math.max((other.phoenixBurn ? other.phoenixBurn.dps : 0), (u ? u.atk : 40) * 0.65),
                      owner: u,
                    };
                  }
                }
              }
            }
          }

          // Chain lightning
          const hasInnateChain = Boolean(b.chain);
          const hasVoltProc = Boolean(isCrit && u && u.chainVolt);
          if (hasInnateChain && hasVoltProc) {
            this.triggerChainLightning(e, dmg * 0.55 * 1.25, u, 5, b.stars || 1);
          } else if (hasInnateChain || hasVoltProc) {
            this.triggerChainLightning(e, dmg * 0.55, u, 3, b.stars || 1);
          }

          // Ghost split
          if (b.split && !b.isSplitChild && !b.hasSplit) {
            b.hasSplit = true;
            for (const dir of [-1, 1]) {
              this.pBullets.push({
                x: b.x, y: b.y, vx: dir * 240, vy: -320, r: 5.5,
                dmg: b.dmg * 0.55, color: '#e879f9', kind: 'ghost', stars: b.stars || 1,
                homing: true, isSplitChild: true, pierce: 0, pelletCount: 2, owner: u,
              });
            }
          }

          if (b.pierce > 0) {
            b.pierce--;
            if (!b.hitSet) { b.hitSet = new Set(); }
            b.hitSet.add(e.id);
          } else {
            consumed = true;
            break;
          }
        }
      }
      if (consumed) {
        this.pBullets.splice(i, 1);
      }
    }
  }

  triggerChainLightning(sourceEnemy, dmg, owner, maxJumps = 3, stars = 1) {
    let jumps = 0;
    for (const target of [...this.enemies]) {
      if (!target || target.id === sourceEnemy.id || target.hp <= 0) {
        continue;
      }
      if (Math.hypot(target.x - sourceEnemy.x, target.y - sourceEnemy.y) < 215) {
        this.lightningArcs.push({ x1: sourceEnemy.x, y1: sourceEnemy.y, x2: target.x, y2: target.y, life: 0.16, stars });
        this.damageEnemy(target, dmg, owner, false, '#60a5fa', { isProc: true });
        jumps++;
        if (jumps >= maxJumps) {
          break;
        }
      }
    }
    if (jumps === 0 && sourceEnemy && sourceEnemy.hp > 0) {
      this.lightningArcs.push({
        x1: sourceEnemy.x - 18, y1: sourceEnemy.y - 18,
        x2: sourceEnemy.x + 18, y2: sourceEnemy.y + 18,
        life: 0.16, stars,
      });
      const soloMult = maxJumps > 3 ? 0.8 : 0.65;
      this.damageEnemy(sourceEnemy, dmg * soloMult, owner, false, '#60a5fa', { isProc: true });
    }
  }

  damageEnemy(e, dmg, owner, isCrit, color, opts = {}) {
    if (e.hp <= 0) {
      return;
    }
    e.hp -= dmg;
    e.hitFlash = 0.08;
    if (isCrit) {
      SFX.critHit();
    } else {
      SFX.hit();
    }

    if (owner && this.damageByUid[owner.uid]) {
      this.damageByUid[owner.uid].dmg += dmg;
    }

    if (this.overdriveTimer <= 0) {
      const eMult = (this.env.effect.energyMult || 1.0) * (1 + (owner ? owner.energyPct : 0));
      let baseGain = e.isBoss ? 0.55 : 0.9;
      if (opts.isProc || opts.isSplit) {
        baseGain *= 0.22;
      } else if (opts.pelletCount && opts.pelletCount > 1) {
        baseGain *= Math.max(0.28, 1 / Math.pow(opts.pelletCount, 0.7));
      }
      const rawGain = baseGain * eMult;
      const softCap = 14 * (this.env.effect.energyMult || 1.0) * (1 + (this.syns.overdrive ? (this.syns.overdrive.energyGain || 0) : 0));
      const room = Math.max(0, softCap - (this.energySecondUsed || 0));
      const effGain = rawGain <= room ? rawGain : (room + (rawGain - room) * 0.15);
      this.energySecondUsed = (this.energySecondUsed || 0) + effGain;
      this.energy = Math.min(100, this.energy + effGain);
      if (this.energy >= 100) {
        this.enterOverdrive(false);
      }
    }

    if (isCrit || e.isBoss || Math.random() < 0.2) {
      this.addFloat(
        e.x + (Math.random() - 0.5) * 20,
        e.y - 10,
        `${formatCompactNum(dmg)}${isCrit ? '!' : ''}`,
        isCrit ? '#ffe08a' : (color || '#fff'),
        isCrit ? 13.5 : 10
      );
    }

    if (e.hp <= 0) {
      const idx = this.enemies.indexOf(e);
      if (idx !== -1) {
        this.enemies.splice(idx, 1);
      }
      if (this.bossRef === e) {
        this.bossRef = null;
      }
      this.kills++;
      this.shake = Math.max(this.shake, e.isBoss ? 18 : 5.5);
      SFX.explode(e.isBoss);
      SFX.killCombo();
      this.spawnParticles(e.x, e.y, e.isBoss ? '#ffe08a' : '#ff6b81', e.isBoss ? 38 : 14);

      // Loot drops!
      const lootMult = (this.env.effect.lootMult || 1.0) * (this.encounterAffix && this.encounterAffix.doubleCoin ? 2.0 : 1.0);
      let goldChance = 0.16 + (this.globalBuffs.goldDrop || 0) + (this.encounterAffix ? (this.encounterAffix.goldBonus || 0) : 0);
      if (this.syns.wealth) { goldChance += this.syns.wealth.goldChance; }
      for (const u of [...this.frontUnits, ...this.backUnits]) {
        goldChance += u.goldDrop || 0;
      }
      goldChance *= lootMult;

      if (e.isBoss) {
        for (let k = 0; k < 8; k++) {
          this.spawnLoot(e.x + (Math.random() - 0.5) * 70, e.y + (Math.random() - 0.5) * 40, 'coin', true);
        }
      } else if (e.lootPinata) {
        // 1-2 / 2-2 / 3-2 Golden Treasure Vault Fountain! Physical bouncing glowing coins + guaranteed free Overdrive!
        const isBigVault = e.r >= 24 || /宝|库|方舟|母船|旗舰/.test(e.name || '');
        const coinCnt = isBigVault ? 8 : 2;
        for (let k = 0; k < coinCnt; k++) {
          this.spawnLoot(e.x + (Math.random() - 0.5) * 36, e.y + (Math.random() - 0.5) * 18, 'coin', true);
        }
        if (isBigVault) {
          this.shake = Math.max(this.shake, 11);
          this.shockwaves.push({ x: e.x, y: e.y, r: 16, maxR: 150, life: 0.42, maxLife: 0.42, color: '#ffe08a' });
          this.addFloat(e.x, e.y - 16, '💰 金库炸裂 · 星币狂喷！', '#ffe08a', 14);
          if (!this.rewardOverdriveGranted) {
            this.rewardOverdriveGranted = true;
            this.spawnLoot(e.x, e.y, 'super_od', true);
          }
        } else if (Math.random() < 0.42) {
          this.spawnLoot(e.x, e.y, Math.random() < 0.55 ? 'energy' : 'shield', true);
        }
      } else {
        if (Math.random() < Math.min(0.88, goldChance)) {
          this.spawnLoot(e.x, e.y, 'coin', true);
        }
        if (this.encounterAffix && this.encounterAffix.energyBonus && Math.random() < 0.45) {
          this.spawnLoot(e.x + 8, e.y, 'energy', false);
        }
        const r = Math.random();
        if (r < 0.14 * lootMult) {
          this.spawnLoot(e.x + 10, e.y, 'energy', false);
        } else if (r < 0.22 * lootMult) {
          this.spawnLoot(e.x - 10, e.y, 'up', false);
        } else if (r < 0.29 * lootMult) {
          this.spawnLoot(e.x, e.y + 8, 'shield', false);
        }
      }
    }
  }

  spawnLoot(x, y, kind, bouncy = false) {
    if (bouncy || kind === 'coin' || kind === 'super_od') {
      this.loots.push({
        x, y,
        vx: (Math.random() - 0.5) * (kind === 'coin' ? 165 : 95),
        vy: -(110 + Math.random() * 115),
        gravity: 390,
        bounces: kind === 'coin' ? 1 : 0,
        floorY: Math.min(this.h - 140, y + 90 + Math.random() * 75),
        kind,
        autoHome: false,
        homeDelay: kind === 'coin' ? 0.42 : 0.25,
        spin: Math.random() * Math.PI * 2,
      });
      return;
    }
    this.loots.push({
      x, y,
      vx: (Math.random() - 0.5) * 55,
      vy: 72 + Math.random() * 45,
      gravity: 0,
      bounces: 0,
      kind,
      autoHome: false,
      homeDelay: 0,
      spin: 0,
    });
  }

  triggerBossPhaseShockwave(boss, color = '#ffe08a') {
    this.shockwaves.push({
      x: boss.x, y: boss.y, r: 22, maxR: 205, life: 0.52, maxLife: 0.52, color,
    });
    for (let k = this.eBullets.length - 1; k >= 0; k--) {
      const eb = this.eBullets[k];
      if (Math.hypot(eb.x - boss.x, eb.y - boss.y) <= 190) {
        this.spawnParticles(eb.x, eb.y, '#ffe08a', 3);
        this.eBullets.splice(k, 1);
      }
    }
    SFX.phaseBreak();
  }

  updateEnemies(dt) {
    const frostSlow = this.syns.frost ? this.syns.frost.slow : 0;

    for (const e of [...this.enemies]) {
      if (!e || e.hp <= 0) {
        continue;
      }
      if (e.hitFlash > 0) { e.hitFlash -= dt; }
      if (e.burnPopCd > 0) { e.burnPopCd = Math.max(0, e.burnPopCd - dt); }
      if (e.vuln > 0) { e.vuln -= dt; }
      if (e.frozen > 0) { e.frozen = Math.max(0, e.frozen - dt); }
      if (e.chilled > 0) { e.chilled = Math.max(0, e.chilled - dt); }
      if (e.freezeImmunity > 0) { e.freezeImmunity = Math.max(0, e.freezeImmunity - dt); }

      if (e.phoenixBurn) {
        e.phoenixBurn.dur -= dt;
        e.phoenixBurn.tickCd -= dt;
        if (e.phoenixBurn.tickCd <= 0) {
          e.phoenixBurn.tickCd += 0.5;
          this.spawnParticles(e.x + (Math.random() - 0.5) * 14, e.y + (Math.random() - 0.5) * 14, '#fb7185', 3);
          this.damageEnemy(e, e.phoenixBurn.dps * 0.5, e.phoenixBurn.owner, false, '#fb7185', { isProc: true });
          if (e.hp <= 0) {
            continue;
          }
        }
        if (e.phoenixBurn.dur <= 0) {
          e.phoenixBurn = null;
        }
      }

      const moveMult = (e.frozen > 0 ? 0.25 : 1.0) * (1 - frostSlow * 0.5);
      e.moveAge = (e.moveAge || 0) + dt * moveMult;

      // Dynamic Arcade Enemy Flight Behaviors (Swoop Dive / Cross Charge / Flank Weave / Boss Patrol)
      if (e.isBoss) {
        if (e.y < e.targetY) {
          e.y += 155 * dt * moveMult;
        } else {
          e.swayPhase += dt * 1.08 * moveMult;
          e.x = Math.max(46, Math.min(this.w - 46, this.w * 0.5 + Math.sin(e.swayPhase) * (this.w * 0.25)));
          e.y = e.targetY + Math.sin(e.swayPhase * 2) * 10;
        }
      } else if (e.moveType === 'swoop') {
        if (e.moveAge < 1.35) {
          // Curved diving entry sweeping down then pulling back up!
          const p = e.moveAge / 1.35;
          e.y = -48 + Math.sin(p * Math.PI * 0.72) * (e.targetY + 135);
          e.x = Math.max(28, Math.min(this.w - 28, e.baseX + Math.sin(p * Math.PI * 1.5) * 58 * e.crossDir));
        } else {
          e.swayPhase += dt * 1.65 * moveMult;
          e.y += (e.targetY - e.y) * Math.min(1, dt * 3.5);
          e.x = Math.max(28, Math.min(this.w - 28, e.baseX + Math.sin(e.swayPhase) * 52));
        }
      } else if (e.moveType === 'cross') {
        if (e.moveAge < 1.5) {
          // Diagonal crisscross wing charge across the lane!
          const p = e.moveAge / 1.5;
          const startX = e.crossDir > 0 ? 26 : this.w - 26;
          e.x = Math.max(28, Math.min(this.w - 28, startX + (e.baseX - startX + e.crossDir * 55) * p));
          e.y = -40 + (e.targetY + 75) * Math.sin(p * Math.PI * 0.65);
        } else {
          e.swayPhase += dt * 1.55 * moveMult;
          e.y += (e.targetY - e.y) * Math.min(1, dt * 3.0);
          e.x = Math.max(28, Math.min(this.w - 28, e.baseX + Math.cos(e.swayPhase) * 56));
        }
      } else {
        // Flank figure-8 hover weave
        if (e.y < e.targetY) {
          e.y += 170 * dt * moveMult;
        } else {
          e.swayPhase += dt * 1.5 * moveMult;
          e.x = Math.max(32, Math.min(this.w - 32, e.baseX + Math.sin(e.swayPhase) * 50));
          e.y = e.targetY + Math.sin(e.swayPhase * 2) * 14;
        }
      }

      if (e.isBoss && e.hp > 0) {
        if (e.hpBars > 1) {
          const perBar = e.maxHp / e.hpBars;
          const nowBar = Math.max(1, Math.min(e.hpBars, Math.ceil(e.hp / Math.max(1, perBar))));
          if (nowBar < e.curBarIdx) {
            e.curBarIdx = nowBar;
            e.fireRate *= 1.16;
            this.shake = 14;
            this.triggerBossPhaseShockwave(e, '#ffe08a');
            this.spawnParticles(e.x, e.y, '#ffe08a', 26);
            this.addFloat(this.w * 0.5, e.y + 30, `💥 破甲冲击波 · 剩余 ×${nowBar} 管血！`, '#ffe08a', 14);
          }
        } else if (!e.phase2 && e.hp < e.maxHp * 0.5) {
          e.phase2 = true;
          e.fireRate *= 1.24;
          this.shake = 11;
          this.triggerBossPhaseShockwave(e, '#ffe08a');
          this.spawnParticles(e.x, e.y, '#ffe08a', 22);
          this.addFloat(this.w * 0.5, e.y + 30, '💢 首领半血狂暴 · 震碎周围敌弹！', '#ff6b81', 14);
        }
      }

      e.fireCd -= dt * moveMult;
      if (e.fireCd <= 0 && e.y >= 34) {
        e.fireCd = 1 / Math.max(0.35, e.fireRate);
        const pat = e.isBoss ? e.patterns[e.patIdx++ % e.patterns.length] : e.pattern;
        this.fireEnemyPattern(e, pat, (1 - frostSlow) * (this.encounterAffix ? (this.encounterAffix.bulletSpdMult || 1.0) : 1.0));
      }
    }
  }

  fireEnemyPattern(e, pat, spdMult) {
    const bSpd = (e.isBoss ? 220 : 192) * spdMult;
    const angToPlayer = Math.atan2(this.squadY - e.y, this.squadX - e.x);

    const addEB = (ang, spd, r = 6, col = '#ff2a5f') => {
      this.eBullets.push({
        x: e.x, y: e.y + e.r * 0.45,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r, dmg: e.dmg, color: col,
      });
    };

    if (pat === 'aim') {
      addEB(angToPlayer, bSpd, 6, '#ff2a5f');
    } else if (pat === 'aimBurst') {
      for (let i = -1; i <= 1; i++) {
        addEB(angToPlayer + i * 0.14, bSpd * 1.1, 7, '#ff1744');
      }
    } else if (pat === 'fan3') {
      for (let i = -1; i <= 1; i++) {
        addEB(Math.PI / 2 + i * 0.26, bSpd, 6, '#ff2a5f');
      }
    } else if (pat === 'fan5') {
      for (let i = -2; i <= 2; i++) {
        addEB(angToPlayer + i * 0.22, bSpd, 6.5, '#f41f68');
      }
    } else if (pat === 'ring') {
      const n = e.isBoss ? 14 : 9;
      const offset = this.elapsed * 0.9;
      for (let i = 0; i < n; i++) {
        addEB(offset + (i / n) * Math.PI * 2, bSpd * 0.85, 6, '#e11d74');
      }
    } else if (pat === 'spiral') {
      const n = e.isBoss ? 8 : 5;
      for (let i = 0; i < n; i++) {
        addEB(this.elapsed * 2.1 + (i / n) * Math.PI * 2, bSpd * 0.92, 6.5, '#ff1e56');
      }
    } else if (pat === 'laserSweep') {
      // Genuine horizontal sweeping Boss laser!
      SFX.laserWarn();
      const dir = (this.squadX >= e.x) ? 1 : -1;
      const startAngle = Math.PI / 2 - dir * 0.56;
      const sweepVel = dir * 0.82; // smooth horizontal sweep across ~1.35s
      this.lasers.push({
        owner: e,
        originX: e.x,
        originY: e.y + 26,
        x: e.x,
        y: e.y + 26,
        angle: startAngle,
        sweepVel,
        width: 24,
        warn: 0.85,
        active: 1.35,
        dmg: e.dmg * 1.55,
        hitTick: 0,
        firedSfx: false,
      });
      for (let i = -1; i <= 1; i++) {
        addEB(angToPlayer + i * 0.34, bSpd * 0.92, 6, '#ff1744');
      }
    }
  }

  triggerGraze(bullet) {
    this.grazeCount++;
    this.grazeFlash = 0.22;
    const isAce = this.aceManualActive;
    const mx = this.squadX + (bullet.x - this.squadX) * 0.45;
    const my = this.squadY + (bullet.y - this.squadY) * 0.45;

    for (let i = 0; i < (isAce ? 6 : 4); i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * 125;
      this.particles.push({
        x: mx, y: my,
        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
        r: 1.6 + Math.random() * 1.5,
        color: isAce ? (i % 2 === 0 ? '#ffe08a' : '#38e0ff') : '#5ce1ff',
        life: 0.2 + Math.random() * 0.14, maxLife: 0.34,
      });
    }

    const eMult = this.env.effect.energyMult || 1.0;
    const baseGrazeEnergy = isAce ? 8 : 3;
    const grazeGain = baseGrazeEnergy * eMult;
    if (this.overdriveTimer <= 0) {
      this.energy = Math.min(100, this.energy + grazeGain);
      if (this.energy >= 100) {
        this.enterOverdrive(false);
      }
    }

    // Ace Manual Control High-Reward Loop: +8% Overdrive, +Crit Focus up to +15%, and bonus Coin Shards!
    let extraLabel = '';
    if (isAce) {
      this.aceGrazeCount++;
      this.aceFocusStacks = Math.min(10, this.aceFocusStacks + 1.5);
      this.aceFocusDecayTimer = 3.2;
      this.aceGrazeShards++;
      if (this.aceGrazeShards >= 3) {
        this.aceGrazeShards = 0;
        this.goldEarnedInBattle += 1;
        SFX.coin();
        extraLabel = ' +1币!';
      }
    }

    SFX.graze(isAce);
    if (this.elapsed - this.lastGrazeFloatAt >= 0.32) {
      this.lastGrazeFloatAt = this.elapsed;
      this.addFloat(
        this.squadX + (Math.random() - 0.5) * 16,
        this.squadY - 28,
        isAce ? `👑王牌擦弹 +${Math.round(grazeGain)}%${extraLabel}` : `⚡擦弹 +${Math.round(grazeGain)}%`,
        isAce ? '#ffe08a' : '#5ce1ff',
        isAce ? 12 : 11
      );
    }
  }

  updateEnemyBullets(dt) {
    const coreHitR = 6.2;
    const grazePad = 27;
    for (let i = this.eBullets.length - 1; i >= 0; i--) {
      const b = this.eBullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.x < -40 || b.x > this.w + 40 || b.y < -40 || b.y > this.h + 40) {
        this.eBullets.splice(i, 1);
        continue;
      }
      const dist = Math.hypot(b.x - this.squadX, b.y - this.squadY);
      const hitDist = coreHitR + b.r;
      if (this.invulnTimer <= 0 && dist < hitDist) {
        this.eBullets.splice(i, 1);
        this.hitPlayer(b.dmg);
        continue;
      }
      if (!b.grazed && dist >= hitDist && dist <= hitDist + grazePad) {
        b.grazed = true;
        this.triggerGraze(b);
      }
    }

    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const ls = this.lasers[i];
      if (ls.owner && ls.owner.hp > 0) {
        ls.originX = ls.owner.x;
        ls.originY = ls.owner.y + 26;
      } else if (ls.owner && ls.owner.hp <= 0) {
        this.lasers.splice(i, 1);
        continue;
      }
      if (ls.warn > 0) {
        ls.warn -= dt;
        if (ls.warn <= 0 && !ls.firedSfx) {
          ls.firedSfx = true;
          SFX.laserFire();
          this.shake = Math.max(this.shake, 7);
        }
      } else {
        if (!ls.firedSfx) {
          ls.firedSfx = true;
          SFX.laserFire();
        }
        ls.active -= dt;
        ls.angle += (ls.sweepVel || 0) * dt;
        ls.hitTick -= dt;
        const lx1 = ls.originX;
        const ly1 = ls.originY;
        const lx2 = lx1 + Math.cos(ls.angle) * this.h * 1.25;
        const ly2 = ly1 + Math.sin(ls.angle) * this.h * 1.25;
        const seg = distToSegmentSq(this.squadX, this.squadY, lx1, ly1, lx2, ly2);
        if (this.invulnTimer <= 0 && ls.hitTick <= 0 && Math.sqrt(seg.distSq) < ls.width * 0.5 + coreHitR) {
          ls.hitTick = 0.28;
          this.hitPlayer(ls.dmg);
        }
        if (ls.active <= 0) {
          this.lasers.splice(i, 1);
        }
      }
    }
  }

  hitPlayer(dmg) {
    this.shield -= dmg;
    this.invulnTimer = 0.24;
    this.shake = Math.max(this.shake, 7.5);
    SFX.damage();
    this.spawnParticles(this.squadX, this.squadY, '#38bdf8', 8);
    this.addFloat(this.squadX, this.squadY - 22, `-${Math.round(dmg)}`, '#ff6b81', 12);
  }

  updateLoots(dt) {
    const hasDawn = [...this.frontUnits, ...this.backUnits].some((u) => u.def.id === 'p06');
    const magnetR = this.globalBuffs.fullMagnet ? 9999 : (hasDawn ? 270 : (this.stage.type === 'reward' ? 230 : 140));

    for (let i = this.loots.length - 1; i >= 0; i--) {
      const l = this.loots[i];
      l.spin = (l.spin || 0) + dt * 9;
      if (l.homeDelay > 0) {
        l.homeDelay -= dt;
      }

      const d = Math.hypot(this.squadX - l.x, this.squadY - l.y);
      const shouldPull = (l.autoHome || (l.homeDelay <= 0 && (d < magnetR || this.stage.type === 'reward')));

      if (shouldPull && l.homeDelay <= 0) {
        const pull = (l.autoHome || this.globalBuffs.fullMagnet) ? 620 : 480;
        l.x += ((this.squadX - l.x) / Math.max(1, d)) * pull * dt;
        l.y += ((this.squadY - l.y) / Math.max(1, d)) * pull * dt;
      } else {
        if (l.gravity) {
          l.vy += l.gravity * dt;
        }
        l.x += (l.vx || 0) * dt;
        l.y += l.vy * dt;
        // Side wall bounce
        if (l.x < 14) { l.x = 14; l.vx = Math.abs(l.vx || 40) * 0.7; }
        if (l.x > this.w - 14) { l.x = this.w - 14; l.vx = -Math.abs(l.vx || 40) * 0.7; }
        // Physical parabolic bounce!
        if (l.bounces > 0 && l.floorY && l.y >= l.floorY && l.vy > 0) {
          l.y = l.floorY;
          l.vy = -Math.abs(l.vy) * 0.56;
          l.vx *= 0.72;
          l.bounces--;
          if (this.particles.length < 180) {
            this.spawnParticles(l.x, l.y, '#ffe08a', 2);
          }
        }
      }

      if (d < 36) {
        this.loots.splice(i, 1);
        if (l.kind === 'coin') {
          this.goldEarnedInBattle += 1;
          SFX.coin();
          this.addFloat(this.squadX + (Math.random() - 0.5) * 14, this.squadY - 28, '+1 星币', '#ffe08a', 12);
        } else if (l.kind === 'super_od') {
          this.enterOverdrive(false, '🎁 金库暴走核 · 免费超级暴走！');
        } else if (l.kind === 'energy') {
          const eMult = this.env.effect.energyMult || 1.0;
          const gain = Math.round((l.energyVal || 18) * eMult);
          if (this.overdriveTimer <= 0) {
            this.energy = Math.min(100, this.energy + gain);
            if (this.energy >= 100) {
              this.enterOverdrive(false);
            }
          }
          SFX.buy();
          if ((l.energyVal || 18) >= 10) {
            this.addFloat(this.squadX, this.squadY - 28, `+${gain}% 暴走`, '#b7a7ff', 11);
          }
        } else if (l.kind === 'up') {
          this.tempWeaponUp = Math.min(2, this.tempWeaponUp + 1);
          SFX.buy();
          this.addFloat(this.squadX, this.squadY - 28, '武器升级 UP!', '#5ce1ff', 12);
        } else if (l.kind === 'shield') {
          const heal = Math.round(this.maxShield * 0.14);
          this.shield = Math.min(this.maxShield, this.shield + heal);
          SFX.buy();
          this.addFloat(this.squadX, this.squadY - 28, `+${heal} 护盾`, '#4ade80', 12);
        }
        continue;
      }
      if (l.y > this.h + 45) {
        this.loots.splice(i, 1);
      }
    }
  }

  spawnParticles(x, y, color, count) {
    if (this.particles.length > 220) {
      return;
    }
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 190;
      this.particles.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: 1.8 + Math.random() * 3.2,
        color,
        life: 0.24 + Math.random() * 0.34,
        maxLife: 0.58,
      });
    }
  }

  addFloat(x, y, text, color, size = 12) {
    if (this.floats.length > 36) {
      this.floats.shift();
    }
    this.floats.push({ x, y, text, color, size, life: 0.85, maxLife: 0.85 });
  }

  finishBattle(won, failReason = null) {
    const bossRemainPct = (!won && this.bossRef && this.bossRef.hp > 0)
      ? Math.max(0.1, Number(((this.bossRef.hp / Math.max(1, this.bossRef.maxHp)) * 100).toFixed(1)))
      : 0;
    const bossName = this.bossRef ? this.bossRef.name : (this.stage && this.stage.boss ? this.stage.boss.name : '');
    this.stop();
    let remRatio = 0;
    if (!won) {
      let remHp = 0;
      for (const e of this.enemies) {
        remHp += Math.max(0, e.hp);
      }
      const unspawnedHp = Math.max(0, this.initialTotalEnemyHp - this.spawnedTotalHp);
      remHp += unspawnedHp;
      remRatio = Math.max(0.2, Math.min(1.0, remHp / Math.max(1, this.initialTotalEnemyHp)));
    }
    if (this.cb.onBattleEnd) {
      this.cb.onBattleEnd({
        won,
        failReason,
        goldEarned: this.goldEarnedInBattle,
        kills: this.kills,
        grazeCount: this.grazeCount || 0,
        aceGrazeCount: this.aceGrazeCount || 0,
        elapsed: this.elapsed,
        remRatio,
        bossRemainPct,
        bossName,
        triggeredOverdrive: this.triggeredOverdrive,
        dpsList: Object.values(this.damageByUid).sort((a, b) => b.dmg - a.dmg),
      });
    }
  }

  render() {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr * this.scaleX, 0, 0, this.dpr * this.scaleY, 0, 0);
    ctx.save();
    if (this.shake > 0.5) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    }

    // 1. Scrolling Space Background
    const bgImg = IMG_CACHE[this.stage.bg];
    if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
      const scale = Math.max(this.w / bgImg.naturalWidth, this.h / bgImg.naturalHeight);
      const dw = bgImg.naturalWidth * scale;
      const dh = bgImg.naturalHeight * scale;
      const yOff = (this.bgScroll % dh);
      ctx.globalAlpha = 0.58;
      ctx.drawImage(bgImg, (this.w - dw) / 2, yOff - dh, dw, dh);
      ctx.drawImage(bgImg, (this.w - dw) / 2, yOff, dw, dh);
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = '#0c0e17';
      ctx.fillRect(0, 0, this.w, this.h);
    }

    ctx.fillStyle = this.overdriveTimer > 0 ? 'rgba(32, 20, 44, 0.34)' : 'rgba(10, 12, 22, 0.44)';
    ctx.fillRect(0, 0, this.w, this.h);

    // 2. Parallax Stars / Warp Streaks
    for (const st of this.stars) {
      const sy = ((st.y * this.h + this.bgScroll * (st.s / 55)) % this.h);
      const sx = st.x * this.w;
      ctx.globalAlpha = st.a;
      if (this.overdriveTimer > 0) {
        ctx.fillStyle = '#ffe08a';
        ctx.fillRect(sx, sy, st.r, st.r * 11);
      } else {
        ctx.fillStyle = '#dbe4ff';
        ctx.beginPath();
        ctx.arc(sx, sy, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // 2.5 Semi-transparent Backline Escort Dock at bottom of arena
    if (this.backUnits.length > 0) {
      ctx.save();
      const dockY = this.h - 92;
      for (let i = 0; i < this.backUnits.length; i++) {
        const u = this.backUnits[i];
        const bx = this.w * ((i + 1) / (this.backUnits.length + 1));
        const charge = Math.max(0, Math.min(1, (u.supportMaxCd - u.supportCd) / Math.max(0.1, u.supportMaxCd)));
        ctx.globalAlpha = 0.34;
        ctx.fillStyle = '#0f1422';
        ctx.beginPath();
        ctx.arc(bx, dockY, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = u.def.color || '#a78bfa';
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.52;
        ctx.beginPath();
        ctx.arc(bx, dockY, 13, -Math.PI / 2, -Math.PI / 2 + charge * Math.PI * 2);
        ctx.stroke();
        const img = IMG_CACHE[u.def.sprite];
        if (img && img.complete && img.naturalWidth > 0) {
          ctx.globalAlpha = 0.42 + charge * 0.22;
          ctx.drawImage(img, bx - 10, dockY - 10, 20, 20);
        }
      }
      ctx.restore();
    }

    // 2.7 Backline 5-Cost Full-Screen Ultimate Visual FX (Frost Cracks / Pink-Gold Wing Sweeps!)
    for (const fx of this.ultimateFx) {
      const a = Math.max(0, fx.life / fx.maxLife);
      ctx.save();
      if (fx.kind === 'frost_crack') {
        ctx.fillStyle = `rgba(56, 189, 248, ${a * 0.16})`;
        ctx.fillRect(0, 0, this.w, this.h);
        ctx.strokeStyle = `rgba(186, 230, 253, ${a * 0.85})`;
        ctx.lineWidth = 2;
        // 4 corner jagged frost fracture webs + center frost star
        const corners = [
          [0, 0, 1, 1], [this.w, 0, -1, 1],
          [0, this.h, 1, -1], [this.w, this.h, -1, -1],
        ];
        for (const [cx, cy, dx, dy] of corners) {
          for (let branch = 0; branch < 3; branch++) {
            const len = 68 + branch * 26;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(cx + dx * len * 0.45, cy + dy * len * (0.28 + branch * 0.22));
            ctx.lineTo(cx + dx * len * 0.85, cy + dy * len * (0.52 + branch * 0.18));
            ctx.stroke();
          }
        }
        // Central frost hexagon ring
        const hr = 48 + (1 - a) * 140;
        ctx.strokeStyle = `rgba(103, 232, 249, ${a * 0.72})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        for (let s = 0; s <= 6; s++) {
          const ang = (s / 6) * Math.PI * 2 + this.elapsed;
          const px = this.w * 0.5 + Math.cos(ang) * hr;
          const py = this.h * 0.36 + Math.sin(ang) * hr;
          if (s === 0) { ctx.moveTo(px, py); } else { ctx.lineTo(px, py); }
        }
        ctx.stroke();
      } else if (fx.kind === 'feather_wings') {
        ctx.fillStyle = `rgba(244, 114, 182, ${a * 0.14})`;
        ctx.fillRect(0, 0, this.w, this.h);
        // Sweeping twin pink-gold feather wing arcs!
        const spread = 50 + (1 - a) * 165;
        for (const side of [-1, 1]) {
          for (let k = 0; k < 5; k++) {
            ctx.strokeStyle = k % 2 === 0
              ? `rgba(244, 114, 182, ${a * 0.8})`
              : `rgba(255, 217, 125, ${a * 0.78})`;
            ctx.lineWidth = 3.2 - k * 0.35;
            ctx.beginPath();
            ctx.moveTo(this.w * 0.5, this.h * 0.62 - k * 14);
            ctx.quadraticCurveTo(
              this.w * 0.5 + side * (spread * 0.65 + k * 14),
              this.h * 0.38 - k * 24,
              this.w * 0.5 + side * (spread + k * 22),
              this.h * 0.16 + k * 28
            );
            ctx.stroke();
          }
        }
      } else {
        ctx.strokeStyle = `rgba(255, 217, 125, ${a * 0.65})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(this.w * 0.5, this.h * 0.5, 40 + (1 - a) * 190, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Sweeping Boss Lasers (Telegraph Sight + Hot Sweeping Beam!)
    for (const ls of this.lasers) {
      const lx1 = ls.originX;
      const ly1 = ls.originY;
      const len = this.h * 1.25;
      const lx2 = lx1 + Math.cos(ls.angle) * len;
      const ly2 = ly1 + Math.sin(ls.angle) * len;
      ctx.save();
      if (ls.warn > 0) {
        ctx.strokeStyle = `rgba(255, 60, 96, ${0.45 + 0.45 * Math.sin(this.elapsed * 24)})`;
        ctx.setLineDash([9, 6]);
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(lx1, ly1);
        ctx.lineTo(lx2, ly2);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(255, 40, 88, 0.32)';
        ctx.lineWidth = ls.width * 1.45;
        ctx.beginPath();
        ctx.moveTo(lx1, ly1);
        ctx.lineTo(lx2, ly2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 84, 124, 0.86)';
        ctx.lineWidth = ls.width * 0.78;
        ctx.beginPath();
        ctx.moveTo(lx1, ly1);
        ctx.lineTo(lx2, ly2);
        ctx.stroke();

        ctx.strokeStyle = '#fff5f8';
        ctx.lineWidth = ls.width * 0.3;
        ctx.beginPath();
        ctx.moveTo(lx1, ly1);
        ctx.lineTo(lx2, ly2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4. Collectible Loots (Glowing Spinning Bouncing Coins & Super Overdrive Core!)
    for (const l of this.loots) {
      ctx.save();
      ctx.translate(l.x, l.y);
      if (l.kind === 'coin') {
        const spinScaleX = 0.45 + 0.55 * Math.abs(Math.cos(l.spin || 0));
        ctx.globalAlpha = 0.32;
        ctx.fillStyle = '#ffe08a';
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = 1;
        ctx.scale(spinScaleX, 1);
        ctx.fillStyle = '#ffd54f';
        ctx.strokeStyle = '#fff8dc';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#5c3400';
        ctx.font = '900 9px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('币', 0, 0.5);
      } else if (l.kind === 'super_od') {
        const pulse = 1 + 0.14 * Math.sin(this.elapsed * 14);
        ctx.scale(pulse, pulse);
        ctx.fillStyle = 'rgba(255, 217, 125, 0.35)';
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffd97d';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#11131c';
        ctx.font = '900 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('暴走', 0, 0.5);
      } else {
        const col = l.kind === 'up' ? '#5ce1ff' : (l.kind === 'shield' ? '#4ade80' : '#c084fc');
        const txt = l.kind === 'up' ? 'UP' : (l.kind === 'shield' ? '盾' : '暴');
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#11131c';
        ctx.font = '900 8.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(txt, 0, 0.5);
      }
      ctx.restore();
    }

    // 5. Player Bullets — 6 Iconic Silhouettes + Clear 1★ → 2★ → 3★ Visual Evolution!
    ctx.shadowBlur = 0;
    for (const b of this.pBullets) {
      const st = b.stars || 1;
      const isOd = Boolean(b.od);
      const col = isOd && st >= 3 ? '#ffe08a' : b.color;
      ctx.save();
      ctx.translate(b.x, b.y);
      if (b.vx || b.vy) {
        ctx.rotate(Math.atan2(b.vx, -(b.vy || -1)));
      }

      if (b.kind === 'laser' || b.kind === 'beam') {
        // 1. Piercing Full-Column High-Energy Light Pillar!
        const beamH = b.kind === 'beam' ? (st >= 3 ? 120 : (st === 2 ? 96 : 78)) : (st >= 3 ? 88 : (st === 2 ? 64 : 46));
        const halfW = b.r * (st >= 3 ? 0.68 : (st === 2 ? 0.52 : 0.36));
        // Outer luminous column sheath
        ctx.globalAlpha = st >= 3 ? 0.34 : 0.24;
        ctx.fillStyle = isOd ? '#ffe08a' : col;
        ctx.fillRect(-halfW * 1.9, -beamH * 0.55, halfW * 3.8, beamH);
        // Main beam
        ctx.globalAlpha = 0.78;
        ctx.fillStyle = col;
        ctx.fillRect(-halfW, -beamH * 0.52, halfW * 2, beamH * 0.96);
        // White hot core
        ctx.globalAlpha = 0.94;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-halfW * 0.36, -beamH * 0.5, halfW * 0.72, beamH * 0.92);
        // 2★ dual flanking micro-beams / 3★ energy rings!
        if (st >= 2) {
          ctx.globalAlpha = 0.68;
          ctx.fillStyle = '#e0f7ff';
          ctx.fillRect(-halfW * 2.1, -beamH * 0.34, 2, beamH * 0.66);
          ctx.fillRect(halfW * 2.1 - 2, -beamH * 0.34, 2, beamH * 0.66);
        }
        if (st >= 3) {
          ctx.strokeStyle = '#ffe08a';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.ellipse(0, -beamH * 0.12, halfW * 2.2, 4, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (b.kind === 'missile') {
        // 2. Homing Missile with Fuselage, Fins & Flame Tail!
        const s = st >= 3 ? 1.25 : (st === 2 ? 1.08 : 0.92);
        ctx.scale(s, s);
        // Thruster plume
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = st >= 3 ? '#ffe08a' : '#fb923c';
        ctx.beginPath();
        ctx.moveTo(-3.5, 7);
        ctx.lineTo(3.5, 7);
        ctx.lineTo(0, 17 + Math.random() * 7);
        ctx.closePath();
        ctx.fill();
        // Fins
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(-6, 8);
        ctx.lineTo(0, 2);
        ctx.lineTo(6, 8);
        ctx.closePath();
        ctx.fill();
        // Missile body
        ctx.fillStyle = st >= 3 ? '#fff3c4' : '#f1f5f9';
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(3.6, -2);
        ctx.lineTo(3.2, 7);
        ctx.lineTo(-3.2, 7);
        ctx.lineTo(-3.6, -2);
        ctx.closePath();
        ctx.fill();
        // Warhead tip
        ctx.fillStyle = st >= 3 ? '#f59e0b' : '#ff5722';
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(3.2, -3.5);
        ctx.lineTo(-3.2, -3.5);
        ctx.closePath();
        ctx.fill();
      } else if (b.kind === 'flame') {
        // 3. Blazing Fireball + Scorching Afterimages!
        const rad = b.r * (st >= 3 ? 1.15 : (st === 2 ? 1.0 : 0.88));
        // Scorching afterimages
        for (let k = 2; k >= 1; k--) {
          ctx.globalAlpha = 0.24 / k;
          ctx.fillStyle = '#f97316';
          ctx.beginPath();
          ctx.arc(0, k * 8.5, rad * (1 - k * 0.18), 0, Math.PI * 2);
          ctx.fill();
        }
        // Outer blazing halo
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(0, 0, rad * 1.24, 0, Math.PI * 2);
        ctx.fill();
        // Inner solar orange fire
        ctx.globalAlpha = 0.88;
        ctx.fillStyle = '#fb923c';
        ctx.beginPath();
        ctx.arc(0, -1, rad * 0.88, 0, Math.PI * 2);
        ctx.fill();
        // White-gold hot core
        ctx.globalAlpha = 0.96;
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(0, -2, rad * 0.48, 0, Math.PI * 2);
        ctx.fill();
        if (st >= 3) {
          ctx.strokeStyle = '#ffe08a';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(0, 0, rad * 1.38, Math.PI * 1.1, Math.PI * 1.9);
          ctx.stroke();
        }
      } else if (b.kind === 'frost') {
        // 4. Faceted Diamond Ice Crystal Prism!
        const w = b.r * (st >= 3 ? 0.9 : (st === 2 ? 0.72 : 0.56));
        const h = b.r * (st >= 3 ? 1.85 : (st === 2 ? 1.65 : 1.45));
        ctx.globalAlpha = 0.34;
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.moveTo(0, -h * 1.15);
        ctx.lineTo(w * 1.35, 0);
        ctx.lineTo(0, h * 1.15);
        ctx.lineTo(-w * 1.35, 0);
        ctx.closePath();
        ctx.fill();

        ctx.globalAlpha = 0.88;
        ctx.fillStyle = '#7dd3fc';
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = st >= 3 ? 1.8 : 1.1;
        ctx.beginPath();
        ctx.moveTo(0, -h);
        ctx.lineTo(w, 0);
        ctx.lineTo(0, h);
        ctx.lineTo(-w, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Crystal center facet gleam
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(0, -h * 0.55);
        ctx.lineTo(w * 0.42, 0);
        ctx.lineTo(0, h * 0.55);
        ctx.lineTo(-w * 0.42, 0);
        ctx.closePath();
        ctx.fill();
      } else if (b.kind === 'volt') {
        // 5. Jagged Electric Arc Orb!
        const rad = b.r * (st >= 3 ? 1.05 : 0.88);
        ctx.globalAlpha = 0.42;
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(0, 0, rad * 1.42, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.94;
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.arc(0, 0, rad * 0.68, 0, Math.PI * 2);
        ctx.fill();
        // Jagged crackling electric ring
        ctx.strokeStyle = st >= 3 ? '#ffe08a' : '#60a5fa';
        ctx.lineWidth = st >= 3 ? 2.0 : 1.4;
        ctx.beginPath();
        const segs = st >= 3 ? 10 : 7;
        for (let s = 0; s <= segs; s++) {
          const ang = (s / segs) * Math.PI * 2 + this.elapsed * 18;
          const rr = rad * (1.0 + (s % 2 === 0 ? 0.5 : -0.15));
          const px = Math.cos(ang) * rr;
          const py = Math.sin(ang) * rr;
          if (s === 0) { ctx.moveTo(px, py); } else { ctx.lineTo(px, py); }
        }
        ctx.stroke();
      } else if (b.kind === 'mars_blade' || b.kind === 'blade' || b.kind === 'crescent') {
        // 6. Colossal Gilded Twin-Edge Crescent Moon Blade!
        const isMarsBlade = b.kind === 'mars_blade' || st >= 3;
        const edgeCol = isMarsBlade ? '#ffd97d' : col;
        ctx.lineCap = 'round';
        // Outer glow arc
        ctx.globalAlpha = 0.3;
        ctx.strokeStyle = edgeCol;
        ctx.lineWidth = isMarsBlade ? 12 : (st >= 2 ? 8 : 5.5);
        ctx.beginPath();
        ctx.arc(0, 8, b.r, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();
        // Primary crescent blade
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = isMarsBlade ? 6 : (st >= 2 ? 4.2 : 2.8);
        ctx.beginPath();
        ctx.arc(0, 8, b.r, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();
        // Twin blade secondary arc on 2★/3★/Mars!
        if (st >= 2 || isMarsBlade) {
          ctx.globalAlpha = 0.72;
          ctx.strokeStyle = isMarsBlade ? '#c084fc' : '#ffffff';
          ctx.lineWidth = isMarsBlade ? 3.2 : 2.0;
          ctx.beginPath();
          ctx.arc(0, 14, b.r * 0.86, Math.PI * 1.18, Math.PI * 1.82);
          ctx.stroke();
        }
        // Razor white inner highlight
        ctx.globalAlpha = 0.94;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = isMarsBlade ? 2.2 : 1.4;
        ctx.beginPath();
        ctx.arc(0, 8, b.r, Math.PI * 1.16, Math.PI * 1.84);
        ctx.stroke();
      } else if (b.kind === 'mars_feather') {
        // Luminous Pink-Gold Curved Feather Lance!
        ctx.globalAlpha = 0.88;
        ctx.fillStyle = st >= 3 ? '#ffe08a' : '#f472b6';
        ctx.beginPath();
        ctx.moveTo(0, -b.r * 1.8);
        ctx.quadraticCurveTo(b.r * 0.85, -b.r * 0.2, 0, b.r * 1.5);
        ctx.quadraticCurveTo(-b.r * 0.85, -b.r * 0.2, 0, -b.r * 1.8);
        ctx.fill();
        ctx.fillStyle = '#fff5fa';
        ctx.fillRect(-1, -b.r * 1.4, 2, b.r * 2.4);
      } else {
        // Futuristic Chevron Pulse Dart (spread / twin / ghost) scaling 1★→2★→3★!
        const w = b.r * (st >= 3 ? 0.85 : (st === 2 ? 0.7 : 0.58));
        const h = b.r * (st >= 3 ? 1.8 : (st === 2 ? 1.55 : 1.3));
        ctx.globalAlpha = 0.72;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(0, -h);
        ctx.lineTo(w, h * 0.55);
        ctx.lineTo(0, h * 0.18);
        ctx.lineTo(-w, h * 0.55);
        ctx.closePath();
        ctx.fill();
        if (st >= 2) {
          ctx.globalAlpha = 0.55;
          ctx.strokeStyle = st >= 3 ? '#ffe08a' : '#e0f7ff';
          ctx.lineWidth = st >= 3 ? 2 : 1.2;
          ctx.stroke();
        }
        ctx.globalAlpha = 0.92;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(0, -h * 0.78);
        ctx.lineTo(w * 0.4, h * 0.15);
        ctx.lineTo(-w * 0.4, h * 0.15);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    // 6. Chain Lightning Arcs (Dual-layer forked cyan/white plasma bolts!)
    for (const arc of this.lightningArcs) {
      ctx.save();
      const midX = (arc.x1 + arc.x2) / 2 + (Math.random() - 0.5) * 26;
      const midY = (arc.y1 + arc.y2) / 2 + (Math.random() - 0.5) * 26;
      ctx.strokeStyle = arc.stars >= 3 ? '#ffe08a' : '#60a5fa';
      ctx.lineWidth = arc.stars >= 3 ? 4.2 : 3;
      ctx.beginPath();
      ctx.moveTo(arc.x1, arc.y1);
      ctx.lineTo(midX, midY);
      ctx.lineTo(arc.x2, arc.y2);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    }

    // 7. Enemies & Bosses
    for (const e of this.enemies) {
      ctx.save();
      ctx.translate(e.x, e.y);
      const img = IMG_CACHE[e.sprite];
      const sz = e.isBoss ? 124 : (e.r * 2.45);
      if (e.frozen > 0) {
        ctx.shadowColor = '#38bdf8';
        ctx.shadowBlur = 16;
      } else if (e.lootPinata) {
        ctx.shadowColor = '#ffe08a';
        ctx.shadowBlur = 18;
      } else if (e.isBoss) {
        ctx.shadowColor = '#ff4d6d';
        ctx.shadowBlur = 20;
      }
      if (img && img.complete && img.naturalWidth > 0) {
        const aspect = img.naturalWidth / img.naturalHeight;
        const dw = aspect >= 1 ? sz : sz * aspect;
        const dh = aspect >= 1 ? sz / aspect : sz;
        ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
      } else {
        ctx.fillStyle = '#ff6b81';
        ctx.beginPath();
        ctx.arc(0, 0, e.r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (e.hitFlash > 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.beginPath();
        ctx.arc(0, 0, e.r * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!e.isBoss && e.hp < e.maxHp) {
        const bw = 38;
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillRect(-bw / 2, -e.r - 8, bw, 4);
        ctx.fillStyle = e.lootPinata ? '#ffe08a' : '#ff6b81';
        ctx.fillRect(-bw / 2, -e.r - 8, bw * Math.max(0, e.hp / e.maxHp), 4);
      }
      ctx.restore();
    }

    // 7.5 Backline 6-Ship Live Flash-In Warp Showcase (0.55s real sprite + warp trail + name badge!)
    for (const bf of this.backlineFlashes) {
      const p = bf.t / bf.dur;
      let fx;
      let fy;
      let alpha = 1;
      let scale = 1;
      if (p < 0.22) {
        const ep = 1 - Math.pow(1 - p / 0.22, 3);
        fx = bf.startX + (bf.hoverX - bf.startX) * ep;
        fy = bf.startY + (bf.hoverY - bf.startY) * ep;
        alpha = ep;
        scale = 0.72 + ep * 0.28;
      } else if (p < 0.74) {
        fx = bf.hoverX;
        fy = bf.hoverY - Math.sin(((p - 0.22) / 0.52) * Math.PI) * 5;
        alpha = 1;
        scale = 1.05;
      } else {
        const rp = (p - 0.74) / 0.26;
        fx = bf.hoverX + (bf.startX - bf.hoverX) * rp * rp;
        fy = bf.hoverY + (bf.startY - bf.hoverY) * rp * rp;
        alpha = 1 - rp;
        scale = 1.05 - rp * 0.35;
      }

      ctx.save();
      // Warp light trail
      ctx.globalAlpha = alpha * 0.42;
      ctx.strokeStyle = bf.isMars ? '#ffe08a' : (bf.color || '#a78bfa');
      ctx.lineWidth = bf.isMars ? 6 : 3.5;
      ctx.beginPath();
      ctx.moveTo(bf.startX, bf.startY);
      ctx.lineTo(fx, fy);
      ctx.stroke();

      ctx.translate(fx, fy);
      ctx.scale(scale, scale);
      ctx.globalAlpha = alpha * 0.94;
      const img = IMG_CACHE[bf.sprite];
      const sz = bf.isMars ? 64 : (bf.stars >= 3 ? 54 : 46);
      if (img && img.complete && img.naturalWidth > 0) {
        const aspect = img.naturalWidth / img.naturalHeight;
        const dw = aspect >= 1 ? sz : sz * aspect;
        const dh = aspect >= 1 ? sz / aspect : sz;
        ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
      }
      // Crisp micro name badge under warping backline fighter!
      ctx.globalAlpha = alpha * 0.92;
      const badgeTxt = `⚡${bf.name}`;
      ctx.font = '900 9.5px sans-serif';
      const tw = ctx.measureText(badgeTxt).width + 10;
      ctx.fillStyle = 'rgba(10, 14, 24, 0.85)';
      ctx.strokeStyle = bf.isMars ? '#ffe08a' : (bf.color || '#a78bfa');
      ctx.lineWidth = 1;
      ctx.fillRect(-tw / 2, sz * 0.38, tw, 14);
      ctx.strokeRect(-tw / 2, sz * 0.38, tw, 14);
      ctx.fillStyle = bf.isMars ? '#ffe08a' : '#e0e7ff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeTxt, 0, sz * 0.38 + 7.5);
      ctx.restore();
    }

    // 8. Frontline Player Squad — Center Flagship Anchor + Golden Overdrive Wings + Escort Wingmen!
    if (this.overdriveTimer > 0) {
      ctx.save();
      ctx.translate(this.squadX, this.squadY);
      const wingPulse = 0.8 + 0.2 * Math.sin(this.elapsed * 18);
      // Super Overdrive Golden Energy Wings & Wide Forward Aura Beam!
      const beamGrad = ctx.createLinearGradient(0, -10, 0, -290);
      beamGrad.addColorStop(0, 'rgba(255, 224, 138, 0.34)');
      beamGrad.addColorStop(1, 'rgba(255, 224, 138, 0)');
      ctx.fillStyle = beamGrad;
      ctx.fillRect(-28 * wingPulse, -290, 56 * wingPulse, 280);

      for (const side of [-1, 1]) {
        ctx.fillStyle = 'rgba(255, 217, 125, 0.28)';
        ctx.strokeStyle = 'rgba(255, 232, 163, 0.82)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(side * 10, 2);
        ctx.quadraticCurveTo(side * 58 * wingPulse, -24, side * 74 * wingPulse, 14);
        ctx.quadraticCurveTo(side * 42 * wingPulse, 12, side * 12, 16);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Render wingmen first, then center flagship on top for crisp visual hierarchy!
    for (let i = this.frontUnits.length - 1; i >= 0; i--) {
      const u = this.frontUnits[i];
      const isFlagship = i === 0;
      ctx.save();
      ctx.translate(u.x, u.y);

      const flameH = 12 + Math.random() * 10 + (this.overdriveTimer > 0 ? 12 : 0);
      ctx.fillStyle = this.overdriveTimer > 0 ? '#ffe08a' : (isFlagship ? '#38e0ff' : '#a78bfa');
      ctx.beginPath();
      ctx.moveTo(-6, 18);
      ctx.lineTo(6, 18);
      ctx.lineTo(0, 18 + flameH);
      ctx.closePath();
      ctx.fill();

      const img = IMG_CACHE[u.def.sprite];
      let baseSz = u.def.isMars ? 76 : (u.stars === 3 ? 64 : (u.stars === 2 ? 56 : 50));
      if (isFlagship) { baseSz += 6; }
      if (u.stars >= 3) {
        ctx.shadowColor = '#ffe08a';
        ctx.shadowBlur = 18;
      } else if (this.overdriveTimer > 0) {
        ctx.shadowColor = '#ffe08a';
        ctx.shadowBlur = 14;
      }
      if (img && img.complete && img.naturalWidth > 0) {
        const aspect = img.naturalWidth / img.naturalHeight;
        const dw = aspect >= 1 ? baseSz : baseSz * aspect;
        const dh = aspect >= 1 ? baseSz / aspect : baseSz;
        ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
      }
      ctx.restore();
    }

    // Glowing Center Flagship Hitbox Core + Ace Manual Crown Aura / Shift Precision Crosshair!
    ctx.save();
    ctx.translate(this.squadX, this.squadY);
    const coreBreath = 0.5 + 0.5 * Math.sin(this.elapsed * 6.5);
    const isAce = this.aceManualActive;
    const isShift = this.isShiftPrecision();

    ctx.fillStyle = isAce
      ? `rgba(255, 217, 125, ${0.18 + coreBreath * 0.16})`
      : `rgba(56, 224, 255, ${0.14 + coreBreath * 0.14})`;
    ctx.beginPath();
    ctx.arc(0, 0, 10 + coreBreath * 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = isAce
      ? `rgba(255, 217, 125, ${0.55 + coreBreath * 0.35})`
      : `rgba(92, 225, 255, ${0.42 + coreBreath * 0.38})`;
    ctx.lineWidth = isShift ? 2.2 : 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 12 + coreBreath * 3, 0, Math.PI * 2);
    ctx.stroke();

    if (isShift) {
      // Precision slow-mo crosshair!
      ctx.strokeStyle = 'rgba(255, 224, 138, 0.85)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-18, 0); ctx.lineTo(-9, 0);
      ctx.moveTo(9, 0); ctx.lineTo(18, 0);
      ctx.moveTo(0, -18); ctx.lineTo(0, -9);
      ctx.moveTo(0, 9); ctx.lineTo(0, 18);
      ctx.stroke();
    }

    if (this.grazeFlash > 0) {
      const gp = this.grazeFlash / 0.22;
      ctx.strokeStyle = `rgba(255, 217, 125, ${gp * 0.92})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 16 + (1 - gp) * 16, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(6, 8, 16, 0.95)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = this.invulnTimer > 0 ? 'rgba(255,255,255,0.68)' : (isAce ? '#ffd97d' : '#38e0ff');
    ctx.beginPath();
    ctx.arc(0, 0, 5.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 9. Enemy Bullets — High-Contrast Color-Isolated Pulsing Crimson/Black-Outline Diamonds!
    ctx.shadowBlur = 0;
    const ePulse = 1 + 0.1 * Math.sin(this.elapsed * 16);
    for (const b of this.eBullets) {
      const bx = b.x;
      const by = b.y;
      const br = b.r * 1.18 * ePulse;
      ctx.save();
      ctx.translate(bx, by);
      // Outer crimson glow diamond
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = '#ff1744';
      ctx.beginPath();
      ctx.moveTo(0, -br * 1.5);
      ctx.lineTo(br * 1.5, 0);
      ctx.lineTo(0, br * 1.5);
      ctx.lineTo(-br * 1.5, 0);
      ctx.closePath();
      ctx.fill();

      // Solid crimson-magenta diamond + thick black contrast outline
      ctx.globalAlpha = 1;
      ctx.fillStyle = b.p10Slowed ? '#38bdf8' : '#ff1744';
      ctx.strokeStyle = '#070910';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, -br);
      ctx.lineTo(br, 0);
      ctx.lineTo(0, br);
      ctx.lineTo(-br, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Crisp white diamond core
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(0, -br * 0.44);
      ctx.lineTo(br * 0.44, 0);
      ctx.lineTo(0, br * 0.44);
      ctx.lineTo(-br * 0.44, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    // 10. Bomb Shockwaves, Boss Phase Shockwaves, Particles & Flash
    for (const bw of this.bombWaves) {
      const alpha = Math.max(0, bw.life / bw.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * 0.92;
      ctx.strokeStyle = '#ffe08a';
      ctx.lineWidth = 5 + alpha * 14;
      ctx.beginPath();
      ctx.arc(bw.x, bw.y, bw.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = alpha * 0.55;
      ctx.strokeStyle = '#38e0ff';
      ctx.lineWidth = 3 + alpha * 5;
      ctx.beginPath();
      ctx.arc(bw.x, bw.y, Math.max(6, bw.r * 0.84), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const sw of this.shockwaves) {
      const alpha = Math.max(0, sw.life / sw.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * 0.92;
      ctx.strokeStyle = sw.color || '#ffe08a';
      ctx.lineWidth = 2 + alpha * 6.5;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (this.bombFlash > 0) {
      ctx.fillStyle = `rgba(255, 224, 138, ${this.bombFlash * 0.46})`;
      ctx.fillRect(0, 0, this.w, this.h);
    }

    // 11. Floating Texts
    for (const f of this.floats) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, f.life / f.maxLife);
      ctx.font = `900 ${f.size}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,0.88)';
      ctx.lineWidth = 3;
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }

    ctx.restore();

    // 11.2 Boss 0.85s Red WARNING Sweeping Caution Tape Banner!
    if (this.bossWarningTimer > 0) {
      const wp = this.bossWarningTimer / 0.85;
      const blink = 0.65 + 0.35 * Math.sin(this.elapsed * 28);
      const bandY = this.h * 0.34;
      const bandH = 58;
      ctx.save();
      ctx.globalAlpha = Math.min(1, wp * 2.5) * blink;
      ctx.fillStyle = 'rgba(180, 14, 42, 0.88)';
      ctx.fillRect(0, bandY, this.w, bandH);
      // Hazard diagonal stripes on top & bottom edge
      ctx.fillStyle = '#ffe08a';
      const stripeOff = (this.elapsed * 160) % 24;
      for (let x = -24; x < this.w + 24; x += 24) {
        ctx.fillRect(x + stripeOff, bandY, 12, 4);
        ctx.fillRect(x - stripeOff, bandY + bandH - 4, 12, 4);
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 18px sans-serif';
      ctx.fillText('⚠️ WARNING · BOSS ⚠️', this.w * 0.5, bandY + 21);
      ctx.fillStyle = '#ffe08a';
      ctx.font = '800 12.5px sans-serif';
      ctx.fillText(`👑 ${this.bossWarningName} 强袭降临`, this.w * 0.5, bandY + 43);
      ctx.restore();
    }

    // 11.5 Super Overdrive Golden Breathing Border
    if (this.overdriveTimer > 0) {
      const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 7.5);
      const edgeAlpha = 0.24 + pulse * 0.22;
      const borderW = 24 + pulse * 10;
      ctx.save();
      let g = ctx.createLinearGradient(0, 0, 0, borderW);
      g.addColorStop(0, `rgba(255, 217, 125, ${edgeAlpha})`);
      g.addColorStop(1, 'rgba(255, 217, 125, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, this.w, borderW);

      g = ctx.createLinearGradient(0, this.h, 0, this.h - borderW);
      g.addColorStop(0, `rgba(255, 217, 125, ${edgeAlpha})`);
      g.addColorStop(1, 'rgba(255, 217, 125, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, this.h - borderW, this.w, borderW);

      g = ctx.createLinearGradient(0, 0, borderW, 0);
      g.addColorStop(0, `rgba(255, 217, 125, ${edgeAlpha})`);
      g.addColorStop(1, 'rgba(255, 217, 125, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, borderW, this.h);

      g = ctx.createLinearGradient(this.w, 0, this.w - borderW, 0);
      g.addColorStop(0, `rgba(255, 217, 125, ${edgeAlpha})`);
      g.addColorStop(1, 'rgba(255, 217, 125, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(this.w - borderW, 0, borderW, this.h);

      ctx.strokeStyle = `rgba(255, 224, 138, ${0.44 + pulse * 0.36})`;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(1.5, 1.5, this.w - 3, this.h - 3);
      ctx.restore();
    }

    // 12. Centered Pause Overlay
    if (this.paused) {
      ctx.save();
      ctx.fillStyle = 'rgba(8, 11, 20, 0.62)';
      ctx.fillRect(0, 0, this.w, this.h);
      const bw = Math.min(this.w - 32, 268);
      const bh = 88;
      const bx = (this.w - bw) / 2;
      const by = (this.h - bh) / 2;
      ctx.fillStyle = 'rgba(21, 25, 38, 0.94)';
      ctx.strokeStyle = 'rgba(255, 217, 125, 0.82)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (ctx.roundRect) {
        ctx.roundRect(bx, by, bw, bh, 14);
      } else {
        ctx.rect(bx, by, bw, bh);
      }
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffd97d';
      ctx.font = '900 19px sans-serif';
      ctx.fillText('⏸ 已暂停', this.w / 2, by + 31);
      ctx.fillStyle = '#dbe4ff';
      ctx.font = '700 12.5px sans-serif';
      ctx.fillText('点击继续 或 按 [P] 恢复', this.w / 2, by + 61);
      ctx.restore();
    }
  }
}
