import base64
import json
import os
import subprocess
import tempfile

CLOVER = "/Users/chenjian/work/clover-classic-client/assets/resources"
OUT_PATH = "/Users/chenjian/work/lightboat-my-games/thunder-currency-wars/scripts/assets_bundle.json"

# (key, rel_path_under_resources, max_dim, out_format, quality)
ASSETS = [
    # 13 Hero Planes (top-down transparent PNG sprites for canvas & board)
    ("sp_p01", "gameUI/item/i-p-01d.png", 96, "png", None),
    ("sp_p02", "gameUI/item/i-p-02d.png", 96, "png", None),
    ("sp_p03", "gameUI/item/i-p-03d.png", 96, "png", None),
    ("sp_p04", "gameUI/item/i-p-04d.png", 96, "png", None),
    ("sp_p05", "gameUI/item/i-p-05d.png", 96, "png", None),
    ("sp_p06", "gameUI/item/i-p-06d.png", 96, "png", None),
    ("sp_p07", "gameUI/item/i-p-07d.png", 96, "png", None),
    ("sp_p08", "gameUI/item/i-p-08d.png", 96, "png", None),
    ("sp_p10", "gameUI/item/i-p-10d.png", 96, "png", None),
    ("sp_p11", "gameUI/item/i-p-11d.png", 96, "png", None),
    ("sp_p12", "gameUI/item/i-p-12d.png", 96, "png", None),
    ("sp_p13", "gameUI/item/i-p-13d.png", 96, "png", None),
    ("sp_p14", "gameUI/item/i-p-14d.png", 96, "png", None),

    # 5 Legendary Mars Mechas (transparent PNG sprites)
    ("sp_m02", "gameUI/item/i-mars-02d.png", 124, "png", None),
    ("sp_m03", "gameUI/item/i-mars-03d.png", 124, "png", None),
    ("sp_m04", "gameUI/item/i-e-1007d.png", 136, "png", None),
    ("sp_m06", "gameUI/item/i-e-1009d.png", 136, "png", None),
    ("sp_m08", "gameUI/item/i-e-1011d.png", 136, "png", None),

    # 18 Shop Portraits (square JPG icons)
    ("ic_p01", "gameUI/item/p-01d.jpg", 76, "jpeg", "72"),
    ("ic_p02", "gameUI/item/p-02d.jpg", 76, "jpeg", "72"),
    ("ic_p03", "gameUI/item/p-03d.jpg", 76, "jpeg", "72"),
    ("ic_p04", "gameUI/item/p-04d.jpg", 76, "jpeg", "72"),
    ("ic_p05", "gameUI/item/p-05d.jpg", 76, "jpeg", "72"),
    ("ic_p06", "gameUI/item/p-06d.jpg", 76, "jpeg", "72"),
    ("ic_p07", "gameUI/item/p-07d.jpg", 76, "jpeg", "72"),
    ("ic_p08", "gameUI/item/p-08d.jpg", 76, "jpeg", "72"),
    ("ic_p10", "gameUI/item/p-10d.jpg", 76, "jpeg", "72"),
    ("ic_p11", "gameUI/item/p-11d.jpg", 76, "jpeg", "72"),
    ("ic_p12", "gameUI/item/p-12d.jpg", 76, "jpeg", "72"),
    ("ic_p13", "gameUI/item/p-13d.jpg", 76, "jpeg", "72"),
    ("ic_p14", "gameUI/item/p-14d.jpg", 76, "jpeg", "72"),
    ("ic_m02", "gameUI/item/mars-02d.jpg", 84, "jpeg", "75"),
    ("ic_m03", "gameUI/item/mars-03d.jpg", 84, "jpeg", "75"),
    ("ic_m04", "gameUI/item/mars-04d.jpg", 84, "jpeg", "75"),
    ("ic_m06", "gameUI/item/mars-06d.jpg", 84, "jpeg", "75"),
    ("ic_m08", "gameUI/item/mars-08d.jpg", 84, "jpeg", "75"),

    # 5 Visually Verified Clean Single-Sprite Enemy / Boss Warships
    ("en_01", "enemy/a-01.png", 104, "png", None),
    ("en_05", "enemy/a-05.png", 116, "png", None),
    ("en_08", "enemy/a-08.png", 128, "png", None),
    ("en_09", "enemy/a-09.png", 136, "png", None),
    ("en_10", "enemy/a-10.png", 160, "png", None),

    # 6 Base Gear Components (Clover armor/weapon/wingman icons)
    ("eq_atk", "gameUI/item/m-01d.jpg", 64, "jpeg", "72"),
    ("eq_spd", "gameUI/item/w-01d.jpg", 64, "jpeg", "72"),
    ("eq_def", "gameUI/item/a-01d.jpg", 64, "jpeg", "72"),
    ("eq_eng", "gameUI/item/a-04d.jpg", 64, "jpeg", "72"),
    ("eq_crt", "gameUI/item/m-04d.jpg", 64, "jpeg", "72"),
    ("eq_eco", "gameUI/item/w-05d.jpg", 64, "jpeg", "72"),

    # 9 Advanced Mars Synthesized Gear Icons
    ("eq_adv_grav", "gameUI/item/mars-w-02d.jpg", 68, "jpeg", "75"),
    ("eq_adv_beam", "gameUI/item/mars-m-02d.jpg", 68, "jpeg", "75"),
    ("eq_adv_fort", "gameUI/item/mars-m-01d.jpg", 68, "jpeg", "75"),
    ("eq_adv_over", "gameUI/item/mars-w-03d.jpg", 68, "jpeg", "75"),
    ("eq_adv_volt", "gameUI/item/mars-w-06d.jpg", 68, "jpeg", "75"),
    ("eq_adv_mint", "gameUI/item/mars-w-05d.jpg", 68, "jpeg", "75"),
    ("eq_adv_soul", "gameUI/item/mars-a-01d.jpg", 68, "jpeg", "75"),
    ("eq_adv_moon", "gameUI/item/mars-a-02d.jpg", 68, "jpeg", "75"),
    ("eq_adv_omni", "gameUI/item/mars-a-05d.jpg", 68, "jpeg", "75"),

    # 3 Space Plane Backgrounds
    ("bg_1", "map/bg_hei_0.jpg", 560, "jpeg", "62"),
    ("bg_2", "map/map-blackhole.jpg", 560, "jpeg", "62"),
    ("bg_3", "map/map-morgan-bg01.jpg", 560, "jpeg", "62"),
]

bundle = {}
total_raw = 0
with tempfile.TemporaryDirectory() as tmpdir:
    for key, rel, max_dim, fmt, qual in ASSETS:
        src = os.path.join(CLOVER, rel)
        if not os.path.exists(src):
            raise FileNotFoundError(f"Missing asset: {src}")
        ext = "jpg" if fmt == "jpeg" else "png"
        dst = os.path.join(tmpdir, f"{key}.{ext}")
        cmd = ["sips", "-Z", str(max_dim), "-s", "format", fmt]
        if qual is not None:
            cmd += ["-s", "formatOptions", str(qual)]
        cmd += [src, "--out", dst]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        raw = open(dst, "rb").read()
        total_raw += len(raw)
        mime = "image/jpeg" if fmt == "jpeg" else "image/png"
        bundle[key] = f"data:{mime};base64," + base64.b64encode(raw).decode("ascii")

os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
with open(OUT_PATH, "w", encoding="utf-8") as f:
    json.dump(bundle, f, separators=(",", ":"))

bundle_size = os.path.getsize(OUT_PATH)
print(f"Packed {len(bundle)} assets! Raw={total_raw/1024:.1f}KB, Base64 JSON={bundle_size/1024:.1f}KB")
