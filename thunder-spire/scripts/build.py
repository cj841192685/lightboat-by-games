import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "src")
OUT = os.path.join(ROOT, "game.html")

JS_ORDER = [
    "audio.js",
    "platform.js",
    "data_pilots_relics.js",
    "data_hextech.js",
    "data_cards.js",
    "data_enemies.js",
    "data_events.js",
    "engine.js",
    "ui.js",
]

tpl = open(os.path.join(SRC, "index.html"), "r", encoding="utf-8").read()
css = open(os.path.join(SRC, "style.css"), "r", encoding="utf-8").read()
js_parts = []
for fn in JS_ORDER:
    code = open(os.path.join(SRC, fn), "r", encoding="utf-8").read()
    js_parts.append(f"// ===== {fn} =====\n{code}")

bundle_js = "\n\n".join(js_parts)
html = tpl.replace("/*__INLINE_CSS__*/", css).replace("/*__INLINE_JS__*/", bundle_js)

with open(OUT, "w", encoding="utf-8") as f:
    f.write(html)

print(f"Built {OUT}: {len(html):,} bytes ({len(html)/1024:.1f} KB)")
