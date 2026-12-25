import threading
import http.server
import os
from playwright.sync_api import sync_playwright

GAME_DIR = r"d:\work\lightboat-by-games\thunder-pvz"
OUT_DIR = r"C:\Users\Administrator\.gemini\antigravity\brain\fa2e0e61-5421-42d0-a5b8-65fc1aec58ec\scratch"
os.makedirs(OUT_DIR, exist_ok=True)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=GAME_DIR, **kwargs)

    def log_message(self, format, *args):
        pass


httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
port = httpd.server_address[1]
t = threading.Thread(target=httpd.serve_forever, daemon=True)
t.start()

errs = []
with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge", headless=True)
    for label, vw, vh in [("home_1530x1000", 1530, 1000), ("home_1280x720", 1280, 720), ("home_1024x640", 1024, 640)]:
        page = browser.new_page(viewport={"width": vw, "height": vh})
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        page.goto(f"http://127.0.0.1:{port}/index.html", wait_until="networkidle")
        page.wait_for_timeout(1050)
        sb = page.evaluate("() => ({sw:document.documentElement.scrollWidth, cw:document.documentElement.clientWidth, sh:document.documentElement.scrollHeight, ch:document.documentElement.clientHeight})")
        print(f"[{label}]", sb)
        assert sb["sw"] <= sb["cw"] and sb["sh"] <= sb["ch"], f"Scrollbars on {label}: {sb}"
        page.screenshot(path=os.path.join(OUT_DIR, f"v2_{label}.png"))
        page.close()
    browser.close()

httpd.shutdown()
print("Console errors:", errs)
if errs:
    raise SystemExit(1)
print("ALL 3 HOME VIEWPORTS CAPTURED CLEANLY!")
