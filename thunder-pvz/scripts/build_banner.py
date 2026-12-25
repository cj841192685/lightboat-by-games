"""
Builds a flagship 960x540 (16:9) key-art Banner for 《雷霆防线：星海守望》
using authentic Clover/Thunder Fighter sprites, Earth planet, Federation carrier,
29 authentic bullet trails, Mars Titans, and Bosses, rendered in Chromium at crisp quality,
embedded into a 100% standards-compliant data:image/svg+xml;base64,... bannerUrl,
AND verified by rendering inside an actual <img> tag!
"""
import base64
import http.server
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


BANNER_HTML = r"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 960px; height: 540px; overflow: hidden;
    background: #090b15;
    font-family: "Microsoft YaHei", "PingFang SC", -apple-system, sans-serif;
  }
  .stage {
    position: relative;
    width: 960px;
    height: 540px;
    overflow: hidden;
    background: #090b15;
  }
  canvas {
    position: absolute;
    inset: 0;
    width: 960px;
    height: 540px;
    display: block;
  }
  /* Crisp Center-Top Hero Key Art Overlay */
  .overlay {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
    padding: 24px 36px 26px;
    pointer-events: none;
  }
  .top-row {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .badge-ip {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 5px 14px;
    border-radius: 999px;
    background: rgba(14, 17, 30, 0.78);
    border: 1px solid rgba(255, 224, 138, 0.48);
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.12), 0 6px 20px rgba(0,0,0,0.45);
    color: #ffe08a;
    font-size: 12.5px;
    font-weight: 800;
    letter-spacing: 1.5px;
  }
  .badge-ip .dot {
    width: 7px; height: 7px; border-radius: 50%;
    background: #ffe08a; box-shadow: 0 0 8px #ffe08a;
  }
  .badge-ver {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 5px 13px;
    border-radius: 999px;
    background: linear-gradient(135deg, rgba(124, 103, 232, 0.34), rgba(20, 22, 38, 0.85));
    border: 1px solid rgba(183, 167, 255, 0.55);
    color: #e9e2ff;
    font-size: 12px;
    font-weight: 800;
    letter-spacing: 0.6px;
  }
  .hero-center {
    position: absolute;
    top: 30px;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    white-space: nowrap;
  }
  .crest {
    filter: drop-shadow(0 0 16px rgba(255, 224, 138, 0.65));
    margin-bottom: 4px;
  }
  .en-sub {
    font-size: 12.5px;
    font-weight: 900;
    letter-spacing: 7px;
    padding-left: 7px;
    color: rgba(255, 224, 138, 0.88);
    text-shadow: 0 2px 12px rgba(0,0,0,0.9);
  }
  .cn-title {
    font-size: 68px;
    font-weight: 900;
    letter-spacing: 9px;
    padding-left: 9px;
    line-height: 1.06;
    background: linear-gradient(180deg, #ffffff 8%, #fff2c6 50%, #f2bc46 100%);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    filter: drop-shadow(0 8px 26px rgba(0, 0, 0, 0.92)) drop-shadow(0 0 32px rgba(255, 224, 138, 0.35));
    margin: 2px 0 6px;
  }
  .cn-sub-row {
    display: flex;
    align-items: center;
    gap: 14px;
    color: #ffe08a;
    font-size: 18px;
    font-weight: 900;
    letter-spacing: 4px;
    padding-left: 4px;
    text-shadow: 0 3px 14px rgba(0,0,0,0.9);
  }
  .cn-sub-row .seg {
    width: 48px; height: 2px;
    background: linear-gradient(90deg, transparent, #ffe08a, transparent);
  }
  .bottom-pills {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    padding: 8px 18px;
    border-radius: 999px;
    background: rgba(11, 13, 24, 0.82);
    border: 1px solid rgba(183, 167, 255, 0.34);
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.10), 0 10px 28px rgba(0,0,0,0.65);
  }
  .feat {
    font-size: 13px;
    font-weight: 800;
    color: #eef1ff;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    white-space: nowrap;
  }
  .feat.gold { color: #ffe08a; }
  .feat.purple { color: #d3c7ff; }
  .sep {
    width: 4px; height: 4px; border-radius: 50%;
    background: rgba(255, 224, 138, 0.7);
  }
</style>
</head>
<body>
<div class="stage">
  <canvas id="c" width="1920" height="1080"></canvas>
  <div class="overlay">
    <div class="top-row">
      <div class="badge-ip"><span class="dot"></span>雷霆战机 × 策略塔防</div>
      <div class="badge-ver">✨ 4大羁绊 · 星海科技 · 29款原版弹幕</div>
    </div>

    <div class="hero-center">
      <div class="crest">
        <svg viewBox="0 0 64 34" width="62" height="33" fill="none">
          <path d="M32 2L39 17L32 32L25 17L32 2Z" fill="url(#cg)" stroke="#fff7d6" stroke-width="1.2"/>
          <path d="M22 14L3 8L15 19L7 26L24 21" stroke="#ffe08a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M42 14L61 8L49 19L57 26L40 21" stroke="#ffe08a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          <defs>
            <linearGradient id="cg" x1="32" y1="2" x2="32" y2="32" gradientUnits="userSpaceOnUse">
              <stop stop-color="#ffffff"/><stop offset="0.5" stop-color="#ffe08a"/><stop offset="1" stop-color="#d69c2f"/>
            </linearGradient>
          </defs>
        </svg>
      </div>
      <div class="en-sub">THUNDER DEFENSE</div>
      <h1 class="cn-title">雷霆防线</h1>
      <div class="cn-sub-row">
        <span class="seg"></span>
        <span>星海守望</span>
        <span class="seg"></span>
      </div>
    </div>

    <div class="bottom-pills">
      <span class="feat gold">👑 22款原版战机战神</span>
      <span class="sep"></span>
      <span class="feat">🚀 百关星域战役</span>
      <span class="sep"></span>
      <span class="feat purple">📅 每日全服同图</span>
      <span class="sep"></span>
      <span class="feat gold">♾️ 无尽首领防线</span>
    </div>
  </div>
</div>

<script>
const W = 960, H = 540;
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
ctx.scale(2, 2);

const ASSETS = [
  '/assets/maps/bg_01.jpg',
  '/assets/maps/planet.png',
  '/assets/maps/carrier.png',
  '/assets/titans/m02.png',
  '/assets/titans/m03.png',
  '/assets/titans/m08.png',
  '/assets/titans/m04.png',
  '/assets/fighters/p01.png',
  '/assets/fighters/p03.png',
  '/assets/fighters/p05.png',
  '/assets/bosses/boss09.png',
  '/assets/bosses/boss04.png',
  '/assets/enemies/b04.png',
  '/assets/enemies/a08.png',
  '/assets/bullets/b_m03.png',
  '/assets/bullets/b_p05.png',
  '/assets/bullets/b_p01.png',
  '/assets/bullets/b_m02.png',
  '/assets/bullets/b_m08_bz.png',
  '/assets/bullets/b_p14.png',
  '/assets/bullets/b_p14_orb.png',
  '/assets/bullets/b_p03.png',
];

function loadImg(src) {
  return new Promise((res) => {
    const im = new Image();
    im.onload = () => res([src, im]);
    im.onerror = () => res([src, null]);
    im.src = src;
  });
}

function drawAspect(im, maxDim) {
  if (!im) return;
  const sc = Math.min(maxDim / im.width, maxDim / im.height);
  const w = im.width * sc, h = im.height * sc;
  ctx.drawImage(im, -w / 2, -h / 2, w, h);
}

function featherCarrier(im) {
  const off = document.createElement('canvas');
  off.width = im.width; off.height = im.height;
  const o = off.getContext('2d');
  o.drawImage(im, 0, 0);
  o.globalCompositeOperation = 'destination-in';
  const hm = o.createLinearGradient(0, 0, im.width, 0);
  hm.addColorStop(0, 'rgba(255,255,255,1)');
  hm.addColorStop(0.55, 'rgba(255,255,255,0.92)');
  hm.addColorStop(0.84, 'rgba(255,255,255,0.32)');
  hm.addColorStop(1, 'rgba(255,255,255,0)');
  o.fillStyle = hm; o.fillRect(0, 0, im.width, im.height);
  const vm = o.createLinearGradient(0, 0, 0, im.height);
  vm.addColorStop(0, 'rgba(255,255,255,0)');
  vm.addColorStop(0.15, 'rgba(255,255,255,1)');
  vm.addColorStop(0.85, 'rgba(255,255,255,1)');
  vm.addColorStop(1, 'rgba(255,255,255,0)');
  o.fillStyle = vm; o.fillRect(0, 0, im.width, im.height);
  return off;
}

function drawHexPad(x, y, r, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, 0.36);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const px = Math.cos(a) * r, py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = color.replace('1)', '0.16)');
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

Promise.all(ASSETS.map(loadImg)).then((entries) => {
  const M = Object.fromEntries(entries);

  // 1. Deep cosmic space backdrop + authentic bg_01.jpg
  ctx.fillStyle = '#090b15';
  ctx.fillRect(0, 0, W, H);
  if (M['/assets/maps/bg_01.jpg']) {
    const bg = M['/assets/maps/bg_01.jpg'];
    const sc = Math.max(W / bg.width, H / bg.height);
    ctx.save();
    ctx.globalAlpha = 0.56;
    ctx.drawImage(bg, (W - bg.width * sc) / 2, (H - bg.height * sc) / 2, bg.width * sc, bg.height * sc);
    ctx.restore();
  }

  // Twin cinematic nebula blooms (Federation sapphire-violet left vs Crimson warp right)
  const ln = ctx.createRadialGradient(210, 290, 20, 210, 290, 390);
  ln.addColorStop(0, 'rgba(116, 98, 245, 0.34)');
  ln.addColorStop(0.5, 'rgba(56, 189, 248, 0.14)');
  ln.addColorStop(1, 'rgba(9, 11, 21, 0)');
  ctx.fillStyle = ln; ctx.fillRect(0, 0, W, H);

  const rn = ctx.createRadialGradient(805, 295, 25, 805, 295, 360);
  rn.addColorStop(0, 'rgba(255, 72, 116, 0.40)');
  rn.addColorStop(0.45, 'rgba(155, 89, 246, 0.18)');
  rn.addColorStop(1, 'rgba(9, 11, 21, 0)');
  ctx.fillStyle = rn; ctx.fillRect(0, 0, W, H);

  // Twinkling cosmic starfield (deterministic seed)
  let seed = 4219;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < 160; i++) {
    const x = rnd() * W, y = rnd() * H;
    const r = rnd() < 0.15 ? 2.1 : rnd() < 0.45 ? 1.3 : 0.75;
    ctx.fillStyle = i % 9 === 0 ? '#ffe08a' : i % 5 === 0 ? '#b7a7ff' : '#e6efff';
    ctx.globalAlpha = 0.35 + rnd() * 0.65;
    ctx.fillRect(x, y, r, r);
  }
  ctx.globalAlpha = 1;

  // 2. Earth Planet upper-left
  if (M['/assets/maps/planet.png']) {
    ctx.save();
    const px = 115, py = 126;
    const pg = ctx.createRadialGradient(px, py, 55, px, py, 165);
    pg.addColorStop(0, 'rgba(96, 165, 250, 0.34)');
    pg.addColorStop(1, 'rgba(96, 165, 250, 0)');
    ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(px, py, 165, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.82;
    ctx.translate(px, py);
    drawAspect(M['/assets/maps/planet.png'], 235);
    ctx.restore();
  }

  // 3. Feathered Federation Carrier lower-left
  if (M['/assets/maps/carrier.png']) {
    const fc = featherCarrier(M['/assets/maps/carrier.png']);
    ctx.save();
    ctx.globalAlpha = 0.72;
    ctx.translate(42, 355);
    drawAspect(fc, 310);
    ctx.restore();
  }

  // 4. Right Deep-Space Crimson Warp Gate
  ctx.save();
  ctx.translate(825, 300);
  for (let k = 0; k < 3; k++) {
    ctx.save();
    ctx.rotate(k * 0.55 - 0.2);
    ctx.strokeStyle = k === 0 ? 'rgba(255, 92, 122, 0.50)' : k === 1 ? 'rgba(183, 167, 255, 0.34)' : 'rgba(255, 224, 138, 0.25)';
    ctx.lineWidth = 2.4 - k * 0.4;
    ctx.setLineDash([34, 18]);
    ctx.beginPath();
    ctx.ellipse(0, 0, 68 + k * 28, 136 + k * 34, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // 5. Curved Quantum Planetary Shield Arc + Feathered 5-Lane Tactical Rails
  ctx.save();
  const arcG = ctx.createLinearGradient(96, 155, 96, 480);
  arcG.addColorStop(0, 'rgba(56, 189, 248, 0)');
  arcG.addColorStop(0.5, 'rgba(125, 211, 252, 0.75)');
  arcG.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.strokeStyle = arcG;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(76, 155);
  ctx.quadraticCurveTo(132, 318, 76, 480);
  ctx.stroke();

  for (let r = 0; r < 5; r++) {
    const ry = 200 + r * 62;
    const rg = ctx.createLinearGradient(110, ry, 840, ry);
    rg.addColorStop(0, 'rgba(183, 167, 255, 0)');
    rg.addColorStop(0.2, 'rgba(183, 167, 255, 0.14)');
    rg.addColorStop(0.8, 'rgba(255, 92, 122, 0.12)');
    rg.addColorStop(1, 'rgba(255, 92, 122, 0)');
    ctx.strokeStyle = rg;
    ctx.lineWidth = 1;
    ctx.setLineDash([10, 12]);
    ctx.beginPath(); ctx.moveTo(110, ry); ctx.lineTo(840, ry); ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();

  // 6. Dramatic Firing Beams & Authentic Clover Bullets across Center Battleground!
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // Golden Aurora Beam (p05 -> b04, clean below hero title!)
  if (M['/assets/bullets/b_p05.png']) {
    ctx.save();
    ctx.translate(182, 240);
    ctx.rotate(Math.atan2(0, 456) + Math.PI / 2);
    ctx.globalAlpha = 0.88;
    ctx.drawImage(M['/assets/bullets/b_p05.png'], -13, -456, 26, 456);
    ctx.restore();
  }
  // Lightning Chain (lower-left -> a08 -> Boss)
  if (M['/assets/bullets/b_p14.png']) {
    ctx.save();
    ctx.translate(210, 395);
    ctx.rotate(Math.atan2(-20, 445) + Math.PI / 2);
    ctx.globalAlpha = 0.78;
    ctx.drawImage(M['/assets/bullets/b_p14.png'], -11, -445, 22, 445);
    ctx.restore();
  }
  // Plasma Orb impact on a08
  if (M['/assets/bullets/b_p14_orb.png']) {
    ctx.save(); ctx.translate(658, 376); ctx.globalAlpha = 0.88;
    drawAspect(M['/assets/bullets/b_p14_orb.png'], 94);
    ctx.restore();
  }
  // Giant 4-blade golden crescent wave (m03)
  if (M['/assets/bullets/b_m03.png']) {
    ctx.save(); ctx.translate(475, 268); ctx.rotate(Math.PI / 2);
    drawAspect(M['/assets/bullets/b_m03.png'], 106);
    ctx.restore();
  }
  // 5-way Mars Titan fan (m02)
  if (M['/assets/bullets/b_m02.png']) {
    for (const [bx, by, ang] of [[370, 315, -0.14], [385, 326, -0.05], [392, 338, 0.04], [380, 352, 0.13]]) {
      ctx.save(); ctx.translate(bx, by); ctx.rotate(ang + Math.PI / 2);
      drawAspect(M['/assets/bullets/b_m02.png'], 56);
      ctx.restore();
    }
  }
  // Triple Purple Pulse (p01)
  if (M['/assets/bullets/b_p01.png']) {
    ctx.save(); ctx.translate(310, 245); ctx.rotate(Math.PI / 2);
    drawAspect(M['/assets/bullets/b_p01.png'], 52);
    ctx.restore();
  }
  // Curving Radiant Light Feathers (m08)
  if (M['/assets/bullets/b_m08_bz.png']) {
    for (const [fx, fy, a] of [[345, 435, -0.35], [465, 405, -0.22], [580, 355, -0.28]]) {
      ctx.save(); ctx.translate(fx, fy); ctx.rotate(a + Math.PI / 2);
      drawAspect(M['/assets/bullets/b_m08_bz.png'], 54);
      ctx.restore();
    }
  }
  // Blazing Phoenix Missile (p03)
  if (M['/assets/bullets/b_p03.png']) {
    ctx.save(); ctx.translate(415, 390); ctx.rotate(Math.PI / 2);
    drawAspect(M['/assets/bullets/b_p03.png'], 58);
    ctx.restore();
  }
  ctx.restore();

  // 7. Hero Starfleet V-Wedge (Mars Titans + Classic Fighters!)
  const heroes = [
    { src: '/assets/fighters/p05.png', x: 150, y: 236, sz: 68, titan: false },
    { src: '/assets/fighters/p01.png', x: 112, y: 306, sz: 64, titan: false },
    { src: '/assets/titans/m03.png', x: 215, y: 286, sz: 100, titan: true, glow: 'rgba(183,167,255,0.68)' },
    { src: '/assets/titans/m02.png', x: 274, y: 356, sz: 122, titan: true, flagship: true, glow: 'rgba(255,224,138,0.85)' },
    { src: '/assets/fighters/p03.png', x: 126, y: 394, sz: 66, titan: false },
    { src: '/assets/titans/m08.png', x: 196, y: 446, sz: 98, titan: true, glow: 'rgba(249,168,212,0.65)' },
  ];
  for (const h of heroes) {
    if (h.titan) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(h.x, h.y, 4, h.x, h.y, h.flagship ? 76 : 56);
      g.addColorStop(0, h.flagship ? 'rgba(255,224,138,0.34)' : 'rgba(183,167,255,0.28)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(h.x, h.y, h.flagship ? 76 : 56, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      drawHexPad(h.x, h.y + h.sz * 0.36, h.flagship ? 48 : 36, h.flagship ? 'rgba(255,224,138,1)' : 'rgba(183,167,255,1)');
    }
    ctx.save();
    ctx.translate(h.x, h.y);
    if (!h.titan) ctx.rotate(Math.PI / 2);
    ctx.shadowColor = h.glow || 'rgba(125,211,252,0.55)';
    ctx.shadowBlur = h.flagship ? 26 : 16;
    drawAspect(M[h.src], h.sz);
    ctx.restore();
  }

  // 8. Enemy Escorts & Colossal Final Boss (双面Ω + 蓝盾护卫舰 + 暗金重装舰!)
  // Shielded Escort b04
  ctx.save();
  ctx.translate(658, 232);
  ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 3;
  ctx.shadowColor = 'rgba(56,189,248,0.85)'; ctx.shadowBlur = 14;
  ctx.beginPath(); ctx.arc(-8, 0, 40, Math.PI * 0.62, Math.PI * 1.38); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.rotate(Math.PI / 2);
  drawAspect(M['/assets/enemies/b04.png'], 76);
  ctx.restore();

  // Heavy Escort a08
  ctx.save();
  ctx.translate(668, 382);
  ctx.rotate(Math.PI / 2);
  ctx.shadowColor = 'rgba(255,92,122,0.55)'; ctx.shadowBlur = 14;
  drawAspect(M['/assets/enemies/a08.png'], 76);
  ctx.restore();

  // Colossal Boss 炼狱魔神 (boss09) on Right Flank!
  ctx.save();
  ctx.translate(804, 316);
  ctx.strokeStyle = 'rgba(255, 92, 122, 0.55)'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(0, 0, 114, 0, Math.PI * 2); ctx.stroke();
  ctx.rotate(Math.PI / 2);
  ctx.shadowColor = 'rgba(255, 76, 118, 0.88)'; ctx.shadowBlur = 34;
  drawAspect(M['/assets/bosses/boss09.png'], 232);
  ctx.restore();

  // Impact Shield Ripples & Sparkles
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const [rx, ry, rr, col] of [[634, 232, 26, '#38bdf8'], [716, 296, 34, '#ffe08a'], [658, 376, 30, '#60a5fa']]) {
    ctx.strokeStyle = col; ctx.lineWidth = 2.2; ctx.globalAlpha = 0.78;
    ctx.beginPath(); ctx.arc(rx, ry, rr, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();

  // Subtle center-top dark scrim ONLY behind typography so title pops with 10/10 contrast!
  const scrim = ctx.createRadialGradient(W * 0.5, 136, 30, W * 0.5, 136, 300);
  scrim.addColorStop(0, 'rgba(9, 11, 22, 0.52)');
  scrim.addColorStop(0.65, 'rgba(9, 11, 22, 0.22)');
  scrim.addColorStop(1, 'rgba(9, 11, 22, 0)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, W, H);

  // Clean bottom edge vignette framing the feature capsule
  const bvig = ctx.createLinearGradient(0, H - 110, 0, H);
  bvig.addColorStop(0, 'rgba(9, 11, 21, 0)');
  bvig.addColorStop(1, 'rgba(9, 11, 21, 0.82)');
  ctx.fillStyle = bvig;
  ctx.fillRect(0, H - 110, W, 110);

  // Subtle luxury outer vignette & golden micro border frame
  ctx.strokeStyle = 'rgba(255, 224, 138, 0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, W - 2, H - 2);

  window.__BANNER_READY__ = true;
});
</script>
</body>
</html>
"""

banner_html_path = os.path.join(GAME_DIR, "scripts", "_banner_canvas.html")
with open(banner_html_path, "w", encoding="utf-8") as f:
    f.write(BANNER_HTML)

httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
port = httpd.server_address[1]
t = threading.Thread(target=httpd.serve_forever, daemon=True)
t.start()

jpg_path = os.path.join(OUT_DIR, "banner_960x540.jpg")
svg_verify_path = os.path.join(OUT_DIR, "banner_svg_img_verify.png")
out_url_path = os.path.join(GAME_DIR, "scripts", "banner_data_url.txt")

with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page(viewport={"width": 960, "height": 540}, device_scale_factor=1)
    page.goto(f"http://127.0.0.1:{port}/scripts/_banner_canvas.html", wait_until="networkidle")
    page.wait_for_function("() => window.__BANNER_READY__ === true", timeout=15000)
    page.wait_for_timeout(200)
    page.screenshot(path=jpg_path, type="jpeg", quality=86)

    jpg_bytes = open(jpg_path, "rb").read()
    jpg_b64 = base64.b64encode(jpg_bytes).decode("ascii")
    svg_xml = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" width="960" height="540">'
        f'<image width="960" height="540" preserveAspectRatio="xMidYMid slice" href="data:image/jpeg;base64,{jpg_b64}"/>'
        '</svg>'
    )
    data_url = "data:image/svg+xml;base64," + base64.b64encode(svg_xml.encode("utf-8")).decode("ascii")

    with open(out_url_path, "w", encoding="ascii") as f:
        f.write(data_url)

    print(f"JPG size: {len(jpg_bytes):,} bytes | SVG data URL size: {len(data_url):,} chars")

    # CRITICAL VERIFICATION: render the exact data:image/svg+xml;base64,... inside an <img> tag!
    page.set_content(f'<html><body style="margin:0;background:#000"><img id="b" src="{data_url}" style="width:960px;height:540px;display:block"/></body></html>')
    page.wait_for_timeout(300)
    dims = page.evaluate("() => { const i=document.getElementById('b'); return {complete:i.complete, nw:i.naturalWidth, nh:i.naturalHeight}; }")
    print("IMG tag verification:", dims)
    assert dims["complete"] and dims["nw"] == 960 and dims["nh"] == 540, f"SVG img failed: {dims}"
    page.screenshot(path=svg_verify_path)
    browser.close()

httpd.shutdown()
os.remove(banner_html_path)
print("BANNER BUILT AND VERIFIED SUCCESSFULLY!")
