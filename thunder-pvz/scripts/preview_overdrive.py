import http.server
import os
import threading
from playwright.sync_api import sync_playwright

GAME_DIR = r"d:\work\lightboat-by-games\thunder-pvz"
OUT_DIR = r"C:\Users\Administrator\.gemini\antigravity\brain\fa2e0e61-5421-42d0-a5b8-65fc1aec58ec\scratch"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=GAME_DIR, **kwargs)
    def log_message(self, format, *args):
        pass


httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
port = httpd.server_address[1]
threading.Thread(target=httpd.serve_forever, daemon=True).start()

errs = []
with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page(viewport={"width": 1280, "height": 720})
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    page.goto(f"http://127.0.0.1:{port}/index.html", wait_until="networkidle")
    page.wait_for_timeout(400)
    page.click("#btn-campaign-continue")
    page.wait_for_timeout(200)
    page.click("#btn-prep-launch")
    page.wait_for_timeout(350)

    # 1. Deploy an authentic mid-game fleet and trigger a REAL Flag Wave ("有一大波敌机即将到达战场！")
    alert_info = page.evaluate("""() => {
        const { engine } = window.__THUNDER_PVZ__;
        engine.energy = 3000;
        engine.resetAllCooldowns();
        engine.tryDeployAt(0, 0, 0); engine.cardCooldowns[0] = 0;
        engine.tryDeployAt(0, 3, 0); engine.cardCooldowns[0] = 0;
        engine.tryDeployAt(1, 0, 1); engine.cardCooldowns[1] = 0;
        engine.tryDeployAt(5, 1, 1); engine.cardCooldowns[5] = 0;
        engine.tryDeployAt(6, 2, 1); engine.cardCooldowns[6] = 0;
        engine.tryDeployAt(4, 3, 1); engine.cardCooldowns[4] = 0;
        engine.tryDeployAt(3, 4, 1); engine.cardCooldowns[3] = 0;
        engine.tryDeployAt(1, 2, 2); engine.cardCooldowns[1] = 0;
        engine.overclockUnit(engine.units[2].uid);
        engine.overclockUnit(engine.units[2].uid);
        // Jump straight into Stage 1's real Final Flag Wave!
        engine.enemies = [];
        engine.currentWaveIdx = engine.stage.waves.length - 2;
        engine.advanceToNextWave();
        return {
            wave: engine.currentWaveData.waveNum,
            isFlag: engine.currentWaveData.isFlag,
            spawns: engine.currentWaveData.spawns.length,
            alertTitle: engine.hugeWaveAlert?.title || null,
            alertSub: engine.hugeWaveAlert?.sub || null,
            overdrive: engine.overdrive,
        };
    }""")
    page.wait_for_timeout(450)
    page.screenshot(path=os.path.join(OUT_DIR, "huge_wave_alert.png"))
    print("1) Huge-wave alert telemetry:", alert_info)

    # 2. Fast-forward 5.2s so the dense 15-enemy horde pours across all 5 lanes, THEN trigger Overdrive!
    pre_od = page.evaluate("""() => {
        const { engine } = window.__THUNDER_PVZ__;
        // Hold fighters briefly until the wave floods into view, simulating a player watching the wave arrive
        for (const u of engine.units) u.fireTimer = 99;
        for (let i = 0; i < 160; i++) engine.update(0.035); // +5.6s -> 15+ enemies flooding across all 5 lanes!
        for (const u of engine.units) u.fireTimer = 0;
        const before = { enemies: engine.enemies.length, xRange: [Math.round(Math.min(...engine.enemies.map(e => e.x))), Math.round(Math.max(...engine.enemies.map(e => e.x)))] };
        engine.overdrive = 100;
        engine.triggerOverdrive();
        // Advance 0.72s of pure 2.85x bullet storm mowing right into the visible horde!
        for (let i = 0; i < 45; i++) engine.update(0.016);
        return {
            before,
            during: {
                enemiesLeft: engine.enemies.length,
                projs: engine.projectiles.length,
                beams: engine.beams.length,
                explosions: engine.explosions.length,
                kills: engine.kills,
                combo: engine.comboCount,
                odTimer: Number(engine.overdriveTimer.toFixed(2)),
                odExt: Number(engine.overdriveExtended.toFixed(2)),
            }
        };
    }""")
    page.wait_for_timeout(120)
    page.screenshot(path=os.path.join(OUT_DIR, "overdrive_musou_action.png"))
    print("2) Live Musou Overdrive mowing telemetry:", pre_od)
    browser.close()

httpd.shutdown()
print("Errors:", errs)
if errs:
    raise SystemExit(1)
