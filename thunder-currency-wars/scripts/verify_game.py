import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
html = open(f"{ROOT}/game.html", encoding="utf-8").read()
assets = json.load(open(f"{ROOT}/scripts/assets_bundle.json", encoding="utf-8"))

# 1. Check all getElementById(...) exist as id="..." in HTML
ids_in_html = set(re.findall(r'id="([^"]+)"', html))
ids_in_js = set(re.findall(r"getElementById\(['\"]([^'\"]+)['\"]\)", html))
missing_ids = ids_in_js - ids_in_html
assert not missing_ids, f"Missing DOM IDs: {missing_ids}"
print(f"DOM IDs check PASSED ({len(ids_in_js)} referenced, all exist in HTML)")

# 2. Check all sprite/icon/bg keys referenced in data.js exist in assets
data_js = open(f"{ROOT}/src/data.js", encoding="utf-8").read()
ref_keys = set(re.findall(r"(?:sprite|icon|bg):\s*'(sp_[^']+|ic_[^']+|en_[^']+|eq_[^']+|bg_[^']+)'", data_js))
missing_assets = ref_keys - set(assets.keys())
assert not missing_assets, f"Missing asset keys: {missing_assets}"
print(f"Asset reference check PASSED ({len(ref_keys)} referenced keys verified in bundle)")

# 3. Check zero external CDN URLs (http/https in script/link/img)
ext_links = re.findall(r'(?:src|href)=["\']https?://', html)
assert not ext_links, f"External CDN detected: {ext_links}"
print("Zero external CDN check PASSED!")

# 4. Verify Qingzhou postMessage hooks present
for hook in ["QINGZHOU_SUBMIT_SCORE", "QINGZHOU_SAVE_PROGRESS", "QINGZHOU_LOAD_PROGRESS", "QINGZHOU_UNLOCK_ACHIEVEMENT"]:
    assert hook in html, f"Missing Qingzhou hook: {hook}"
print("Qingzhou SDK hooks check PASSED!")

# 5. Verify balance_config.json schema & designer values
bal = json.load(open(f"{ROOT}/config/balance_config.json", encoding="utf-8"))
for sec in ["economy", "rankScaling", "planes", "levels", "units", "synergies", "baseItems", "advItems", "encounterTiers", "stages"]:
    assert sec in bal, f"Missing section in balance_config.json: {sec}"
assert len(bal["units"]) == 18, f"Expected 18 units, got {len(bal['units'])}"
assert len(bal["stages"]) == 30, f"Expected 30 stages, got {len(bal['stages'])}"
for lv in range(1, 11):
    lv_cfg = bal["levels"][str(lv)]
    assert len(lv_cfg["shopOdds"]) == 5 and sum(lv_cfg["shopOdds"]) > 0, f"Invalid shopOdds for Lv.{lv}"
for u in bal["units"]:
    assert u["atk"] > 0 and u["hp"] > 0 and u["rate"] > 0, f"Invalid unit stats: {u['id']}"
print(f"Balance config check PASSED ({len(bal['units'])} units, {len(bal['stages'])} stages, 10 levels validated!)")
