import json
import os
import subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "src")
ASSETS_JSON = os.path.join(ROOT, "scripts/assets_bundle.json")
BALANCE_JSON = os.path.join(ROOT, "config/balance_config.json")
OUT_HTML = os.path.join(ROOT, "game.html")

html_tpl = open(os.path.join(SRC, "index.html"), "r", encoding="utf-8").read()
css = open(os.path.join(SRC, "style.css"), "r", encoding="utf-8").read()
assets_raw = open(ASSETS_JSON, "r", encoding="utf-8").read()

# Validate & minify balance_config.json
balance_obj = json.load(open(BALANCE_JSON, "r", encoding="utf-8"))
balance_raw = json.dumps(balance_obj, ensure_ascii=False, separators=(",", ":"))

js_parts = []
for fn in ["data.js", "audio.js", "platform.js", "combat.js", "game.js"]:
    js_parts.append(open(os.path.join(SRC, fn), "r", encoding="utf-8").read())
js_all = "\n\n".join(js_parts)

# Verify combined JS syntax using node --check!
check_js = os.path.join(ROOT, "scripts/_check_bundle.js")
with open(check_js, "w", encoding="utf-8") as f:
    f.write("const ASSETS = {};\nconst BALANCE_CONFIG = {};\n" + js_all)

res = subprocess.run(["node", "--check", check_js], capture_output=True, text=True)
if res.returncode != 0:
    print("JS SYNTAX ERROR:")
    print(res.stderr)
    raise SystemExit(1)
os.remove(check_js)
print("JS syntax check PASSED!")

out = html_tpl.replace("/*__CSS__*/", css)
out = out.replace("/*__ASSETS__*/", assets_raw)
out = out.replace("/*__BALANCE__*/", balance_raw)
out = out.replace("/*__JS__*/", js_all)

with open(OUT_HTML, "w", encoding="utf-8") as f:
    f.write(out)

sz_kb = os.path.getsize(OUT_HTML) / 1024
print(f"Built {OUT_HTML} successfully! Size = {sz_kb:.1f} KB ({sz_kb/1024:.2f} MB)")
