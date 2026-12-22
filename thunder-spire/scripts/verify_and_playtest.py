import http.server
import os
import re
import socketserver
import threading
import time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRATCH = r"C:\Users\Administrator\.gemini\antigravity\brain\abd08210-c86d-4d3e-b305-fc42ac058877\scratch"
os.makedirs(SCRATCH, exist_ok=True)

# 1. Static checks
html = open(os.path.join(ROOT, "game.html"), encoding="utf-8").read()
assert not re.findall(r'(?:src|href)=["\']https?://', html), "External CDN detected!"
asset_refs = sorted(set(re.findall(r'\./assets/[a-zA-Z0-9_./-]+', html)))
for ref in asset_refs:
    full = os.path.join(ROOT, ref[2:].replace("/", os.sep))
    assert os.path.exists(full), f"Missing referenced asset: {ref}"
print(f"[STATIC] {len(asset_refs)} asset paths verified on disk. Zero external CDN.")

for hook in ["QINGZHOU_SUBMIT_SCORE", "qzLeaderboard", "qzCloudSave", "QINGZHOU_UNLOCK_ACHIEVEMENT"]:
    assert hook in html, f"Missing Qingzhou hook: {hook}"
print("[STATIC] Qingzhou SDK hooks verified.")

# 2. Local HTTP server
class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)
    def log_message(self, format, *args):
        pass

httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
port = httpd.server_address[1]
t = threading.Thread(target=httpd.serve_forever, daemon=True)
t.start()
url = f"http://127.0.0.1:{port}/game.html"
print(f"[SERVER] Serving on {url}")

errors = []
failed_reqs = []

with sync_playwright() as p:
    try:
        browser = p.chromium.launch(headless=True, channel="chrome")
    except Exception:
        browser = p.chromium.launch(headless=True, channel="msedge")
    page = browser.new_page(viewport={"width": 1280, "height": 720})
    page.on("pageerror", lambda e: errors.append(f"PAGEERROR: {e}"))
    page.on("console", lambda m: errors.append(f"CONSOLE_ERR: {m.text}") if m.type == "error" else None)
    page.on("requestfailed", lambda r: failed_reqs.append(f"REQ_FAIL: {r.url}"))

    page.goto(url, wait_until="networkidle")
    page.wait_for_timeout(400)

    # Check all 14 pilot tiles rendered and images loaded
    img_report = page.evaluate("""() => {
      const imgs = [...document.querySelectorAll('img')];
      return {
        total: imgs.length,
        broken: imgs.filter(i => !i.complete || i.naturalWidth === 0).map(i => i.src),
        overflowX: document.documentElement.scrollWidth > window.innerWidth,
        overflowY: document.documentElement.scrollHeight > window.innerHeight,
        pilotTiles: document.querySelectorAll('.pilot-tile').length,
      };
    }""")
    print("[TITLE 1280x720]", img_report)
    assert img_report["pilotTiles"] == 14, f"Expected 14 pilots, got {img_report['pilotTiles']}"
    assert not img_report["broken"], f"Broken images on title: {img_report['broken']}"
    assert not img_report["overflowX"] and not img_report["overflowY"], "Outer scrollbar overflow on title!"

    # Select Luo Ji (ID=41) and screenshot title
    page.click('.pilot-tile[data-id="41"]')
    page.wait_for_timeout(200)
    page.screenshot(path=os.path.join(SCRATCH, "01_title_luoji.png"))

    # Open Guide & Achievements & Leaderboard quickly
    page.click('[data-act="open_achievements"]')
    page.wait_for_timeout(150)
    page.click('[data-act="close_modal"]')
    page.click('[data-act="open_leaderboard"]')
    page.wait_for_timeout(150)
    page.click('[data-act="close_modal"]')

    # Start run with Luo Ji -> Floor 0 Blessing -> Act 1 Hextech Draft (reroll + pick!) -> Spire Map
    page.click('[data-act="start_run"]')
    page.wait_for_timeout(250)
    page.click('[data-act="choose_blessing"][data-idx="0"]')
    page.wait_for_timeout(250)
    assert page.locator('.hex-card').count() == 3, "Expected 3 Hextech choices!"
    page.click('[data-act="reroll_hextech"][data-idx="1"]')
    page.wait_for_timeout(150)
    page.click('[data-act="pick_hextech"][data-idx="0"]')
    page.wait_for_timeout(250)
    page.screenshot(path=os.path.join(SCRATCH, "02_map_act1.png"))
    map_check = page.evaluate("""() => ({
      nodes: document.querySelectorAll('.map-node').length,
      reachable: document.querySelectorAll('.map-node.reachable').length,
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
      overflowY: document.documentElement.scrollHeight > window.innerHeight,
    })""")
    print("[MAP]", map_check)
    assert map_check["reachable"] >= 2, "No reachable map nodes!"
    assert not map_check["overflowX"] and not map_check["overflowY"], "Outer overflow on map!"

    # Enter Floor 1 Combat
    page.click('.map-node.reachable')
    page.wait_for_timeout(350)
    page.screenshot(path=os.path.join(SCRATCH, "03_combat_luoji.png"))

    combat_check = page.evaluate("""() => {
      const imgs = [...document.querySelectorAll('img')];
      return {
        hand: document.querySelectorAll('.hand-fan .game-card').length,
        enemies: document.querySelectorAll('.enemy-unit').length,
        broken: imgs.filter(i => !i.complete || i.naturalWidth === 0).map(i => i.src),
        overflowX: document.documentElement.scrollWidth > window.innerWidth,
        overflowY: document.documentElement.scrollHeight > window.innerHeight,
      };
    }""")
    print("[COMBAT LUOJI]", combat_check)
    assert combat_check["hand"] >= 5, f"Expected >=5 cards in hand, got {combat_check['hand']}"
    assert not combat_check["broken"], f"Broken combat images: {combat_check['broken']}"
    assert not combat_check["overflowX"] and not combat_check["overflowY"], "Outer overflow on combat!"

    # Play out Turn 1 & Turn 2 until victory or 6 turns
    for turn_i in range(8):
        if page.locator('[data-act="finish_reward"]').count() > 0:
            break
        # Try playing playable cards
        for _ in range(6):
            if page.locator('[data-act="finish_reward"]').count() > 0:
                break
            if page.locator('.modal-backdrop [data-act="picker_confirm"]').count() > 0:
                page.click('.modal-backdrop [data-act="picker_confirm"]')
                page.wait_for_timeout(120)
                continue
            playable = page.locator('.hand-fan .game-card.playable')
            if playable.count() == 0:
                break
            playable.first.click()
            page.wait_for_timeout(120)
            # If enemy targeting needed, click first alive enemy
            alive_e = page.locator('.enemy-unit.targetable:not(.dead)')
            if alive_e.count() > 0:
                alive_e.first.click()
                page.wait_for_timeout(120)
        if page.locator('[data-act="finish_reward"]').count() > 0:
            break
        end_btn = page.locator('[data-act="end_turn"]')
        if end_btn.count() > 0 and not end_btn.is_disabled():
            end_btn.click()
            page.wait_for_timeout(120)
            if page.locator('[data-act="end_turn"].confirm-end').count() > 0:
                end_btn.click()
            page.wait_for_timeout(950)

    if page.locator('[data-act="finish_reward"]').count() > 0:
        page.screenshot(path=os.path.join(SCRATCH, "04_reward.png"))
        print("[REWARD] Floor 1 combat WON cleanly!")
        if page.locator('[data-act="claim_card"]').count() > 0:
            page.click('[data-act="claim_card"]')
            page.wait_for_timeout(150)
        page.click('[data-act="finish_reward"]')
        page.wait_for_timeout(200)

    # Test Natalie (Defect Orbs) combat + Shop + Rest + Victory UI via Engine API
    page.evaluate("""() => {
      Engine.startNewRun(17, 0);
      Engine.chooseBlessing(0);
      if (Engine.state.screen === 'hextech') Engine.pickHextech(0);
      const firstNode = Engine.getReachableNodeIds()[0];
      Engine.enterMapNode(firstNode);
    }""")
    page.wait_for_timeout(300)
    page.screenshot(path=os.path.join(SCRATCH, "05_combat_natalie_orbs.png"))
    orb_cnt = page.locator('.orb-slot.filled').count()
    print(f"[COMBAT NATALIE] Filled starting orbs: {orb_cnt}")
    assert orb_cnt >= 1, "Natalie should start with Lightning orb!"

    # Test Shop UI
    page.evaluate("""() => {
      Engine.state.run.gold = 350;
      const shopNode = Engine.state.run.map.nodes.find(n => n.type === 'shop');
      if (shopNode) {
        Engine.state.screen = 'map';
        Engine.state.run.map.currentNodeId = null;
        // Directly invoke openShop through map override
        const prev = Engine.state.run.map.nodes.find(n => n.next.includes(shopNode.id));
        if (prev) Engine.state.run.map.currentNodeId = prev.id;
        else { shopNode.row = 0; }
        Engine.enterMapNode(shopNode.id);
      }
    }""")
    page.wait_for_timeout(250)
    page.screenshot(path=os.path.join(SCRATCH, "06_shop.png"))

    # Test compact 960x600 viewport in combat (zero scrollbar check!)
    page.set_viewport_size({"width": 960, "height": 600})
    page.evaluate("""() => {
      Engine.startNewRun(0, 0);
      Engine.chooseBlessing(0);
      if (Engine.state.screen === 'hextech') Engine.pickHextech(0);
      Engine.enterMapNode(Engine.getReachableNodeIds()[0]);
    }""")
    page.wait_for_timeout(300)
    compact = page.evaluate("""() => ({
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
      overflowY: document.documentElement.scrollHeight > window.innerHeight,
    })""")
    print("[COMPACT 960x600 COMBAT]", compact)
    assert not compact["overflowX"] and not compact["overflowY"], "Overflow on compact 960x600!"
    page.screenshot(path=os.path.join(SCRATCH, "07_compact_960x600.png"))

    browser.close()

httpd.shutdown()

assert not failed_reqs, f"Failed requests: {failed_reqs}"
assert not errors, f"Runtime JS errors: {errors}"
print("\nALL PLAYTEST ASSERTIONS PASSED WITH ZERO ERRORS!")
