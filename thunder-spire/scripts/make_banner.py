import base64
import io
import os
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PILOTS_DIR = os.path.join(ROOT, "assets", "pilots")
OUT = os.path.join(ROOT, "banner.svg")

def b64_thumb(path, max_sz=(190, 175)):
    with Image.open(path) as im:
        im = im.convert("RGBA")
        im.thumbnail(max_sz, Image.Resampling.LANCZOS)
        # Quantize to 256-color RGBA palette for super compact lossless-looking cover
        q = im.quantize(colors=256, method=Image.Quantize.FASTOCTREE)
        buf = io.BytesIO()
        q.save(buf, format="PNG", optimize=True)
        return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")

p_roy = b64_thumb(os.path.join(PILOTS_DIR, "pilot_0.png"))
p_lia = b64_thumb(os.path.join(PILOTS_DIR, "pilot_1.png"))
p_nat = b64_thumb(os.path.join(PILOTS_DIR, "pilot_17.png"))
p_lj  = b64_thumb(os.path.join(PILOTS_DIR, "pilot_41.png"))

svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" width="960" height="540">
  <defs>
    <radialGradient id="bg" cx="50%" cy="35%" r="75%">
      <stop offset="0%" stop-color="#2c2459"/>
      <stop offset="55%" stop-color="#151829"/>
      <stop offset="100%" stop-color="#0b0d15"/>
    </radialGradient>
    <linearGradient id="gold" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="45%" stop-color="#b7a7ff"/>
      <stop offset="100%" stop-color="#ffe08a"/>
    </linearGradient>
    <linearGradient id="card1" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#352a5c"/>
      <stop offset="100%" stop-color="#171a26"/>
    </linearGradient>
    <filter id="glow"><feGaussianBlur stdDeviation="3.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <rect width="960" height="540" fill="url(#bg)"/>
  <g opacity="0.24" stroke="#b7a7ff" fill="none">
    <polygon points="480,22 580,520 380,520" stroke-width="2"/>
    <circle cx="480" cy="225" r="190" stroke-dasharray="8 8" stroke-width="1.5"/>
    <circle cx="480" cy="225" r="270" stroke-dasharray="4 10" stroke-width="1"/>
  </g>
  <g fill="#ffe08a" opacity="0.78">
    <circle cx="90" cy="70" r="2"/><circle cx="170" cy="140" r="1.5"/><circle cx="850" cy="95" r="2.2"/>
    <circle cx="770" cy="55" r="1.6"/><circle cx="290" cy="52" r="2"/><circle cx="660" cy="110" r="1.8"/>
    <circle cx="130" cy="280" r="1.5"/><circle cx="880" cy="240" r="1.8"/>
  </g>
  <image href="{p_lia}" x="18"  y="116" width="248" height="226" opacity="0.92"/>
  <image href="{p_nat}" x="694" y="116" width="248" height="226" opacity="0.92"/>
  <image href="{p_roy}" x="188" y="68"  width="288" height="266"/>
  <image href="{p_lj}"  x="484" y="68"  width="288" height="266"/>
  <g transform="translate(82,344) rotate(-10)">
    <rect width="96" height="128" rx="10" fill="url(#card1)" stroke="#ff6b6b" stroke-width="2.5"/>
    <circle cx="14" cy="14" r="12" fill="#ffe08a"/><text x="14" y="19" text-anchor="middle" font-size="13" font-weight="900" fill="#111">1</text>
    <text x="48" y="68" text-anchor="middle" font-size="30">⚔</text>
    <text x="48" y="102" text-anchor="middle" font-size="12" font-weight="800" fill="#fff">希望觉醒+</text>
  </g>
  <g transform="translate(782,330) rotate(10)">
    <rect width="96" height="128" rx="10" fill="url(#card1)" stroke="#c084fc" stroke-width="2.5"/>
    <circle cx="14" cy="14" r="12" fill="#ffe08a"/><text x="14" y="19" text-anchor="middle" font-size="13" font-weight="900" fill="#111">1</text>
    <text x="48" y="68" text-anchor="middle" font-size="30">🌌</text>
    <text x="48" y="102" text-anchor="middle" font-size="11" font-weight="800" fill="#ffe08a">黑暗森林咒语</text>
  </g>
  <rect x="0" y="346" width="960" height="194" fill="#11131c" opacity="0.72"/>
  <rect x="192" y="362" width="576" height="146" rx="18" fill="#141724" fill-opacity="0.94" stroke="#b7a7ff" stroke-opacity="0.58" stroke-width="2"/>
  <text x="480" y="420" text-anchor="middle" font-family="Microsoft YaHei, PingFang SC, sans-serif" font-size="44" font-weight="900" fill="url(#gold)" filter="url(#glow)">雷霆尖塔：星海驾驶员</text>
  <text x="480" y="456" text-anchor="middle" font-family="Microsoft YaHei, PingFang SC, sans-serif" font-size="18" font-weight="700" fill="#d8dcff">14位雷霆全员驾驶员 × 杀戮尖塔深度策略构筑</text>
  <text x="480" y="488" text-anchor="middle" font-family="Microsoft YaHei, PingFang SC, sans-serif" font-size="14" font-weight="700" fill="#ffe08a">铁壁轰炸 · 幽影潜行 · 星核矩阵 · 观测神谕 ｜ 三幕30层 + 无尽星渊</text>
</svg>'''

with open(OUT, "w", encoding="utf-8") as f:
    f.write(svg)
print(f"Generated cover {OUT}: {len(svg):,} bytes ({len(svg)/1024:.1f} KB)")
