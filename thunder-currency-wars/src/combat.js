// ==================== 60FPS THUNDER BULLET-HELL COMBAT ENGINE ====================

const IMG_CACHE = {};
function preloadAssets() {
  for (const [k, src] of Object.entries(ASSETS)) {
    const img = new Image();
    img.src = src;
    IMG_CACHE[k] = img;
  }
}

class CombatEngine {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cb = callbacks;
    this.running = false;
    this.rafId = 0;
    this.lastTs = 0;

    this.w = 640;
    this.h = 520;
    this.autoPilot = true;
    this.speedMult = 1;

    this.pointerActive = false;
    this.pointerX = 320;
    this.pointerY = 400;
    this.keys = {};

    this.stars = Array.from({ length: 65 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.7 + Math.random() * 1.6,
      s: 25 + Math.random() * 90,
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
        x: ((cx - rect.left) / Math.max(1, rect.width)) * this.w,
        y: ((cy - rect.top) / Math.max(1, rect.height)) * this.h,
      };
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.running) {
        return;
      }
      SFX.unlock();
      this.pointerActive = true;
      const p = getPos(e);
      this.pointerX = p.x;
      this.pointerY = p.y;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch (_) {}
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.running || !this.pointerActive) {
        return;
      }
      const p = getPos(e);
      this.pointerX = p.x;
      this.pointerY = p.y;
    });

    const endPtr = () => {
      this.pointerActive = false;
    };
    this.canvas.addEventListener('pointerup', endPtr);
    this.canvas.addEventListener('pointercancel', endPtr);

    window.addEventListener('keydown', (e) => {
      this.keys[e.code] = true;
    });
    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
    });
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
    this.w = Math.max(180, Math.floor(rect.width));
    this.h = Math.max(240, Math.floor(rect.height));
    this.canvas.width = Math.floor(this.w * dpr);
    this.canvas.height = Math.floor(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  startBattle(ctxData) {
    this.resize();
    this.stage = ctxData.stage;
    this.rank = ctxData.rank;
    this.encounterTier = ctxData.encounterTier || null;
    this.syns = ctxData.syns;
    this.globalBuffs = ctxData.globalBuffs;
    this.env = ctxData.env;
    this.goldAtStart = ctxData.gold;

    // Build frontline & backline fighter runtime objects
    this.frontUnits = ctxData.frontUnits.map((u, idx) => this.buildUnitRuntime(u, 'front', idx));
    this.backUnits = ctxData.backUnits.map((u, idx) => this.buildUnitRuntime(u, 'back', idx));

    // If player deployed only backline units, promote first backline visually as command drone
    const allUnits = [...this.frontUnits, ...this.backUnits];
    let totalShield = ECON.baseSquadShield;
    for (const u of allUnits) {
      totalShield += u.hp;
    }
    const shieldMult = 1
      + (this.syns.frost ? this.syns.frost.shieldBonus : 0)
      + (this.syns.mars ? this.syns.mars.hpPct : 0)
      + (this.globalBuffs.shield || 0)
      + (this.env.effect.shieldMult ? this.env.effect.shieldMult - 1 : 0);
    this.maxShield = Math.round(totalShield * shieldMult);
    this.shield = this.maxShield;

    this.squadX = this.w * 0.5;
    this.squadY = this.h * 0.78;
    this.invulnTimer = 1.0;

    this.energy = 0;
    this.overdriveTimer = 0;
    this.triggeredOverdrive = false;
    this.tempWeaponUp = 0;
    this.bombs = 1 + (this.env.effect.extraBomb || 0) + (this.globalBuffs.extraBomb || 0);
    this.bombFlash = 0;

    this.timeLeft = this.stage.duration;
    this.elapsed = 0;
    this.bgScroll = 0;
    this.shake = 0;
    this.nightSlashTimer = 2.5;
    this.frostFreezeTimer = 5.0;

    // Mars 3-piece: instant Super Overdrive at start!
    if (this.syns.mars && this.syns.mars.level >= 3) {
      this.enterOverdrive(true);
    }

    this.pBullets = [];
    this.eBullets = [];
    this.enemies = [];
    this.particles = [];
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

    // Build wave spawn queue
    this.spawnQueue = [];
    this.totalExpectedEnemies = 0;
    let tCursor = 0.4;
    for (const grp of this.stage.enemies) {
      for (let i = 0; i < grp.count; i++) {
        this.spawnQueue.push({
          time: tCursor,
          kind: 'normal',
          cfg: grp,
          lane: (i + 0.5) / Math.max(1, grp.count),
        });
        this.totalExpectedEnemies++;
        tCursor += Math.max(0.55, (this.stage.duration * 0.52) / Math.max(4, this.stage.enemies.reduce((s, g) => s + g.count, 0)));
      }
    }
    if (this.stage.boss) {
      this.spawnQueue.push({
        time: 2.2,
        kind: 'boss',
        cfg: this.stage.boss,
        lane: 0.5,
      });
      this.totalExpectedEnemies++;
    }
    this.spawnQueue.sort((a, b) => a.time - b.time);
    this.bossRef = null;

    this.running = true;
    this.lastTs = performance.now();
    this.hudTick = 0;
    this.loop(this.lastTs);
  }

  buildUnitRuntime(inst, row, slotIdx) {
    const def = UNIT_MAP[inst.defId];
    const starMult = Number(ECON.starMultipliers[String(inst.stars)] || 1.0);
    const empowered = def.prefRow === row;
    const empBonus = empowered ? (row === 'front' ? (ECON.empowerAtkBonus + (this.globalBuffs.frontAmp || 0)) : ECON.empowerAtkBonus) : 0;

    let atkPct = empBonus + (this.globalBuffs.dmg || 0);
    let ratePct = (empowered && row === 'front' ? ECON.empowerFrontRateBonus : 0) + (this.globalBuffs.rate || 0);
    let hpFlat = 0;
    let critRate = 0.08 + (this.globalBuffs.critRate || 0);
    let critDmg = 1.55 + (this.globalBuffs.critDmg || 0);
    let extraShot = 0;
    let rampRate = 0;
    let energyPct = 0;
    let goldDrop = this.globalBuffs.goldDrop || 0;
    let shieldRegen = 0;
    let odShield = 0;
    let odDmg = 0;
    let chainVolt = false;

    for (const itemId of inst.items) {
      const it = ALL_ITEMS[itemId];
      if (!it) {
        continue;
      }
      const st = it.stats;
      if (st.atkPct) { atkPct += st.atkPct; }
      if (st.ratePct) { ratePct += st.ratePct; }
      if (st.hpFlat) { hpFlat += st.hpFlat; }
      if (st.critRate) { critRate += st.critRate; }
      if (st.critDmg) { critDmg += st.critDmg; }
      if (st.extraShot) { extraShot += st.extraShot; }
      if (st.rampRate) { rampRate += st.rampRate; }
      if (st.energyPct) { energyPct += st.energyPct; }
      if (st.goldDrop) { goldDrop += st.goldDrop; }
      if (st.shieldRegen) { shieldRegen += st.shieldRegen; }
      if (st.odShield) { odShield += st.odShield; }
      if (st.odDmg) { odDmg += st.odDmg; }
      if (st.chainVolt) { chainVolt = true; }
    }

    // Apply synergies
    if (this.syns.federation) {
      ratePct += this.syns.federation.fireRate || 0;
      extraShot += this.syns.federation.extraShot || 0;
      if (this.syns.federation.level >= 3) {
        atkPct += 0.25;
      }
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
      atkPct += this.syns.mars.allDmg || 0;
      odDmg += this.syns.mars.overdriveBonus || 0;
    }
    if (this.syns.night && this.syns.night.dmg) {
      atkPct += this.syns.night.dmg;
    }
    if (this.syns.wealth && this.syns.wealth.goldToDmg) {
      atkPct += Math.min(1.0, this.goldAtStart * this.syns.wealth.goldToDmg);
    }
    if (this.syns.overdrive) {
      energyPct += this.syns.overdrive.energyGain || 0;
      odDmg += this.syns.overdrive.odDmg || 0;
    }
    if (row === 'back') {
      atkPct += (this.globalBuffs.backAmp || 0);
      ratePct += (this.syns.night ? this.syns.night.supportSpeed : 0) + (this.globalBuffs.backAmp || 0) * 0.5;
    }

    // Special aura: 幻翎千影 grants +35% attack speed to all
    const hasFeatherAura = [...(this.backUnits || [])].length >= 0; // applied in global pass below
    void hasFeatherAura;

    return {
      uid: inst.uid,
      def,
      stars: inst.stars,
      row,
      slotIdx,
      empowered,
      atk: def.atk * starMult * (1 + atkPct),
      hp: Math.round(def.hp * starMult + hpFlat),
      baseRate: def.rate * (1 + ratePct),
      rampBonus: 0,
      rampRate,
      critRate: Math.min(0.95, critRate),
      critDmg,
      extraShot,
      energyPct,
      goldDrop,
      shieldRegen,
      odShield,
      odDmg,
      chainVolt,
      fireCd: Math.random() * 0.35,
      supportMaxCd: row === 'back' ? Math.max(0.85, 2.3 / (1 + ratePct * 0.6)) : 0,
      supportCd: 0.4 + slotIdx * 0.35,
      x: 0,
      y: 0,
      hitCounter: 0,
    };
  }

  stop() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  triggerBomb() {
    if (!this.running || this.bombs <= 0) {
      return false;
    }
    this.bombs--;
    this.bombFlash = 0.65;
    this.shake = 16;
    SFX.bomb();

    // Vaporize all enemy bullets into crystals!
    for (const eb of this.eBullets) {
      this.spawnParticles(eb.x, eb.y, '#ffe08a', 3);
      if (Math.random() < 0.25) {
        this.loots.push({ x: eb.x, y: eb.y, vy: 85, kind: 'energy' });
      }
    }
    this.eBullets = [];
    this.lasers = [];

    // Massive AoE damage to all enemies
    const squadAtk = Math.max(120, [...this.frontUnits, ...this.backUnits].reduce((s, u) => s + u.atk, 0));
    const dmg = squadAtk * (ECON.bombBaseDmgMult + (this.globalBuffs.bombDmg || 0));
    for (const e of this.enemies) {
      this.damageEnemy(e, dmg, this.frontUnits[0] || this.backUnits[0], true, '#ffe08a');
    }
    this.addFloat(this.w * 0.5, this.h * 0.42, '💥 雷霆终极爆弹 · 全屏清弹！', '#ffe08a', 17);
    return true;
  }

  enterOverdrive(silent = false) {
    const dur = ECON.overdriveDurationSec * (1 + (this.globalBuffs.odDur || 0));
    this.overdriveTimer = dur;
    this.energy = 100;
    this.triggeredOverdrive = true;
    this.shake = 9;
    if (!silent) {
      SFX.overdrive();
    }
    // Restore shield from overdrive synergy / moon gear
    let heal = 0;
    if (this.syns.overdrive && this.syns.overdrive.level >= 2) {
      heal += Math.round(this.maxShield * 0.25);
    }
    for (const u of [...this.frontUnits, ...this.backUnits]) {
      if (u.odShield) {
        heal += u.odShield;
      }
    }
    if (heal > 0) {
      this.shield = Math.min(this.maxShield, this.shield + heal);
      this.addFloat(this.squadX, this.squadY - 40, `+${heal} 护盾`, '#4ade80', 13);
    }
    this.addFloat(this.w * 0.5, this.h * 0.36, '⚡ 超级暴走 MAX OVERDRIVE ⚡', '#ffe08a', 18);
    if (this.cb.onOverdrive) {
      this.cb.onOverdrive();
    }
  }

  loop(ts) {
    if (!this.running) {
      return;
    }
    const rawDt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
    this.lastTs = ts;
    const dt = rawDt * this.speedMult;

    this.update(dt);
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
        icon: u.def.icon,
        name: u.def.name,
        pct: Math.min(100, Math.round(((u.supportMaxCd - u.supportCd) / Math.max(0.1, u.supportMaxCd)) * 100)),
      })),
      dpsList: Object.values(this.damageByUid).sort((a, b) => b.dmg - a.dmg),
    };
  }

  update(dt) {
    this.elapsed += dt;
    this.timeLeft -= dt;
    this.bgScroll += dt * (this.overdriveTimer > 0 ? 185 : 78);
    if (this.invulnTimer > 0) { this.invulnTimer -= dt; }
    if (this.shake > 0) { this.shake = Math.max(0, this.shake - dt * 28); }
    if (this.bombFlash > 0) { this.bombFlash = Math.max(0, this.bombFlash - dt * 1.4); }

    // Overdrive countdown
    if (this.overdriveTimer > 0) {
      this.overdriveTimer -= dt;
      this.energy = Math.max(0, (this.overdriveTimer / (ECON.overdriveDurationSec * (1 + (this.globalBuffs.odDur || 0)))) * 100);
    }

    // Shield regen from items
    let regen = 0;
    for (const u of [...this.frontUnits, ...this.backUnits]) {
      regen += u.shieldRegen || 0;
    }
    if (regen > 0 && this.shield > 0) {
      this.shield = Math.min(this.maxShield, this.shield + regen * dt);
    }

    // Spawn enemies from queue
    while (this.spawnQueue.length > 0 && this.spawnQueue[0].time <= this.elapsed) {
      const sp = this.spawnQueue.shift();
      this.spawnEnemy(sp);
    }

    // Move player squad (Manual pointer/keyboard overrides auto-pilot seamlessly!)
    this.updateSquadMovement(dt);

    // Position frontline units in tight V-formation
    const fCount = this.frontUnits.length;
    const offsets = fCount === 1
      ? [[0, 0]]
      : fCount === 2
        ? [[-36, 4], [36, 4]]
        : fCount === 3
          ? [[0, -14], [-48, 12], [48, 12]]
          : [[-22, -12], [22, -12], [-66, 16], [66, 16]];
    this.frontUnits.forEach((u, i) => {
      const off = offsets[i] || [0, 0];
      u.x = Math.max(28, Math.min(this.w - 28, this.squadX + off[0]));
      u.y = Math.max(90, Math.min(this.h - 46, this.squadY + off[1]));
    });

    // Check global feather aura from 幻翎千影
    const featherMult = [...this.frontUnits, ...this.backUnits].some(u => u.def.id === 'm08') ? 1.35 : 1.0;

    // Frontline shooting
    for (const u of this.frontUnits) {
      u.fireCd -= dt;
      if (u.fireCd <= 0) {
        const odRate = this.overdriveTimer > 0 ? ECON.overdriveRateMult : 1.0;
        const rate = (u.baseRate + u.rampBonus) * odRate * featherMult;
        u.fireCd = 1 / Math.max(0.6, rate);
        if (u.rampRate > 0) {
          u.rampBonus = Math.min(8.0, u.rampBonus + u.rampRate);
        }
        this.fireUnitWeapon(u, false);
        SFX.shoot();
      }
    }

    // Backline support units shooting from bottom edge!
    for (let i = 0; i < this.backUnits.length; i++) {
      const u = this.backUnits[i];
      u.x = this.w * ((i + 1) / (this.backUnits.length + 1));
      u.y = this.h - 24;
      u.supportCd -= dt * (this.overdriveTimer > 0 ? 1.45 : 1.0) * featherMult;
      if (u.supportCd <= 0) {
        u.supportCd = u.supportMaxCd;
        if (u.rampRate > 0) {
          u.rampBonus = Math.min(5.0, u.rampBonus + u.rampRate * 2);
        }
        this.fireUnitWeapon(u, true);
        // Special support effects
        if (u.def.id === 'p10' || u.def.id === 'm04') {
          const heal = Math.round(this.maxShield * (u.def.id === 'm04' ? 0.08 : 0.05));
          this.shield = Math.min(this.maxShield, this.shield + heal);
          this.spawnLoot(u.x, this.h * 0.38, 'coin');
          if (u.def.id === 'm04') {
            for (const e of this.enemies) {
              e.frozen = Math.max(e.frozen || 0, 1.3);
            }
            this.addFloat(this.w * 0.5, this.h * 0.3, '❄️ 绝对零度冻结 + 钻石星币雨！', '#38bdf8', 13);
          }
        }
      }
    }

    // Night synergy periodic dimensional slash (clears enemy bullets!)
    if (this.syns.night && this.syns.night.slash) {
      this.nightSlashTimer -= dt;
      if (this.nightSlashTimer <= 0) {
        this.nightSlashTimer = this.syns.night.level >= 3 ? 2.8 : 4.2;
        const slashDmg = Math.max(85, [...this.frontUnits, ...this.backUnits].reduce((s, u) => s + u.atk, 0) * 0.7);
        this.pBullets.push({
          x: this.squadX, y: this.squadY - 20, vx: 0, vy: -520,
          r: 44, dmg: slashDmg, color: '#c084fc', kind: 'mars_blade',
          pierce: 99, slicesBullets: true, owner: this.frontUnits[0] || this.backUnits[0],
        });
      }
    }

    // Frost 3-piece periodic freeze pulse
    if (this.syns.frost && this.syns.frost.level >= 2) {
      this.frostFreezeTimer -= dt;
      if (this.frostFreezeTimer <= 0) {
        this.frostFreezeTimer = 5.5;
        for (const e of this.enemies) {
          e.frozen = Math.max(e.frozen || 0, 1.4);
        }
        this.addFloat(this.w * 0.5, this.h * 0.28, '❄️ 绝对零度场', '#67e8f9', 13);
      }
    }

    // Update player bullets
    this.updatePlayerBullets(dt);

    // Update enemies & enemy firing
    this.updateEnemies(dt);

    // Update enemy bullets & lasers
    this.updateEnemyBullets(dt);

    // Update loots
    this.updateLoots(dt);

    // Update particles / floats / lightning arcs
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
      f.y -= 34 * dt;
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

    // Check battle end conditions
    if (this.shield <= 0) {
      this.finishBattle(false);
      return;
    }
    if (this.spawnQueue.length === 0 && this.enemies.length === 0) {
      this.finishBattle(true);
      return;
    }
    if (this.timeLeft <= 0) {
      // Timeout: if remaining enemy HP ratio < 20% treat as narrow win? No, true Currency Wars checks full clear!
      this.finishBattle(false);
    }
  }

  updateSquadMovement(dt) {
    const speed = 360;
    let manual = false;
    let dx = 0;
    let dy = 0;
    if (this.keys['KeyW'] || this.keys['ArrowUp']) { dy -= 1; manual = true; }
    if (this.keys['KeyS'] || this.keys['ArrowDown']) { dy += 1; manual = true; }
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) { dx -= 1; manual = true; }
    if (this.keys['KeyD'] || this.keys['ArrowRight']) { dx += 1; manual = true; }

    if (manual) {
      const len = Math.hypot(dx, dy) || 1;
      this.squadX += (dx / len) * speed * dt;
      this.squadY += (dy / len) * speed * dt;
    } else if (this.pointerActive) {
      const lerp = Math.min(1, dt * 18);
      this.squadX += (this.pointerX - this.squadX) * lerp;
      this.squadY += (this.pointerY - this.squadY) * lerp;
    } else if (this.autoPilot) {
      // Smart Auto-Pilot AI: dodge nearby bullets + seek nearby loot + align with enemy
      let targetX = this.w * 0.5 + Math.sin(this.elapsed * 1.15) * (this.w * 0.24);
      let targetY = this.h * 0.78;

      if (this.enemies.length > 0) {
        // Align under lowest-hp or boss target slightly
        const focus = this.bossRef || this.enemies[0];
        targetX = focus.x + Math.sin(this.elapsed * 1.8) * 52;
      }

      // Seek nearest loot
      let bestLoot = null;
      let bestLDist = 240;
      for (const l of this.loots) {
        const d = Math.hypot(l.x - this.squadX, l.y - this.squadY);
        if (d < bestLDist && l.y > this.h * 0.35) {
          bestLDist = d;
          bestLoot = l;
        }
      }
      if (bestLoot) {
        targetX = bestLoot.x;
        targetY = Math.max(this.h * 0.55, Math.min(this.h - 54, bestLoot.y));
      }

      // Repel from incoming enemy bullets & active lasers!
      let repelX = 0;
      let repelY = 0;
      for (const eb of this.eBullets) {
        const ddx = this.squadX - eb.x;
        const ddy = this.squadY - eb.y;
        const dist = Math.hypot(ddx, ddy);
        if (dist < 110 && dist > 1) {
          const force = Math.pow((110 - dist) / 110, 2) * 520;
          repelX += (ddx / dist) * force;
          repelY += (ddy / dist) * force * 0.6;
        }
      }
      for (const ls of this.lasers) {
        if (Math.abs(this.squadX - ls.x) < ls.width + 45) {
          repelX += (this.squadX >= ls.x ? 1 : -1) * 460;
        }
      }

      const vx = (targetX - this.squadX) * 3.4 + repelX;
      const vy = (targetY - this.squadY) * 3.4 + repelY;
      const vLen = Math.hypot(vx, vy);
      const maxAutoSpeed = 310;
      if (vLen > 1) {
        const clamped = Math.min(maxAutoSpeed, vLen);
        this.squadX += (vx / vLen) * clamped * dt;
        this.squadY += (vy / vLen) * clamped * dt;
      }
    }

    this.squadX = Math.max(42, Math.min(this.w - 42, this.squadX));
    this.squadY = Math.max(this.h * 0.45, Math.min(this.h - 50, this.squadY));
  }

  fireUnitWeapon(u, isSupport) {
    const odMult = this.overdriveTimer > 0 ? (ECON.overdriveDmgMult + (u.odDmg || 0)) : 1.0;
    const baseDmg = u.atk * odMult * (isSupport ? 1.55 : 1.0);
    const shots = 1 + u.extraShot + (this.tempWeaponUp > 0 ? 1 : 0) + (this.overdriveTimer > 0 ? 1 : 0);
    const pierceBase = (this.syns.laser ? this.syns.laser.pierce : 0);
    const pat = u.def.pattern;
    const col = u.def.color;

    const addB = (cfg) => {
      this.pBullets.push({
        x: u.x, y: u.y - 16, vx: 0, vy: -640, r: 6,
        dmg: baseDmg, color: col, kind: pat,
        pierce: pierceBase, homing: false, slicesBullets: false,
        owner: u, ...cfg,
      });
    };

    if (pat === 'spread' || pat === 'twin') {
      const count = Math.min(7, shots + (pat === 'twin' ? 2 : 1));
      const spread = 0.14;
      for (let i = 0; i < count; i++) {
        const ang = (i - (count - 1) / 2) * spread;
        addB({
          vx: Math.sin(ang) * 620,
          vy: -Math.cos(ang) * 620,
          dmg: baseDmg * (pat === 'twin' ? 0.72 : 0.78),
          r: u.stars >= 3 ? 8 : 6,
        });
      }
    } else if (pat === 'laser' || pat === 'beam') {
      const count = Math.min(4, shots);
      for (let i = 0; i < count; i++) {
        const ox = (i - (count - 1) / 2) * 16;
        addB({
          x: u.x + ox, vy: -880, r: pat === 'beam' ? 14 : 8,
          dmg: baseDmg * (pat === 'beam' ? 1.55 : 1.05),
          pierce: pierceBase + (pat === 'beam' ? 6 : 2),
          kind: 'laser',
        });
      }
    } else if (pat === 'missile' || pat === 'ghost' || pat === 'mars_feather') {
      const count = Math.min(6, shots + (pat === 'mars_feather' ? 3 : 1));
      for (let i = 0; i < count; i++) {
        const ang = (i - (count - 1) / 2) * 0.28;
        addB({
          vx: Math.sin(ang) * 320, vy: -420,
          r: pat === 'mars_feather' ? 8 : 7,
          dmg: baseDmg * (pat === 'mars_feather' ? 0.92 : 0.95),
          homing: true,
          split: pat === 'ghost',
          kind: pat,
        });
      }
    } else if (pat === 'crescent' || pat === 'blade' || pat === 'mars_blade') {
      const count = Math.min(4, shots);
      for (let i = 0; i < count; i++) {
        const ang = (i - (count - 1) / 2) * 0.16;
        addB({
          vx: Math.sin(ang) * 580, vy: -Math.cos(ang) * 580,
          r: pat === 'mars_blade' ? 28 : 15,
          dmg: baseDmg * (pat === 'mars_blade' ? 1.45 : 1.08),
          pierce: pierceBase + (pat === 'mars_blade' ? 8 : 2),
          slicesBullets: pat === 'mars_blade' || u.stars >= 3,
          kind: pat,
        });
      }
    } else if (pat === 'frost' || pat === 'prism' || pat === 'mars_glacier') {
      const count = Math.min(6, shots + (pat === 'mars_glacier' ? 2 : 1));
      for (let i = 0; i < count; i++) {
        const ang = (i - (count - 1) / 2) * 0.17;
        addB({
          vx: Math.sin(ang) * 560, vy: -Math.cos(ang) * 560,
          r: pat === 'mars_glacier' ? 12 : 8,
          dmg: baseDmg * 0.85,
          frost: true,
          pierce: pierceBase + (pat === 'mars_glacier' ? 3 : 0),
          kind: 'frost',
        });
      }
    } else if (pat === 'flame' || pat === 'mars_phoenix') {
      const count = Math.min(5, shots + 1);
      for (let i = 0; i < count; i++) {
        const ang = (i - (count - 1) / 2) * 0.16;
        addB({
          vx: Math.sin(ang) * 580, vy: -Math.cos(ang) * 580,
          r: pat === 'mars_phoenix' ? 14 : 9,
          dmg: baseDmg * (pat === 'mars_phoenix' ? 1.15 : 0.92),
          burn: pat === 'mars_phoenix' ? 3 : 2,
          pierce: pierceBase + (pat === 'mars_phoenix' ? 2 : 0),
          kind: 'flame',
        });
      }
    } else if (pat === 'volt') {
      const count = Math.min(4, shots);
      for (let i = 0; i < count; i++) {
        const ang = (i - (count - 1) / 2) * 0.18;
        addB({
          vx: Math.sin(ang) * 660, vy: -Math.cos(ang) * 660,
          r: 9, dmg: baseDmg * 1.02, chain: true, kind: 'volt',
        });
      }
    } else if (pat === 'mars_barrage') {
      // 自由悍将: 5-way barrage + 2 homing missiles!
      for (let i = -2; i <= 2; i++) {
        addB({
          vx: Math.sin(i * 0.14) * 680, vy: -Math.cos(i * 0.14) * 680,
          r: 8, dmg: baseDmg * 0.72, kind: 'spread',
        });
      }
      addB({ vx: -260, vy: -340, r: 8, dmg: baseDmg * 0.9, homing: true, kind: 'missile', color: '#ffe08a' });
      addB({ vx: 260, vy: -340, r: 8, dmg: baseDmg * 0.9, homing: true, kind: 'missile', color: '#ffe08a' });
    }
  }

  spawnEnemy(sp) {
    const cfg = sp.cfg;
    const isBoss = sp.kind === 'boss';
    const planeDiff = PLANE_DIFF[this.stage.plane] || PLANE_DIFF[1];
    const encHpMult = this.encounterTier ? this.encounterTier.hpMult : 1.0;
    const encDmgMult = this.encounterTier ? this.encounterTier.dmgMult : 1.0;
    const rankRateMult = this.rank.rateMult || 1.0;

    // Higher Rank AND Higher Plane BOTH escalate enemy HP, Damage, and Fire Rate!
    const hp = Math.round(cfg.hp * this.rank.hpMult * planeDiff.hpMult * encHpMult);
    const dmg = cfg.dmg * this.rank.dmgMult * planeDiff.dmgMult * encDmgMult;
    const fireRate = cfg.fireRate * rankRateMult * planeDiff.rateMult;
    const x = isBoss ? this.w * 0.5 : (this.w * 0.12 + sp.lane * this.w * 0.76);
    const targetY = isBoss ? this.h * 0.20 : (60 + (Math.random() * 0.24) * this.h);

    const hpBars = isBoss ? Math.max(1, Math.min(3, planeDiff.bossHpBars || this.stage.plane || 1)) : 1;
    const enemy = {
      id: Math.random(),
      isBoss,
      hpBars,
      curBarIdx: hpBars,
      lootPinata: Boolean(cfg.lootPinata),
      sprite: cfg.sprite,
      name: cfg.name,
      x,
      y: -60,
      targetY,
      baseX: x,
      vx: (Math.random() - 0.5) * 70,
      hp,
      maxHp: hp,
      dmg,
      r: isBoss ? 48 : (cfg.hp > 700 ? 26 : 20),
      fireRate,
      fireCd: isBoss ? 1.5 : (0.9 + Math.random() * 1.0),
      pattern: cfg.pattern || 'aim',
      patterns: cfg.patterns || [cfg.pattern || 'aim'],
      patIdx: 0,
      score: cfg.score || 100,
      hitFlash: 0,
      burnStacks: 0,
      vuln: 0,
      frozen: 0,
      phase2: false,
      swayPhase: Math.random() * Math.PI * 2,
    };
    this.enemies.push(enemy);
    if (isBoss) {
      this.bossRef = enemy;
      this.addFloat(this.w * 0.5, this.h * 0.28, `⚠️ 警告：${enemy.name} 降临！`, '#ff6b81', 17);
      this.shake = 10;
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
        b.vx += (tx / len) * 1450 * dt;
        b.vy += (ty / len) * 1450 * dt;
        const spd = Math.hypot(b.vx, b.vy);
        if (spd > 620) {
          b.vx = (b.vx / spd) * 620;
          b.vy = (b.vy / spd) * 620;
        }
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      // Blade slicing enemy bullets!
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

      // Check collision with enemies
      let consumed = false;
      for (let j = this.enemies.length - 1; j >= 0; j--) {
        const e = this.enemies[j];
        if (b.hitSet && b.hitSet.has(e.id)) {
          continue;
        }
        if (Math.hypot(e.x - b.x, e.y - b.y) < e.r + b.r) {
          const u = b.owner;
          const isCrit = Math.random() < (u ? u.critRate : 0.1);
          let dmg = b.dmg * (isCrit ? (u ? u.critDmg : 1.55) : 1.0);
          if (e.isBoss && this.syns.laser && this.syns.laser.bossDmg) {
            dmg *= (1 + this.syns.laser.bossDmg);
          }
          if (e.vuln > 0) {
            dmg *= 1.18;
          }
          if (this.syns.alien && this.syns.alien.level >= 2) {
            e.vuln = 3.0;
          }
          if (b.frost) {
            e.frozen = Math.max(e.frozen || 0, 0.45);
          }

          this.damageEnemy(e, dmg, u, isCrit, b.color);

          // Phoenix burn-explode system!
          const burnAdd = (b.burn || 0) + (this.syns.phoenix ? 1 : 0);
          if (burnAdd > 0 && this.syns.phoenix) {
            e.burnStacks += burnAdd;
            const threshold = this.syns.phoenix.level >= 2 ? 4 : 5;
            if (e.burnStacks >= threshold) {
              e.burnStacks = 0;
              const rad = this.syns.phoenix.radius;
              const boomDmg = (u ? u.atk : 40) * this.syns.phoenix.burnDmg * 2.2;
              this.spawnParticles(e.x, e.y, '#fb7185', 14);
              this.addFloat(e.x, e.y - 16, '🔥 燃爆!', '#fb923c', 12);
              for (const other of this.enemies) {
                if (Math.hypot(other.x - e.x, other.y - e.y) <= rad) {
                  this.damageEnemy(other, boomDmg, u, false, '#fb7185');
                }
              }
            }
          }

          // Chain lightning (超荷风暴 or 风暴连锁电翼)
          if (b.chain || (isCrit && u && u.chainVolt)) {
            this.triggerChainLightning(e, dmg * 0.55, u);
          }

          // Ghost split
          if (b.split && !b.isSplitChild) {
            for (const dir of [-1, 1]) {
              this.pBullets.push({
                x: b.x, y: b.y, vx: dir * 240, vy: -320, r: 5,
                dmg: b.dmg * 0.55, color: '#e879f9', kind: 'ghost',
                homing: true, isSplitChild: true, pierce: 0, owner: u,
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

  triggerChainLightning(sourceEnemy, dmg, owner) {
    let jumps = 0;
    for (const target of this.enemies) {
      if (target.id === sourceEnemy.id || target.hp <= 0) {
        continue;
      }
      if (Math.hypot(target.x - sourceEnemy.x, target.y - sourceEnemy.y) < 210) {
        this.lightningArcs.push({ x1: sourceEnemy.x, y1: sourceEnemy.y, x2: target.x, y2: target.y, life: 0.14 });
        this.damageEnemy(target, dmg, owner, false, '#60a5fa');
        jumps++;
        if (jumps >= 3) {
          break;
        }
      }
    }
  }

  damageEnemy(e, dmg, owner, isCrit, color) {
    if (e.hp <= 0) {
      return;
    }
    e.hp -= dmg;
    e.hitFlash = 0.08;
    SFX.hit();

    if (owner && this.damageByUid[owner.uid]) {
      this.damageByUid[owner.uid].dmg += dmg;
    }

    // Charge Overdrive energy
    if (this.overdriveTimer <= 0) {
      const eMult = (this.env.effect.energyMult || 1.0) * (1 + (owner ? owner.energyPct : 0));
      this.energy = Math.min(100, this.energy + (e.isBoss ? 0.55 : 0.9) * eMult);
      if (this.energy >= 100) {
        this.enterOverdrive(false);
      }
    }

    if (isCrit || e.isBoss || Math.random() < 0.25) {
      this.addFloat(
        e.x + (Math.random() - 0.5) * 20,
        e.y - 10,
        `${Math.round(dmg)}${isCrit ? '!' : ''}`,
        isCrit ? '#ffe08a' : (color || '#fff'),
        isCrit ? 13 : 10
      );
    }

    if (e.hp <= 0) {
      const idx = this.enemies.indexOf(e);
      if (idx !== -1) {
        this.enemies.splice(idx, 1);
      }
      this.kills++;
      this.shake = Math.max(this.shake, e.isBoss ? 18 : 5);
      SFX.explode(e.isBoss);
      this.spawnParticles(e.x, e.y, e.isBoss ? '#ffe08a' : '#ff6b81', e.isBoss ? 36 : 14);

      // Loot drops!
      const lootMult = this.env.effect.lootMult || 1.0;
      let goldChance = 0.16;
      if (this.syns.wealth) { goldChance += this.syns.wealth.goldChance; }
      for (const u of [...this.frontUnits, ...this.backUnits]) {
        goldChance += u.goldDrop || 0;
      }
      goldChance *= lootMult;

      if (e.isBoss) {
        for (let k = 0; k < 5; k++) {
          this.spawnLoot(e.x + (Math.random() - 0.5) * 70, e.y + (Math.random() - 0.5) * 40, 'coin');
        }
      } else if (e.lootPinata) {
        // Reward stage treasure pinata: guaranteed coin shower + powerups!
        const coinCnt = e.maxHp > 350 ? 3 : 2;
        for (let k = 0; k < coinCnt; k++) {
          this.spawnLoot(e.x + (Math.random() - 0.5) * 42, e.y + (Math.random() - 0.5) * 24, 'coin');
        }
        if (Math.random() < 0.45) {
          this.spawnLoot(e.x, e.y, Math.random() < 0.5 ? 'energy' : 'shield');
        }
      } else {
        if (Math.random() < Math.min(0.85, goldChance)) {
          this.spawnLoot(e.x, e.y, 'coin');
        }
        const r = Math.random();
        if (r < 0.14 * lootMult) {
          this.spawnLoot(e.x + 10, e.y, 'energy');
        } else if (r < 0.22 * lootMult) {
          this.spawnLoot(e.x - 10, e.y, 'up');
        } else if (r < 0.29 * lootMult) {
          this.spawnLoot(e.x, e.y + 8, 'shield');
        }
      }
    }
  }

  spawnLoot(x, y, kind) {
    this.loots.push({
      x, y,
      vx: (Math.random() - 0.5) * 55,
      vy: 70 + Math.random() * 45,
      kind,
    });
  }

  updateEnemies(dt) {
    const frostSlow = this.syns.frost ? this.syns.frost.slow : 0;

    for (const e of this.enemies) {
      if (e.hitFlash > 0) { e.hitFlash -= dt; }
      if (e.vuln > 0) { e.vuln -= dt; }
      if (e.frozen > 0) { e.frozen -= dt; }

      const moveMult = (e.frozen > 0 ? 0.25 : 1.0) * (1 - frostSlow * 0.5);
      if (e.y < e.targetY) {
        e.y += 140 * dt * moveMult;
      } else {
        e.swayPhase += dt * (e.isBoss ? 1.05 : 1.45) * moveMult;
        const amp = e.isBoss ? this.w * 0.26 : 58;
        e.x = Math.max(44, Math.min(this.w - 44, e.baseX + Math.sin(e.swayPhase) * amp));
      }

      if (e.isBoss && e.hp > 0) {
        if (e.hpBars > 1) {
          const perBar = e.maxHp / e.hpBars;
          const nowBar = Math.max(1, Math.min(e.hpBars, Math.ceil(e.hp / Math.max(1, perBar))));
          if (nowBar < e.curBarIdx) {
            e.curBarIdx = nowBar;
            e.fireRate *= 1.16;
            this.shake = 13;
            SFX.explode(true);
            this.spawnParticles(e.x, e.y, '#ffe08a', 24);
            this.addFloat(this.w * 0.5, e.y + 30, `💥 击破首领护甲 · 剩余 ×${nowBar} 管血！`, '#ffe08a', 14);
          }
        } else if (!e.phase2 && e.hp < e.maxHp * 0.5) {
          e.phase2 = true;
          e.fireRate *= 1.24;
          this.shake = 10;
          this.addFloat(this.w * 0.5, e.y + 30, '💢 首领半血狂暴！', '#ff4d6d', 14);
        }
      }

      e.fireCd -= dt * moveMult;
      if (e.fireCd <= 0 && e.y >= e.targetY - 20) {
        e.fireCd = 1 / Math.max(0.35, e.fireRate);
        const pat = e.isBoss ? e.patterns[e.patIdx++ % e.patterns.length] : e.pattern;
        this.fireEnemyPattern(e, pat, 1 - frostSlow);
      }
    }
  }

  fireEnemyPattern(e, pat, spdMult) {
    const bSpd = (e.isBoss ? 225 : 195) * spdMult;
    const angToPlayer = Math.atan2(this.squadY - e.y, this.squadX - e.x);

    const addEB = (ang, spd, r = 6, col = '#ff6b81') => {
      this.eBullets.push({
        x: e.x, y: e.y + e.r * 0.5,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r, dmg: e.dmg, color: col,
      });
    };

    if (pat === 'aim') {
      addEB(angToPlayer, bSpd, 6, '#ff6b81');
    } else if (pat === 'aimBurst') {
      for (let i = -1; i <= 1; i++) {
        addEB(angToPlayer + i * 0.14, bSpd * 1.12, 7, '#fb923c');
      }
    } else if (pat === 'fan3') {
      for (let i = -1; i <= 1; i++) {
        addEB(Math.PI / 2 + i * 0.26, bSpd, 6, '#ff6b81');
      }
    } else if (pat === 'fan5') {
      for (let i = -2; i <= 2; i++) {
        addEB(angToPlayer + i * 0.22, bSpd, 6.5, '#f472b6');
      }
    } else if (pat === 'ring') {
      const n = e.isBoss ? 14 : 9;
      const offset = this.elapsed * 0.9;
      for (let i = 0; i < n; i++) {
        addEB(offset + (i / n) * Math.PI * 2, bSpd * 0.85, 6, '#c084fc');
      }
    } else if (pat === 'spiral') {
      const n = e.isBoss ? 8 : 5;
      for (let i = 0; i < n; i++) {
        addEB(this.elapsed * 2.1 + (i / n) * Math.PI * 2, bSpd * 0.92, 6.5, '#ffe08a');
      }
    } else if (pat === 'laserSweep') {
      // Warning telegraph laser!
      this.lasers.push({
        x: e.x, y: e.y + 20, width: 22,
        warn: 0.95, active: 0.85, dmg: e.dmg * 1.6, hitTick: 0,
      });
      // Plus side fans
      for (let i = -1; i <= 1; i++) {
        addEB(angToPlayer + i * 0.32, bSpd * 0.95, 6, '#ff4d6d');
      }
    }
  }

  updateEnemyBullets(dt) {
    const coreHitR = 13; // Forgiving shmup hitbox core on squad center!
    for (let i = this.eBullets.length - 1; i >= 0; i--) {
      const b = this.eBullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.x < -40 || b.x > this.w + 40 || b.y < -40 || b.y > this.h + 40) {
        this.eBullets.splice(i, 1);
        continue;
      }
      if (this.invulnTimer <= 0 && Math.hypot(b.x - this.squadX, b.y - this.squadY) < coreHitR + b.r) {
        this.eBullets.splice(i, 1);
        this.hitPlayer(b.dmg);
      }
    }

    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const ls = this.lasers[i];
      if (ls.warn > 0) {
        ls.warn -= dt;
      } else {
        ls.active -= dt;
        ls.hitTick -= dt;
        if (this.invulnTimer <= 0 && ls.hitTick <= 0 && Math.abs(this.squadX - ls.x) < ls.width * 0.55 + coreHitR && this.squadY > ls.y) {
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
    this.shake = Math.max(this.shake, 7);
    SFX.damage();
    this.spawnParticles(this.squadX, this.squadY, '#38bdf8', 8);
    this.addFloat(this.squadX, this.squadY - 22, `-${Math.round(dmg)}`, '#ff6b81', 12);
  }

  updateLoots(dt) {
    const hasDawn = [...this.frontUnits, ...this.backUnits].some(u => u.def.id === 'p06');
    const magnetR = this.globalBuffs.fullMagnet ? 9999 : (hasDawn ? 260 : 125);

    for (let i = this.loots.length - 1; i >= 0; i--) {
      const l = this.loots[i];
      const d = Math.hypot(this.squadX - l.x, this.squadY - l.y);
      if (d < magnetR) {
        const pull = this.globalBuffs.fullMagnet ? 540 : 420;
        l.x += ((this.squadX - l.x) / Math.max(1, d)) * pull * dt;
        l.y += ((this.squadY - l.y) / Math.max(1, d)) * pull * dt;
      } else {
        l.x += (l.vx || 0) * dt;
        l.y += l.vy * dt;
      }

      if (d < 34) {
        this.loots.splice(i, 1);
        if (l.kind === 'coin') {
          this.goldEarnedInBattle += 1;
          SFX.coin();
          this.addFloat(this.squadX, this.squadY - 28, '+1 星币', '#ffe08a', 12);
        } else if (l.kind === 'energy') {
          if (this.overdriveTimer <= 0) {
            this.energy = Math.min(100, this.energy + 18);
            if (this.energy >= 100) {
              this.enterOverdrive(false);
            }
          }
          SFX.buy();
          this.addFloat(this.squadX, this.squadY - 28, '+18% 暴走', '#b7a7ff', 11);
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
      if (l.y > this.h + 40) {
        this.loots.splice(i, 1);
      }
    }
  }

  spawnParticles(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 190;
      this.particles.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: 1.8 + Math.random() * 3.2,
        color,
        life: 0.25 + Math.random() * 0.35,
        maxLife: 0.6,
      });
    }
  }

  addFloat(x, y, text, color, size = 12) {
    if (this.floats.length > 36) {
      this.floats.shift();
    }
    this.floats.push({ x, y, text, color, size, life: 0.85, maxLife: 0.85 });
  }

  finishBattle(won) {
    this.stop();
    // Calculate remaining enemy HP ratio for commander HP damage on defeat
    let remRatio = 0;
    if (!won) {
      const remEnemies = this.enemies.length + this.spawnQueue.length;
      remRatio = Math.max(0.25, Math.min(1.0, remEnemies / Math.max(1, this.totalExpectedEnemies)));
    }
    if (this.cb.onBattleEnd) {
      this.cb.onBattleEnd({
        won,
        goldEarned: this.goldEarnedInBattle,
        kills: this.kills,
        remRatio,
        triggeredOverdrive: this.triggeredOverdrive,
        dpsList: Object.values(this.damageByUid).sort((a, b) => b.dmg - a.dmg),
      });
    }
  }

  render() {
    const ctx = this.ctx;
    ctx.save();
    if (this.shake > 0.5) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    }

    // 1. Scrolling Space Background (Authentic Clover Classic Map!)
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

    // Dark atmospheric tint
    ctx.fillStyle = this.overdriveTimer > 0 ? 'rgba(28, 18, 42, 0.36)' : 'rgba(10, 12, 22, 0.44)';
    ctx.fillRect(0, 0, this.w, this.h);

    // 2. Parallax Stars / Warp Streaks
    ctx.fillStyle = '#eef2ff';
    for (const st of this.stars) {
      const sy = ((st.y * this.h + this.bgScroll * (st.s / 55)) % this.h);
      const sx = st.x * this.w;
      ctx.globalAlpha = st.a;
      if (this.overdriveTimer > 0) {
        ctx.fillStyle = '#ffe08a';
        ctx.fillRect(sx, sy, st.r, st.r * 9);
      } else {
        ctx.fillStyle = '#dbe4ff';
        ctx.beginPath();
        ctx.arc(sx, sy, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // 3. Enemy Warning Lasers
    for (const ls of this.lasers) {
      if (ls.warn > 0) {
        ctx.strokeStyle = 'rgba(255, 77, 109, 0.78)';
        ctx.setLineDash([8, 6]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(ls.x, ls.y);
        ctx.lineTo(ls.x, this.h);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        const grad = ctx.createLinearGradient(ls.x - ls.width / 2, 0, ls.x + ls.width / 2, 0);
        grad.addColorStop(0, 'rgba(255, 77, 109, 0)');
        grad.addColorStop(0.5, 'rgba(255, 240, 245, 0.95)');
        grad.addColorStop(1, 'rgba(255, 77, 109, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(ls.x - ls.width / 2, ls.y, ls.width, this.h - ls.y);
      }
    }

    // 4. Collectible Loots
    for (const l of this.loots) {
      ctx.save();
      ctx.translate(l.x, l.y);
      const col = l.kind === 'coin' ? '#ffe08a' : (l.kind === 'up' ? '#5ce1ff' : (l.kind === 'shield' ? '#4ade80' : '#c084fc'));
      const txt = l.kind === 'coin' ? '币' : (l.kind === 'up' ? 'UP' : (l.kind === 'shield' ? '盾' : '暴'));
      ctx.shadowColor = col;
      ctx.shadowBlur = 12;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#11131c';
      ctx.font = '900 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, 0, 0.5);
      ctx.restore();
    }

    // 5. Player Bullets
    for (const b of this.pBullets) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.fillStyle = b.color;
      ctx.shadowColor = b.color;
      ctx.shadowBlur = 8;
      if (b.kind === 'laser') {
        ctx.fillRect(-b.r * 0.45, -18, b.r * 0.9, 36);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-b.r * 0.18, -16, b.r * 0.36, 32);
      } else if (b.kind === 'mars_blade' || b.kind === 'blade' || b.kind === 'crescent') {
        ctx.strokeStyle = b.kind === 'mars_blade' ? '#ffe08a' : b.color;
        ctx.lineWidth = b.kind === 'mars_blade' ? 6 : 4;
        ctx.beginPath();
        ctx.arc(0, 8, b.r, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.ellipse(0, 0, b.r * 0.65, b.r * 1.35, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, b.r * 0.35, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 6. Chain Lightning Arcs
    for (const arc of this.lightningArcs) {
      ctx.save();
      ctx.strokeStyle = '#60a5fa';
      ctx.shadowColor = '#60a5fa';
      ctx.shadowBlur = 10;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(arc.x1, arc.y1);
      const mx = (arc.x1 + arc.x2) / 2 + (Math.random() - 0.5) * 24;
      const my = (arc.y1 + arc.y2) / 2 + (Math.random() - 0.5) * 24;
      ctx.lineTo(mx, my);
      ctx.lineTo(arc.x2, arc.y2);
      ctx.stroke();
      ctx.restore();
    }

    // 7. Enemies & Bosses (Authentic Clover Classic Enemy Warships!)
    for (const e of this.enemies) {
      ctx.save();
      ctx.translate(e.x, e.y);
      const img = IMG_CACHE[e.sprite];
      const sz = e.isBoss ? 120 : (e.r * 2.4);
      if (e.frozen > 0) {
        ctx.shadowColor = '#38bdf8';
        ctx.shadowBlur = 16;
      } else if (e.lootPinata) {
        ctx.shadowColor = '#ffe08a';
        ctx.shadowBlur = 16;
      } else if (e.isBoss) {
        ctx.shadowColor = '#ff4d6d';
        ctx.shadowBlur = 18;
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
      // Enemy HP bar (non-boss)
      if (!e.isBoss && e.hp < e.maxHp) {
        const bw = 38;
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillRect(-bw / 2, -e.r - 8, bw, 4);
        ctx.fillStyle = '#ff6b81';
        ctx.fillRect(-bw / 2, -e.r - 8, bw * Math.max(0, e.hp / e.maxHp), 4);
      }
      ctx.restore();
    }

    // 8. Frontline Player Squad (Authentic Clover Classic Planes & Mars Mechas!)
    // Squad Shield Aura
    ctx.save();
    ctx.translate(this.squadX, this.squadY);
    if (this.overdriveTimer > 0) {
      ctx.strokeStyle = 'rgba(255, 224, 138, 0.72)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 56 + Math.sin(this.elapsed * 16) * 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    for (const u of this.frontUnits) {
      ctx.save();
      ctx.translate(u.x, u.y);
      // Thruster flame
      const flameH = 12 + Math.random() * 10 + (this.overdriveTimer > 0 ? 10 : 0);
      ctx.fillStyle = this.overdriveTimer > 0 ? '#ffe08a' : '#5ce1ff';
      ctx.beginPath();
      ctx.moveTo(-6, 18);
      ctx.lineTo(6, 18);
      ctx.lineTo(0, 18 + flameH);
      ctx.closePath();
      ctx.fill();

      const img = IMG_CACHE[u.def.sprite];
      const baseSz = u.def.isMars ? 76 : (u.stars === 3 ? 64 : (u.stars === 2 ? 56 : 50));
      if (u.stars >= 3) {
        ctx.shadowColor = '#ffe08a';
        ctx.shadowBlur = 16;
      } else if (this.overdriveTimer > 0) {
        ctx.shadowColor = '#b7a7ff';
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

    // Glowing Hitbox Core (Classic Clover Precision Core!)
    ctx.save();
    ctx.translate(this.squadX, this.squadY);
    ctx.fillStyle = this.invulnTimer > 0 ? 'rgba(255,255,255,0.5)' : '#5ce1ff';
    ctx.shadowColor = '#5ce1ff';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    // 9. Enemy Bullets (rendered on top so always crystal clear to dodge!)
    for (const b of this.eBullets) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.fillStyle = b.color;
      ctx.shadowColor = b.color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(0, 0, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, b.r * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 10. Particles & Bomb Flash
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (this.bombFlash > 0) {
      ctx.fillStyle = `rgba(255, 224, 138, ${this.bombFlash * 0.5})`;
      ctx.fillRect(0, 0, this.w, this.h);
    }

    // 11. Floating Texts
    for (const f of this.floats) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, f.life / f.maxLife);
      ctx.font = `900 ${f.size}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.lineWidth = 3;
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }

    ctx.restore();
  }
}
