import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { UNITS, UNIT_MAP, ALL_BULLET_SPRITES, getUnitEffectiveDps } from '../js/data_units.js';
import { ENEMIES } from '../js/data_enemies.js';
import {
  CHAPTERS, buildCampaignStage, buildDailyChallenge, generateEndlessWave,
  computeDailyScore, getRecommendedDeck, ACHIEVEMENTS,
} from '../js/data_stages.js';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const errors = [];

// 1. Check JS syntax of every module with `node --check`
for (const fn of ['data_units.js', 'data_enemies.js', 'data_stages.js', 'audio.js', 'platform.js', 'engine.js', 'home_showcase.js', 'ui.js', 'main.js']) {
  try {
    execFileSync(process.execPath, ['--check', path.join(root, 'js', fn)], { stdio: 'pipe' });
  } catch (e) {
    errors.push(`Syntax error in js/${fn}: ${e.stderr?.toString() || e.message}`);
  }
}

// 2. Verify every referenced asset exists on disk
for (const u of UNITS) {
  if (!fs.existsSync(path.join(root, u.sprite))) errors.push('Missing unit sprite: ' + u.sprite);
  if (u.bulletSprite && !fs.existsSync(path.join(root, u.bulletSprite))) errors.push('Missing bullet sprite: ' + u.bulletSprite);
}
for (const bs of ALL_BULLET_SPRITES) {
  if (!fs.existsSync(path.join(root, bs))) errors.push('Missing ALL_BULLET_SPRITES file: ' + bs);
}
for (const e of Object.values(ENEMIES)) {
  if (!fs.existsSync(path.join(root, e.sprite))) errors.push('Missing enemy sprite: ' + e.sprite);
}
for (const ch of CHAPTERS) {
  if (!fs.existsSync(path.join(root, ch.map))) errors.push('Missing chapter map: ' + ch.map);
}
if (!fs.existsSync(path.join(root, 'assets/ui/crystal.png'))) errors.push('Missing crystal.png');

// 3. Verify all 100 Campaign Stages
let bossStages = 0, midStages = 0;
for (let s = 1; s <= 100; s++) {
  const st = buildCampaignStage(s);
  if (st.waves.length < 4) errors.push(`Stage ${s} too few waves`);
  for (const w of st.waves) {
    if (!w.spawns.length) errors.push(`Stage ${s} W${w.waveNum} empty spawns`);
    for (const sp of w.spawns) {
      if (!ENEMIES[sp.type]) errors.push(`Stage ${s} invalid enemy ${sp.type}`);
    }
  }
  if (st.bossId && ENEMIES[st.bossId]?.isBoss) bossStages++;
  if (st.bossId && ENEMIES[st.bossId]?.isElite) midStages++;
  const rec = getRecommendedDeck(st, s - 1, 0);
  if (rec.length < 6) errors.push(`Stage ${s} recommended deck too small: ${rec.length}`);
  if (s <= 10 && st.waves[0].spawns[0].delay > 3.5) {
    errors.push(`Stage ${s} Wave 1 first enemy delay too slow: ${st.waves[0].spawns[0].delay}s`);
  }
}

// 3b. Verify compressed 1..35 unlock curve (every stage 1..5 unlocks a new unit, all 22 unlocked by Stage 35 clear!)
const maxUnlockStage = Math.max(...UNITS.map(u => u.unlockStage));
if (maxUnlockStage > 36) errors.push(`Expected all 22 units unlocked by Stage 35 clear (unlockStage<=36), got ${maxUnlockStage}`);
for (let s = 1; s <= 5; s++) {
  const unlockedOnClear = UNITS.filter(u => u.unlockStage === s + 1);
  if (!unlockedOnClear.length) errors.push(`Stage ${s} clear should unlock a new unit!`);
}
if (!ENEMIES.mb01.chargeSkill) errors.push('Stage 5 elite mb01 missing interruptible chargeSkill');
if (!ENEMIES.boss01.bossSkills.includes('orbital_beam')) errors.push('Stage 10 boss01 missing orbital_beam telegraph');
if (!ENEMIES.boss01b.bossSkills.includes('orbital_beam')) errors.push('Stage 20 boss01b missing orbital_beam telegraph');

// 4. Verify Daily Challenge determinism & variety
const d1a = buildDailyChallenge('2026-12-25');
const d1b = buildDailyChallenge('2026-12-25');
const d2 = buildDailyChallenge('2026-12-26');
if (JSON.stringify(d1a) !== JSON.stringify(d1b)) errors.push('Daily Challenge NOT deterministic!');
if (JSON.stringify(d1a.fixedDeck) === JSON.stringify(d2.fixedDeck) && d1a.bossId === d2.bossId) {
  errors.push('Daily Challenge lacks daily variety');
}
if (d1a.fixedDeck.length !== 7) errors.push('Daily deck length != 7');
for (const uid of d1a.fixedDeck) if (!UNIT_MAP[uid]) errors.push('Invalid daily unit ' + uid);

const dailyWinScore = computeDailyScore({ won: true, wavesCleared: 8, totalWaves: 8, bossDmgRatio: 1, mowersLeft: 5, clearSeconds: 165, remainingEnergy: 420, deployedValue: 2600, unitsLost: 0 });
const dailyLossScore = computeDailyScore({ won: false, wavesCleared: 7, totalWaves: 8, bossDmgRatio: 0.9, mowersLeft: 0, clearSeconds: 200, remainingEnergy: 0, deployedValue: 0, unitsLost: 10 });
if (dailyWinScore.total <= dailyLossScore.total) errors.push('Daily win score must strictly exceed loss score!');

// 5. Verify Endless Waves 1..60
for (let w = 1; w <= 60; w++) {
  const ew = generateEndlessWave(w, 12345);
  if (!ew.spawns.length) errors.push(`Endless W${w} empty`);
  for (const sp of ew.spawns) if (!ENEMIES[sp.type]) errors.push(`Endless W${w} invalid enemy ${sp.type}`);
  if (w === 35 && ew.spawns.filter(s => ENEMIES[s.type].isBoss).length !== 2) {
    errors.push('Endless W35 should spawn 2 bosses');
  }
}

console.log(`Units=${UNITS.length} (13 Fighters + 9 Titans), Enemies+Elites+Bosses=${Object.keys(ENEMIES).length}, Achievements=${ACHIEVEMENTS.length}`);
console.log(`Campaign 100 Stages OK (Boss stages=${bossStages}, MidBoss stages=${midStages})`);
console.log(`  HP Scale: S1=${buildCampaignStage(1).hpScale}x, S10=${buildCampaignStage(10).hpScale}x, S50=${buildCampaignStage(50).hpScale}x, S100=${buildCampaignStage(100).hpScale}x`);
console.log(`Daily 2026-12-25: [${d1a.mutator.name}] Deck=${d1a.fixedDeck.map(id => UNIT_MAP[id].name).join('/')} | Boss=${ENEMIES[d1a.bossId].name}`);
console.log(`Daily 2026-12-26: [${d2.mutator.name}] Deck=${d2.fixedDeck.map(id => UNIT_MAP[id].name).join('/')} | Boss=${ENEMIES[d2.bossId].name}`);
console.log(`Daily Score Check: Flawless Win=${dailyWinScore.total} vs Near-Win Loss=${dailyLossScore.total}`);
console.log(`Endless Scale: W1=${generateEndlessWave(1).hpScale}x, W15=${generateEndlessWave(15).hpScale}x, W35=${generateEndlessWave(35).hpScale}x, W50=${generateEndlessWave(50).hpScale}x`);

if (errors.length) {
  console.error('FAILED:', errors);
  process.exit(1);
}
console.log('ALL STATIC, SYNTAX, ASSET, AND NUMERICAL CHECKS PASSED!');
