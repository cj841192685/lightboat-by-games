// ==================== 60FPS CANVAS REAL-TIME PVZ × THUNDER FIGHTER ENGINE ====================
import { UNITS, UNIT_MAP, OVERCLOCK_CONFIG, ALL_BULLET_SPRITES } from './data_units.js';
import { ENEMIES } from './data_enemies.js';
import { generateEndlessWave, ENDLESS_PERKS, getTotalCampaignStars } from './data_stages.js';

export const SYNERGY_DEFS = {
  frost_fire: { id: 'frost_fire', icon: '❄️🔥', name: '冰火交响', desc: '冰霜与烈焰战机同场：对减速/冰冻敌机的火焰/溅射伤害 +35%（融化暴击）' },
  hyper_grid: { id: 'hyper_grid', icon: '⚡', name: '超导矩阵', desc: '部署 ≥2 款穿透/激光/闪电战机：全军暴击率 +16%' },
  vanguard_link: { id: 'vanguard_link', icon: '🛡️', name: '铁壁联防', desc: '壁垒战机正后方紧邻友机：前排减伤 22% 且身后友机攻速 +18%' },
  titan_ascend: { id: 'titan_ascend', icon: '👑', name: '战神共鸣', desc: '部署 ≥2 款不同传奇战神：全军伤害 +15%、暴走充能 +30%' },
};
import { AudioFX } from './audio.js';
import { assetUrl, Platform } from './platform.js';

export const ROWS = 5;
export const COLS = 9;
export const LOGICAL_W = 1040;
export const LOGICAL_H = 540;
export const GRID_LEFT = 122;
export const GRID_TOP = 54;
export const CELL_W = 92;
export const CELL_H = 88;
export const GRID_W = COLS * CELL_W;
export const GRID_H = ROWS * CELL_H;

// Preload all sprites cleanly with instant cache & fallback rendering
class SpriteBank {
  constructor() {
    this.map = new Map();
  }
  get(src) {
    if (!src) return null;
    const url = assetUrl(src);
    let rec = this.map.get(url);
    if (!rec) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      rec = { img, loaded: false, failed: false };
      img.onload = () => { rec.loaded = true; };
      img.onerror = () => { rec.failed = true; };
      img.src = url;
      this.map.set(url, rec);
    }
    return rec.loaded ? rec.img : null;
  }
  preloadStage(stageConfig, deckIds) {
    if (stageConfig?.map) this.get(stageConfig.map);
    this.get('./assets/ui/crystal.png');
    (deckIds || []).forEach(id => {
      const u = UNIT_MAP[id];
      if (u) this.get(u.sprite);
    });
    (stageConfig?.previewEnemies || []).forEach(id => {
      const e = ENEMIES[id];
      if (e) this.get(e.sprite);
    });
    // Preload all authentic Clover bullet sprites!
    ALL_BULLET_SPRITES.forEach(src => this.get(src));
    // Also warm all common fighter/enemy sprites lazily
    Object.values(ENEMIES).slice(0, 20).forEach(e => this.get(e.sprite));
  }
}

export const Sprites = new SpriteBank();

export class BattleEngine {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cb = callbacks;

    this.running = false;
    this.paused = false;
    this.gameSpeed = 1;
    this.autoMagnet = Platform.profile.autoMagnet !== false;

    this.rafId = null;
    this.lastTime = 0;

    // Input & spatial state
    this.selectedCardIdx = -1; // 0..7
    this.shovelMode = false;
    this.hoverCell = null; // { r, c }
    this.pointerLogical = { x: -999, y: -999 };
    this.selectedUnit = null; // deployed unit currently inspected for Overclock/Recycle

    // 3-layer parallax cosmic starfield (Round 2 depth upgrade)
    this.stars = Array.from({ length: 96 }, (_, i) => {
      const layer = i % 3;
      return {
        x: Math.random() * LOGICAL_W,
        y: Math.random() * LOGICAL_H,
        r: layer === 0 ? 0.7 : layer === 1 ? 1.2 : 1.9,
        spd: layer === 0 ? 8 : layer === 1 ? 20 : 42,
        a: layer === 0 ? 0.24 : layer === 1 ? 0.5 : 0.85,
        tw: Math.random() * Math.PI * 2,
        col: i % 9 === 0 ? '#ffe08a' : i % 5 === 0 ? '#b7a7ff' : '#dbe6ff',
      };
    });

    this.resetState();
    this.bindPointerEvents();
  }

  resetState() {
    this.stage = null;
    this.mode = 'campaign';
    this.deck = [];
    this.cardCooldowns = [];
    this.energy = 150;
    this.elapsedTime = 0;
    this.skyDropTimer = 2.6;
    this.lastClickUid = null;
    this.lastClickTs = 0;

    this.overdrive = 0;       // 0..100
    this.overdriveTimer = 0;  // >0 when active
    this.overdriveExtended = 0;

    // Combat entities
    this.grid = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
    this.units = [];
    this.enemies = [];
    this.projectiles = [];
    this.enemyBullets = [];
    this.crystals = [];
    this.particles = [];
    this.beams = [];
    this.floaters = [];
    this.telegraphs = []; // Boss warning bands!
    this.muzzleFlashes = [];
    this.explosions = [];
    this.crates = [];
    this.crateSpawnTimer = 28;
    this.crateCritTimer = 0;
    this.hitstopTimer = 0;
    this.comboCount = 0;
    this.comboTimer = 0;
    this.maxCombo = 0;
    this.activeSynergies = [];
    this.announcedSynergies = new Set();
    this.vanguardLinks = [];
    this.bossIntro = null;
    this.unitStats = {}; // unitDefId -> { dmg, eco, kills }
    this.activeTechCount = 0;
    this.mowers = Array.from({ length: ROWS }, (_, r) => ({
      row: r, x: GRID_LEFT - 44, active: false, used: false,
    }));

    // Wave controller
    this.currentWaveIdx = -1;
    this.currentWaveData = null;
    this.waveElapsed = 0;
    this.waveSpawnedCount = 0;
    this.betweenWaveTimer = 0;
    this.waitingForWaveClear = false;
    this.allWavesFinished = false;
    this.bannerText = '';
    this.bannerTimer = 0;
    this.bannerTone = 'purple';
    this.hugeWaveAlert = null;
    this.screenShake = 0;

    // Endless specific
    this.endlessWaveNum = 0;
    this.endlessSeed = Date.now() & 0xfffffff;
    this.perks = {
      dmgMult: 1.0, rateMult: 1.0, hpMult: 1.0, energyMult: 1.0,
      cdMult: 1.0, titanCdMult: 1.0, odGainMult: 1.0, odDmgBonus: 0, critChance: 0, overclockDiscount: 0,
    };
    this.pickedPerks = [];
    this.waitingForPerkChoice = false;

    // Telemetry & stats
    this.kills = 0;
    this.unitsLost = 0;
    this.totalEnergySpent = 0;
    this.bossInitialHp = 0;
    this.bossDamageDealt = 0;
    this.ended = false;
    this.uidCounter = 1;
  }

  startBattle(stageConfig, deckIds, endlessResumeSnap = null) {
    this.stop();
    this.resetState();

    this.stage = stageConfig;
    this.mode = stageConfig.mode || 'campaign';
    this.deck = deckIds.slice(0, 8);
    this.cardCooldowns = this.deck.map(() => 0);
    this.energy = stageConfig.startEnergy || 150;
    this.autoMagnet = Platform.profile.autoMagnet !== false;

    // Apply permanent Star Tech Mastery in Campaign & Endless (disabled in Daily Challenge for 100% server fairness!)
    if (this.mode !== 'daily') {
      const totalStars = getTotalCampaignStars(Platform.profile);
      let tCount = 0;
      if (totalStars >= 3) { this.energy += 50; tCount++; }
      if (totalStars >= 9) { this.perks.energyMult += 0.12; tCount++; }
      if (totalStars >= 18) { this.perks.critChance += 0.10; tCount++; }
      if (totalStars >= 30) { this.perks.overclockDiscount = Math.min(0.4, this.perks.overclockDiscount + 0.12); tCount++; }
      if (totalStars >= 48) { this.perks.odGainMult += 0.25; tCount++; }
      if (totalStars >= 75) { this.perks.dmgMult += 0.12; this.perks.titanCdMult *= 0.85; tCount++; }
      this.activeTechCount = tCount;
    }

    // Apply daily mutators onto perk multipliers
    if (stageConfig.mutator) {
      const m = stageConfig.mutator;
      if (m.energyMult) this.perks.energyMult *= m.energyMult;
      if (m.odGainMult) this.perks.odGainMult *= m.odGainMult;
      if (m.allCdMult) this.perks.cdMult *= m.allCdMult;
      if (m.critChance) this.perks.critChance += m.critChance;
      if (m.overclockDiscount) this.perks.overclockDiscount += m.overclockDiscount;
    }

    // Resume Endless Checkpoint if provided!
    if (this.mode === 'endless' && endlessResumeSnap) {
      this.energy = endlessResumeSnap.energy ?? 250;
      this.endlessWaveNum = (endlessResumeSnap.waveNum || 1) - 1;
      this.endlessSeed = endlessResumeSnap.seed || this.endlessSeed;
      this.kills = endlessResumeSnap.kills || 0;
      this.overdrive = endlessResumeSnap.overdrive || 0;
      if (endlessResumeSnap.perks) {
        this.perks = { ...this.perks, ...endlessResumeSnap.perks };
      }
      this.pickedPerks = endlessResumeSnap.pickedPerks || [];
      (endlessResumeSnap.mowers || []).forEach((used, idx) => {
        if (this.mowers[idx]) this.mowers[idx].used = Boolean(used);
      });
      (endlessResumeSnap.units || []).forEach((su) => {
        const def = UNIT_MAP[su.id];
        if (def && su.row >= 0 && su.row < ROWS && su.col >= 0 && su.col < COLS) {
          this.spawnUnitOnGrid(def, su.row, su.col, su.level || 1, su.hp);
        }
      });
    }

    Sprites.preloadStage(stageConfig, this.deck);

    // Start Wave 1 (or resumed wave)
    this.advanceToNextWave();

    this.running = true;
    this.paused = false;
    this.lastTime = performance.now();
    this.recomputeSynergies(true);
    AudioFX.startBgm(false);
    this.cb.onHudUpdate?.(this.getHudSnapshot());
    this.loop(this.lastTime);
  }

  stop() {
    this.running = false;
    AudioFX.stopBgm();
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  setPaused(p) {
    this.paused = Boolean(p);
    if (this.paused && this.selectedUnit) {
      this.selectedUnit = null;
      this.cb.onUnitInspect?.(null);
    }
    this.cb.onHudUpdate?.(this.getHudSnapshot());
  }

  toggleSpeed() {
    this.gameSpeed = this.gameSpeed === 1 ? 2 : 1;
    this.cb.onHudUpdate?.(this.getHudSnapshot());
    return this.gameSpeed;
  }

  toggleAutoMagnet() {
    this.autoMagnet = !this.autoMagnet;
    Platform.profile.autoMagnet = this.autoMagnet;
    Platform.saveProfile(false);
    this.cb.onHudUpdate?.(this.getHudSnapshot());
    return this.autoMagnet;
  }

  getUnitCost(unit) {
    let c = unit.cost;
    if (unit.isTitan && this.stage?.mutator?.titanCostDelta) {
      c = Math.max(50, c + this.stage.mutator.titanCostDelta);
    }
    return c;
  }

  getUnitCooldown(unit) {
    let cd = unit.cooldown * this.perks.cdMult;
    if (unit.isTitan && this.perks.titanCdMult) cd *= this.perks.titanCdMult;
    if (unit.isTitan && this.stage?.mutator?.titanCdMult) {
      cd *= this.stage.mutator.titanCdMult;
    }
    return Math.max(2.0, cd);
  }

  getOverclockCost(uObj) {
    if (!uObj || uObj.level >= 3 || uObj.def.isInstant) return null;
    const nextCfg = OVERCLOCK_CONFIG[uObj.level]; // index 1 for lv2, index 2 for lv3
    const disc = 1 - (this.perks.overclockDiscount || 0);
    return Math.max(25, Math.round((this.getUnitCost(uObj.def) * nextCfg.costRatio * disc) / 5) * 5);
  }

  selectCard(idx) {
    if (idx < 0 || idx >= this.deck.length) {
      this.selectedCardIdx = -1;
      this.cb.onHudUpdate?.(this.getHudSnapshot());
      return;
    }
    if (this.selectedCardIdx === idx) {
      this.selectedCardIdx = -1;
      this.cb.onHudUpdate?.(this.getHudSnapshot());
      return;
    }
    const unit = UNIT_MAP[this.deck[idx]];
    const cost = this.getUnitCost(unit);
    if (this.cardCooldowns[idx] > 0.05) {
      AudioFX.playError();
      this.cb.onToast?.(`${unit.name} 冷却中 (${this.cardCooldowns[idx].toFixed(1)}s)`, 'warn');
      return;
    }
    if (this.energy < cost) {
      AudioFX.playError();
      this.cb.onToast?.(`星能不足！部署 ${unit.name} 还需 ${cost - Math.floor(this.energy)} 星能`, 'warn');
      return;
    }
    this.shovelMode = false;
    this.selectedUnit = null;
    this.cb.onUnitInspect?.(null);
    this.selectedCardIdx = idx;
    AudioFX.playClick();
    this.cb.onHudUpdate?.(this.getHudSnapshot());
  }

  toggleShovel(forceVal = null) {
    this.shovelMode = forceVal !== null ? forceVal : !this.shovelMode;
    if (this.shovelMode) {
      this.selectedCardIdx = -1;
      this.selectedUnit = null;
      this.cb.onUnitInspect?.(null);
    }
    AudioFX.playClick();
    this.cb.onHudUpdate?.(this.getHudSnapshot());
  }

  cancelSelection() {
    this.selectedCardIdx = -1;
    this.shovelMode = false;
    this.selectedUnit = null;
    this.cb.onUnitInspect?.(null);
    this.cb.onHudUpdate?.(this.getHudSnapshot());
  }

  resetAllCooldowns() {
    this.cardCooldowns = this.cardCooldowns.map(() => 0);
  }

  repairFleetAndMowers() {
    for (const u of this.units) {
      u.maxHp = Math.round(u.def.hp * OVERCLOCK_CONFIG[u.level - 1].hpMult * this.perks.hpMult);
      u.hp = u.maxHp;
    }
    for (const m of this.mowers) {
      m.used = false;
      m.active = false;
      m.x = GRID_LEFT - 44;
    }
    this.spawnFloater(LOGICAL_W / 2, LOGICAL_H / 2 - 20, '全军满血 · 5台防线拦截艇已修复！', '#34d399', 18);
  }

  triggerOverdrive() {
    if (this.overdrive < 100 || this.overdriveTimer > 0 || this.paused || this.ended) {
      if (this.overdrive < 100) {
        AudioFX.playError();
        this.cb.onToast?.(`雷霆暴走充能 ${Math.floor(this.overdrive)}%（满 100% 可释放）`, 'warn');
      }
      return false;
    }
    this.overdrive = 0;
    this.overdriveTimer = 8.0;
    this.overdriveExtended = 0;
    this.screenShake = 14;
    AudioFX.playOverdrive();
    Platform.unlockAchievements('overdrive_blast');

    // Instant frame-1 eruption: reset every unit's fireTimer so the entire fleet bursts immediately!
    for (const u of this.units) {
      u.fireTimer = 0;
      u.specialTimer = Math.min(u.specialTimer, 0.35);
    }

    // Clear all enemy bullets & deal sweeping orbital shockwave across all lanes!
    this.enemyBullets = [];
    // PERFECT BOSS INTERRUPT: triggering Overdrive while a Boss is telegraphing cancels the skill & stuns the Boss!
    let interruptedBoss = false;
    if (this.telegraphs.length > 0) {
      this.telegraphs = [];
      for (const e of this.enemies) {
        if (e.def.isBoss && !e.dead) {
          e.stunTimer = Math.max(e.stunTimer, 2.2);
          interruptedBoss = true;
          this.spawnExplosion(e.x, e.y, 1.4, '#ffe08a');
          this.spawnFloater(e.x, e.y - 54, '⚡ 完美打断！首领瘫痪 2.2s', '#ffe08a', 17);
        }
      }
      if (interruptedBoss) {
        this.hitstopTimer = 0.065;
        AudioFX.playBossInterrupt();
      }
    }
    // Tactile orbital activation pulse: shakes, softens & briefly staggers incoming enemies WITHOUT insta-deleting
    // the swarm before the player watches their +185% hyper-speed bullet storm mow them down!
    const scale = this.getCurrentHpScale();
    const pulseDmg = Math.round(42 * (1 + (scale - 1) * 0.35));
    for (const e of this.enemies) {
      const cappedDmg = e.def.isBoss ? pulseDmg : Math.min(pulseDmg, Math.max(12, Math.floor(e.hp * 0.28)));
      this.damageEnemy(e, cappedDmg, { ignoreShield: true, color: '#ffe08a' });
      if (!e.def.immuneSlow) e.stunTimer = Math.max(e.stunTimer, 0.48);
    }
    for (let r = 0; r < ROWS; r++) {
      this.beams.push({
        x1: GRID_LEFT, y1: this.rowToY(r), x2: LOGICAL_W, y2: this.rowToY(r),
        color: '#ffe08a', width: 22, life: 0.45, maxLife: 0.45,
      });
    }
    this.showBanner(
      interruptedBoss ? '⚡ 完美打断首领蓄力！雷霆暴走攻速+185%穿透割草开启！' : '⚡ 雷霆暴走开启！攻速+185% · 弹幕穿透 · 击杀连环殉爆！',
      'gold',
      2.6
    );
    this.cb.onHudUpdate?.(this.getHudSnapshot());
    return true;
  }

  callNextWaveEarly() {
    if (!this.canCallWaveEarly()) return;
    const bonus = Math.round(25 * this.perks.energyMult);
    this.energy += bonus;
    AudioFX.playCrystal();
    this.spawnFloater(LOGICAL_W - 140, 68, `+${bonus} 提前迎敌奖励!`, '#ffe08a', 15);
    this.betweenWaveTimer = 0;
    this.advanceToNextWave();
    this.cb.onHudUpdate?.(this.getHudSnapshot());
  }

  canCallWaveEarly() {
    if (this.ended || this.paused || this.waitingForPerkChoice) return false;
    if (this.betweenWaveTimer > 0.3) return true;
    // Also allow early call if current wave has spawned everything and no boss is alive
    const w = this.currentWaveData;
    if (!w) return false;
    const hasMoreWaves = this.mode === 'endless' || (this.currentWaveIdx + 1 < this.stage.waves.length);
    if (!hasMoreWaves) return false;
    const allSpawned = this.waveSpawnedCount >= w.spawns.length;
    const hasBossAlive = this.enemies.some(e => e.def.isBoss);
    return allSpawned && !hasBossAlive && this.enemies.length <= 2;
  }

  applyEndlessPerk(perkId) {
    const perk = ENDLESS_PERKS.find(p => p.id === perkId);
    if (perk) {
      perk.apply(this.perks, this);
      this.pickedPerks.push(perk.title);
      AudioFX.playOverclock();
      this.showBanner(`✨ 战术强化：${perk.title}`, 'gold', 2.2);
    }
    this.waitingForPerkChoice = false;
    this.paused = false;
    this.saveEndlessCheckpointNow();
    this.advanceToNextWave();
    this.cb.onHudUpdate?.(this.getHudSnapshot());
  }

  saveEndlessCheckpointNow() {
    if (this.mode !== 'endless' || this.ended) return;
    const snap = {
      active: true,
      waveNum: this.endlessWaveNum + 1,
      seed: this.endlessSeed,
      energy: Math.round(this.energy),
      kills: this.kills,
      overdrive: Math.round(this.overdrive),
      perks: { ...this.perks },
      pickedPerks: [...this.pickedPerks],
      mowers: this.mowers.map(m => m.used),
      units: this.units.map(u => ({ id: u.def.id, row: u.row, col: u.col, level: u.level, hp: Math.round(u.hp) })),
    };
    Platform.saveEndlessCheckpoint(snap);
  }

  // ---------- COORDINATE HELPERS ----------
  rowToY(r) { return GRID_TOP + r * CELL_H + CELL_H / 2; }
  colToX(c) { return GRID_LEFT + c * CELL_W + CELL_W / 2; }
  pointToCell(lx, ly) {
    const c = Math.floor((lx - GRID_LEFT) / CELL_W);
    const r = Math.floor((ly - GRID_TOP) / CELL_H);
    if (r >= 0 && r < ROWS && c >= 0 && c < COLS) return { r, c };
    return null;
  }

  clientToLogical(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * LOGICAL_W,
      y: ((clientY - rect.top) / rect.height) * LOGICAL_H,
    };
  }

  bindPointerEvents() {
    const onMove = (ev) => {
      const pt = ev.touches ? ev.touches[0] : ev;
      if (!pt) return;
      const pos = this.clientToLogical(pt.clientX, pt.clientY);
      this.pointerLogical = pos;
      this.hoverCell = this.pointToCell(pos.x, pos.y);
      // HCI Fitts Law: 58px magnetic hover sweep pickup for crystals & tactical supply crates!
      if (this.running && !this.paused) {
        this.tryCollectCrystalsAt(pos.x, pos.y, 58);
        this.tryCollectCratesAt(pos.x, pos.y, 60);
        // Responsive cursor signifier: pointer when hovering clickable deployed unit or pickup
        const overUnit = this.hoverCell && this.selectedCardIdx < 0 && !this.shovelMode && Boolean(this.grid[this.hoverCell.r][this.hoverCell.c]);
        const overPickup = this.crates.some(cr => Math.hypot(cr.x - pos.x, cr.y - pos.y) < 36) || this.crystals.some(c => !c.collected && Math.hypot(c.x - pos.x, c.y - pos.y) < 34);
        this.canvas.style.cursor = (overUnit || overPickup) ? 'pointer' : 'crosshair';
      }
    };

    const onDown = (ev) => {
      if (!this.running || this.ended) return;
      if (ev.button === 2) {
        ev.preventDefault();
        this.cancelSelection();
        return;
      }
      const pt = ev.touches ? ev.touches[0] : ev;
      if (!pt) return;
      const pos = this.clientToLogical(pt.clientX, pt.clientY);
      this.pointerLogical = pos;
      this.hoverCell = this.pointToCell(pos.x, pos.y);

      // 1. Always allow collecting crates & crystals first (wide forgiving 64px hit radius)
      if (!this.paused && (this.tryCollectCratesAt(pos.x, pos.y, 64) || this.tryCollectCrystalsAt(pos.x, pos.y, 64))) {
        return;
      }
      if (this.paused) return;

      const cell = this.hoverCell;
      if (!cell) {
        if (this.selectedUnit) {
          this.selectedUnit = null;
          this.cb.onUnitInspect?.(null);
        }
        return;
      }

      // 2. Shovel mode
      if (this.shovelMode) {
        const existing = this.grid[cell.r][cell.c];
        if (existing) {
          this.recycleUnit(existing);
          this.shovelMode = false;
          this.cb.onHudUpdate?.(this.getHudSnapshot());
        }
        return;
      }

      // 3. Deploy selected card
      if (this.selectedCardIdx >= 0) {
        this.tryDeployAt(this.selectedCardIdx, cell.r, cell.c);
        return;
      }

      // 4. Inspect deployed unit (Shift+Click or quick Double-Click = instant 1-step Overclock!)
      const unitAtCell = this.grid[cell.r][cell.c];
      if (unitAtCell) {
        const nowTs = performance.now();
        const isDoubleTap = this.lastClickUid === unitAtCell.uid && (nowTs - this.lastClickTs) < 340;
        this.lastClickUid = unitAtCell.uid;
        this.lastClickTs = nowTs;
        if ((ev.shiftKey || isDoubleTap) && unitAtCell.level < 3 && !unitAtCell.def.isInstant) {
          this.selectedUnit = unitAtCell;
          this.overclockUnit(unitAtCell.uid);
          return;
        }
        this.selectedUnit = unitAtCell;
        AudioFX.playClick();
        this.cb.onUnitInspect?.(this.getUnitInspectData(unitAtCell));
      } else if (this.selectedUnit) {
        this.selectedUnit = null;
        this.cb.onUnitInspect?.(null);
      }
    };

    this.canvas.addEventListener('pointermove', onMove);
    this.canvas.addEventListener('pointerdown', onDown);
    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this.cancelSelection();
    });
    this.canvas.addEventListener('pointerleave', () => {
      this.hoverCell = null;
    });

    // Support drag-and-drop from seed dock directly onto canvas!
    this.canvas.addEventListener('dragover', (e) => {
      e.preventDefault();
      const pos = this.clientToLogical(e.clientX, e.clientY);
      this.pointerLogical = pos;
      this.hoverCell = this.pointToCell(pos.x, pos.y);
    });
    this.canvas.addEventListener('drop', (e) => {
      e.preventDefault();
      const raw = e.dataTransfer?.getData('text/plain');
      const idx = Number(raw);
      const pos = this.clientToLogical(e.clientX, e.clientY);
      const cell = this.pointToCell(pos.x, pos.y);
      if (cell && Number.isInteger(idx) && idx >= 0 && idx < this.deck.length) {
        this.tryDeployAt(idx, cell.r, cell.c);
      }
    });
  }

  getUnitInspectData(u) {
    if (!u || !this.units.includes(u)) return null;
    const ocCost = this.getOverclockCost(u);
    const refund = Math.round(u.totalInvested * 0.5);
    const rect = this.canvas.getBoundingClientRect();
    return {
      uid: u.uid,
      def: u.def,
      level: u.level,
      hp: Math.round(u.hp),
      maxHp: Math.round(u.maxHp),
      ocCost,
      refund,
      canAffordOc: ocCost !== null && this.energy >= ocCost,
      screenX: rect.left + (u.x / LOGICAL_W) * rect.width,
      screenY: rect.top + (u.y / LOGICAL_H) * rect.height,
    };
  }

  overclockUnit(uid) {
    const u = this.units.find(x => x.uid === uid);
    if (!u) return false;
    const cost = this.getOverclockCost(u);
    if (cost === null) return false;
    if (this.energy < cost) {
      AudioFX.playError();
      this.cb.onToast?.(`星能不足！超频需 ${cost} 星能`, 'warn');
      return false;
    }
    this.energy -= cost;
    this.totalEnergySpent += cost;
    u.totalInvested += cost;
    u.level += 1;
    const cfg = OVERCLOCK_CONFIG[u.level - 1];
    const oldMax = u.maxHp;
    u.maxHp = Math.round(u.def.hp * cfg.hpMult * this.perks.hpMult);
    u.hp = Math.min(u.maxHp, u.hp + (u.maxHp - oldMax) + Math.round(u.maxHp * 0.25));
    AudioFX.playOverclock();
    this.burstParticles(u.x, u.y, u.level === 3 ? '#ffe08a' : '#b7a7ff', 18);
    this.spawnFloater(u.x, u.y - 26, `⚡ ${cfg.label}!`, '#ffe08a', 15);
    if (u.level >= 3) Platform.unlockAchievements('overclock_max');
    if (this.selectedUnit === u) {
      this.cb.onUnitInspect?.(this.getUnitInspectData(u));
    }
    this.cb.onHudUpdate?.(this.getHudSnapshot());
    return true;
  }

  recycleUnit(uOrUid) {
    const u = typeof uOrUid === 'number' ? this.units.find(x => x.uid === uOrUid) : uOrUid;
    if (!u) return false;
    const refund = Math.round(u.totalInvested * 0.5);
    this.energy += refund;
    if (this.grid[u.row]?.[u.col] === u) {
      this.grid[u.row][u.col] = null;
    }
    this.units = this.units.filter(x => x !== u);
    AudioFX.playRecycle();
    this.burstParticles(u.x, u.y, '#ffe08a', 12);
    this.spawnFloater(u.x, u.y - 16, `+${refund} 回收`, '#ffe08a', 14);
    if (this.selectedUnit === u) {
      this.selectedUnit = null;
      this.cb.onUnitInspect?.(null);
    }
    this.recomputeSynergies(true);
    this.cb.onHudUpdate?.(this.getHudSnapshot());
    return true;
  }

  tryDeployAt(cardIdx, row, col) {
    const def = UNIT_MAP[this.deck[cardIdx]];
    if (!def) return false;
    const cost = this.getUnitCost(def);
    if (this.cardCooldowns[cardIdx] > 0.05) {
      AudioFX.playError();
      return false;
    }
    if (this.energy < cost) {
      AudioFX.playError();
      this.cb.onToast?.(`星能不足！还差 ${cost - Math.floor(this.energy)}`, 'warn');
      return false;
    }

    // Instant orbital nuke Titan (m00 雷霆无双) can drop ANYWHERE (even on occupied tiles)!
    if (def.isInstant) {
      this.energy -= cost;
      this.totalEnergySpent += cost;
      this.cardCooldowns[cardIdx] = this.getUnitCooldown(def);
      this.selectedCardIdx = -1;
      this.executeOrbitalNuke(row, col, def);
      this.cb.onHudUpdate?.(this.getHudSnapshot());
      return true;
    }

    if (this.grid[row][col]) {
      AudioFX.playError();
      this.cb.onToast?.('该战术格已有战机！点击它可超频升阶或回收', 'warn');
      return false;
    }

    this.energy -= cost;
    this.totalEnergySpent += cost;
    this.cardCooldowns[cardIdx] = this.getUnitCooldown(def);
    this.selectedCardIdx = -1;

    const unit = this.spawnUnitOnGrid(def, row, col, 1);
    unit.totalInvested = cost;
    AudioFX.playDeploy(def.isTitan);
    this.burstParticles(unit.x, unit.y, def.color, def.isTitan ? 24 : 12);
    if (def.isTitan) {
      this.screenShake = 6;
      this.spawnExplosion(unit.x, unit.y, 0.9, '#ffe08a');
      this.spawnFloater(unit.x, unit.y - 34, `👑 战神降临 · ${def.name}`, '#ffe08a', 15);
      Platform.unlockAchievements('titan_deploy');
    }
    this.recomputeSynergies(false);
    this.cb.onHudUpdate?.(this.getHudSnapshot());
    return true;
  }

  spawnUnitOnGrid(def, row, col, level = 1, hpOverride = null) {
    const cfg = OVERCLOCK_CONFIG[Math.min(2, Math.max(0, level - 1))];
    const maxHp = Math.round(def.hp * cfg.hpMult * this.perks.hpMult);
    const u = {
      uid: this.uidCounter++,
      def,
      row,
      col,
      x: this.colToX(col),
      y: this.rowToY(row),
      level,
      hp: hpOverride != null ? Math.min(maxHp, hpOverride) : maxHp,
      maxHp,
      totalInvested: this.getUnitCost(def),
      fireTimer: 0.25,
      produceTimer: def.firstProduce || def.produceInterval || 0,
      healTimer: def.healInterval || 0,
      specialTimer: def.missileInterval || def.vortexInterval || def.freezeInterval || 4.0,
      shotCount: 0,
      rampTargetId: null,
      rampStacks: 0,
      recoil: 0,
      hitFlash: 0,
      empTimer: 0,
      spawnScale: 0.3,
    };
    this.grid[row][col] = u;
    this.units.push(u);
    return u;
  }

  executeOrbitalNuke(row, col, def) {
    const cx = this.colToX(col);
    const cy = this.rowToY(row);
    const radiusPx = def.splashRadius * CELL_W;
    // Scales gracefully in late campaign & endless so Cherry Bomb always feels epic!
    const scale = this.getCurrentHpScale();
    const dmg = Math.round(def.atk * (1 + (scale - 1) * 0.62) * this.perks.dmgMult);
    AudioFX.playExplosion(true);
    this.screenShake = 16;
    this.beams.push({
      type: 'ring', x: cx, y: cy, radius: radiusPx, color: '#b7a7ff', life: 0.55, maxLife: 0.55,
    });
    // Authentic Clover Mars-00 (雷霆无双) 8-way radial crystal blades!
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2;
      this.projectiles.push({
        x: cx, y: cy, vx: Math.cos(ang) * 460, vy: Math.sin(ang) * 460,
        dmg: Math.round(dmg * 0.16), color: '#b7a7ff', radius: 14, kind: 'free_bolt',
        sprite: def.bulletSprite, spriteSize: 44, ignoreShield: true, life: 0.36,
      });
    }
    this.burstParticles(cx, cy, '#ffe08a', 38);
    this.burstParticles(cx, cy, '#b7a7ff', 28);
    let killCount = 0;
    for (const e of [...this.enemies]) {
      const d = Math.hypot(e.x - cx, e.y - cy);
      if (d <= radiusPx + e.def.size * 0.4) {
        const beforeDead = e.dead;
        this.damageEnemy(e, dmg, { ignoreShield: true, color: '#ffe08a', isCrit: true });
        if (!beforeDead && e.dead) killCount++;
        if (!e.dead && !e.def.immuneSlow) {
          e.stunTimer = Math.max(e.stunTimer, def.stunDuration);
        }
      }
    }
    this.spawnFloater(cx, cy - 28, `💥 雷霆无双聚变 · ${dmg}`, '#ffe08a', 18);
    if (killCount >= 6) Platform.unlockAchievements('nuke_ace');
  }

  // ---------- WAVE MANAGEMENT ----------
  getCurrentHpScale() {
    if (this.mode === 'endless') return this.currentWaveData?.hpScale || 1;
    return this.stage?.hpScale || 1;
  }

  getCurrentDmgScale() {
    if (this.mode === 'endless') return this.currentWaveData?.dmgScale || 1;
    return this.stage?.dmgScale || 1;
  }

  advanceToNextWave() {
    if (this.mode === 'endless') {
      this.endlessWaveNum += 1;
      const wData = generateEndlessWave(this.endlessWaveNum, this.endlessSeed);
      this.currentWaveData = wData;
      this.currentWaveIdx = this.endlessWaveNum - 1;
      if (wData.map) {
        this.stage.map = wData.map;
        Sprites.get(wData.map);
      }
    } else {
      this.currentWaveIdx += 1;
      if (this.currentWaveIdx >= this.stage.waves.length) {
        this.allWavesFinished = true;
        return;
      }
      this.currentWaveData = this.stage.waves[this.currentWaveIdx];
    }
    this.waveElapsed = 0;
    this.waveSpawnedCount = 0;
    this.betweenWaveTimer = 0;

    const w = this.currentWaveData;
    const isStage1Finale = this.mode === 'campaign' && this.stage?.stageNum === 1 && w.waveNum === this.stage.totalWaves;
    // Stage 1 Wave 4 Adrenaline Trial: grant free 100% Overdrive right as the iconic PvZ Huge Wave alert fires!
    if (isStage1Finale && this.overdrive < 100 && this.overdriveTimer <= 0) {
      this.overdrive = 100;
      AudioFX.playOverclock();
      this.cb.onHudUpdate?.(this.getHudSnapshot());
    }

    if (w.isFlag) {
      const isFinalWave = Boolean(w.isFinal || w.isBossWave);
      AudioFX.playHugeWaveHorn(isFinalWave);
      this.screenShake = Math.max(this.screenShake, 7);
      let mainTitle = '⚠️ 有一大波敌机即将到达战场！';
      if (w.isBossWave) {
        const bossSpawn = w.spawns.find(s => ENEMIES[s.type]?.isBoss);
        const bName = bossSpawn ? ENEMIES[bossSpawn.type].name : '首领';
        mainTitle = isFinalWave
          ? `🚨 有一大波敌机与首领「${bName}」即将到达战场！`
          : `⚠️ 有一大波敌机即将到达战场！`;
      } else if (isFinalWave) {
        mainTitle = '🚨 最后一大波敌机即将到达战场！';
      }
      const subHint = isStage1Finale
        ? '⚡ 联邦支援：雷霆暴走已满能！等敌群入场按 [Space] 畅快割草！'
        : this.overdrive >= 100
          ? '⚡ 雷霆暴走已满能！等敌群涌入按 [Space] 攻速+185%畅快割草！'
          : this.overdriveTimer > 0
            ? '🔥 暴走火力全开中！尽情收割密集敌潮！'
            : `🔥 第 ${w.waveNum} 波大规模敌机集群突袭 · 准备全线火力压制与暴走收割！`;
      this.hugeWaveAlert = {
        title: mainTitle,
        sub: subHint,
        waveNum: w.waveNum,
        isFinal: isFinalWave,
        isBoss: Boolean(w.isBossWave),
        life: 2.9,
        maxLife: 2.9,
      };
    } else if (w.isMidBossWave) {
      AudioFX.playBossWarning();
      this.showBanner(`⚠️ 精英突袭 · 第 ${w.waveNum} 波中首领来袭！`, 'gold', 2.6);
    } else if (w.waveNum > 1) {
      this.showBanner(`第 ${w.waveNum} 波敌机编队来袭`, 'purple', 1.6);
    }
  }

  spawnEnemy(typeId, lane, xOverride = null, isSwarm = false) {
    const def = ENEMIES[typeId];
    if (!def) return null;
    let hpScale = this.getCurrentHpScale();
    // Smooth Wave 1-2 vanguard ramp in high-tier stages & Daily Challenge so economy can open fairly!
    if (((this.mode === 'campaign' && (this.stage?.stageNum || 0) >= 20) || this.mode === 'daily') && !def.isBoss && !def.isElite) {
      if (this.currentWaveIdx === 0) hpScale *= 0.56;
      else if (this.currentWaveIdx === 1) hpScale *= 0.78;
    }
    if (isSwarm) hpScale *= 0.50;
    const dmgScale = this.getCurrentDmgScale();
    const spdMult = this.stage?.mutator?.enemySpeedMult || 1.0;

    const hp = Math.round(def.hp * hpScale);
    const armor = isSwarm ? 0 : Math.round((def.armor || 0) * hpScale);
    const shield = isSwarm ? 0 : Math.round((def.shield || 0) * hpScale);

    const e = {
      uid: this.uidCounter++,
      def,
      isSwarm: Boolean(isSwarm),
      row: Math.max(0, Math.min(ROWS - 1, lane)),
      x: xOverride != null ? xOverride : LOGICAL_W + 32,
      y: this.rowToY(Math.max(0, Math.min(ROWS - 1, lane))),
      targetY: this.rowToY(Math.max(0, Math.min(ROWS - 1, lane))),
      hp, maxHp: hp,
      armor, maxArmor: armor,
      shield, maxShield: shield,
      speed: def.speed * spdMult,
      dps: def.dps * dmgScale,
      dead: false,
      hitFlash: 0,
      slowTimer: 0, slowFactor: 0,
      burnTimer: 0, burnDps: 0,
      vulnTimer: 0, vulnPct: 0,
      stunTimer: 0,
      vaultUsed: false,
      halfEmpUsed: false,
      phaseAccum: 0,
      phaseInvuln: 0,
      abilityTimer: def.fireInterval || def.spawnInterval || def.skillCd || 3.0,
      skillIndex: 0,
      cruiseX: GRID_LEFT + CELL_W * 7.5 + (Math.random() - 0.5) * 35,
      enraged: false,
    };
    if (def.isBoss) {
      this.bossInitialHp += (hp + armor + shield);
      // Boss Entrance Cinematic Card (non-blocking 2.8s dramatic spotlight + counterplay tip!)
      const counterTip = def.shield > 0
        ? '弱点提示：穿透激光破盾 · 蓄力时按 [Space] 暴走可完美打断！'
        : '战术提示：集火破甲 · 首领红条蓄力时按 [Space] 暴走可完美打断！';
      this.bossIntro = {
        name: def.name,
        title: def.title || '星域首领',
        sprite: def.sprite,
        tip: counterTip,
        life: 2.8,
        maxLife: 2.8,
      };
      AudioFX.setBgmIntensity(true);
    }
    this.enemies.push(e);
    return e;
  }

  // ---------- SQUAD SYNERGIES & UNIT MVP CONTRIBUTION ----------
  recordUnitStat(unitDefId, dmg = 0, eco = 0, kills = 0) {
    if (!unitDefId) return;
    let rec = this.unitStats[unitDefId];
    if (!rec) {
      rec = { id: unitDefId, dmg: 0, eco: 0, kills: 0 };
      this.unitStats[unitDefId] = rec;
    }
    rec.dmg += dmg;
    rec.eco += eco;
    rec.kills += kills;
  }

  hasSynergy(id) {
    return this.activeSynergies.includes(id);
  }

  recomputeSynergies(silent = false) {
    const ids = new Set(this.units.map(u => u.def.id));
    const next = [];

    // 1. Frost + Flame (冰火交响)
    const hasFrost = ids.has('p08') || ids.has('m04');
    const hasFlame = ids.has('p03') || ids.has('p11') || ids.has('m06');
    if (hasFrost && hasFlame) next.push('frost_fire');

    // 2. Hyper Grid (超导矩阵): >=2 distinct Piercing/Laser/Lightning
    const techIds = ['p02', 'p05', 'p14', 'm03', 'm07'].filter(id => ids.has(id));
    if (techIds.length >= 2) next.push('hyper_grid');

    // 3. Vanguard Link (铁壁联防): Tank with an ally directly behind (col - 1)
    const links = [];
    for (const u of this.units) {
      if (u.def.hp >= 2000 && u.col > 0) {
        const back = this.grid[u.row]?.[u.col - 1];
        if (back && !back.def.isInstant) {
          links.push({ tank: u, ally: back });
        }
      }
    }
    this.vanguardLinks = links;
    if (links.length > 0) next.push('vanguard_link');

    // 4. Titan Resonance (战神共鸣): >=2 distinct Mars Titans on board
    const titanCount = [...ids].filter(id => UNIT_MAP[id]?.isTitan && !UNIT_MAP[id]?.isInstant).length;
    if (titanCount >= 2) next.push('titan_ascend');

    this.activeSynergies = next;

    if (!silent) {
      for (const sid of next) {
        if (!this.announcedSynergies.has(sid)) {
          this.announcedSynergies.add(sid);
          const sDef = SYNERGY_DEFS[sid];
          AudioFX.playSynergy();
          this.showBanner(`✨ 羁绊激活：${sDef.icon} ${sDef.name} — ${sDef.desc}`, 'gold', 2.8);
          break;
        }
      }
    }
  }

  // ---------- TACTICAL MYSTERY SUPPLY CRATES ----------
  spawnSupplyCrate() {
    const r = Math.floor(Math.random() * ROWS);
    const c = 3 + Math.floor(Math.random() * 5);
    const x = this.colToX(c) + (Math.random() - 0.5) * 24;
    const targetY = this.rowToY(r);
    this.crates.push({
      uid: this.uidCounter++,
      x,
      y: 26,
      targetY,
      life: 16.0,
      collected: false,
    });
    this.spawnFloater(x, 48, '📦 战术空投箱降落！', '#d8b4fe', 14);
  }

  tryCollectCratesAt(lx, ly, radius = 60) {
    for (let i = this.crates.length - 1; i >= 0; i--) {
      const cr = this.crates[i];
      if (!cr.collected && Math.hypot(cr.x - lx, cr.y - ly) <= radius) {
        cr.collected = true;
        this.crates.splice(i, 1);
        this.openSupplyCrate(cr.x, cr.y);
        return true;
      }
    }
    return false;
  }

  openSupplyCrate(x, y) {
    AudioFX.playSupplyCrate();
    this.spawnExplosion(x, y, 0.95, '#d8b4fe');
    const roll = Math.floor(Math.random() * 4);
    if (roll === 0) {
      this.resetAllCooldowns();
      this.spawnFloater(x, y - 16, '📦 全卡瞬间冷却归零！', '#ffe08a', 16);
    } else if (roll === 1) {
      this.energy = Math.min(9999, this.energy + 120);
      this.spawnFloater(x, y - 16, '📦 星能空投 +120！', '#ffe08a', 16);
    } else if (roll === 2) {
      this.addOverdrive(45);
      this.spawnFloater(x, y - 16, '📦 暴走能量 +45%！', '#f472b6', 16);
    } else {
      this.crateCritTimer = Math.max(this.crateCritTimer, 6.0);
      this.spawnFloater(x, y - 16, '📦 6秒全军 100% 必暴！', '#ffe08a', 16);
    }
    this.cb.onHudUpdate?.(this.getHudSnapshot());
  }

  updateCrates(dt) {
    if (!this.ended && this.enemies.length > 0) {
      this.crateSpawnTimer -= dt;
      if (this.crateSpawnTimer <= 0 && this.crates.length < 1) {
        this.crateSpawnTimer = 38;
        this.spawnSupplyCrate();
      }
    }
    for (let i = this.crates.length - 1; i >= 0; i--) {
      const cr = this.crates[i];
      if (cr.y < cr.targetY) cr.y = Math.min(cr.targetY, cr.y + 85 * dt);
      cr.life -= dt;
      if (cr.life <= 0) this.crates.splice(i, 1);
    }
  }

  spawnMuzzleFlash(x, y, color = '#ffe08a') {
    if (this.muzzleFlashes.length > 32) this.muzzleFlashes.shift();
    this.muzzleFlashes.push({ x, y, color, life: 0.085, maxLife: 0.085 });
  }

  spawnExplosion(x, y, scale = 1.0, color = '#ff8a5c') {
    if (this.explosions.length > 26) this.explosions.shift();
    this.explosions.push({ x, y, scale, color, life: 0.38, maxLife: 0.38 });
  }

  // ---------- CRYSTAL ECONOMY ----------
  spawnCrystal(x, y, value = 25, fromSky = false) {
    const val = Math.round(value * this.perks.energyMult);
    this.crystals.push({
      uid: this.uidCounter++,
      x,
      y: fromSky ? 24 : y - 14,
      targetY: fromSky ? (GRID_TOP + 45 + Math.random() * (GRID_H - 90)) : (y + 12 + (Math.random() - 0.5) * 18),
      vx: fromSky ? 0 : (Math.random() - 0.5) * 36,
      vy: fromSky ? 68 : -55,
      value: val,
      life: 13.0,
      collected: false,
      collectT: 0,
      startX: x,
      startY: y,
      autoDelay: 0.75,
    });
  }

  tryCollectCrystalsAt(lx, ly, radius = 56) {
    let any = false;
    for (const c of this.crystals) {
      if (c.collected) continue;
      if (Math.hypot(c.x - lx, c.y - ly) <= radius) {
        this.collectCrystal(c);
        any = true;
      }
    }
    return any;
  }

  collectCrystal(c) {
    if (c.collected) return;
    c.collected = true;
    c.startX = c.x;
    c.startY = c.y;
    c.collectT = 0;
    this.energy = Math.min(9999, this.energy + c.value);
    this.addOverdrive(3.2);
    AudioFX.playCrystal();
    this.spawnFloater(c.x, c.y - 12, `+${c.value}`, '#ffe08a', 14);
  }

  addOverdrive(amount) {
    if (this.overdriveTimer > 0) return;
    const synMult = this.hasSynergy('titan_ascend') ? 1.30 : 1.0;
    this.overdrive = Math.min(100, this.overdrive + amount * this.perks.odGainMult * synMult);
  }

  // ---------- MAIN LOOP ----------
  loop(now) {
    if (!this.running) return;
    const rawDt = Math.min(0.05, Math.max(0, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (!this.paused && !this.ended) {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - rawDt);
      } else {
        const dt = rawDt * this.gameSpeed;
        this.update(dt);
      }
    }
    this.render();
    this.rafId = requestAnimationFrame((t) => this.loop(t));
  }

  update(dt) {
    this.elapsedTime += dt;
    if (this.energy > 9999) this.energy = 9999;
    if (this.bannerTimer > 0) this.bannerTimer = Math.max(0, this.bannerTimer - dt);
    if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - dt * 32);
    if (this.crateCritTimer > 0) this.crateCritTimer = Math.max(0, this.crateCritTimer - dt);
    if (this.bossIntro) {
      this.bossIntro.life -= dt;
      if (this.bossIntro.life <= 0) this.bossIntro = null;
    }
    if (this.hugeWaveAlert) {
      this.hugeWaveAlert.life -= dt;
      if (this.hugeWaveAlert.life <= 0) this.hugeWaveAlert = null;
    }
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.comboCount = 0;
    }

    // Overdrive countdown
    if (this.overdriveTimer > 0) {
      this.overdriveTimer = Math.max(0, this.overdriveTimer - dt);
    }
    AudioFX.setBgmIntensity(this.overdriveTimer > 0 || this.enemies.some(e => e.def.isBoss));

    // Card cooldowns
    for (let i = 0; i < this.cardCooldowns.length; i++) {
      if (this.cardCooldowns[i] > 0) {
        this.cardCooldowns[i] = Math.max(0, this.cardCooldowns[i] - dt);
      }
    }

    // Passive sky crystals (snappy PvZ arcade rhythm: every 6.5s)
    this.skyDropTimer -= dt;
    if (this.skyDropTimer <= 0) {
      this.skyDropTimer = 6.5;
      const sx = GRID_LEFT + 70 + Math.random() * (GRID_W - 140);
      this.spawnCrystal(sx, 20, 25, true);
    }

    // Starfield drift (hyper-warp 4.2x speed streaks during Overdrive!)
    const starSpdMult = this.overdriveTimer > 0 ? 4.2 : 1.0;
    for (const st of this.stars) {
      st.x -= st.spd * starSpdMult * dt;
      if (st.x < 0) { st.x = LOGICAL_W; st.y = Math.random() * LOGICAL_H; }
    }

    // Wave spawning logic
    this.updateWaves(dt);

    // Update units
    this.updateUnits(dt);

    // Update projectiles & enemy bullets
    this.updateProjectiles(dt);
    this.updateEnemyBullets(dt);

    // Update Boss telegraphs
    this.updateTelegraphs(dt);

    // Update enemies
    this.updateEnemies(dt);

    // Update emergency lane interceptors (mowers)
    this.updateMowers(dt);

    // Update crystals & tactical supply crates
    this.updateCrystals(dt);
    this.updateCrates(dt);

    // Update visual FX
    this.updateEffects(dt);

    // Refresh HUD periodically (~12Hz)
    this._hudAccum = (this._hudAccum || 0) + dt;
    if (this._hudAccum >= 0.085) {
      this._hudAccum = 0;
      this.cb.onHudUpdate?.(this.getHudSnapshot());
      if (this.selectedUnit) {
        this.cb.onUnitInspect?.(this.getUnitInspectData(this.selectedUnit));
      }
    }
  }

  updateWaves(dt) {
    if (this.betweenWaveTimer > 0) {
      this.betweenWaveTimer -= dt;
      if (this.betweenWaveTimer <= 0) {
        this.advanceToNextWave();
      }
      return;
    }

    const w = this.currentWaveData;
    if (!w) return;
    this.waveElapsed += dt;

    while (this.waveSpawnedCount < w.spawns.length && this.waveElapsed >= w.spawns[this.waveSpawnedCount].delay) {
      const sp = w.spawns[this.waveSpawnedCount++];
      this.spawnEnemy(sp.type, sp.lane, null, Boolean(sp.isSwarm));
    }

    const allSpawned = this.waveSpawnedCount >= w.spawns.length;
    if (!allSpawned) return;

    const hasBoss = this.enemies.some(e => e.def.isBoss);

    // Check wave completion
    if (this.mode === 'endless') {
      if (this.enemies.length === 0) {
        const clearedWave = this.endlessWaveNum;
        Platform.submitEndlessWave(clearedWave, this.kills);
        if (clearedWave >= 10) Platform.unlockAchievements('endless_10');
        if (clearedWave >= 25) Platform.unlockAchievements('endless_25');
        if (clearedWave >= 50) Platform.unlockAchievements('endless_50');
        // Every 5th wave -> Rogue 3-Choose-1 Tactical Supply!
        if (clearedWave % 5 === 0) {
          this.waitingForPerkChoice = true;
          this.paused = true;
          const choices = [...ENDLESS_PERKS].sort(() => Math.random() - 0.5).slice(0, 3);
          this.cb.onEndlessPerkPrompt?.(clearedWave, choices);
        } else {
          this.saveEndlessCheckpointNow();
          this.betweenWaveTimer = 1.85;
        }
      }
    } else {
      const isLastWave = this.currentWaveIdx >= this.stage.waves.length - 1;
      if (isLastWave) {
        if (this.enemies.length === 0) {
          this.finishBattle(true);
        }
      } else {
        // Zero dead-air pacing: advance smoothly 1.35s after board clear!
        if (this.enemies.length === 0) {
          this.betweenWaveTimer = 1.35;
        } else if (!hasBoss && this.waveElapsed >= w.duration) {
          this.advanceToNextWave();
        }
      }
    }
  }

  getUnitAuraMultipliers(u) {
    let rateBonus = 0;
    let dmgBonus = 0;
    // Check nearby m07 (游星骇客) 3x3 aura and same-lane m08 (幻翎千影) aura
    for (const ally of this.units) {
      if (ally === u) continue;
      if (ally.def.auraRateBonus) {
        if (Math.abs(ally.row - u.row) <= 1 && Math.abs(ally.col - u.col) <= 1) {
          rateBonus = Math.max(rateBonus, ally.def.auraRateBonus);
          dmgBonus = Math.max(dmgBonus, ally.def.auraDmgBonus || 0);
        }
      }
      if (ally.def.laneRateBonus && ally.row === u.row) {
        rateBonus += ally.def.laneRateBonus;
      }
    }
    // Check nearby b05 EMP slow aura
    let empSlow = 1.0;
    for (const e of this.enemies) {
      if (e.def.ability === 'emp_aura' && Math.hypot(e.x - u.x, e.y - u.y) <= CELL_W * 1.75) {
        empSlow = 0.70;
        break;
      }
    }
    // Synergy bonuses: Vanguard Link (+18% rate for ally right behind tank) & Titan Resonance (+15% dmg)
    if (this.vanguardLinks.some(lk => lk.ally === u)) {
      rateBonus += 0.18;
    }
    if (this.hasSynergy('titan_ascend')) {
      dmgBonus += 0.15;
    }
    const odRate = this.overdriveTimer > 0 ? 2.85 : 1.0;
    const odDmg = this.overdriveTimer > 0 ? (1.15 + (this.perks.odDmgBonus || 0)) : 1.0;
    const oc = OVERCLOCK_CONFIG[u.level - 1];
    return {
      rateMult: (1 + rateBonus) * (oc.rateMult || 1.0) * this.perks.rateMult * odRate * empSlow,
      dmgMult: oc.dmgMult * (1 + dmgBonus) * this.perks.dmgMult * odDmg,
      ecoMult: oc.ecoMult,
      buffed: rateBonus > 0 || dmgBonus > 0,
    };
  }

  updateUnits(dt) {
    for (const u of this.units) {
      if (u.spawnScale < 1) u.spawnScale = Math.min(1, u.spawnScale + dt * 5.5);
      if (u.recoil > 0) u.recoil = Math.max(0, u.recoil - dt * 28);
      if (u.hitFlash > 0) u.hitFlash = Math.max(0, u.hitFlash - dt);
      if (u.empTimer > 0) {
        u.empTimer = Math.max(0, u.empTimer - dt);
        continue;
      }

      const buffs = this.getUnitAuraMultipliers(u);
      u.isAuraBuffed = buffs.buffed;

      // Energy production (p06, p10, m04)
      if (u.def.produceAmount) {
        u.produceTimer -= dt * (this.overdriveTimer > 0 ? 1.5 : 1.0);
        if (u.produceTimer <= 0) {
          u.produceTimer = u.def.produceInterval;
          const amount = Math.round(u.def.produceAmount * buffs.ecoMult);
          this.spawnCrystal(u.x + 8, u.y - 10, amount, false);
          this.recordUnitStat(u.def.id, 0, Math.round(amount * this.perks.energyMult), 0);
          this.burstParticles(u.x, u.y, '#ffe08a', 6);
        }
      }

      // Adjacent healing (p10 星河守望)
      if (u.def.healAmount) {
        u.healTimer -= dt;
        if (u.healTimer <= 0) {
          u.healTimer = u.def.healInterval;
          const heal = Math.round(u.def.healAmount * buffs.ecoMult);
          for (const ally of this.units) {
            if (Math.abs(ally.row - u.row) <= 1 && Math.abs(ally.col - u.col) <= 1 && ally.hp < ally.maxHp) {
              ally.hp = Math.min(ally.maxHp, ally.hp + heal);
              this.spawnFloater(ally.x, ally.y - 18, `+${heal}`, '#34d399', 11);
            }
          }
        }
      }

      // Titan periodic specials
      if (u.def.pattern === 'glacier_lord') {
        u.specialTimer -= dt;
        if (u.specialTimer <= 0 && this.enemies.length > 0) {
          u.specialTimer = u.def.freezeInterval;
          const target = this.enemies.find(e => e.row === u.row && e.x > u.x) || this.enemies[0];
          if (target) {
            this.beams.push({ type: 'ring', x: target.x, y: target.y, radius: CELL_W * 1.65, color: '#38bdf8', life: 0.45, maxLife: 0.45 });
            for (const e of this.enemies) {
              if (Math.hypot(e.x - target.x, e.y - target.y) <= CELL_W * 1.75) {
                this.damageEnemy(e, Math.round(65 * buffs.dmgMult), { color: '#38bdf8' });
                if (!e.def.immuneSlow) e.stunTimer = Math.max(e.stunTimer, u.def.freezeDuration);
              }
            }
            AudioFX.playShot('frost');
          }
        }
      } else if (u.def.pattern === 'freedom_barrage') {
        u.specialTimer -= dt * buffs.rateMult * 0.7;
        if (u.specialTimer <= 0 && this.enemies.length > 0) {
          u.specialTimer = u.def.missileInterval;
          const sorted = [...this.enemies].sort((a, b) => a.x - b.x);
          for (let k = 0; k < u.def.missileCount; k++) {
            const tgt = sorted[k % sorted.length];
            this.projectiles.push({
              x: u.x + 18, y: u.y + (k - 1.5) * 14, vx: 380, vy: (k - 1.5) * 55,
              dmg: Math.round(u.def.missileDamage * buffs.dmgMult),
              color: '#fb7185', radius: 9, kind: 'homing', targetId: tgt.uid,
              sprite: u.def.subBulletSprite || u.def.bulletSprite, spriteSize: 44,
              splashRadius: 56, splashDmg: Math.round(u.def.missileDamage * 0.45 * buffs.dmgMult),
            });
          }
          AudioFX.playShot('missile');
        }
      } else if (u.def.pattern === 'gravity_star') {
        u.specialTimer -= dt;
        if (u.specialTimer <= 0) {
          const laneTargets = this.enemies.filter(e => e.row === u.row && e.x > u.x && e.x < LOGICAL_W - 10);
          const tgt = laneTargets.sort((a, b) => a.x - b.x)[0];
          if (tgt) {
            u.specialTimer = u.def.vortexInterval;
            this.beams.push({ type: 'ring', x: tgt.x, y: tgt.y, radius: CELL_W * 1.35, color: '#818cf8', life: 0.5, maxLife: 0.5 });
            for (const e of this.enemies) {
              if (Math.hypot(e.x - tgt.x, e.y - tgt.y) <= CELL_W * 1.45) {
                this.damageEnemy(e, Math.round(u.def.vortexDamage * buffs.dmgMult), { ignoreShield: true, color: '#a78bfa' });
                const push = e.def.isBoss ? 16 : u.def.vortexPushback;
                e.x = Math.min(LOGICAL_W - 24, e.x + push);
              }
            }
            AudioFX.playShot('laser');
          }
        }
      }

      // Main weapon firing
      u.fireTimer -= dt * buffs.rateMult;
      if (u.fireTimer <= 0) {
        this._currentShooterId = u.def.id;
        const beforeProj = this.projectiles.length;
        const fired = this.fireUnitWeapon(u, buffs);
        for (let pi = beforeProj; pi < this.projectiles.length; pi++) {
          const pr = this.projectiles[pi];
          pr.ownerId = u.def.id;
          // Overdrive Musou Pierce: ALL projectiles gain +2 pierce during Overdrive to shred dense packs!
          if (this.overdriveTimer > 0) {
            pr.pierceLeft = (pr.pierceLeft || 1) + 2;
            if (!pr.hitSet) pr.hitSet = new Set();
          }
        }
        this._currentShooterId = null;
        if (fired) {
          // Overdrive Wing-Barrage Expansion: launch 2 supersonic angled piercing golden bolts alongside every shot!
          if (this.overdriveTimer > 0 && !u.def.produceAmount && !u.def.isInstant) {
            const wingDmg = Math.max(8, Math.round(u.def.atk * buffs.dmgMult * 0.22));
            const wingSprite = u.def.bzBulletSprite || u.def.bulletSprite;
            for (const ang of [-0.11, 0.11]) {
              this.projectiles.push({
                x: u.x + 24, y: u.y,
                vx: Math.cos(ang) * 720, vy: Math.sin(ang) * 720,
                dmg: wingDmg, color: '#ffe08a', radius: 9, kind: 'free_bolt',
                sprite: wingSprite, spriteSize: 34, ownerId: u.def.id,
                pierceLeft: 3, hitSet: new Set(),
                isOverdriveBolt: true, life: 1.5,
              });
            }
          }
          u.fireTimer = u.def.fireInterval;
          u.recoil = this.overdriveTimer > 0 ? 7 : 5;
          this.spawnMuzzleFlash(u.x + 25, u.y, this.overdriveTimer > 0 ? '#ffe08a' : (u.def.color || '#ffe08a'));
        } else {
          u.fireTimer = 0.14; // quick re-check when idle
        }
      }
    }
  }

  findLaneEnemiesAhead(u, maxRangeCells = 10) {
    const maxPx = maxRangeCells * CELL_W;
    return this.enemies
      .filter(e => !e.dead && e.row === u.row && e.x >= u.x - 16 && e.x <= u.x + maxPx && e.x <= LOGICAL_W + 10)
      .sort((a, b) => a.x - b.x);
  }

  fireUnitWeapon(u, buffs) {
    const def = u.def;
    const baseDmg = Math.round(def.atk * buffs.dmgMult);
    const pat = def.pattern;
    const isPowered = this.overdriveTimer > 0 || u.level >= 3;

    // Global lock-on (m08 幻翎千影 — 6 authentic glowing light feathers!)
    if (pat === 'feather_storm') {
      const alive = this.enemies.filter(e => !e.dead && e.x <= LOGICAL_W + 10).sort((a, b) => a.x - b.x);
      if (!alive.length) return false;
      const fSprite = isPowered && def.bzBulletSprite ? def.bzBulletSprite : def.bulletSprite;
      for (let i = 0; i < def.featherCount; i++) {
        const tgt = alive[i % alive.length];
        this.projectiles.push({
          x: u.x + 22, y: u.y + (i - 2.5) * 11, vx: 490, vy: (i - 2.5) * 44,
          dmg: baseDmg, color: '#f9a8d4', radius: 8, kind: 'homing', targetId: tgt.uid,
          sprite: fSprite, spriteSize: isPowered ? 44 : 38, ignoreShield: true,
        });
      }
      AudioFX.playShot('plasma');
      return true;
    }

    // Tri-lane homing (p12 超验幽灵 cyber data blades) or Glacier Lord (m04 冰河领主 crystal spears)
    if (pat === 'tri_homing' || pat === 'glacier_lord') {
      const rows = [u.row - 1, u.row, u.row + 1].filter(r => r >= 0 && r < ROWS);
      const anyTarget = this.enemies.some(e => !e.dead && rows.includes(e.row) && e.x >= u.x - 10 && e.x <= LOGICAL_W + 10);
      if (!anyTarget) return false;
      for (const r of rows) {
        const ty = this.rowToY(r);
        this.projectiles.push({
          x: u.x + 22, y: u.y, targetY: ty, vx: 500, vy: 0, row: r,
          dmg: baseDmg, color: def.color, radius: 9,
          sprite: def.bulletSprite, spriteSize: pat === 'glacier_lord' ? 50 : 46,
          kind: pat === 'glacier_lord' ? 'frost_lane' : 'lane_shift',
          slowFactor: def.slowFactor || 0, slowDuration: def.slowDuration || 0,
        });
      }
      if (pat === 'glacier_lord' && def.beamSprite) {
        this.beams.push({
          x1: u.x + 24, y1: u.y, x2: LOGICAL_W, y2: u.y,
          color: '#38bdf8', width: 12, life: 0.16, maxLife: 0.16, sprite: def.beamSprite,
        });
      }
      AudioFX.playShot(pat === 'glacier_lord' ? 'frost' : 'plasma');
      return true;
    }

    // Standard lane check
    const ahead = this.findLaneEnemiesAhead(u, def.range || 9.5);
    if (!ahead.length) return false;
    const first = ahead[0];

    // p06 智慧曙光 — authentic Dawn 3-way violet fan!
    if (pat === 'dawn_fan') {
      for (const ang of [-0.14, 0, 0.14]) {
        this.projectiles.push({
          x: u.x + 22, y: u.y, vx: Math.cos(ang) * 470, vy: Math.sin(ang) * 470,
          dmg: Math.max(4, Math.round(baseDmg * 0.45)), color: def.color, radius: 7,
          kind: 'free_bolt', sprite: def.bulletSprite, spriteSize: 36,
        });
      }
      AudioFX.playShot('plasma');
      return true;
    }

    // p10 星河守望 — twin coral-rose starlight prism arrowheads!
    if (pat === 'star_prism') {
      for (const oy of [-11, 11]) {
        this.projectiles.push({
          x: u.x + 22, y: u.y + oy, vx: 510, vy: 0, row: u.row,
          dmg: Math.round(baseDmg * 0.6), color: def.color, radius: 7,
          kind: 'bolt', sprite: def.bulletSprite, spriteSize: 38,
        });
      }
      AudioFX.playShot('plasma');
      return true;
    }

    // p07 魔王刀锋 — authentic twin demon laser-blades slashing forward!
    if (pat === 'melee_blade') {
      for (const oy of [-14, 14]) {
        this.beams.push({
          x1: u.x + 14, y1: u.y + oy, x2: u.x + CELL_W * 1.65, y2: u.y + oy,
          color: '#c084fc', width: 14, life: 0.19, maxLife: 0.19, sprite: def.bulletSprite,
        });
      }
      this.beams.push({
        type: 'slash', x: u.x + 28, y: u.y, radius: CELL_W * 1.45, color: '#c084fc', life: 0.18, maxLife: 0.18,
      });
      for (const e of ahead) {
        this.damageEnemy(e, baseDmg, { ignoreShield: true, color: '#c084fc' });
      }
      AudioFX.playShot('laser');
      return true;
    }

    // p02 雷霆尖锋 — authentic dual purple piercing lightning fangs flying across entire lane!
    if (pat === 'pierce_fang') {
      this.projectiles.push({
        x: u.x + 26, y: u.y, vx: 660, vy: 0, row: u.row,
        dmg: baseDmg, color: def.color, radius: 18, kind: 'pierce_fang',
        sprite: def.bulletSprite, spriteSize: 56,
        pierceLeft: 99, hitSet: new Set(), ignoreShield: true,
      });
      AudioFX.playShot('laser');
      return true;
    }

    // m06 永烬荒炎 — authentic crimson molten laser beam + twin ember bolts + 5th-shot Phoenix Nova!
    if (pat === 'inferno_beam') {
      u.shotCount++;
      this.beams.push({
        x1: u.x + 26, y1: u.y, x2: LOGICAL_W, y2: u.y,
        color: def.color, width: isPowered ? 30 : 22, life: 0.28, maxLife: 0.28,
        sprite: def.beamSprite,
      });
      for (const oy of [-18, 18]) {
        this.projectiles.push({
          x: u.x + 24, y: u.y + oy, vx: 560, vy: 0, row: u.row,
          dmg: Math.round(baseDmg * 0.22), color: '#fb923c', radius: 7,
          kind: 'bolt', sprite: def.bulletSprite, spriteSize: 40, ignoreShield: true,
        });
      }
      for (const e of ahead) {
        this.damageEnemy(e, baseDmg, {
          ignoreShield: true, color: def.color,
          burnDps: Math.round(def.burnDps * buffs.dmgMult),
          burnDuration: def.burnDuration || 4.0,
        });
      }
      if (u.shotCount % def.novaEvery === 0) {
        const tgt = ahead[0];
        const novaDmg = Math.round(def.novaDamage * buffs.dmgMult);
        this.beams.push({ type: 'ring', x: tgt.x, y: tgt.y, radius: CELL_W * 1.6, color: '#ff6b35', life: 0.38, maxLife: 0.38 });
        for (const e of this.enemies) {
          if (Math.hypot(e.x - tgt.x, e.y - tgt.y) <= CELL_W * 1.7) {
            this.damageEnemy(e, novaDmg, { ignoreShield: true, color: '#ffe08a', isCrit: true });
          }
        }
        AudioFX.playExplosion(false);
      } else {
        AudioFX.playShot('laser');
      }
      return true;
    }

    // p05 极光幻影 — authentic golden aurora main cannon beam!
    if (pat === 'sniper_beam') {
      const tgt = [...ahead].sort((a, b) => (b.hp + b.armor + b.shield) - (a.hp + a.armor + a.shield))[0];
      const dmg = Math.round(baseDmg * (tgt.def.isBoss || tgt.def.isElite ? (1 + def.bossBonus) : 1));
      this.beams.push({
        x1: u.x + 24, y1: u.y, x2: tgt.x, y2: tgt.y,
        color: '#ffe08a', width: isPowered ? 24 : 18, life: 0.30, maxLife: 0.30,
        sprite: def.beamSprite,
      });
      this.damageEnemy(tgt, dmg, { ignoreShield: true, color: '#ffe08a', isCrit: true });
      this.burstParticles(tgt.x, tgt.y, '#ffe08a', 14);
      AudioFX.playShot('laser');
      return true;
    }

    // p14 超荷风暴 — authentic jagged virtual-electron lightning + glowing plasma orb!
    if (pat === 'chain_lightning') {
      const visited = new Set();
      let cur = first;
      let prevX = u.x + 24, prevY = u.y;
      // Show glowing virtual-electron plasma orb at primary impact!
      this.beams.push({
        type: 'sprite_orb', x: first.x, y: first.y, radius: 52, sprite: def.subBulletSprite,
        color: '#60a5fa', life: 0.32, maxLife: 0.32,
      });
      for (let hop = 0; hop < def.chainTargets && cur; hop++) {
        visited.add(cur.uid);
        this.beams.push({
          x1: prevX, y1: prevY, x2: cur.x, y2: cur.y,
          color: '#60a5fa', width: hop === 0 ? 18 : 10, life: 0.24, maxLife: 0.24,
          sprite: hop === 0 ? def.bulletSprite : null, jagged: hop > 0,
        });
        this.damageEnemy(cur, baseDmg, { ignoreShield: true, color: '#93c5fd' });
        if (!cur.def.immuneSlow) cur.stunTimer = Math.max(cur.stunTimer, def.stunDuration);
        prevX = cur.x; prevY = cur.y;
        let best = null, bestD = CELL_W * 2.6;
        for (const cand of this.enemies) {
          if (cand.dead || visited.has(cand.uid)) continue;
          const d = Math.hypot(cand.x - prevX, cand.y - prevY);
          if (d < bestD) { bestD = d; best = cand; }
        }
        cur = best;
      }
      AudioFX.playShot('lightning');
      return true;
    }

    // m03 暗夜神锋 — iconic 4-golden-blade sweeping void scythe wave!
    if (pat === 'void_cleave') {
      this.projectiles.push({
        x: u.x + 28, y: u.y, vx: 560, vy: 0, row: u.row,
        dmg: baseDmg, color: '#ffe08a', radius: 30, kind: 'void_blade',
        sprite: def.bulletSprite, spriteSize: isPowered ? 82 : 70,
        pierceLeft: 99, hitSet: new Set(), ignoreShield: true,
        destroyBullets: true, executePct: def.executePct,
      });
      AudioFX.playShot('laser');
      return true;
    }

    // p04 神魔异形 — authentic parallel alien cyan-purple piercing warheads!
    if (pat === 'double_crescent') {
      for (const oy of [-14, 14]) {
        this.projectiles.push({
          x: u.x + 26, y: u.y + oy, vx: 520, vy: 0, row: u.row,
          dmg: baseDmg, color: def.color, radius: 11, kind: 'crescent',
          sprite: def.bulletSprite, spriteSize: 44,
          pierceLeft: def.pierceCount, hitSet: new Set(),
          vulnPct: def.vulnPct, vulnDuration: def.vulnDuration,
        });
      }
      AudioFX.playShot('plasma');
      return true;
    }

    // p13 天穹掠影 — authentic twin phantom 4-round burst (center rose crystal + flanking sapphire blades)!
    if (pat === 'quad_burst') {
      const lanes = [
        { oy: -18, ox: -10, sp: def.subBulletSprite, sz: 38 },
        { oy: -6, ox: 4, sp: def.bulletSprite, sz: 42 },
        { oy: 6, ox: 4, sp: def.bulletSprite, sz: 42 },
        { oy: 18, ox: -10, sp: def.subBulletSprite, sz: 38 },
      ];
      for (const l of lanes) {
        this.projectiles.push({
          x: u.x + 24 + l.ox, y: u.y + l.oy, vx: 560, vy: 0, row: u.row,
          dmg: baseDmg, color: def.color, radius: 7, kind: 'bolt',
          sprite: l.sp || def.bulletSprite, spriteSize: l.sz,
        });
      }
      AudioFX.playShot('plasma');
      return true;
    }

    // m02 自由悍将 — iconic 5-way freedom lance fan!
    if (pat === 'freedom_barrage') {
      const angles = [-0.22, -0.11, 0, 0.11, 0.22];
      for (const ang of angles) {
        this.projectiles.push({
          x: u.x + 24, y: u.y, vx: Math.cos(ang) * 560, vy: Math.sin(ang) * 560,
          dmg: baseDmg, color: '#38e0ff', radius: 8, kind: 'free_bolt',
          sprite: def.bulletSprite, spriteSize: 46,
        });
      }
      AudioFX.playShot('plasma');
      return true;
    }

    // p11 焚天战隼 — authentic blazing magenta-gold plasma comets growing with heat stacks!
    if (pat === 'ramp_flame') {
      if (u.rampTargetId === first.uid) {
        u.rampStacks = Math.min(def.rampMaxStacks, u.rampStacks + 1);
      } else {
        u.rampTargetId = first.uid;
        u.rampStacks = 0;
      }
      const rampedDmg = Math.round(baseDmg * (1 + u.rampStacks * def.rampPerStack));
      this.projectiles.push({
        x: u.x + 24, y: u.y + (Math.random() - 0.5) * 12, vx: 540, vy: 0, row: u.row,
        dmg: rampedDmg, color: u.rampStacks >= 5 ? '#ffe08a' : '#f97316',
        radius: 8 + u.rampStacks * 0.4, kind: 'bolt',
        sprite: def.bulletSprite, spriteSize: 36 + u.rampStacks * 2.2,
      });
      AudioFX.playShot('plasma');
      return true;
    }

    // p03 怒火凤凰 — authentic red-gold Phoenix heavy missile!
    if (pat === 'splash_missile') {
      this.projectiles.push({
        x: u.x + 24, y: u.y, vx: 430, vy: 0, row: u.row,
        dmg: baseDmg, color: '#fb923c', radius: 10, kind: 'missile',
        sprite: def.bulletSprite, spriteSize: 48,
        splashRadius: def.splashRadius * CELL_W,
        splashDmg: Math.round(def.splashDamage * buffs.dmgMult),
        burnDps: Math.round(def.burnDps * buffs.dmgMult),
        burnDuration: def.burnDuration,
      });
      AudioFX.playShot('missile');
      return true;
    }

    // m07 游星骇客 — authentic cyber stealth data drone shard!
    if (pat === 'hacker_pulse') {
      this.projectiles.push({
        x: u.x + 24, y: u.y, vx: 520, vy: 0, row: u.row,
        dmg: baseDmg, color: '#34d399', radius: 9, kind: 'hacker',
        sprite: def.bulletSprite, spriteSize: 38,
        vulnPct: def.vulnPct, vulnDuration: def.vulnDuration, stripShield: true, ignoreShield: true,
      });
      AudioFX.playShot('lightning');
      return true;
    }

    // m01 强袭斗士 — authentic heavy violet siege beam + twin heavy spears!
    if (pat === 'titan_siege') {
      u.shotCount++;
      if (u.shotCount % 3 === 0 && def.beamSprite) {
        const rangeEnd = Math.min(LOGICAL_W, u.x + def.range * CELL_W);
        this.beams.push({
          x1: u.x + 24, y1: u.y, x2: rangeEnd, y2: u.y,
          color: '#c084fc', width: 22, life: 0.24, maxLife: 0.24, sprite: def.beamSprite,
        });
        for (const e of ahead) this.damageEnemy(e, Math.round(baseDmg * 1.15), { ignoreShield: true, color: '#e879f9' });
        AudioFX.playShot('laser');
        return true;
      }
      for (const oy of [-13, 13]) {
        this.projectiles.push({
          x: u.x + 24, y: u.y + oy, vx: 490, vy: 0, row: u.row,
          dmg: Math.round(baseDmg * 0.55), color: '#facc15', radius: 9, kind: 'bolt',
          sprite: def.bulletSprite, spriteSize: 44,
        });
      }
      AudioFX.playShot('missile');
      return true;
    }

    // p08 X翼冰河 — authentic frosty crystal orb + thin cryo lance!
    if (pat === 'frost') {
      this.projectiles.push({
        x: u.x + 24, y: u.y, vx: 490, vy: 0, row: u.row,
        dmg: baseDmg, color: def.color, radius: 9, kind: 'frost',
        sprite: def.bulletSprite, spriteSize: 38,
        slowFactor: def.slowFactor || 0, slowDuration: def.slowDuration || 0,
      });
      if (def.beamSprite) {
        this.beams.push({
          x1: u.x + 24, y1: u.y, x2: Math.min(LOGICAL_W, first.x), y2: u.y,
          color: '#38bdf8', width: 7, life: 0.14, maxLife: 0.14, sprite: def.beamSprite,
        });
      }
      AudioFX.playShot('frost');
      return true;
    }

    // Default p01 雷霆突击 (triple pulse cluster) / m05 群星意志 (starlight pulse)
    this.projectiles.push({
      x: u.x + 24, y: u.y, vx: 520, vy: 0, row: u.row,
      dmg: baseDmg, color: def.color, radius: 10, kind: pat,
      sprite: def.bulletSprite, spriteSize: pat === 'gravity_star' ? 48 : 44,
    });
    AudioFX.playShot('plasma');
    return true;
  }

  damageEnemy(e, rawDmg, opts = {}) {
    if (!e || e.dead) return;
    let dmg = rawDmg;
    const ownerId = opts.ownerId || this._currentShooterId || null;
    // Frost-Fire Synergy (冰火交响): +35% Melt Crit on slowed/stunned enemies when hit by flame/burn/splash!
    let meltProc = false;
    if (this.hasSynergy('frost_fire') && (e.slowTimer > 0 || e.stunTimer > 0) && (opts.burnDps || opts.isFlame || ownerId === 'p03' || ownerId === 'p11' || ownerId === 'm06')) {
      dmg = Math.round(dmg * 1.35);
      meltProc = true;
    }
    // Critical hit (Daily Precision / Star Tech / Endless perk / Hyper Grid synergy / 100% Crate Crit Surge!)
    let isCrit = Boolean(opts.isCrit) || meltProc;
    const totalCrit = this.crateCritTimer > 0
      ? 1.0
      : (this.perks.critChance || 0) + (this.hasSynergy('hyper_grid') ? 0.16 : 0);
    if (!isCrit && totalCrit > 0 && Math.random() < totalCrit) {
      dmg = Math.round(dmg * 1.7);
      isCrit = true;
    }
    if (isCrit) AudioFX.playCrit();
    if (e.vulnTimer > 0) {
      dmg = Math.round(dmg * (1 + e.vulnPct));
    }
    if (e.phaseInvuln > 0) {
      dmg = Math.round(dmg * 0.35);
    }

    const hadShield = e.shield > 0;
    // Strip shield (Hacker Titan)
    if (opts.stripShield && e.shield > 0) {
      e.shield = 0;
    }

    // Apply damage layers: Shield -> Armor -> HP
    let rem = dmg;
    if (!opts.ignoreShield && e.shield > 0) {
      const absorb = Math.min(e.shield, rem);
      e.shield -= absorb;
      rem -= absorb;
    }
    if (hadShield && e.shield <= 0) {
      AudioFX.playShieldBreak();
      this.burstParticles(e.x - 10, e.y, '#38bdf8', 16);
      this.spawnExplosion(e.x - 8, e.y, 0.72, '#38bdf8');
      this.spawnFloater(e.x, e.y - 30, '🛡 破盾!', '#7dd3fc', 14);
    }
    if (rem > 0 && e.armor > 0) {
      const absorb = Math.min(e.armor, rem);
      e.armor -= absorb;
      rem -= absorb;
    }
    if (rem > 0) {
      e.hp -= rem;
    }

    this.recordUnitStat(ownerId, dmg, 0, 0);
    if (e.def.isBoss) {
      this.bossDamageDealt += dmg;
    }

    e.hitFlash = 0.08;
    this.addOverdrive(e.def.isBoss ? 0.35 : 0.22);

    // Status effects
    if (opts.slowFactor && !e.def.immuneSlow) {
      const eff = opts.slowFactor * (e.def.frostResist ? (1 - e.def.frostResist) : 1);
      e.slowFactor = Math.max(e.slowFactor, eff);
      e.slowTimer = Math.max(e.slowTimer, opts.slowDuration || 4.0);
    }
    if (opts.burnDps) {
      e.burnDps = Math.max(e.burnDps, opts.burnDps);
      e.burnTimer = Math.max(e.burnTimer, opts.burnDuration || 3.0);
    }
    if (opts.vulnPct) {
      e.vulnPct = Math.max(e.vulnPct, opts.vulnPct);
      e.vulnTimer = Math.max(e.vulnTimer, opts.vulnDuration || 3.5);
    }

    // Execute threshold (m03 暗夜神锋)
    if (opts.executePct && !e.def.isBoss && e.hp > 0 && e.hp / e.maxHp <= opts.executePct) {
      e.hp = 0;
      this.spawnFloater(e.x, e.y - 28, '⚔ 斩杀!', '#ffe08a', 14);
    }

    // Enemy reactive abilities
    if (e.def.ability === 'half_emp' && !e.halfEmpUsed && e.hp > 0 && e.hp <= e.maxHp * 0.5) {
      e.halfEmpUsed = true;
      this.beams.push({ x1: GRID_LEFT, y1: e.y, x2: e.x, y2: e.y, color: '#60a5fa', width: 18, life: 0.35, maxLife: 0.35 });
      for (const u of this.units) {
        if (u.row === e.row) u.empTimer = Math.max(u.empTimer, 2.0);
      }
      this.spawnFloater(e.x, e.y - 30, '⚡ 磁暴干扰!', '#60a5fa', 14);
    }
    if (e.def.ability === 'phase_shift' && e.hp > 0) {
      e.phaseAccum += dmg;
      if (e.phaseAccum >= e.maxHp * 0.35) {
        e.phaseAccum = 0;
        e.phaseInvuln = 0.85;
        e.x = Math.max(GRID_LEFT + 30, e.x - CELL_W * 0.72);
        this.burstParticles(e.x, e.y, '#c084fc', 12);
        this.spawnFloater(e.x, e.y - 24, '虚空相位!', '#c084fc', 12);
      }
    }

    if (meltProc) {
      this.burstParticles(e.x, e.y, '#fb923c', 6);
      this.spawnFloater(e.x + (Math.random() - 0.5) * 14, e.y - 22, `🔥融化 ${dmg}!`, '#fb923c', 15);
    } else if (isCrit || dmg >= 85) {
      this.spawnFloater(e.x + (Math.random() - 0.5) * 16, e.y - 20, `${dmg}${isCrit ? '!' : ''}`, opts.color || '#ffe08a', isCrit ? 15 : 12);
    }

    if (e.hp <= 0) {
      this.killEnemy(e, ownerId, opts.chainDepth || 0);
    }
  }

  killEnemy(e, killerId = null, chainDepth = 0) {
    if (e.dead) return;
    e.dead = true;
    this.kills += 1;
    this.recordUnitStat(killerId, 0, 0, 1);
    Platform.profile.totalKills = (Platform.profile.totalKills || 0) + 1;
    this.addOverdrive(e.def.isBoss ? 25 : e.def.isElite ? 9 : e.isSwarm ? 2.0 : 3.4);
    AudioFX.playExplosion(e.def.isBoss || e.def.isElite);

    // Overdrive Musou Chain Detonation + Kill Extension (+0.18s per kill, up to +3.6s)!
    if (this.overdriveTimer > 0) {
      if (this.overdriveExtended < 3.6) {
        const ext = Math.min(0.18, 3.6 - this.overdriveExtended);
        this.overdriveTimer += ext;
        this.overdriveExtended += ext;
      }
      if (chainDepth < 2) {
        const detRadius = CELL_W * 1.25;
        const detDmg = Math.max(85, Math.round(e.maxHp * 0.28));
        this.beams.push({ type: 'ring', x: e.x, y: e.y, radius: detRadius * 0.85, color: '#ffe08a', life: 0.26, maxLife: 0.26 });
        for (const other of [...this.enemies]) {
          if (other === e || other.dead) continue;
          if (Math.hypot(other.x - e.x, other.y - e.y) <= detRadius) {
            // Preserve epic Boss showdown duration while melting hordes like butter!
            const finalDetDmg = other.def.isBoss ? Math.round(detDmg * 0.30) : detDmg;
            this.damageEnemy(other, finalDetDmg, {
              ownerId: killerId, ignoreShield: true, color: '#ffe08a', isCrit: true, chainDepth: chainDepth + 1,
            });
          }
        }
      }
    }

    // Kill Streak Combo Dopamine Loop (every 10 streak drops +20 crystal & +8% overdrive!)
    this.comboCount += 1;
    this.comboTimer = 4.6;
    if (this.comboCount > this.maxCombo) this.maxCombo = this.comboCount;
    if (this.comboCount > 0 && this.comboCount % 10 === 0) {
      AudioFX.playCombo(this.comboCount);
      this.addOverdrive(8);
      this.spawnCrystal(e.x, e.y - 8, 20, false);
      this.spawnFloater(e.x, e.y - 34, `🔥 ${this.comboCount}连破！+20星能`, '#ffe08a', 16);
    }

    // Multi-layer arcade explosions + impact hitstop for Elites & Bosses!
    this.spawnExplosion(e.x, e.y, e.def.isBoss ? 2.2 : e.def.isElite ? 1.35 : 0.78, e.def.isBoss ? '#ffe08a' : '#ff6b8b');
    this.burstParticles(e.x, e.y, e.def.isBoss ? '#ffe08a' : '#ff5c7a', e.def.isBoss ? 48 : e.def.isElite ? 24 : 14);
    if (e.def.isBoss) {
      this.screenShake = 16;
      this.hitstopTimer = 0.075;
      this.spawnExplosion(e.x - 36, e.y - 24, 1.5, '#ff5c7a');
      this.spawnExplosion(e.x + 34, e.y + 22, 1.4, '#b7a7ff');
    } else if (e.def.isElite) {
      this.screenShake = 7;
      this.hitstopTimer = 0.04;
    }

    // Splitter enemy (b03 翠影分裂舰)
    if (e.def.ability === 'split') {
      for (let i = 0; i < (e.def.splitCount || 2); i++) {
        const s = this.spawnEnemy(e.def.splitType || 'c01', e.row, Math.min(LOGICAL_W - 16, e.x + i * 28));
        if (s) s.hp = Math.round(s.hp * 0.8);
      }
    }

    // Bonus crystal drops
    if (e.def.isBoss) {
      for (let k = 0; k < 4; k++) {
        this.spawnCrystal(e.x + (k - 1.5) * 28, e.y + (Math.random() - 0.5) * 30, 50, false);
      }
    } else if (e.def.energyDrop && Math.random() < e.def.energyDrop) {
      this.spawnCrystal(e.x, e.y, e.def.isElite ? 50 : 25, false);
    }
  }

  updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];

      if (p.kind === 'homing') {
        let tgt = this.enemies.find(e => !e.dead && e.uid === p.targetId);
        if (!tgt && this.enemies.length > 0) {
          tgt = this.enemies.find(e => !e.dead);
          if (tgt) p.targetId = tgt.uid;
        }
        if (tgt) {
          const dx = tgt.x - p.x, dy = tgt.y - p.y;
          const dist = Math.hypot(dx, dy) || 1;
          const spd = 510;
          p.vx += ((dx / dist) * spd - p.vx) * Math.min(1, dt * 11);
          p.vy += ((dy / dist) * spd - p.vy) * Math.min(1, dt * 11);
        }
      } else if (p.targetY !== undefined) {
        p.y += (p.targetY - p.y) * Math.min(1, dt * 12);
      }

      const odSpd = this.overdriveTimer > 0 ? 1.42 : 1.0;
      p.x += p.vx * odSpd * dt;
      p.y += p.vy * odSpd * dt;
      if (p.life !== undefined) {
        p.life -= dt;
        if (p.life <= 0) {
          this.projectiles.splice(i, 1);
          continue;
        }
      }

      // Void blade destroys enemy bullets in its path!
      if (p.destroyBullets) {
        for (let bi = this.enemyBullets.length - 1; bi >= 0; bi--) {
          const eb = this.enemyBullets[bi];
          if (Math.hypot(eb.x - p.x, eb.y - p.y) <= p.radius + 14) {
            this.burstParticles(eb.x, eb.y, '#ffe08a', 5);
            this.enemyBullets.splice(bi, 1);
          }
        }
      }

      if (p.x > LOGICAL_W + 40 || p.x < -40 || p.y < -40 || p.y > LOGICAL_H + 40) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // Collision check
      let consumed = false;
      for (const e of this.enemies) {
        if (e.dead) continue;
        if (p.hitSet && p.hitSet.has(e.uid)) continue;
        const hitR = e.def.size * 0.42 + p.radius;
        const sameLaneCheck = (p.kind === 'homing' || p.kind === 'free_bolt')
          ? Math.hypot(e.x - p.x, e.y - p.y) <= hitR
          : (Math.abs(e.y - p.y) <= CELL_H * 0.46 && Math.abs(e.x - p.x) <= hitR);
        if (!sameLaneCheck) continue;

        const hitDmg = (p.isOverdriveBolt && e.def.isBoss) ? Math.round(p.dmg * 0.55) : p.dmg;
        this.damageEnemy(e, hitDmg, {
          ownerId: p.ownerId,
          ignoreShield: p.ignoreShield,
          slowFactor: p.slowFactor,
          slowDuration: p.slowDuration,
          burnDps: p.burnDps,
          burnDuration: p.burnDuration,
          vulnPct: p.vulnPct,
          vulnDuration: p.vulnDuration,
          stripShield: p.stripShield,
          executePct: p.executePct,
          color: p.color,
        });
        this.burstParticles(p.x, p.y, p.color, 4);

        // Splash damage (missile / homing missile)
        if (p.splashRadius) {
          this.beams.push({ type: 'ring', x: p.x, y: p.y, radius: p.splashRadius * 0.7, color: p.color, life: 0.22, maxLife: 0.22 });
          for (const other of this.enemies) {
            if (other === e || other.dead) continue;
            if (Math.hypot(other.x - p.x, other.y - p.y) <= p.splashRadius) {
              this.damageEnemy(other, p.splashDmg, {
                ownerId: p.ownerId, burnDps: p.burnDps, burnDuration: p.burnDuration, isFlame: Boolean(p.burnDps), color: p.color,
              });
            }
          }
        }

        if (p.pierceLeft && p.pierceLeft > 1) {
          p.pierceLeft -= 1;
          p.hitSet.add(e.uid);
        } else {
          consumed = true;
          break;
        }
      }
      if (consumed) this.projectiles.splice(i, 1);
    }
  }

  updateEnemyBullets(dt) {
    for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
      const b = this.enemyBullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.x < GRID_LEFT - 40 || b.y < 0 || b.y > LOGICAL_H) {
        this.enemyBullets.splice(i, 1);
        continue;
      }
      for (const u of this.units) {
        if (Math.abs(u.x - b.x) < 28 && Math.abs(u.y - b.y) < 30) {
          this.damageUnit(u, b.dmg);
          this.burstParticles(b.x, b.y, '#ff5c7a', 5);
          this.enemyBullets.splice(i, 1);
          break;
        }
      }
    }
  }

  damageUnit(u, dmg) {
    if (!u || u.hp <= 0) return;
    // Vanguard Link Synergy: linked frontline tank takes -22% damage!
    const finalDmg = this.vanguardLinks.some(lk => lk.tank === u) ? dmg * 0.78 : dmg;
    u.hp -= finalDmg;
    u.hitFlash = 0.09;
    if (u.hp <= 0) {
      this.unitsLost += 1;
      if (this.grid[u.row]?.[u.col] === u) this.grid[u.row][u.col] = null;
      this.units = this.units.filter(x => x !== u);
      this.spawnExplosion(u.x, u.y, 0.85, '#ff5c7a');
      this.burstParticles(u.x, u.y, '#ff5c7a', 16);
      AudioFX.playExplosion(false);
      if (this.selectedUnit === u) {
        this.selectedUnit = null;
        this.cb.onUnitInspect?.(null);
      }
      this.recomputeSynergies(true);
    }
  }

  updateTelegraphs(dt) {
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const tg = this.telegraphs[i];
      tg.timer -= dt;
      if (tg.timer <= 0) {
        tg.execute();
        this.telegraphs.splice(i, 1);
      }
    }
  }

  updateEnemies(dt) {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.dead) {
        this.enemies.splice(i, 1);
        continue;
      }
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
      if (e.slowTimer > 0) { e.slowTimer -= dt; if (e.slowTimer <= 0) e.slowFactor = 0; }
      if (e.vulnTimer > 0) { e.vulnTimer -= dt; if (e.vulnTimer <= 0) e.vulnPct = 0; }
      if (e.phaseInvuln > 0) e.phaseInvuln = Math.max(0, e.phaseInvuln - dt);

      // Burn DoT
      if (e.burnTimer > 0) {
        e.burnTimer -= dt;
        this.damageEnemy(e, e.burnDps * dt, { ignoreShield: true });
        if (e.dead) { this.enemies.splice(i, 1); continue; }
      }

      // Regen (mb08)
      if (e.def.ability === 'regen' && e.hp < e.maxHp) {
        e.hp = Math.min(e.maxHp, e.hp + e.maxHp * e.def.regenPct * dt);
      }

      // Stunned / Frozen
      if (e.stunTimer > 0) {
        e.stunTimer -= dt;
        continue;
      }

      const slowMult = 1 - (e.slowFactor || 0);

      // Boss AI: cruises right flank cols 7~8, switches lanes & telegraphs skills!
      if (e.def.isBoss) {
        this.updateBossAI(e, dt, slowMult);
        continue;
      }

      // Smooth lane vertical tracking
      e.y += (e.targetY - e.y) * Math.min(1, dt * 8);

      // Carrier spawns drones
      if (e.def.ability === 'carrier') {
        e.abilityTimer -= dt * slowMult;
        if (e.abilityTimer <= 0 && e.x < LOGICAL_W - 20) {
          e.abilityTimer = e.def.spawnInterval;
          this.spawnEnemy(e.def.spawnType || 'c01', e.row, Math.max(GRID_LEFT + 60, e.x - 36));
          this.burstParticles(e.x - 24, e.y, '#b7a7ff', 8);
        }
      }

      // Check blocking ally in same lane
      let blocker = null;
      for (const u of this.units) {
        if (u.row === e.row && u.x <= e.x && e.x - u.x <= 48) {
          if (!blocker || u.x > blocker.x) blocker = u;
        }
      }

      // Vaulting jumper (c04 跃迁幽影机)
      if (blocker && e.def.ability === 'vault' && !e.vaultUsed) {
        e.vaultUsed = true;
        if (blocker.def.isTallBlock) {
          this.spawnFloater(blocker.x, blocker.y - 26, '🛡 强袭拦停!', '#ffe08a', 13);
        } else {
          e.x = Math.max(GRID_LEFT + 20, blocker.x - CELL_W * 0.85);
          this.burstParticles(e.x, e.y, '#38bdf8', 12);
          this.spawnFloater(e.x, e.y - 24, '量子跃迁!', '#38bdf8', 12);
          continue;
        }
      }

      // Kamikaze blast (c05, timebomb)
      if (blocker && e.def.ability === 'kamikaze') {
        const dmg = Math.round(e.def.blastDmg * this.getCurrentDmgScale());
        for (const u of [...this.units]) {
          if (Math.hypot(u.x - e.x, u.y - e.y) <= CELL_W * 1.1) {
            this.damageUnit(u, dmg);
          }
        }
        this.beams.push({ type: 'ring', x: e.x, y: e.y, radius: CELL_W, color: '#ff5c7a', life: 0.35, maxLife: 0.35 });
        this.burstParticles(e.x, e.y, '#ff5c7a', 22);
        AudioFX.playExplosion(false);
        e.dead = true;
        this.enemies.splice(i, 1);
        continue;
      }

      // Ranged enemy stops and fires (b02, mb01, mb02, mb09)
      if (!blocker && e.def.ability === 'ranged') {
        const rangePx = (e.def.attackRange || 3.6) * CELL_W;
        const targetAhead = this.units
          .filter(u => u.row === e.row && u.x < e.x && e.x - u.x <= rangePx)
          .sort((a, b) => b.x - a.x)[0];
        if (targetAhead && e.x < LOGICAL_W - 45) {
          e.abilityTimer -= dt * slowMult;
          if (e.abilityTimer <= 0) {
            e.abilityTimer = e.def.fireInterval || 2.3;
            this.enemyBullets.push({
              x: e.x - 24, y: e.y, vx: -260, vy: 0,
              dmg: Math.round((e.def.bulletDmg || 28) * this.getCurrentDmgScale()),
              color: '#ff5c7a',
            });
          }
          continue;
        }
      }

      // Melee bite or march forward
      if (blocker) {
        const meleeDmg = e.dps * dt * (e.slowTimer > 0 ? 0.65 : 1.0);
        this.damageUnit(blocker, meleeDmg);
        // Reflect damage (m01 强袭斗士)
        if (blocker.def.reflectPct) {
          this.damageEnemy(e, meleeDmg * blocker.def.reflectPct * 3.5, { ignoreShield: true });
        }
      } else {
        e.x -= e.speed * slowMult * dt;
      }

      // Check defense line breach!
      if (e.x <= GRID_LEFT - 12) {
        const mower = this.mowers[e.row];
        if (mower && !mower.used && !mower.active) {
          mower.active = true;
          AudioFX.playMower();
          this.screenShake = 8;
          this.showBanner(`🚀 第 ${e.row + 1} 航道防线拦截艇紧急出击！`, 'gold', 2.0);
        } else if (!mower || mower.used) {
          this.finishBattle(false);
          return;
        }
      }
    }
  }

  updateBossAI(e, dt, slowMult) {
    // Enter battlefield to cruise zone, then slowly pressure forward over time
    if (e.x > e.cruiseX) {
      e.x -= Math.max(48, e.speed * 2.2) * dt;
    } else {
      // Gentle menacing drift leftward so epic boss fights last cleanly without unfair creep
      e.x -= 2.2 * slowMult * dt;
    }
    e.y += (e.targetY - e.y) * Math.min(1, dt * 4.5);

    // Enrage check for boss09 / boss11 below 40% HP
    if (!e.enraged && e.hp <= e.maxHp * 0.4) {
      e.enraged = true;
      this.spawnFloater(e.x, e.y - 54, '🔥 首领狂暴阶段!', '#ff5c7a', 17);
      this.screenShake = 8;
    }

    // Contact crushing
    for (const u of [...this.units]) {
      if (u.row === e.row && Math.abs(u.x - e.x) < 56) {
        this.damageUnit(u, e.dps * dt);
      }
    }
    if (e.x <= GRID_LEFT + 6) {
      const mower = this.mowers[e.row];
      if (mower && !mower.used && !mower.active) {
        mower.active = true;
        AudioFX.playMower();
      } else if (!mower || mower.used) {
        this.finishBattle(false);
        return;
      }
    }

    const rateBoost = e.enraged ? 1.32 : 1.0;
    e.abilityTimer -= dt * slowMult * rateBoost;
    if (e.abilityTimer <= 0) {
      e.abilityTimer = e.def.skillCd || 5.8;
      // Pick new lane to keep player engaged across all 5 lanes
      const nextRow = (e.row + 1 + Math.floor(Math.random() * 3)) % ROWS;
      e.row = nextRow;
      e.targetY = this.rowToY(nextRow);

      const skills = e.def.bossSkills || ['lane_volley'];
      const skill = skills[e.skillIndex++ % skills.length];
      this.triggerBossSkill(e, skill);
    }
  }

  triggerBossSkill(boss, skill) {
    const dmgScale = this.getCurrentDmgScale();
    if (skill === 'lane_volley' || skill === 'frost_barrage') {
      const rows = [boss.row, (boss.row + 2) % ROWS];
      for (const r of rows) {
        for (let k = 0; k < 3; k++) {
          this.enemyBullets.push({
            x: boss.x - 36 - k * 24, y: this.rowToY(r), vx: -280, vy: 0,
            dmg: Math.round(42 * dmgScale), color: skill === 'frost_barrage' ? '#38bdf8' : '#ff5c7a',
          });
        }
      }
      AudioFX.playShot('missile');
    } else if (skill === 'orbital_beam' || skill === 'dual_beam') {
      const lanes = skill === 'dual_beam' ? [boss.row, (boss.row + 2) % ROWS] : [boss.row];
      AudioFX.playBossWarning();
      for (const r of lanes) {
        this.telegraphs.push({
          row: r, timer: 1.65, maxTimer: 1.65, label: '⚠️ 首领死光锁定',
          execute: () => {
            if (boss.dead) return;
            this.beams.push({ x1: GRID_LEFT, y1: this.rowToY(r), x2: boss.x - 20, y2: this.rowToY(r), color: '#ff5c7a', width: 26, life: 0.45, maxLife: 0.45 });
            this.screenShake = 8;
            AudioFX.playExplosion(false);
            for (const u of [...this.units]) {
              if (u.row === r) this.damageUnit(u, Math.round(125 * dmgScale));
            }
          },
        });
      }
    } else if (skill === 'summon_pack') {
      const stype = boss.def.summonType || 'c01';
      for (let k = 0; k < 2; k++) {
        const r = (boss.row + k * 2) % ROWS;
        this.spawnEnemy(stype, r, Math.max(GRID_LEFT + CELL_W * 6, boss.x - 28));
      }
      this.spawnFloater(boss.x, boss.y - 52, '📡 召唤增援编队!', '#ffb84d', 14);
    } else if (skill === 'shield_recharge') {
      const add = Math.round((boss.maxShield || boss.maxHp * 0.14) * 0.65);
      boss.shield = Math.min(Math.max(boss.maxShield, add), boss.shield + add);
      this.burstParticles(boss.x, boss.y, '#38bdf8', 18);
      this.spawnFloater(boss.x, boss.y - 52, `🛡 重构护盾 +${add}`, '#38bdf8', 14);
    } else if (skill === 'bio_regen') {
      const heal = Math.round(boss.maxHp * 0.08);
      boss.hp = Math.min(boss.maxHp, boss.hp + heal);
      this.spawnFloater(boss.x, boss.y - 52, `✚ 异种再生 +${heal}`, '#34d399', 14);
    } else if (skill === 'emp_storm') {
      for (const u of this.units) {
        if (Math.abs(u.row - boss.row) <= 1) u.empTimer = Math.max(u.empTimer, 2.2);
      }
      this.spawnFloater(boss.x, boss.y - 52, '⚡ 跨线EMP干扰!', '#60a5fa', 14);
    } else if (skill === 'thunder_strike') {
      // Telegraph 2 highest-value units before striking!
      const targets = [...this.units].sort((a, b) => b.totalInvested - a.totalInvested).slice(0, 2);
      targets.forEach(tgt => {
        this.telegraphs.push({
          row: tgt.row, col: tgt.col, timer: 1.6, maxTimer: 1.6, label: '⚡ 落雷锁定',
          execute: () => {
            if (boss.dead) return;
            const cx = this.colToX(tgt.col), cy = this.rowToY(tgt.row);
            this.beams.push({ x1: cx, y1: 0, x2: cx, y2: cy, color: '#ffe08a', width: 12, life: 0.3, maxLife: 0.3, jagged: true });
            const cur = this.grid[tgt.row]?.[tgt.col];
            if (cur) this.damageUnit(cur, Math.round(145 * dmgScale));
            AudioFX.playShot('lightning');
          },
        });
      });
    }
  }

  updateMowers(dt) {
    for (const m of this.mowers) {
      if (!m.active) continue;
      m.x += 640 * dt;
      for (const e of [...this.enemies]) {
        if (e.dead || e.row !== m.row) continue;
        if (Math.abs(e.x - m.x) <= 44) {
          if (e.def.isBoss) {
            this.damageEnemy(e, Math.round(e.maxHp * 0.30), { ignoreShield: true, color: '#ffe08a', isCrit: true });
            e.x = Math.min(LOGICAL_W - 60, e.x + 220);
            m.active = false;
            m.used = true;
            break;
          } else {
            this.killEnemy(e);
          }
        }
      }
      if (m.x > LOGICAL_W + 60) {
        m.active = false;
        m.used = true;
      }
    }
  }

  updateCrystals(dt) {
    for (let i = this.crystals.length - 1; i >= 0; i--) {
      const c = this.crystals[i];
      if (c.collected) {
        c.collectT += dt * 3.8;
        const t = Math.min(1, c.collectT);
        const ease = 1 - Math.pow(1 - t, 3);
        c.x = c.startX + (85 - c.startX) * ease;
        c.y = c.startY + (22 - c.startY) * ease;
        if (t >= 1) this.crystals.splice(i, 1);
        continue;
      }

      if (c.y < c.targetY) {
        c.x += c.vx * dt;
        c.vy += 180 * dt;
        c.y = Math.min(c.targetY, c.y + c.vy * dt);
      } else {
        c.vx *= 0.85;
      }
      c.x = Math.max(GRID_LEFT + 18, Math.min(LOGICAL_W - 24, c.x));
      c.life -= dt;
      c.autoDelay -= dt;

      // Auto-Magnet ergonomics toggle: gently sweeps settled crystals automatically!
      if (this.autoMagnet && c.autoDelay <= 0 && c.y >= c.targetY - 2) {
        this.collectCrystal(c);
        continue;
      }
      if (c.life <= 0) this.crystals.splice(i, 1);
    }
  }

  updateEffects(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.beams.length - 1; i >= 0; i--) {
      this.beams[i].life -= dt;
      if (this.beams[i].life <= 0) this.beams.splice(i, 1);
    }
    for (let i = this.muzzleFlashes.length - 1; i >= 0; i--) {
      this.muzzleFlashes[i].life -= dt;
      if (this.muzzleFlashes[i].life <= 0) this.muzzleFlashes.splice(i, 1);
    }
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      this.explosions[i].life -= dt;
      if (this.explosions[i].life <= 0) this.explosions.splice(i, 1);
    }
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.y -= 28 * dt; f.life -= dt;
      if (f.life <= 0) this.floaters.splice(i, 1);
    }
  }

  burstParticles(x, y, color, count = 10) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 140;
      this.particles.push({
        x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
        r: 2 + Math.random() * 3, color, life: 0.25 + Math.random() * 0.28, maxLife: 0.53,
      });
    }
  }

  spawnFloater(x, y, text, color = '#ffe08a', size = 13) {
    if (this.floaters.length > 48) this.floaters.shift();
    this.floaters.push({ x, y, text, color, size, life: 0.9, maxLife: 0.9 });
  }

  showBanner(text, tone = 'purple', duration = 2.0) {
    this.bannerText = text;
    this.bannerTone = tone;
    this.bannerTimer = duration;
  }

  finishBattle(won) {
    if (this.ended) return;
    this.ended = true;
    this.running = false;
    if (this.rafId) { cancelAnimationFrame(this.rafId); this.rafId = null; }

    Platform.profile.totalBattles = (Platform.profile.totalBattles || 0) + 1;
    const mowersLeft = this.mowers.filter(m => !m.used && !m.active).length;
    const deployedValue = this.units.reduce((sum, u) => sum + (u.totalInvested || 0), 0);
    const stars = won ? (mowersLeft === 5 ? 3 : mowersLeft >= 4 ? 2 : 1) : 0;

    if (won) AudioFX.playVictory();
    else AudioFX.playDefeat();
    AudioFX.stopBgm();

    if (this.mode === 'endless') {
      Platform.clearEndlessCheckpoint();
    }

    // Compute real Battle MVP unit (prioritize true combat carry by damage+kills; fallback to eco only if 0 dmg!)
    const statList = Object.values(this.unitStats);
    const totalDmg = statList.reduce((s, r) => s + r.dmg, 0);
    statList.sort((a, b) => totalDmg > 0
      ? (b.dmg + b.kills * 40) - (a.dmg + a.kills * 40)
      : b.eco - a.eco
    );
    const topRec = statList[0] || null;
    const mvp = topRec && UNIT_MAP[topRec.id] ? {
      id: topRec.id,
      name: UNIT_MAP[topRec.id].name,
      sprite: UNIT_MAP[topRec.id].sprite,
      dmg: Math.round(topRec.dmg),
      eco: Math.round(topRec.eco),
      kills: topRec.kills,
      sharePct: totalDmg > 0 ? Math.min(99, Math.round((topRec.dmg / totalDmg) * 100)) : 0,
    } : null;

    const result = {
      mode: this.mode,
      won,
      stars,
      stage: this.stage,
      wavesCleared: this.mode === 'endless'
        ? Math.max(0, this.endlessWaveNum - 1)
        : (won ? this.stage.totalWaves : Math.max(0, this.currentWaveIdx)),
      totalWaves: this.mode === 'endless' ? this.endlessWaveNum : this.stage.totalWaves,
      mowersLeft,
      clearSeconds: this.elapsedTime,
      kills: this.kills,
      unitsLost: this.unitsLost,
      remainingEnergy: Math.round(this.energy),
      deployedValue,
      bossDmgRatio: this.bossInitialHp > 0 ? Math.min(1, this.bossDamageDealt / this.bossInitialHp) : 0,
      mvp,
      maxCombo: this.maxCombo,
      synergiesCount: this.announcedSynergies.size,
    };
    this.cb.onBattleEnd?.(result);
  }

  getHudSnapshot() {
    const totalW = this.mode === 'endless' ? Math.max(5, this.endlessWaveNum) : (this.stage?.totalWaves || 1);
    const curW = this.mode === 'endless' ? this.endlessWaveNum : (this.currentWaveIdx + 1);
    const boss = this.enemies.find(e => e.def.isBoss);
    const shortTitle = this.mode === 'endless'
      ? `无尽防线 · ${this.pickedPerks.length}强化`
      : this.mode === 'daily'
        ? `每日挑战 · ${(this.stage?.dateStr || '').slice(5)}`
        : `第 ${this.stage?.stageNum || 1} 关`;
    return {
      mode: this.mode,
      title: shortTitle,
      fullTitle: this.mode === 'endless' ? `无尽星海 · 第 ${this.endlessWaveNum} 波` : (this.stage?.title || ''),
      mutatorTip: this.stage?.mutator ? `今日词条【${this.stage.mutator.icon} ${this.stage.mutator.name}】：${this.stage.mutator.desc}` : '',
      energy: Math.floor(this.energy),
      overdrive: Math.floor(this.overdrive),
      overdriveActive: this.overdriveTimer > 0,
      overdriveTimer: this.overdriveTimer,
      curWave: curW,
      totalWaves: totalW,
      waveProgress: this.mode === 'endless'
        ? ((this.endlessWaveNum - 1) % 5 + 1) / 5
        : Math.min(1, curW / totalW),
      deck: this.deck.map((id, idx) => {
        const u = UNIT_MAP[id];
        const cost = this.getUnitCost(u);
        const maxCd = this.getUnitCooldown(u);
        return {
          idx, id, unit: u, cost,
          cd: this.cardCooldowns[idx] || 0,
          maxCd,
          affordable: this.energy >= cost,
          selected: this.selectedCardIdx === idx,
        };
      }),
      shovelMode: this.shovelMode,
      paused: this.paused,
      gameSpeed: this.gameSpeed,
      autoMagnet: this.autoMagnet,
      canEarlyCall: this.canCallWaveEarly(),
      mowersLeft: this.mowers.filter(m => !m.used).length,
      kills: this.kills,
      activeSynergies: this.activeSynergies.map(id => SYNERGY_DEFS[id]).filter(Boolean),
      crateCritTimer: this.crateCritTimer,
      activeTechCount: this.activeTechCount,
      boss: boss ? {
        name: boss.def.name,
        hp: Math.max(0, Math.round(boss.hp)),
        maxHp: boss.maxHp,
        shield: Math.max(0, Math.round(boss.shield)),
        maxShield: boss.maxShield || 0,
        armor: Math.max(0, Math.round(boss.armor)),
        maxArmor: boss.maxArmor || 0,
        enraged: boss.enraged,
      } : null,
    };
  }

  // ==================== 60FPS CANVAS RENDERING (HCI 90/10 DARK ARCADE VISUALS) ====================
  render() {
    const ctx = this.ctx;
    ctx.save();
    if (this.screenShake > 0.3) {
      ctx.translate((Math.random() - 0.5) * this.screenShake, (Math.random() - 0.5) * this.screenShake);
    }

    // 1. Deep space backdrop (#11131c + darkened Thunder Fighter space map)
    ctx.fillStyle = '#11131c';
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
    const bgImg = this.stage?.map ? Sprites.get(this.stage.map) : null;
    if (bgImg) {
      ctx.globalAlpha = 0.62;
      ctx.drawImage(bgImg, 0, 0, LOGICAL_W, LOGICAL_H);
      ctx.globalAlpha = 1;
    }
    // Subtle twin cosmic nebula atmosphere + radial vignette for strong figure-ground contrast
    const leftNeb = ctx.createRadialGradient(GRID_LEFT + 60, LOGICAL_H * 0.5, 20, GRID_LEFT + 60, LOGICAL_H * 0.5, 420);
    leftNeb.addColorStop(0, 'rgba(99, 102, 241, 0.16)');
    leftNeb.addColorStop(1, 'rgba(11, 13, 22, 0)');
    ctx.fillStyle = leftNeb;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    const rightNeb = ctx.createRadialGradient(LOGICAL_W - 40, LOGICAL_H * 0.5, 20, LOGICAL_W - 40, LOGICAL_H * 0.5, 380);
    rightNeb.addColorStop(0, 'rgba(255, 76, 118, 0.18)');
    rightNeb.addColorStop(1, 'rgba(11, 13, 22, 0)');
    ctx.fillStyle = rightNeb;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    const vig = ctx.createRadialGradient(LOGICAL_W * 0.5, LOGICAL_H * 0.5, 200, LOGICAL_W * 0.5, LOGICAL_H * 0.5, 660);
    vig.addColorStop(0, 'rgba(17,19,28,0.06)');
    vig.addColorStop(1, 'rgba(9,11,18,0.58)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // 3-layer twinkling drifting stars (stretch into glowing warp lines during Overdrive!)
    const inOd = this.overdriveTimer > 0;
    for (const st of this.stars) {
      const tw = 0.72 + 0.28 * Math.sin(this.elapsedTime * 2.5 + (st.tw || 0));
      ctx.globalAlpha = inOd ? Math.min(1, st.a * 1.35) : (st.a * tw);
      ctx.fillStyle = inOd ? (st.r > 1.3 ? '#ffe08a' : '#dbe6ff') : (st.col || '#dbe6ff');
      if (inOd) {
        ctx.fillRect(st.x, st.y, st.r * 9 + 10, Math.max(1.2, st.r * 0.9));
      } else {
        ctx.fillRect(st.x, st.y, st.r, st.r);
      }
    }
    ctx.globalAlpha = 1;

    // Overdrive Golden Hyper-Atmosphere Edge Glow & Kinetic Speed Streaks!
    if (inOd) {
      const pulse = 0.55 + 0.45 * Math.sin(this.elapsedTime * 16);
      ctx.save();
      const topGlow = ctx.createLinearGradient(0, 0, 0, 88);
      topGlow.addColorStop(0, `rgba(255, 214, 102, ${0.22 + pulse * 0.14})`);
      topGlow.addColorStop(1, 'rgba(255, 214, 102, 0)');
      ctx.fillStyle = topGlow;
      ctx.fillRect(0, 0, LOGICAL_W, 88);

      const botGlow = ctx.createLinearGradient(0, LOGICAL_H, 0, LOGICAL_H - 88);
      botGlow.addColorStop(0, `rgba(255, 214, 102, ${0.22 + pulse * 0.14})`);
      botGlow.addColorStop(1, 'rgba(255, 214, 102, 0)');
      ctx.fillStyle = botGlow;
      ctx.fillRect(0, LOGICAL_H - 88, LOGICAL_W, 88);

      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(255, 224, 138, ${0.28 + pulse * 0.22})`;
      ctx.lineWidth = 2;
      for (let k = 0; k < 14; k++) {
        const sx = LOGICAL_W - (((this.elapsedTime * (780 + (k % 5) * 140) + k * 197) % (LOGICAL_W + 220)) - 110);
        const sy = (k % 2 === 0 ? 14 + (k * 9) % 52 : LOGICAL_H - 16 - (k * 11) % 52);
        const slen = 65 + (k % 4) * 32;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + slen, sy);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. 5x9 Tactical Hangar Grid (Gestalt alternating lane depth + clean boundary)
    this.renderGrid(ctx);

    // 3. Boss Telegraph Warning Corridors (Norman Evaluation Signifier!)
    this.renderTelegraphs(ctx);

    // 4. Holographic Placement / Shovel Preview (Norman Execution Signifier!)
    this.renderPlacementGhost(ctx);

    // 5. Left Defense Line & 5 Emergency Lane Interceptors
    this.renderMowers(ctx);

    // 6. Deployed Fighters & Mars Titans
    this.renderUnits(ctx);

    // 7. Enemies & Bosses
    this.renderEnemies(ctx);

    // 8. Beams, Projectiles & Enemy Bullets
    this.renderBeamsAndProjectiles(ctx);

    // 9. Energy Crystals & Tactical Mystery Supply Crates
    this.renderCrystals(ctx);
    this.renderCrates(ctx);

    // 10. Muzzle Flashes, Multi-Layer Explosions, Particles & Floating Combat Text
    this.renderCombatJuice(ctx);
    this.renderParticlesAndFloaters(ctx);

    // 11. Arcade Kill-Streak Combo Badge, Iconic PvZ Huge-Wave Alert, Boss Intro Spotlight & Center Wave Banner
    if (this.comboCount >= 3) this.renderComboBadge(ctx);
    if (this.hugeWaveAlert) this.renderHugeWaveAlert(ctx);
    else if (this.bossIntro) this.renderBossIntro(ctx);
    else if (this.bannerTimer > 0 && this.bannerText) this.renderBanner(ctx);

    ctx.restore();
  }

  renderGrid(ctx) {
    const t = this.elapsedTime;
    // Left Quantum Defense Shield Barrier (glowing energy strip!)
    const wallGrad = ctx.createLinearGradient(GRID_LEFT - 72, GRID_TOP, GRID_LEFT - 2, GRID_TOP);
    wallGrad.addColorStop(0, 'rgba(56, 189, 248, 0.03)');
    wallGrad.addColorStop(1, 'rgba(183, 167, 255, 0.14)');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(GRID_LEFT - 72, GRID_TOP, 68, GRID_H);

    const lineGrad = ctx.createLinearGradient(0, GRID_TOP, 0, GRID_TOP + GRID_H);
    lineGrad.addColorStop(0, 'rgba(56, 189, 248, 0.25)');
    lineGrad.addColorStop(0.5, 'rgba(183, 167, 255, 0.78)');
    lineGrad.addColorStop(1, 'rgba(56, 189, 248, 0.25)');
    ctx.strokeStyle = lineGrad;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(GRID_LEFT - 4, GRID_TOP);
    ctx.lineTo(GRID_LEFT - 4, GRID_TOP + GRID_H);
    ctx.stroke();

    // Detect per-lane breach urgency (enemy near Col 0..1!)
    const laneDanger = [0, 0, 0, 0, 0];
    for (const e of this.enemies) {
      if (!e.dead && e.x < GRID_LEFT + CELL_W * 2.2) {
        const urgency = 1 - Math.max(0, (e.x - GRID_LEFT) / (CELL_W * 2.2));
        laneDanger[e.row] = Math.max(laneDanger[e.row], urgency);
      }
    }

    for (let r = 0; r < ROWS; r++) {
      const y = GRID_TOP + r * CELL_H;
      // Sleek alternating space deck lanes fading gracefully left->right
      const laneGrad = ctx.createLinearGradient(GRID_LEFT, y, GRID_LEFT + GRID_W, y);
      laneGrad.addColorStop(0, r % 2 === 0 ? 'rgba(30, 35, 56, 0.42)' : 'rgba(18, 21, 34, 0.28)');
      laneGrad.addColorStop(0.72, r % 2 === 0 ? 'rgba(24, 28, 46, 0.30)' : 'rgba(15, 18, 30, 0.18)');
      laneGrad.addColorStop(1, 'rgba(255, 92, 122, 0.08)');
      ctx.fillStyle = laneGrad;
      ctx.fillRect(GRID_LEFT, y, GRID_W, CELL_H);

      // Crisis lane alert pulse when enemy approaches defense line!
      if (laneDanger[r] > 0.05) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 14);
        const dangerGrad = ctx.createLinearGradient(GRID_LEFT - 68, y, GRID_LEFT + CELL_W * 2.4, y);
        dangerGrad.addColorStop(0, `rgba(255, 76, 110, ${(0.28 + pulse * 0.25) * laneDanger[r]})`);
        dangerGrad.addColorStop(1, 'rgba(255, 76, 110, 0)');
        ctx.fillStyle = dangerGrad;
        ctx.fillRect(GRID_LEFT - 68, y + 1, CELL_W * 2.4 + 68, CELL_H - 2);
      }

      // Subtle lane index signifier on left
      ctx.fillStyle = laneDanger[r] > 0.1 ? '#ff7c98' : 'rgba(183, 167, 255, 0.36)';
      ctx.font = '700 11px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`L${r + 1}`, GRID_LEFT - 82, y + CELL_H / 2 + 4);

      // Subtle holographic tile sheen + corner crosshair ticks (replaces rigid spreadsheet grid!)
      for (let c = 0; c < COLS; c++) {
        const x = GRID_LEFT + c * CELL_W;
        const checker = (r + c) % 2 === 0;
        ctx.fillStyle = checker ? 'rgba(183, 167, 255, 0.038)' : 'rgba(255, 255, 255, 0.008)';
        ctx.fillRect(x + 2, y + 2, CELL_W - 4, CELL_H - 4);
      }
      // Subtle horizontal lane rail divider
      ctx.strokeStyle = 'rgba(183, 167, 255, 0.10)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(GRID_LEFT, y);
      ctx.lineTo(GRID_LEFT + GRID_W, y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(183, 167, 255, 0.10)';
    ctx.beginPath();
    ctx.moveTo(GRID_LEFT, GRID_TOP + GRID_H);
    ctx.lineTo(GRID_LEFT + GRID_W, GRID_TOP + GRID_H);
    ctx.stroke();

    // Glowing holographic crosshair dots at tile intersections (high-craft sci-fi tactical board!)
    ctx.strokeStyle = 'rgba(183, 167, 255, 0.22)';
    ctx.lineWidth = 1;
    for (let r = 0; r <= ROWS; r++) {
      const py = GRID_TOP + r * CELL_H;
      for (let c = 0; c <= COLS; c++) {
        const px = GRID_LEFT + c * CELL_W;
        ctx.beginPath();
        ctx.moveTo(px - 3, py); ctx.lineTo(px + 3, py);
        ctx.moveTo(px, py - 3); ctx.lineTo(px, py + 3);
        ctx.stroke();
      }
    }

    // Non-blocking Spatial Onboarding Beacon on Stage 1 (vanishes as soon as 1 eco + 1 fighter deployed!)
    if (this.mode === 'campaign' && this.stage?.stageNum === 1 && !this.ended) {
      const hasEco = this.units.some(u => u.def.produceAmount);
      const hasCombat = this.units.some(u => !u.def.produceAmount && !u.def.isInstant);
      const guideTarget = !hasEco
        ? { r: 2, c: 0, text: '① 先部署「产矿机」', col: '#ffe08a' }
        : (!hasCombat ? { r: 2, c: 2, text: '② 部署主战机迎敌', col: '#38bdf8' } : null);
      if (guideTarget && !this.grid[guideTarget.r][guideTarget.c]) {
        const gx = GRID_LEFT + guideTarget.c * CELL_W;
        const gy = GRID_TOP + guideTarget.r * CELL_H;
        const pulse = 0.55 + 0.45 * Math.sin(t * 7);
        ctx.save();
        ctx.fillStyle = guideTarget.col === '#ffe08a'
          ? `rgba(255, 224, 138, ${0.10 + pulse * 0.14})`
          : `rgba(56, 189, 248, ${0.10 + pulse * 0.14})`;
        ctx.fillRect(gx + 3, gy + 3, CELL_W - 6, CELL_H - 6);
        ctx.strokeStyle = guideTarget.col;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(gx + 3, gy + 3, CELL_W - 6, CELL_H - 6);
        ctx.setLineDash([]);
        ctx.font = '800 11px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#0d101b';
        ctx.fillRect(gx - 14, gy - 20, CELL_W + 28, 17);
        ctx.fillStyle = guideTarget.col;
        ctx.fillText(guideTarget.text, gx + CELL_W / 2, gy - 8);
        ctx.restore();
      }
    }

    // Highlight hacker aura zones subtly
    for (const u of this.units) {
      if (u.def.auraRateBonus) {
        const x0 = GRID_LEFT + Math.max(0, u.col - 1) * CELL_W;
        const y0 = GRID_TOP + Math.max(0, u.row - 1) * CELL_H;
        const w = (Math.min(COLS - 1, u.col + 1) - Math.max(0, u.col - 1) + 1) * CELL_W;
        const h = (Math.min(ROWS - 1, u.row + 1) - Math.max(0, u.row - 1) + 1) * CELL_H;
        ctx.fillStyle = 'rgba(52, 211, 153, 0.08)';
        ctx.fillRect(x0, y0, w, h);
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.35)';
        ctx.strokeRect(x0 + 1, y0 + 1, w - 2, h - 2);
      }
    }
  }

  renderTelegraphs(ctx) {
    for (const tg of this.telegraphs) {
      const pulse = 0.5 + 0.5 * Math.sin(this.elapsedTime * 18);
      if (tg.col !== undefined) {
        const x = GRID_LEFT + tg.col * CELL_W;
        const y = GRID_TOP + tg.row * CELL_H;
        ctx.fillStyle = `rgba(255, 92, 122, ${0.18 + pulse * 0.22})`;
        ctx.fillRect(x, y, CELL_W, CELL_H);
        ctx.strokeStyle = '#ffe08a';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 2, y + 2, CELL_W - 4, CELL_H - 4);
      } else {
        const y = GRID_TOP + tg.row * CELL_H;
        ctx.fillStyle = `rgba(255, 92, 122, ${0.14 + pulse * 0.16})`;
        ctx.fillRect(GRID_LEFT, y, GRID_W, CELL_H);
        ctx.strokeStyle = `rgba(255, 224, 138, ${0.45 + pulse * 0.4})`;
        ctx.lineWidth = 2;
        ctx.strokeRect(GRID_LEFT, y + 2, GRID_W, CELL_H - 4);
        ctx.fillStyle = '#ffe08a';
        ctx.font = '700 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${tg.label} (${tg.timer.toFixed(1)}s)`, GRID_LEFT + GRID_W * 0.45, y + CELL_H / 2 + 5);
      }
    }
  }

  renderPlacementGhost(ctx) {
    if (!this.hoverCell) return;
    const { r, c } = this.hoverCell;
    const x = GRID_LEFT + c * CELL_W;
    const y = GRID_TOP + r * CELL_H;

    if (this.shovelMode) {
      const hasUnit = Boolean(this.grid[r][c]);
      ctx.fillStyle = hasUnit ? 'rgba(255, 92, 122, 0.28)' : 'rgba(255,255,255,0.06)';
      ctx.fillRect(x, y, CELL_W, CELL_H);
      ctx.strokeStyle = hasUnit ? '#ff5c7a' : 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 2, y + 2, CELL_W - 4, CELL_H - 4);
      if (hasUnit) {
        const ref = Math.round(this.grid[r][c].totalInvested * 0.5);
        ctx.fillStyle = '#ffe08a';
        ctx.font = '700 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`回收 +${ref}`, x + CELL_W / 2, y + 18);
      }
      return;
    }

    if (this.selectedCardIdx < 0) {
      // Subtle hover outline for spatial responsiveness
      ctx.strokeStyle = 'rgba(183, 167, 255, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 1, y + 1, CELL_W - 2, CELL_H - 2);
      return;
    }

    const def = UNIT_MAP[this.deck[this.selectedCardIdx]];
    if (!def) return;
    const valid = def.isInstant || !this.grid[r][c];
    const cx = x + CELL_W / 2, cy = y + CELL_H / 2;

    // Show tactical range / splash / aura preview!
    if (valid) {
      if (def.isInstant || def.auraRadius || def.healRadius) {
        const rad = (def.splashRadius || def.auraRadius || def.healRadius) * CELL_W;
        ctx.fillStyle = def.isInstant ? 'rgba(255, 224, 138, 0.14)' : 'rgba(52, 211, 153, 0.13)';
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = def.isInstant ? '#ffe08a' : '#34d399';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        // Multi-lane or single-lane firing corridor feedforward preview (Norman Signifier)
        const rangeW = Math.min(LOGICAL_W - cx, (def.range || 9) * CELL_W);
        const multiLane = def.attackType === 'tri_lane' || def.attackType === 'm06_barrage' || def.attackType === 'm08_homing';
        const lanesToDraw = multiLane
          ? [r - 1, r, r + 1].filter(lr => lr >= 0 && lr < ROWS)
          : [r];
        for (const lr of lanesToDraw) {
          const ly = GRID_TOP + lr * CELL_H;
          ctx.fillStyle = lr === r ? 'rgba(183, 167, 255, 0.11)' : 'rgba(183, 167, 255, 0.065)';
          ctx.fillRect(cx, ly + 12, rangeW, CELL_H - 24);
          ctx.strokeStyle = lr === r ? 'rgba(255, 224, 138, 0.36)' : 'rgba(183, 167, 255, 0.24)';
          ctx.lineWidth = 1.2;
          ctx.setLineDash([7, 6]);
          ctx.beginPath();
          ctx.moveTo(cx + 16, ly + CELL_H / 2);
          ctx.lineTo(cx + rangeW - 8, ly + CELL_H / 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }

    ctx.fillStyle = valid ? 'rgba(183, 167, 255, 0.20)' : 'rgba(255, 92, 122, 0.25)';
    ctx.fillRect(x, y, CELL_W, CELL_H);
    ctx.strokeStyle = valid ? (def.isTitan ? '#ffe08a' : '#b7a7ff') : '#ff5c7a';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 2, y + 2, CELL_W - 4, CELL_H - 4);

    // Draw translucent hologram of the unit
    const img = Sprites.get(def.sprite);
    if (img) {
      ctx.save();
      ctx.globalAlpha = 0.65;
      ctx.translate(cx, cy);
      if (!def.isTitan) ctx.rotate(Math.PI / 2);
      const sz = def.isTitan ? 74 : 62;
      this.drawAspect(ctx, img, sz);
      ctx.restore();
    }
  }

  renderMowers(ctx) {
    const p01 = Sprites.get('./assets/fighters/p01.png');
    for (const m of this.mowers) {
      if (m.used) continue;
      const y = this.rowToY(m.row);
      ctx.save();
      ctx.translate(m.x, y);
      // Sleek orbital interceptor glow
      ctx.fillStyle = m.active ? 'rgba(255, 224, 138, 0.45)' : 'rgba(183, 167, 255, 0.22)';
      ctx.beginPath();
      ctx.arc(0, 0, m.active ? 26 : 19, 0, Math.PI * 2);
      ctx.fill();
      if (p01) {
        ctx.rotate(Math.PI / 2);
        this.drawAspect(ctx, p01, 42);
      } else {
        ctx.fillStyle = '#ffe08a';
        ctx.beginPath();
        ctx.moveTo(16, 0); ctx.lineTo(-12, -11); ctx.lineTo(-12, 11); ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  renderUnits(ctx) {
    const t = this.elapsedTime;
    for (const u of this.units) {
      const def = u.def;
      const bob = Math.sin(t * 3.4 + u.uid) * 2.2;
      const ux = u.x - u.recoil;
      const uy = u.y + bob;

      ctx.save();
      ctx.translate(ux, uy);
      ctx.scale(u.spawnScale, u.spawnScale);

      // Selected ring
      if (this.selectedUnit === u) {
        ctx.strokeStyle = '#ffe08a';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, 38, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Holographic base pad (scales with tier: Lv.1 violet -> Lv.2 gold -> Lv.3 radiant dual ring!)
      const padColor = u.level === 3
        ? 'rgba(255, 224, 138, 0.55)'
        : u.level === 2
          ? 'rgba(255, 224, 138, 0.30)'
          : def.isTitan
            ? 'rgba(255, 224, 138, 0.28)'
            : 'rgba(183, 167, 255, 0.24)';
      ctx.save();
      ctx.translate(0, 16);
      ctx.scale(1, 0.38);
      ctx.strokeStyle = padColor;
      ctx.lineWidth = u.level >= 2 ? 2 : 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, def.isTitan ? 33 : 27, 0, Math.PI * 2);
      ctx.fillStyle = def.isTitan ? 'rgba(255, 224, 138, 0.11)' : 'rgba(183, 167, 255, 0.08)';
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Aircraft twin ion thruster plumes OR Mars Titan radiant starlight halo!
      if (!def.isTitan) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const fl = 14 + Math.sin(t * 32 + u.uid) * 3;
        for (const oy of [-5, 5]) {
          const tg = ctx.createLinearGradient(-16, oy, -16 - fl, oy);
          tg.addColorStop(0, this.overdriveTimer > 0 ? 'rgba(255,224,138,0.85)' : 'rgba(125,211,252,0.72)');
          tg.addColorStop(1, 'rgba(99,102,241,0)');
          ctx.fillStyle = tg;
          ctx.beginPath();
          ctx.moveTo(-16, oy - 2.5);
          ctx.lineTo(-16 - fl, oy);
          ctx.lineTo(-16, oy + 2.5);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      } else {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const rg = ctx.createRadialGradient(0, 0, 4, 0, 0, 38);
        rg.addColorStop(0, 'rgba(255, 224, 138, 0.20)');
        rg.addColorStop(1, 'rgba(183, 167, 255, 0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(0, 0, 38, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (this.overdriveTimer > 0 || u.level === 3) {
        ctx.strokeStyle = this.overdriveTimer > 0 ? '#ffe08a' : 'rgba(255, 224, 138, 0.65)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 32 + Math.sin(t * 8 + u.uid) * 2, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Draw authentic fighter (rotated +90° to face right) or full-body Mars Titan!
      const img = Sprites.get(def.sprite);
      if (img) {
        ctx.save();
        if (!def.isTitan) ctx.rotate(Math.PI / 2);
        const sz = def.isTitan ? 76 : 64;
        this.drawAspect(ctx, img, sz);
        if (u.hitFlash > 0) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 0.55;
          this.drawAspect(ctx, img, sz);
        }
        ctx.restore();
      } else {
        ctx.fillStyle = def.color;
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.fill();
      }

      // EMP jammed signifier
      if (u.empTimer > 0) {
        ctx.strokeStyle = '#60a5fa';
        ctx.lineWidth = 2;
        ctx.strokeRect(-26, -26, 52, 52);
        ctx.fillStyle = '#93c5fd';
        ctx.font = '700 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('⚡EMP', 0, -28);
      }

      // Overclock stars (Lv.2 / Lv.3)
      if (u.level > 1) {
        ctx.fillStyle = '#ffe08a';
        ctx.font = '700 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('★'.repeat(u.level), 0, -30);
      }

      // Overclock-Ready subtle breathing golden chevron (instant affordability signifier!)
      const ocCost = this.getOverclockCost(u);
      if (ocCost !== null && this.energy >= ocCost) {
        const upBob = Math.sin(t * 6 + u.uid) * 2.2;
        ctx.save();
        ctx.translate(27, -25 + upBob);
        ctx.fillStyle = 'rgba(22, 18, 12, 0.85)';
        ctx.strokeStyle = '#ffe08a';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(0, 0, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffe08a';
        ctx.font = '900 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('▲', 0, 0.5);
        ctx.restore();
      }

      // Aura buffed icon
      if (u.isAuraBuffed) {
        ctx.fillStyle = '#34d399';
        ctx.font = '700 10px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('⚡', -34, -22);
      }

      // Compact HP bar (only when damaged or tank unit)
      if (u.hp < u.maxHp || def.hp >= 2000) {
        const bw = 54, bh = 5;
        const ratio = Math.max(0, u.hp / u.maxHp);
        ctx.fillStyle = 'rgba(10,12,20,0.85)';
        ctx.fillRect(-bw / 2, 28, bw, bh);
        ctx.fillStyle = ratio > 0.5 ? '#34d399' : ratio > 0.25 ? '#ffe08a' : '#ff5c7a';
        ctx.fillRect(-bw / 2, 28, bw * ratio, bh);
      }

      ctx.restore();
    }

    // Draw glowing Vanguard Link synergy tethers between Tank & ally right behind it!
    if (this.vanguardLinks.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const lk of this.vanguardLinks) {
        const g = ctx.createLinearGradient(lk.ally.x, lk.ally.y, lk.tank.x, lk.tank.y);
        g.addColorStop(0, 'rgba(56, 189, 248, 0.55)');
        g.addColorStop(0.5, 'rgba(52, 211, 153, 0.78)');
        g.addColorStop(1, 'rgba(255, 224, 138, 0.55)');
        ctx.strokeStyle = g;
        ctx.lineWidth = 2.4;
        ctx.setLineDash([6, 4]);
        ctx.lineDashOffset = -t * 36;
        ctx.beginPath();
        ctx.moveTo(lk.ally.x + 14, lk.ally.y);
        ctx.lineTo(lk.tank.x - 14, lk.tank.y);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  renderEnemies(ctx) {
    const t = this.elapsedTime;
    for (const e of this.enemies) {
      if (e.dead) continue;
      ctx.save();
      ctx.translate(e.x, e.y + Math.sin(t * 4 + e.uid) * 1.8);
      if (e.phaseInvuln > 0) ctx.globalAlpha = 0.55;

      // Enraged Boss pulsing fiery aura!
      if (e.def.isBoss && e.enraged) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const pr = e.def.size * 0.54 + Math.sin(t * 12) * 6;
        const eg = ctx.createRadialGradient(0, 0, pr * 0.4, 0, 0, pr * 1.15);
        eg.addColorStop(0, 'rgba(255, 76, 110, 0.05)');
        eg.addColorStop(0.7, 'rgba(255, 92, 122, 0.36)');
        eg.addColorStop(1, 'rgba(255, 196, 80, 0)');
        ctx.fillStyle = eg;
        ctx.beginPath();
        ctx.arc(0, 0, pr * 1.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 118, 128, 0.75)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, pr, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Enemy crimson thruster indicator (Figure-Ground separation!)
      if (!e.def.noRotate) {
        ctx.fillStyle = e.def.isBoss ? 'rgba(255, 92, 122, 0.32)' : 'rgba(255, 92, 122, 0.20)';
        ctx.beginPath();
        ctx.ellipse(e.def.size * 0.35, 0, 12, e.def.isBoss ? 18 : 8, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw authentic Lucid-composited Enemy / Boss sprite (rotated +90° to face LEFT!)
      const img = Sprites.get(e.def.sprite);
      if (img) {
        ctx.save();
        if (e.def.noRotate) {
          ctx.rotate(t * (e.def.id === 'yunshi' ? -2.2 : 1.5));
        } else {
          ctx.rotate(Math.PI / 2);
        }
        this.drawAspect(ctx, img, e.def.size);
        if (e.hitFlash > 0) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 0.6;
          this.drawAspect(ctx, img, e.def.size);
        }
        ctx.restore();
      } else {
        ctx.fillStyle = '#ff5c7a';
        ctx.beginPath();
        ctx.arc(0, 0, e.def.size * 0.35, 0, Math.PI * 2);
        ctx.fill();
      }

      // Front directional energy shield visual (Double coding for b04 / bosses!)
      if (e.shield > 0) {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(-6, 0, e.def.size * 0.45, Math.PI * 0.65, Math.PI * 1.35);
        ctx.stroke();
      }

      // Colorblind-safe status icons (Frost / Burn / Vuln / Stun)
      const icons = [];
      if (e.stunTimer > 0) icons.push({ txt: '❄定', col: '#7dd3fc' });
      else if (e.slowTimer > 0) icons.push({ txt: '❄', col: '#38bdf8' });
      if (e.burnTimer > 0) icons.push({ txt: '🔥', col: '#fb923c' });
      if (e.vulnTimer > 0) icons.push({ txt: '◈', col: '#e879f9' });
      if (icons.length) {
        ctx.font = '700 12px sans-serif';
        ctx.textAlign = 'center';
        icons.forEach((ic, idx) => {
          ctx.fillStyle = ic.col;
          ctx.fillText(ic.txt, (idx - (icons.length - 1) / 2) * 16, -e.def.size * 0.45 - 8);
        });
      }

      // Segmented HP / Armor / Shield Bar (non-boss; bosses also have big top HUD bar!)
      const bw = e.def.isBoss ? 92 : e.def.isElite ? 68 : 46;
      const bh = e.def.isBoss ? 7 : 5;
      const by = -e.def.size * 0.46;
      ctx.fillStyle = 'rgba(10,12,20,0.88)';
      ctx.fillRect(-bw / 2, by, bw, bh);
      ctx.fillStyle = '#ff5c7a';
      ctx.fillRect(-bw / 2, by, bw * Math.max(0, e.hp / e.maxHp), bh);
      if (e.armor > 0 && e.maxArmor > 0) {
        ctx.fillStyle = '#ffe08a';
        ctx.fillRect(-bw / 2, by - 3, bw * Math.max(0, e.armor / e.maxArmor), 2.5);
      }
      if (e.shield > 0 && e.maxShield > 0) {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(-bw / 2, by - 6, bw * Math.max(0, e.shield / e.maxShield), 2.5);
      }

      ctx.restore();
    }
  }

  renderBeamsAndProjectiles(ctx) {
    // Beams, Textured Clover Lasers, Plasma Orbs & AoE Rings
    for (const b of this.beams) {
      const a = Math.max(0, b.life / b.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      if (b.type === 'sprite_orb') {
        const orbImg = b.sprite ? Sprites.get(b.sprite) : null;
        const sc = 0.65 + 0.55 * (1 - a);
        ctx.translate(b.x, b.y);
        ctx.rotate((1 - a) * 3.2);
        ctx.globalCompositeOperation = 'lighter';
        if (orbImg) {
          this.drawAspect(ctx, orbImg, b.radius * 2 * sc);
        } else {
          ctx.strokeStyle = b.color;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(0, 0, b.radius * sc, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (b.type === 'ring') {
        const curR = b.radius * (0.45 + 0.55 * (1 - a));
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 4 * a + 1;
        ctx.beginPath();
        ctx.arc(b.x, b.y, curR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = b.color;
        ctx.globalAlpha = a * 0.16;
        ctx.fill();
      } else if (b.type === 'slash') {
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 6 * a;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius * 0.55, -0.8, 0.8);
        ctx.stroke();
      } else if (b.jagged) {
        ctx.strokeStyle = b.color;
        ctx.lineWidth = b.width;
        ctx.beginPath();
        ctx.moveTo(b.x1, b.y1);
        const steps = 6;
        for (let s = 1; s < steps; s++) {
          const frac = s / steps;
          ctx.lineTo(
            b.x1 + (b.x2 - b.x1) * frac + (Math.random() - 0.5) * 14,
            b.y1 + (b.y2 - b.y1) * frac + (Math.random() - 0.5) * 14
          );
        }
        ctx.lineTo(b.x2, b.y2);
        ctx.stroke();
      } else {
        const dx = b.x2 - b.x1, dy = b.y2 - b.y1;
        const len = Math.hypot(dx, dy);
        const ang = Math.atan2(dy, dx);
        const bImg = b.sprite ? Sprites.get(b.sprite) : null;
        if (bImg && len > 8) {
          // Draw authentic Clover vertical beam sprite rotated along beam vector!
          ctx.translate(b.x1, b.y1);
          ctx.rotate(ang + Math.PI / 2);
          ctx.globalCompositeOperation = 'lighter';
          const beamW = b.width * (0.75 + 0.35 * a);
          ctx.drawImage(bImg, -beamW / 2, -len, beamW, len);
          ctx.globalAlpha = a * 0.7;
          ctx.drawImage(bImg, -beamW * 0.32, -len, beamW * 0.64, len);
        } else {
          ctx.strokeStyle = b.color;
          ctx.lineWidth = b.width * a + 2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(b.x1, b.y1);
          ctx.lineTo(b.x2, b.y2);
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = Math.max(1.5, b.width * a * 0.42);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Authentic Clover Friendly Projectiles!
    for (const p of this.projectiles) {
      ctx.save();
      ctx.translate(p.x, p.y);
      const ang = Math.atan2(p.vy, p.vx);
      const spImg = p.sprite ? Sprites.get(p.sprite) : null;
      if (spImg) {
        // Authentic Clover bullet sprites all point UP -> rotate by (flightAngle + PI/2)
        ctx.rotate(ang + Math.PI / 2);
        const sz = p.spriteSize || 42;
        if (this.overdriveTimer > 0) {
          ctx.globalCompositeOperation = 'lighter';
          // Sleek tapered supersonic golden comet trail fading cleanly to transparent!
          const tailLen = sz * 0.95;
          const tg = ctx.createLinearGradient(0, sz * 0.08, 0, sz * 0.08 + tailLen);
          tg.addColorStop(0, p.isOverdriveBolt ? 'rgba(255, 232, 150, 0.72)' : 'rgba(255, 224, 138, 0.52)');
          tg.addColorStop(0.45, 'rgba(255, 180, 72, 0.22)');
          tg.addColorStop(1, 'rgba(255, 160, 60, 0)');
          ctx.fillStyle = tg;
          ctx.beginPath();
          ctx.moveTo(-sz * 0.09, sz * 0.12);
          ctx.lineTo(sz * 0.09, sz * 0.12);
          ctx.lineTo(0, sz * 0.12 + tailLen);
          ctx.closePath();
          ctx.fill();
          this.drawAspect(ctx, spImg, sz * 1.22);
        } else {
          this.drawAspect(ctx, spImg, sz);
        }
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.radius * 1.65, p.radius * 0.8, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Enemy bullets (high-contrast crimson core)
    for (const eb of this.enemyBullets) {
      ctx.save();
      ctx.translate(eb.x, eb.y);
      ctx.fillStyle = eb.color || '#ff5c7a';
      ctx.beginPath();
      ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff5f7';
      ctx.beginPath();
      ctx.arc(0, 0, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  renderCrystals(ctx) {
    const img = Sprites.get('./assets/ui/crystal.png');
    const t = this.elapsedTime;
    for (const c of this.crystals) {
      ctx.save();
      ctx.translate(c.x, c.y + Math.sin(t * 5 + c.uid) * 2.5);
      const blink = (!c.collected && c.life < 2.8) ? (0.45 + 0.55 * Math.sin(t * 16)) : 1;
      ctx.globalAlpha = blink;
      // Golden aura ring for clear pickup affordance
      ctx.fillStyle = 'rgba(255, 224, 138, 0.25)';
      ctx.beginPath();
      ctx.arc(0, 0, 21, 0, Math.PI * 2);
      ctx.fill();
      if (img) {
        this.drawAspect(ctx, img, 34);
      } else {
        ctx.fillStyle = '#ffe08a';
        ctx.beginPath();
        ctx.moveTo(0, -14); ctx.lineTo(11, 0); ctx.lineTo(0, 14); ctx.lineTo(-11, 0); ctx.closePath();
        ctx.fill();
      }
      if (!c.collected) {
        ctx.fillStyle = '#ffe08a';
        ctx.font = '700 11px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`+${c.value}`, 0, 23);
      }
      ctx.restore();
    }
  }

  renderParticlesAndFloaters(ctx) {
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const f of this.floaters) {
      ctx.globalAlpha = Math.min(1, (f.life / f.maxLife) * 1.4);
      ctx.font = `700 ${f.size}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(10,12,20,0.85)';
      ctx.fillText(f.text, f.x + 1, f.y + 1);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }

  renderCrates(ctx) {
    const t = this.elapsedTime;
    for (const cr of this.crates) {
      const bob = Math.sin(t * 6 + cr.uid) * 3.5;
      const blink = cr.life < 3.5 ? (0.45 + 0.55 * Math.sin(t * 16)) : 1;
      ctx.save();
      ctx.translate(cr.x, cr.y + bob);
      ctx.globalAlpha = blink;

      // Glowing violet-gold drop beacon
      const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 32);
      g.addColorStop(0, 'rgba(255, 224, 138, 0.45)');
      g.addColorStop(0.6, 'rgba(183, 167, 255, 0.25)');
      g.addColorStop(1, 'rgba(183, 167, 255, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 32, 0, Math.PI * 2);
      ctx.fill();

      // Tactile sci-fi hex crate pod
      ctx.fillStyle = '#251d3d';
      ctx.strokeStyle = '#ffe08a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-17, -15, 34, 30, 7);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#b7a7ff';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-17, 0); ctx.lineTo(17, 0);
      ctx.moveTo(0, -15); ctx.lineTo(0, 15);
      ctx.stroke();

      ctx.fillStyle = '#ffe08a';
      ctx.font = '900 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('✦', 0, 0);

      ctx.font = '800 10px "PingFang SC", sans-serif';
      ctx.fillStyle = '#ffe08a';
      ctx.fillText('空投补给', 0, 24);
      ctx.restore();
    }
  }

  renderCombatJuice(ctx) {
    // Muzzle flashes (additive crisp flare right at weapon tip!)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const mf of this.muzzleFlashes) {
      const a = Math.max(0, mf.life / mf.maxLife);
      ctx.globalAlpha = a * 0.9;
      ctx.fillStyle = mf.color;
      ctx.beginPath();
      ctx.ellipse(mf.x, mf.y, 13 * a + 3, 5.5 * a + 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(mf.x, mf.y, 4.5 * a + 1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Multi-layer arcade shockwave explosions
    for (const ex of this.explosions) {
      const p = 1 - Math.max(0, ex.life / ex.maxLife); // 0 -> 1
      const a = 1 - p;
      const maxR = 44 * ex.scale;
      const curR = (10 + p * maxR);

      // Hot core flash (fades quickly)
      if (p < 0.35) {
        ctx.globalAlpha = (1 - p / 0.35) * 0.85;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex.x, ex.y, maxR * 0.42 * (1 - p * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
      // Expanding colored shockwave ring
      ctx.globalAlpha = a * 0.85;
      ctx.strokeStyle = ex.color;
      ctx.lineWidth = (4.5 * a + 1.2) * Math.min(1.6, ex.scale);
      ctx.beginPath();
      ctx.arc(ex.x, ex.y, curR, 0, Math.PI * 2);
      ctx.stroke();

      // Secondary inner amber ring
      ctx.globalAlpha = a * 0.5;
      ctx.strokeStyle = '#ffe08a';
      ctx.lineWidth = 2 * a;
      ctx.beginPath();
      ctx.arc(ex.x, ex.y, curR * 0.65, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  renderComboBadge(ctx) {
    const ratio = Math.max(0, Math.min(1, this.comboTimer / 4.6));
    const c = this.comboCount;
    const bw = c >= 10 ? 186 : 144;
    const bx = LOGICAL_W - bw - 12, by = 12;
    const isMusou = c >= 20;
    const isHot = c >= 10;
    const label = c >= 35
      ? `👑 ${c}连破 · 雷霆无双!`
      : c >= 20
        ? `💥 ${c}连破 · 割草横扫!`
        : c >= 10
          ? `⚡ ${c}连破 · 狂飙!`
          : `🔥 ${c} 连破`;
    ctx.save();
    ctx.fillStyle = isMusou ? 'rgba(72, 20, 38, 0.92)' : isHot ? 'rgba(54, 22, 42, 0.88)' : 'rgba(20, 24, 40, 0.82)';
    ctx.strokeStyle = isMusou ? '#ffe08a' : isHot ? '#fb923c' : 'rgba(183, 167, 255, 0.55)';
    ctx.lineWidth = isMusou ? 2.2 : isHot ? 1.8 : 1.2;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, 38, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isMusou ? '#ffe08a' : isHot ? '#ffdf9e' : '#d6ccff';
    ctx.font = `900 ${isMusou ? 14 : 14.5}px "PingFang SC", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(label, bx + bw / 2, by + 20);

    // Decaying neon fuse bar
    const barW = bw - 24;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(bx + 12, by + 28, barW, 4);
    ctx.fillStyle = isMusou ? '#ff5c7a' : isHot ? '#ffe08a' : '#b7a7ff';
    ctx.fillRect(bx + 12, by + 28, barW * ratio, 4);
    ctx.restore();
  }

  renderHugeWaveAlert(ctx) {
    const hw = this.hugeWaveAlert;
    if (!hw) return;
    const elapsed = hw.maxLife - hw.life;
    const fadeIn = Math.min(1, elapsed / 0.20);
    const fadeOut = Math.min(1, hw.life / 0.42);
    const alpha = Math.max(0, Math.min(fadeIn, fadeOut));
    // Punchy PvZ elastic slam-in scale (1.42 -> 1.0 over first 0.24s)
    const slamT = Math.min(1, elapsed / 0.24);
    const scale = 1 + (1 - slamT) * (1 - slamT) * 0.42;
    const pulse = 0.5 + 0.5 * Math.sin(this.elapsedTime * 16);

    ctx.save();
    ctx.globalAlpha = alpha;

    // Subtle crimson tactical danger edge pulse across full canvas
    const edgeGrad = ctx.createRadialGradient(LOGICAL_W / 2, LOGICAL_H / 2, 160, LOGICAL_W / 2, LOGICAL_H / 2, 620);
    edgeGrad.addColorStop(0, 'rgba(255, 56, 92, 0)');
    edgeGrad.addColorStop(1, `rgba(255, 56, 92, ${0.18 + pulse * 0.14})`);
    ctx.fillStyle = edgeGrad;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Center full-width dark crimson-gold warning banner
    const cy = LOGICAL_H * 0.47;
    const bh = 112;
    const by = cy - bh / 2;

    const bgGrad = ctx.createLinearGradient(0, by, LOGICAL_W, by);
    bgGrad.addColorStop(0, 'rgba(22, 8, 16, 0.12)');
    bgGrad.addColorStop(0.14, 'rgba(42, 10, 22, 0.92)');
    bgGrad.addColorStop(0.5, 'rgba(62, 12, 28, 0.96)');
    bgGrad.addColorStop(0.86, 'rgba(42, 10, 22, 0.92)');
    bgGrad.addColorStop(1, 'rgba(22, 8, 16, 0.12)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, by, LOGICAL_W, bh);

    // Animated diagonal hazard warning stripes along top & bottom edges
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, by, LOGICAL_W, 8);
    ctx.rect(0, by + bh - 8, LOGICAL_W, 8);
    ctx.clip();
    ctx.fillStyle = '#2a0b15';
    ctx.fillRect(0, by, LOGICAL_W, bh);
    const shift = (this.elapsedTime * 90) % 36;
    ctx.fillStyle = hw.isFinal ? '#ffe08a' : '#ff5c7a';
    for (let sx = -40 + shift; sx < LOGICAL_W + 40; sx += 36) {
      ctx.beginPath();
      ctx.moveTo(sx, by);
      ctx.lineTo(sx + 18, by);
      ctx.lineTo(sx + 8, by + bh);
      ctx.lineTo(sx - 10, by + bh);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Glowing hairline separators
    ctx.fillStyle = `rgba(255, 224, 138, ${0.55 + pulse * 0.35})`;
    ctx.fillRect(60, by + 8, LOGICAL_W - 120, 1.5);
    ctx.fillRect(60, by + bh - 9.5, LOGICAL_W - 120, 1.5);

    // Top micro-tag
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff9bb0';
    ctx.font = '800 12px "PingFang SC", system-ui, sans-serif';
    ctx.fillText(`HIGH-THREAT FLEET INBOUND · WAVE ${hw.waveNum}`, LOGICAL_W / 2, by + 27);

    // Iconic PvZ SLAM-IN Headline!
    ctx.save();
    ctx.translate(LOGICAL_W / 2, by + 63);
    ctx.scale(scale, scale);
    const titleFontSize = hw.title.length > 20 ? 27 : 31;
    ctx.font = `900 ${titleFontSize}px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(20, 4, 10, 0.95)';
    ctx.strokeText(hw.title, 0, 0);

    const textGrad = ctx.createLinearGradient(0, -20, 0, 12);
    textGrad.addColorStop(0, '#fff7d6');
    textGrad.addColorStop(0.55, '#ffe08a');
    textGrad.addColorStop(1, '#ff6b7a');
    ctx.fillStyle = textGrad;
    ctx.shadowColor = 'rgba(255, 92, 122, 0.85)';
    ctx.shadowBlur = 18;
    ctx.fillText(hw.title, 0, 0);
    ctx.restore();

    // Dynamic tactical hint (pulses gold when Overdrive is ready!)
    const odReady = this.overdrive >= 100;
    ctx.fillStyle = odReady ? '#ffe08a' : '#f1e8ff';
    ctx.font = `800 ${odReady ? 14.5 : 13.5}px "PingFang SC", system-ui, sans-serif`;
    ctx.fillText(hw.sub, LOGICAL_W / 2, by + 91);

    // Incoming countdown progress bar (fills right as the enemy wave arrives!)
    const prog = Math.min(1, elapsed / hw.maxLife);
    const barW = 300;
    const barX = (LOGICAL_W - barW) / 2;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(barX, by + 98, barW, 3);
    ctx.fillStyle = odReady ? '#ffe08a' : '#ff5c7a';
    ctx.fillRect(barX, by + 98, barW * (1 - prog), 3);

    ctx.restore();
  }

  renderBossIntro(ctx) {
    const bi = this.bossIntro;
    if (!bi) return;
    const a = Math.min(1, bi.life * 2, (bi.maxLife - bi.life) * 4 + 0.1);
    const bw = 540, bh = 74;
    const bx = (LOGICAL_W - bw) / 2, by = 60;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(26, 12, 24, 0.92)';
    ctx.strokeStyle = '#ff5c7a';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 12);
    ctx.fill();
    ctx.stroke();

    const img = Sprites.get(bi.sprite);
    if (img) {
      ctx.save();
      ctx.translate(bx + 42, by + bh / 2);
      ctx.rotate(Math.PI / 2);
      this.drawAspect(ctx, img, 56);
      ctx.restore();
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ff8aa0';
    ctx.font = '800 11px "PingFang SC", sans-serif';
    ctx.fillText(`⚠️ 高能首领降临 · ${bi.title}`, bx + 82, by + 22);
    ctx.fillStyle = '#ffe08a';
    ctx.font = '900 18px "PingFang SC", sans-serif';
    ctx.fillText(`👑 ${bi.name}`, bx + 82, by + 44);
    ctx.fillStyle = '#dce2fb';
    ctx.font = '600 11.5px "PingFang SC", sans-serif';
    ctx.fillText(bi.tip, bx + 82, by + 63);
    ctx.restore();
  }

  renderBanner(ctx) {
    const a = Math.min(1, this.bannerTimer * 1.5);
    ctx.save();
    ctx.globalAlpha = a;
    const bw = 540, bh = 44;
    const hasBoss = this.enemies.some(e => e.def.isBoss);
    const bx = (LOGICAL_W - bw) / 2, by = hasBoss ? 56 : 16;
    const grad = ctx.createLinearGradient(bx, by, bx + bw, by);
    if (this.bannerTone === 'red') {
      grad.addColorStop(0, 'rgba(255,92,122,0)');
      grad.addColorStop(0.5, 'rgba(255,92,122,0.88)');
      grad.addColorStop(1, 'rgba(255,92,122,0)');
    } else if (this.bannerTone === 'gold') {
      grad.addColorStop(0, 'rgba(255,224,138,0)');
      grad.addColorStop(0.5, 'rgba(217,155,38,0.88)');
      grad.addColorStop(1, 'rgba(255,224,138,0)');
    } else {
      grad.addColorStop(0, 'rgba(183,167,255,0)');
      grad.addColorStop(0.5, 'rgba(105,86,196,0.86)');
      grad.addColorStop(1, 'rgba(183,167,255,0)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(this.bannerText, LOGICAL_W / 2, by + 29);
    ctx.restore();
  }

  drawAspect(ctx, img, maxDim) {
    const sc = Math.min(maxDim / img.width, maxDim / img.height);
    const w = img.width * sc;
    const h = img.height * sc;
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
  }
}
