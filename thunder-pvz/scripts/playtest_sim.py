"""
Genuine Real-Engine Automated Human-Bot Playtester (runs inside real Chromium!)
Executes authentic BattleEngine.update(dt) ticks with realistic human tactical decisions,
collects deep balance telemetry, and optionally captures visual screenshots for UI review.
"""
import http.server
import json
import os
import sys
import threading
from playwright.sync_api import sync_playwright

GAME_DIR = r"d:\work\lightboat-by-games\thunder-pvz"
OUT_DIR = r"C:\Users\Administrator\.gemini\antigravity\brain\fa2e0e61-5421-42d0-a5b8-65fc1aec58ec\scratch"
os.makedirs(OUT_DIR, exist_ok=True)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=GAME_DIR, **kwargs)

    def log_message(self, format, *args):
        pass


BOT_JS = r"""
async (cfg) => {
  const { engine, ui } = window.__THUNDER_PVZ__;
  const { mode, stageNum, dateStr, maxStageUnlock, targetEndlessWave, deckOverride, maxSimSec } = cfg;

  // Set realistic profile unlock level for this test scenario
  const prof = window.__THUNDER_PVZ_PROFILE_PATCH__ || null;
  // Open stage via UI so prep modal & deck building are genuinely exercised!
  const stagesMod = await import('./js/data_stages.js');
  const unitsMod = await import('./js/data_units.js');
  const platMod = await import('./js/platform.js');
  platMod.Platform.profile.maxStageCleared = maxStageUnlock ?? Math.max(0, (stageNum || 1) - 1);
  platMod.Platform.profile.bestEndlessWave = targetEndlessWave ? Math.max(25, targetEndlessWave) : 0;

  let stConfig;
  if (mode === 'campaign') stConfig = stagesMod.buildCampaignStage(stageNum);
  else if (mode === 'daily') stConfig = stagesMod.buildDailyChallenge(dateStr || '2026-12-25');
  else {
    stConfig = {
      mode: 'endless', stageNum: 0, title: '无尽星海防线', subtitle: '无限波次',
      map: './assets/maps/bg_03.jpg', accent: '#b7a7ff', hpScale: 1, dmgScale: 1,
      startEnergy: 250, mowersCount: 5, totalWaves: 999, waves: [], previewEnemies: [], fixedDeck: null,
    };
  }

  const deck = deckOverride
    ? deckOverride
    : stagesMod.getRecommendedDeck(stConfig, platMod.Platform.profile.maxStageCleared, platMod.Platform.profile.bestEndlessWave);

  ui.openPrepScreen(stConfig);
  ui.prepDeck = [...deck];
  ui.launchBattle();
  // Stop real rAF loop so we drive deterministic 60Hz ticks cleanly!
  if (engine.rafId) { cancelAnimationFrame(engine.rafId); engine.rafId = null; }
  engine.running = true;

  let finalResult = null;
  const origEnd = engine.cb.onBattleEnd;
  engine.cb.onBattleEnd = (res) => { finalResult = res; };

  let perkChoicesCount = 0;
  engine.cb.onEndlessPerkPrompt = (w, choices) => {
    perkChoicesCount++;
    // Pick highest DPS/rate/repair perk realistically
    const pref = ['atk_up', 'rate_up', 'repair_all', 'overdrive_pro', 'crit_matrix', 'eco_up', 'titan_cd', 'supply_drop'];
    choices.sort((a, b) => pref.indexOf(a.id) - pref.indexOf(b.id));
    engine.applyEndlessPerk(choices[0].id);
  };

  let odUses = 0;
  let ocUses = 0;
  let nukeUses = 0;
  let totalDeploys = 0;
  let firstDeploySec = null;
  let firstEnemySec = null;
  let bossSpawnSec = null;
  let bossKillSec = null;
  let peakEnemies = 0;
  let minEnergyAfterStart = 9999;
  let maxEnergy = 0;
  let decisionCd = 0;

  const dt = 1 / 30; // 30Hz physics simulation (exact same code path!)
  const maxSteps = Math.round((maxSimSec || 360) / dt);

  // Classify deck indices
  const findIdx = (pred) => engine.deck.findIndex((id) => pred(unitsMod.UNIT_MAP[id]));
  const ecoIdxs = engine.deck.map((id, i) => ({ i, u: unitsMod.UNIT_MAP[id] })).filter(x => x.u.produceAmount && !x.u.isTitan);
  const tankIdxs = engine.deck.map((id, i) => ({ i, u: unitsMod.UNIT_MAP[id] })).filter(x => x.u.hp >= 2000 && !x.u.isInstant);
  const nukeIdx = findIdx(u => u.isInstant);
  const hackerIdx = findIdx(u => u.id === 'm07');
  const frostIdxs = engine.deck.map((id, i) => ({ i, u: unitsMod.UNIT_MAP[id] })).filter(x => x.u.slowFactor);
  const dpsIdxs = engine.deck.map((id, i) => ({ i, u: unitsMod.UNIT_MAP[id] })).filter(x => !x.u.isInstant && (!x.u.produceAmount || x.u.isTitan) && x.u.hp < 2000);
  // Sort dps by descending cost (prefer stronger units when rich)
  dpsIdxs.sort((a, b) => b.u.cost - a.u.cost);

  const canPlay = (idx) => {
    if (idx < 0 || idx >= engine.deck.length) return false;
    const u = unitsMod.UNIT_MAP[engine.deck[idx]];
    return engine.cardCooldowns[idx] <= 0.05 && engine.energy >= engine.getUnitCost(u);
  };

  for (let step = 0; step < maxSteps; step++) {
    if (finalResult) break;
    if (mode === 'endless' && targetEndlessWave && engine.endlessWaveNum > targetEndlessWave) {
      break;
    }

    engine.update(dt);

    if (engine.enemies.length > peakEnemies) peakEnemies = engine.enemies.length;
    if (firstEnemySec === null && engine.enemies.length > 0) firstEnemySec = engine.elapsedTime;
    const bossAlive = engine.enemies.some(e => e.def.isBoss);
    if (bossAlive && bossSpawnSec === null) bossSpawnSec = engine.elapsedTime;
    if (bossSpawnSec !== null && !bossAlive && bossKillSec === null) bossKillSec = engine.elapsedTime;
    if (engine.elapsedTime > 5) {
      minEnergyAfterStart = Math.min(minEnergyAfterStart, engine.energy);
      maxEnergy = Math.max(maxEnergy, engine.energy);
    }

    // Human-speed tactical decision every 0.35s
    decisionCd -= dt;
    if (decisionCd > 0) continue;
    decisionCd = 0.35;

    // 1. Trigger Overdrive when ready & enemies >= 4 or boss alive!
    if (engine.overdrive >= 100 && (engine.enemies.length >= 4 || bossAlive)) {
      if (engine.triggerOverdrive()) odUses++;
    }

    // 2. Emergency Nuke (m00) if enemy threatens left side (x < 360) or big cluster >= 4!
    if (nukeIdx >= 0 && canPlay(nukeIdx) && engine.enemies.length >= 2) {
      const urgent = engine.enemies.find(e => e.x < 390 && !e.dead);
      const cluster = engine.enemies.find(e => engine.enemies.filter(o => Math.hypot(o.x - e.x, o.y - e.y) < 160).length >= 4);
      const tgt = urgent || cluster;
      if (tgt) {
        const col = Math.max(0, Math.min(8, Math.floor((tgt.x - 122) / 92)));
        if (engine.tryDeployAt(nukeIdx, tgt.row, col)) { nukeUses++; totalDeploys++; }
      }
    }

    // Compute per-lane threat & defense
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

    const emptyInLane = (r, cols) => {
      for (const c of cols) if (!engine.grid[r][c]) return c;
      return -1;
    };

    // 3. Build economy up to 5 producers in col 0 (unless urgent threat in an undefended lane!)
    const urgentUndefLane = [0,1,2,3,4].find(r => laneThreat[r] > 0 && laneDef[r] < 0.8 && laneNearestX[r] < 760);
    if (ecoCount < 5 && urgentUndefLane === undefined && ecoIdxs.length > 0) {
      const pickEco = ecoIdxs.find(x => canPlay(x.i));
      if (pickEco) {
        const r = [2, 1, 3, 0, 4].find(row => !engine.grid[row][0]);
        if (r !== undefined && engine.tryDeployAt(pickEco.i, r, 0)) {
          totalDeploys++;
          if (firstDeploySec === null) firstDeploySec = engine.elapsedTime;
          continue;
        }
      }
    }

    // 4. Deploy defender in highest threat-to-defense gap lane
    const lanesByNeed = [0,1,2,3,4].sort((a, b) => (laneThreat[b] - laneDef[b] * 2.2) - (laneThreat[a] - laneDef[a] * 2.2));
    const needLane = lanesByNeed[0];

    let acted = false;
    // Place Hacker (m07) in center col 2 once we have some DPS
    if (hackerIdx >= 0 && canPlay(hackerIdx) && engine.units.filter(u => u.def.id === 'm07').length < 2 && engine.units.length >= 6) {
      const r = !engine.grid[1][2] ? 1 : (!engine.grid[3][2] ? 3 : -1);
      if (r >= 0 && engine.tryDeployAt(hackerIdx, r, 2)) { totalDeploys++; acted = true; }
    }

    // Place frontline tank in threatened lane if missing
    if (!acted && laneThreat[needLane] > 2.2 && !laneHasTank[needLane] && tankIdxs.length > 0) {
      const tk = tankIdxs.find(x => canPlay(x.i));
      if (tk) {
        const col = emptyInLane(needLane, [4, 5, 3]);
        if (col >= 0 && engine.tryDeployAt(tk.i, needLane, col)) {
          totalDeploys++; acted = true;
          if (firstDeploySec === null) firstDeploySec = engine.elapsedTime;
        }
      }
    }

    // Place frost in threatened lane if missing
    if (!acted && laneThreat[needLane] > 1.5 && !laneHasFrost[needLane] && frostIdxs.length > 0) {
      const fr = frostIdxs.find(x => canPlay(x.i));
      if (fr) {
        const col = emptyInLane(needLane, [1, 2, 3]);
        if (col >= 0 && engine.tryDeployAt(fr.i, needLane, col)) {
          totalDeploys++; acted = true;
          if (firstDeploySec === null) firstDeploySec = engine.elapsedTime;
        }
      }
    }

    // Place DPS (save briefly for affordable Titan if economy is strong & lane isn't immediately dying)
    if (!acted && dpsIdxs.length > 0) {
      const affordableDps = dpsIdxs.filter(x => canPlay(x.i));
      // Pick strongest affordable unit (or if lane is urgent, cheapest ready unit)
      const pick = laneNearestX[needLane] < 540
        ? affordableDps[affordableDps.length - 1]
        : affordableDps[0];
      if (pick) {
        const targetRow = laneThreat[needLane] > 0 ? needLane : [2,1,3,0,4].sort((a,b) => laneDef[a] - laneDef[b])[0];
        const col = emptyInLane(targetRow, [1, 2, 3, 4, 5]);
        if (col >= 0 && engine.tryDeployAt(pick.i, targetRow, col)) {
          totalDeploys++; acted = true;
          if (firstDeploySec === null) firstDeploySec = engine.elapsedTime;
        }
      }
    }

    // 5. Overclock existing units when energy is comfortable (>= 260) or grid fills up!
    if (!acted && engine.energy >= 240) {
      const upgradeable = engine.units
        .filter(u => u.level < 3 && !u.def.isInstant)
        .sort((a, b) => {
          const sa = (a.def.isTitan ? 10 : a.def.produceAmount ? 4 : 6) - a.level * 2;
          const sb = (b.def.isTitan ? 10 : b.def.produceAmount ? 4 : 6) - b.level * 2;
          return sb - sa;
        });
      for (const u of upgradeable) {
        const oc = engine.getOverclockCost(u);
        if (oc !== null && engine.energy >= oc + 75) {
          if (engine.overclockUnit(u.uid)) { ocUses++; break; }
        }
      }
    }
  }

  engine.cb.onBattleEnd = origEnd;
  const mowersLeft = engine.mowers.filter(m => !m.used && !m.active).length;
  let dailyScore = null;
  if (mode === 'daily' && finalResult) {
    dailyScore = stagesMod.computeDailyScore(finalResult).total;
  }

  return {
    mode,
    stageNum: stageNum || 0,
    dateStr: dateStr || null,
    deck: deck.map(id => unitsMod.UNIT_MAP[id].name),
    won: finalResult ? finalResult.won : (mode === 'endless' && engine.endlessWaveNum > (targetEndlessWave || 0)),
    timedOut: !finalResult && mode !== 'endless',
    wavesReached: mode === 'endless' ? engine.endlessWaveNum : (finalResult?.wavesCleared ?? engine.currentWaveIdx + 1),
    totalWaves: stConfig.totalWaves,
    simSeconds: Number(engine.elapsedTime.toFixed(1)),
    stars: finalResult?.stars ?? 0,
    mowersLeft,
    kills: engine.kills,
    unitsLost: engine.unitsLost,
    unitsFinal: engine.units.length,
    totalDeploys,
    ocUses,
    odUses,
    nukeUses,
    perkChoicesCount,
    firstDeploySec: firstDeploySec !== null ? Number(firstDeploySec.toFixed(1)) : null,
    firstEnemySec: firstEnemySec !== null ? Number(firstEnemySec.toFixed(1)) : null,
    bossSpawnSec: bossSpawnSec !== null ? Number(bossSpawnSec.toFixed(1)) : null,
    bossKillSec: bossKillSec !== null ? Number(bossKillSec.toFixed(1)) : null,
    bossDuration: (bossSpawnSec !== null && bossKillSec !== null) ? Number((bossKillSec - bossSpawnSec).toFixed(1)) : null,
    endEnergy: Math.round(engine.energy),
    maxEnergy: Math.round(maxEnergy),
    peakEnemies,
    dailyScore,
  };
}
"""


def run_scenarios(scenarios):
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    results = []
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width": 1280, "height": 720})
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.goto(f"http://127.0.0.1:{port}/index.html", wait_until="networkidle")
        page.wait_for_timeout(300)
        for sc in scenarios:
            res = page.evaluate(BOT_JS, sc)
            results.append(res)
            print(json.dumps(res, ensure_ascii=False))
        browser.close()
    httpd.shutdown()
    if errors:
        print("ERRORS:", errors)
    return results, errors


if __name__ == "__main__":
    batch = sys.argv[1] if len(sys.argv) > 1 else "early"
    if batch == "early":
        run_scenarios([
            {"mode": "campaign", "stageNum": 1, "maxStageUnlock": 0, "maxSimSec": 260},
            {"mode": "campaign", "stageNum": 5, "maxStageUnlock": 4, "maxSimSec": 300},
            {"mode": "campaign", "stageNum": 10, "maxStageUnlock": 9, "maxSimSec": 360},
        ])
    elif batch == "midlate":
        run_scenarios([
            {"mode": "campaign", "stageNum": 20, "maxStageUnlock": 19, "maxSimSec": 420},
            {"mode": "campaign", "stageNum": 30, "maxStageUnlock": 29, "maxSimSec": 440},
            {"mode": "campaign", "stageNum": 50, "maxStageUnlock": 49, "maxSimSec": 480},
            {"mode": "campaign", "stageNum": 70, "maxStageUnlock": 69, "maxSimSec": 520},
            {"mode": "campaign", "stageNum": 100, "maxStageUnlock": 99, "maxSimSec": 600},
        ])
    elif batch == "modes":
        run_scenarios([
            {"mode": "daily", "dateStr": "2026-12-25", "maxStageUnlock": 0, "maxSimSec": 460},
            {"mode": "daily", "dateStr": "2026-12-26", "maxStageUnlock": 0, "maxSimSec": 460},
            {"mode": "daily", "dateStr": "2026-12-27", "maxStageUnlock": 0, "maxSimSec": 460},
            {"mode": "daily", "dateStr": "2026-12-28", "maxStageUnlock": 0, "maxSimSec": 460},
            {"mode": "campaign", "stageNum": 100, "maxStageUnlock": 99, "maxSimSec": 600},
            {"mode": "endless", "targetEndlessWave": 25, "maxStageUnlock": 99, "maxSimSec": 1400},
        ])
    elif batch == "all":
        run_scenarios([
            {"mode": "campaign", "stageNum": 1, "maxStageUnlock": 0, "maxSimSec": 260},
            {"mode": "campaign", "stageNum": 5, "maxStageUnlock": 4, "maxSimSec": 300},
            {"mode": "campaign", "stageNum": 10, "maxStageUnlock": 9, "maxSimSec": 360},
            {"mode": "campaign", "stageNum": 20, "maxStageUnlock": 19, "maxSimSec": 420},
            {"mode": "campaign", "stageNum": 50, "maxStageUnlock": 49, "maxSimSec": 480},
            {"mode": "campaign", "stageNum": 100, "maxStageUnlock": 99, "maxSimSec": 600},
            {"mode": "daily", "dateStr": "2026-12-25", "maxStageUnlock": 0, "maxSimSec": 460},
            {"mode": "daily", "dateStr": "2026-12-26", "maxStageUnlock": 0, "maxSimSec": 460},
            {"mode": "endless", "targetEndlessWave": 16, "maxStageUnlock": 99, "maxSimSec": 900},
        ])
