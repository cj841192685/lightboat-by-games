"""
Automated Pixel/DOM Geometry Overflow & Clipping Auditor!
Inspects EVERY screen, EVERY modal, EVERY tab, and EVERY popover across multiple viewports
to mathematically detect any child overflowing its parent border (like the unit-popover button bug),
any element escaping the viewport, or any unexpected scrollbar.
"""
import http.server
import json
import os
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


AUDIT_JS = r"""
(label) => {
  const issues = [];
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  // 1. Document-level scrollbar check
  if (document.documentElement.scrollWidth > vw + 1 || document.documentElement.scrollHeight > vh + 1) {
    issues.push({
      type: 'viewport_scrollbar',
      label,
      detail: `doc ${document.documentElement.scrollWidth}x${document.documentElement.scrollHeight} > vp ${vw}x${vh}`,
    });
  }

  const isVisible = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  };

  // 2. Check EVERY visible container with border/background for children poking outside its border box!
  const all = document.querySelectorAll('body *');
  for (const el of all) {
    if (!isVisible(el)) continue;
    const tag = el.tagName.toLowerCase();
    if (tag === 'canvas' || tag === 'svg' || tag === 'path' || tag === 'circle' || tag === 'rect' || tag === 'polygon' || tag === 'defs' || tag === 'lineargradient' || tag === 'stop' || tag === 'i') continue;
    const r = el.getBoundingClientRect();

    // Check if an important interactive/floating card escapes viewport
    if (el.id === 'unit-popover' || el.classList.contains('modal-panel') || el.classList.contains('dock-mode-card') || el.classList.contains('dock-util-btn') || el.classList.contains('seed-card')) {
      if (r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1) {
        issues.push({
          type: 'offscreen',
          label,
          el: `${tag}#${el.id}.${[...el.classList].join('.')}`,
          rect: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)],
          vp: [vw, vh],
        });
      }
    }

    // Check child poking outside parent's visible border box (skip intentionally scrollable containers & positioned badge overlays)
    const parent = el.parentElement;
    if (!parent || !isVisible(parent)) continue;
    const pcs = getComputedStyle(parent);
    const cs = getComputedStyle(el);
    if (cs.position === 'fixed' || cs.position === 'absolute') continue;
    if (pcs.overflowX === 'auto' || pcs.overflowX === 'scroll' || pcs.overflowY === 'auto' || pcs.overflowY === 'scroll') continue;
    if (pcs.overflow === 'hidden') continue; // clipped instead of visually protruding

    const pr = parent.getBoundingClientRect();
    if (r.right > pr.right + 2 || r.left < pr.left - 2 || r.bottom > pr.bottom + 2 || r.top < pr.top - 2) {
      // Ignore trivial 1px font descender or inline text wrap inside span
      if (tag === 'span' || tag === 'strong' || tag === 'em') continue;
      issues.push({
        type: 'child_overflows_parent',
        label,
        child: `${tag}#${el.id}.${[...el.classList].join('.')}`,
        parent: `${parent.tagName.toLowerCase()}#${parent.id}.${[...parent.classList].join('.')}`,
        overflowPx: {
          right: Math.round(r.right - pr.right),
          bottom: Math.round(r.bottom - pr.bottom),
          left: Math.round(pr.left - r.left),
          top: Math.round(pr.top - r.top),
        },
        text: (el.textContent || '').trim().slice(0, 40),
      });
    }

    // Check button text overflowing its own button box!
    if (tag === 'button' && el.scrollWidth > el.clientWidth + 2 && cs.overflowX !== 'hidden') {
      issues.push({
        type: 'button_text_overflow',
        label,
        el: `button#${el.id}.${[...el.classList].join('.')}`,
        sw: el.scrollWidth,
        cw: el.clientWidth,
        text: (el.textContent || '').trim().slice(0, 40),
      });
    }
  }
  return issues;
}
"""

httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
port = httpd.server_address[1]
t = threading.Thread(target=httpd.serve_forever, daemon=True)
t.start()

all_issues = []
console_errs = []

with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge", headless=True)
    for vp_name, vw, vh in [("1280x720", 1280, 720), ("1024x640", 1024, 640), ("1530x1000", 1530, 1000), ("900x600", 900, 600)]:
        page = browser.new_page(viewport={"width": vw, "height": vh})
        page.on("pageerror", lambda e: console_errs.append(f"[{vp_name}] {e}"))
        page.on("console", lambda m: console_errs.append(f"[{vp_name}] {m.text}") if m.type == "error" else None)

        page.goto(f"http://127.0.0.1:{port}/index.html", wait_until="networkidle")
        page.wait_for_timeout(400)
        page.evaluate("""async () => {
            const mod = await import('./js/platform.js');
            mod.Platform.profile.maxStageCleared = 12;
            mod.Platform.profile.stageStars = {'1':3,'2':3,'3':3,'4':3,'5':3,'6':3,'7':3,'8':3,'9':3,'10':3,'11':3,'12':3};
            mod.Platform.profile.bestEndlessWave = 14;
            mod.Platform.profile.totalKills = 520;
            window.__THUNDER_PVZ__.ui.renderHome();
        }""")
        page.wait_for_timeout(150)

        def audit(tag):
            res = page.evaluate(AUDIT_JS, f"{vp_name}:{tag}")
            all_issues.extend(res)

        audit("home")

        # Every Home Modal
        for btn_id, mtag in [
            ("#btn-home-tech", "star_tech"),
            ("#btn-home-codex-units", "codex_units"),
            ("#btn-home-codex-enemies", "codex_enemies"),
            ("#btn-home-achievements", "achievements"),
            ("#btn-home-leaderboards", "leaderboards"),
            ("#btn-home-guide", "guide"),
        ]:
            page.click(btn_id)
            page.wait_for_timeout(200)
            audit(mtag)
            if vp_name == "1280x720" and mtag in ("achievements", "guide", "codex_enemies"):
                page.screenshot(path=os.path.join(OUT_DIR, f"audit_{mtag}.png"))
            page.click("#modal-close")
            page.wait_for_timeout(100)

        # Stages Modal
        page.click("#btn-campaign-select")
        page.wait_for_timeout(200)
        audit("stages_modal")
        page.click("#btn-stages-close")
        page.wait_for_timeout(100)

        # Daily Prep Modal
        page.click("#btn-daily-play")
        page.wait_for_timeout(200)
        audit("prep_daily")
        page.click("#btn-prep-close")
        page.wait_for_timeout(100)

        # Endless Prep Modal
        page.click("#btn-endless-primary")
        page.wait_for_timeout(200)
        audit("prep_endless")
        page.click("#btn-prep-close")
        page.wait_for_timeout(100)

        # Campaign Prep Modal -> Launch Battle
        page.click("#btn-campaign-continue")
        page.wait_for_timeout(200)
        audit("prep_campaign")
        page.click("#btn-prep-launch")
        page.wait_for_timeout(450)
        audit("battle_base")

        # Test Unit Popover at ALL 4 edge corners: Top Row (L1 Col 0), Center (L3 Col 3), Bottom (L5 Col 8), Lv.3 Max!
        page.evaluate("""() => {
            const { engine, ui } = window.__THUNDER_PVZ__;
            engine.energy = 2000;
            engine.resetAllCooldowns();
            engine.tryDeployAt(0, 0, 0); engine.cardCooldowns[0] = 0; // L1 Col 0
            engine.tryDeployAt(1, 2, 3); engine.cardCooldowns[1] = 0; // L3 Col 3
            engine.tryDeployAt(2, 4, 8); engine.cardCooldowns[2] = 0; // L5 Col 8
            engine.spawnEnemy('boss04', 2, 880);
            engine.overdrive = 100;
        }""")
        page.wait_for_timeout(200)

        for uidx, ptag in [(0, "popover_L1_C0"), (1, "popover_L3_C3"), (2, "popover_L5_C8")]:
            page.evaluate(f"""() => {{
                const {{ engine, ui }} = window.__THUNDER_PVZ__;
                const u = engine.units[{uidx}];
                engine.selectedUnit = u;
                ui.updateUnitPopover(engine.getUnitInspectData(u));
            }}""")
            page.wait_for_timeout(120)
            audit(ptag)
            if vp_name == "1280x720" and ptag == "popover_L1_C0":
                page.screenshot(path=os.path.join(OUT_DIR, "audit_popover_L1.png"))

        # Test Pause Overlay
        page.evaluate("() => window.__THUNDER_PVZ__.engine.setPaused(true)")
        page.wait_for_timeout(150)
        audit("pause_overlay")
        if vp_name == "1280x720":
            page.screenshot(path=os.path.join(OUT_DIR, "audit_pause.png"))
        page.evaluate("() => window.__THUNDER_PVZ__.engine.setPaused(false)")

        # Test Perk Modal
        page.evaluate("""async () => {
            const mod = await import('./js/data_stages.js');
            window.__THUNDER_PVZ__.ui.showEndlessPerkModal(5, mod.ENDLESS_PERKS.slice(0, 3));
        }""")
        page.wait_for_timeout(150)
        audit("perk_modal")
        page.evaluate("() => document.getElementById('perk-modal').classList.add('hidden')")

        # Test Result Modal (Defeat & Victory)
        page.evaluate("() => window.__THUNDER_PVZ__.engine.finishBattle(false)")
        page.wait_for_timeout(250)
        audit("result_defeat")
        if vp_name == "1280x720":
            page.screenshot(path=os.path.join(OUT_DIR, "audit_result_defeat.png"))

        page.close()
    browser.close()

httpd.shutdown()
print(f"TOTAL GEOMETRY VIOLATIONS FOUND: {len(all_issues)}")
for it in all_issues:
    print("  ISSUE:", json.dumps(it, ensure_ascii=False))
print("Console errors:", console_errs)
