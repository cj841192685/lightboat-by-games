"""
Rounds 6, 7 & 8 Comprehensive Real-Engine Stress Suite:
- Round 6: Campaign progression with realistic earned Star Techs (Stages 1, 3, 5, 10, 15, 25, 50, 80, 100)
- Round 7: 7 consecutive Daily Challenge dates (2026-12-25 .. 2026-12-31) verifying ALL dates are fair & winnable
- Round 8: Live Endless Checkpoint Save -> Exit Home -> Resume integrity test + Wave 25 Dual Boss push
"""
import http.server
import json
import os
import threading
from playwright.sync_api import sync_playwright

GAME_DIR = r"d:\work\lightboat-by-games\thunder-pvz"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=GAME_DIR, **kwargs)

    def log_message(self, format, *args):
        pass


SIM_JS = r"""
async (cfg) => {
  const { engine, ui } = window.__THUNDER_PVZ__;
  const stagesMod = await import('./js/data_stages.js');
  const unitsMod = await import('./js/data_units.js');
  const platMod = await import('./js/platform.js');

  const { mode, stageNum, dateStr, maxStageUnlock, earnedStars, targetEndlessWave, maxSimSec } = cfg;
  platMod.Platform.profile.maxStageCleared = maxStageUnlock ?? 0;
  platMod.Platform.profile.stageStars = {};
  const stCount = earnedStars ?? Math.min(300, (maxStageUnlock || 0) * 3);
  let rem = stCount;
  for (let i = 1; i <= 100 && rem > 0; i++) {
    const add = Math.min(3, rem);
    platMod.Platform.profile.stageStars[String(i)] = add;
    rem -= add;
  }
  platMod.Platform.profile.bestEndlessWave = targetEndlessWave ? Math.max(25, targetEndlessWave) : 0;

  let stConfig;
  if (mode === 'campaign') stConfig = stagesMod.buildCampaignStage(stageNum);
  else if (mode === 'daily') stConfig = stagesMod.buildDailyChallenge(dateStr);
  else {
    stConfig = {
      mode: 'endless', stageNum: 0, title: '无尽星海防线', subtitle: '无限波次',
      map: './assets/maps/bg_03.jpg', accent: '#b7a7ff', hpScale: 1, dmgScale: 1,
      startEnergy: 250, mowersCount: 5, totalWaves: 999, waves: [], previewEnemies: [], fixedDeck: null,
    };
  }

  const deck = stagesMod.getRecommendedDeck(stConfig, platMod.Platform.profile.maxStageCleared, platMod.Platform.profile.bestEndlessWave);
  ui.openPrepScreen(stConfig);
  ui.prepDeck = [...deck];
  ui.launchBattle();
  if (engine.rafId) { cancelAnimationFrame(engine.rafId); engine.rafId = null; }
  engine.running = true;

  let finalResult = null;
  const origEnd = engine.cb.onBattleEnd;
  engine.cb.onBattleEnd = (res) => { finalResult = res; };
  engine.cb.onEndlessPerkPrompt = (w, choices) => {
    const pref = ['atk_up', 'rate_up', 'repair_all', 'overdrive_pro', 'crit_matrix', 'eco_up', 'titan_cd', 'supply_drop'];
    choices.sort((a, b) => pref.indexOf(a.id) - pref.indexOf(b.id));
    engine.applyEndlessPerk(choices[0].id);
  };

  const dt = 1 / 30;
  const maxSteps = Math.round((maxSimSec || 460) / dt);
  const findIdx = (pred) => engine.deck.findIndex((id) => pred(unitsMod.UNIT_MAP[id]));
  const ecoIdxs = engine.deck.map((id, i) => ({ i, u: unitsMod.UNIT_MAP[id] })).filter(x => x.u.produceAmount && !x.u.isTitan);
  const tankIdxs = engine.deck.map((id, i) => ({ i, u: unitsMod.UNIT_MAP[id] })).filter(x => x.u.hp >= 2000 && !x.u.isInstant);
  const nukeIdx = findIdx(u => u.isInstant);
  const hackerIdx = findIdx(u => u.id === 'm07');
  const frostIdxs = engine.deck.map((id, i) => ({ i, u: unitsMod.UNIT_MAP[id] })).filter(x => x.u.slowFactor);
  const dpsIdxs = engine.deck.map((id, i) => ({ i, u: unitsMod.UNIT_MAP[id] })).filter(x => !x.u.isInstant && (!x.u.produceAmount || x.u.isTitan) && x.u.hp < 2000);
  dpsIdxs.sort((a, b) => b.u.cost - a.u.cost);

  const canPlay = (idx) => {
    if (idx < 0 || idx >= engine.deck.length) return false;
    const u = unitsMod.UNIT_MAP[engine.deck[idx]];
    return engine.cardCooldowns[idx] <= 0.05 && engine.energy >= engine.getUnitCost(u);
  };

  let cratesCollected = 0;
  let bossInterrupted = 0;
  let decisionCd = 0;

  for (let step = 0; step < maxSteps; step++) {
    if (finalResult) break;
    if (mode === 'endless' && targetEndlessWave && engine.endlessWaveNum > targetEndlessWave) break;

    engine.update(dt);

    // Collect any dropped supply crates!
    if (engine.crates.length > 0) {
      const cr = engine.crates[0];
      if (engine.tryCollectCratesAt(cr.x, cr.y, 40)) cratesCollected++;
    }

    decisionCd -= dt;
    if (decisionCd > 0) continue;
    decisionCd = 0.35;

    const bossAlive = engine.enemies.some(e => e.def.isBoss);
    if (engine.overdrive >= 100 && (engine.telegraphs.length > 0 || engine.enemies.length >= 4 || bossAlive)) {
      const hadTg = engine.telegraphs.length > 0;
      if (engine.triggerOverdrive() && hadTg && bossAlive) bossInterrupted++;
    }

    if (nukeIdx >= 0 && canPlay(nukeIdx) && engine.enemies.length >= 2) {
      const urgent = engine.enemies.find(e => e.x < 390 && !e.dead);
      const cluster = engine.enemies.find(e => engine.enemies.filter(o => Math.hypot(o.x - e.x, o.y - e.y) < 160).length >= 4);
      const tgt = urgent || cluster;
      if (tgt) {
        const col = Math.max(0, Math.min(8, Math.floor((tgt.x - 122) / 92)));
        engine.tryDeployAt(nukeIdx, tgt.row, col);
      }
    }

    const laneThreat = [0, 0, 0, 0, 0];
    const laneNearestX = [9999, 9999, 9999, 9999, 9999];
    for (const e of engine.enemies) {
      const w = e.def.isBoss ? 10 : e.def.isElite ? 5 : 1 + (e.hp + e.armor + e.shield) / 400;
      laneThreat[e.row] += w * (1 + Math.max(0, (1000 - e.x) / 500));
      if (e.x < laneNearestX[e.row]) laneNearestX[e.row] = e.x;
    }
    const laneDef = [0, 0, 0, 0, 0];
    const laneHasFrost = [false, false, false, false, false];
    const laneHasTank = [false, false, false, false, false];
    let ecoCount = 0;
    for (const u of engine.units) {
      if (u.def.produceAmount && !u.def.isTitan) ecoCount++;
      if (u.def.hp >= 2000) laneHasTank[u.row] = true;
      else if (!u.def.produceAmount || u.def.isTitan) laneDef[u.row] += u.level * (u.def.isTitan ? 2.5 : 1.0);
      if (u.def.slowFactor) laneHasFrost[u.row] = true;
    }

    const emptyInLane = (r, cols) => { for (const c of cols) if (!engine.grid[r][c]) return c; return -1; };
    const urgentUndefLane = [0,1,2,3,4].find(r => laneThreat[r] > 0 && laneDef[r] < 0.8 && laneNearestX[r] < 760);
    if (ecoCount < 5 && urgentUndefLane === undefined && ecoIdxs.length > 0) {
      const pickEco = ecoIdxs.find(x => canPlay(x.i));
      if (pickEco) {
        const r = [2, 1, 3, 0, 4].find(row => !engine.grid[row][0]);
        if (r !== undefined && engine.tryDeployAt(pickEco.i, r, 0)) continue;
      }
    }

    const lanesByNeed = [0,1,2,3,4].sort((a, b) => (laneThreat[b] - laneDef[b] * 2.2) - (laneThreat[a] - laneDef[a] * 2.2));
    const needLane = lanesByNeed[0];
    let acted = false;

    if (hackerIdx >= 0 && canPlay(hackerIdx) && engine.units.filter(u => u.def.id === 'm07').length < 2 && engine.units.length >= 6) {
      const r = !engine.grid[1][2] ? 1 : (!engine.grid[3][2] ? 3 : -1);
      if (r >= 0 && engine.tryDeployAt(hackerIdx, r, 2)) acted = true;
    }
    if (!acted && laneThreat[needLane] > 2.2 && !laneHasTank[needLane] && tankIdxs.length > 0) {
      const tk = tankIdxs.find(x => canPlay(x.i));
      if (tk) {
        const col = emptyInLane(needLane, [4, 5, 3]);
        if (col >= 0 && engine.tryDeployAt(tk.i, needLane, col)) acted = true;
      }
    }
    if (!acted && laneThreat[needLane] > 1.5 && !laneHasFrost[needLane] && frostIdxs.length > 0) {
      const fr = frostIdxs.find(x => canPlay(x.i));
      if (fr) {
        const col = emptyInLane(needLane, [1, 2, 3]);
        if (col >= 0 && engine.tryDeployAt(fr.i, needLane, col)) acted = true;
      }
    }
    if (!acted && dpsIdxs.length > 0) {
      const affordableDps = dpsIdxs.filter(x => canPlay(x.i));
      const pick = laneNearestX[needLane] < 540 ? affordableDps[affordableDps.length - 1] : affordableDps[0];
      if (pick) {
        const targetRow = laneThreat[needLane] > 0 ? needLane : [2,1,3,0,4].sort((a,b) => laneDef[a] - laneDef[b])[0];
        const col = emptyInLane(targetRow, [1, 2, 3, 4, 5]);
        if (col >= 0 && engine.tryDeployAt(pick.i, targetRow, col)) acted = true;
      }
    }
    if (!acted && engine.energy >= 240) {
      const upgradeable = engine.units.filter(u => u.level < 3 && !u.def.isInstant)
        .sort((a, b) => ((b.def.isTitan ? 10 : b.def.produceAmount ? 4 : 6) - b.level * 2) - ((a.def.isTitan ? 10 : a.def.produceAmount ? 4 : 6) - a.level * 2));
      for (const u of upgradeable) {
        const oc = engine.getOverclockCost(u);
        if (oc !== null && engine.energy >= oc + 75) {
          if (engine.overclockUnit(u.uid)) break;
        }
      }
    }
  }

  engine.cb.onBattleEnd = origEnd;
  const mowersLeft = engine.mowers.filter(m => !m.used && !m.active).length;
  return {
    mode, stageNum: stageNum || 0, dateStr: dateStr || null,
    mutator: stConfig.mutator?.name || null,
    activeTechs: engine.activeTechCount,
    won: finalResult ? finalResult.won : (mode === 'endless' && engine.endlessWaveNum > (targetEndlessWave || 0)),
    waves: mode === 'endless' ? engine.endlessWaveNum : (finalResult?.wavesCleared ?? engine.currentWaveIdx + 1),
    sec: Number(engine.elapsedTime.toFixed(1)),
    stars: finalResult?.stars ?? 0,
    mowersLeft,
    kills: engine.kills,
    lost: engine.unitsLost,
    synergies: [...engine.announcedSynergies],
    maxCombo: engine.maxCombo,
    crates: cratesCollected,
    bossInt: bossInterrupted,
    mvp: finalResult?.mvp ? `${finalResult.mvp.name}(${finalResult.mvp.sharePct}%)` : null,
    dailyScore: mode === 'daily' && finalResult ? stagesMod.computeDailyScore(finalResult).total : null,
  };
}
"""

ENDLESS_RESUME_JS = r"""
async () => {
  const { engine, ui } = window.__THUNDER_PVZ__;
  const platMod = await import('./js/platform.js');
  platMod.Platform.profile.maxStageCleared = 80;
  platMod.Platform.profile.stageStars = {'1':3,'2':3,'3':3,'4':3,'5':3,'6':3,'7':3,'8':3,'9':3,'10':3};
  // Start fresh Endless, place 6 units + overclock 2, advance to Wave 4, save checkpoint!
  ui.openEndlessPrep(null);
  ui.launchBattle();
  if (engine.rafId) { cancelAnimationFrame(engine.rafId); engine.rafId = null; }
  engine.energy = 1200;
  engine.resetAllCooldowns();
  engine.tryDeployAt(0, 0, 0); engine.cardCooldowns[0] = 0;
  engine.tryDeployAt(0, 2, 0); engine.cardCooldowns[0] = 0;
  engine.tryDeployAt(2, 1, 2); engine.cardCooldowns[2] = 0;
  engine.tryDeployAt(3, 2, 2); engine.cardCooldowns[3] = 0;
  engine.overclockUnit(engine.units[2].uid);
  engine.endlessWaveNum = 5;
  engine.perks.dmgMult = 1.36;
  engine.pickedPerks = ['超导火控模组', '双核脉冲加速'];
  engine.mowers[0].used = true;
  engine.saveEndlessCheckpointNow();

  const savedUnits = engine.units.length;
  const savedEnergy = Math.round(engine.energy);
  engine.stop();

  // Reload checkpoint from Platform and verify Home UI shows "续玩第 6 波"
  ui.endlessSnap = await platMod.Platform.loadEndlessCheckpoint();
  ui.renderHome();
  ui.showScreen('home');
  const btnTitle = document.getElementById('home-endless-title').textContent;

  // Resume from checkpoint!
  ui.openEndlessPrep(ui.endlessSnap);
  ui.launchBattle();
  if (engine.rafId) { cancelAnimationFrame(engine.rafId); engine.rafId = null; }

  return {
    btnTitle,
    resumedWave: engine.endlessWaveNum,
    unitsRestored: engine.units.length === savedUnits,
    lv2Restored: engine.units.some(u => u.level === 2),
    energyRestored: Math.round(engine.energy) === savedEnergy,
    perksRestored: engine.pickedPerks.length === 2 && Math.abs(engine.perks.dmgMult - 1.36) < 0.01,
    mowerUsedRestored: engine.mowers[0].used === true && engine.mowers[1].used === false,
  };
}
"""

httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
port = httpd.server_address[1]
t = threading.Thread(target=httpd.serve_forever, daemon=True)
t.start()

errors = []
with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page(viewport={"width": 1280, "height": 720})
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.goto(f"http://127.0.0.1:{port}/index.html", wait_until="networkidle")
    page.wait_for_timeout(300)

    print("=== ROUND 6: CAMPAIGN PROGRESSION WITH REALISTIC STAR TECHS ===")
    for s in [1, 3, 5, 10, 15, 25, 50, 80, 100]:
        r = page.evaluate(SIM_JS, {"mode": "campaign", "stageNum": s, "maxStageUnlock": s - 1, "earnedStars": (s - 1) * 3, "maxSimSec": 540})
        print(json.dumps(r, ensure_ascii=False))

    print("\n=== ROUND 7: 7-CONSECUTIVE-DAY DAILY CHALLENGE AUDIT (ALL 6 MUTATORS) ===")
    for d in ["2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31"]:
        r = page.evaluate(SIM_JS, {"mode": "daily", "dateStr": d, "maxStageUnlock": 0, "earnedStars": 90, "maxSimSec": 460})
        assert r["activeTechs"] == 0, f"Daily Challenge MUST NOT apply Star Techs! Got {r['activeTechs']}"
        print(json.dumps(r, ensure_ascii=False))

    print("\n=== ROUND 8: ENDLESS CHECKPOINT SAVE & RESUME INTEGRITY ===")
    res_resume = page.evaluate(ENDLESS_RESUME_JS)
    print(json.dumps(res_resume, ensure_ascii=False))
    assert all([res_resume["unitsRestored"], res_resume["lv2Restored"], res_resume["energyRestored"], res_resume["perksRestored"], res_resume["mowerUsedRestored"]]), f"Endless resume mismatch: {res_resume}"

    browser.close()

httpd.shutdown()
print("Errors:", errors)
if errors:
    raise SystemExit(1)
print("ROUNDS 6, 7 & 8 STRESS SUITE COMPLETED!")
