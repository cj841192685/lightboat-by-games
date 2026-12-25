// ==================== 100 CAMPAIGN STAGES + DETERMINISTIC DAILY CHALLENGE + INFINITE ENDLESS ====================
import { UNITS, UNIT_MAP, isUnitUnlocked } from './data_units.js';
import { ENEMIES, BOSS_CYCLE } from './data_enemies.js';

// Deterministic Mulberry32 PRNG + FNV-1a Hash (100% reproducible across browsers/devices!)
export function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pickRng(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

export function shuffleRng(rng, arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Beijing Time (UTC+8) YYYY-MM-DD — guaranteed identical for every player on server!
export function getBeijingDateStr(nowMs = Date.now()) {
  const bj = new Date(nowMs + 8 * 3600 * 1000);
  const y = bj.getUTCFullYear();
  const m = String(bj.getUTCMonth() + 1).padStart(2, '0');
  const d = String(bj.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getBeijingCountdownStr(nowMs = Date.now()) {
  const bjSec = Math.floor((nowMs + 8 * 3600 * 1000) / 1000);
  const rem = 86400 - (bjSec % 86400);
  const hh = String(Math.floor(rem / 3600)).padStart(2, '0');
  const mm = String(Math.floor((rem % 3600) / 60)).padStart(2, '0');
  const ss = String(rem % 60).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

// ==================== 10 CAMPAIGN CHAPTERS (100 STAGES) ====================
export const CHAPTERS = [
  {
    id: 1, name: '星域Ⅰ · 地球外环轨道', map: './assets/maps/bg_01.jpg', accent: '#60a5fa',
    midBoss: 'mb01', boss: 'boss01',
    pool: ['c01', 'c02', 'c03', 'b01'],
    subtitle: '联邦前哨启航 · 熟悉产矿、脉冲火力与前排防御',
  },
  {
    id: 2, name: '星域Ⅱ · 极寒冰陨星带', map: './assets/maps/bg_02.jpg', accent: '#38bdf8',
    midBoss: 'mb02', boss: 'boss01b',
    pool: ['c01', 'c02', 'c03', 'c04', 'b01', 'b02', 'b04', 'yunshi'],
    subtitle: '跃迁幽影与蓝盾护卫登场 · 善用穿透激光与强袭拦截',
  },
  {
    id: 3, name: '星域Ⅲ · 暗物质星云', map: './assets/maps/bg_03.jpg', accent: '#c084fc',
    midBoss: 'mb03', boss: 'boss02',
    pool: ['c02', 'c03', 'c04', 'c05', 'b01', 'b02', 'b03', 'b04', 'b05'],
    subtitle: '自爆梭与分裂舰成群袭来 · 溅射与连锁闪电大显神威',
  },
  {
    id: 4, name: '星域Ⅳ · 熔岩裂谷星域', map: './assets/maps/bg_04.jpg', accent: '#fb923c',
    midBoss: 'mb04', boss: 'boss03',
    pool: ['c02', 'c03', 'c04', 'c05', 'b01', 'b02', 'b03', 'b04', 'b05', 'a01', 'timebomb'],
    subtitle: '叛变母舰与定时星雷突防 · 考验中前排联动与爆发清理',
  },
  {
    id: 5, name: '星域Ⅴ · 绯红前哨防线', map: './assets/maps/bg_05.jpg', accent: '#fb7185',
    midBoss: 'mb05', boss: 'boss04',
    pool: ['c03', 'c04', 'c05', 'b01', 'b02', 'b03', 'b04', 'b05', 'a01', 'a05', 'a08', 'yunshi'],
    subtitle: '重甲巡航编队压境 · 超频升阶与战神协作成为制胜关键',
  },
  {
    id: 6, name: '星域Ⅵ · 异种深渊星环', map: './assets/maps/bg_03.jpg', accent: '#e879f9',
    midBoss: 'mb08', boss: 'boss05',
    pool: ['c03', 'c04', 'c05', 'b02', 'b03', 'b04', 'b05', 'a01', 'a05', 'a08', 'timebomb'],
    subtitle: '异种分裂狂潮来袭 · 高频范围杀伤与自愈克制战',
  },
  {
    id: 7, name: '星域Ⅶ · 雷鸣超导矩阵', map: './assets/maps/bg_02.jpg', accent: '#22d3ee',
    midBoss: 'mb09', boss: 'boss06',
    pool: ['c04', 'c05', 'b01', 'b02', 'b03', 'b04', 'b05', 'a01', 'a05', 'a08', 'a09', 'yunshi'],
    subtitle: '磁暴战舰与雷神降临 · 游星骇客超频矩阵迎击电磁压制',
  },
  {
    id: 8, name: '星域Ⅷ · 虚空要塞走廊', map: './assets/maps/bg_05.jpg', accent: '#a78bfa',
    midBoss: 'mb10', boss: 'boss07',
    pool: ['c04', 'c05', 'b02', 'b03', 'b04', 'b05', 'a01', 'a05', 'a08', 'a09', 'a10', 'timebomb'],
    subtitle: '虚空暗影舰相位突袭 · 全图锁敌与黑洞控场守卫防线',
  },
  {
    id: 9, name: '星域Ⅸ · 炼狱火海星门', map: './assets/maps/bg_04.jpg', accent: '#ff6b35',
    midBoss: 'mb10', boss: 'boss09',
    pool: ['c05', 'b02', 'b03', 'b04', 'b05', 'a01', 'a05', 'a08', 'a09', 'a10', 'yunshi', 'timebomb'],
    subtitle: '多精英联军蜂拥而至 · 传奇战神全军压境直面炼狱魔神',
  },
  {
    id: 10, name: '星域Ⅹ · 终焉星海奇点', map: './assets/maps/bg_01.jpg', accent: '#ffe08a',
    midBoss: 'mb09', boss: 'boss11',
    pool: ['c04', 'c05', 'b02', 'b03', 'b04', 'b05', 'a01', 'a05', 'a08', 'a09', 'a10', 'yunshi', 'timebomb'],
    subtitle: '百关终极决战 · 集结满阶战神编队决战终焉主宰「双面Ω」',
  },
];

// Enemy spawn threat cost used for balanced wave budgeting
const THREAT_WEIGHT = {
  c01: 1.0, c02: 1.8, c03: 1.8, c04: 2.2, c05: 2.3,
  b01: 2.8, b02: 2.8, b03: 3.0, b04: 3.0, b05: 3.0,
  a01: 5.2, a05: 5.2, a08: 6.5, a09: 5.8, a10: 6.2,
  yunshi: 4.8, timebomb: 2.6,
  mb01: 10, mb02: 11, mb03: 11.5, mb04: 12, mb05: 13, mb08: 13, mb09: 14, mb10: 15,
};

export function getCampaignHpScale(stageNum) {
  const s = Math.max(1, stageNum);
  // Calibrated through 10-round live playtesting across Stages 1..100 (1.0x -> 10.25x)
  return Number((1.0 + 0.042 * (s - 1) + 0.00052 * (s - 1) * (s - 1)).toFixed(3));
}

export function getCampaignDmgScale(stageNum) {
  const s = Math.max(1, stageNum);
  // Gently capped so late-game Boss skills stay tactical rather than one-shotting Titans
  return Number(Math.min(2.35, 1.0 + 0.014 * (s - 1)).toFixed(3));
}

// Build deterministic 100-Stage Campaign Level Definition
export function buildCampaignStage(stageNum) {
  const s = Math.max(1, Math.min(100, Math.floor(stageNum)));
  const chIdx = Math.floor((s - 1) / 10);
  const sub = ((s - 1) % 10) + 1; // 1..10
  const chapter = CHAPTERS[chIdx];
  const rng = createRng(hashString(`THUNDER_PVZ_STAGE_${s}_V1`));

  const isMidBossStage = sub === 5;
  const isBossStage = sub === 10;
  const hpScale = getCampaignHpScale(s);
  const dmgScale = getCampaignDmgScale(s);

  // Smooth wave counts: 4 waves on early tutorial stages up to 9 on endgame boss stages
  const totalWaves = s <= 2 ? 4 : s <= 6 ? 5 : s <= 15 ? 6 : s <= 40 ? 7 : s <= 75 ? 8 : 9;
  const startEnergy = s === 1 ? 225 : s <= 10 ? 200 : s <= 40 ? 250 : s <= 75 ? 325 : 425;

  // Stage-specific enemy pool progression inside early stages so Ch.1 introduces enemies gradually
  let pool = [...chapter.pool];
  if (s === 1) pool = ['c01', 'c02'];
  else if (s === 2) pool = ['c01', 'c02', 'c03'];
  else if (s === 3) pool = ['c01', 'c02', 'c03', 'b01'];
  else if (s === 11) pool = ['c01', 'c02', 'c04', 'b01', 'b04'];

  const waves = [];
  const enemySet = new Set();

  for (let w = 1; w <= totalWaves; w++) {
    const isFinal = w === totalWaves;
    const isFlag = isFinal || (totalWaves >= 6 && w === Math.ceil(totalWaves / 2));
    const waveFactor = w === 1 ? 0.55 : w === 2 ? 0.85 : 1.0;
    const baseBudget = (5.0 + s * 0.38 + w * (1.75 + chIdx * 0.30)) * waveFactor * (isFlag ? 1.45 : 1.0);
    const spawns = [];
    let budget = baseBudget;
    // Flag waves keep a clean 3.0s dramatic anticipation gap for the PvZ "Huge Wave" alert!
    let t = w === 1 ? 9.5 : (isFlag ? 3.5 : 2.2);
    const laneOrder = shuffleRng(rng, [0, 1, 2, 3, 4]);
    let lanePtr = 0;

    // Tutorial snappy & exciting opening on Stage 1 Wave 1 (zero boring 9s dead-air!)
    if (s === 1 && w === 1) {
      spawns.push({ type: 'c01', lane: 2, delay: 4.8 });
      spawns.push({ type: 'c01', lane: 1, delay: 10.5 });
      spawns.push({ type: 'c01', lane: 3, delay: 15.8 });
      spawns.push({ type: 'c02', lane: 2, delay: 20.5 });
      enemySet.add('c01');
      enemySet.add('c02');
    } else {
      // Mid-boss / Boss enter right behind the initial huge-wave swarm surge (at t = 4.9s, avoiding alert overlap!)
      if (isMidBossStage && isFinal) {
        spawns.push({ type: chapter.midBoss, lane: 2, delay: 4.9 });
        enemySet.add(chapter.midBoss);
        if (s >= 55) {
          const secondElite = ['mb01', 'mb02', 'mb03', 'mb04', 'mb05', 'mb08', 'mb09', 'mb10'][(chIdx + 3) % 8];
          spawns.push({ type: secondElite, lane: 1, delay: 8.8 });
          enemySet.add(secondElite);
        }
        budget *= 0.65;
      } else if (isBossStage && isFinal) {
        spawns.push({ type: chapter.boss, lane: 2, delay: 4.9 });
        enemySet.add(chapter.boss);
        budget *= 0.52;
      } else if (s >= 26 && isFlag && !isFinal) {
        // High-chapter mid-wave elite vanguard
        const eliteId = chapter.midBoss;
        spawns.push({ type: eliteId, lane: laneOrder[lanePtr++ % 5], delay: 5.2 });
        enemySet.add(eliteId);
        budget *= 0.72;
      }

      // Wave 1 keeps a PvZ-friendly scout opening (no heavy rushers before players build 2 producers!)
      const activePool = w === 1
        ? pool.filter(id => (THREAT_WEIGHT[id] || 2) <= 2.4 && id !== 'c03' && id !== 'c05')
        : pool;
      const usePool = activePool.length > 0 ? activePool : [pool[0]];

      // Fill wave with weighted enemy mix
      let safety = 0;
      const maxCount = Math.min(34, (w === 1 ? 5 : 6) + Math.floor(w * 2.1) + Math.floor(chIdx * 1.3));
      while (budget >= 1.0 && spawns.length < maxCount && safety++ < 60) {
        const candidates = usePool.filter(id => (THREAT_WEIGHT[id] || 2) <= budget + 0.8);
        const type = candidates.length > 0 ? pickRng(rng, candidates) : usePool[0];
        const lane = laneOrder[lanePtr++ % 5];
        if (lanePtr % 5 === 0) {
          const reshuf = shuffleRng(rng, [0, 1, 2, 3, 4]);
          for (let k = 0; k < 5; k++) laneOrder[k] = reshuf[k];
        }
        spawns.push({ type, lane, delay: Number(t.toFixed(2)) });
        enemySet.add(type);
        budget -= THREAT_WEIGHT[type] || 2;
        const gap = w === 1
          ? Math.max(2.6, 3.8 - chIdx * 0.08)
          : isFlag
            ? Math.max(0.55, 1.55 - chIdx * 0.07 - rng() * 0.35)
            : Math.max(0.95, 2.8 - chIdx * 0.10 - rng() * 0.55);
        t += gap;
      }

      // PvZ Iconic "HUGE WAVE" Musou Horde Surge right after the 2.9s alert finishes (t = 3.0s..6.6s)!
      if (isFlag) {
        const swarmCnt = s === 1 ? 15 : Math.min(22, 14 + Math.floor(chIdx * 0.9));
        const swarmLanes = shuffleRng(rng, [0, 1, 2, 3, 4]);
        for (let k = 0; k < swarmCnt; k++) {
          const lane = swarmLanes[(k + Math.floor(k / 5) * 2) % 5];
          const sType = (chIdx >= 2 && k % 5 === 4) ? 'c02' : 'c01';
          const delay = Number((3.0 + k * 0.17 + (k % 2) * 0.04).toFixed(2));
          spawns.push({ type: sType, lane, delay, isSwarm: true });
          enemySet.add(sType);
        }
        spawns.sort((a, b) => a.delay - b.delay);
      }
    }

    waves.push({
      waveNum: w,
      isFlag,
      isFinal,
      isBossWave: isBossStage && isFinal,
      isMidBossWave: isMidBossStage && isFinal,
      duration: Math.max(18, Math.round(t + (isBossStage && isFinal ? 18 : 9))),
      spawns,
    });
  }

  // Unlock reward info if any unit unlocks upon clearing this stage
  const unlockNext = UNITS.find(u => u.unlockStage === s + 1) || null;

  return {
    mode: 'campaign',
    stageNum: s,
    chapterId: chapter.id,
    chapterName: chapter.name,
    subStage: sub,
    title: `第 ${s} 关 · ${chapter.id}-${sub}${isBossStage ? ' [首领决战]' : isMidBossStage ? ' [精英试炼]' : ''}`,
    subtitle: isBossStage
      ? `首领「${ENEMIES[chapter.boss].name}」降临！击败它以突破星域`
      : isMidBossStage
        ? `精英中首领「${ENEMIES[chapter.midBoss].name}」来袭！`
        : chapter.subtitle,
    map: chapter.map,
    accent: chapter.accent,
    hpScale,
    dmgScale,
    startEnergy,
    mowersCount: 5,
    totalWaves,
    waves,
    previewEnemies: Array.from(enemySet),
    bossId: isBossStage ? chapter.boss : (isMidBossStage ? chapter.midBoss : null),
    unlockNext,
    mutator: null,
    fixedDeck: null,
  };
}

// ==================== DAILY CHALLENGE (SERVER-WIDE IDENTICAL BY BEIJING DATE) ====================
export const DAILY_MUTATORS = [
  {
    id: 'energy_surge', name: '星能涌动', icon: '⚡',
    desc: '能量晶体产量 +25%，敌机推进速度 +12%',
    energyMult: 1.25, enemySpeedMult: 1.12, enemyHpMult: 1.0, titanCdMult: 1.0, odGainMult: 1.0, startEnergy: 200,
  },
  {
    id: 'titan_protocol', name: '战神降临协议', icon: '👑',
    desc: '传奇战神冷却 -30%、费用 -25，敌机生命 +18%',
    energyMult: 1.0, enemySpeedMult: 1.0, enemyHpMult: 1.18, titanCdMult: 0.70, titanCostDelta: -25, odGainMult: 1.0, startEnergy: 250,
  },
  {
    id: 'overdrive_frenzy', name: '暴走狂潮', icon: '🔥',
    desc: '雷霆暴走充能速度 +55%，敌机攻击力 +20%',
    energyMult: 1.0, enemySpeedMult: 1.05, enemyHpMult: 1.08, titanCdMult: 1.0, odGainMult: 1.55, enemyDmgMult: 1.2, startEnergy: 225,
  },
  {
    id: 'armored_siege', name: '重甲铁幕', icon: '🛡',
    desc: '初始星能 300 且超频费用 -15%，敌机生命 +22%',
    energyMult: 1.05, enemySpeedMult: 0.96, enemyHpMult: 1.22, titanCdMult: 0.9, overclockDiscount: 0.15, odGainMult: 1.1, startEnergy: 300,
  },
  {
    id: 'blitz_intercept', name: '极速拦截演习', icon: '🚀',
    desc: '全战机冷却 -20%，波次节奏加快 15%',
    energyMult: 1.15, enemySpeedMult: 1.10, enemyHpMult: 0.98, allCdMult: 0.80, odGainMult: 1.2, startEnergy: 225,
  },
  {
    id: 'precision_defense', name: '星海精锐考验', icon: '🎯',
    desc: '初始星能 275，全队暴击率 +20%（1.6倍暴伤），敌军精锐增援',
    energyMult: 1.0, enemySpeedMult: 1.04, enemyHpMult: 1.15, critChance: 0.20, odGainMult: 1.15, startEnergy: 275,
  },
];

export function buildDailyChallenge(dateStr = getBeijingDateStr()) {
  const rng = createRng(hashString(`THUNDER_PVZ_DAILY_CHALLENGE_${dateStr}_V1`));

  const mutator = pickRng(rng, DAILY_MUTATORS);
  const chapter = pickRng(rng, CHAPTERS);
  const dailyBoss = pickRng(rng, BOSS_CYCLE);
  const dailyMidBoss = pickRng(rng, ['mb01', 'mb02', 'mb03', 'mb04', 'mb05', 'mb08', 'mb09', 'mb10']);

  // Construct a GUARANTEED balanced & playable restricted 7-unit server-wide squad!
  const ecoPick = rng() < 0.62 ? 'p06' : 'p10';
  const ctrlPick = pickRng(rng, ['p07', 'p08', 'm01']);
  // Always include 1 affordable fast-CD early lane defender so Wave 1-2 is 100% fair on every date!
  const earlyDpsPool = shuffleRng(rng, ['p01', 'p02', 'p03', 'p04']);
  const earlyDps = earlyDpsPool[0];
  const restDpsPool = shuffleRng(rng, ['p01', 'p02', 'p03', 'p04', 'p05', 'p11', 'p12', 'p13', 'p14'].filter(id => id !== earlyDps));
  const dpsPicks = [earlyDps, ...restDpsPool.slice(0, 2)];
  const titanPool = shuffleRng(rng, ['m00', 'm02', 'm03', 'm04', 'm05', 'm06', 'm07', 'm08'].filter(id => id !== ctrlPick));
  const titanPicks = titanPool.slice(0, 2);
  const fixedDeck = [ecoPick, ctrlPick, ...dpsPicks, ...titanPicks];

  // Curated daily enemy pool (guaranteed identical across all players!)
  const lightPool = shuffleRng(rng, ['c01', 'c02', 'c03', 'c04', 'c05']).slice(0, 3);
  if (!lightPool.includes('c01') && !lightPool.includes('c02')) lightPool[0] = 'c01';
  const medPool = shuffleRng(rng, ['b01', 'b02', 'b03', 'b04', 'b05']).slice(0, 3);
  const heavyPool = shuffleRng(rng, ['a01', 'a05', 'a08', 'a09', 'a10', 'yunshi', 'timebomb']).slice(0, 2);
  const dailyEnemyPool = [...lightPool, ...medPool, ...heavyPool];

  const totalWaves = 8;
  const hpScale = Number((2.55 * (mutator.enemyHpMult || 1.0)).toFixed(3));
  const dmgScale = Number((1.38 * (mutator.enemyDmgMult || 1.0)).toFixed(3));

  const waves = [];
  const enemySet = new Set();

  for (let w = 1; w <= totalWaves; w++) {
    const isMid = w === 4;
    const isFinal = w === totalWaves;
    const isFlag = isMid || isFinal;
    const waveFactor = w === 1 ? 0.45 : w === 2 ? 0.72 : 1.0;
    let budget = (10.5 + w * 4.2) * waveFactor * (isFlag ? 1.42 : 1.0);
    const spawns = [];
    let t = w === 1 ? 9.0 : (isFlag ? 3.5 : 2.2);
    const laneOrder = shuffleRng(rng, [0, 1, 2, 3, 4]);
    let lanePtr = 0;

    if (isMid) {
      const mLane = laneOrder[lanePtr++ % 5];
      spawns.push({ type: dailyMidBoss, lane: mLane, delay: 4.9 });
      enemySet.add(dailyMidBoss);
      budget *= 0.65;
    }
    if (isFinal) {
      spawns.push({ type: dailyBoss, lane: 2, delay: 4.9 });
      enemySet.add(dailyBoss);
      budget *= 0.56;
    }

    const wave1Scouts = lightPool.filter(id => id !== 'c03' && id !== 'c05');
    const waveCandidates = w === 1
      ? (wave1Scouts.length > 0 ? wave1Scouts : ['c01', 'c02'])
      : w === 2
        ? [...lightPool, medPool[0]]
        : w <= 5
          ? [...lightPool, ...medPool, heavyPool[0]]
          : dailyEnemyPool;

    let guard = 0;
    const maxCount = w === 1 ? 5 : (w === 2 ? 10 : 26);
    while (budget >= 1.0 && spawns.length < maxCount && guard++ < 50) {
      const valid = waveCandidates.filter(id => (THREAT_WEIGHT[id] || 2) <= budget + 0.8);
      const type = valid.length > 0 ? pickRng(rng, valid) : waveCandidates[0];
      const lane = laneOrder[lanePtr++ % 5];
      if (lanePtr % 5 === 0) {
        const reshuf = shuffleRng(rng, [0, 1, 2, 3, 4]);
        for (let k = 0; k < 5; k++) laneOrder[k] = reshuf[k];
      }
      spawns.push({ type, lane, delay: Number(t.toFixed(2)) });
      enemySet.add(type);
      budget -= THREAT_WEIGHT[type] || 2;
      t += w === 1 ? (2.8 + rng() * 0.7) : isFlag ? (0.78 + rng() * 0.55) : (1.35 + rng() * 0.85);
    }

    // PvZ Iconic "HUGE WAVE" Musou Horde Surge on Daily Flag Waves (Wave 4 & Wave 8)!
    if (isFlag) {
      const swarmLanes = shuffleRng(rng, [0, 1, 2, 3, 4]);
      for (let k = 0; k < 16; k++) {
        const lane = swarmLanes[(k + Math.floor(k / 5) * 2) % 5];
        const sType = k % 5 === 4 ? 'c02' : 'c01';
        spawns.push({ type: sType, lane, delay: Number((3.0 + k * 0.17).toFixed(2)), isSwarm: true });
        enemySet.add(sType);
      }
      spawns.sort((a, b) => a.delay - b.delay);
    }

    waves.push({
      waveNum: w,
      isFlag,
      isFinal,
      isMidBossWave: isMid,
      isBossWave: isFinal,
      duration: Math.max(19, Math.round(t + (isFinal ? 16 : 8))),
      spawns,
    });
  }

  // Grant +50 opening energy when today's eco unit is the heavier p10 (125 cost)
  const dailyStartEnergy = (mutator.startEnergy || 225) + (ecoPick === 'p10' ? 50 : 0);

  return {
    mode: 'daily',
    dateStr,
    stageNum: 0,
    title: `每日全服挑战 · ${dateStr}`,
    subtitle: `今日词条【${mutator.icon} ${mutator.name}】· 全服统一限定编队与波次`,
    map: chapter.map,
    accent: '#ffe08a',
    hpScale,
    dmgScale,
    startEnergy: dailyStartEnergy,
    mowersCount: 5,
    totalWaves,
    waves,
    previewEnemies: Array.from(enemySet),
    bossId: dailyBoss,
    midBossId: dailyMidBoss,
    mutator,
    fixedDeck,
  };
}

export function computeDailyScore({ won, wavesCleared, totalWaves, bossDmgRatio, mowersLeft, clearSeconds, remainingEnergy, deployedValue, unitsLost }) {
  if (!won) {
    const partial = Math.round(wavesCleared * 850 + (bossDmgRatio || 0) * 1800 + mowersLeft * 120);
    return {
      total: Math.min(9500, partial),
      breakdown: [
        { label: `波次推进 (${wavesCleared}/${totalWaves}波)`, value: wavesCleared * 850 },
        { label: '首领削血贡献', value: Math.round((bossDmgRatio || 0) * 1800) },
        { label: `防线留存 (${mowersLeft}/5)`, value: mowersLeft * 120 },
      ],
    };
  }
  const baseClear = 10000;
  const defenseBonus = mowersLeft * 1000;
  const speedBonus = Math.max(0, Math.round((300 - clearSeconds) * 20));
  const ecoBonus = Math.min(2500, Math.round(remainingEnergy * 1.5 + deployedValue * 0.35));
  const flawlessBonus = unitsLost === 0 ? 1500 : 0;
  const total = baseClear + defenseBonus + speedBonus + ecoBonus + flawlessBonus;
  return {
    total,
    breakdown: [
      { label: '全波次通关基础分', value: baseClear },
      { label: `防线完整奖励 (${mowersLeft}/5 拦截艇)`, value: defenseBonus },
      { label: `极速通关加分 (${Math.round(clearSeconds)}秒)`, value: speedBonus },
      { label: '星能与编队效率分', value: ecoBonus },
      { label: unitsLost === 0 ? '零战损完美指挥' : `战损 ${unitsLost} 架`, value: flawlessBonus },
    ],
  };
}

// ==================== ENDLESS MODE (INFINITE WAVES + ROGUE PERKS) ====================
export function getEndlessHpScale(waveNum) {
  const w = Math.max(1, waveNum);
  const deepBonus = w > 15 ? 0.035 * (w - 15) * (w - 15) : 0;
  return Number((1.0 + 0.18 * (w - 1) + 0.026 * (w - 1) * (w - 1) + deepBonus).toFixed(3));
}

export function getEndlessDmgScale(waveNum) {
  const w = Math.max(1, waveNum);
  return Number((1.0 + 0.062 * (w - 1)).toFixed(3));
}

export function generateEndlessWave(waveNum, runSeed = 20261225) {
  const rng = createRng(hashString(`THUNDER_PVZ_ENDLESS_${runSeed}_W_${waveNum}`));
  const isBossWave = waveNum % 5 === 0;
  const isMidWave = waveNum % 5 === 3;
  const isFlag = isBossWave || isMidWave;

  let pool = waveNum === 1 ? ['c01', 'c02'] : ['c01', 'c02', 'c03', 'b01'];
  if (waveNum >= 3) pool.push('c04', 'b02', 'b04');
  if (waveNum >= 6) pool.push('c05', 'b03', 'b05', 'yunshi');
  if (waveNum >= 10) pool.push('a01', 'a05', 'timebomb');
  if (waveNum >= 14) pool.push('a08', 'a09', 'a10');

  const elites = ['mb01', 'mb02', 'mb03', 'mb04', 'mb05', 'mb08', 'mb09', 'mb10'];
  const spawns = [];
  const waveFactor = waveNum === 1 ? 0.55 : 1.0;
  let budget = (11 + waveNum * 3.8 + Math.floor(waveNum / 5) * 6.0) * waveFactor * (isFlag ? 1.40 : 1.0);
  let t = waveNum === 1 ? 8.5 : (isFlag ? 3.5 : 2.2);
  const laneOrder = shuffleRng(rng, [0, 1, 2, 3, 4]);
  let lanePtr = 0;

  if (isBossWave) {
    const bossCycleIdx = Math.floor(waveNum / 5 - 1) % BOSS_CYCLE.length;
    const bossId = BOSS_CYCLE[bossCycleIdx];
    spawns.push({ type: bossId, lane: 2, delay: 4.9 });
    // Dual Bosses starting Wave 25+ for genuine endgame intensity!
    if (waveNum >= 25) {
      const boss2 = BOSS_CYCLE[(bossCycleIdx + 5) % BOSS_CYCLE.length];
      spawns.push({ type: boss2, lane: 1, delay: 8.2 });
    }
    budget *= 0.62;
  } else if (isMidWave && waveNum >= 8) {
    const elCount = waveNum >= 23 ? 2 : 1;
    for (let i = 0; i < elCount; i++) {
      spawns.push({ type: pickRng(rng, elites), lane: laneOrder[lanePtr++ % 5], delay: 4.9 + i * 3.2 });
    }
    budget *= 0.72;
  }

  let guard = 0;
  const maxUnits = Math.min(44, (waveNum === 1 ? 6 : 9) + Math.floor(waveNum * 1.4));
  while (budget >= 1.0 && spawns.length < maxUnits && guard++ < 70) {
    const valid = pool.filter(id => (THREAT_WEIGHT[id] || 2) <= budget + 0.8);
    const type = valid.length > 0 ? pickRng(rng, valid) : pool[0];
    const lane = laneOrder[lanePtr++ % 5];
    if (lanePtr % 5 === 0) {
      const reshuf = shuffleRng(rng, [0, 1, 2, 3, 4]);
      for (let k = 0; k < 5; k++) laneOrder[k] = reshuf[k];
    }
    spawns.push({ type, lane, delay: Number(t.toFixed(2)) });
    budget -= THREAT_WEIGHT[type] || 2;
    t += waveNum === 1
      ? 2.6 + rng() * 0.5
      : Math.max(0.40, (isFlag ? 1.02 : 1.70) - Math.min(0.85, waveNum * 0.025) + rng() * 0.42);
  }

  // PvZ Iconic "HUGE WAVE" Musou Horde Surge on Endless Flag Waves (Wave 3, 5, 8, 10...)
  if (isFlag && waveNum >= 3) {
    const swarmCnt = Math.min(24, 14 + Math.floor(waveNum / 4));
    const swarmLanes = shuffleRng(rng, [0, 1, 2, 3, 4]);
    for (let k = 0; k < swarmCnt; k++) {
      const lane = swarmLanes[(k + Math.floor(k / 5) * 2) % 5];
      const sType = (waveNum >= 6 && k % 5 === 4) ? 'c02' : 'c01';
      spawns.push({ type: sType, lane, delay: Number((3.0 + k * 0.16).toFixed(2)), isSwarm: true });
    }
    spawns.sort((a, b) => a.delay - b.delay);
  }

  return {
    waveNum,
    isFlag,
    isFinal: isBossWave,
    isBossWave,
    isMidBossWave: isMidWave && waveNum >= 8,
    hpScale: getEndlessHpScale(waveNum),
    dmgScale: getEndlessDmgScale(waveNum),
    duration: Math.max(20, Math.round(t + (isBossWave ? 16 : 8))),
    spawns,
    map: CHAPTERS[Math.floor((waveNum - 1) / 5) % CHAPTERS.length].map,
  };
}

export const ENDLESS_PERKS = [
  { id: 'atk_up', icon: '⚔️', title: '超导火控模组', desc: '全军攻击力永久 +18%', apply: (p) => { p.dmgMult += 0.18; } },
  { id: 'rate_up', icon: '⚡', title: '双核脉冲加速', desc: '全军攻击速度永久 +16%', apply: (p) => { p.rateMult += 0.16; } },
  { id: 'eco_up', icon: '💎', title: '星海矿脉增幅', desc: '所有能量晶体收益 +22%，立即 +250 星能', apply: (p, eng) => { p.energyMult += 0.22; eng.energy += 250; } },
  { id: 'titan_cd', icon: '👑', title: '战神跃迁通道', desc: '全部卡片冷却 -18%，立即重置全卡冷却', apply: (p, eng) => { p.cdMult *= 0.82; eng.resetAllCooldowns(); } },
  { id: 'repair_all', icon: '🛡️', title: '全军装甲重构', desc: '全军生命上限 +25%，立刻回满所有友机并修复全部防线拦截艇！', apply: (p, eng) => { p.hpMult += 0.25; eng.repairFleetAndMowers(); } },
  { id: 'overdrive_pro', icon: '🔥', title: '超级暴走内核', desc: '暴走充能速度 +40%，暴走伤害 +25%，立刻充能至 100%！', apply: (p, eng) => { p.odGainMult += 0.40; p.odDmgBonus += 0.25; eng.overdrive = 100; } },
  { id: 'crit_matrix', icon: '🎯', title: '星际瞄准矩阵', desc: '全军暴击率 +15%（暴击造成 1.75 倍伤害）', apply: (p) => { p.critChance += 0.15; } },
  { id: 'supply_drop', icon: '💰', title: '紧急空投金库', desc: '立刻获得 +600 星能并使全军超频费用 -10%', apply: (p, eng) => { eng.energy += 600; p.overclockDiscount = Math.min(0.4, (p.overclockDiscount || 0) + 0.10); } },
];

// ==================== SMART 1-CLICK RECOMMENDED DECK BUILDER (HCI Hick-Hyman Helper) ====================
export function getRecommendedDeck(stageConfig, maxStageCleared, bestEndlessWave) {
  if (stageConfig && stageConfig.fixedDeck) {
    return [...stageConfig.fixedDeck];
  }
  const unlocked = UNITS.filter(u => isUnitUnlocked(u, maxStageCleared, bestEndlessWave));
  const has = (id) => unlocked.some(u => u.id === id);
  const deck = [];
  const push = (id) => { if (has(id) && !deck.includes(id) && deck.length < 8) deck.push(id); };

  const enemies = stageConfig?.previewEnemies || [];
  const hasShield = enemies.includes('b04') || enemies.includes('boss03') || enemies.includes('boss11');
  const hasJumper = enemies.includes('c04');
  const hasSwarm = enemies.includes('b03') || enemies.includes('a01') || enemies.includes('boss05');
  const isHard = (stageConfig?.stageNum || 0) >= 35 || stageConfig?.mode === 'endless';

  // 1. Economy core: prefer p10 once unlocked, keep p06 for fast early ramp!
  if (has('p10') && isHard) {
    push('p10');
    push('p06');
  } else {
    push('p06');
    if (has('p10')) push('p10');
  }
  // 2. Affordable early lane defender + Vanguard / Control
  if ((stageConfig?.stageNum || 0) <= 25) push('p01');
  push(hasJumper && has('m01') ? 'm01' : 'p07');
  push(has('m04') && isHard ? 'm04' : 'p08');
  // 3. Tactical counter & high-value Titans
  if (has('m08')) push('m08');
  if (has('m07') && isHard) push('m07');
  if (has('m02')) push('m02');
  if (hasShield || has('m03')) push(has('m03') ? 'm03' : 'p02');
  if (has('m06')) push('m06');
  if (hasSwarm) push(has('p14') ? 'p14' : 'p03');
  if (has('m05')) push('m05');
  push('m00');
  // 4. Fill remaining slots with top unlocked fighters
  for (const id of ['p13', 'p11', 'p12', 'p05', 'p04', 'p03', 'p02', 'p01']) {
    push(id);
  }
  return deck.slice(0, 8);
}

// ==================== 16 ACHIEVEMENTS ====================
export const ACHIEVEMENTS = [
  { key: 'first_clear', title: '防线启航', desc: '通过普通闯关第 1 关，打响雷霆防线第一战', tier: 'bronze', icon: 'rocket', hidden: false },
  { key: 'boss_slayer_1', title: '赤狼陨落', desc: '击败第 10 关章节首领「赤色之狼」', tier: 'bronze', icon: 'target', hidden: false },
  { key: 'stage_25', title: '星海守卫者', desc: '普通闯关突破第 25 关', tier: 'silver', icon: 'shield', hidden: false },
  { key: 'stage_50', title: '半程征服者', desc: '普通闯关突破第 50 关并击败「破坏者Ⅲ」', tier: 'silver', icon: 'medal', hidden: false },
  { key: 'stage_80', title: '战神总司令', desc: '普通闯关突破第 80 关并解锁全部传奇战神', tier: 'gold', icon: 'crown', hidden: false },
  { key: 'stage_100', title: '百关终焉主宰', desc: '通关全部 100 关并击败最终首领「双面Ω」！', tier: 'platinum', icon: 'trophy', hidden: false },
  { key: 'daily_first', title: '全服同频', desc: '首次通关「每日全服挑战」关卡', tier: 'bronze', icon: 'compass', hidden: false },
  { key: 'daily_master', title: '今日王牌指挥', desc: '在「每日全服挑战」中取得 16,500 分以上佳绩', tier: 'gold', icon: 'star', hidden: false },
  { key: 'endless_10', title: '无尽星海·十波', desc: '在无尽防线中成功坚守至第 10 波', tier: 'bronze', icon: 'flame', hidden: false },
  { key: 'endless_25', title: '深空钢铁壁垒', desc: '在无尽防线中成功坚守至第 25 波', tier: 'silver', icon: 'shield', hidden: false },
  { key: 'endless_50', title: '永恒星海传说', desc: '在无尽防线中成功坚守至第 50 波！', tier: 'platinum', icon: 'crown', hidden: false },
  { key: 'overclock_max', title: '终极超频', desc: '将任意战机或战神在战场上超频升阶至 Lv.3', tier: 'bronze', icon: 'zap', hidden: false },
  { key: 'titan_deploy', title: '战神降临', desc: '在战斗中部署任意高阶常驻传奇战神', tier: 'bronze', icon: 'sparkles', hidden: false },
  { key: 'overdrive_blast', title: '雷霆暴走', desc: '触发全军「雷霆暴走」状态横扫敌阵', tier: 'bronze', icon: 'zap', hidden: false },
  { key: 'flawless_boss', title: '滴水不漏', desc: '在保留全部 5 台防线拦截艇的情况下击败任意章节首领', tier: 'gold', icon: 'award', hidden: false },
  { key: 'nuke_ace', title: '星核清场专家', desc: '单次「雷霆无双」核爆同时摧毁 6 架及以上敌机', tier: 'silver', icon: 'flame', hidden: false },
];

// ==================== STAR TECH MASTERY (PERMANENT PROGRESSION REWARD FOR CAMPAIGN STARS!) ====================
// Unlocked automatically by total campaign stars earned (0..300★). Active in Campaign & Endless;
// intentionally disabled in Daily Challenge to keep server-wide daily leaderboards 100% fair!
export const STAR_TECHS = [
  { id: 'st_supply', starsReq: 3, icon: '💎', name: '先遣星能补给', desc: '闯关与无尽开局星能 +50，开荒发育快人一步' },
  { id: 'st_eco', starsReq: 9, icon: '⚡', name: '超导晶体提纯', desc: '所有产矿与空投晶体星能收益永久 +12%' },
  { id: 'st_crit', starsReq: 18, icon: '🎯', name: '火控暴击精校', desc: '全军战机暴击率永久 +10%（触发 1.7× 暴击伤害）' },
  { id: 'st_oc', starsReq: 30, icon: '⚙️', name: '疾速超频模组', desc: '战中所有战机与战神超频升阶费用永久 -12%' },
  { id: 'st_od', starsReq: 48, icon: '🔥', name: '暴走过载内核', desc: '雷霆暴走充能速度永久 +25%，大招清屏更频繁' },
  { id: 'st_titan', starsReq: 75, icon: '👑', name: '传奇战神威压', desc: '全军伤害 +12%，传奇战神部署冷却永久 -15%' },
];

export function getTotalCampaignStars(profile) {
  return Object.values(profile?.stageStars || {}).reduce((a, b) => a + b, 0);
}

export function getActiveStarTechs(totalStars) {
  return STAR_TECHS.filter(t => totalStars >= t.starsReq);
}

export function getNextUnlockPreview(maxStageCleared, bestEndlessWave = 0) {
  const locked = UNITS
    .filter(u => !isUnitUnlocked(u, maxStageCleared, bestEndlessWave))
    .sort((a, b) => a.unlockStage - b.unlockStage);
  return locked[0] || null;
}
