// ==================== 60FPS CANVAS REAL-TIME PVZ × THUNDER FIGHTER ENGINE ====================
import {
  UNITS, UNIT_MAP, OVERCLOCK_CONFIG, ALL_BULLET_SPRITES,
  FUSED_M00_DEF, TITAN_FUSION_RECIPES, HYBRID_MODS, findTitanFusionRecipe, findHybridMod,
  getUnitEffectiveDps,
} from './data_units.js';
import { ENEMIES } from './data_enemies.js';
import {
  generateEndlessWave, ENDLESS_PERKS, getTotalCampaignStars,
  TERRAIN_DEFS, generateStageTerrains, createRng, hashString,
  WAVE_MODS, COMMANDER_SKILLS, COMMANDER_SKILL_MAP, DEFAULT_SKILLS,
} from './data_stages.js';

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
    this.hoveredDeckIdx = -1;  // dock hover preview for fusion beacons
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

    this.dpr = 1;
    this.syncCanvasDpr();
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', () => this.syncCanvasDpr());
    }
    this.resetState();
    this.bindPointerEvents();
  }

  syncCanvasDpr() {
    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    this.dpr = dpr;
    if (!this.canvas) return;
    const targetW = Math.round(LOGICAL_W * dpr);
    const targetH = Math.round(LOGICAL_H * dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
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
    this.hitSparks = [];
    this.debris = [];
    this.smokePuffs = [];
    this.crates = [];
    this.crateSpawnTimer = 28;
    this.crateCritTimer = 0;

    // Module A: Fusion Pillars, Awakening Banner & Stats
    this.fusionCount = 0;
    this.hybridCount = 0;
    this.fusionPillars = [];
    this.fusionBanner = null;

    // Module B: Tactical Warp Repositioning
    this.warpMaxCharges = 2;
    this.warpCharges = 2;
    this.warpCooldownBase = 6.0;
    this.warpChargeTimer = 0;
    this.warpSourceUnit = null;
    this.warpUsedCount = 0;
    this.boardDrag = null;
    this.pendingHybridChoice = null;

    // Module C: Sector Terrains & Campaign/Daily Wave Mods
    this.terrains = [];
    this.waveModTriggered = false;
    this.activeWaveMods = [];
    this.autoGravityTimer = 6.0;
    this.pendingModKind = null; // 'endless' | 'wave_mod' | 'endless_start'

    // Module D: UP Weapon Capsules & Commander Dual Active Skills
    this.upCapsules = [];
    this.selectedUpUid = null;
    this.upDrag = null;
    this.skills = [...DEFAULT_SKILLS];
    this.skillCooldowns = [0, 0];
    this.skillCdMult = 1.0;
    this.activeSkillTargetingIdx = -1;
    this.blackHoles = [];
    this.timeStopTimer = 0;

    // Module E: Multi-Part Boss Orbs & Tier-2 Star Tech flags
    this.bossOrbs = [];
    this.starTechFusionOd = false;
    this.starTechOpeningUp = false;
    this.starTechEndlessStartPerk = false;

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
    this.totalStageSpawns = 0;
    this.spawnedTotalCount = 0;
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
    this.endlessTerrainGroup = 0;
    this.endlessSeed = Date.now() & 0xfffffff;
    this.perks = {
      dmgMult: 1.0, rateMult: 1.0, hpMult: 1.0, energyMult: 1.0,
      cdMult: 1.0, titanCdMult: 1.0, odGainMult: 1.0, odDmgBonus: 0, critChance: 0, critMult: 1.7, overclockDiscount: 0,
      extraMicroShots: 0, autoGravityWell: false, warpCooldownMult: 1.0, warpBlastDmg: 0, meltBonus: 0.35,
    };
    this.pickedPerks = [];
    this.waitingForPerkChoice = false;

    // Telemetry & stats
    this.kills = 0;
    this.unitsLost = 0;
    this.totalEnergySpent = 0;
    this.bossInitialHp = 0;
    this.bossDamageDealt = 0;
    this.breachInfo = null;
    this.ended = false;
    this.uidCounter = 1;
  }

  startBattle(stageConfig, deckIds, endlessResumeSnap = null, skillIds = null) {
    this.stop();
    this.resetState();
    this.syncCanvasDpr();

    this.stage = stageConfig;
    this.mode = stageConfig.mode || 'campaign';
    this.deck = deckIds.slice(0, 8);
    this.cardCooldowns = this.deck.map(() => 0);
    this.energy = stageConfig.startEnergy || 150;
    this.skyDropTimer = 1.8;
    this.totalStageSpawns = (stageConfig.waves || []).reduce((sum, w) => sum + (w.spawns?.length || 0), 0);
    this.spawnedTotalCount = 0;
    this.autoMagnet = Platform.profile.autoMagnet !== false;

    // Restore Endless seed FIRST before any deterministic terrain generation!
    if (this.mode === 'endless' && endlessResumeSnap?.seed) {
      this.endlessSeed = endlessResumeSnap.seed;
    }

    // Commander Dual Active Skills (Daily Challenge locks deterministic pair for server fairness!)
    const pickedSkills = stageConfig.fixedSkills
      ? [...stageConfig.fixedSkills]
      : (Array.isArray(skillIds) && skillIds.length ? skillIds : (Platform.profile.savedSkills || DEFAULT_SKILLS));
    this.skills = pickedSkills.filter(id => Boolean(COMMANDER_SKILL_MAP[id])).slice(0, 2);
    while (this.skills.length < 2) {
      const fb = DEFAULT_SKILLS.find(id => !this.skills.includes(id)) || 'blackhole';
      this.skills.push(fb);
    }
    this.skillCooldowns = [0, 0];

    // Apply permanent Star Tech Mastery in Campaign & Endless (Tier 1 ★3..★75 + Tier 2 ★120..★300!)
    // Intentionally disabled in Daily Challenge for 100% server fairness!
    if (this.mode !== 'daily') {
      const totalStars = getTotalCampaignStars(Platform.profile);
      let tCount = 0;
      if (totalStars >= 3) { this.energy += 50; tCount++; }
      if (totalStars >= 9) { this.perks.energyMult += 0.12; tCount++; }
      if (totalStars >= 18) { this.perks.critChance += 0.10; tCount++; }
      if (totalStars >= 30) { this.perks.overclockDiscount = Math.min(0.4, this.perks.overclockDiscount + 0.12); tCount++; }
      if (totalStars >= 48) { this.perks.odGainMult += 0.25; tCount++; }
      if (totalStars >= 75) { this.perks.dmgMult += 0.12; this.perks.titanCdMult *= 0.85; tCount++; }
      if (totalStars >= 120) { this.warpMaxCharges = 3; this.warpCharges = 3; this.warpCooldownBase = 4.8; tCount++; }
      if (totalStars >= 180) { this.starTechOpeningUp = true; tCount++; }
      if (totalStars >= 240) { this.starTechFusionOd = true; tCount++; }
      if (totalStars >= 300) { this.skillCdMult = 0.85; this.starTechEndlessStartPerk = true; tCount++; }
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

    // Resume Endless Checkpoint if provided (restore units BEFORE terrains so occupied cells are never overwritten!)
    if (this.mode === 'endless' && endlessResumeSnap) {
      this.energy = endlessResumeSnap.energy ?? 250;
      this.endlessWaveNum = (endlessResumeSnap.waveNum || 1) - 1;
      this.endlessSeed = endlessResumeSnap.seed || this.endlessSeed;
      this.kills = endlessResumeSnap.kills || 0;
      this.overdrive = endlessResumeSnap.overdrive || 0;
      if (endlessResumeSnap.warpCharges != null) {
        this.warpCharges = Math.min(this.warpMaxCharges, endlessResumeSnap.warpCharges);
      }
      if (endlessResumeSnap.perks) {
        this.perks = { ...this.perks, ...endlessResumeSnap.perks };
      }
      this.pickedPerks = endlessResumeSnap.pickedPerks || [];
      (endlessResumeSnap.mowers || []).forEach((used, idx) => {
        if (this.mowers[idx]) this.mowers[idx].used = Boolean(used);
      });
      (endlessResumeSnap.units || []).forEach((su) => {
        const def = su.isFusedWushuang ? FUSED_M00_DEF : UNIT_MAP[su.id];
        if (def && su.row >= 0 && su.row < ROWS && su.col >= 0 && su.col < COLS) {
          const u = this.spawnUnitOnGrid(def, su.row, su.col, su.level || 1, su.hp, su.totalInvested ?? null);
          if (su.fusionRecipeId) {
            u.fusionRecipeId = su.fusionRecipeId;
            u.isFused = true;
          }
          if (su.hybridMod) u.hybridMod = su.hybridMod;
          if (su.upTier) u.upTier = Math.min(2, su.upTier);
          if (su.shieldHp) u.shieldHp = su.shieldHp;
          if (su.reviveUsed) u.reviveUsed = true;
          this.applyUnitBonusStats(u);
          if (su.hp != null) u.hp = Math.min(u.maxHp, su.hp);
        }
      });
    }

    // Load Sector Terrain Tiles (preserving serialized Endless terrains & filtering occupied cells!)
    let restoredEndlessTerrains = false;
    if (this.mode === 'endless' && endlessResumeSnap) {
      const targetGroup = Math.floor(((endlessResumeSnap.waveNum || 1) - 1) / 5);
      const snapGroup = endlessResumeSnap.terrainWaveGroup;
      if (Array.isArray(endlessResumeSnap.terrains) && (snapGroup == null || snapGroup === targetGroup)) {
        this.terrains = endlessResumeSnap.terrains
          .map(t => ({ ...t, warnTimer: 0 }))
          .filter(tr => !this.grid[tr.row]?.[tr.col] || !TERRAIN_DEFS[tr.kind]?.blocksDeploy);
        this.endlessTerrainGroup = targetGroup;
        restoredEndlessTerrains = true;
      } else {
        const chId = (targetGroup % 10) + 1;
        const fresh = generateStageTerrains(chId, createRng(hashString(`THUNDER_PVZ_END_TERR_${this.endlessSeed}_${targetGroup}`)), 1.0, 20);
        this.terrains = fresh.filter(tr => !this.grid[tr.row]?.[tr.col]);
        this.endlessTerrainGroup = targetGroup;
        restoredEndlessTerrains = true;
      }
    } else if (Array.isArray(stageConfig.terrains) && stageConfig.terrains.length > 0) {
      this.terrains = stageConfig.terrains.map(t => ({ ...t }));
    } else if (this.mode === 'endless') {
      const fresh = generateStageTerrains(1, createRng(hashString(`THUNDER_PVZ_END_TERR_${this.endlessSeed}_0`)), 1.0, 20);
      this.terrains = fresh.filter(tr => !this.grid[tr.row]?.[tr.col]);
      this.endlessTerrainGroup = 0;
    }

    Sprites.preloadStage(stageConfig, this.deck);
    // Also warm all Mars Titan sprites so on-board fusion renders instantaneously!
    UNITS.filter(u => u.isTitan).forEach(u => Sprites.get(u.sprite));

    // Zero-Wait Opening: auto pre-deploy 1 backline producer (智慧曙光 / deck eco core) at battle start!
    if (!endlessResumeSnap) {
      const ecoId = this.deck.includes('p06')
        ? 'p06'
        : (this.deck.find(id => Boolean(UNIT_MAP[id]?.produceAmount)) || 'p06');
      const ecoDef = UNIT_MAP[ecoId];
      if (ecoDef) {
        let deployR = 2, deployC = 0;
        const candidateRows = [2, 1, 3, 0, 4];
        for (const r of candidateRows) {
          const tr = this.getTerrainAt(r, 0);
          if (!this.grid[r][0] && (!tr || !TERRAIN_DEFS[tr.kind]?.blocksDeploy)) {
            deployR = r;
            deployC = 0;
            break;
          }
        }
        if (!this.grid[deployR][deployC]) {
          const starter = this.spawnUnitOnGrid(ecoDef, deployR, deployC, 1, null, this.getUnitCost(ecoDef));
          starter.produceTimer = 1.8;
          starter.spawnScale = 1.0;
        }
      }
    }

    // ★180 Star Tech: drop 1 opening UP Weapon Capsule onto the field!
    if (this.starTechOpeningUp && !endlessResumeSnap) {
      this.spawnUpCapsule(this.colToX(2), this.rowToY(2));
    }

    // Start Wave 1 (or resumed wave)
    this.advanceToNextWave(restoredEndlessTerrains);

    this.running = true;
    this.paused = false;
    this.lastTime = performance.now();
    this.recomputeSynergies(true);
    AudioFX.startBgm(false);

    // ★300 Star Tech: fresh Endless Wave 1 starts with 1 free 3-choose-1 Endless Rogue Perk!
    if (this.mode === 'endless' && !endlessResumeSnap && this.starTechEndlessStartPerk) {
      this.waitingForPerkChoice = true;
      this.pendingModKind = 'endless_start';
      this.paused = true;
      AudioFX.pauseBgm();
      const choices = [...ENDLESS_PERKS].sort(() => Math.random() - 0.5).slice(0, 3);
      this.cb.onEndlessPerkPrompt?.(0, choices, 'endless_start');
    }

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
    if (this.waitingForPerkChoice || this.ended) return;
    this.paused = Boolean(p);
    if (this.paused) {
      AudioFX.pauseBgm();
      this.clearHybridChoice();
      if (this.selectedUnit) {
        this.selectedUnit = null;
        this.cb.onUnitInspect?.(null);
      }
    } else {
      AudioFX.resumeBgm();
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

  getOverclockBaseCost(def) {
    if (!def) return 0;
    if (def.overclockBaseCost != null) {
      let c = def.overclockBaseCost;
      if (def.isTitan && this.stage?.mutator?.titanCostDelta) {
        c = Math.max(50, c + this.stage.mutator.titanCostDelta);
      }
      return c;
    }
    return this.getUnitCost(def);
  }

  getOverclockStepCost(def, nextLevelIdx) {
    const nextCfg = OVERCLOCK_CONFIG[nextLevelIdx];
    if (!def || !nextCfg) return null;
    const disc = 1 - (this.perks.overclockDiscount || 0);
    return Math.max(25, Math.round((this.getOverclockBaseCost(def) * nextCfg.costRatio * disc) / 5) * 5);
  }

  deriveLevelFromInvestment(def, totalInvested) {
    const baseCost = this.getOverclockBaseCost(def);
    const oc2Cost = this.getOverclockStepCost(def, 1) || 0;
    const oc3Cost = this.getOverclockStepCost(def, 2) || 0;
    if (totalInvested >= baseCost + oc2Cost + oc3Cost) return 3;
    if (totalInvested >= baseCost + oc2Cost) return 2;
    return 1;
  }

  getOverclockCost(uObj) {
    if (!uObj || uObj.level >= 3 || uObj.def.isInstant || uObj.tempTimer > 0) return null;
    return this.getOverclockStepCost(uObj.def, uObj.level);
  }

  setHoveredDeckIdx(idx) {
    this.hoveredDeckIdx = (idx >= 0 && idx < this.deck.length) ? idx : -1;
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
    if (!unit) return;
    // Allow smooth pre-selection even when slightly short on energy or cooling down!
    this.shovelMode = false;
    this.warpSourceUnit = null;
    this.activeSkillTargetingIdx = -1;
    this.selectedUpUid = null;
    this.selectedUnit = null;
    this.clearHybridChoice();
    this.cb.onUnitInspect?.(null);
    this.selectedCardIdx = idx;
    AudioFX.playClick();
    this.cb.onHudUpdate?.(this.getHudSnapshot());
  }

  toggleShovel(forceVal = null) {
    this.shovelMode = forceVal !== null ? forceVal : !this.shovelMode;
    if (this.shovelMode) {
      this.selectedCardIdx = -1;
      this.warpSourceUnit = null;
      this.activeSkillTargetingIdx = -1;
      this.selectedUpUid = null;
      this.selectedUnit = null;
      this.clearHybridChoice();
      this.cb.onUnitInspect?.(null);
    }
    AudioFX.playClick();
    this.cb.onHudUpdate?.(this.getHudSnapshot());
  }

  clearHybridChoice() {
    if (this.pendingHybridChoice) {
      this.pendingHybridChoice = null;
      this.cb.onHybridChoice?.(null);
    }
  }

  resolveHybridChoice(action) {
    const ch = this.pendingHybridChoice;
    this.clearHybridChoice();
    if (!ch || action === 'cancel') return false;
    if (!this.units.includes(ch.unitA) || !this.units.includes(ch.targetUnit)) return false;
    return this.tryWarpOrFuseUnits(ch.unitA, ch.targetRow, ch.targetCol, { forceMode: action });
  }

  cancelSelection() {
    this.selectedCardIdx = -1;
    this.shovelMode = false;
    this.warpSourceUnit = null;
    this.activeSkillTargetingIdx = -1;
    this.selectedUpUid = null;
    this.boardDrag = null;
    this.upDrag = null;
    this.selectedUnit = null;
    this.clearHybridChoice();
    this.cb.onUnitInspect?.(null);
    this.cb.onHudUpdate?.(this.getHudSnapshot());
  }

  beginWarpFromPopover(uid) {
    const u = this.units.find(x => x.uid === uid);
    if (!u) return false;
    this.selectedUnit = null;
    this.cb.onUnitInspect?.(null);
    this.selectedCardIdx = -1;
    this.shovelMode = false;
    this.activeSkillTargetingIdx = -1;
    this.selectedUpUid = null;
    this.clearHybridChoice();
    this.warpSourceUnit = u;
    AudioFX.playClick();
    this.cb.onToast?.(`🌀 已选中「${u.def.name}」：点击空位/友机跃迁，或点击兼容机体直接合体！`, 'gold', 2400);
    this.cb.onHudUpdate?.(this.getHudSnapshot());
    return true;
  }

  refillWarpCharges() {
    this.warpCharges = this.warpMaxCharges;
    this.warpChargeTimer = 0;
  }

  getWarpCooldown() {
    return Math.max(2.0, this.warpCooldownBase * (this.perks.warpCooldownMult || 1.0));
  }

  // ==================== COMMANDER ACTIVE SKILLS (MODULE D) ====================
  triggerCommanderSkill(slotIdx) {
    if (this.paused || this.ended || this.waitingForPerkChoice) return false;
    const skillId = this.skills[slotIdx];
    const def = COMMANDER_SKILL_MAP[skillId];
    if (!def) return false;
    if (this.skillCooldowns[slotIdx] > 0.05) {
      AudioFX.playError();
      this.cb.onToast?.(`${def.name} 冷却中 (${this.skillCooldowns[slotIdx].toFixed(1)}s)`, 'warn');
      return false;
    }
    if (def.targeted) {
      if (this.activeSkillTargetingIdx === slotIdx) {
        this.activeSkillTargetingIdx = -1;
      } else {
        this.selectedCardIdx = -1;
        this.shovelMode = false;
        this.warpSourceUnit = null;
        this.selectedUpUid = null;
        this.selectedUnit = null;
        this.clearHybridChoice();
        this.cb.onUnitInspect?.(null);
        this.activeSkillTargetingIdx = slotIdx;
        this.cb.onToast?.(
          def.targetMode === 'lane' ? `☢️ 点击任意航道释放【${def.name}】` : `🌀 点击战场目标点释放【${def.name}】`,
          'gold',
          2200
        );
      }
      AudioFX.playClick();
      this.cb.onHudUpdate?.(this.getHudSnapshot());
      return true;
    }
    // Instant global skill (timestop / aegis)
    return this.executeCommanderSkill(slotIdx, LOGICAL_W / 2, LOGICAL_H / 2, 2);
  }

  executeCommanderSkill(slotIdx, lx, ly, laneRow = 2) {
    const skillId = this.skills[slotIdx];
    const def = COMMANDER_SKILL_MAP[skillId];
    if (!def || this.skillCooldowns[slotIdx] > 0.05) return false;
    this.skillCooldowns[slotIdx] = Number((def.cooldown * this.skillCdMult).toFixed(1));
    this.activeSkillTargetingIdx = -1;
    AudioFX.playActiveSkill(skillId);

    const scale = this.getCurrentHpScale();
    if (skillId === 'blackhole') {
      const bx = Math.max(GRID_LEFT + 30, Math.min(LOGICAL_W - 30, lx));
      const by = Math.max(GRID_TOP + 20, Math.min(GRID_TOP + GRID_H - 20, ly));
      const dps = Math.round(92 * (1 + (scale - 1) * 0.55) * this.perks.dmgMult);
      this.blackHoles.push({
        x: bx, y: by, radius: CELL_W * 2.35, life: 3.3, maxLife: 3.3, dps, tickTimer: 0,
      });
      this.screenShake = 9;
      this.spawnFloater(bx, by - 36, '🌀 引力黑洞展开！', '#c4b5fd', 17);
    } else if (skillId === 'timestop') {
      this.timeStopTimer = Math.max(this.timeStopTimer, 4.0);
      this.screenShake = 7;
      this.showBanner('⏱️ 时停力场激活！全屏敌机与弹幕冻结 4.0 秒！', 'purple', 2.4);
      this.spawnFloater(LOGICAL_W / 2, LOGICAL_H / 2 - 40, '⏱️ CHRONOSTASIS · 4.0s', '#7dd3fc', 19);
    } else if (skillId === 'railgun') {
      const r = Math.max(0, Math.min(ROWS - 1, laneRow));
      const y = this.rowToY(r);
      const dmg = Math.round(680 * (1 + (scale - 1) * 0.62) * this.perks.dmgMult);
      this.beams.push({ x1: GRID_LEFT - 18, y1: y, x2: LOGICAL_W, y2: y, color: '#38e0ff', width: 42, life: 0.58, maxLife: 0.58 });
      this.beams.push({ x1: GRID_LEFT - 18, y1: y, x2: LOGICAL_W, y2: y, color: '#ffe08a', width: 18, life: 0.45, maxLife: 0.45 });
      this.screenShake = 14;
      // Clear enemy bullets on this lane!
      this.enemyBullets = this.enemyBullets.filter(eb => Math.abs(eb.y - y) > CELL_H * 0.55);
      // Smash any Boss Rolling Orb in this lane -> Instant Counter Break-Stun!
      for (let oi = this.bossOrbs.length - 1; oi >= 0; oi--) {
        if (this.bossOrbs[oi].row === r) {
          this.destroyBossOrb(this.bossOrbs[oi], true);
          this.bossOrbs.splice(oi, 1);
        }
      }
      // Smash destructible Meteor Bunkers on this lane!
      for (const tr of this.terrains) {
        if (!tr.broken && tr.row === r && tr.kind === 'meteor_bunker') {
          this.damageTerrainMeteor(tr, dmg);
        }
      }
      for (const e of [...this.enemies]) {
        if (e.dead) continue;
        if (e.row === r || Math.abs(e.y - y) <= CELL_H * 0.52) {
          this.damageEnemy(e, dmg, { ignoreShield: true, color: '#ffe08a', bigFloater: true });
          if (!e.dead && !e.def.immuneSlow) e.stunTimer = Math.max(e.stunTimer, 1.2);
        }
      }
      this.spawnFloater(GRID_LEFT + GRID_W * 0.5, y - 24, `☢️ 轨道电磁炮 · ${dmg}`, '#ffe08a', 18);
    } else if (skillId === 'aegis') {
      const baseShield = Math.round(820 * (1 + (scale - 1) * 0.25));
      for (const u of this.units) {
        const sh = Math.max(baseShield, Math.round(u.maxHp * 0.45));
        u.shieldHp = Math.min(Math.round(u.maxHp * 1.2) + baseShield, (u.shieldHp || 0) + sh);
        u.hp = Math.min(u.maxHp, u.hp + Math.round(u.maxHp * 0.30));
        this.burstParticles(u.x, u.y, '#34d399', 8);
      }
      this.screenShake = 5;
      this.showBanner(`🛡️ 全线护盾空投！全军获得 +${baseShield} 能量护盾并回复 30% 生命！`, 'gold', 2.2);
    }

    this.cb.onHudUpdate?.(this.getHudSnapshot());
    return true;
  }

  // ==================== UP WEAPON CAPSULES (MODULE D) ====================
  spawnUpCapsule(x = null, y = null) {
    const cx = x ?? (GRID_LEFT + 110 + Math.random() * (GRID_W - 220));
    const ty = y ?? (GRID_TOP + 52 + Math.random() * (GRID_H - 104));
    this.upCapsules.push({
      uid: this.uidCounter++,
      x: cx,
      y: Math.max(36, ty - 42),
      targetY: ty,
      life: 24.0,
    });
    AudioFX.playDropAlert(true);
    this.spawnFloater(cx, Math.max(54, ty - 26), '⚡ UP 武器胶囊掉落！拖给战机升级弹幕！', '#ffe08a', 14);
  }

  applyUpCapsuleToUnit(capUid, u) {
    if (!u || u.def.isInstant) return false;
    if (u.tempTimer > 0) {
      AudioFX.playError();
      this.cb.onToast?.(`${u.def.name} 为临时空投战神，请把 UP 胶囊留给常驻战机！`, 'warn');
      return false;
    }
    if ((u.upTier || 0) >= 2) {
      AudioFX.playError();
      this.cb.onToast?.(`${u.def.name} 已达满阶 MAX UP 武装形态！请拖给其他战机`, 'warn');
      return false;
    }
    const idx = this.upCapsules.findIndex(c => c.uid === capUid);
    if (idx < 0) return false;
    this.upCapsules.splice(idx, 1);
    this.selectedUpUid = null;
    this.upDrag = null;
    u.upTier = (u.upTier || 0) + 1;
    AudioFX.playUpCapsule();
    this.screenShake = 5;
    this.burstParticles(u.x, u.y, '#ffe08a', 22);
    this.burstParticles(u.x, u.y, '#38e0ff', 14);
    this.spawnExplosion(u.x, u.y, 0.85, '#ffe08a');
    const lbl = u.upTier >= 2 ? '⚡ MAX UP 弹幕满星过载！' : '⚡ UP! 弹幕扩容升级！';
    this.spawnFloater(u.x, u.y - 32, lbl, '#ffe08a', 16);
    if (this.selectedUnit === u) {
      this.cb.onUnitInspect?.(this.getUnitInspectData(u));
    }
    this.cb.onHudUpdate?.(this.getHudSnapshot());
    return true;
  }

  autoApplyUpCapsule(capUid) {
    const eligible = this.units
      .filter(u => !u.def.isInstant && !(u.tempTimer > 0) && (u.upTier || 0) < 2)
      .sort((a, b) => {
        const aDps = (a.def.produceAmount ? 0.3 : 1) * (a.def.isTitan ? 2.5 : 1) * a.def.atk * a.level;
        const bDps = (b.def.produceAmount ? 0.3 : 1) * (b.def.isTitan ? 2.5 : 1) * b.def.atk * b.level;
        return bDps - aDps;
      });
    if (!eligible.length) {
      this.cb.onToast?.('请先部署一架未满 UP 的常驻战机再拾取 UP 胶囊！', 'warn');
      return false;
    }
    return this.applyUpCapsuleToUnit(capUid, eligible[0]);
  }

  // ==================== SECTOR TERRAIN HELPERS (MODULE C) ====================
  getTerrainAt(row, col) {
    return this.terrains.find(t => !t.broken && t.row === row && t.col === col) || null;
  }

  damageTerrainMeteor(tr, dmg) {
    if (!tr || tr.broken || tr.kind !== 'meteor_bunker') return;
    tr.hp -= dmg;
    if (tr.hp <= 0) {
      tr.broken = true;
      const cx = this.colToX(tr.col), cy = this.rowToY(tr.row);
      AudioFX.playExplosion(false);
      this.spawnExplosion(cx, cy, 1.15, '#ffe08a');
      this.burstParticles(cx, cy, '#cbd5e1', 22);
      if (Math.random() < 0.65) {
        this.spawnUpCapsule(cx, cy);
      } else {
        this.spawnCrystal(cx, cy, 100, false);
        this.spawnFloater(cx, cy - 20, '🪨 击碎陨石！+100 星能！', '#ffe08a', 15);
      }
    }
  }

  // ==================== TEMP TITAN AIRDROP (WAVE MOD) ====================
  spawnTempTitanDrop(durationSec = 28) {
    const empties = [];
    for (let c = 1; c <= 5; c++) {
      for (let r = 0; r < ROWS; r++) {
        const tr = this.getTerrainAt(r, c);
        if (!this.grid[r][c] && (!tr || !TERRAIN_DEFS[tr.kind]?.blocksDeploy)) {
          empties.push({ r, c });
        }
      }
    }
    if (!empties.length) {
      this.energy += 250;
      this.spawnFloater(LOGICAL_W / 2, LOGICAL_H / 2, '战场已满，改赠 +250 星能！', '#ffe08a', 16);
      return;
    }
    const spot = empties[Math.floor(Math.random() * empties.length)];
    const titans = ['m02', 'm03', 'm04', 'm06', 'm08'];
    const def = UNIT_MAP[titans[Math.floor(Math.random() * titans.length)]];
    const u = this.spawnUnitOnGrid(def, spot.r, spot.c, 2, null, 0);
    u.tempTimer = durationSec;
    u.tempMaxTimer = durationSec;
    AudioFX.playDeploy(true);
    this.fusionPillars.push({ x: u.x, y: u.y, color: '#ffe08a', life: 0.75, maxLife: 0.75 });
    this.spawnFloater(u.x, u.y - 34, `👑 战神原型空投 · ${def.name} (${durationSec}s)`, '#ffe08a', 16);
    this.recomputeSynergies(false);
  }

  // ==================== MODULE A: ON-BOARD MARS TITAN FUSION & HYBRID MODS ====================
  applyUnitBonusStats(u) {
    if (!u) return;
    const cfg = OVERCLOCK_CONFIG[Math.min(2, Math.max(0, u.level - 1))];
    let extraHp = 0;
    if (u.fusionRecipeId === 'fusion_m03') extraHp += 400;
    if (u.fusionRecipeId === 'fusion_m04') extraHp += 1000;
    if (u.hybridMod === 'aegis_mod') extraHp += 1200;
    u.maxHp = Math.round((u.def.hp + extraHp) * cfg.hpMult * this.perks.hpMult);
  }

  executeTitanFusion(targetUnit, recipe, donorUnit = null, extraEnergyCost = 0, cardIdx = -1) {
    if (!targetUnit || !recipe) return false;
    const totalFee = Math.max(0, extraEnergyCost);
    if (this.energy < totalFee) {
      AudioFX.playError();
      this.cb.onToast?.(`合体充能不足！需 ${totalFee} 星能合体【${UNIT_MAP[recipe.resultId].name}】`, 'warn');
      return false;
    }

    this.energy -= totalFee;
    this.totalEnergySpent += totalFee;
    if (cardIdx >= 0) {
      const cardDef = UNIT_MAP[this.deck[cardIdx]];
      this.cardCooldowns[cardIdx] = this.getUnitCooldown(cardDef);
      this.selectedCardIdx = -1;
    }

    const titanDef = recipe.resultId === 'm00' ? FUSED_M00_DEF : UNIT_MAP[recipe.resultId];
    const inheritInvested = (targetUnit.totalInvested || 0) + (donorUnit ? (donorUnit.totalInvested || 0) : 0) + totalFee;
    // Derive resulting level strictly from the resulting Titan's OWN Lv.1/Lv.2/Lv.3 investment thresholds!
    const inheritLevel = this.deriveLevelFromInvestment(titanDef, inheritInvested);
    const inheritUp = Math.min(2, (targetUnit.upTier || 0) + (donorUnit ? (donorUnit.upTier || 0) : 0));
    const inheritShield = (targetUnit.shieldHp || 0) + (donorUnit ? (donorUnit.shieldHp || 0) : 0);
    const inheritDmg = (targetUnit.dealtDmg || 0) + (donorUnit ? (donorUnit.dealtDmg || 0) : 0);
    const inheritKills = (targetUnit.killCount || 0) + (donorUnit ? (donorUnit.killCount || 0) : 0);
    const inheritEco = (targetUnit.producedEco || 0) + (donorUnit ? (donorUnit.producedEco || 0) : 0);

    // Remove donor unit from its previous grid slot if board-to-board drag fusion
    if (donorUnit) {
      if (this.grid[donorUnit.row]?.[donorUnit.col] === donorUnit) {
        this.grid[donorUnit.row][donorUnit.col] = null;
      }
      this.units = this.units.filter(x => x !== donorUnit);
    }

    targetUnit.def = titanDef;
    targetUnit.level = inheritLevel;
    targetUnit.upTier = inheritUp;
    targetUnit.fusionRecipeId = recipe.id;
    targetUnit.isFused = true;
    targetUnit.hybridMod = null;
    targetUnit.totalInvested = inheritInvested;
    targetUnit.shieldHp = inheritShield;
    targetUnit.dealtDmg = inheritDmg;
    targetUnit.killCount = inheritKills;
    targetUnit.producedEco = inheritEco;
    targetUnit.spawnScale = 0.35;
    targetUnit.fireTimer = 0.05;
    targetUnit.specialTimer = Math.min(targetUnit.specialTimer || 3.5, 2.2);
    targetUnit.produceTimer = (recipe.id === 'fusion_m02' || recipe.id === 'fusion_m03' || recipe.id === 'fusion_m05' || titanDef.produceAmount) ? 4.0 : 0;
    targetUnit.healTimer = (recipe.id === 'fusion_m05' || recipe.id === 'fusion_m06') ? 2.5 : 0;
    targetUnit.reviveUsed = false;
    this.applyUnitBonusStats(targetUnit);
    targetUnit.hp = targetUnit.maxHp;

    this.fusionCount += 1;
    this.warpSourceUnit = null;
    this.boardDrag = null;
    this.clearHybridChoice();
    this.selectedUnit = null;
    this.cb.onUnitInspect?.(null);

    // Grand Mars Titan Fusion Ceremony: 120ms Hitstop + Sky Pillar + Full Clear-Bullet Shockwave + Awakening Title Banner!
    AudioFX.playFusion(false);
    this.screenShake = 18;
    this.hitstopTimer = 0.12;
    this.fusionPillars.push({ x: targetUnit.x, y: targetUnit.y, color: '#ffe08a', life: 1.15, maxLife: 1.15, isGrand: true });
    const blastRadius = CELL_W * (recipe.resultId === 'm00' ? 2.8 : 2.35);
    this.beams.push({ type: 'ring', x: targetUnit.x, y: targetUnit.y, radius: blastRadius, color: '#ffe08a', life: 0.62, maxLife: 0.62 });
    this.beams.push({ type: 'ring', x: targetUnit.x, y: targetUnit.y, radius: blastRadius * 1.45, color: '#b7a7ff', life: 0.52, maxLife: 0.52 });
    this.spawnExplosion(targetUnit.x, targetUnit.y, 1.85, '#ffe08a');
    this.burstParticles(targetUnit.x, targetUnit.y, '#ffe08a', 42);
    this.burstParticles(targetUnit.x, targetUnit.y, '#b7a7ff', 28);

    // Full-screen bullet-clearing shockwave for god-tier Mars Titan awakening impact!
    this.enemyBullets = [];

    const scale = this.getCurrentHpScale();
    const blastDmg = Math.round((recipe.resultId === 'm00' ? 560 : 340) * (1 + (scale - 1) * 0.55) * this.perks.dmgMult);
    for (const e of [...this.enemies]) {
      if (!e.dead && Math.hypot(e.x - targetUnit.x, e.y - targetUnit.y) <= blastRadius) {
        this.damageEnemy(e, blastDmg, { ignoreShield: true, color: '#ffe08a', bigFloater: true, isCrit: true, ownerId: titanDef.id, ownerUid: targetUnit.uid });
        if (!e.dead && !e.def.immuneSlow) e.stunTimer = Math.max(e.stunTimer, 1.6);
      }
    }

    // ★240 Star Tech: Fusion triggers 3.0s fleet-wide Mini-Overdrive!
    if (this.starTechFusionOd) {
      this.overdriveTimer = Math.max(this.overdriveTimer, 3.0);
    }

    this.fusionBanner = {
      titanName: titanDef.name,
      skillName: recipe.skillName,
      sprite: titanDef.sprite,
      desc: this.starTechFusionOd
        ? `${recipe.skillName} · 全屏清弹冲击波 + 附赠 3.0s 全军暴走！`
        : `${recipe.skillName} · 金色光柱降临 · 全屏清弹震慑敌阵！`,
      life: 2.5,
      maxLife: 2.5,
    };
    this.spawnFloater(targetUnit.x, targetUnit.y - 42, `👑 战神合体 · ${titanDef.name}！`, '#ffe08a', 19);
    Platform.unlockAchievements(['first_fusion', 'titan_deploy']);
    this.recomputeSynergies(false);
    this.cb.onHudUpdate?.(this.getHudSnapshot());
    return true;
  }

  executeHybridMod(targetUnit, mod, donorUnit = null, energyCost = 0, cardIdx = -1) {
    if (!targetUnit || !mod) return false;
    if (this.energy < energyCost) {
      AudioFX.playError();
      this.cb.onToast?.(`星能不足！改装需 ${energyCost} 星能`, 'warn');
      return false;
    }
    this.energy -= energyCost;
    this.totalEnergySpent += energyCost;
    if (cardIdx >= 0) {
      const cardDef = UNIT_MAP[this.deck[cardIdx]];
      this.cardCooldowns[cardIdx] = this.getUnitCooldown(cardDef);
      this.selectedCardIdx = -1;
    }
    let ocRefund = 0;
    if (donorUnit) {
      if (this.grid[donorUnit.row]?.[donorUnit.col] === donorUnit) {
        this.grid[donorUnit.row][donorUnit.col] = null;
      }
      this.units = this.units.filter(x => x !== donorUnit);
      // Keep targetUnit.level (host keeps its own tier); refund 50% of donor's overclock investment!
      const donorBase = this.getUnitCost(donorUnit.def);
      const donorInvested = donorUnit.totalInvested ?? donorBase;
      const donorOcSpent = Math.max(0, donorInvested - donorBase);
      ocRefund = Math.round(donorOcSpent * 0.5);
      if (ocRefund > 0) {
        this.energy = Math.min(9999, this.energy + ocRefund);
      }
      targetUnit.upTier = Math.min(2, (targetUnit.upTier || 0) + (donorUnit.upTier || 0));
      targetUnit.dealtDmg = (targetUnit.dealtDmg || 0) + (donorUnit.dealtDmg || 0);
      targetUnit.killCount = (targetUnit.killCount || 0) + (donorUnit.killCount || 0);
      targetUnit.producedEco = (targetUnit.producedEco || 0) + (donorUnit.producedEco || 0);
      targetUnit.totalInvested += Math.max(0, donorInvested - ocRefund);
    }
    targetUnit.totalInvested += energyCost;
    targetUnit.hybridMod = mod.id;
    if (mod.id === 'gold_mine') {
      targetUnit.hybridProduceTimer = 4.5;
      targetUnit.hybridMineHitAccum = 0;
    }
    this.applyUnitBonusStats(targetUnit);
    if (mod.id === 'aegis_mod') {
      targetUnit.hp = targetUnit.maxHp;
    } else {
      targetUnit.hp = Math.min(targetUnit.maxHp, targetUnit.hp + Math.round(targetUnit.maxHp * 0.25));
    }

    this.hybridCount += 1;
    this.warpSourceUnit = null;
    this.boardDrag = null;
    this.clearHybridChoice();
    this.selectedUnit = null;
    this.cb.onUnitInspect?.(null);

    const modLabel = (mod.id === 'gold_mine' && targetUnit.def.hp >= 2000) ? mod.tankName : mod.name;
    AudioFX.playFusion(true);
    this.fusionPillars.push({ x: targetUnit.x, y: targetUnit.y, color: mod.color || '#38bdf8', life: 0.58, maxLife: 0.58 });
    this.burstParticles(targetUnit.x, targetUnit.y, mod.color || '#38bdf8', 24);
    this.spawnFloater(targetUnit.x, targetUnit.y - 34, `${mod.icon} 杂交改装 · ${modLabel}！`, mod.color || '#ffe08a', 16);
    if (ocRefund > 0) {
      this.spawnFloater(targetUnit.x, targetUnit.y - 54, `♻ 返还超频 +${ocRefund} 星能`, '#ffe08a', 13);
    }
    Platform.unlockAchievements('hybrid_engineer');
    this.recomputeSynergies(false);
    this.cb.onHudUpdate?.(this.getHudSnapshot());
    return true;
  }

  // ==================== MODULE B: TACTICAL WARP REPOSITION / SWAP / DRAG-FUSE ====================
  isCellUnderTelegraph(row, col) {
    return this.telegraphs.some(tg =>
      (tg.col !== undefined && tg.row === row && tg.col === col)
      || (tg.col === undefined && tg.row === row)
    );
  }

  tryWarpOrFuseUnits(unitA, targetRow, targetCol, { forceMode = null } = {}) {
    if (!unitA || !this.units.includes(unitA)) {
      if (this.warpSourceUnit === unitA) this.warpSourceUnit = null;
      this.cb.onHudUpdate?.(this.getHudSnapshot());
      return false;
    }
    if (unitA.row === targetRow && unitA.col === targetCol) {
      this.warpSourceUnit = null;
      return false;
    }
    const targetTr = this.getTerrainAt(targetRow, targetCol);
    if (targetTr && TERRAIN_DEFS[targetTr.kind]?.blocksDeploy) {
      AudioFX.playError();
      this.cb.onToast?.(`「${TERRAIN_DEFS[targetTr.kind].name}」地形不可落位！`, 'warn');
      return false;
    }

    const targetUnit = this.grid[targetRow][targetCol];
    // 1. Check Canonical Mars Titan Fusion (0 warp charge consumed — always seamless!)
    if (targetUnit && forceMode !== 'swap') {
      const recipe = findTitanFusionRecipe(unitA.def.id, targetUnit.def.id);
      if (recipe) {
        return this.executeTitanFusion(targetUnit, recipe, unitA, recipe.fusionFee || 0, -1);
      }
      // 2. Check Cross-Class Hybrid Mod (either A into B or B into A, 0 warp charge!)
      const modAB = findHybridMod(unitA.def, targetUnit);
      const modBA = !modAB ? findHybridMod(targetUnit.def, unitA) : null;
      const matchedMod = modAB || modBA;
      if (matchedMod) {
        const hostUnit = modAB ? targetUnit : unitA;
        const donorUnit = modAB ? unitA : targetUnit;
        // Safety prompt when warpCharges > 0 so dragging to swap never silently destroys a unit!
        if (!forceMode && this.warpCharges > 0 && typeof this.cb.onHybridChoice === 'function') {
          this.warpSourceUnit = null;
          this.boardDrag = null;
          const rect = this.canvas?.getBoundingClientRect?.() || { left: 0, top: 0, width: LOGICAL_W, height: LOGICAL_H };
          const modLabel = (matchedMod.id === 'gold_mine' && hostUnit.def.hp >= 2000) ? matchedMod.tankName : matchedMod.name;
          const donorBase = this.getUnitCost(donorUnit.def);
          const ocRefund = Math.round(Math.max(0, (donorUnit.totalInvested ?? donorBase) - donorBase) * 0.5);
          this.pendingHybridChoice = {
            unitA, targetUnit, targetRow, targetCol, hostUnit, donorUnit, mod: matchedMod,
          };
          AudioFX.playClick();
          this.cb.onHybridChoice({
            hostName: hostUnit.def.name,
            hostLevel: hostUnit.level,
            donorName: donorUnit.def.name,
            donorLevel: donorUnit.level,
            modIcon: matchedMod.icon,
            modLabel,
            ocRefund,
            warpCharges: this.warpCharges,
            warpMaxCharges: this.warpMaxCharges,
            screenX: rect.left + (targetUnit.x / LOGICAL_W) * rect.width,
            screenY: rect.top + (targetUnit.y / LOGICAL_H) * rect.height,
          });
          this.cb.onHudUpdate?.(this.getHudSnapshot());
          return true;
        }
        if (modAB) {
          return this.executeHybridMod(targetUnit, modAB, unitA, 0, -1);
        }
        // modBA: move A into target cell as the modded host so destination stays intuitive
        const oldR = unitA.row, oldC = unitA.col;
        this.grid[oldR][oldC] = null;
        unitA.row = targetRow;
        unitA.col = targetCol;
        unitA.x = this.colToX(targetCol);
        unitA.y = this.rowToY(targetRow);
        this.grid[targetRow][targetCol] = unitA;
        return this.executeHybridMod(unitA, modBA, targetUnit, 0, -1);
      }
    }

    // 3. Tactical Warp to empty cell OR Swap with another ally!
    if (this.warpCharges <= 0) {
      AudioFX.playError();
      const rem = Math.max(0.1, this.getWarpCooldown() - this.warpChargeTimer);
      this.cb.onToast?.(`🌀 战术跃迁充能中 (${rem.toFixed(1)}s 后恢复)`, 'warn');
      return false;
    }

    const srcRow = unitA.row, srcCol = unitA.col;
    const dodgedBoss = this.isCellUnderTelegraph(srcRow, srcCol) && !this.isCellUnderTelegraph(targetRow, targetCol);

    this.warpCharges -= 1;
    this.warpUsedCount += 1;
    this.warpSourceUnit = null;
    this.selectedUnit = null;
    this.cb.onUnitInspect?.(null);

    const oldX = unitA.x, oldY = unitA.y;
    if (targetUnit) {
      // Swap A and B!
      this.grid[srcRow][srcCol] = targetUnit;
      targetUnit.row = srcRow;
      targetUnit.col = srcCol;
      targetUnit.x = this.colToX(srcCol);
      targetUnit.y = this.rowToY(srcRow);
      targetUnit.warpInvuln = 0.65;
    } else {
      this.grid[srcRow][srcCol] = null;
    }
    this.grid[targetRow][targetCol] = unitA;
    unitA.row = targetRow;
    unitA.col = targetCol;
    unitA.x = this.colToX(targetCol);
    unitA.y = this.rowToY(targetRow);
    unitA.warpInvuln = 0.65;
    unitA.spawnScale = 0.6;

    AudioFX.playWarp();
    this.beams.push({ x1: oldX, y1: oldY, x2: unitA.x, y2: unitA.y, color: '#38e0ff', width: 9, life: 0.25, maxLife: 0.25 });
    const shockR = CELL_W * (this.perks.warpBlastDmg > 0 ? 1.8 : 1.15);
    this.beams.push({ type: 'ring', x: unitA.x, y: unitA.y, radius: shockR, color: '#38e0ff', life: 0.34, maxLife: 0.34 });
    this.burstParticles(unitA.x, unitA.y, '#38e0ff', 16);

    // Landing spatial shockwave: pushes back nearby enemies & stuns 0.4s (+optional wave mod blast dmg!)
    for (const e of [...this.enemies]) {
      if (e.dead) continue;
      if (Math.hypot(e.x - unitA.x, e.y - unitA.y) <= shockR) {
        if (!e.def.isBoss) e.x = Math.min(LOGICAL_W - 20, e.x + 48);
        else e.x = Math.min(LOGICAL_W - 24, e.x + 14);
        if (!e.def.immuneSlow) e.stunTimer = Math.max(e.stunTimer, 0.45);
        if (this.perks.warpBlastDmg > 0) {
          this.damageEnemy(e, Math.round(this.perks.warpBlastDmg * this.perks.dmgMult), { ignoreShield: true, color: '#38e0ff', ownerId: unitA.def.id });
        }
      }
    }

    if (dodgedBoss) {
      this.addOverdrive(12);
      this.spawnFloater(unitA.x, unitA.y - 34, '⚡ 完美跃迁闪避！+12%暴走', '#ffe08a', 16);
      Platform.unlockAchievements('warp_dodge');
    } else {
      this.spawnFloater(unitA.x, unitA.y - 26, targetUnit ? '🌀 战术换位！' : '🌀 战术跃迁！', '#38e0ff', 13);
    }

    this.recomputeSynergies(true);
    this.cb.onHudUpdate?.(this.getHudSnapshot());
    return true;
  }

  resetAllCooldowns() {
    this.cardCooldowns = this.cardCooldowns.map(() => 0);
  }

  repairFleetAndMowers() {
    for (const u of this.units) {
      this.applyUnitBonusStats(u);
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
    if (this.paused || this.ended) return false;
    if (this.overdriveTimer > 0) {
      AudioFX.playError();
      this.cb.onToast?.(`🔥 暴走激活中（剩余 ${this.overdriveTimer.toFixed(1)}s），结束后可再次释放！`, 'gold');
      return false;
    }
    if (this.overdrive < 100) {
      AudioFX.playError();
      this.cb.onToast?.(`雷霆暴走充能 ${Math.floor(this.overdrive)}%（满 100% 可释放）`, 'warn');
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
    // PERFECT BOSS / ELITE INTERRUPT: triggering Overdrive while a Boss or Elite is telegraphing cancels the skill & stuns them!
    let interruptedBoss = false;
    if (this.telegraphs.length > 0) {
      this.telegraphs = [];
      for (const e of this.enemies) {
        if ((e.def.isBoss || e.def.isElite) && !e.dead) {
          e.stunTimer = Math.max(e.stunTimer, 2.2);
          e.breakStunTimer = Math.max(e.breakStunTimer || 0, 2.2);
          interruptedBoss = true;
          this.spawnExplosion(e.x, e.y, 1.45, '#ffe08a');
          this.spawnFloater(e.x, e.y - 54, `⚡ 完美打断！${e.def.name}瘫痪 2.2s`, '#ffe08a', 17);
        }
      }
      if (interruptedBoss) {
        this.hitstopTimer = 0.085;
        AudioFX.playBossInterrupt();
      }
    }
    // Tactile orbital activation pulse: shakes, softens & briefly staggers incoming enemies WITHOUT insta-deleting
    // the swarm before the player watches their +185% hyper-speed bullet storm mow them down!
    const scale = this.getCurrentHpScale();
    const pulseDmg = Math.round(42 * (1 + (scale - 1) * 0.35));
    for (const e of [...this.enemies]) {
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

  tryTriggerCampaignWaveMod(waveNumForTitle) {
    if (this.mode === 'endless' || this.waveModTriggered || this.waitingForPerkChoice) return false;
    const midWaveTarget = Math.max(2, Math.floor((this.stage?.totalWaves || 4) / 2));
    if (waveNumForTitle < midWaveTarget) return false;
    this.waveModTriggered = true;
    this.waitingForPerkChoice = true;
    this.pendingModKind = 'wave_mod';
    this.paused = true;
    AudioFX.pauseBgm();
    this.clearHybridChoice();
    const seededIds = this.stage?.waveModChoices || [];
    const choices = seededIds.length >= 3
      ? seededIds.map(id => WAVE_MODS.find(m => m.id === id)).filter(Boolean)
      : [...WAVE_MODS].sort(() => Math.random() - 0.5).slice(0, 3);
    this.cb.onEndlessPerkPrompt?.(waveNumForTitle, choices, 'wave_mod');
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
    const curWaveNum = this.currentWaveData?.waveNum || (this.currentWaveIdx + 1);
    if (this.tryTriggerCampaignWaveMod(curWaveNum)) {
      return;
    }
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
    const alive = this.enemies.filter(e => !e.dead);
    const hasBossAlive = alive.some(e => e.def.isBoss);
    return allSpawned && !hasBossAlive && alive.length <= 2;
  }

  applyEndlessPerk(perkId) {
    const kind = this.pendingModKind || 'endless';
    if (kind === 'wave_mod') {
      const mod = WAVE_MODS.find(m => m.id === perkId);
      if (mod) {
        mod.apply(this.perks, this);
        this.activeWaveMods.push(mod.title);
        AudioFX.playOverclock();
        this.showBanner(`✨ 战地改造激活：${mod.icon} ${mod.title}`, 'gold', 2.4);
      }
      this.waitingForPerkChoice = false;
      this.pendingModKind = null;
      this.paused = false;
      AudioFX.resumeBgm();
      this.betweenWaveTimer = 0.65;
      this.cb.onHudUpdate?.(this.getHudSnapshot());
      return;
    }
    const perk = ENDLESS_PERKS.find(p => p.id === perkId);
    if (perk) {
      perk.apply(this.perks, this);
      this.pickedPerks.push(perk.title);
      AudioFX.playOverclock();
      this.showBanner(`✨ 战术强化：${perk.title}`, 'gold', 2.2);
    }
    this.waitingForPerkChoice = false;
    this.pendingModKind = null;
    this.paused = false;
    AudioFX.resumeBgm();
    if (kind === 'endless_start') {
      this.cb.onHudUpdate?.(this.getHudSnapshot());
      return;
    }
    this.saveEndlessCheckpointNow(this.endlessWaveNum + 1);
    this.advanceToNextWave();
    this.cb.onHudUpdate?.(this.getHudSnapshot());
  }

  saveEndlessCheckpointNow(nextWaveOverride = null) {
    if (this.mode !== 'endless' || this.ended) return;
    const waveToSave = Math.max(1, nextWaveOverride ?? this.endlessWaveNum);
    const snap = {
      active: true,
      waveNum: waveToSave,
      seed: this.endlessSeed,
      energy: Math.round(this.energy),
      kills: this.kills,
      overdrive: Math.round(this.overdrive),
      warpCharges: this.warpCharges,
      perks: { ...this.perks },
      pickedPerks: [...this.pickedPerks],
      mowers: this.mowers.map(m => m.used),
      terrainWaveGroup: this.endlessTerrainGroup,
      terrains: this.terrains.map(t => ({
        row: t.row,
        col: t.col,
        kind: t.kind,
        hp: Math.round(t.hp || 0),
        maxHp: Math.round(t.maxHp || 0),
        broken: Boolean(t.broken),
        warnTimer: 0,
      })),
      units: this.units.filter(u => !u.tempTimer).map(u => ({
        id: u.def.id,
        isFusedWushuang: Boolean(u.def.isFusedWushuang),
        row: u.row,
        col: u.col,
        level: u.level,
        hp: Math.round(u.hp),
        shieldHp: Math.round(u.shieldHp || 0),
        fusionRecipeId: u.fusionRecipeId || null,
        hybridMod: u.hybridMod || null,
        upTier: u.upTier || 0,
        reviveUsed: Boolean(u.reviveUsed),
        totalInvested: Math.round(u.totalInvested || this.getUnitCost(u.def)),
      })),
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

      if (this.upDrag) {
        this.upDrag.x = pos.x;
        this.upDrag.y = pos.y;
        if (Math.hypot(pos.x - this.upDrag.startX, pos.y - this.upDrag.startY) > 12) {
          this.upDrag.active = true;
        }
        this.canvas.style.cursor = 'grabbing';
        return;
      }

      if (this.boardDrag) {
        this.boardDrag.curX = pos.x;
        this.boardDrag.curY = pos.y;
        if (!this.boardDrag.active && Math.hypot(pos.x - this.boardDrag.startX, pos.y - this.boardDrag.startY) > 15) {
          this.boardDrag.active = true;
          this.selectedUnit = null;
          this.cb.onUnitInspect?.(null);
        }
        this.canvas.style.cursor = this.boardDrag.active ? 'grabbing' : 'pointer';
        return;
      }

      // HCI Fitts Law: 58px magnetic hover sweep pickup for crystals & tactical supply crates!
      if (this.running && !this.paused) {
        this.tryCollectCrystalsAt(pos.x, pos.y, 58);
        this.tryCollectCratesAt(pos.x, pos.y, 60);
        const overUnit = this.hoverCell && this.selectedCardIdx < 0 && !this.shovelMode && Boolean(this.grid[this.hoverCell.r][this.hoverCell.c]);
        const overUp = this.upCapsules.some(cap => Math.hypot(cap.x - pos.x, cap.y - pos.y) < 36);
        const overPickup = overUp || this.crates.some(cr => Math.hypot(cr.x - pos.x, cr.y - pos.y) < 36) || this.crystals.some(c => !c.collected && Math.hypot(c.x - pos.x, c.y - pos.y) < 34);
        this.canvas.style.cursor = (this.activeSkillTargetingIdx >= 0 || this.warpSourceUnit || this.selectedUpUid)
          ? 'crosshair'
          : (overUnit || overPickup) ? 'pointer' : 'crosshair';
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
      if (this.paused) return;

      // 0. Commander Targeted Active Skill (Black Hole / Railgun)
      if (this.activeSkillTargetingIdx >= 0) {
        const laneR = this.hoverCell ? this.hoverCell.r : Math.max(0, Math.min(ROWS - 1, Math.floor((pos.y - GRID_TOP) / CELL_H)));
        this.executeCommanderSkill(this.activeSkillTargetingIdx, pos.x, pos.y, laneR);
        return;
      }

      // 0.5. Click-to-Equip Selected UP Weapon Capsule
      if (this.selectedUpUid !== null) {
        const clickedSameCap = this.upCapsules.find(c => c.uid === this.selectedUpUid && Math.hypot(c.x - pos.x, c.y - pos.y) <= 44);
        if (clickedSameCap) {
          this.autoApplyUpCapsule(this.selectedUpUid);
          return;
        }
        const cell = this.hoverCell;
        const unitAt = cell ? this.grid[cell.r][cell.c] : null;
        if (unitAt) {
          this.applyUpCapsuleToUnit(this.selectedUpUid, unitAt);
          return;
        }
        this.selectedUpUid = null;
        this.cb.onHudUpdate?.(this.getHudSnapshot());
        return;
      }

      // 0.75. Check UP Weapon Capsule pickup / drag start!
      const hitCap = this.upCapsules.find(c => Math.hypot(c.x - pos.x, c.y - pos.y) <= 42);
      if (hitCap && this.selectedCardIdx < 0 && !this.shovelMode && !this.warpSourceUnit) {
        this.clearHybridChoice();
        this.upDrag = { uid: hitCap.uid, startX: pos.x, startY: pos.y, x: pos.x, y: pos.y, active: false, pointerId: ev.pointerId };
        try { if (ev.pointerId != null) this.canvas.setPointerCapture?.(ev.pointerId); } catch (_) {}
        AudioFX.playClick();
        return;
      }

      // 1. Collect crates & crystals near cursor; NEVER swallow clicks when deploying, shoveling, or warping!
      const isActionMode = this.selectedCardIdx >= 0 || this.shovelMode || Boolean(this.warpSourceUnit);
      if (isActionMode) {
        this.tryCollectCratesAt(pos.x, pos.y, 48);
        this.tryCollectCrystalsAt(pos.x, pos.y, 48);
      } else if (this.tryCollectCratesAt(pos.x, pos.y, 64) || this.tryCollectCrystalsAt(pos.x, pos.y, 64)) {
        return;
      }

      this.clearHybridChoice();

      const cell = this.hoverCell;
      if (!cell) {
        if (this.selectedUnit || this.warpSourceUnit) {
          this.selectedUnit = null;
          this.warpSourceUnit = null;
          this.cb.onUnitInspect?.(null);
        }
        return;
      }

      // 1.5. Popover Click-to-Warp destination pick
      if (this.warpSourceUnit) {
        this.tryWarpOrFuseUnits(this.warpSourceUnit, cell.r, cell.c);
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

      // 3. Deploy selected card (also supports PvZ-Fusion Card-onto-Unit Titan Fusion & Hybrid Mod!)
      if (this.selectedCardIdx >= 0) {
        this.tryDeployAt(this.selectedCardIdx, cell.r, cell.c);
        return;
      }

      // 4. Deployed unit interaction: begin drag-to-warp / drag-to-fuse OR inspect on clean tap!
      const unitAtCell = this.grid[cell.r][cell.c];
      if (unitAtCell) {
        this.boardDrag = {
          unit: unitAtCell,
          startX: pos.x,
          startY: pos.y,
          curX: pos.x,
          curY: pos.y,
          active: false,
          shiftKey: Boolean(ev.shiftKey),
          pointerId: ev.pointerId,
        };
        try { if (ev.pointerId != null) this.canvas.setPointerCapture?.(ev.pointerId); } catch (_) {}
      } else if (this.selectedUnit) {
        this.selectedUnit = null;
        this.cb.onUnitInspect?.(null);
      }
    };

    const clearDrags = () => {
      this.boardDrag = null;
      this.upDrag = null;
      if (this.canvas) this.canvas.style.cursor = 'crosshair';
    };

    const onUp = (ev) => {
      const activePid = this.boardDrag?.pointerId ?? this.upDrag?.pointerId ?? ev.pointerId;
      try { if (activePid != null && this.canvas?.hasPointerCapture?.(activePid)) this.canvas.releasePointerCapture?.(activePid); } catch (_) {}
      if (!this.running || this.ended) {
        clearDrags();
        return;
      }
      const pt = ev.changedTouches ? ev.changedTouches[0] : ev;
      const pos = pt ? this.clientToLogical(pt.clientX, pt.clientY) : this.pointerLogical;
      const cell = this.pointToCell(pos.x, pos.y);

      if (this.upDrag) {
        const ud = this.upDrag;
        this.upDrag = null;
        this.canvas.style.cursor = 'crosshair';
        if (ud.active) {
          const targetU = cell ? this.grid[cell.r][cell.c] : null;
          if (targetU) {
            this.applyUpCapsuleToUnit(ud.uid, targetU);
          } else {
            this.cb.onToast?.('请把 ⚡ UP 胶囊拖到我方战机身上进行武装升级！', 'gold', 1800);
          }
        } else {
          // Tap once to select UP capsule (tap again to auto-apply to strongest fighter!)
          this.selectedUpUid = ud.uid;
          this.cb.onToast?.('⚡ 已拿起 UP 胶囊：点击任意战机升级弹幕（再点一次胶囊自动装配主力）', 'gold', 2400);
          this.cb.onHudUpdate?.(this.getHudSnapshot());
        }
        return;
      }

      if (this.boardDrag) {
        const bd = this.boardDrag;
        this.boardDrag = null;
        this.canvas.style.cursor = 'crosshair';
        const unit = bd.unit;
        if (!this.units.includes(unit)) return;
        if (bd.active) {
          if (cell && (cell.r !== unit.row || cell.c !== unit.col)) {
            this.tryWarpOrFuseUnits(unit, cell.r, cell.c);
          }
          return;
        }
        // Clean tap (no drag): Double-tap or Shift+Click = instant 1-step Overclock; Single-tap = Inspect Popover!
        const nowTs = performance.now();
        const isDoubleTap = this.lastClickUid === unit.uid && (nowTs - this.lastClickTs) < 340;
        this.lastClickUid = unit.uid;
        this.lastClickTs = nowTs;
        if ((bd.shiftKey || isDoubleTap) && unit.level < 3 && !unit.def.isInstant) {
          this.selectedUnit = unit;
          this.overclockUnit(unit.uid);
          return;
        }
        this.selectedUnit = unit;
        AudioFX.playClick();
        this.cb.onUnitInspect?.(this.getUnitInspectData(unit));
      }
    };

    this.canvas.addEventListener('pointermove', onMove);
    this.canvas.addEventListener('pointerdown', onDown);
    this.canvas.addEventListener('pointercancel', clearDrags);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('blur', clearDrags);
    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this.cancelSelection();
    });
    this.canvas.addEventListener('pointerleave', () => {
      if (!this.boardDrag && !this.upDrag) this.hoverCell = null;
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
    const fusionRec = u.fusionRecipeId ? TITAN_FUSION_RECIPES.find(r => r.id === u.fusionRecipeId) : null;
    const modDef = u.hybridMod ? HYBRID_MODS[u.hybridMod] : null;
    const buffs = this.getUnitAuraMultipliers(u);
    const curOc = OVERCLOCK_CONFIG[Math.min(2, Math.max(0, u.level - 1))];
    const liveDps = getUnitEffectiveDps(u.def, u.level, {
      dmgMult: buffs.dmgMult,
      rateMult: buffs.rateMult,
      upTier: u.upTier || 0,
      hybridMod: u.hybridMod || null,
      fusionRecipeId: u.fusionRecipeId || null,
    });
    let nextLiveDps = null;
    if (u.level < 3 && !(u.tempTimer > 0)) {
      const nextOc = OVERCLOCK_CONFIG[u.level];
      nextLiveDps = getUnitEffectiveDps(u.def, u.level + 1, {
        dmgMult: buffs.dmgMult * (nextOc.dmgMult / curOc.dmgMult),
        rateMult: buffs.rateMult * ((nextOc.rateMult || 1) / (curOc.rateMult || 1)),
        upTier: u.upTier || 0,
        hybridMod: u.hybridMod || null,
        fusionRecipeId: u.fusionRecipeId || null,
      });
    }
    return {
      uid: u.uid,
      def: u.def,
      level: u.level,
      hp: Math.round(u.hp),
      maxHp: Math.round(u.maxHp),
      shieldHp: Math.round(u.shieldHp || 0),
      upTier: u.upTier || 0,
      isTemp: Boolean(u.tempTimer > 0),
      liveDps,
      nextLiveDps,
      dealtDmg: Math.round(u.dealtDmg || 0),
      killCount: u.killCount || 0,
      producedEco: Math.round(u.producedEco || 0),
      fusionSkillName: fusionRec ? fusionRec.skillName : null,
      hybridModLabel: modDef ? ((modDef.id === 'gold_mine' && u.def.hp >= 2000) ? `${modDef.icon}${modDef.tankName}` : `${modDef.icon}${modDef.name}`) : null,
      warpCharges: this.warpCharges,
      warpMaxCharges: this.warpMaxCharges,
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
    if (u.tempTimer > 0) {
      AudioFX.playError();
      this.cb.onToast?.('临时空投战神即将返航，无法付费超频！', 'warn');
      return false;
    }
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
    this.applyUnitBonusStats(u);
    u.hp = Math.min(u.maxHp, u.hp + Math.max(0, u.maxHp - oldMax) + Math.round(u.maxHp * 0.25));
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
    if (this.warpSourceUnit === u) this.warpSourceUnit = null;
    if (this.boardDrag?.unit === u) this.boardDrag = null;
    if (this.pendingHybridChoice && (this.pendingHybridChoice.unitA === u || this.pendingHybridChoice.targetUnit === u)) {
      this.clearHybridChoice();
    }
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
      this.cb.onToast?.(`${def.name} 冷却中 (${this.cardCooldowns[cardIdx].toFixed(1)}s)，已保持预选`, 'warn', 1400);
      return false;
    }

    // Instant orbital nuke Titan (m00 雷霆无双 card) can drop ANYWHERE!
    if (def.isInstant) {
      if (this.energy < cost) {
        AudioFX.playError();
        this.cb.onToast?.(`星能不足！还差 ${cost - Math.floor(this.energy)}`, 'warn');
        return false;
      }
      this.energy -= cost;
      this.totalEnergySpent += cost;
      this.cardCooldowns[cardIdx] = this.getUnitCooldown(def);
      this.selectedCardIdx = -1;
      this.executeOrbitalNuke(row, col, def);
      this.cb.onHudUpdate?.(this.getHudSnapshot());
      return true;
    }

    // Terrain deployment check (void_rift & unbroken meteor_bunker block deployment)
    const tr = this.getTerrainAt(row, col);
    if (tr && TERRAIN_DEFS[tr.kind]?.blocksDeploy) {
      AudioFX.playError();
      this.cb.onToast?.(`该格为「${TERRAIN_DEFS[tr.kind].name}」，无法部署战机！`, 'warn');
      return false;
    }

    // PvZ-Fusion Card-onto-Unit Check: Canonical Mars Titan Fusion OR Cross-Class Hybrid Mod!
    const existing = this.grid[row][col];
    if (existing) {
      const recipe = findTitanFusionRecipe(def.id, existing.def.id);
      if (recipe) {
        return this.executeTitanFusion(existing, recipe, null, cost + (recipe.fusionFee || 0), cardIdx);
      }
      const mod = findHybridMod(def, existing);
      if (mod) {
        return this.executeHybridMod(existing, mod, null, cost, cardIdx);
      }
      AudioFX.playError();
      this.cb.onToast?.('该战术格已有战机且不可合体！点击可超频/跃迁，或拖拽兼容战机合体', 'warn');
      return false;
    }

    if (this.energy < cost) {
      AudioFX.playError();
      this.cb.onToast?.(`星能不足！还差 ${cost - Math.floor(this.energy)}`, 'warn');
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

  spawnUnitOnGrid(def, row, col, level = 1, hpOverride = null, totalInvestedOverride = null) {
    const clampedLv = Math.min(3, Math.max(1, level));
    const cfg = OVERCLOCK_CONFIG[clampedLv - 1];
    const maxHp = Math.round(def.hp * cfg.hpMult * this.perks.hpMult);
    let computedInvested = this.getUnitCost(def);
    if (totalInvestedOverride != null && Number.isFinite(totalInvestedOverride)) {
      computedInvested = totalInvestedOverride;
    } else if (clampedLv > 1) {
      for (let lv = 1; lv < clampedLv; lv++) {
        computedInvested += this.getOverclockStepCost(def, lv) || 0;
      }
    }
    const u = {
      uid: this.uidCounter++,
      def,
      row,
      col,
      x: this.colToX(col),
      y: this.rowToY(row),
      level: clampedLv,
      hp: hpOverride != null ? Math.min(maxHp, hpOverride) : maxHp,
      maxHp,
      shieldHp: 0,
      totalInvested: computedInvested,
      fusionRecipeId: null,
      hybridMod: null,
      hybridProduceTimer: 0,
      hybridMineHitAccum: 0,
      upTier: 0,
      warpInvuln: 0,
      tempTimer: 0,
      tempMaxTimer: 0,
      reviveUsed: false,
      fireTimer: 0.25,
      produceTimer: def.firstProduce || def.produceInterval || 0,
      healTimer: def.healInterval || 0,
      specialTimer: def.missileInterval || def.vortexInterval || def.freezeInterval || def.novaInterval || 4.0,
      shotCount: 0,
      rampTargetId: null,
      rampStacks: 0,
      recoil: 0,
      hitFlash: 0,
      empTimer: 0,
      spawnScale: 0.3,
      dealtDmg: 0,
      killCount: 0,
      producedEco: 0,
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
        sprite: def.bulletSprite, spriteSize: 44, ignoreShield: true, life: 0.36, ownerId: def.id,
      });
    }
    this.burstParticles(cx, cy, '#ffe08a', 38);
    this.burstParticles(cx, cy, '#b7a7ff', 28);
    let killCount = 0;
    for (let oi = this.bossOrbs.length - 1; oi >= 0; oi--) {
      const orb = this.bossOrbs[oi];
      if (Math.hypot(orb.x - cx, orb.y - cy) <= radiusPx + 40) {
        this.destroyBossOrb(orb, true);
        this.bossOrbs.splice(oi, 1);
      }
    }
    for (const tr of this.terrains) {
      if (!tr.broken && tr.kind === 'meteor_bunker' && Math.hypot(this.colToX(tr.col) - cx, this.rowToY(tr.row) - cy) <= radiusPx + 40) {
        this.damageTerrainMeteor(tr, dmg);
      }
    }
    for (const e of [...this.enemies]) {
      const d = Math.hypot(e.x - cx, e.y - cy);
      if (d <= radiusPx + e.def.size * 0.4) {
        const beforeDead = e.dead;
        this.damageEnemy(e, dmg, { ignoreShield: true, color: '#ffe08a', bigFloater: true, ownerId: def.id });
        if (!beforeDead && e.dead) killCount++;
        if (!e.dead && !e.def.immuneSlow) {
          e.stunTimer = Math.max(e.stunTimer, def.stunDuration);
        }
      }
    }
    this.spawnFloater(cx, cy - 28, `💥 雷霆无双聚变 · ${dmg}`, '#ffe08a', 18);
    if (killCount >= 6) Platform.unlockAchievements('nuke_ace');
  }

  destroyBossOrb(orb, countered = true) {
    if (!orb) return;
    AudioFX.playBossBreak();
    this.spawnExplosion(orb.x, orb.y, 1.5, orb.kind === 'frost' ? '#38bdf8' : '#fb923c');
    this.burstParticles(orb.x, orb.y, '#ffe08a', 26);
    if (!countered) return;
    const boss = this.enemies.find(e => e.uid === orb.bossUid && !e.dead);
    if (boss) {
      boss.breakStunTimer = Math.max(boss.breakStunTimer || 0, 3.0);
      boss.stunTimer = Math.max(boss.stunTimer || 0, 3.0);
      this.hitstopTimer = 0.06;
      this.screenShake = 11;
      this.spawnExplosion(boss.x, boss.y, 1.4, '#ffe08a');
      this.spawnFloater(boss.x, boss.y - 62, '⚡ 反制破防！首领眩晕 3.0s (+60%易伤)', '#ffe08a', 17);
      this.showBanner(`⚡ 完美反制陨球！首领「${boss.def.name}」破防眩晕 3 秒并承受 +60% 易伤！`, 'gold', 2.4);
      Platform.unlockAchievements('boss_disarm');
    } else {
      this.spawnFloater(orb.x, orb.y - 24, '💥 陨球击碎！', '#ffe08a', 15);
    }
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

  advanceToNextWave(skipTerrainRefresh = false) {
    if (this.mode === 'endless') {
      this.endlessWaveNum += 1;
      const wData = generateEndlessWave(this.endlessWaveNum, this.endlessSeed);
      this.currentWaveData = wData;
      this.currentWaveIdx = this.endlessWaveNum - 1;
      if (wData.map) {
        this.stage.map = wData.map;
        Sprites.get(wData.map);
      }
      // Refresh sector terrains every 5 waves in Endless (never overwrite cells with deployed units or resumed terrains!)
      const nextGroup = Math.floor((this.endlessWaveNum - 1) / 5);
      if (!skipTerrainRefresh && this.endlessWaveNum > 1 && this.endlessWaveNum % 5 === 1 && nextGroup !== this.endlessTerrainGroup) {
        const chId = (nextGroup % 10) + 1;
        const fresh = generateStageTerrains(chId, createRng(hashString(`THUNDER_PVZ_END_TERR_${this.endlessSeed}_${nextGroup}`)), wData.hpScale || 1, 20);
        this.terrains = fresh.filter(tr => !this.grid[tr.row]?.[tr.col]);
        this.endlessTerrainGroup = nextGroup;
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
      // Module C: Activate Void Rift portals on Flag Waves (2.2s visible warning before spawning ambush scouts!)
      for (const tr of this.terrains) {
        if (!tr.broken && tr.kind === 'void_rift') {
          tr.warnTimer = 2.6;
        }
      }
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
    // Smooth Wave 1-2 vanguard ramp: linear ramp across Stage 12..19 into 0.56x/0.78x at Stage 20+ & Daily!
    if (!def.isBoss && !def.isElite) {
      if (this.mode === 'daily') {
        if (this.currentWaveIdx === 0) hpScale *= 0.56;
        else if (this.currentWaveIdx === 1) hpScale *= 0.78;
      } else if (this.mode === 'campaign') {
        const stNum = this.stage?.stageNum || 0;
        if (stNum >= 20) {
          if (this.currentWaveIdx === 0) hpScale *= 0.56;
          else if (this.currentWaveIdx === 1) hpScale *= 0.78;
        } else if (stNum >= 12) {
          const t = (stNum - 11) / 9; // Stage 12 -> 1/9 ... Stage 19 -> 8/9 -> Stage 20 = 1.0
          if (this.currentWaveIdx === 0) hpScale *= (1.0 - 0.44 * t);
          else if (this.currentWaveIdx === 1) hpScale *= (1.0 - 0.22 * t);
        }
      }
    }
    if (isSwarm) hpScale *= 0.50;
    const dmgScale = this.getCurrentDmgScale();
    const spdMult = this.stage?.mutator?.enemySpeedMult || 1.0;

    const hp = Math.round(def.hp * hpScale);
    const armor = isSwarm ? 0 : Math.round((def.armor || 0) * hpScale);
    const shield = isSwarm ? 0 : Math.round((def.shield || 0) * hpScale);

    const safeLane = Math.max(0, Math.min(ROWS - 1, lane));
    const e = {
      uid: this.uidCounter++,
      def,
      isSwarm: Boolean(isSwarm),
      row: safeLane,
      targetRow: safeLane,
      x: xOverride != null ? xOverride : LOGICAL_W + 32,
      y: this.rowToY(safeLane),
      targetY: this.rowToY(safeLane),
      hp, maxHp: hp,
      armor, maxArmor: armor,
      shield, maxShield: shield,
      speed: def.speed * spdMult,
      dps: def.dps * dmgScale,
      dead: false,
      hitFlash: 0,
      hitRecoil: 0,
      smokeTimer: 0,
      burnFxTimer: 0,
      frostFxTimer: 0,
      slowTimer: 0, slowFactor: 0,
      burnTimer: 0, burnDps: 0, burnTickTimer: 0, burnOwnerId: null, burnOwnerUid: null,
      reflectTickTimer: 0, reflectAccum: 0, reflectOwnerId: null, reflectOwnerUid: null,
      vulnTimer: 0, vulnPct: 0,
      stunTimer: 0,
      vaultUsed: false,
      halfEmpUsed: false,
      phaseAccum: 0,
      phaseInvuln: 0,
      abilityTimer: def.fireInterval || def.spawnInterval || def.skillCd || 3.0,
      chargeTimer: def.chargeSkill ? 4.6 : 0,
      skillIndex: 0,
      cruiseX: GRID_LEFT + CELL_W * 7.5 + (Math.random() - 0.5) * 35,
      enraged: false,
      break66Triggered: false,
      break33Triggered: false,
      pendingLaneSwitch: null,
    };
    if (def.isBoss) {
      this.bossInitialHp += (hp + armor + shield);
      // Module E: Destructible Left & Right Wing Sub-Turrets!
      const wingHp = Math.max(380, Math.round(hp * 0.24));
      e.wings = [
        { id: 'L', name: '左翼副炮', offsetY: -36, hp: wingHp, maxHp: wingHp, broken: false },
        { id: 'R', name: '右翼副炮', offsetY: 36, hp: wingHp, maxHp: wingHp, broken: false },
      ];
      e.breakStunTimer = 0;
      e.orbCooldown = 2;
      // Boss Entrance Cinematic Card (non-blocking 2.8s dramatic spotlight + counterplay tip!)
      const counterTip = '新机制：拆毁双侧副炮爆 ⚡UP 胶囊并削弱火力 · 击碎首领陨球可破防眩晕 3s！';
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
  recordUnitStat(unitDefId, dmg = 0, eco = 0, kills = 0, ownerUid = null) {
    if (ownerUid != null) {
      const inst = this.units.find(x => x.uid === ownerUid);
      if (inst) {
        inst.dealtDmg = (inst.dealtDmg || 0) + dmg;
        inst.producedEco = (inst.producedEco || 0) + eco;
        inst.killCount = (inst.killCount || 0) + kills;
      }
    }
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

    // 1. Frost + Flame (冰火交响 — also counts Frost/Flame hybrid mods!)
    const hasFrost = ids.has('p08') || ids.has('m04') || this.units.some(u => u.hybridMod === 'frost_mod' || u.fusionRecipeId === 'fusion_m05');
    const hasFlame = ids.has('p03') || ids.has('p11') || ids.has('m06') || this.units.some(u => u.hybridMod === 'flame_mod' || u.fusionRecipeId === 'fusion_m01' || u.fusionRecipeId === 'fusion_m07');
    if (hasFrost && hasFlame) next.push('frost_fire');

    // 2. Hyper Grid (超导矩阵): >=2 distinct Piercing/Laser/Lightning
    const techIds = ['p02', 'p05', 'p14', 'm03', 'm07', 'm00'].filter(id => ids.has(id) && (id !== 'm00' || this.units.some(u => u.def.isFusedWushuang)));
    if (techIds.length >= 2 || (techIds.length >= 1 && this.units.some(u => u.hybridMod === 'storm_mod' || u.hybridMod === 'pierce_mod'))) next.push('hyper_grid');

    // 3. Vanguard Link (铁壁联防): Tank (or Aegis-modded unit) with an ally directly behind (col - 1)
    const links = [];
    for (const u of this.units) {
      if ((u.def.hp >= 2000 || u.hybridMod === 'aegis_mod') && u.col > 0) {
        const back = this.grid[u.row]?.[u.col - 1];
        if (back && !back.def.isInstant) {
          links.push({ tank: u, ally: back });
        }
      }
    }
    this.vanguardLinks = links;
    if (links.length > 0) next.push('vanguard_link');

    // 4. Titan Resonance (战神共鸣): >=2 distinct Mars Titans on board (includes permanent Fused m00!)
    const titanIds = new Set(
      this.units
        .filter(u => u.def.isTitan && (!u.def.isInstant || u.isFused || u.fusionRecipeId || u.def.isFusedWushuang))
        .map(u => u.def.id)
    );
    if (titanIds.size >= 2) next.push('titan_ascend');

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
    AudioFX.playDropAlert(false);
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

  spawnHitSpark(x, y, color = '#ffe08a', scale = 1.0) {
    if (this.hitSparks.length > 42) this.hitSparks.shift();
    this.hitSparks.push({ x, y, color, scale, rot: Math.random() * Math.PI, life: 0.14, maxLife: 0.14 });
  }

  spawnDebris(x, y, color = '#ffe08a', count = 8) {
    for (let i = 0; i < count; i++) {
      if (this.debris.length > 70) this.debris.shift();
      const ang = Math.random() * Math.PI * 2;
      const spd = 75 + Math.random() * 190;
      this.debris.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 45,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 14,
        w: 4 + Math.random() * 5,
        h: 2.5 + Math.random() * 3.5,
        color,
        life: 0.36 + Math.random() * 0.28,
        maxLife: 0.64,
      });
    }
  }

  spawnSmokePuff(x, y, kind = 'smoke') {
    if (this.smokePuffs.length > 56) this.smokePuffs.shift();
    this.smokePuffs.push({
      x: x + (Math.random() - 0.5) * 18,
      y: y + (Math.random() - 0.5) * 14,
      vx: kind === 'smoke' ? (16 + Math.random() * 18) : (Math.random() - 0.5) * 26,
      vy: kind === 'frost' ? (14 + Math.random() * 18) : (-22 - Math.random() * 26),
      r: kind === 'smoke' ? (5 + Math.random() * 5) : (2.5 + Math.random() * 2.5),
      kind,
      life: kind === 'smoke' ? 0.55 : 0.38,
      maxLife: kind === 'smoke' ? 0.55 : 0.38,
    });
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
      autoDelay: 1.15,
    });
  }

  tryCollectCrystalsAt(lx, ly, radius = 56) {
    let any = false;
    for (const c of this.crystals) {
      if (c.collected) continue;
      if (Math.hypot(c.x - lx, c.y - ly) <= radius) {
        this.collectCrystal(c, true);
        any = true;
      }
    }
    return any;
  }

  collectCrystal(c, manual = false) {
    if (c.collected) return;
    c.collected = true;
    c.startX = c.x;
    c.startY = c.y;
    c.collectT = 0;
    // Active manual mid-air snatch before settling/auto-magnet -> +25% Energy Crit & 2x Overdrive Charge!
    const isMidAirGrab = manual && (c.y < c.targetY - 2 || c.autoDelay > 0.12);
    if (isMidAirGrab) {
      const bonusVal = Math.max(5, Math.round(c.value * 0.25));
      const finalVal = c.value + bonusVal;
      this.energy = Math.min(9999, this.energy + finalVal);
      this.addOverdrive(6.4);
      AudioFX.playGrabCrystal();
      this.burstParticles(c.x, c.y, '#ffe08a', 10);
      this.burstParticles(c.x, c.y, '#38e0ff', 6);
      this.spawnFloater(c.x, c.y - 16, `⚡抢收 +${finalVal}!`, '#ffe08a', 15);
    } else {
      this.energy = Math.min(9999, this.energy + c.value);
      this.addOverdrive(3.2);
      AudioFX.playCrystal();
      this.spawnFloater(c.x, c.y - 12, `+${c.value}`, '#ffe08a', 13);
    }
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
        // Sub-step physics when dt > 0.033s (e.g. 2x speed Overdrive) to eliminate fast projectile tunneling!
        const steps = dt > 0.033 ? Math.min(4, Math.ceil(dt / 0.033)) : 1;
        const subDt = dt / steps;
        for (let s = 0; s < steps; s++) {
          if (this.paused || this.ended) break;
          this.update(subDt);
        }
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
    if (this.fusionBanner) {
      this.fusionBanner.life -= dt;
      if (this.fusionBanner.life <= 0) this.fusionBanner = null;
    }
    if (this.hugeWaveAlert) {
      this.hugeWaveAlert.life -= dt;
      if (this.hugeWaveAlert.life <= 0) this.hugeWaveAlert = null;
    }
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.comboCount = 0;
    }

    // Overdrive countdown & 3-tier Electronic-Rock BGM Intensity (0=Normal, 1=Wave/Elite, 2=Overdrive/Boss)
    if (this.overdriveTimer > 0) {
      this.overdriveTimer = Math.max(0, this.overdriveTimer - dt);
    }
    const bgmTier = (this.overdriveTimer > 0 || this.enemies.some(e => !e.dead && e.def.isBoss))
      ? 2
      : (this.hugeWaveAlert || this.enemies.some(e => !e.dead && e.def.isElite))
        ? 1
        : 0;
    AudioFX.setBgmIntensity(bgmTier);

    // Module B: Tactical Warp Charge Recharge
    if (this.warpCharges < this.warpMaxCharges) {
      const wCd = this.getWarpCooldown();
      this.warpChargeTimer += dt;
      if (this.warpChargeTimer >= wCd) {
        this.warpChargeTimer -= wCd;
        this.warpCharges = Math.min(this.warpMaxCharges, this.warpCharges + 1);
      }
    } else {
      this.warpChargeTimer = 0;
    }

    // Module D: Commander Active Skill Cooldowns & Chronostasis Time-Stop!
    for (let si = 0; si < this.skillCooldowns.length; si++) {
      if (this.skillCooldowns[si] > 0) {
        this.skillCooldowns[si] = Math.max(0, this.skillCooldowns[si] - dt);
      }
    }
    if (this.timeStopTimer > 0) {
      this.timeStopTimer = Math.max(0, this.timeStopTimer - dt);
    }

    // Module C: Periodic Auto Gravity Well wave mod
    if (this.perks.autoGravityWell) {
      const aliveForWell = this.enemies.filter(e => !e.dead);
      if (aliveForWell.length > 0) {
        this.autoGravityTimer -= dt;
        if (this.autoGravityTimer <= 0) {
          this.autoGravityTimer = 12.0;
          const target = aliveForWell[Math.floor(aliveForWell.length / 2)] || aliveForWell[0];
          if (target) {
            const scale = this.getCurrentHpScale();
            this.blackHoles.push({
              x: Math.min(LOGICAL_W - 60, Math.max(GRID_LEFT + 120, target.x)),
              y: this.rowToY(2),
              radius: CELL_W * 2.1,
              life: 1.8,
              maxLife: 1.8,
              dps: Math.round(48 * (1 + (scale - 1) * 0.45)),
              tickTimer: 0,
            });
            this.spawnFloater(target.x, this.rowToY(2) - 34, '🌀 引力井聚怪！', '#c4b5fd', 14);
          }
        }
      }
    }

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
    const starSpdMult = this.timeStopTimer > 0 ? 0.12 : (this.overdriveTimer > 0 ? 4.2 : 1.0);
    for (const st of this.stars) {
      st.x -= st.spd * starSpdMult * dt;
      if (st.x < 0) { st.x = LOGICAL_W; st.y = Math.random() * LOGICAL_H; }
    }

    // Wave spawning logic (paused while Time-Stop is active so player gets pure advantage!)
    if (this.timeStopTimer <= 0) {
      this.updateWaves(dt);
    }

    // Update units (always active even during Time-Stop!)
    this.updateUnits(dt);

    // Update Black Holes & UP Capsules & Void Rift Terrains
    this.updateBlackHoles(dt);
    this.updateUpCapsules(dt);
    this.updateTerrains(dt);

    // Update projectiles (friendly always move; enemy bullets/orbs/enemies freeze during Time-Stop!)
    this.updateProjectiles(dt);
    if (this.timeStopTimer <= 0) {
      this.updateEnemyBullets(dt);
      this.updateBossOrbs(dt);
      this.updateTelegraphs(dt);
      this.updateEnemies(dt);
    } else {
      // During Time-Stop: still splice dead enemies immediately so Boss bars clear & victory triggers!
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        if (this.enemies[i].dead) this.enemies.splice(i, 1);
      }
      const w = this.currentWaveData;
      if (
        this.mode !== 'endless'
        && w
        && this.currentWaveIdx >= this.stage.waves.length - 1
        && this.waveSpawnedCount >= w.spawns.length
        && this.enemies.length === 0
      ) {
        this.finishBattle(true);
        return;
      }
    }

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
      this.spawnedTotalCount += 1;
      this.spawnEnemy(sp.type, sp.lane, null, Boolean(sp.isSwarm));
    }

    const allSpawned = this.waveSpawnedCount >= w.spawns.length;
    if (!allSpawned) return;

    const hasBoss = this.enemies.some(e => !e.dead && e.def.isBoss);
    const aliveCount = this.enemies.filter(e => !e.dead).length;

    // Check wave completion
    if (this.mode === 'endless') {
      if (aliveCount === 0) {
        const clearedWave = this.endlessWaveNum;
        Platform.submitEndlessWave(clearedWave, this.kills);
        if (clearedWave >= 10) Platform.unlockAchievements('endless_10');
        if (clearedWave >= 25) Platform.unlockAchievements('endless_25');
        if (clearedWave >= 50) Platform.unlockAchievements('endless_50');
        // Every 5th wave -> Save checkpoint FIRST, then open Rogue 3-Choose-1 Tactical Supply!
        if (clearedWave % 5 === 0) {
          this.saveEndlessCheckpointNow(this.endlessWaveNum + 1);
          this.waitingForPerkChoice = true;
          this.pendingModKind = 'endless';
          this.paused = true;
          AudioFX.pauseBgm();
          this.clearHybridChoice();
          const choices = [...ENDLESS_PERKS].sort(() => Math.random() - 0.5).slice(0, 3);
          this.cb.onEndlessPerkPrompt?.(clearedWave, choices, 'endless');
        } else {
          this.saveEndlessCheckpointNow(this.endlessWaveNum + 1);
          this.betweenWaveTimer = 1.85;
        }
      }
    } else {
      const isLastWave = this.currentWaveIdx >= this.stage.waves.length - 1;
      if (isLastWave) {
        if (aliveCount === 0) {
          this.finishBattle(true);
        }
      } else {
        // Module C: Mid-battle Campaign / Daily 3-Choose-1 Tactical Field Mod!
        if (aliveCount === 0) {
          if (this.tryTriggerCampaignWaveMod(w.waveNum)) return;
          // Zero dead-air pacing: advance smoothly 1.35s after board clear!
          this.betweenWaveTimer = 1.35;
        } else if (!hasBoss && this.waveElapsed >= w.duration) {
          if (this.tryTriggerCampaignWaveMod(w.waveNum)) return;
          this.advanceToNextWave();
        }
      }
    }
  }

  updateBlackHoles(dt) {
    for (let i = this.blackHoles.length - 1; i >= 0; i--) {
      const bh = this.blackHoles[i];
      bh.life -= dt;
      bh.tickTimer = (bh.tickTimer || 0) + dt;
      const doTick = bh.tickTimer >= 0.25;
      if (doTick) bh.tickTimer -= 0.25;
      for (const e of [...this.enemies]) {
        if (e.dead) continue;
        const dx = bh.x - e.x, dy = bh.y - e.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= bh.radius) {
          if (!e.def.isBoss && dist > 10) {
            const pull = Math.min(dist, 220 * dt);
            e.x = Math.max(GRID_LEFT + 34, Math.min(LOGICAL_W - 24, e.x + (dx / dist) * pull));
            e.y += (dy / dist) * pull;
            const nearestR = Math.max(0, Math.min(ROWS - 1, Math.round((e.y - GRID_TOP - CELL_H / 2) / CELL_H)));
            e.row = nearestR;
            e.targetY = this.rowToY(nearestR);
          }
          if (!e.def.immuneSlow) {
            e.slowFactor = Math.max(e.slowFactor || 0, 0.50);
            e.slowTimer = Math.max(e.slowTimer || 0, 0.45);
          }
          if (doTick) {
            this.damageEnemy(e, Math.max(1, Math.round(bh.dps * 0.25)), { ignoreShield: true, isDot: true, color: '#c4b5fd' });
          }
        }
      }
      if (bh.life <= 0) this.blackHoles.splice(i, 1);
    }
  }

  updateUpCapsules(dt) {
    for (let i = this.upCapsules.length - 1; i >= 0; i--) {
      const cap = this.upCapsules[i];
      if (cap.y < cap.targetY) cap.y = Math.min(cap.targetY, cap.y + 82 * dt);
      cap.life -= dt;
      if (cap.life <= 0) {
        // Never waste a dropped UP capsule — auto-equip to strongest eligible fighter if player was too busy!
        if (this.selectedUpUid === cap.uid) this.selectedUpUid = null;
        if (!this.autoApplyUpCapsule(cap.uid)) {
          this.upCapsules.splice(i, 1);
        }
      }
    }
  }

  updateTerrains(dt) {
    if (this.timeStopTimer > 0) return;
    for (const tr of this.terrains) {
      if (tr.broken) continue;
      if (tr.kind === 'void_rift' && tr.warnTimer > 0) {
        tr.warnTimer -= dt;
        if (tr.warnTimer <= 0) {
          tr.warnTimer = 0;
          const x = this.colToX(tr.col);
          const ambType = (this.stage?.chapterId || 1) >= 6 ? 'c04' : 'c03';
          this.spawnEnemy(ambType, tr.row, x);
          this.burstParticles(x, this.rowToY(tr.row), '#c084fc', 16);
          this.spawnFloater(x, this.rowToY(tr.row) - 24, '🌀 虚空裂隙突袭！', '#c084fc', 13);
        }
      }
    }
  }

  updateBossOrbs(dt) {
    for (let i = this.bossOrbs.length - 1; i >= 0; i--) {
      const orb = this.bossOrbs[i];
      orb.x -= orb.speed * dt;
      // Check collision with deployed units along its lane
      for (const u of [...this.units]) {
        if (u.row === orb.row && Math.abs(u.x - orb.x) <= 38) {
          this.damageUnit(u, orb.dmg);
          this.burstParticles(orb.x, orb.y, orb.kind === 'frost' ? '#38bdf8' : '#fb923c', 18);
          this.spawnFloater(u.x, u.y - 26, orb.kind === 'frost' ? '❄️ 冰封陨球冲击!' : '🔥 烈焰陨球冲击!', '#ff8aa0', 14);
          this.destroyBossOrb(orb, false);
          this.bossOrbs.splice(i, 1);
          break;
        }
      }
      if (!this.bossOrbs[i]) continue;
      if (orb.x <= GRID_LEFT - 14) {
        this.bossOrbs.splice(i, 1);
      }
    }
  }

  getUnitAuraMultipliers(u) {
    let rateBonus = 0;
    let laneRateStack = 0;
    let dmgBonus = 0;
    // Check nearby m07 (游星骇客) 3x3 aura and same-lane m08 (幻翎千影) aura (capped at +30%)
    for (const ally of this.units) {
      if (ally === u) continue;
      if (ally.def.auraRateBonus) {
        if (Math.abs(ally.row - u.row) <= 1 && Math.abs(ally.col - u.col) <= 1) {
          rateBonus = Math.max(rateBonus, ally.def.auraRateBonus);
          const aDmg = ally.fusionRecipeId === 'fusion_m07' ? 0.35 : (ally.def.auraDmgBonus || 0);
          dmgBonus = Math.max(dmgBonus, aDmg);
        }
      }
      if (ally.def.laneRateBonus && ally.row === u.row) {
        laneRateStack = Math.min(0.30, laneRateStack + ally.def.laneRateBonus);
      }
    }
    rateBonus += laneRateStack;
    // Sector Terrain tile bonuses (Module C)!
    const tr = this.getTerrainAt(u.row, u.col);
    let terrainEcoMult = 1.0;
    let terrainOdMult = 1.0;
    if (tr) {
      if (tr.kind === 'superconduct') {
        terrainEcoMult = 1.55;
        terrainOdMult = 1.80;
      } else if (tr.kind === 'cryo_lane') {
        const isFrostUnit = u.def.id === 'p08' || u.def.id === 'm04' || u.hybridMod === 'frost_mod' || u.fusionRecipeId === 'fusion_m05';
        if (isFrostUnit) rateBonus += 0.45;
      } else if (tr.kind === 'magma_overdrive') {
        dmgBonus += 0.50;
      }
    }
    // Hybrid Flame Mod (+15% dmg)
    if (u.hybridMod === 'flame_mod') dmgBonus += 0.15;
    // UP Capsule Weapon Evolution (Lv.1 +35% dmg/+18% rate, Lv.2 MAX +75% dmg/+35% rate!)
    const upTier = u.upTier || 0;
    const upDmgMult = upTier >= 2 ? 1.75 : upTier === 1 ? 1.35 : 1.0;
    const upRateMult = upTier >= 2 ? 1.35 : upTier === 1 ? 1.18 : 1.0;
    // Check nearby b05 EMP slow aura (ignore dead enemies during Time-Stop!)
    let empSlow = 1.0;
    for (const e of this.enemies) {
      if (!e.dead && e.def.ability === 'emp_aura' && Math.hypot(e.x - u.x, e.y - u.y) <= CELL_W * 1.75) {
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
      rateMult: (1 + rateBonus) * (oc.rateMult || 1.0) * upRateMult * this.perks.rateMult * odRate * empSlow,
      dmgMult: oc.dmgMult * (1 + dmgBonus) * upDmgMult * this.perks.dmgMult * odDmg,
      ecoMult: oc.ecoMult * terrainEcoMult,
      odMult: terrainOdMult,
      buffed: rateBonus > 0 || dmgBonus > 0 || upTier > 0 || Boolean(tr),
    };
  }

  updateUnits(dt) {
    for (let ui = this.units.length - 1; ui >= 0; ui--) {
      const u = this.units[ui];
      if (!u) continue;
      if (u.spawnScale < 1) u.spawnScale = Math.min(1, u.spawnScale + dt * 5.5);
      if (u.recoil > 0) u.recoil = Math.max(0, u.recoil - dt * 28);
      if (u.hitFlash > 0) u.hitFlash = Math.max(0, u.hitFlash - dt);
      if (u.warpInvuln > 0) u.warpInvuln = Math.max(0, u.warpInvuln - dt);

      // Temporary Airdrop Titan duration countdown
      if (u.tempTimer > 0) {
        u.tempTimer -= dt;
        if (u.tempTimer <= 0) {
          if (this.grid[u.row]?.[u.col] === u) this.grid[u.row][u.col] = null;
          this.units.splice(ui, 1);
          if (this.warpSourceUnit === u) this.warpSourceUnit = null;
          if (this.boardDrag?.unit === u) this.boardDrag = null;
          if (this.pendingHybridChoice && (this.pendingHybridChoice.unitA === u || this.pendingHybridChoice.targetUnit === u)) {
            this.clearHybridChoice();
          }
          if (this.selectedUnit === u) {
            this.selectedUnit = null;
            this.cb.onUnitInspect?.(null);
          }
          this.burstParticles(u.x, u.y, '#ffe08a', 14);
          this.spawnFloater(u.x, u.y - 22, '👑 原型战神返航！', '#ffe08a', 13);
          this.recomputeSynergies(true);
          continue;
        }
      }

      // Magma Overdrive Terrain heat drain (14 HP/s, absorbed by shields or healed by p10!)
      const tileTr = this.getTerrainAt(u.row, u.col);
      if (tileTr && tileTr.kind === 'magma_overdrive' && u.warpInvuln <= 0) {
        this.damageUnit(u, 14 * dt, true);
        if (!this.units.includes(u)) continue;
      }

      if (u.empTimer > 0) {
        u.empTimer = Math.max(0, u.empTimer - dt);
        continue;
      }

      const buffs = this.getUnitAuraMultipliers(u);
      u.isAuraBuffed = buffs.buffed;

      // Energy production (p06, p10, m04 + Fused m02/m03/m05 passives!)
      const prodAmt = u.def.produceAmount
        || (u.fusionRecipeId === 'fusion_m02' ? 25 : u.fusionRecipeId === 'fusion_m03' ? 25 : u.fusionRecipeId === 'fusion_m05' ? 35 : 0);
      const prodInterval = u.def.produceInterval || (u.fusionRecipeId === 'fusion_m02' ? 9.0 : 10.0);
      if (prodAmt > 0) {
        u.produceTimer -= dt * (this.overdriveTimer > 0 ? 1.5 : 1.0);
        if (u.produceTimer <= 0) {
          u.produceTimer = prodInterval;
          const amount = Math.round(prodAmt * buffs.ecoMult);
          this.spawnCrystal(u.x + 8, u.y - 10, amount, false);
          this.recordUnitStat(u.def.id, 0, Math.round(amount * this.perks.energyMult), 0, u.uid);
          this.burstParticles(u.x, u.y, '#ffe08a', 6);
        }
      }

      // Hybrid Gold-Mine Mod periodic crystal generation!
      if (u.hybridMod === 'gold_mine') {
        u.hybridProduceTimer = (u.hybridProduceTimer || 4.5) - dt * (this.overdriveTimer > 0 ? 1.4 : 1.0);
        if (u.hybridProduceTimer <= 0) {
          u.hybridProduceTimer = 9.5;
          const amt = Math.round(25 * buffs.ecoMult);
          this.spawnCrystal(u.x + 8, u.y - 12, amt, false);
          this.recordUnitStat(u.def.id, 0, Math.round(amt * this.perks.energyMult), 0, u.uid);
        }
      }

      // Adjacent healing (p10 星河守望 + Fused m05/m06 passives!)
      const healAmt = u.def.healAmount || ((u.fusionRecipeId === 'fusion_m05' || u.fusionRecipeId === 'fusion_m06') ? 30 : 0);
      if (healAmt > 0) {
        u.healTimer -= dt;
        if (u.healTimer <= 0) {
          u.healTimer = u.def.healInterval || 3.2;
          const heal = Math.round(healAmt * buffs.ecoMult);
          for (const ally of this.units) {
            if (Math.abs(ally.row - u.row) <= 1 && Math.abs(ally.col - u.col) <= 1 && ally.hp < ally.maxHp) {
              ally.hp = Math.min(ally.maxHp, ally.hp + heal);
              this.spawnFloater(ally.x, ally.y - 18, `+${heal}`, '#34d399', 11);
            }
          }
        }
      }

      // Titan periodic specials (including Fused m00 雷霆无双 8-way Star-Core Mini-Nova!)
      if (u.def.pattern === 'wushuang_titan') {
        u.specialTimer -= dt;
        const aliveE = this.enemies.filter(e => !e.dead);
        if (u.specialTimer <= 0 && aliveE.length > 0) {
          u.specialTimer = u.def.novaInterval || 5.5;
          const tgt = aliveE.find(e => e.row === u.row && e.x > u.x) || aliveE[0];
          if (tgt) {
            const nDmg = Math.round((u.def.novaDamage || 245) * buffs.dmgMult);
            this.beams.push({ type: 'ring', x: tgt.x, y: tgt.y, radius: CELL_W * 1.45, color: '#b7a7ff', life: 0.42, maxLife: 0.42 });
            for (let k = 0; k < 8; k++) {
              const ang = (k / 8) * Math.PI * 2;
              this.projectiles.push({
                x: tgt.x, y: tgt.y, vx: Math.cos(ang) * 440, vy: Math.sin(ang) * 440,
                dmg: Math.round(nDmg * 0.25), color: '#b7a7ff', radius: 11, kind: 'free_bolt',
                sprite: u.def.bulletSprite, spriteSize: 38, ignoreShield: true, life: 0.34, ownerId: u.def.id, ownerUid: u.uid, odMult: buffs.odMult || 1.0,
              });
            }
            for (const e of [...this.enemies]) {
              if (!e.dead && Math.hypot(e.x - tgt.x, e.y - tgt.y) <= CELL_W * 1.5) {
                this.damageEnemy(e, nDmg, { ignoreShield: true, color: '#ffe08a', bigFloater: true, ownerId: u.def.id, ownerUid: u.uid, odMult: buffs.odMult });
              }
            }
            AudioFX.playExplosion(false);
          }
        }
      } else if (u.def.pattern === 'glacier_lord') {
        u.specialTimer -= dt;
        const aliveE = this.enemies.filter(e => !e.dead);
        if (u.specialTimer <= 0 && aliveE.length > 0) {
          u.specialTimer = u.def.freezeInterval;
          const target = aliveE.find(e => e.row === u.row && e.x > u.x) || aliveE[0];
          if (target) {
            this.beams.push({ type: 'ring', x: target.x, y: target.y, radius: CELL_W * 1.65, color: '#38bdf8', life: 0.45, maxLife: 0.45 });
            for (const e of [...this.enemies]) {
              if (!e.dead && Math.hypot(e.x - target.x, e.y - target.y) <= CELL_W * 1.75) {
                const shatterBonus = u.fusionRecipeId === 'fusion_m04' ? 1.55 : 1.0;
                this.damageEnemy(e, Math.round(65 * shatterBonus * buffs.dmgMult), { color: '#38bdf8', ownerId: u.def.id, ownerUid: u.uid, odMult: buffs.odMult });
                if (!e.dead && !e.def.immuneSlow) e.stunTimer = Math.max(e.stunTimer, u.def.freezeDuration);
              }
            }
            // Fused m04 凛冬之志 drops bonus crystal on freeze shatter!
            if (u.fusionRecipeId === 'fusion_m04') {
              this.spawnCrystal(target.x, target.y, 25, false);
            }
            AudioFX.playShot('frost');
          }
        }
      } else if (u.def.pattern === 'freedom_barrage') {
        u.specialTimer -= dt * buffs.rateMult;
        const aliveE = this.enemies.filter(e => !e.dead);
        if (u.specialTimer <= 0 && aliveE.length > 0) {
          u.specialTimer = u.def.missileInterval;
          const sorted = [...aliveE].sort((a, b) => a.x - b.x);
          const extraPierce = ((u.upTier || 0) >= 2 ? 1 : 0) + (this.overdriveTimer > 0 ? 2 : 0);
          for (let k = 0; k < u.def.missileCount; k++) {
            const tgt = sorted[k % sorted.length];
            this.projectiles.push({
              x: u.x + 18, y: u.y + (k - 1.5) * 14, vx: 380, vy: (k - 1.5) * 55,
              dmg: Math.round(u.def.missileDamage * buffs.dmgMult),
              color: '#fb7185', radius: 9, kind: 'homing', targetId: tgt.uid,
              ownerId: u.def.id, ownerUid: u.uid, odMult: buffs.odMult || 1.0,
              sprite: u.def.subBulletSprite || u.def.bulletSprite, spriteSize: 44,
              splashRadius: 56, splashDmg: Math.round(u.def.missileDamage * 0.45 * buffs.dmgMult),
              vulnPct: u.fusionRecipeId === 'fusion_m02' ? 0.15 : 0, vulnDuration: 3.5,
              pierceLeft: 1 + extraPierce,
              hitSet: extraPierce > 0 ? new Set() : null,
            });
          }
          AudioFX.playShot('missile');
        }
      } else if (u.def.pattern === 'gravity_star') {
        u.specialTimer -= dt;
        if (u.specialTimer <= 0) {
          const laneTargets = this.enemies.filter(e => !e.dead && (e.row === u.row || (e.def.isBoss && Math.abs(e.y - u.y) <= CELL_H * 0.92)) && e.x > u.x && e.x < LOGICAL_W - 10);
          const tgt = laneTargets.sort((a, b) => a.x - b.x)[0];
          if (tgt) {
            u.specialTimer = u.def.vortexInterval;
            this.beams.push({ type: 'ring', x: tgt.x, y: tgt.y, radius: CELL_W * 1.35, color: '#818cf8', life: 0.5, maxLife: 0.5 });
            for (const e of [...this.enemies]) {
              if (!e.dead && Math.hypot(e.x - tgt.x, e.y - tgt.y) <= CELL_W * 1.45) {
                this.damageEnemy(e, Math.round(u.def.vortexDamage * buffs.dmgMult), {
                  ignoreShield: true, color: '#a78bfa', ownerId: u.def.id, ownerUid: u.uid, odMult: buffs.odMult,
                  slowFactor: u.fusionRecipeId === 'fusion_m05' ? 0.40 : 0, slowDuration: 3.5,
                });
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
        this._currentShooterUid = u.uid;
        this._currentShooterOdMult = buffs.odMult || 1.0;
        const beforeProj = this.projectiles.length;
        const fired = this.fireUnitWeapon(u, buffs);
        // Apply Fusion Passives, Hybrid Mods, UP Barrage Pierce & Overdrive Pierce to all newly fired projectiles!
        for (let pi = beforeProj; pi < this.projectiles.length; pi++) {
          const pr = this.projectiles[pi];
          pr.ownerId = u.def.id;
          pr.ownerUid = u.uid;
          pr.odMult = buffs.odMult || 1.0;
          if (u.hybridMod === 'frost_mod') {
            pr.slowFactor = Math.max(pr.slowFactor || 0, 0.35);
            pr.slowDuration = Math.max(pr.slowDuration || 0, 3.5);
          } else if (u.hybridMod === 'flame_mod') {
            pr.burnDps = Math.max(pr.burnDps || 0, Math.round(22 * buffs.dmgMult));
            pr.burnDuration = Math.max(pr.burnDuration || 0, 3.0);
            pr.isFlame = true;
          } else if (u.hybridMod === 'pierce_mod') {
            pr.ignoreShield = true;
            pr.pierceLeft = (pr.pierceLeft || 1) + 1;
            if (!pr.hitSet) pr.hitSet = new Set();
            pr.vulnPct = Math.max(pr.vulnPct || 0, 0.15);
            pr.vulnDuration = Math.max(pr.vulnDuration || 0, 3.5);
          }
          if (u.fusionRecipeId === 'fusion_m02') {
            pr.vulnPct = Math.max(pr.vulnPct || 0, 0.15);
            pr.vulnDuration = Math.max(pr.vulnDuration || 0, 3.5);
          } else if (u.fusionRecipeId === 'fusion_m03') {
            pr.executePct = Math.max(pr.executePct || 0, 0.20);
          } else if (u.fusionRecipeId === 'fusion_m08') {
            pr.slowFactor = Math.max(pr.slowFactor || 0, 0.25);
            pr.slowDuration = Math.max(pr.slowDuration || 0, 2.5);
          }
          if ((u.upTier || 0) >= 2) {
            pr.pierceLeft = (pr.pierceLeft || 1) + 1;
            if (!pr.hitSet) pr.hitSet = new Set();
          }
          // Overdrive Musou Pierce: ALL projectiles gain +2 pierce during Overdrive to shred dense packs!
          if (this.overdriveTimer > 0) {
            pr.pierceLeft = (pr.pierceLeft || 1) + 2;
            if (!pr.hitSet) pr.hitSet = new Set();
          }
        }
        this._currentShooterId = null;
        this._currentShooterUid = null;
        this._currentShooterOdMult = 1.0;
        if (fired) {
          u.totalShotsFired = (u.totalShotsFired || 0) + 1;

          // Hybrid Storm Mod: every 3rd shot arcs 2-chain lightning!
          if (u.hybridMod === 'storm_mod' && u.totalShotsFired % 3 === 0) {
            const firstTgt = this.findLaneEnemiesAhead(u, 9.5)[0] || this.enemies.find(e => !e.dead);
            if (firstTgt) {
              const sDmg = Math.round(u.def.atk * 0.9 * buffs.dmgMult);
              let cur = firstTgt, px = u.x + 22, py = u.y;
              const vis = new Set();
              for (let hop = 0; hop < 2 && cur; hop++) {
                vis.add(cur.uid);
                this.beams.push({ x1: px, y1: py, x2: cur.x, y2: cur.y, color: '#60a5fa', width: 9, life: 0.2, maxLife: 0.2, jagged: true });
                this.damageEnemy(cur, sDmg, { ignoreShield: true, color: '#93c5fd', ownerId: u.def.id, ownerUid: u.uid, odMult: buffs.odMult });
                if (!cur.def.immuneSlow) cur.stunTimer = Math.max(cur.stunTimer, 0.2);
                px = cur.x; py = cur.y;
                cur = this.enemies.find(cand => !cand.dead && !vis.has(cand.uid) && Math.hypot(cand.x - px, cand.y - py) <= CELL_W * 2.5) || null;
              }
            }
          }

          // UP Capsule Visible Wide Barrage Expansion (Lv.1 +2 spread, Lv.2 MAX +4 wide radiant fan!)
          if ((u.upTier || 0) >= 1 && !u.def.isInstant) {
            const upAngs = u.upTier >= 2 ? [-0.17, -0.08, 0.08, 0.17] : [-0.10, 0.10];
            const upBoltDmg = Math.max(10, Math.round(u.def.atk * buffs.dmgMult * (u.upTier >= 2 ? 0.34 : 0.28)));
            const upSprite = u.def.bzBulletSprite || u.def.bulletSprite;
            for (const ang of upAngs) {
              this.projectiles.push({
                x: u.x + 24, y: u.y,
                vx: Math.cos(ang) * 620, vy: Math.sin(ang) * 620,
                dmg: upBoltDmg, color: u.upTier >= 2 ? '#ffe08a' : '#38e0ff',
                radius: 8, kind: 'free_bolt', sprite: upSprite, spriteSize: u.upTier >= 2 ? 38 : 34,
                ownerId: u.def.id, ownerUid: u.uid, odMult: buffs.odMult || 1.0,
                pierceLeft: u.upTier >= 2 ? 2 : 1, hitSet: u.upTier >= 2 ? new Set() : null,
                slowFactor: (u.hybridMod === 'frost_mod' || u.def.slowFactor) ? 0.30 : 0, slowDuration: 3.0,
                burnDps: (u.hybridMod === 'flame_mod' || u.def.burnDps) ? Math.round(16 * buffs.dmgMult) : 0, burnDuration: 2.5,
                isFlame: Boolean(u.hybridMod === 'flame_mod' || u.def.burnDps),
                isUpBolt: true, life: 1.5,
              });
            }
          }

          // Wave Mod「弹幕扩容」extra micro homing shot!
          if ((this.perks.extraMicroShots || 0) > 0 && !u.def.produceAmount && !u.def.isInstant && this.enemies.length > 0) {
            const mTgt = this.findLaneEnemiesAhead(u, 10)[0] || this.enemies.find(e => !e.dead);
            if (mTgt) {
              for (let k = 0; k < this.perks.extraMicroShots; k++) {
                this.projectiles.push({
                  x: u.x + 22, y: u.y + (k % 2 === 0 ? -12 : 12), vx: 490, vy: (k % 2 === 0 ? -40 : 40),
                  dmg: Math.max(12, Math.round(u.def.atk * buffs.dmgMult * 0.42)),
                  color: '#ffe08a', radius: 7, kind: 'homing', targetId: mTgt.uid,
                  sprite: u.def.bulletSprite, spriteSize: 30, ownerId: u.def.id, ownerUid: u.uid, odMult: buffs.odMult || 1.0,
                });
              }
            }
          }

          // Overdrive Wing-Barrage Expansion: launch 2 supersonic angled piercing golden bolts alongside every shot!
          if (this.overdriveTimer > 0 && !u.def.produceAmount && !u.def.isInstant) {
            const wingDmg = Math.max(8, Math.round(u.def.atk * buffs.dmgMult * 0.22));
            const wingSprite = u.def.bzBulletSprite || u.def.bulletSprite;
            for (const ang of [-0.11, 0.11]) {
              this.projectiles.push({
                x: u.x + 24, y: u.y,
                vx: Math.cos(ang) * 720, vy: Math.sin(ang) * 720,
                dmg: wingDmg, color: '#ffe08a', radius: 9, kind: 'free_bolt',
                sprite: wingSprite, spriteSize: 34, ownerId: u.def.id, ownerUid: u.uid,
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
      .filter(e => !e.dead
        && (e.row === u.row || (e.def.isBoss && Math.abs(e.y - u.y) <= CELL_H * 0.92))
        && e.x >= u.x - 16
        && e.x <= u.x + maxPx
        && e.x <= LOGICAL_W + 10)
      .sort((a, b) => a.x - b.x);
  }

  fireUnitWeapon(u, buffs) {
    const def = u.def;
    const baseDmg = Math.round(def.atk * buffs.dmgMult);
    const pat = def.pattern;
    const isPowered = this.overdriveTimer > 0 || u.level >= 3;

    // Direct-damage Hybrid Mod options (applied to beams & melee: p05, p07, p14!)
    const directModOpts = {};
    if (u.hybridMod === 'frost_mod') {
      directModOpts.slowFactor = 0.35;
      directModOpts.slowDuration = 3.5;
    } else if (u.hybridMod === 'flame_mod') {
      directModOpts.burnDps = Math.round(22 * buffs.dmgMult);
      directModOpts.burnDuration = 3.0;
      directModOpts.isFlame = true;
    } else if (u.hybridMod === 'pierce_mod') {
      directModOpts.ignoreShield = true;
      directModOpts.vulnPct = 0.15;
      directModOpts.vulnDuration = 3.5;
    }
    const modIsFrost = u.hybridMod === 'frost_mod';
    const modIsFlame = u.hybridMod === 'flame_mod';

    // Global lock-on (m08 幻翎千影 — 6 or 8 fused authentic glowing light feathers!)
    if (pat === 'feather_storm') {
      const alive = this.enemies.filter(e => !e.dead && e.x <= LOGICAL_W + 10).sort((a, b) => a.x - b.x);
      if (!alive.length) return false;
      const fSprite = isPowered && def.bzBulletSprite ? def.bzBulletSprite : def.bulletSprite;
      const fCount = u.fusionRecipeId === 'fusion_m08' ? 8 : def.featherCount;
      for (let i = 0; i < fCount; i++) {
        const tgt = alive[i % alive.length];
        this.projectiles.push({
          x: u.x + 22, y: u.y + (i - (fCount - 1) / 2) * 10, vx: 490, vy: (i - (fCount - 1) / 2) * 40,
          dmg: baseDmg, color: '#f9a8d4', radius: 8, kind: 'homing', targetId: tgt.uid,
          sprite: fSprite, spriteSize: isPowered ? 44 : 38, ignoreShield: true,
        });
      }
      AudioFX.playShot('plasma');
      return true;
    }

    // Fused m00 雷霆无双 (雷霆突击 + 雷霆尖锋) — 3-way piercing violet-gold crystal blades!
    if (pat === 'wushuang_titan') {
      const aheadAny = this.enemies.some(e => !e.dead && Math.abs(e.row - u.row) <= 1 && e.x >= u.x - 16 && e.x <= LOGICAL_W + 10)
        || this.bossOrbs.some(o => Math.abs(o.row - u.row) <= 1);
      if (!aheadAny) return false;
      for (const ang of [-0.14, 0, 0.14]) {
        this.projectiles.push({
          x: u.x + 26, y: u.y, vx: Math.cos(ang) * 630, vy: Math.sin(ang) * 630,
          dmg: baseDmg, color: '#b7a7ff', radius: 13, kind: 'free_bolt',
          sprite: def.bulletSprite, spriteSize: isPowered ? 54 : 46,
          pierceLeft: 6, hitSet: new Set(), ignoreShield: true, life: 1.8,
        });
      }
      AudioFX.playShot('laser');
      return true;
    }

    // Tri-lane homing (p12 超验幽灵 cyber data blades), Glacier Lord (m04), or Fused m07 (权限劫持 tri-lane!)
    if (pat === 'tri_homing' || pat === 'glacier_lord' || (pat === 'hacker_pulse' && u.fusionRecipeId === 'fusion_m07')) {
      const rows = [u.row - 1, u.row, u.row + 1].filter(r => r >= 0 && r < ROWS);
      const anyTarget = this.enemies.some(e => !e.dead && rows.includes(e.row) && e.x >= u.x - 10 && e.x <= LOGICAL_W + 10)
        || this.bossOrbs.some(o => rows.includes(o.row) && o.x >= u.x - 10);
      if (!anyTarget) return false;
      if (pat === 'hacker_pulse') {
        for (const r of rows) {
          this.projectiles.push({
            x: u.x + 24, y: u.y, targetY: this.rowToY(r), vx: 520, vy: 0, row: r,
            dmg: baseDmg, color: '#34d399', radius: 9, kind: 'hacker',
            sprite: def.bulletSprite, spriteSize: 38,
            vulnPct: def.vulnPct, vulnDuration: def.vulnDuration, stripShield: true, ignoreShield: true,
            burnDps: Math.round(24 * buffs.dmgMult), burnDuration: 3.0, isFlame: true,
          });
        }
        AudioFX.playShot('lightning');
        return true;
      }
      for (const r of rows) {
        const ty = this.rowToY(r);
        this.projectiles.push({
          x: u.x + 22, y: u.y, targetY: ty, vx: 500, vy: 0, row: r,
          dmg: baseDmg, color: def.color, radius: 9,
          sprite: def.bulletSprite, spriteSize: pat === 'glacier_lord' ? 50 : 46,
          kind: pat === 'glacier_lord' ? 'frost_lane' : 'lane_shift',
          slowFactor: def.slowFactor || 0, slowDuration: def.slowDuration || 0,
          pierceLeft: def.pierceCount || 1,
          hitSet: (def.pierceCount || 1) > 1 ? new Set() : null,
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

    // Standard lane check (also fire at Boss Rolling Orbs & destructible Meteor Bunkers in lane!)
    const maxRangePx = (def.range || 9.5) * CELL_W;
    const ahead = this.findLaneEnemiesAhead(u, def.range || 9.5);
    const orbsAhead = this.bossOrbs.filter(o => o.row === u.row && o.x >= u.x - 16 && o.x <= u.x + maxRangePx);
    const orbAhead = orbsAhead[0] || null;
    const meteorsAhead = this.terrains.filter(tr =>
      !tr.broken && tr.kind === 'meteor_bunker' && tr.row === u.row
      && this.colToX(tr.col) >= u.x - 16 && this.colToX(tr.col) <= u.x + maxRangePx
    );
    const meteorAhead = (!def.produceAmount && this.waveElapsed > 0.5) ? (meteorsAhead[0] || null) : null;
    if (!ahead.length && !orbAhead && !meteorAhead) return false;
    const first = ahead[0]
      || (orbAhead ? { uid: -1, x: orbAhead.x, y: orbAhead.y, def: {} }
        : { uid: -2, x: this.colToX(meteorAhead.col), y: this.rowToY(meteorAhead.row), def: {} });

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

    // p07 魔王刀锋 — authentic twin demon laser-blades slashing forward (with Hybrid Mods + Orbs/Meteors)!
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
        this.damageEnemy(e, baseDmg, { ignoreShield: true, color: '#c084fc', ...directModOpts });
      }
      for (const orb of [...orbsAhead]) {
        this.damageBossOrb(orb, baseDmg, modIsFrost, modIsFlame);
      }
      for (const mt of meteorsAhead) {
        this.damageTerrainMeteor(mt, Math.max(24, Math.round(baseDmg * 0.85)));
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
      const rampBonus = u.fusionRecipeId === 'fusion_m06' ? (1 + Math.min(5, u.shotCount) * 0.10) : 1.0;
      const beamDmg = Math.round(baseDmg * rampBonus);
      this.beams.push({
        x1: u.x + 26, y1: u.y, x2: LOGICAL_W, y2: u.y,
        color: def.color, width: isPowered ? 30 : 22, life: 0.28, maxLife: 0.28,
        sprite: def.beamSprite,
      });
      for (const oy of [-18, 18]) {
        this.projectiles.push({
          x: u.x + 24, y: u.y + oy, vx: 560, vy: 0, row: u.row,
          dmg: Math.round(beamDmg * 0.18), color: '#fb923c', radius: 7,
          kind: 'bolt', sprite: def.bulletSprite, spriteSize: 40, ignoreShield: true, isFlame: true,
        });
      }
      for (const e of ahead) {
        this.damageEnemy(e, beamDmg, {
          ignoreShield: true, color: def.color, isFlame: true,
          burnDps: Math.round(def.burnDps * buffs.dmgMult),
          burnDuration: def.burnDuration || 4.0,
        });
      }
      // Beam also scorches Boss Orbs (2.5x vs Frost Orb!) and Meteor Bunkers in the same lane!
      for (const orb of [...orbsAhead]) {
        this.damageBossOrb(orb, beamDmg, false, true);
      }
      for (const mt of meteorsAhead) {
        this.damageTerrainMeteor(mt, Math.max(24, Math.round(beamDmg * 0.7)));
      }
      if (u.shotCount % def.novaEvery === 0 && ahead.length > 0) {
        const tgt = ahead[0];
        const novaDmg = Math.round(def.novaDamage * buffs.dmgMult);
        this.beams.push({ type: 'ring', x: tgt.x, y: tgt.y, radius: CELL_W * 1.6, color: '#ff6b35', life: 0.38, maxLife: 0.38 });
        for (const e of [...this.enemies]) {
          if (!e.dead && Math.hypot(e.x - tgt.x, e.y - tgt.y) <= CELL_W * 1.7) {
            this.damageEnemy(e, novaDmg, { ignoreShield: true, color: '#ffe08a', bigFloater: true, isFlame: true });
          }
        }
        AudioFX.playExplosion(false);
      } else {
        AudioFX.playShot('laser');
      }
      return true;
    }

    // p05 极光幻影 — authentic golden aurora main cannon beam (supports Hybrid Mods + Orbs/Meteors even with Boss in lane!)
    if (pat === 'sniper_beam') {
      const sortedAhead = [...ahead].sort((a, b) => (b.hp + b.armor + b.shield) - (a.hp + a.armor + a.shield));
      const tgt = sortedAhead[0] || null;
      const beamEndX = tgt
        ? Math.max(tgt.x, orbAhead ? orbAhead.x : 0)
        : (orbAhead ? orbAhead.x : this.colToX(meteorAhead.col));
      const beamEndY = tgt ? tgt.y : (orbAhead ? orbAhead.y : this.rowToY(meteorAhead.row));
      this.beams.push({
        x1: u.x + 24, y1: u.y, x2: beamEndX, y2: beamEndY,
        color: '#ffe08a', width: isPowered ? 24 : 18, life: 0.30, maxLife: 0.30,
        sprite: def.beamSprite,
      });
      // Pierce any Boss Orb or Meteor Bunker along the lane even when a Boss is behind it!
      for (const orb of [...orbsAhead]) {
        this.damageBossOrb(orb, baseDmg, modIsFrost, modIsFlame);
      }
      for (const mt of meteorsAhead) {
        if (this.colToX(mt.col) <= beamEndX + 24) {
          this.damageTerrainMeteor(mt, Math.max(24, Math.round(baseDmg * 0.7)));
        }
      }
      if (tgt) {
        const hitTargets = u.hybridMod === 'pierce_mod' ? sortedAhead.slice(0, 2) : [tgt];
        for (const ht of hitTargets) {
          const dmg = Math.round(baseDmg * (ht.def.isBoss || ht.def.isElite ? (1 + def.bossBonus) : 1));
          this.damageEnemy(ht, dmg, { ignoreShield: true, color: '#ffe08a', bigFloater: true, ...directModOpts });
          this.burstParticles(ht.x, ht.y, '#ffe08a', 14);
        }
      }
      AudioFX.playShot('laser');
      return true;
    }

    // p14 超荷风暴 — authentic jagged virtual-electron lightning + glowing plasma orb (with Hybrid Mods + Orbs/Meteors)!
    if (pat === 'chain_lightning') {
      // Zap Boss Orbs & Meteor Bunkers in lane even if a Boss is present!
      for (const orb of [...orbsAhead]) {
        this.beams.push({ x1: u.x + 24, y1: u.y, x2: orb.x, y2: orb.y, color: '#60a5fa', width: 14, life: 0.22, maxLife: 0.22, jagged: true });
        this.damageBossOrb(orb, baseDmg, modIsFrost, modIsFlame);
      }
      for (const mt of meteorsAhead) {
        const mx = this.colToX(mt.col), my = this.rowToY(mt.row);
        if (!ahead.length) {
          this.beams.push({ x1: u.x + 24, y1: u.y, x2: mx, y2: my, color: '#60a5fa', width: 12, life: 0.20, maxLife: 0.20, jagged: true });
        }
        this.damageTerrainMeteor(mt, Math.max(24, Math.round(baseDmg * 0.7)));
      }
      if (!ahead.length) {
        AudioFX.playShot('lightning');
        return true;
      }
      const visited = new Set();
      let cur = ahead[0];
      let prevX = u.x + 24, prevY = u.y;
      const maxHops = def.chainTargets + (u.hybridMod === 'pierce_mod' ? 1 : 0);
      // Show glowing virtual-electron plasma orb at primary impact!
      this.beams.push({
        type: 'sprite_orb', x: cur.x, y: cur.y, radius: 52, sprite: def.subBulletSprite,
        color: '#60a5fa', life: 0.32, maxLife: 0.32,
      });
      for (let hop = 0; hop < maxHops && cur; hop++) {
        visited.add(cur.uid);
        this.beams.push({
          x1: prevX, y1: prevY, x2: cur.x, y2: cur.y,
          color: '#60a5fa', width: hop === 0 ? 18 : 10, life: 0.24, maxLife: 0.24,
          sprite: hop === 0 ? def.bulletSprite : null, jagged: hop > 0,
        });
        this.damageEnemy(cur, baseDmg, { ignoreShield: true, color: '#93c5fd', ...directModOpts });
        if (!cur.dead && !cur.def.immuneSlow) cur.stunTimer = Math.max(cur.stunTimer, def.stunDuration);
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
        isFlame: true,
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

    // m07 游星骇客 — authentic cyber stealth data drone shard (tri-lane + burn when fused via 权限劫持!)
    if (pat === 'hacker_pulse') {
      const rows = u.fusionRecipeId === 'fusion_m07'
        ? [u.row - 1, u.row, u.row + 1].filter(r => r >= 0 && r < ROWS)
        : [u.row];
      for (const r of rows) {
        this.projectiles.push({
          x: u.x + 24, y: u.y, targetY: this.rowToY(r), vx: 520, vy: 0, row: r,
          dmg: baseDmg, color: '#34d399', radius: 9, kind: 'hacker',
          sprite: def.bulletSprite, spriteSize: 38,
          vulnPct: def.vulnPct, vulnDuration: def.vulnDuration, stripShield: true, ignoreShield: true,
          burnDps: u.fusionRecipeId === 'fusion_m07' ? Math.round(24 * buffs.dmgMult) : 0, burnDuration: 3.0,
          isFlame: u.fusionRecipeId === 'fusion_m07',
        });
      }
      AudioFX.playShot('lightning');
      return true;
    }

    // m01 强袭斗士 — authentic heavy violet siege beam + twin heavy spears (+聚能贯日 boss bonus & burn on ALL shots when fused!)
    if (pat === 'titan_siege') {
      u.shotCount++;
      const fusedM01 = u.fusionRecipeId === 'fusion_m01';
      if (u.shotCount % 3 === 0 && def.beamSprite) {
        const rangeEnd = Math.min(LOGICAL_W, u.x + def.range * CELL_W);
        this.beams.push({
          x1: u.x + 24, y1: u.y, x2: rangeEnd, y2: u.y,
          color: fusedM01 ? '#ffe08a' : '#c084fc', width: 22, life: 0.24, maxLife: 0.24, sprite: def.beamSprite,
        });
        for (const e of ahead) {
          const bMult = (fusedM01 && (e.def.isBoss || e.def.isElite)) ? 1.35 : 1.0;
          this.damageEnemy(e, Math.round(baseDmg * 1.15 * bMult), {
            ignoreShield: true, color: '#e879f9',
            burnDps: fusedM01 ? Math.round(28 * buffs.dmgMult) : 0, burnDuration: 3.0, isFlame: fusedM01,
          });
        }
        for (const orb of [...orbsAhead]) {
          this.damageBossOrb(orb, Math.round(baseDmg * 1.15), false, fusedM01);
        }
        for (const mt of meteorsAhead) {
          this.damageTerrainMeteor(mt, Math.max(24, Math.round(baseDmg * 0.85)));
        }
        AudioFX.playShot('laser');
        return true;
      }
      for (const oy of [-13, 13]) {
        this.projectiles.push({
          x: u.x + 24, y: u.y + oy, vx: 490, vy: 0, row: u.row,
          dmg: Math.round(baseDmg * 0.55), color: '#facc15', radius: 9, kind: 'bolt',
          sprite: def.bulletSprite, spriteSize: 44,
          bossBonus: fusedM01 ? 0.35 : 0,
          burnDps: fusedM01 ? Math.round(16 * buffs.dmgMult) : 0, burnDuration: 2.5, isFlame: fusedM01,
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

    // Default p01 雷霆突击 (snappy 2-round rapid pulse micro-burst!) / m05 群星意志 (starlight pulse)
    if (pat === 'plasma') {
      const halfDmg1 = Math.ceil(baseDmg * 0.5);
      const halfDmg2 = Math.max(1, baseDmg - halfDmg1);
      this.projectiles.push({
        x: u.x + 28, y: u.y - 4, vx: 620, vy: 0, row: u.row,
        dmg: halfDmg1, color: def.color, radius: 9, kind: pat,
        sprite: def.bulletSprite, spriteSize: 40,
      });
      this.projectiles.push({
        x: u.x + 8, y: u.y + 4, vx: 620, vy: 0, row: u.row,
        dmg: halfDmg2, color: def.color, radius: 9, kind: pat,
        sprite: def.bulletSprite, spriteSize: 40,
      });
    } else {
      this.projectiles.push({
        x: u.x + 24, y: u.y, vx: 580, vy: 0, row: u.row,
        dmg: baseDmg, color: def.color, radius: 10, kind: pat,
        sprite: def.bulletSprite, spriteSize: pat === 'gravity_star' ? 48 : 44,
      });
    }
    AudioFX.playShot('plasma');
    return true;
  }

  damageBossOrb(orb, dmg, isFrost = false, isFlame = false) {
    if (!orb || orb.hp <= 0) return;
    // Counter opposite element deals 2.5x critical counter damage!
    const counterHit = (orb.kind === 'flame' && isFrost) || (orb.kind === 'frost' && isFlame);
    const finalDmg = Math.round(dmg * (counterHit ? 2.5 : 1.0));
    orb.hp -= finalDmg;
    this.burstParticles(orb.x, orb.y, counterHit ? '#ffe08a' : '#7dd3fc', counterHit ? 10 : 5);
    if (counterHit) {
      this.spawnFloater(orb.x, orb.y - 22, `⚡ 属性克制 ${finalDmg}!`, '#ffe08a', 14);
    }
    if (orb.hp <= 0) {
      const idx = this.bossOrbs.indexOf(orb);
      if (idx >= 0) this.bossOrbs.splice(idx, 1);
      this.destroyBossOrb(orb, true);
    }
  }

  damageEnemy(e, rawDmg, opts = {}) {
    if (!e || e.dead || !(rawDmg > 0)) return;
    let dmg = Math.max(1, Math.round(rawDmg));
    const ownerId = opts.ownerId || this._currentShooterId || null;
    const ownerUid = opts.ownerUid ?? this._currentShooterUid ?? null;
    // Frost-Fire Synergy (冰火交响): +35% (or +55% with Wave Mod!) Melt bonus on slowed/stunned enemies!
    let meltProc = false;
    if (this.hasSynergy('frost_fire') && (e.slowTimer > 0 || e.stunTimer > 0) && (opts.burnDps || opts.isFlame || ownerId === 'p03' || ownerId === 'p11' || ownerId === 'm06')) {
      dmg = Math.max(1, Math.round(dmg * (1 + (this.perks.meltBonus || 0.35))));
      meltProc = true;
    }
    // Boss Break-Stun Vulnerability (+60% bonus damage when orb countered / armor broken!)
    const weakpointProc = (e.breakStunTimer || 0) > 0;
    if (weakpointProc) {
      dmg = Math.max(1, Math.round(dmg * 1.60));
    }
    // Critical hit (Daily Precision / Star Tech / Endless perk / Hyper Grid synergy / 100% Crate Crit Surge!)
    let rolledCrit = false;
    const totalCrit = this.crateCritTimer > 0
      ? 1.0
      : (this.perks.critChance || 0) + (this.hasSynergy('hyper_grid') ? 0.16 : 0);
    if (!opts.noCrit && totalCrit > 0 && Math.random() < totalCrit) {
      const critMult = this.perks.critMult || 1.7;
      dmg = Math.max(1, Math.round(dmg * critMult));
      rolledCrit = true;
    }
    const isCrit = rolledCrit || Boolean(opts.isCrit);
    const isHeavySpecial = Boolean(opts.bigFloater || opts.isUpBolt || opts.isOverdriveBolt || this.overdriveTimer > 0);
    if ((rolledCrit || meltProc) && !opts.isDot) AudioFX.playCrit();
    if (e.vulnTimer > 0) {
      dmg = Math.max(1, Math.round(dmg * (1 + e.vulnPct)));
    }
    if (e.phaseInvuln > 0) {
      dmg = Math.max(1, Math.round(dmg * 0.35));
    }

    // Module E: Multi-Part Destructible Boss Sub-Turrets (35% concurrent splash onto an intact wing!)
    if (e.def.isBoss && Array.isArray(e.wings) && !opts.isDot) {
      const intact = e.wings.filter(w => !w.broken);
      if (intact.length > 0) {
        const wing = opts.impactY !== undefined
          ? intact.sort((a, b) => Math.abs((e.y + a.offsetY) - opts.impactY) - Math.abs((e.y + b.offsetY) - opts.impactY))[0]
          : intact[0];
        wing.hp -= Math.max(1, Math.round(dmg * 0.35));
        if (wing.hp <= 0) {
          wing.hp = 0;
          wing.broken = true;
          AudioFX.playBossBreak();
          this.hitstopTimer = 0.065;
          this.screenShake = 11;
          this.spawnExplosion(e.x - 12, e.y + wing.offsetY, 1.35, '#ffe08a');
          this.spawnDebris(e.x - 12, e.y + wing.offsetY, '#fb923c', 12);
          this.burstParticles(e.x - 12, e.y + wing.offsetY, '#fb923c', 22);
          this.spawnFloater(e.x, e.y + wing.offsetY - 18, `💥 击破${wing.name}！首领火力-22%`, '#ffe08a', 15);
          this.spawnUpCapsule(Math.max(GRID_LEFT + 120, e.x - 95), Math.max(GRID_TOP + 40, Math.min(GRID_TOP + GRID_H - 40, e.y + wing.offsetY)));
          if (e.wings.every(w => w.broken)) {
            this.showBanner(`🎯 已拆毁「${e.def.name}」双侧副炮！首领火力永久 -44%！`, 'gold', 2.4);
            Platform.unlockAchievements('boss_disarm');
          }
        }
      }
    }

    const hadShield = e.shield > 0;
    const hadArmor = e.armor > 0;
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
    let brokeShield = false;
    if (hadShield && e.shield <= 0) {
      brokeShield = true;
      AudioFX.playShieldBreak();
      this.burstParticles(e.x - 10, e.y, '#38bdf8', 16);
      this.spawnExplosion(e.x - 8, e.y, 0.72, '#38bdf8');
      this.spawnFloater(e.x, e.y - 32, '🛡 破盾!', '#7dd3fc', 14);
    }
    let brokeArmor = false;
    if (rem > 0 && e.armor > 0) {
      const absorb = Math.min(e.armor, rem);
      e.armor -= absorb;
      rem -= absorb;
    }
    if (hadArmor && e.armor <= 0) {
      brokeArmor = true;
      AudioFX.playArmorBreak();
      this.spawnDebris(e.x - 8, e.y, '#ffe08a', 10);
      this.burstParticles(e.x - 8, e.y, '#ffe08a', 12);
      this.spawnFloater(e.x, e.y - 30, '💥 破甲!', '#ffe08a', 15);
    }
    if (rem > 0) {
      e.hp -= rem;
    }

    this.recordUnitStat(ownerId, dmg, 0, 0, ownerUid);
    if (e.def.isBoss) {
      this.bossDamageDealt += dmg;
    }

    if (!opts.isDot) {
      e.hitFlash = 0.085;
      // Tactile micro-recoil knockback + crisp 4-point star impact spark + metallic hit audio!
      e.hitRecoil = Math.min(e.def.isBoss ? 3.5 : 8.5, (e.hitRecoil || 0) + (e.def.isBoss ? 2.2 : 5.2));
      const sparkX = opts.impactX ?? (e.x - e.def.size * 0.25 + (Math.random() - 0.5) * 10);
      const sparkY = opts.impactY ?? (e.y + (Math.random() - 0.5) * 14);
      this.spawnHitSpark(sparkX, sparkY, isCrit ? '#ffe08a' : (hadArmor ? '#fde68a' : (opts.color || '#ffffff')), isCrit ? 1.45 : 1.0);
      AudioFX.playHit(hadArmor && !opts.ignoreShield, isCrit);
      const odTerrainMult = opts.odMult || this._currentShooterOdMult || 1.0;
      this.addOverdrive((e.def.isBoss ? 0.35 : 0.22) * odTerrainMult);
    }

    // Status effects
    if (opts.slowFactor && !e.def.immuneSlow) {
      const eff = opts.slowFactor * (e.def.frostResist ? (1 - e.def.frostResist) : 1);
      e.slowFactor = Math.max(e.slowFactor, eff);
      e.slowTimer = Math.max(e.slowTimer, opts.slowDuration || 4.0);
    }
    if (opts.burnDps) {
      if (opts.burnDps >= (e.burnDps || 0) || !e.burnOwnerId) {
        e.burnOwnerId = ownerId;
        e.burnOwnerUid = ownerUid;
      }
      e.burnDps = Math.max(e.burnDps, opts.burnDps);
      e.burnTimer = Math.max(e.burnTimer, opts.burnDuration || 3.0);
    }
    if (opts.vulnPct) {
      e.vulnPct = Math.max(e.vulnPct, opts.vulnPct);
      e.vulnTimer = Math.max(e.vulnTimer, opts.vulnDuration || 3.5);
    }

    // Boss 66% & 33% HP Phase Armor-Break Stagger (2.2s paralysis + crystal & overdrive shower!)
    if (e.def.isBoss && e.hp > 0) {
      const hpRatio = e.hp / Math.max(1, e.maxHp);
      let triggerBreak = false;
      if (!e.break66Triggered && hpRatio <= 0.66) {
        e.break66Triggered = true;
        triggerBreak = true;
      } else if (!e.break33Triggered && hpRatio <= 0.33) {
        e.break33Triggered = true;
        triggerBreak = true;
      }
      if (triggerBreak) {
        e.breakStunTimer = Math.max(e.breakStunTimer || 0, 2.2);
        e.stunTimer = Math.max(e.stunTimer || 0, 2.2);
        AudioFX.playBossBreak();
        this.screenShake = 13;
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.08);
        this.spawnExplosion(e.x, e.y, 1.55, '#ffe08a');
        this.spawnDebris(e.x, e.y, '#ffe08a', 16);
        this.burstParticles(e.x, e.y, '#38e0ff', 22);
        for (let k = 0; k < 3; k++) {
          this.spawnCrystal(e.x - 30 + (k - 1) * 32, e.y + (k - 1) * 18, 25, false);
        }
        this.addOverdrive(18);
        this.spawnFloater(e.x, e.y - 58, '💥 破甲瘫痪 2.2s！狂爆星能 +18%暴走！', '#ffe08a', 17);
      }
    }

    // Execute threshold (m03 暗夜神锋)
    if (opts.executePct && !e.def.isBoss && e.hp > 0 && e.hp / e.maxHp <= opts.executePct) {
      e.hp = 0;
      this.spawnFloater(e.x, e.y - 28, '⚔ 斩杀!', '#ffe08a', 15);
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

    // Full Tiered Floating Damage Numbers (ZERO dmg>=85 gate!):
    // Tier 1: crisp small white for all normal hits (with 65ms light aggregation per enemy)
    // Tier 2: bright gold for armor/shield break, melt, vulnerability, weakpoint
    // Tier 3: blazing crimson-gold shaking big numbers for crits, fusion ults, UP overload, overdrive bursts!
    if (meltProc) {
      this.burstParticles(e.x, e.y, '#fb923c', opts.isDot ? 3 : 6);
      this.spawnDamageFloater(e, dmg, rolledCrit ? 'crit' : 'gold', `🔥${dmg}${rolledCrit ? '‼' : '!'}`, '#fb923c');
    } else if (!opts.isDot) {
      if (isCrit || opts.bigFloater || (opts.isUpBolt && dmg >= 30)) {
        this.spawnDamageFloater(e, dmg, 'crit', `${dmg}${isCrit ? '!' : ''}`, '#ffdf70');
      } else if (brokeArmor || brokeShield || weakpointProc || e.vulnTimer > 0 || opts.isOverdriveBolt) {
        this.spawnDamageFloater(e, dmg, 'gold', `${dmg}`, '#ffe08a');
      } else {
        this.spawnDamageFloater(e, dmg, 'normal', `${dmg}`, '#f4f7ff');
      }
    }

    if (e.hp <= 0) {
      this.killEnemy(e, ownerId, opts.chainDepth || 0, ownerUid);
    }
  }

  killEnemy(e, killerId = null, chainDepth = 0, killerUid = null) {
    if (e.dead) return;
    e.dead = true;
    this.kills += 1;
    this.recordUnitStat(killerId, 0, 0, 1, killerUid);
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
              ownerId: killerId, ownerUid: killerUid, ignoreShield: true, color: '#ffe08a', bigFloater: true, chainDepth: chainDepth + 1,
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

    // Multi-layer arcade fireball explosions + spinning hull debris shards + impact hitstop!
    this.spawnExplosion(e.x, e.y, e.def.isBoss ? 2.25 : e.def.isElite ? 1.4 : 0.88, e.def.isBoss ? '#ffe08a' : '#ff6b8b');
    this.spawnDebris(e.x, e.y, e.def.isBoss ? '#ffe08a' : '#ff8aa0', e.def.isBoss ? 18 : e.def.isElite ? 12 : 6);
    this.burstParticles(e.x, e.y, e.def.isBoss ? '#ffe08a' : '#ff5c7a', e.def.isBoss ? 48 : e.def.isElite ? 24 : 14);
    if (e.def.isBoss) {
      this.screenShake = 16;
      this.hitstopTimer = 0.085;
      this.spawnExplosion(e.x - 36, e.y - 24, 1.5, '#ff5c7a');
      this.spawnExplosion(e.x + 34, e.y + 22, 1.4, '#b7a7ff');
    } else if (e.def.isElite) {
      this.screenShake = 7;
      this.hitstopTimer = 0.045;
    }

    // Splitter enemy (b03 翠影分裂舰)
    if (e.def.ability === 'split') {
      for (let i = 0; i < (e.def.splitCount || 2); i++) {
        const s = this.spawnEnemy(e.def.splitType || 'c01', e.row, Math.min(LOGICAL_W - 16, e.x + i * 28));
        if (s) s.hp = Math.round(s.hp * 0.8);
      }
    }

    // Bonus crystal drops & Guaranteed UP Weapon Capsule from Elite Mini-Bosses!
    if (e.def.isBoss) {
      for (let k = 0; k < 4; k++) {
        this.spawnCrystal(e.x + (k - 1.5) * 28, e.y + (Math.random() - 0.5) * 30, 50, false);
      }
      this.spawnUpCapsule(Math.max(GRID_LEFT + 120, e.x - 70), e.y);
    } else if (e.def.isElite) {
      this.spawnCrystal(e.x, e.y, 50, false);
      this.spawnUpCapsule(Math.max(GRID_LEFT + 110, e.x - 30), e.y);
    } else if (e.def.energyDrop && Math.random() < e.def.energyDrop) {
      this.spawnCrystal(e.x, e.y, 25, false);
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

      const odSpd = this.overdriveTimer > 0 ? 1.48 : 1.16;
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

      // Friendly shots chip unbroken Meteor Bunker terrains (without getting blocked!)
      for (const tr of this.terrains) {
        if (tr.broken || tr.kind !== 'meteor_bunker') continue;
        const tx = this.colToX(tr.col), ty = this.rowToY(tr.row);
        if (Math.abs(p.x - tx) <= 34 && Math.abs(p.y - ty) <= 36) {
          if (!p.hitTerrains) p.hitTerrains = new Set();
          const key = `${tr.row},${tr.col}`;
          if (!p.hitTerrains.has(key)) {
            p.hitTerrains.add(key);
            this.damageTerrainMeteor(tr, Math.max(24, Math.round(p.dmg * 0.7)));
          }
        }
      }

      // Check collision against Boss Rolling Hazard Orbs (Module E Counter-Break, deduplicated via p.hitOrbs!)
      let hitOrb = false;
      for (let oi = this.bossOrbs.length - 1; oi >= 0; oi--) {
        const orb = this.bossOrbs[oi];
        if (p.hitOrbs && p.hitOrbs.has(orb.uid)) continue;
        if (Math.hypot(orb.x - p.x, orb.y - p.y) <= 34 + p.radius) {
          const isFrost = Boolean(p.slowFactor) || p.kind === 'frost' || p.kind === 'frost_lane';
          const isFlame = Boolean(p.burnDps || p.isFlame || p.kind === 'missile');
          this.damageBossOrb(orb, p.dmg, isFrost, isFlame);
          if (p.pierceLeft && p.pierceLeft > 1) {
            if (!p.hitOrbs) p.hitOrbs = new Set();
            p.hitOrbs.add(orb.uid);
            p.pierceLeft -= 1;
          } else {
            hitOrb = true;
            break;
          }
        }
      }
      if (hitOrb) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // Collision check (snapshot enemies so b03 split children are not hit in the same frame!)
      let consumed = false;
      const enemySnap = [...this.enemies];
      for (const e of enemySnap) {
        if (e.dead) continue;
        if (p.hitSet && p.hitSet.has(e.uid)) continue;
        const hitR = e.def.size * 0.44 + p.radius;
        const sameLaneCheck = (p.kind === 'homing' || p.kind === 'free_bolt')
          ? Math.hypot(e.x - p.x, e.y - p.y) <= (e.def.isBoss ? hitR + 18 : hitR)
          : (Math.abs(e.y - p.y) <= (e.def.isBoss ? CELL_H * 0.92 : CELL_H * 0.46) && Math.abs(e.x - p.x) <= hitR);
        if (!sameLaneCheck) continue;

        let hitDmg = (p.isOverdriveBolt && e.def.isBoss) ? Math.round(p.dmg * 0.55) : p.dmg;
        if (p.bossBonus && (e.def.isBoss || e.def.isElite)) {
          hitDmg = Math.round(hitDmg * (1 + p.bossBonus));
        }
        this.damageEnemy(e, hitDmg, {
          ownerId: p.ownerId,
          ownerUid: p.ownerUid,
          odMult: p.odMult || 1.0,
          impactX: p.x,
          impactY: p.y,
          isUpBolt: Boolean(p.isUpBolt),
          isOverdriveBolt: Boolean(p.isOverdriveBolt),
          ignoreShield: p.ignoreShield,
          slowFactor: p.slowFactor,
          slowDuration: p.slowDuration,
          burnDps: p.burnDps,
          burnDuration: p.burnDuration,
          isFlame: Boolean(p.isFlame || p.burnDps),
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
          for (const other of enemySnap) {
            if (other === e || other.dead) continue;
            if (Math.hypot(other.x - p.x, other.y - p.y) <= p.splashRadius) {
              this.damageEnemy(other, p.splashDmg, {
                ownerId: p.ownerId, ownerUid: p.ownerUid, burnDps: p.burnDps, burnDuration: p.burnDuration, isFlame: Boolean(p.burnDps), color: p.color,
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
      // Unbroken Meteor Bunker intercepts enemy bullets along its lane!
      let blockedByMeteor = false;
      for (const tr of this.terrains) {
        if (!tr.broken && tr.kind === 'meteor_bunker' && Math.abs(this.colToX(tr.col) - b.x) < 34 && Math.abs(this.rowToY(tr.row) - b.y) < 34) {
          this.burstParticles(b.x, b.y, '#94a3b8', 5);
          this.enemyBullets.splice(i, 1);
          blockedByMeteor = true;
          break;
        }
      }
      if (blockedByMeteor) continue;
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

  damageUnit(u, dmg, isTerrainHeat = false) {
    if (!u || u.hp <= 0) return;
    if (!isTerrainHeat && u.warpInvuln > 0) return; // 0.65s Space-Phase Invulnerability after Tactical Warp!
    // Vanguard Link Synergy: linked frontline tank takes -22% damage!
    let finalDmg = (!isTerrainHeat && this.vanguardLinks.some(lk => lk.tank === u)) ? dmg * 0.78 : dmg;
    // Absorb damage via Aegis Energy Shield first!
    if (u.shieldHp > 0) {
      const absorb = Math.min(u.shieldHp, finalDmg);
      u.shieldHp -= absorb;
      finalDmg -= absorb;
    }
    // Hybrid 「金矿壁垒」 (gold_mine on tank): taking heavy hits pops bonus +15 energy crystals!
    if (!isTerrainHeat && u.hybridMod === 'gold_mine' && u.def.hp >= 2000) {
      u.hybridMineHitAccum = (u.hybridMineHitAccum || 0) + dmg;
      if (u.hybridMineHitAccum >= 260) {
        u.hybridMineHitAccum -= 260;
        this.spawnCrystal(u.x + 8, u.y - 16, 15, false);
        this.spawnFloater(u.x, u.y - 26, '💎 金矿壁垒 +15', '#ffe08a', 12);
      }
    }
    if (finalDmg > 0) {
      u.hp -= finalDmg;
      if (!isTerrainHeat) u.hitFlash = 0.09;
    }
    if (u.hp <= 0) {
      // Fused m08 幻翎千影「神辉不灭」: 1-time fatal damage full-HP cheat-death resurrection!
      if (u.fusionRecipeId === 'fusion_m08' && !u.reviveUsed) {
        u.reviveUsed = true;
        u.hp = u.maxHp;
        u.warpInvuln = 1.6;
        AudioFX.playFusion(true);
        this.spawnExplosion(u.x, u.y, 1.25, '#f9a8d4');
        this.spawnFloater(u.x, u.y - 34, '✨ 神辉不灭 · 满血复活！', '#ffe08a', 16);
        return;
      }
      this.unitsLost += 1;
      if (this.grid[u.row]?.[u.col] === u) this.grid[u.row][u.col] = null;
      this.units = this.units.filter(x => x !== u);
      this.spawnExplosion(u.x, u.y, 0.85, '#ff5c7a');
      this.burstParticles(u.x, u.y, '#ff5c7a', 16);
      AudioFX.playExplosion(false);
      if (this.warpSourceUnit === u) this.warpSourceUnit = null;
      if (this.boardDrag?.unit === u) this.boardDrag = null;
      if (this.pendingHybridChoice && (this.pendingHybridChoice.unitA === u || this.pendingHybridChoice.targetUnit === u)) {
        this.clearHybridChoice();
      }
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
      if (e.hitRecoil > 0) e.hitRecoil = Math.max(0, e.hitRecoil - dt * 44);
      if (e.slowTimer > 0) { e.slowTimer -= dt; if (e.slowTimer <= 0) e.slowFactor = 0; }
      if (e.vulnTimer > 0) { e.vulnTimer -= dt; if (e.vulnTimer <= 0) e.vulnPct = 0; }
      if (e.phaseInvuln > 0) e.phaseInvuln = Math.max(0, e.phaseInvuln - dt);
      if (e.breakStunTimer > 0) e.breakStunTimer = Math.max(0, e.breakStunTimer - dt);

      // Low-HP damaged hull smoke & electric arcs + Frost/Burn ambient VFX particles!
      if (e.hp < e.maxHp * 0.42 && e.x < LOGICAL_W - 10) {
        e.smokeTimer = (e.smokeTimer || 0) - dt;
        if (e.smokeTimer <= 0) {
          e.smokeTimer = e.def.isBoss ? 0.14 : 0.24;
          this.spawnSmokePuff(e.x, e.y - 6, 'smoke');
          if (Math.random() < 0.35) this.spawnSmokePuff(e.x, e.y, 'arc');
        }
      }
      if (e.burnTimer > 0) {
        e.burnFxTimer = (e.burnFxTimer || 0) - dt;
        if (e.burnFxTimer <= 0) {
          e.burnFxTimer = 0.12;
          this.spawnSmokePuff(e.x, e.y, 'flame');
        }
      }
      if (e.slowTimer > 0 || e.stunTimer > 0) {
        e.frostFxTimer = (e.frostFxTimer || 0) - dt;
        if (e.frostFxTimer <= 0) {
          e.frostFxTimer = 0.22;
          this.spawnSmokePuff(e.x, e.y, 'frost');
        }
      }

      // Burn DoT (discrete 0.25s tick accumulator — no 60fps Overdrive/hitFlash/0-damage spam!)
      if (e.burnTimer > 0) {
        const burnStep = Math.min(dt, e.burnTimer);
        e.burnTimer -= burnStep;
        e.burnTickTimer = (e.burnTickTimer || 0) + burnStep;
        while (e.burnTickTimer >= 0.25 && !e.dead) {
          e.burnTickTimer -= 0.25;
          const tickDmg = Math.max(1, Math.round(e.burnDps * 0.25));
          this.damageEnemy(e, tickDmg, {
            ignoreShield: true,
            isDot: true,
            isFlame: true,
            ownerId: e.burnOwnerId,
            ownerUid: e.burnOwnerUid,
            color: '#fb923c',
          });
        }
        if (e.burnTimer <= 0) {
          if (e.burnTickTimer >= 0.08 && !e.dead) {
            const remDmg = Math.max(1, Math.round(e.burnDps * e.burnTickTimer));
            this.damageEnemy(e, remDmg, {
              ignoreShield: true,
              isDot: true,
              isFlame: true,
              ownerId: e.burnOwnerId,
              ownerUid: e.burnOwnerUid,
              color: '#fb923c',
            });
          }
          e.burnDps = 0;
          e.burnTickTimer = 0;
          e.burnOwnerId = null;
          e.burnOwnerUid = null;
        }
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

      // Stage 5 Elite (mb01 重装红色机) 1.8s Crimson-Gold Telegraphed Lane Cannon (interruptible by Space Overdrive!)
      if (e.def.chargeSkill === 'elite_cannon' && e.x < LOGICAL_W - 42 && e.x > GRID_LEFT + 60) {
        e.chargeTimer = (e.chargeTimer ?? 4.8) - dt * slowMult;
        if (e.chargeTimer <= 0) {
          e.chargeTimer = e.def.chargeCd || 7.2;
          const cannonRow = e.row;
          const dmgScale = this.getCurrentDmgScale();
          AudioFX.playBossWarning();
          this.telegraphs.push({
            row: cannonRow, timer: 1.8, maxTimer: 1.8,
            label: '⚠️ 重装红机主炮蓄力',
            execute: () => {
              if (e.dead) return;
              this.beams.push({ x1: GRID_LEFT, y1: this.rowToY(cannonRow), x2: e.x - 16, y2: this.rowToY(cannonRow), color: '#ff5c7a', width: 22, life: 0.4, maxLife: 0.4 });
              this.screenShake = 7;
              AudioFX.playExplosion(false);
              for (const u of [...this.units]) {
                if (u.row === cannonRow) this.damageUnit(u, Math.round(92 * dmgScale));
              }
            },
          });
        }
      }

      // Carrier spawns drones
      if (e.def.ability === 'carrier') {
        e.abilityTimer -= dt * slowMult;
        if (e.abilityTimer <= 0 && e.x < LOGICAL_W - 20) {
          e.abilityTimer = e.def.spawnInterval;
          this.spawnEnemy(e.def.spawnType || 'c01', e.row, Math.max(GRID_LEFT + 60, e.x - 36));
          this.burstParticles(e.x - 24, e.y, '#b7a7ff', 8);
        }
      }

      // Check blocking ally in same lane (generous warp-block tolerance so warping a tank onto an advancing enemy catches reliably!)
      let blocker = null;
      for (const u of this.units) {
        if (u.row === e.row && u.x - 24 <= e.x && e.x - u.x <= 52) {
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
        // Reflect damage (m01 强袭斗士 OR Hybrid 「铁壁改装」 aegis_mod!)
        const refPct = blocker.def.reflectPct || (blocker.hybridMod === 'aegis_mod' ? 0.25 : 0);
        if (refPct) {
          e.reflectAccum = (e.reflectAccum || 0) + meleeDmg * refPct * 3.5;
          e.reflectOwnerId = blocker.def.id;
          e.reflectOwnerUid = blocker.uid;
          e.reflectTickTimer = (e.reflectTickTimer || 0) + dt;
          if (e.reflectTickTimer >= 0.25) {
            const refDmg = Math.max(1, Math.round(e.reflectAccum));
            e.reflectAccum = 0;
            e.reflectTickTimer -= 0.25;
            this.damageEnemy(e, refDmg, {
              ignoreShield: true,
              isDot: true,
              ownerId: e.reflectOwnerId,
              ownerUid: e.reflectOwnerUid,
              color: '#facc15',
            });
            if (e.dead) { this.enemies.splice(i, 1); continue; }
          }
        }
      } else {
        // Cryo Lane terrain speeds up enemies moving across it (+20%)!
        const eCol = Math.floor((e.x - GRID_LEFT) / CELL_W);
        const underTr = (eCol >= 0 && eCol < COLS) ? this.getTerrainAt(e.row, eCol) : null;
        const cryoBoost = (underTr && underTr.kind === 'cryo_lane') ? 1.20 : 1.0;
        e.x -= e.speed * slowMult * cryoBoost * dt;
      }

      // Check defense line breach (also prevent enemies escaping behind an already-departed active mower!)
      if (e.x <= GRID_LEFT - 12) {
        const mower = this.mowers[e.row];
        if (mower && !mower.used && !mower.active) {
          mower.active = true;
          AudioFX.playMower();
          this.screenShake = 8;
          this.showBanner(`🚀 第 ${e.row + 1} 航道防线拦截艇紧急出击！`, 'gold', 2.0);
        } else if (mower && mower.active && mower.x <= e.x + 52) {
          // Mower is still sweeping toward/through this enemy; clamp briefly so mower slices it cleanly!
          e.x = GRID_LEFT - 12;
        } else {
          this.breachInfo = {
            waveNum: this.mode === 'endless' ? this.endlessWaveNum : (this.currentWaveIdx + 1),
            lane: e.row + 1,
            enemyId: e.def.id,
            enemyName: e.def.name,
            enemyAbility: e.def.ability || '',
            hasShield: e.maxShield > 0,
            hasArmor: e.maxArmor > 0,
            isBoss: false,
            isElite: Boolean(e.def.isElite),
          };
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
    // Keep Boss logical e.row synchronized with its visual e.y during lane transitions!
    e.row = Math.max(0, Math.min(ROWS - 1, Math.round((e.y - GRID_TOP - CELL_H / 2) / CELL_H)));

    // Enrage check for boss09 / boss11 below 40% HP
    if (!e.enraged && e.hp <= e.maxHp * 0.4) {
      e.enraged = true;
      this.spawnFloater(e.x, e.y - 54, '🔥 首领狂暴阶段!', '#ff5c7a', 17);
      this.screenShake = 8;
    }

    // Contact crushing (vertical hitbox overlap during lane shifts)
    for (const u of [...this.units]) {
      if ((u.row === e.row || Math.abs(u.y - e.y) <= CELL_H * 0.52) && Math.abs(u.x - e.x) < 56) {
        this.damageUnit(u, e.dps * dt);
      }
    }
    if (e.x <= GRID_LEFT + 6) {
      const mower = this.mowers[e.row];
      if (mower && !mower.used && !mower.active) {
        mower.active = true;
        AudioFX.playMower();
      } else if (mower && mower.active && mower.x <= e.x + 56) {
        e.x = GRID_LEFT + 6;
      } else {
        this.breachInfo = {
          waveNum: this.mode === 'endless' ? this.endlessWaveNum : (this.currentWaveIdx + 1),
          lane: e.row + 1,
          enemyId: e.def.id,
          enemyName: e.def.name,
          enemyAbility: 'boss',
          hasShield: e.maxShield > 0,
          hasArmor: e.maxArmor > 0,
          isBoss: true,
          isElite: false,
        };
        this.finishBattle(false);
        return;
      }
    }

    // 1.2s Boss Lane-Switch Pre-Warning before gliding to new lane!
    if (e.pendingLaneSwitch) {
      e.pendingLaneSwitch.timer -= dt;
      if (e.pendingLaneSwitch.timer <= 0) {
        const nextR = e.pendingLaneSwitch.nextRow;
        e.pendingLaneSwitch = null;
        e.targetRow = nextR;
        e.targetY = this.rowToY(nextR);
      }
    }

    const rateBoost = e.enraged ? 1.32 : 1.0;
    e.abilityTimer -= dt * slowMult * rateBoost;
    if (e.abilityTimer <= 0) {
      e.abilityTimer = e.def.skillCd || 5.8;
      // Trigger skill on current targetRow FIRST, then issue 1.2s visible pre-warning for next lane shift!
      const skills = e.def.bossSkills || ['lane_volley'];
      const skill = skills[e.skillIndex++ % skills.length];
      this.triggerBossSkill(e, skill);

      const curTarget = e.targetRow ?? e.row;
      const nextRow = (curTarget + 1 + Math.floor(Math.random() * 3)) % ROWS;
      e.pendingLaneSwitch = { nextRow, timer: 1.2, maxTimer: 1.2 };
    }
  }

  triggerBossSkill(boss, skill) {
    const brokenWings = Array.isArray(boss.wings) ? boss.wings.filter(w => w.broken).length : 0;
    const wingWeakMult = 1 - brokenWings * 0.22; // -22% per destroyed sub-turret (-44% both!)
    const dmgScale = this.getCurrentDmgScale() * wingWeakMult;
    const skillRow = boss.targetRow ?? boss.row;

    // Module E: Every 3rd Boss skill cycle launches a Counterable Rolling Hazard Orb (Flame / Frost)!
    boss.orbCooldown = (boss.orbCooldown ?? 2) - 1;
    if (boss.orbCooldown <= 0 && this.bossOrbs.length < 1) {
      boss.orbCooldown = 3;
      const orbKind = (boss.skillIndex % 2 === 0) ? 'flame' : 'frost';
      const orbRow = skillRow;
      const orbHp = Math.max(240, Math.round(boss.maxHp * 0.095));
      const orbDmg = Math.round(165 * dmgScale);
      AudioFX.playBossWarning();
      this.telegraphs.push({
        row: orbRow, timer: 1.35, maxTimer: 1.35,
        label: orbKind === 'flame' ? '🔥 首领烈焰陨球来袭！(集火/冰系击碎触发破防!)' : '❄️ 首领冰封陨球来袭！(集火/烈焰击碎触发破防!)',
        execute: () => {
          if (boss.dead) return;
          this.bossOrbs.push({
            uid: this.uidCounter++,
            bossUid: boss.uid,
            row: orbRow,
            x: boss.x - 42,
            y: this.rowToY(orbRow),
            kind: orbKind,
            hp: orbHp,
            maxHp: orbHp,
            speed: 86,
            dmg: orbDmg,
          });
        },
      });
      return;
    }

    if (skill === 'lane_volley' || skill === 'frost_barrage') {
      const rows = [skillRow, (skillRow + 2) % ROWS];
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
      const lanes = skill === 'dual_beam' ? [skillRow, (skillRow + 2) % ROWS] : [skillRow];
      AudioFX.playBossWarning();
      for (const r of lanes) {
        this.telegraphs.push({
          row: r, timer: 1.8, maxTimer: 1.8, label: '⚠️ 首领死光锁定',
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
        const r = (skillRow + k * 2) % ROWS;
        this.spawnEnemy(stype, r, Math.max(GRID_LEFT + CELL_W * 6, boss.x - 28));
      }
      this.spawnFloater(boss.x, boss.y - 52, '📡 召唤增援编队!', '#ffb84d', 14);
    } else if (skill === 'shield_recharge') {
      const cap = Math.max(boss.maxShield || 0, Math.round(boss.maxHp * 0.14));
      const add = Math.round(cap * 0.65);
      boss.shield = Math.min(cap, boss.shield + add);
      boss.maxShield = Math.max(boss.maxShield || 0, boss.shield);
      this.burstParticles(boss.x, boss.y, '#38bdf8', 18);
      this.spawnFloater(boss.x, boss.y - 52, `🛡 重构护盾 +${add}`, '#38bdf8', 14);
    } else if (skill === 'bio_regen') {
      const heal = Math.round(boss.maxHp * 0.08);
      boss.hp = Math.min(boss.maxHp, boss.hp + heal);
      this.spawnFloater(boss.x, boss.y - 52, `✚ 异种再生 +${heal}`, '#34d399', 14);
    } else if (skill === 'emp_storm') {
      for (const u of this.units) {
        if (Math.abs(u.row - skillRow) <= 1) u.empTimer = Math.max(u.empTimer, 2.2);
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
      const my = this.rowToY(m.row);
      for (const e of [...this.enemies]) {
        if (e.dead) continue;
        const laneHit = e.row === m.row || Math.abs(e.y - my) <= (e.def.isBoss ? CELL_H * 0.65 : CELL_H * 0.45);
        if (!laneHit) continue;
        if (Math.abs(e.x - m.x) <= 44) {
          if (e.def.isBoss) {
            this.damageEnemy(e, Math.round(e.maxHp * 0.30), { ignoreShield: true, color: '#ffe08a', bigFloater: true });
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
    for (let i = this.hitSparks.length - 1; i >= 0; i--) {
      this.hitSparks[i].life -= dt;
      if (this.hitSparks[i].life <= 0) this.hitSparks.splice(i, 1);
    }
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.vy += 260 * dt;
      d.rot += d.vrot * dt;
      d.life -= dt;
      if (d.life <= 0) this.debris.splice(i, 1);
    }
    for (let i = this.smokePuffs.length - 1; i >= 0; i--) {
      const s = this.smokePuffs[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      if (s.life <= 0) this.smokePuffs.splice(i, 1);
    }
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.y -= (f.riseSpd || 28) * dt;
      f.life -= dt;
      if (f.life <= 0) this.floaters.splice(i, 1);
    }
    for (let i = this.fusionPillars.length - 1; i >= 0; i--) {
      this.fusionPillars[i].life -= dt;
      if (this.fusionPillars[i].life <= 0) this.fusionPillars.splice(i, 1);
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

  spawnFloater(x, y, text, color = '#ffe08a', size = 13, extra = null) {
    if (this.floaters.length >= 56) {
      // Prefer evicting oldest normal damage floater so important crits/status alerts stay visible!
      const idx = this.floaters.findIndex(f => f.tier === 'normal');
      this.floaters.splice(idx >= 0 ? idx : 0, 1);
    }
    const tier = extra?.tier || 'event';
    let fy = y;
    // De-crowd simultaneous event callouts (e.g., Boss Break + Overdrive Interrupt) cleanly!
    if (tier === 'event') {
      for (let guard = 0; guard < 3; guard++) {
        const collide = this.floaters.some(f => f.tier === 'event' && Math.abs(f.x - x) < 130 && Math.abs(f.y - fy) < 20);
        if (!collide) break;
        fy -= 22;
      }
    }
    const life = extra?.life || 0.9;
    this.floaters.push({
      x, y: fy, text, color, size, life, maxLife: life,
      tier,
      enemyUid: extra?.enemyUid ?? null,
      dmgVal: extra?.dmgVal ?? 0,
      createdAt: this.elapsedTime,
      riseSpd: extra?.riseSpd || 28,
      shake: Boolean(extra?.shake),
      scalePop: Boolean(extra?.scalePop),
      strokeColor: extra?.strokeColor || 'rgba(10,12,20,0.9)',
    });
  }

  spawnDamageFloater(e, dmg, tier = 'normal', text = null, color = '#f4f7ff') {
    // Light 65ms same-enemy aggregation for rapid normal hits prevents visual soup while keeping 100% feedback!
    if (tier === 'normal') {
      for (let i = this.floaters.length - 1; i >= 0; i--) {
        const f = this.floaters[i];
        if (f.tier === 'normal' && f.enemyUid === e.uid && (this.elapsedTime - f.createdAt) < 0.065) {
          f.dmgVal += dmg;
          f.text = `${f.dmgVal}`;
          f.life = f.maxLife;
          return;
        }
      }
      this.spawnFloater(
        e.x + (Math.random() - 0.5) * 20,
        e.y - 16 + (Math.random() - 0.5) * 8,
        text || `${dmg}`,
        '#f4f7ff',
        11,
        { tier: 'normal', enemyUid: e.uid, dmgVal: dmg, life: 0.58, riseSpd: 34 }
      );
    } else if (tier === 'gold') {
      this.spawnFloater(
        e.x + (Math.random() - 0.5) * 18,
        e.y - 22,
        text || `${dmg}`,
        color || '#ffe08a',
        14,
        { tier: 'gold', enemyUid: e.uid, dmgVal: dmg, life: 0.80, riseSpd: 32, scalePop: true }
      );
    } else {
      // Tier 3: Red-gold shaking big crit / overdrive / fusion ult number!
      this.spawnFloater(
        e.x + (Math.random() - 0.5) * 16,
        e.y - 26,
        text || `${dmg}!`,
        color || '#ffdf70',
        18,
        { tier: 'crit', enemyUid: e.uid, dmgVal: dmg, life: 0.96, riseSpd: 26, shake: true, scalePop: true, strokeColor: '#a61134' }
      );
    }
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
    this.clearHybridChoice();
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

    // Compute Top-5 Damage Share Board & Battle MVP unit
    const statList = Object.values(this.unitStats);
    const totalDmg = statList.reduce((s, r) => s + r.dmg, 0);
    statList.sort((a, b) => totalDmg > 0
      ? (b.dmg + b.kills * 40) - (a.dmg + a.kills * 40)
      : b.eco - a.eco
    );
    const damageBoard = statList
      .filter(r => UNIT_MAP[r.id] && (r.dmg > 0 || r.eco > 0))
      .slice(0, 5)
      .map(r => {
        const u = UNIT_MAP[r.id];
        return {
          id: r.id,
          name: u.name,
          sprite: u.sprite,
          dmg: Math.round(r.dmg),
          eco: Math.round(r.eco),
          kills: r.kills,
          sharePct: totalDmg > 0 ? Math.min(100, Math.round((r.dmg / totalDmg) * 100)) : 0,
        };
      });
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
      wavesReached: this.mode === 'endless'
        ? Math.max(1, this.endlessWaveNum)
        : Math.min(this.stage.totalWaves, Math.max(1, this.currentWaveIdx + 1)),
      totalWaves: this.mode === 'endless' ? this.endlessWaveNum : this.stage.totalWaves,
      mowersLeft,
      clearSeconds: this.elapsedTime,
      clearSec: Math.round(this.elapsedTime),
      kills: this.kills,
      unitsLost: this.unitsLost,
      remainingEnergy: Math.round(this.energy),
      deployedValue,
      bossDmgRatio: this.bossInitialHp > 0 ? Math.min(1, this.bossDamageDealt / this.bossInitialHp) : 0,
      mvp,
      damageBoard,
      breachInfo: this.breachInfo,
      fusionCount: this.fusionCount,
      hybridCount: this.hybridCount,
      warpUsedCount: this.warpUsedCount,
      maxCombo: this.maxCombo,
      synergiesCount: this.announcedSynergies.size,
    };
    this.cb.onBattleEnd?.(result);
  }

  getHudSnapshot() {
    const totalW = this.mode === 'endless' ? Math.max(5, this.endlessWaveNum) : (this.stage?.totalWaves || 1);
    const curW = this.mode === 'endless' ? this.endlessWaveNum : (this.currentWaveIdx + 1);
    const boss = this.enemies.find(e => !e.dead && e.def.isBoss);
    const shortTitle = this.mode === 'endless'
      ? `无尽防线 · ${this.pickedPerks.length}强化`
      : this.mode === 'daily'
        ? `每日挑战 · ${(this.stage?.dateStr || '').slice(5)}`
        : `第 ${this.stage?.stageNum || 1} 关`;

    // Stage 1 Smart Onboarding: since p06 is pre-deployed, guide player to deploy p01 first, then stack-fuse p02 -> 雷霆无双!
    let onboardingCardIdx = -1;
    if (this.mode === 'campaign' && this.stage?.stageNum === 1 && !this.ended) {
      const hasCombat = this.units.some(u => !u.def.produceAmount && !u.def.isInstant);
      if (!hasCombat) {
        onboardingCardIdx = this.deck.findIndex(id => id === 'p01');
        if (onboardingCardIdx < 0) onboardingCardIdx = this.deck.findIndex(id => !UNIT_MAP[id]?.produceAmount && !UNIT_MAP[id]?.isInstant);
      } else if (this.fusionCount === 0) {
        // Highlight whichever dock card can immediately trigger a Canonical Mars Titan Fusion with a deployed ally!
        onboardingCardIdx = this.deck.findIndex(id =>
          this.units.some(u => Boolean(findTitanFusionRecipe(id, u.def.id)))
        );
      }
    }

    // Smooth continuous wave progress bar + exact Remaining Enemy counter!
    const aliveNow = this.enemies.filter(e => !e.dead).length;
    const curWaveUnspawned = this.currentWaveData ? Math.max(0, this.currentWaveData.spawns.length - this.waveSpawnedCount) : 0;
    let remainingEnemies = aliveNow + curWaveUnspawned;
    let smoothProgress = 0;
    if (this.mode === 'endless') {
      const waveLen = Math.max(1, this.currentWaveData?.spawns.length || 1);
      const inWaveFrac = Math.min(1, (this.waveSpawnedCount + Math.min(0.9, this.waveElapsed / Math.max(1, this.currentWaveData?.duration || 20))) / (waveLen + 1));
      smoothProgress = Math.min(1, (((this.endlessWaveNum - 1) % 5) + inWaveFrac) / 5);
    } else {
      let futureSpawns = 0;
      const wavesArr = this.stage?.waves || [];
      for (let wi = this.currentWaveIdx + 1; wi < wavesArr.length; wi++) {
        futureSpawns += wavesArr[wi].spawns.length;
      }
      remainingEnemies += futureSpawns;
      const totalSp = Math.max(1, this.totalStageSpawns);
      const spawnedProg = Math.min(totalSp, this.spawnedTotalCount);
      const waveTimeBonus = this.currentWaveData && this.waveSpawnedCount < this.currentWaveData.spawns.length
        ? Math.min(0.85, this.waveElapsed / Math.max(1, this.currentWaveData.spawns[this.waveSpawnedCount]?.delay || 1))
        : 0;
      smoothProgress = Math.min(1, Math.max(0.03, (spawnedProg + waveTimeBonus) / totalSp));
    }

    return {
      mode: this.mode,
      title: shortTitle,
      fullTitle: this.mode === 'endless' ? `无尽星海 · 第 ${this.endlessWaveNum} 波` : (this.stage?.title || ''),
      mutatorTip: this.stage?.mutator ? `今日词条【${this.stage.mutator.icon} ${this.stage.mutator.name}】：${this.stage.mutator.desc}` : '',
      onboardingCardIdx,
      energy: Math.floor(this.energy),
      overdrive: Math.floor(this.overdrive),
      overdriveActive: this.overdriveTimer > 0,
      overdriveTimer: this.overdriveTimer,
      curWave: curW,
      totalWaves: totalW,
      remainingEnemies,
      waveProgress: smoothProgress,
      deck: this.deck.map((id, idx) => {
        const u = UNIT_MAP[id];
        const cost = this.getUnitCost(u);
        const maxCd = this.getUnitCooldown(u);
        // Real-time Canonical Fusion Ready detection against deployed board units!
        let fusionReady = null;
        if (u && !u.isInstant) {
          for (const ally of this.units) {
            const rec = findTitanFusionRecipe(u.id, ally.def.id);
            if (rec) {
              const titan = rec.resultId === 'm00' ? FUSED_M00_DEF : UNIT_MAP[rec.resultId];
              fusionReady = {
                titanId: rec.resultId,
                titanName: titan?.name || '战神',
                partnerName: ally.def.name,
                skillName: rec.skillName,
                fee: rec.fusionFee || 0,
              };
              break;
            }
          }
        }
        return {
          idx, id, unit: u, cost,
          cd: this.cardCooldowns[idx] || 0,
          maxCd,
          affordable: this.energy >= cost,
          selected: this.selectedCardIdx === idx,
          fusionReady,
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
      warpCharges: this.warpCharges,
      warpMaxCharges: this.warpMaxCharges,
      warpCooldown: this.getWarpCooldown(),
      warpChargeTimer: this.warpChargeTimer,
      warpActive: Boolean(this.warpSourceUnit),
      upCapsuleCount: this.upCapsules.length,
      selectedUpUid: this.selectedUpUid,
      timeStopTimer: this.timeStopTimer,
      fusionCount: this.fusionCount,
      hybridCount: this.hybridCount,
      skills: this.skills.map((id, idx) => {
        const def = COMMANDER_SKILL_MAP[id];
        return {
          idx,
          id,
          def,
          cd: this.skillCooldowns[idx] || 0,
          maxCd: def ? Number((def.cooldown * this.skillCdMult).toFixed(1)) : 24,
          targeting: this.activeSkillTargetingIdx === idx,
        };
      }),
      boss: boss ? {
        name: boss.def.name,
        hp: Math.max(0, Math.round(boss.hp)),
        maxHp: boss.maxHp,
        shield: Math.max(0, Math.round(boss.shield)),
        maxShield: boss.maxShield || 0,
        armor: Math.max(0, Math.round(boss.armor)),
        maxArmor: boss.maxArmor || 0,
        enraged: boss.enraged,
        breakStun: (boss.breakStunTimer || 0) > 0,
        wingsAlive: Array.isArray(boss.wings) ? boss.wings.filter(w => !w.broken).length : 0,
      } : null,
    };
  }

  // ==================== 60FPS CANVAS RENDERING (HCI 90/10 DARK ARCADE VISUALS) ====================
  render() {
    const ctx = this.ctx;
    const dpr = this.dpr || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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

    // 2. 5x9 Tactical Hangar Grid + Sector Terrain Tiles (Module C) + Right-Edge 2.5s Incoming Warnings
    this.renderGrid(ctx);
    this.renderTerrains(ctx);
    this.renderIncomingWarnings(ctx);

    // 3. Boss Telegraph Warning Corridors & Lane-Switch Pre-Warnings (Norman Evaluation Signifier!)
    this.renderTelegraphs(ctx);

    // 4. Holographic Placement / Fusion Beacons / Warp Drag / Skill Reticle Preview
    this.renderPlacementGhost(ctx);

    // 5. Left Defense Line & 5 Emergency Lane Interceptors
    this.renderMowers(ctx);

    // 6. Deployed Fighters & Mars Titans
    this.renderUnits(ctx);

    // 7. Enemies, Boss Sub-Turrets & Boss Rolling Hazard Orbs
    this.renderEnemies(ctx);
    this.renderBossOrbs(ctx);

    // 8. Beams, Projectiles, Black Holes & Enemy Bullets
    this.renderBlackHoles(ctx);
    this.renderBeamsAndProjectiles(ctx);

    // 9. Energy Crystals, Tactical Supply Crates & UP Weapon Capsules
    this.renderCrystals(ctx);
    this.renderCrates(ctx);
    this.renderUpCapsules(ctx);

    // 10. Fusion Pillars, Muzzle Flashes, Explosions, Particles, Time-Stop Tint & Floaters
    this.renderFusionPillars(ctx);
    this.renderCombatJuice(ctx);
    this.renderParticlesAndFloaters(ctx);
    if (this.timeStopTimer > 0) this.renderTimeStopOverlay(ctx);

    // 11. Arcade Kill-Streak Combo Badge, Fusion Awakening Banner, PvZ Huge-Wave Alert, Boss Intro & Center Banner
    if (this.comboCount >= 3) this.renderComboBadge(ctx);
    if (this.fusionBanner) this.renderFusionBanner(ctx);
    else if (this.hugeWaveAlert) this.renderHugeWaveAlert(ctx);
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

    // Non-blocking Spatial Onboarding & Fusion Guide on Stage 1!
    if (this.mode === 'campaign' && this.stage?.stageNum === 1 && !this.ended) {
      const hasCombat = this.units.some(u => !u.def.produceAmount && !u.def.isInstant);
      if (!hasCombat && !this.grid[2][2]) {
        const gx = GRID_LEFT + 2 * CELL_W;
        const gy = GRID_TOP + 2 * CELL_H;
        const pulse = 0.55 + 0.45 * Math.sin(t * 7);
        ctx.save();
        ctx.fillStyle = `rgba(56, 189, 248, ${0.10 + pulse * 0.14})`;
        ctx.fillRect(gx + 3, gy + 3, CELL_W - 6, CELL_H - 6);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(gx + 3, gy + 3, CELL_W - 6, CELL_H - 6);
        ctx.setLineDash([]);
        ctx.font = '800 11px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#0d101b';
        ctx.fillRect(gx - 20, gy - 21, CELL_W + 40, 18);
        ctx.fillStyle = '#38bdf8';
        ctx.fillText('① 部署「雷霆突击」迎敌', gx + CELL_W / 2, gy - 8.5);
        ctx.restore();
      } else if (hasCombat && this.fusionCount === 0 && this.selectedCardIdx < 0 && this.hoveredDeckIdx < 0 && !this.boardDrag?.active) {
        // Gentle Stage 1 Fusion High-Energy Prompt (prioritizes 0-fee flagship fusion like p01+p02 -> 雷霆无双!)
        let fuseGuide = null;
        for (const u of this.units) {
          for (const cid of this.deck) {
            const rec = findTitanFusionRecipe(u.def.id, cid);
            if (rec) {
              const partner = UNIT_MAP[cid];
              const titan = rec.resultId === 'm00' ? FUSED_M00_DEF : UNIT_MAP[rec.resultId];
              if (partner && titan) {
                const cand = { unit: u, partner, titan, fee: rec.fusionFee || 0 };
                if (!fuseGuide || cand.fee < fuseGuide.fee) fuseGuide = cand;
              }
            }
          }
        }
        if (fuseGuide) {
          const u = fuseGuide.unit;
          const gx = GRID_LEFT + u.col * CELL_W;
          const gy = GRID_TOP + u.row * CELL_H;
          const pulse = 0.55 + 0.45 * Math.sin(t * 6.5);
          const lbl = `👑 叠放「${fuseGuide.partner.name}」合体 → ${fuseGuide.titan.name}!`;
          ctx.save();
          ctx.strokeStyle = `rgba(255, 224, 138, ${0.55 + pulse * 0.4})`;
          ctx.lineWidth = 2.2;
          ctx.setLineDash([6, 4]);
          ctx.strokeRect(gx + 3, gy + 3, CELL_W - 6, CELL_H - 6);
          ctx.setLineDash([]);
          ctx.font = '800 10.5px "PingFang SC", sans-serif';
          const tw = Math.max(CELL_W + 46, ctx.measureText(lbl).width + 16);
          const bx = Math.max(GRID_LEFT, Math.min(LOGICAL_W - tw - 8, gx + CELL_W / 2 - tw / 2));
          const by = gy < 92 ? gy + CELL_H + 4 : gy - 22;
          ctx.fillStyle = 'rgba(20, 14, 10, 0.92)';
          ctx.strokeStyle = '#ffe08a';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.roundRect(bx, by, tw, 19, 6);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ffe08a';
          ctx.textAlign = 'center';
          ctx.fillText(lbl, bx + tw / 2, by + 13);
          ctx.restore();
        }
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

  renderIncomingWarnings(ctx) {
    const w = this.currentWaveData;
    if (!w || !w.spawns || this.waveSpawnedCount >= w.spawns.length) return;
    // Peek ahead up to 2.5s before enemy enters the right edge!
    const laneAlerts = new Map();
    for (let i = this.waveSpawnedCount; i < w.spawns.length; i++) {
      const sp = w.spawns[i];
      const rem = sp.delay - this.waveElapsed;
      if (rem > 2.55) break;
      if (rem < -0.1) continue;
      const def = ENEMIES[sp.type];
      if (!def) continue;
      const severity = def.isBoss ? 4 : def.isElite ? 3 : (def.ability === 'vault' || def.ability === 'kamikaze') ? 2 : 1;
      const prev = laneAlerts.get(sp.lane);
      if (!prev || severity > prev.severity || (severity === prev.severity && rem < prev.rem)) {
        laneAlerts.set(sp.lane, { rem: Math.max(0.1, rem), def, severity });
      }
    }
    if (!laneAlerts.size) return;

    const pulse = 0.55 + 0.45 * Math.sin(this.elapsedTime * 14);
    ctx.save();
    for (const [lane, info] of laneAlerts.entries()) {
      const cy = this.rowToY(lane);
      const isDanger = info.severity >= 2;
      const tag = info.def.isBoss
        ? `👑 首领 ${info.rem.toFixed(1)}s`
        : info.def.isElite
          ? `⚔ 精英 ${info.rem.toFixed(1)}s`
          : info.def.ability === 'vault'
            ? `⚡ 跃迁 ${info.rem.toFixed(1)}s`
            : info.def.ability === 'kamikaze'
              ? `💣 自爆 ${info.rem.toFixed(1)}s`
              : `◀ ${info.rem.toFixed(1)}s`;
      const bw = isDanger ? 92 : 56;
      const bx = LOGICAL_W - bw - 6;
      const by = cy - 13;
      ctx.fillStyle = isDanger
        ? `rgba(74, 14, 28, ${0.78 + pulse * 0.18})`
        : `rgba(22, 26, 44, ${0.65 + pulse * 0.16})`;
      ctx.strokeStyle = isDanger ? '#ff5c7a' : 'rgba(255, 224, 138, 0.72)';
      ctx.lineWidth = isDanger ? 1.8 : 1.2;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, 26, 7);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isDanger ? '#ffd4dd' : '#ffe08a';
      ctx.font = `800 ${isDanger ? 10.5 : 10}px "PingFang SC", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, bx + bw / 2, cy + 0.5);
    }
    ctx.restore();
  }

  renderTelegraphs(ctx) {
    const t = this.elapsedTime;
    const pulse = 0.5 + 0.5 * Math.sin(t * 18);
    // Boss 1.2s Lane-Switch Pre-Warning Corridor & Arrow!
    for (const e of this.enemies) {
      if (!e.dead && e.def.isBoss && e.pendingLaneSwitch) {
        const sw = e.pendingLaneSwitch;
        const ty = GRID_TOP + sw.nextRow * CELL_H;
        const targetCenterY = this.rowToY(sw.nextRow);
        ctx.save();
        ctx.fillStyle = `rgba(255, 196, 86, ${0.08 + pulse * 0.08})`;
        ctx.fillRect(GRID_LEFT + GRID_W * 0.55, ty + 4, GRID_W * 0.45, CELL_H - 8);
        ctx.strokeStyle = `rgba(255, 224, 138, ${0.55 + pulse * 0.35})`;
        ctx.lineWidth = 1.8;
        ctx.setLineDash([7, 5]);
        ctx.strokeRect(GRID_LEFT + GRID_W * 0.55, ty + 4, GRID_W * 0.45, CELL_H - 8);
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.x, targetCenterY);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#ffe08a';
        ctx.font = '800 11px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`↕ 首领换道预告 ${sw.timer.toFixed(1)}s`, GRID_LEFT + GRID_W * 0.77, targetCenterY + 4);
        ctx.restore();
      }
    }

    const canInterruptNow = this.overdrive >= 85 && this.overdriveTimer <= 0;
    for (const tg of this.telegraphs) {
      if (tg.col !== undefined) {
        const x = GRID_LEFT + tg.col * CELL_W;
        const y = GRID_TOP + tg.row * CELL_H;
        ctx.fillStyle = `rgba(255, 92, 122, ${0.18 + pulse * 0.22})`;
        ctx.fillRect(x, y, CELL_W, CELL_H);
        ctx.strokeStyle = '#ffe08a';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 2, y + 2, CELL_W - 4, CELL_H - 4);
        ctx.fillStyle = 'rgba(18, 8, 16, 0.86)';
        ctx.fillRect(x + 4, y + 4, CELL_W - 8, 16);
        ctx.fillStyle = '#ffe08a';
        ctx.font = '800 10px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${tg.label || '⚡ 落雷'} ${tg.timer.toFixed(1)}s`, x + CELL_W / 2, y + 15.5);
      } else {
        const y = GRID_TOP + tg.row * CELL_H;
        ctx.fillStyle = `rgba(255, 92, 122, ${0.15 + pulse * 0.17})`;
        ctx.fillRect(GRID_LEFT, y, GRID_W, CELL_H);
        ctx.strokeStyle = `rgba(255, 224, 138, ${0.50 + pulse * 0.42})`;
        ctx.lineWidth = 2.2;
        ctx.strokeRect(GRID_LEFT, y + 2, GRID_W, CELL_H - 4);
        ctx.fillStyle = '#ffe08a';
        ctx.font = '800 13px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        const intHint = canInterruptNow ? ' · 按 [Space] 暴走完美打断！' : '';
        ctx.fillText(`${tg.label} (${tg.timer.toFixed(1)}s)${intHint}`, GRID_LEFT + GRID_W * 0.46, y + CELL_H / 2 + 5);
      }
    }
  }

  renderTerrains(ctx) {
    const t = this.elapsedTime;
    for (const tr of this.terrains) {
      if (tr.broken) continue;
      const def = TERRAIN_DEFS[tr.kind];
      if (!def) continue;
      const x = GRID_LEFT + tr.col * CELL_W;
      const y = GRID_TOP + tr.row * CELL_H;
      const cx = x + CELL_W / 2, cy = y + CELL_H / 2;
      const pulse = 0.55 + 0.45 * Math.sin(t * 4.5 + tr.row + tr.col);

      ctx.save();
      if (tr.kind === 'superconduct') {
        ctx.fillStyle = `rgba(255, 224, 138, ${0.12 + pulse * 0.08})`;
        ctx.fillRect(x + 3, y + 3, CELL_W - 6, CELL_H - 6);
        ctx.strokeStyle = `rgba(255, 224, 138, ${0.55 + pulse * 0.35})`;
        ctx.lineWidth = 1.6;
        ctx.strokeRect(x + 4, y + 4, CELL_W - 8, CELL_H - 8);
      } else if (tr.kind === 'cryo_lane') {
        ctx.fillStyle = `rgba(56, 189, 248, ${0.13 + pulse * 0.08})`;
        ctx.fillRect(x + 3, y + 3, CELL_W - 6, CELL_H - 6);
        ctx.strokeStyle = `rgba(56, 189, 248, ${0.55 + pulse * 0.3})`;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x + 4, y + 4, CELL_W - 8, CELL_H - 8);
      } else if (tr.kind === 'magma_overdrive') {
        ctx.fillStyle = `rgba(251, 146, 60, ${0.14 + pulse * 0.10})`;
        ctx.fillRect(x + 3, y + 3, CELL_W - 6, CELL_H - 6);
        ctx.strokeStyle = `rgba(251, 146, 60, ${0.6 + pulse * 0.3})`;
        ctx.lineWidth = 1.6;
        ctx.strokeRect(x + 4, y + 4, CELL_W - 8, CELL_H - 8);
      } else if (tr.kind === 'void_rift') {
        const warn = tr.warnTimer > 0;
        const vr = warn ? 32 + Math.sin(t * 16) * 4 : 24 + Math.sin(t * 4) * 2;
        const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, vr);
        g.addColorStop(0, warn ? 'rgba(255, 92, 122, 0.85)' : 'rgba(192, 132, 252, 0.72)');
        g.addColorStop(0.6, 'rgba(88, 28, 135, 0.55)');
        g.addColorStop(1, 'rgba(88, 28, 135, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, vr, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = warn ? '#ffe08a' : '#c084fc';
        ctx.lineWidth = warn ? 2.4 : 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, vr * 0.78, t * 3, t * 3 + Math.PI * 1.5);
        ctx.stroke();
      } else if (tr.kind === 'meteor_bunker') {
        // Destructible Space Boulder with authentic asteroid look + HP bar
        const img = Sprites.get('./assets/enemies/yunshi.png');
        ctx.fillStyle = 'rgba(148, 163, 184, 0.12)';
        ctx.fillRect(x + 4, y + 4, CELL_W - 8, CELL_H - 8);
        if (img) {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(t * 0.35 + tr.row);
          this.drawAspect(ctx, img, 60);
          ctx.restore();
        } else {
          ctx.fillStyle = '#64748b';
          ctx.beginPath();
          ctx.arc(cx, cy, 24, 0, Math.PI * 2);
          ctx.fill();
        }
        // HP bar on meteor bunker
        const bw = 54, bh = 5;
        const ratio = Math.max(0, tr.hp / Math.max(1, tr.maxHp));
        ctx.fillStyle = 'rgba(10, 12, 20, 0.88)';
        ctx.fillRect(cx - bw / 2, y + 8, bw, bh);
        ctx.fillStyle = '#ffe08a';
        ctx.fillRect(cx - bw / 2, y + 8, bw * ratio, bh);
      }

      // Subtle corner label pill so players instantly learn each terrain!
      const tagTxt = tr.kind === 'void_rift' && tr.warnTimer > 0
        ? `🌀 突袭 ${tr.warnTimer.toFixed(1)}s`
        : `${def.icon} ${def.name.slice(0, 4)}`;
      ctx.font = '800 9.5px "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(11, 13, 22, 0.78)';
      ctx.fillRect(x + 8, y + CELL_H - 18, CELL_W - 16, 13);
      ctx.fillStyle = def.color;
      ctx.fillText(tagTxt, cx, y + CELL_H - 8.5);
      ctx.restore();
    }
  }

  renderPlacementGhost(ctx) {
    const t = this.elapsedTime;
    const pulse = 0.55 + 0.45 * Math.sin(t * 8);

    // 1. Commander Active Skill Targeting Preview (Black Hole radius / Railgun full lane!)
    if (this.activeSkillTargetingIdx >= 0) {
      const skId = this.skills[this.activeSkillTargetingIdx];
      const pos = this.pointerLogical;
      if (skId === 'blackhole') {
        ctx.save();
        ctx.fillStyle = `rgba(167, 139, 250, ${0.14 + pulse * 0.10})`;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, CELL_W * 2.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#c4b5fd';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([8, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#ffe08a';
        ctx.font = '800 13px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('🌀 点击释放引力黑洞 (右键取消)', pos.x, pos.y - 14);
        ctx.restore();
      } else if (skId === 'railgun') {
        const laneR = this.hoverCell ? this.hoverCell.r : Math.max(0, Math.min(ROWS - 1, Math.floor((pos.y - GRID_TOP) / CELL_H)));
        const ly = GRID_TOP + laneR * CELL_H;
        ctx.save();
        ctx.fillStyle = `rgba(56, 224, 255, ${0.18 + pulse * 0.12})`;
        ctx.fillRect(GRID_LEFT, ly + 4, GRID_W, CELL_H - 8);
        ctx.strokeStyle = '#ffe08a';
        ctx.lineWidth = 2.4;
        ctx.strokeRect(GRID_LEFT, ly + 4, GRID_W, CELL_H - 8);
        ctx.fillStyle = '#ffe08a';
        ctx.font = '800 14px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`☢️ 点击轰击第 ${laneR + 1} 航道轨道电磁炮 (右键取消)`, GRID_LEFT + GRID_W * 0.5, ly + CELL_H / 2 + 5);
        ctx.restore();
      }
      return;
    }

    // 2. Highlight eligible permanent fighters when holding an UP Weapon Capsule!
    if (this.selectedUpUid !== null || this.upDrag?.active) {
      ctx.save();
      for (const u of this.units) {
        if (u.def.isInstant || u.tempTimer > 0 || (u.upTier || 0) >= 2) continue;
        const ux = GRID_LEFT + u.col * CELL_W, uy = GRID_TOP + u.row * CELL_H;
        ctx.fillStyle = `rgba(255, 224, 138, ${0.14 + pulse * 0.14})`;
        ctx.fillRect(ux + 3, uy + 3, CELL_W - 6, CELL_H - 6);
        ctx.strokeStyle = '#ffe08a';
        ctx.lineWidth = 2.2;
        ctx.strokeRect(ux + 3, uy + 3, CELL_W - 6, CELL_H - 6);
        ctx.fillStyle = '#ffe08a';
        ctx.font = '800 10.5px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(u.upTier === 1 ? '⚡ MAX UP' : '⚡ UP进化', ux + CELL_W / 2, uy + 14);
      }
      ctx.restore();
      return;
    }

    // 3. Highlight Fusion/Hybrid Partner Beacons when dragging a deployed unit, warping, holding a card, OR hovering a dock card!
    const activeMover = this.boardDrag?.active ? this.boardDrag.unit : this.warpSourceUnit;
    const activeCardIdx = this.selectedCardIdx >= 0 ? this.selectedCardIdx : this.hoveredDeckIdx;
    const activeCardDef = (!activeMover && activeCardIdx >= 0) ? UNIT_MAP[this.deck[activeCardIdx]] : null;
    const checkDef = activeMover ? activeMover.def : activeCardDef;
    if (checkDef && !checkDef.isInstant) {
      ctx.save();
      for (const ally of this.units) {
        if (ally === activeMover) continue;
        const ux = GRID_LEFT + ally.col * CELL_W, uy = GRID_TOP + ally.row * CELL_H;
        const recipe = findTitanFusionRecipe(checkDef.id, ally.def.id);
        if (recipe) {
          const titanName = (recipe.resultId === 'm00' ? FUSED_M00_DEF.name : UNIT_MAP[recipe.resultId]?.name) || '战神';
          const feeTxt = recipe.fusionFee > 0 ? ` (+${recipe.fusionFee})` : '';
          const labelTxt = `👑 叠放合体 → ${titanName}!${feeTxt}`;
          // Vivid pulsing gold-violet double border + glowing fill!
          const g = ctx.createLinearGradient(ux, uy, ux + CELL_W, uy + CELL_H);
          g.addColorStop(0, `rgba(255, 224, 138, ${0.26 + pulse * 0.20})`);
          g.addColorStop(1, `rgba(183, 167, 255, ${0.26 + pulse * 0.20})`);
          ctx.fillStyle = g;
          ctx.fillRect(ux + 1, uy + 1, CELL_W - 2, CELL_H - 2);
          ctx.strokeStyle = '#ffe08a';
          ctx.lineWidth = 3.0;
          ctx.strokeRect(ux + 1.5, uy + 1.5, CELL_W - 3, CELL_H - 3);
          ctx.strokeStyle = '#c084fc';
          ctx.lineWidth = 1.6;
          ctx.strokeRect(ux + 5, uy + 5, CELL_W - 10, CELL_H - 10);

          // Prominent floating gold-violet pill label above the target ally!
          ctx.font = '900 10.5px "PingFang SC", sans-serif';
          const tw = Math.max(CELL_W + 34, ctx.measureText(labelTxt).width + 16);
          const lx = Math.max(GRID_LEFT, Math.min(LOGICAL_W - tw - 6, ux + CELL_W / 2 - tw / 2));
          const ly = uy < 86 ? uy + CELL_H + 3 : uy - 21;
          ctx.fillStyle = 'rgba(26, 14, 34, 0.96)';
          ctx.strokeStyle = '#ffe08a';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(lx, ly, tw, 19, 6);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ffe08a';
          ctx.textAlign = 'center';
          ctx.fillText(labelTxt, lx + tw / 2, ly + 13);
        } else {
          const mod = findHybridMod(checkDef, ally) || (activeMover ? findHybridMod(ally.def, activeMover) : null);
          if (mod) {
            ctx.fillStyle = `rgba(56, 224, 255, ${0.13 + pulse * 0.10})`;
            ctx.fillRect(ux + 3, uy + 3, CELL_W - 6, CELL_H - 6);
            ctx.strokeStyle = mod.color || '#38e0ff';
            ctx.lineWidth = 1.8;
            ctx.setLineDash([5, 3]);
            ctx.strokeRect(ux + 3, uy + 3, CELL_W - 6, CELL_H - 6);
            ctx.setLineDash([]);
            const modLbl = `🔧 杂交改装 · ${mod.name}`;
            ctx.font = '800 9.5px "PingFang SC", sans-serif';
            const mw = Math.max(CELL_W + 8, ctx.measureText(modLbl).width + 12);
            const mx = Math.max(GRID_LEFT, Math.min(LOGICAL_W - mw - 6, ux + CELL_W / 2 - mw / 2));
            const my = uy < 84 ? uy + CELL_H + 3 : uy - 18;
            ctx.fillStyle = 'rgba(10, 18, 32, 0.92)';
            ctx.strokeStyle = mod.color || '#38e0ff';
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.roundRect(mx, my, mw, 16, 5);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#7dd3fc';
            ctx.textAlign = 'center';
            ctx.fillText(modLbl, mx + mw / 2, my + 11.5);
          }
        }
      }
      ctx.restore();
    }

    // 4. Draw Board-Drag or Click-to-Warp Tether + Ghost (red cooldown warning when warpCharges === 0 on non-fusion cell!)
    if (activeMover) {
      const destPos = this.boardDrag?.active ? { x: this.boardDrag.curX, y: this.boardDrag.curY } : this.pointerLogical;
      const hoveredAlly = this.hoverCell ? this.grid[this.hoverCell.r]?.[this.hoverCell.c] : null;
      const hoverIsFuseOrMod = Boolean(
        hoveredAlly
        && hoveredAlly !== activeMover
        && (
          findTitanFusionRecipe(activeMover.def.id, hoveredAlly.def.id)
          || findHybridMod(activeMover.def, hoveredAlly)
          || findHybridMod(hoveredAlly.def, activeMover)
        )
      );
      const hoverBlockedTerrain = Boolean(
        this.hoverCell
        && this.getTerrainAt(this.hoverCell.r, this.hoverCell.c)
        && TERRAIN_DEFS[this.getTerrainAt(this.hoverCell.r, this.hoverCell.c).kind]?.blocksDeploy
      );
      const warpOnCooldown = this.warpCharges <= 0 && !hoverIsFuseOrMod;
      const isInvalidDrop = hoverBlockedTerrain || warpOnCooldown;
      const lineCol = hoverIsFuseOrMod ? '#ffe08a' : (isInvalidDrop ? '#ff5c7a' : '#38e0ff');

      ctx.save();
      ctx.strokeStyle = lineCol;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(activeMover.x, activeMover.y);
      ctx.lineTo(destPos.x, destPos.y);
      ctx.stroke();
      ctx.setLineDash([]);

      if (this.hoverCell && (this.hoverCell.r !== activeMover.row || this.hoverCell.c !== activeMover.col)) {
        const hx = GRID_LEFT + this.hoverCell.c * CELL_W, hy = GRID_TOP + this.hoverCell.r * CELL_H;
        if (isInvalidDrop) {
          ctx.fillStyle = 'rgba(255, 92, 122, 0.22)';
          ctx.fillRect(hx + 2, hy + 2, CELL_W - 4, CELL_H - 4);
        }
        ctx.strokeStyle = lineCol;
        ctx.lineWidth = 2.2;
        ctx.strokeRect(hx + 2, hy + 2, CELL_W - 4, CELL_H - 4);
        if (warpOnCooldown && !hoverBlockedTerrain) {
          const rem = Math.max(0.1, this.getWarpCooldown() - this.warpChargeTimer);
          ctx.fillStyle = 'rgba(24, 10, 16, 0.88)';
          ctx.fillRect(hx + 4, hy + CELL_H - 20, CELL_W - 8, 16);
          ctx.fillStyle = '#ff9bb0';
          ctx.font = '800 9.5px "PingFang SC", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`⏳ 冷却 ${rem.toFixed(1)}s`, hx + CELL_W / 2, hy + CELL_H - 8.5);
        }
      }
      const img = Sprites.get(activeMover.def.sprite);
      if (img) {
        ctx.globalAlpha = isInvalidDrop ? 0.45 : 0.72;
        ctx.translate(destPos.x, destPos.y);
        if (!activeMover.def.isTitan) ctx.rotate(Math.PI / 2);
        this.drawAspect(ctx, img, activeMover.def.isTitan ? 74 : 62);
      }
      ctx.restore();
      return;
    }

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
      // Subtle hover outline + Terrain hover tooltip if hovering a special terrain tile!
      ctx.strokeStyle = 'rgba(183, 167, 255, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 1, y + 1, CELL_W - 2, CELL_H - 2);
      const hTr = this.getTerrainAt(r, c);
      if (hTr && TERRAIN_DEFS[hTr.kind]) {
        const td = TERRAIN_DEFS[hTr.kind];
        const tipW = 248;
        const tx = Math.max(GRID_LEFT, Math.min(LOGICAL_W - tipW - 8, x + CELL_W / 2 - tipW / 2));
        const ty = y < 90 ? y + CELL_H + 6 : y - 28;
        ctx.save();
        ctx.fillStyle = 'rgba(12, 15, 26, 0.94)';
        ctx.strokeStyle = td.color;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(tx, ty, tipW, 22, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = td.color;
        ctx.font = '700 10.5px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${td.icon} ${td.name}：${td.desc.slice(0, 22)}`, tx + tipW / 2, ty + 14.5);
        ctx.restore();
      }
      return;
    }

    const def = UNIT_MAP[this.deck[this.selectedCardIdx]];
    if (!def) return;
    const hTr = this.getTerrainAt(r, c);
    const blockedByTerrain = Boolean(hTr && TERRAIN_DEFS[hTr.kind]?.blocksDeploy && !def.isInstant);
    const existing = this.grid[r][c];
    const fusionMatch = existing ? findTitanFusionRecipe(def.id, existing.def.id) : null;
    const hybridMatch = (existing && !fusionMatch) ? findHybridMod(def, existing) : null;
    const valid = !blockedByTerrain && (def.isInstant || !existing || Boolean(fusionMatch) || Boolean(hybridMatch));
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
        const rangeW = Math.min(LOGICAL_W - cx, (def.range || 9) * CELL_W);
        const isGlobal = def.pattern === 'feather_storm';
        const isTriLane = def.pattern === 'tri_homing' || def.pattern === 'glacier_lord' || def.pattern === 'freedom_barrage';
        const lanesToDraw = isGlobal
          ? [0, 1, 2, 3, 4]
          : isTriLane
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

    ctx.fillStyle = fusionMatch
      ? 'rgba(255, 224, 138, 0.34)'
      : hybridMatch
        ? 'rgba(56, 224, 255, 0.24)'
        : valid ? 'rgba(183, 167, 255, 0.20)' : 'rgba(255, 92, 122, 0.25)';
    ctx.fillRect(x, y, CELL_W, CELL_H);
    ctx.strokeStyle = fusionMatch ? '#ffe08a' : hybridMatch ? '#38e0ff' : valid ? (def.isTitan ? '#ffe08a' : '#b7a7ff') : '#ff5c7a';
    ctx.lineWidth = fusionMatch ? 2.8 : 2;
    ctx.strokeRect(x + 2, y + 2, CELL_W - 4, CELL_H - 4);

    // Draw translucent hologram (or resulting Mars Titan when hovering a fusion target!)
    const previewDef = fusionMatch ? (fusionMatch.resultId === 'm00' ? FUSED_M00_DEF : UNIT_MAP[fusionMatch.resultId]) : def;
    const totalNeed = this.getUnitCost(def) + (fusionMatch ? (fusionMatch.fusionFee || 0) : 0);
    const cdRem = this.cardCooldowns[this.selectedCardIdx] || 0;
    const deficit = Math.max(0, totalNeed - Math.floor(this.energy));
    const isPreselectWait = cdRem > 0.05 || deficit > 0;
    const img = Sprites.get(previewDef.sprite);
    if (img) {
      ctx.save();
      ctx.globalAlpha = isPreselectWait ? 0.42 : 0.76;
      ctx.translate(cx, cy);
      if (!previewDef.isTitan) ctx.rotate(Math.PI / 2);
      const sz = previewDef.isTitan ? 74 : 62;
      this.drawAspect(ctx, img, sz);
      ctx.restore();
    }
    if (isPreselectWait) {
      const waitTxt = cdRem > 0.05 ? `⏳ 冷却 ${cdRem.toFixed(1)}s` : `💎 差 ${deficit} 星能`;
      ctx.save();
      ctx.fillStyle = 'rgba(20, 12, 22, 0.92)';
      ctx.strokeStyle = '#ff94a4';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(cx - 46, y + CELL_H - 22, 92, 18, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffd4dd';
      ctx.font = '800 10px "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(waitTxt, cx, y + CELL_H - 9.5);
      ctx.restore();
    } else if (fusionMatch && fusionMatch.fusionFee > 0) {
      ctx.fillStyle = '#ffe08a';
      ctx.font = '800 10.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`合体充能 +${fusionMatch.fusionFee}`, cx, y + CELL_H - 6);
    }
  }

  renderMowers(ctx) {
    const p01 = Sprites.get('./assets/fighters/p01.png');
    const pulse = 0.5 + 0.5 * Math.sin(this.elapsedTime * 5.5);
    for (const m of this.mowers) {
      const y = this.rowToY(m.row);
      if (m.used) {
        // Persistent Defense Breach Gap Signifier on leftmost edge of expended lane!
        ctx.save();
        const ly = GRID_TOP + m.row * CELL_H;
        const gapGrad = ctx.createLinearGradient(GRID_LEFT - 72, ly, GRID_LEFT + 6, ly);
        gapGrad.addColorStop(0, `rgba(185, 28, 58, ${0.28 + pulse * 0.16})`);
        gapGrad.addColorStop(1, 'rgba(185, 28, 58, 0.04)');
        ctx.fillStyle = gapGrad;
        ctx.fillRect(GRID_LEFT - 70, ly + 4, 72, CELL_H - 8);
        ctx.fillStyle = 'rgba(42, 10, 18, 0.88)';
        ctx.strokeStyle = `rgba(255, 92, 122, ${0.65 + pulse * 0.3})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(GRID_LEFT - 66, y - 11, 56, 22, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ff94a4';
        ctx.font = '800 10px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('⚠️ 缺口', GRID_LEFT - 38, y + 0.5);
        ctx.restore();
        continue;
      }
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

      // Aegis Energy Shield Halo (Module D) & Warp Phase Shimmer (Module B)
      if (u.shieldHp > 0) {
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, 35, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(52, 211, 153, 0.12)';
        ctx.fill();
      }
      if (u.warpInvuln > 0) {
        ctx.strokeStyle = '#38e0ff';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, 39, t * 8, t * 8 + Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // UP Capsule Weapon Evolution Badge (UP / MAX!)
      if ((u.upTier || 0) >= 1) {
        const isMax = u.upTier >= 2;
        ctx.fillStyle = isMax ? 'rgba(72, 22, 10, 0.92)' : 'rgba(10, 32, 52, 0.90)';
        ctx.strokeStyle = isMax ? '#ffe08a' : '#38e0ff';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(-36, -37, 30, 13, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isMax ? '#ffe08a' : '#7dd3fc';
        ctx.font = '900 8.5px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(isMax ? 'MAX' : 'UP', -21, -27.5);
      }

      // Fusion Crown / Hybrid Mod Micro-Badge
      if (u.fusionRecipeId) {
        ctx.fillStyle = '#ffe08a';
        ctx.font = '800 11px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('👑', -37, 25);
      } else if (u.hybridMod && HYBRID_MODS[u.hybridMod]) {
        const hm = HYBRID_MODS[u.hybridMod];
        ctx.fillStyle = 'rgba(12, 16, 30, 0.90)';
        ctx.strokeStyle = hm.color || '#38e0ff';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(-28, 21, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.font = '700 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(hm.icon, -28, 21.5);
        ctx.textBaseline = 'alphabetic';
      }

      // Temp Airdrop Titan Countdown Arc
      if (u.tempTimer > 0 && u.tempMaxTimer > 0) {
        const frac = Math.max(0, u.tempTimer / u.tempMaxTimer);
        ctx.strokeStyle = '#ffe08a';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, 36, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
        ctx.stroke();
      }

      // Compact HP & Shield bar (only when damaged, shielded, or tank unit)
      if (u.hp < u.maxHp || u.shieldHp > 0 || def.hp >= 2000) {
        const bw = 54, bh = 5;
        const ratio = Math.max(0, u.hp / u.maxHp);
        ctx.fillStyle = 'rgba(10,12,20,0.85)';
        ctx.fillRect(-bw / 2, 28, bw, bh);
        ctx.fillStyle = ratio > 0.5 ? '#34d399' : ratio > 0.25 ? '#ffe08a' : '#ff5c7a';
        ctx.fillRect(-bw / 2, 28, bw * ratio, bh);
        if (u.shieldHp > 0) {
          ctx.fillStyle = '#38e0ff';
          ctx.fillRect(-bw / 2, 24.5, bw * Math.min(1, u.shieldHp / Math.max(400, u.maxHp * 0.6)), 2.5);
        }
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
      ctx.translate(e.x + (e.hitRecoil || 0), e.y + Math.sin(t * 4 + e.uid) * 1.8);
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
          ctx.globalAlpha = 0.68;
          this.drawAspect(ctx, img, e.def.size);
        }
        ctx.restore();
      } else {
        ctx.fillStyle = '#ff5c7a';
        ctx.beginPath();
        ctx.arc(0, 0, e.def.size * 0.35, 0, Math.PI * 2);
        ctx.fill();
      }

      // Status Body Visual Overlays: Icy-blue Frost filter + crystal shards & Fiery Burn glow!
      if (e.slowTimer > 0 || e.stunTimer > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const fr = e.def.size * 0.44;
        const fg = ctx.createRadialGradient(0, 0, 2, 0, 0, fr);
        fg.addColorStop(0, 'rgba(56, 189, 248, 0.36)');
        fg.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(0, 0, fr, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#bae6fd';
        for (let k = 0; k < 3; k++) {
          const ang = t * 2.6 + k * 2.1 + e.uid;
          const fx = Math.cos(ang) * fr * 0.72;
          const fy = Math.sin(ang) * fr * 0.56;
          ctx.beginPath();
          ctx.moveTo(fx, fy - 4); ctx.lineTo(fx + 3, fy); ctx.lineTo(fx, fy + 4); ctx.lineTo(fx - 3, fy);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
      if (e.burnTimer > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const flr = e.def.size * 0.42 + Math.sin(t * 22 + e.uid) * 3;
        const bg = ctx.createRadialGradient(4, 0, 3, 4, 0, flr);
        bg.addColorStop(0, 'rgba(255, 196, 80, 0.42)');
        bg.addColorStop(0.55, 'rgba(251, 113, 36, 0.26)');
        bg.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(4, 0, flr, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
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

      // Module E: Destructible Left & Right Boss Wing Sub-Turrets!
      if (e.def.isBoss && Array.isArray(e.wings)) {
        for (const w of e.wings) {
          const wy = w.offsetY;
          if (!w.broken) {
            ctx.fillStyle = 'rgba(42, 18, 34, 0.92)';
            ctx.strokeStyle = '#fb923c';
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.roundRect(-34, wy - 10, 26, 20, 5);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#ffe08a';
            ctx.beginPath();
            ctx.arc(-26, wy, 4.5, 0, Math.PI * 2);
            ctx.fill();
            // Wing HP bar
            const wr = Math.max(0, w.hp / Math.max(1, w.maxHp));
            ctx.fillStyle = 'rgba(10,12,20,0.9)';
            ctx.fillRect(-35, wy + (wy < 0 ? -15 : 12), 28, 3.5);
            ctx.fillStyle = '#fb923c';
            ctx.fillRect(-35, wy + (wy < 0 ? -15 : 12), 28 * wr, 3.5);
          } else {
            ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
            ctx.font = '700 10px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('✕破', -22, wy + 3);
          }
        }
      }

      // Boss Break-Stun (+60% Vulnerable) Golden Halo!
      if (e.breakStunTimer > 0) {
        ctx.strokeStyle = '#ffe08a';
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, e.def.size * 0.56, t * 6, t * 6 + Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#ffe08a';
        ctx.font = '900 12px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`⚡ 破防眩晕 ${e.breakStunTimer.toFixed(1)}s (+60%易伤)`, 0, -e.def.size * 0.56 - 12);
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

    // Authentic Clover Friendly Projectiles with sleek translucent ion trails (even outside Overdrive!)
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
          const tailLen = sz * 1.05;
          const tg = ctx.createLinearGradient(0, sz * 0.08, 0, sz * 0.08 + tailLen);
          tg.addColorStop(0, p.isOverdriveBolt ? 'rgba(255, 238, 160, 0.78)' : 'rgba(255, 224, 138, 0.58)');
          tg.addColorStop(0.45, 'rgba(255, 180, 72, 0.25)');
          tg.addColorStop(1, 'rgba(255, 160, 60, 0)');
          ctx.fillStyle = tg;
          ctx.beginPath();
          ctx.moveTo(-sz * 0.11, sz * 0.10);
          ctx.lineTo(sz * 0.11, sz * 0.10);
          ctx.lineTo(0, sz * 0.10 + tailLen);
          ctx.closePath();
          ctx.fill();
          this.drawAspect(ctx, spImg, sz * 1.22);
        } else {
          // Crisp semi-transparent colored ion trail on ALL standard shots (Thunder Fighter punch!)
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const tailLen = sz * 0.85;
          const tg = ctx.createLinearGradient(0, sz * 0.06, 0, sz * 0.06 + tailLen);
          tg.addColorStop(0, p.color || '#b7a7ff');
          tg.addColorStop(1, 'rgba(183, 167, 255, 0)');
          ctx.globalAlpha = p.isUpBolt ? 0.58 : 0.44;
          ctx.fillStyle = tg;
          ctx.beginPath();
          ctx.moveTo(-sz * 0.09, sz * 0.08);
          ctx.lineTo(sz * 0.09, sz * 0.08);
          ctx.lineTo(0, sz * 0.08 + tailLen);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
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
    // Low-HP smoke puffs, electric arcs, burn embers & frost crystal particles
    for (const s of this.smokePuffs) {
      const a = Math.max(0, s.life / s.maxLife);
      ctx.save();
      ctx.globalAlpha = a * (s.kind === 'smoke' ? 0.55 : 0.85);
      if (s.kind === 'smoke') {
        ctx.fillStyle = '#1f2433';
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * (1.4 - a * 0.4), 0, Math.PI * 2);
        ctx.fill();
      } else if (s.kind === 'arc') {
        ctx.strokeStyle = '#7dd3fc';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(s.x - 6, s.y - 4);
        ctx.lineTo(s.x, s.y + 1);
        ctx.lineTo(s.x + 6, s.y - 3);
        ctx.stroke();
      } else if (s.kind === 'flame') {
        ctx.fillStyle = a > 0.5 ? '#ffe08a' : '#fb923c';
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * a + 1, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#bae6fd';
        ctx.fillRect(s.x - 2, s.y - 2, 4, 4);
      }
      ctx.restore();
    }

    // Spinning hull / armor-break debris shards!
    for (const d of this.debris) {
      const a = Math.max(0, d.life / d.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(d.x, d.y);
      ctx.rotate(d.rot);
      ctx.fillStyle = d.color;
      ctx.fillRect(-d.w / 2, -d.h / 2, d.w, d.h);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-d.w * 0.25, -d.h * 0.25, d.w * 0.5, d.h * 0.5);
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

    // Tiered Damage & Combat Event Floaters (Normal crisp white / Gold break / Red-gold shaking Crit!)
    for (const f of this.floaters) {
      const progress = 1 - Math.max(0, f.life / f.maxLife);
      const alpha = Math.min(1, (f.life / f.maxLife) * 1.5);
      const popScale = f.scalePop && progress < 0.22 ? (1.42 - (progress / 0.22) * 0.42) : 1.0;
      const sx = f.shake && progress < 0.35 ? (Math.random() - 0.5) * 4.5 : 0;
      const sy = f.shake && progress < 0.35 ? (Math.random() - 0.5) * 3.5 : 0;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(f.x + sx, f.y + sy);
      ctx.scale(popScale, popScale);
      ctx.font = `${f.tier === 'normal' ? '700' : '900'} ${f.size}px system-ui, "PingFang SC", sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';
      ctx.lineWidth = f.tier === 'crit' ? 4 : f.tier === 'gold' ? 3 : 2.2;
      ctx.strokeStyle = f.strokeColor || 'rgba(10,12,20,0.92)';
      ctx.strokeText(f.text, 0, 0);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, 0, 0);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  renderBossOrbs(ctx) {
    const t = this.elapsedTime;
    for (const orb of this.bossOrbs) {
      const isFrost = orb.kind === 'frost';
      const col = isFrost ? '#38bdf8' : '#fb923c';
      ctx.save();
      ctx.translate(orb.x, orb.y);
      const g = ctx.createRadialGradient(0, 0, 6, 0, 0, 32);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.45, col);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 32, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#ffe08a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 24, t * 6, t * 6 + Math.PI * 1.4);
      ctx.stroke();

      ctx.font = '800 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isFrost ? '❄️' : '🔥', 0, 1);

      const bw = 54, bh = 5;
      const ratio = Math.max(0, orb.hp / Math.max(1, orb.maxHp));
      ctx.fillStyle = 'rgba(10,12,20,0.9)';
      ctx.fillRect(-bw / 2, -34, bw, bh);
      ctx.fillStyle = '#ffe08a';
      ctx.fillRect(-bw / 2, -34, bw * ratio, bh);
      ctx.fillStyle = '#ffe08a';
      ctx.font = '800 9.5px "PingFang SC", sans-serif';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText('击碎破防!', 0, -38);
      ctx.restore();
    }
  }

  renderBlackHoles(ctx) {
    const t = this.elapsedTime;
    for (const bh of this.blackHoles) {
      const a = Math.min(1, bh.life * 2, (bh.maxLife - bh.life) * 4 + 0.1);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(bh.x, bh.y);
      const g = ctx.createRadialGradient(0, 0, 8, 0, 0, bh.radius);
      g.addColorStop(0, 'rgba(10, 6, 24, 0.95)');
      g.addColorStop(0.32, 'rgba(139, 92, 246, 0.52)');
      g.addColorStop(0.7, 'rgba(183, 167, 255, 0.16)');
      g.addColorStop(1, 'rgba(183, 167, 255, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, bh.radius, 0, Math.PI * 2);
      ctx.fill();

      // Swirling gravitational accretion arcs
      ctx.strokeStyle = '#c4b5fd';
      ctx.lineWidth = 2.4;
      for (let k = 0; k < 3; k++) {
        const r = 24 + k * 28;
        const rot = t * (4.5 - k * 0.9) + k * 2.1;
        ctx.beginPath();
        ctx.arc(0, 0, r, rot, rot + Math.PI * 1.1);
        ctx.stroke();
      }
      ctx.fillStyle = '#070611';
      ctx.strokeStyle = '#ffe08a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  renderUpCapsules(ctx) {
    const t = this.elapsedTime;
    for (const cap of this.upCapsules) {
      const dragging = this.upDrag && this.upDrag.active && this.upDrag.uid === cap.uid;
      const selected = this.selectedUpUid === cap.uid;
      const cx = dragging ? this.upDrag.x : cap.x;
      const cy = dragging ? this.upDrag.y : (cap.y + Math.sin(t * 7 + cap.uid) * 4);
      const blink = (!dragging && cap.life < 4.0) ? (0.45 + 0.55 * Math.sin(t * 16)) : 1;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.globalAlpha = blink;

      const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 34);
      g.addColorStop(0, 'rgba(255, 224, 138, 0.65)');
      g.addColorStop(0.55, 'rgba(56, 224, 255, 0.35)');
      g.addColorStop(1, 'rgba(56, 224, 255, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 34, 0, Math.PI * 2);
      ctx.fill();

      // Authentic Thunder Fighter Golden-Cyan "UP" Capsule!
      ctx.fillStyle = selected ? '#3b2509' : '#122238';
      ctx.strokeStyle = '#ffe08a';
      ctx.lineWidth = selected ? 2.8 : 2.2;
      ctx.beginPath();
      ctx.roundRect(-22, -13, 44, 26, 13);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffe08a';
      ctx.font = '900 13px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('⚡UP', 0, 1);

      if (!dragging) {
        ctx.font = '800 9.5px "PingFang SC", sans-serif';
        ctx.fillStyle = '#7dd3fc';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(selected ? '点战机装备!' : '拖给战机', 0, 23);
      }
      ctx.restore();
    }
  }

  renderFusionPillars(ctx) {
    for (const fp of this.fusionPillars) {
      const a = Math.max(0, fp.life / fp.maxLife);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = a * 0.96;
      const w = (fp.isGrand ? 92 : 64) * (0.4 + 0.85 * a);
      const grad = ctx.createLinearGradient(fp.x - w, 0, fp.x + w, 0);
      grad.addColorStop(0, 'rgba(183, 167, 255, 0)');
      grad.addColorStop(0.22, fp.isGrand ? 'rgba(192, 132, 252, 0.72)' : (fp.color || '#ffe08a'));
      grad.addColorStop(0.42, fp.color || '#ffe08a');
      grad.addColorStop(0.5, '#ffffff');
      grad.addColorStop(0.58, fp.color || '#ffe08a');
      grad.addColorStop(0.78, fp.isGrand ? 'rgba(192, 132, 252, 0.72)' : (fp.color || '#ffe08a'));
      grad.addColorStop(1, 'rgba(255, 224, 138, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(fp.x - w, 0, w * 2, fp.y + 44);
      if (fp.isGrand) {
        const ringR = (1 - a) * 120 + 28;
        ctx.strokeStyle = '#ffe08a';
        ctx.lineWidth = 3.5 * a;
        ctx.beginPath();
        ctx.ellipse(fp.x, fp.y + 14, ringR, ringR * 0.36, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  renderFusionBanner(ctx) {
    const fb = this.fusionBanner;
    if (!fb) return;
    const elapsed = fb.maxLife - fb.life;
    const fadeIn = Math.min(1, 0.85 + elapsed * 2.5);
    const fadeOut = Math.min(1, fb.life / 0.38);
    const alpha = Math.max(0, Math.min(fadeIn, fadeOut));
    const slamT = Math.min(1, elapsed / 0.22);
    const scale = 1 + (1 - slamT) * (1 - slamT) * 0.28;
    const cy = 112;
    const bh = 86;
    const by = cy - bh / 2;

    ctx.save();
    ctx.globalAlpha = alpha;
    const bg = ctx.createLinearGradient(0, by, LOGICAL_W, by);
    bg.addColorStop(0, 'rgba(24, 16, 42, 0)');
    bg.addColorStop(0.16, 'rgba(44, 24, 62, 0.92)');
    bg.addColorStop(0.5, 'rgba(72, 42, 18, 0.96)');
    bg.addColorStop(0.84, 'rgba(44, 24, 62, 0.92)');
    bg.addColorStop(1, 'rgba(24, 16, 42, 0)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, by, LOGICAL_W, bh);

    ctx.fillStyle = '#ffe08a';
    ctx.fillRect(110, by, LOGICAL_W - 220, 2);
    ctx.fillRect(110, by + bh - 2, LOGICAL_W - 220, 2);

    const img = fb.sprite ? Sprites.get(fb.sprite) : null;
    if (img) {
      ctx.save();
      ctx.translate(LOGICAL_W / 2 - 210, cy);
      this.drawAspect(ctx, img, 72);
      ctx.restore();
    }

    ctx.save();
    ctx.translate(LOGICAL_W / 2 + 24, by + 44);
    ctx.scale(scale, scale);
    ctx.textAlign = 'center';
    ctx.font = '900 28px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(24, 10, 6, 0.95)';
    const headline = `👑 战神合体觉醒 · ${fb.titanName}！`;
    ctx.strokeText(headline, 0, 0);
    const tg = ctx.createLinearGradient(0, -18, 0, 10);
    tg.addColorStop(0, '#ffffff');
    tg.addColorStop(0.55, '#ffe08a');
    tg.addColorStop(1, '#f59e0b');
    ctx.fillStyle = tg;
    ctx.shadowColor = 'rgba(255, 224, 138, 0.85)';
    ctx.shadowBlur = 16;
    ctx.fillText(headline, 0, 0);
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#f3e8ff';
    ctx.font = '800 13px "PingFang SC", sans-serif';
    ctx.fillText(fb.desc, LOGICAL_W / 2 + 24, by + 70);
    ctx.restore();
  }

  renderTimeStopOverlay(ctx) {
    const a = Math.min(1, this.timeStopTimer * 1.5);
    const hasBoss = this.enemies.some(e => !e.dead && e.def.isBoss);
    const by = hasBoss ? 56 : 10;
    ctx.save();
    ctx.fillStyle = `rgba(56, 189, 248, ${0.12 * a})`;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
    ctx.strokeStyle = `rgba(125, 211, 252, ${0.65 * a})`;
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, LOGICAL_W - 4, LOGICAL_H - 4);
    ctx.fillStyle = 'rgba(10, 20, 36, 0.86)';
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(LOGICAL_W / 2 - 125, by, 250, 28, 14);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '800 13px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`⏱️ 时停力场冻结中 · ${this.timeStopTimer.toFixed(1)}s`, LOGICAL_W / 2, by + 18.5);
    ctx.restore();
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
    // Muzzle flashes, crisp 4-point star impact sparks & multi-layered arcade fireball explosions!
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const mf of this.muzzleFlashes) {
      const a = Math.max(0, mf.life / mf.maxLife);
      ctx.globalAlpha = a * 0.92;
      ctx.fillStyle = mf.color;
      ctx.beginPath();
      ctx.ellipse(mf.x, mf.y, 14 * a + 3, 5.5 * a + 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(mf.x, mf.y, 4.5 * a + 1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp 4-point star hit sparks at bullet impact points!
    for (const sp of this.hitSparks) {
      const a = Math.max(0, sp.life / sp.maxLife);
      const arm = (11 + (1 - a) * 10) * sp.scale;
      ctx.save();
      ctx.globalAlpha = a * 0.95;
      ctx.translate(sp.x, sp.y);
      ctx.rotate(sp.rot);
      ctx.fillStyle = sp.color;
      ctx.beginPath();
      ctx.moveTo(0, -arm); ctx.lineTo(2.4, -2.4);
      ctx.lineTo(arm, 0); ctx.lineTo(2.4, 2.4);
      ctx.lineTo(0, arm); ctx.lineTo(-2.4, 2.4);
      ctx.lineTo(-arm, 0); ctx.lineTo(-2.4, -2.4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, 3.2 * a * sp.scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Multi-layer arcade fireball + white shockwave ring explosions!
    for (const ex of this.explosions) {
      const p = 1 - Math.max(0, ex.life / ex.maxLife); // 0 -> 1
      const a = 1 - p;
      const maxR = 46 * ex.scale;
      const curR = (10 + p * maxR);

      // Expanding multi-tone orange-crimson fireball core!
      const fireR = maxR * (0.35 + p * 0.55);
      const fg = ctx.createRadialGradient(ex.x, ex.y, 2, ex.x, ex.y, fireR);
      fg.addColorStop(0, `rgba(255, 252, 224, ${a * 0.9})`);
      fg.addColorStop(0.42, `rgba(255, 162, 58, ${a * 0.72})`);
      fg.addColorStop(0.75, `rgba(255, 76, 108, ${a * 0.42})`);
      fg.addColorStop(1, 'rgba(255, 50, 80, 0)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(ex.x, ex.y, fireR, 0, Math.PI * 2);
      ctx.fill();

      // Blinding white inner core flash (early frames)
      if (p < 0.34) {
        ctx.globalAlpha = (1 - p / 0.34) * 0.95;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex.x, ex.y, maxR * 0.42 * (1 - p * 0.45), 0, Math.PI * 2);
        ctx.fill();
      }
      // Crisp expanding WHITE shockwave ring!
      ctx.globalAlpha = a * 0.9;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = (3.4 * a + 1.0) * Math.min(1.5, ex.scale);
      ctx.beginPath();
      ctx.arc(ex.x, ex.y, curR * 1.08, 0, Math.PI * 2);
      ctx.stroke();

      // Secondary outer colored shockwave ring
      ctx.globalAlpha = a * 0.85;
      ctx.strokeStyle = ex.color;
      ctx.lineWidth = (4.5 * a + 1.2) * Math.min(1.6, ex.scale);
      ctx.beginPath();
      ctx.arc(ex.x, ex.y, curR * 0.86, 0, Math.PI * 2);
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
    const hasBoss = this.enemies.some(e => !e.dead && e.def.isBoss);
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
