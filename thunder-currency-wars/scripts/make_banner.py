import base64
import os
import subprocess
import tempfile

CLOVER = "/Users/chenjian/work/clover-classic-client/assets/resources"
ROOT = "/Users/chenjian/work/lightboat-my-games/thunder-currency-wars"
OUT_SVG = os.path.join(ROOT, "assets/banner.svg")

os.makedirs(os.path.dirname(OUT_SVG), exist_ok=True)

def pack_img(rel_path, max_dim, fmt, qual=None):
    src = os.path.join(CLOVER, rel_path)
    with tempfile.TemporaryDirectory() as td:
        ext = "jpg" if fmt == "jpeg" else "png"
        dst = os.path.join(td, f"img.{ext}")
        cmd = ["sips", "-Z", str(max_dim), "-s", "format", fmt]
        if qual is not None:
            cmd += ["-s", "formatOptions", str(qual)]
        cmd += [src, "--out", dst]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        raw = open(dst, "rb").read()
        mime = "image/jpeg" if fmt == "jpeg" else "image/png"
        return f"data:{mime};base64," + base64.b64encode(raw).decode("ascii")

# Keep total SVG ultra-crisp & lightweight (~140KB total!)
bg_uri = pack_img("map/map-morgan-bg01.jpg", 420, "jpeg", "52")
m_free = pack_img("gameUI/item/i-mars-02d.png", 260, "png")
m_night = pack_img("gameUI/item/i-mars-03d.png", 210, "png")
m_fire = pack_img("gameUI/item/i-e-1009d.png", 220, "png")
m_boss = pack_img("enemy/a-10.png", 170, "png")

svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0d101b"/>
      <stop offset="55%" stop-color="#151829"/>
      <stop offset="100%" stop-color="#1e1530"/>
    </linearGradient>
    <radialGradient id="glowPurple" cx="72%" cy="46%" r="48%">
      <stop offset="0%" stop-color="#b7a7ff" stop-opacity="0.34"/>
      <stop offset="55%" stop-color="#7c5cff" stop-opacity="0.12"/>
      <stop offset="100%" stop-color="#11131c" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glowGold" cx="78%" cy="54%" r="36%">
      <stop offset="0%" stop-color="#ffe08a" stop-opacity="0.34"/>
      <stop offset="60%" stop-color="#f59e0b" stop-opacity="0.08"/>
      <stop offset="100%" stop-color="#11131c" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="leftVignette" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#0d0f18" stop-opacity="0.94"/>
      <stop offset="52%" stop-color="#11131c" stop-opacity="0.80"/>
      <stop offset="78%" stop-color="#11131c" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#11131c" stop-opacity="0.35"/>
    </linearGradient>
    <linearGradient id="titleGold" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="38%" stop-color="#ffe08a"/>
      <stop offset="78%" stop-color="#f5b942"/>
      <stop offset="100%" stop-color="#b7a7ff"/>
    </linearGradient>
    <linearGradient id="subPurple" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#d4c8ff"/>
      <stop offset="50%" stop-color="#ffe08a"/>
      <stop offset="100%" stop-color="#5ce1ff"/>
    </linearGradient>
    <linearGradient id="laserCyan" x1="0%" y1="100%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#5ce1ff" stop-opacity="0"/>
      <stop offset="50%" stop-color="#5ce1ff" stop-opacity="0.9"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="laserGold" x1="0%" y1="100%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#ffe08a" stop-opacity="0"/>
      <stop offset="50%" stop-color="#ffe08a" stop-opacity="0.95"/>
      <stop offset="100%" stop-color="#ff6b81" stop-opacity="0"/>
    </linearGradient>
    <filter id="softGlow" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="8" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <filter id="textShadow" x="-10%" y="-10%" width="130%" height="130%">
      <feDropShadow dx="0" dy="6" stdDeviation="10" flood-color="#000000" flood-opacity="0.82"/>
    </filter>
    <pattern id="hexGrid" width="44" height="38" patternUnits="userSpaceOnUse">
      <path d="M22 0 L44 11 L44 27 L22 38 L0 27 L0 11 Z" fill="none" stroke="#b7a7ff" stroke-opacity="0.06" stroke-width="1"/>
    </pattern>
  </defs>

  <!-- Base Dark Arcade Backdrop + Authentic Clover Crimson Space Map -->
  <rect width="1200" height="630" fill="url(#bgGrad)"/>
  <image href="{bg_uri}" x="240" y="-80" width="980" height="820" preserveAspectRatio="xMidYMid slice" opacity="0.58"/>
  <rect width="1200" height="630" fill="url(#hexGrid)"/>
  <rect width="1200" height="630" fill="url(#leftVignette)"/>
  <rect width="1200" height="630" fill="url(#glowPurple)"/>
  <rect width="1200" height="630" fill="url(#glowGold)"/>

  <!-- Holographic Tactical Rings Behind Mechas -->
  <g transform="translate(885, 320)" opacity="0.55">
    <circle r="245" fill="none" stroke="#b7a7ff" stroke-width="1.5" stroke-dasharray="14 10"/>
    <circle r="205" fill="none" stroke="#ffe08a" stroke-width="2" stroke-dasharray="60 18 12 18" opacity="0.72"/>
    <circle r="158" fill="none" stroke="#5ce1ff" stroke-width="1.2" opacity="0.45"/>
  </g>

  <!-- Boss Dreadnought Looming Top-Right -->
  <g opacity="0.46">
    <image href="{m_boss}" x="975" y="18" width="185" height="145" preserveAspectRatio="xMidYMid meet"/>
  </g>

  <!-- Diagonal Neon Bullet-Hell Streaks -->
  <g filter="url(#softGlow)" opacity="0.85">
    <line x1="600" y1="590" x2="1080" y2="120" stroke="url(#laserCyan)" stroke-width="4"/>
    <line x1="650" y1="610" x2="1150" y2="175" stroke="url(#laserGold)" stroke-width="3.5"/>
    <line x1="560" y1="500" x2="980" y2="65" stroke="url(#laserCyan)" stroke-width="2.2"/>
    <line x1="740" y1="620" x2="1190" y2="255" stroke="url(#laserGold)" stroke-width="2.8"/>
  </g>

  <!-- Authentic Clover Classic Legendary Mars Mecha Trio -->
  <!-- Left Wing: 暗夜神锋 -->
  <image href="{m_night}" x="605" y="145" width="235" height="310" preserveAspectRatio="xMidYMid meet" opacity="0.93"/>
  <!-- Right Wing: 永烬荒炎 -->
  <image href="{m_fire}" x="915" y="135" width="270" height="330" preserveAspectRatio="xMidYMid meet" opacity="0.95"/>
  <!-- Center Hero: 自由悍将 -->
  <image href="{m_free}" x="715" y="92" width="335" height="445" preserveAspectRatio="xMidYMid meet" filter="url(#textShadow)"/>

  <!-- Floating Star-Coins & Spark Particles -->
  <g filter="url(#softGlow)">
    <circle cx="655" cy="112" r="14" fill="#ffe08a" stroke="#fff3c4" stroke-width="2"/>
    <text x="655" y="117" text-anchor="middle" font-size="14" font-weight="900" fill="#11131c" font-family="PingFang SC, Microsoft YaHei, sans-serif">币</text>
    <circle cx="1120" cy="495" r="17" fill="#ffe08a" stroke="#fff3c4" stroke-width="2.5"/>
    <text x="1120" y="501" text-anchor="middle" font-size="16" font-weight="900" fill="#11131c" font-family="PingFang SC, Microsoft YaHei, sans-serif">币</text>
    <circle cx="615" cy="520" r="11" fill="#5ce1ff"/>
    <circle cx="1075" cy="118" r="6" fill="#ffe08a"/>
    <circle cx="725" cy="82" r="5" fill="#b7a7ff"/>
    <circle cx="965" cy="548" r="7" fill="#fb7185"/>
    <circle cx="810" cy="570" r="4.5" fill="#4ade80"/>
  </g>

  <!-- LEFT HERO BRANDING & TYPOGRAPHY -->
  <!-- Top Tag Pill -->
  <g transform="translate(54, 62)">
    <rect width="388" height="36" rx="18" fill="#1a1d29" fill-opacity="0.92" stroke="#b7a7ff" stroke-opacity="0.65" stroke-width="1.5"/>
    <circle cx="22" cy="18" r="5" fill="#ffe08a"/>
    <text x="38" y="23" font-size="15.5" font-weight="800" fill="#d4c8ff" letter-spacing="1.2" font-family="PingFang SC, Microsoft YaHei, sans-serif">雷霆战机 × 星铁货币战争 · 融合策略弹幕</text>
  </g>

  <!-- Main Title -->
  <g filter="url(#textShadow)">
    <text x="52" y="205" font-size="82" font-weight="900" fill="url(#titleGold)" letter-spacing="3" font-family="PingFang SC, Microsoft YaHei, sans-serif">雷霆货币战争</text>
    <text x="56" y="284" font-size="52" font-weight="900" fill="url(#subPurple)" letter-spacing="6" font-family="PingFang SC, Microsoft YaHei, sans-serif">星海造物主</text>
  </g>

  <!-- Accent Divider -->
  <rect x="56" y="308" width="140" height="4" rx="2" fill="#ffe08a"/>
  <rect x="204" y="308" width="210" height="4" rx="2" fill="#b7a7ff" opacity="0.55"/>

  <!-- Subtitle -->
  <text x="56" y="352" font-size="20" font-weight="700" fill="#dbe2ff" font-family="PingFang SC, Microsoft YaHei, sans-serif">囤币吃息 · 三合一升星 · 战神合体 · 9:16 竖版弹幕激战</text>

  <!-- 3 Feature Cards -->
  <g transform="translate(56, 384)">
    <rect width="510" height="44" rx="10" fill="#1a1d29" fill-opacity="0.88" stroke="#ffe08a" stroke-opacity="0.45" stroke-width="1.2"/>
    <text x="16" y="28" font-size="16" font-weight="800" fill="#ffe08a" font-family="PingFang SC, Microsoft YaHei, sans-serif">⚡ 满编10舰(4前台+6后台) · 一键直购升星 · 装备二合一</text>
  </g>
  <g transform="translate(56, 440)">
    <rect width="510" height="44" rx="10" fill="#1a1d29" fill-opacity="0.88" stroke="#b7a7ff" stroke-opacity="0.45" stroke-width="1.2"/>
    <text x="16" y="28" font-size="16" font-weight="800" fill="#d4c8ff" font-family="PingFang SC, Microsoft YaHei, sans-serif">🌌 三大位面30关 · 奖励关 / 打包补给 / 三档遭遇 / 多管血首领</text>
  </g>

  <!-- Bottom Rank Crest -->
  <g transform="translate(56, 512)">
    <rect width="276" height="54" rx="12" fill="url(#bgGrad)" stroke="#ffe08a" stroke-width="1.8"/>
    <text x="18" y="24" font-size="12" font-weight="700" fill="#939bb8" font-family="PingFang SC, Microsoft YaHei, sans-serif">全服段位天梯 · 战败永不掉段</text>
    <text x="18" y="45" font-size="18" font-weight="900" fill="#ffe08a" font-family="PingFang SC, Microsoft YaHei, sans-serif">🏆 冲刺 A8 财富造物主</text>
  </g>
  <g transform="translate(348, 512)">
    <rect width="218" height="54" rx="12" fill="#1a1d29" fill-opacity="0.92" stroke="#4ade80" stroke-opacity="0.65" stroke-width="1.5"/>
    <text x="16" y="24" font-size="12" font-weight="700" fill="#939bb8" font-family="PingFang SC, Microsoft YaHei, sans-serif">云端存档 · 20项专属成就</text>
    <text x="16" y="45" font-size="17" font-weight="900" fill="#86efac" font-family="PingFang SC, Microsoft YaHei, sans-serif">📘 内置阵容与装备攻略</text>
  </g>

  <!-- Sleek Outer Arcade Frame Border -->
  <rect x="8" y="8" width="1184" height="614" rx="18" fill="none" stroke="#b7a7ff" stroke-opacity="0.32" stroke-width="2"/>
  <path d="M26 8 L110 8 M1090 8 L1174 8 M26 622 L110 622 M1090 622 L1174 622" stroke="#ffe08a" stroke-width="3" stroke-linecap="round"/>
</svg>
'''

with open(OUT_SVG, "w", encoding="utf-8") as f:
    f.write(svg)

sz = os.path.getsize(OUT_SVG)
b64_sz = len(base64.b64encode(svg.encode("utf-8")))
print(f"Generated {OUT_SVG}! Raw SVG = {sz/1024:.1f} KB, Base64 data URI = {b64_sz/1024:.1f} KB")
