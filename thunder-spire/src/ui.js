// Complete UI Renderer, Starfield + Combat VFX Canvas, Drag/Click/Keyboard Controls

const UI = (() => {
  const app = document.getElementById('app');
  const tooltipEl = document.getElementById('tooltip');

  let archFilter = 'all';
  let activeModal = null; // null | { type:'deck'|'pile'|'map_peek'|'leaderboard'|'achievements'|'guide'|'potion', ... }
  let lbBoardKey = 'default';
  let lbCache = {};
  let dragCardIdx = -1;
  let dragState = null;
  let suppressNextClick = false;
  let hoveredHandIdx = -1;
  let hoveredMapNodeId = null;
  let hoveredLegendType = null;
  let pinnedLegendType = null;
  let mapPanState = null;
  let pendingPotionSlot = -1;
  let openPotionSlot = -1;
  let logDrawerOpen = false;
  let deckFilter = 'all';
  let pointerPos = { x: window.innerWidth * 0.65, y: window.innerHeight * 0.36 };
  let hoveredEnemyUid = null;
  let pinnedTipEl = null;
  let pinnedTipTimer = 0;
  let endTurnConfirmUntil = 0;
  let endTurnConfirmTimer = 0;
  let pendingShieldPulse = false;
  let pendingPilotLunge = false;
  let pendingStanceFlash = null;
  let pendingTurnEnter = false;
  const animEpoch = performance.now();

  function clearEndTurnGuard() {
    endTurnConfirmUntil = 0;
    clearTimeout(endTurnConfirmTimer);
    endTurnConfirmTimer = 0;
  }

  function hasPlayableHandCard(cb) {
    return !!(cb && cb.phase === 'player' && cb.hand.some(inst => {
      const def = CARDS[inst.id];
      if (!def || def.unplayable) return false;
      if (def.cost === 'X') return cb.energy > 0 || !!(inst.upgraded && def.up && def.up.xBonus > 0);
      return getCardCost(inst, cb) <= cb.energy;
    }));
  }

  function requestEndTurn() {
    const cb = Engine.state.combat;
    if (!cb || cb.phase !== 'player') return;
    const playable = hasPlayableHandCard(cb);
    const now = Date.now();
    if (cb.energy >= 2 && playable && now >= endTurnConfirmUntil) {
      endTurnConfirmUntil = now + 2600;
      clearTimeout(endTurnConfirmTimer);
      endTurnConfirmTimer = setTimeout(() => {
        if (endTurnConfirmUntil > 0 && Date.now() >= endTurnConfirmUntil) {
          endTurnConfirmUntil = 0;
          if (Engine.state.screen === 'combat') render();
        }
      }, 2650);
      AudioSFX.click();
      render();
      return;
    }
    clearEndTurnGuard();
    pendingPotionSlot = -1;
    openPotionSlot = -1;
    logDrawerOpen = false;
    Engine.endPlayerTurn();
  }

  // =========================================================================
  // ANIMATED STARFIELD & COMBAT VFX CANVAS
  // =========================================================================
  const bgCanvas = document.getElementById('bg-canvas');
  const fxCanvas = document.getElementById('fx-canvas');
  const bgCtx = bgCanvas.getContext('2d');
  const fxCtx = fxCanvas.getContext('2d');
  let stars = [];
  let particles = [];
  let beams = [];
  let floaters = [];

  function resizeCanvases() {
    const w = window.innerWidth, h = window.innerHeight;
    bgCanvas.width = fxCanvas.width = w;
    bgCanvas.height = fxCanvas.height = h;
    if (!stars.length) {
      for (let i = 0; i < 110; i++) {
        stars.push({
          x: Math.random() * w,
          y: Math.random() * h,
          r: Math.random() * 1.7 + 0.3,
          s: Math.random() * 0.25 + 0.05,
          a: Math.random() * 0.7 + 0.2,
          hue: Math.random() < 0.25 ? '#ffe08a' : Math.random() < 0.5 ? '#b7a7ff' : '#ffffff'
        });
      }
    }
  }

  function spawnFloat(x, y, text, color = '#ffe08a') {
    floaters.push({ x, y, vy: -1.15, text, color, life: 1.0 });
  }

  function spawnBurst(x, y, color = '#ff6b7a', count = 18) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = Math.random() * 4.2 + 1.2;
      particles.push({ x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, r: Math.random() * 3 + 1.5, color, life: 1.0 });
    }
  }

  function spawnBeam(x1, y1, x2, y2, color = '#b7a7ff') {
    beams.push({ x1, y1, x2, y2, color, life: 1.0 });
  }

  function getElCenter(sel) {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  function handleVfx(evt) {
    const pPos = getElCenter('.pilot-avatar-rig') || { x: window.innerWidth * 0.25, y: window.innerHeight * 0.42 };
    if (evt.type === 'hit_enemy') {
      pendingPilotLunge = true;
      const rig = document.querySelector('.pilot-avatar-rig');
      if (rig) { rig.classList.remove('pilot-lunge'); void rig.offsetWidth; rig.classList.add('pilot-lunge'); }
      const eEl = document.querySelector(`.enemy-unit[data-uid="${evt.enemyUid}"]`);
      const ePos = eEl ? { x: eEl.getBoundingClientRect().left + eEl.getBoundingClientRect().width / 2, y: eEl.getBoundingClientRect().top + eEl.getBoundingClientRect().height * 0.45 } : { x: window.innerWidth * 0.7, y: window.innerHeight * 0.42 };
      spawnBeam(pPos.x + 50, pPos.y - 10, ePos.x, ePos.y, evt.icon === '☣' ? '#4ade80' : evt.icon === '⚡' ? '#38bdf8' : '#ffe08a');
      spawnBurst(ePos.x, ePos.y, evt.icon === '☣' ? '#4ade80' : '#ff6b7a', 16);
      spawnFloat(ePos.x + (Math.random() * 26 - 13), ePos.y - 24, `-${evt.dmg}`, evt.dmg >= 20 ? '#ffe08a' : '#ff6b7a');
      if (eEl) { eEl.classList.remove('shake'); void eEl.offsetWidth; eEl.classList.add('shake'); }
    } else if (evt.type === 'hit_player') {
      spawnBurst(pPos.x, pPos.y, '#f43f5e', 18);
      spawnFloat(pPos.x, pPos.y - 36, `-${evt.dmg} HP`, '#ff6b7a');
      const rig = document.querySelector('.pilot-avatar-rig');
      if (rig) { rig.classList.remove('shake'); void rig.offsetWidth; rig.classList.add('shake'); }
    } else if (evt.type === 'enemy_attack') {
      const ePos = getElCenter(`.enemy-unit[data-uid="${evt.enemyUid}"]`);
      if (ePos) spawnBeam(ePos.x - 30, ePos.y, pPos.x + 20, pPos.y, '#ff6b7a');
    } else if (evt.type === 'enemy_die') {
      const ePos = getElCenter(`.enemy-unit[data-uid="${evt.enemyUid}"]`);
      if (ePos) spawnBurst(ePos.x, ePos.y, '#ffe08a', 32);
    } else if (evt.type === 'crit_enemy') {
      const ePos = getElCenter(`.enemy-unit[data-uid="${evt.enemyUid}"]`);
      if (ePos) {
        spawnBurst(ePos.x, ePos.y, '#ffe08a', 26);
        spawnFloat(ePos.x, ePos.y - 52, `💥 暴击 ${evt.dmg}!`, '#ffe08a');
      }
    } else if (evt.type === 'float_player') {
      spawnFloat(pPos.x + (Math.random() * 24 - 12), pPos.y - 30, evt.text, evt.color || '#ffe08a');
    } else if (evt.type === 'float_enemy') {
      const ePos = getElCenter(`.enemy-unit[data-uid="${evt.enemyUid}"]`);
      if (ePos) spawnFloat(ePos.x, ePos.y - 34, evt.text, evt.color || '#ffe08a');
    } else if (evt.type === 'shield_pulse') {
      pendingShieldPulse = true;
      const rig = document.querySelector('.pilot-avatar-rig');
      if (rig) { rig.classList.remove('shield-pulse'); void rig.offsetWidth; rig.classList.add('shield-pulse'); }
    } else if (evt.type === 'stance_flash' && (evt.stance === 'wrath' || evt.stance === 'divinity')) {
      pendingStanceFlash = evt.stance;
      const arena = document.querySelector('.battle-arena');
      if (arena) {
        arena.classList.remove('arena-flash-wrath', 'arena-flash-divinity');
        void arena.offsetWidth;
        arena.classList.add(`arena-flash-${evt.stance}`);
      }
    }
  }

  function drawTargetingArrow(cb, run) {
    let srcEl = null;
    let isCard = false;
    const cardIdx = dragCardIdx >= 0 ? dragCardIdx : cb.selectedCardIndex;
    if (cardIdx >= 0 && cb.hand[cardIdx]) {
      const def = CARDS[cb.hand[cardIdx].id];
      if (def && def.target === 'enemy') {
        srcEl = document.querySelector(`.hand-fan .game-card[data-idx="${cardIdx}"]`);
        isCard = true;
      }
    } else if (pendingPotionSlot >= 0 && run && run.potions[pendingPotionSlot]) {
      const pdef = POTIONS[run.potions[pendingPotionSlot]];
      if (pdef && pdef.target === 'enemy') {
        srcEl = document.querySelector(`.potion-slot[data-act="potion"][data-idx="${pendingPotionSlot}"]`);
      }
    }
    if (!srcEl) return;

    const sr = srcEl.getBoundingClientRect();
    const start = isCard
      ? { x: sr.left + sr.width / 2, y: sr.top + 8 }
      : { x: sr.left + sr.width / 2, y: sr.bottom - 2 };

    const hEl = hoveredEnemyUid ? document.querySelector(`.enemy-unit[data-uid="${hoveredEnemyUid}"]:not(.dead)`) : null;
    let locked = false;
    let isLethal = false;
    let end = { x: pointerPos.x, y: pointerPos.y };
    if (hEl) {
      locked = true;
      isLethal = hEl.classList.contains('is-lethal');
      const spr = hEl.querySelector('.enemy-sprite-wrap') || hEl;
      const er = spr.getBoundingClientRect();
      end = { x: er.left + er.width / 2, y: er.top + er.height * 0.5 };
    }

    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 14) return;

    const cp = isCard
      ? {
          x: start.x + dx * 0.32,
          y: Math.max(22, Math.min(start.y, end.y) - Math.max(64, Math.min(165, Math.abs(dy) * 0.34 + 52))),
        }
      : {
          x: start.x + dx * 0.5,
          y: Math.max(36, Math.min(start.y, end.y) + Math.abs(dy) * 0.14),
        };

    const mainColor = isLethal ? '#ff3b5c' : locked ? '#ff6b7a' : '#ffe08a';
    const glowColor = isLethal ? '#ff2d55' : locked ? '#ff6b7a' : '#b7a7ff';

    fxCtx.save();
    fxCtx.lineCap = 'round';
    fxCtx.lineJoin = 'round';

    // Soft outer luminous trail
    fxCtx.globalAlpha = 0.28;
    fxCtx.strokeStyle = glowColor;
    fxCtx.lineWidth = locked ? 10 : 8;
    fxCtx.shadowColor = glowColor;
    fxCtx.shadowBlur = 20;
    fxCtx.beginPath();
    fxCtx.moveTo(start.x, start.y);
    fxCtx.quadraticCurveTo(cp.x, cp.y, end.x, end.y);
    fxCtx.stroke();

    // Animated dashed energy arc
    fxCtx.globalAlpha = 0.92;
    fxCtx.strokeStyle = mainColor;
    fxCtx.lineWidth = locked ? 4.2 : 3.5;
    fxCtx.shadowColor = mainColor;
    fxCtx.shadowBlur = 14;
    fxCtx.setLineDash([13, 9]);
    fxCtx.lineDashOffset = -tick * 64;
    fxCtx.beginPath();
    fxCtx.moveTo(start.x, start.y);
    fxCtx.quadraticCurveTo(cp.x, cp.y, end.x, end.y);
    fxCtx.stroke();
    fxCtx.setLineDash([]);

    // Segmented energy chevrons along the quadratic Bezier curve
    const segs = 6;
    for (let i = 1; i < segs; i++) {
      const t = (i / segs + (tick * 0.45) % (1 / segs));
      if (t >= 0.94) continue;
      const omt = 1 - t;
      const px = omt * omt * start.x + 2 * omt * t * cp.x + t * t * end.x;
      const py = omt * omt * start.y + 2 * omt * t * cp.y + t * t * end.y;
      const tx = 2 * omt * (cp.x - start.x) + 2 * t * (end.x - cp.x);
      const ty = 2 * omt * (cp.y - start.y) + 2 * t * (end.y - cp.y);
      const ang = Math.atan2(ty, tx);
      fxCtx.save();
      fxCtx.translate(px, py);
      fxCtx.rotate(ang);
      fxCtx.globalAlpha = 0.55 + 0.35 * t;
      fxCtx.fillStyle = isLethal ? '#ffe08a' : '#ffffff';
      fxCtx.beginPath();
      fxCtx.moveTo(6, 0);
      fxCtx.lineTo(-4, -4.5);
      fxCtx.lineTo(-1.5, 0);
      fxCtx.lineTo(-4, 4.5);
      fxCtx.closePath();
      fxCtx.fill();
      fxCtx.restore();
    }

    // Crisp Arrowhead aligned to exact Bezier end tangent
    const endAng = Math.atan2(end.y - cp.y, end.x - cp.x);
    const headLen = locked ? 20 : 17;
    const headHalf = locked ? 10 : 8.5;
    fxCtx.save();
    fxCtx.translate(end.x, end.y);
    fxCtx.rotate(endAng);
    fxCtx.globalAlpha = 1;
    fxCtx.fillStyle = mainColor;
    fxCtx.strokeStyle = '#ffffff';
    fxCtx.lineWidth = 1.6;
    fxCtx.shadowColor = mainColor;
    fxCtx.shadowBlur = 18;
    fxCtx.beginPath();
    fxCtx.moveTo(4, 0);
    fxCtx.lineTo(-headLen, -headHalf);
    fxCtx.lineTo(-headLen * 0.68, 0);
    fxCtx.lineTo(-headLen, headHalf);
    fxCtx.closePath();
    fxCtx.fill();
    fxCtx.stroke();
    fxCtx.restore();

    // Rotating lock-on tactical reticle on hovered enemy
    if (locked) {
      const pulse = 1 + 0.08 * Math.sin(tick * 7);
      const rad = 26 * pulse;
      fxCtx.save();
      fxCtx.translate(end.x, end.y);
      fxCtx.rotate(tick * 1.6);
      fxCtx.strokeStyle = isLethal ? '#ffe08a' : '#ff6b7a';
      fxCtx.lineWidth = 2.2;
      fxCtx.globalAlpha = 0.85;
      fxCtx.shadowColor = glowColor;
      fxCtx.shadowBlur = 14;
      for (let q = 0; q < 4; q++) {
        fxCtx.beginPath();
        fxCtx.arc(0, 0, rad, q * (Math.PI / 2) + 0.25, q * (Math.PI / 2) + 1.15);
        fxCtx.stroke();
      }
      fxCtx.restore();
    }

    fxCtx.restore();
  }

  let tick = 0;
  function animLoop() {
    tick += 0.016;
    const w = bgCanvas.width, h = bgCanvas.height;

    // Background Nebula + Stars
    bgCtx.clearRect(0, 0, w, h);
    const grd = bgCtx.createRadialGradient(w * 0.25, h * 0.2, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.85);
    grd.addColorStop(0, 'rgba(72, 54, 138, 0.26)');
    grd.addColorStop(0.55, 'rgba(17, 19, 28, 0.94)');
    grd.addColorStop(1, '#0b0d14');
    bgCtx.fillStyle = grd;
    bgCtx.fillRect(0, 0, w, h);

    for (const s of stars) {
      s.y += s.s;
      if (s.y > h) { s.y = 0; s.x = Math.random() * w; }
      bgCtx.globalAlpha = s.a * (0.65 + 0.35 * Math.sin(tick * 2 + s.x));
      bgCtx.fillStyle = s.hue;
      bgCtx.beginPath();
      bgCtx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      bgCtx.fill();
    }
    bgCtx.globalAlpha = 1;

    // Combat FX Layer
    fxCtx.clearRect(0, 0, w, h);
    const st = Engine.state;
    if (st.screen === 'combat' && st.combat && st.combat.phase === 'player' && !activeModal && !st.picker) {
      drawTargetingArrow(st.combat, st.run);
    }
    for (let i = beams.length - 1; i >= 0; i--) {
      const b = beams[i];
      b.life -= 0.075;
      if (b.life <= 0) { beams.splice(i, 1); continue; }
      fxCtx.save();
      fxCtx.globalAlpha = b.life;
      fxCtx.strokeStyle = b.color;
      fxCtx.lineWidth = 4 + b.life * 6;
      fxCtx.shadowColor = b.color;
      fxCtx.shadowBlur = 16;
      fxCtx.beginPath();
      fxCtx.moveTo(b.x1, b.y1);
      fxCtx.lineTo(b.x2, b.y2);
      fxCtx.stroke();
      fxCtx.restore();
    }
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx; p.y += p.vy; p.vx *= 0.96; p.vy *= 0.96; p.life -= 0.032;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      fxCtx.globalAlpha = p.life;
      fxCtx.fillStyle = p.color;
      fxCtx.beginPath();
      fxCtx.arc(p.x, p.y, p.r * p.life, 0, Math.PI * 2);
      fxCtx.fill();
    }
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i];
      f.y += f.vy; f.life -= 0.022;
      if (f.life <= 0) { floaters.splice(i, 1); continue; }
      fxCtx.save();
      fxCtx.globalAlpha = Math.min(1, f.life * 1.4);
      fxCtx.font = '900 18px "Microsoft YaHei", sans-serif';
      fxCtx.textAlign = 'center';
      fxCtx.fillStyle = '#000';
      fxCtx.fillText(f.text, f.x + 1.5, f.y + 1.5);
      fxCtx.fillStyle = f.color;
      fxCtx.fillText(f.text, f.x, f.y);
      fxCtx.restore();
    }
    fxCtx.globalAlpha = 1;
    requestAnimationFrame(animLoop);
  }

  // =========================================================================
  // TOOLTIP SYSTEM
  // =========================================================================
  function positionTipAboveEl(el) {
    if (!el || !el.isConnected || !tooltipEl.classList.contains('visible')) return;
    const pad = 8;
    const r = el.getBoundingClientRect();
    const w = tooltipEl.offsetWidth || 240;
    const h = tooltipEl.offsetHeight || 80;
    let x = r.left + r.width / 2 - w / 2;
    x = Math.max(pad, Math.min(window.innerWidth - w - pad, x));
    let y = r.top - h - 10;
    if (y < pad) y = pad;
    tooltipEl.style.left = `${Math.round(x)}px`;
    tooltipEl.style.top = `${Math.round(y)}px`;
  }
  function showTip(title, sub, body, ev) {
    pinnedTipEl = null;
    clearTimeout(pinnedTipTimer);
    tooltipEl.innerHTML = `
      <div class="tt-title">${title}</div>
      ${sub ? `<div class="tt-sub">${sub}</div>` : ''}
      <div class="tt-body">${body}</div>`;
    tooltipEl.classList.add('visible');
    moveTip(ev);
  }
  function showKeywordTip(kws, ev, anchorEl = null) {
    const items = kws.filter(k => KEYWORD_GLOSSARY[k]).slice(0, 3);
    if (!items.length) return;
    tooltipEl.innerHTML = `
      <div class="tt-sub" style="margin-bottom:5px;letter-spacing:0.4px">✦ 战术词条说明</div>
      <div class="tt-kw-list">
        ${items.map(k => `<div class="tt-kw-item"><span class="tt-kw-name">${k}</span><span class="tt-kw-desc">${KEYWORD_GLOSSARY[k]}</span></div>`).join('')}
      </div>`;
    tooltipEl.classList.add('visible');
    clearTimeout(pinnedTipTimer);
    if (anchorEl) {
      pinnedTipEl = anchorEl;
      positionTipAboveEl(anchorEl);
      pinnedTipTimer = setTimeout(() => {
        if (pinnedTipEl === anchorEl) positionTipAboveEl(anchorEl);
      }, 175);
    } else {
      pinnedTipEl = null;
      moveTip(ev);
    }
  }
  function moveTip(ev) {
    if (!tooltipEl.classList.contains('visible')) return;
    if (pinnedTipEl) {
      positionTipAboveEl(pinnedTipEl);
      return;
    }
    const pad = 12;
    let x = ev.clientX + 14;
    let y = ev.clientY + 14;
    const w = tooltipEl.offsetWidth || 240;
    const h = tooltipEl.offsetHeight || 80;
    if (x + w + pad > window.innerWidth) x = Math.max(pad, ev.clientX - w - 14);
    if (y + h + pad > window.innerHeight) y = Math.max(pad, ev.clientY - h - 14);
    tooltipEl.style.left = `${x}px`;
    tooltipEl.style.top = `${y}px`;
  }
  function hideTip() {
    pinnedTipEl = null;
    clearTimeout(pinnedTipTimer);
    tooltipEl.classList.remove('visible');
  }

  const KEYWORD_GLOSSARY = {
    '消耗': '打出或触发后移出本场战斗循环，不再洗回抽牌堆。',
    '保留': '回合结束时留在手牌中，不会被自动弃掉。',
    '固有': '战斗第 1 回合必定直接抽入起手手牌。',
    '虚无': '回合结束时若仍在手牌中，将自动被消耗。',
    '易伤': '受到的攻击伤害 +50%（每回合末层数 -1）。',
    '虚弱': '造成的攻击伤害 -25%（每回合末层数 -1）。',
    '脆弱': '卡牌提供的护盾 -25%（每回合末层数 -1）。',
    '腐蚀': '敌人回合开始失去等同层数的生命，随后层数 -1。',
    '聚焦': '提升所有闪电/寒冰/暗影僚机被动与激发数值。',
    '暴走': '姿态：造成与承受的攻击伤害均翻倍（2×）！',
    '平静': '姿态：退出平静姿态时立即获得 +2 点能量。',
    '执剑神性': '姿态：本回合 3 倍攻击伤害并 +3 能量，回合末退出。',
    '星图占卜': '检视抽牌堆顶若干张牌，可任选其中卡牌弃置。',
    '无实体': '一切来源的伤害均降低至 1 点（回合末层数 -1）。',
    '威慑值': '累计满 10 点自动进入 3 倍伤害「执剑神性」！',
    '人工制品': '自动抵消接下来受到的负面状态效果。',
    '壁垒': '回合开始时护盾不再自动清零，可跨回合保留！',
  };

  const KW_LIST_SORTED = Object.keys(KEYWORD_GLOSSARY).sort((a, b) => b.length - a.length);
  const KW_REGEX = new RegExp(KW_LIST_SORTED.join('|'), 'g');

  function highlightKeywords(htmlText) {
    if (!htmlText) return '';
    return htmlText.replace(KW_REGEX, '<span class="kw-hl">$&</span>');
  }

  function extractCardKeywords(inst) {
    const def = inst && CARDS[inst.id];
    if (!def) return [];
    const u = !!inst.upgraded;
    const found = [];
    const add = (k) => { if (KEYWORD_GLOSSARY[k] && !found.includes(k)) found.push(k); };
    const rawDesc = (u && def.descUp) ? def.descUp : (def.desc || '');
    const matches = rawDesc.match(KW_REGEX);
    if (matches) matches.forEach(add);
    if ((def.exhaust && !(u && def.up && def.up.exhaust === false))) add('消耗');
    if (def.retain || (u && def.up && def.up.retain === true)) add('保留');
    if (def.innate || (u && def.up && def.up.innate === true)) add('固有');
    if ((def.ethereal && !(u && def.up && def.up.ethereal === false))) add('虚无');
    return found.slice(0, 3);
  }

  function sortCardsForDisplay(cards, byTypeFirst = false) {
    const typeOrd = { attack: 0, skill: 1, power: 2, status: 3, curse: 4 };
    return cards.slice().sort((a, b) => {
      const da = CARDS[a.id] || {};
      const db = CARDS[b.id] || {};
      if (byTypeFirst) {
        const ta = typeOrd[da.type] ?? 9;
        const tb = typeOrd[db.type] ?? 9;
        if (ta !== tb) return ta - tb;
      }
      const ca = da.cost === 'X' ? 98 : da.unplayable ? 99 : getCardCost(a, null);
      const cbCost = db.cost === 'X' ? 98 : db.unplayable ? 99 : getCardCost(b, null);
      if (ca !== cbCost) return ca - cbCost;
      return (da.name || '').localeCompare(db.name || '', 'zh-CN');
    });
  }

  const STATUS_META = {
    str: ['🔥 火力', 'buff', '所有攻击伤害 +{v}'],
    dex: ['🪽 机动', 'buff', '所有卡牌获得的护盾 +{v}'],
    focus: ['🔵 聚焦', 'buff', '所有僚机充能球效果 +{v}'],
    vuln: ['🎯 易伤', 'debuff', '受到的攻击伤害 +50%（剩余 {v} 回合）'],
    weak: ['📉 虚弱', 'debuff', '造成的攻击伤害 -25%（剩余 {v} 回合）'],
    frail: ['💔 脆弱', 'debuff', '卡牌获得的护盾 -25%（剩余 {v} 回合）'],
    poison: ['☣ 腐蚀', 'poison', '敌人回合开始时失去 {v} HP，随后层数 -1'],
    artifact: ['✨ 人工制品', 'special', '抵消接下来的 {v} 次负面效果'],
    thorns: ['🌵 反伤', 'special', '每次受到攻击伤害时反击 {v} 点伤害'],
    metallicize: ['⚙ 金属化', 'buff', '每回合结束自动获得 {v} 点护盾'],
    barricade: ['🧱 壁垒', 'buff', '护盾在回合开始时不再消失！'],
    blur: ['🌫 残影', 'buff', '护盾保留 {v} 回合不消失'],
    intangible: ['👻 无实体', 'special', '一切伤害均降低至 1 点（剩余 {v} 回合）'],
    ritual: ['🕯 仪式', 'special', '每回合结束永久获得 +{v} 火力'],
    regen: ['💚 再生', 'buff', '每回合结束回复 {v} HP'],
    enrage: ['💢 激怒', 'special', '你每打出 1 张技能牌，该敌人永久 +{v} 火力！'],
    curiosity: ['👁 好奇', 'special', '你每打出 1 张能力牌，该首领永久 +{v} 火力！'],
    slow: ['🐌 迟缓', 'debuff', '本回合你每打出 1 张牌，该敌人额外多承受 10% 伤害！'],
    corpse: ['💥 尸爆', 'poison', '死亡时对全体敌军造成等同其最大生命值的爆炸伤害！'],
    blockReturn: ['✋ 印记', 'debuff', '每次攻击该敌人，你获得 {v} 点护盾'],
    demonForm: ['😈 恶魔引擎', 'buff', '每回合开始获得 +{v} 火力'],
    feelNoPain: ['🛡 无痛力场', 'buff', '每消耗 1 张牌获得 {v} 护盾'],
    darkEmbrace: ['🌑 暗黑汲取', 'buff', '每消耗 1 张牌抽 {v} 张牌'],
    corruption: ['☠ 腐化', 'special', '所有技能牌 0 费，打出后消耗'],
    accuracy: ['🎯 精准制导', 'buff', '脉冲飞刃伤害 +{v}'],
    fumes: ['☣ 毒雾', 'buff', '每回合初全体敌人 +{v} 腐蚀'],
    afterImage: ['👻 残影步', 'buff', '每打 1 张牌获得 +{v} 护盾'],
    thousandCuts: ['🌪 千刃风暴', 'buff', '每打出任意 1 张牌，对全体敌人造成 {v} 点伤害'],
    loop: ['🔁 环路', 'buff', '每回合初最前僚机额外触发 {v} 次'],
    electro: ['⛈ 电磁过载', 'buff', '闪电僚机改为攻击全体敌人'],
    echoForm: ['🪞 回响形态', 'special', '每回合打出的第 1 张牌自动打出 2 次！'],
    buffer: ['🫧 相位缓冲', 'buff', '免疫接下来 {v} 次生命损失'],
    mentalFortress: ['🏯 心灵堡垒', 'buff', '每次切换姿态获得 {v} 护盾'],
    rushdown: ['⚡ 急行猛攻', 'buff', '进入暴走姿态抽 {v} 张牌'],
    foresight: ['🔭 星穹预见', 'buff', '每回合开始自动星图占卜 {v} 张牌'],
    devotion: ['🌠 面壁执念', 'buff', '每回合开始 +{v} 威慑值'],
    curlUp: ['🐚 蜷缩', 'special', '首次受血量伤害后立即获得 {v} 护盾'],
    hex: ['🔮 咒印', 'debuff', '打出非攻击牌时洗入 1 张晕眩'],
  };

  function renderStatusPills(statusObj) {
    if (!statusObj) return '';
    return Object.entries(statusObj)
      .filter(([k, v]) => v && v !== 0 && STATUS_META[k])
      .map(([k, v]) => {
        const [label, cls, tpl] = STATUS_META[k];
        const tipBody = tpl.replace('{v}', v);
        return `<span class="st-pill ${cls}" data-tip-t="${label}" data-tip-b="${tipBody}">${label} ${v}</span>`;
      }).join('');
  }

  function isCardSynergyActive(inst, cb) {
    if (!cb || cb.phase !== 'player') return false;
    const def = CARDS[inst.id];
    if (!def || def.unplayable) return false;
    const isX = def.cost === 'X';
    const cost = getCardCost(inst, cb);
    if (!isX && cost > cb.energy) return false;
    if (cb.playerStatus.echoForm > 0 && cb.cardsPlayedTurn === 0) return true;
    const run = Engine.state.run;
    const pen = run && run.relics && run.relics.find(r => r.id === 'pen_nib');
    if (pen && pen.counter === 9 && def.type === 'attack') return true;
    const id = inst.id;
    const alive = cb.enemies.filter(e => e.hp > 0);
    if (id === 'sig_luoji') return cb.stance === 'divinity';
    if (id === 'wt_innerp') return cb.stance === 'calm';
    if (id === 'wt_fearno') return alive.some(e => e.intent && e.intent.type && e.intent.type.includes('atk'));
    if (id === 'sig_elena') return cb.stance === 'calm' || cb.stance === 'wrath';
    if (['wt_emptyfist', 'wt_emptybody', 'wt_emptymind', 'wt_eruption', 'wt_tantrum'].includes(id)) return cb.stance === 'calm';
    if (['ic_bodyslam', 'sig_balier', 'ic_entrench'].includes(id)) return cb.block >= 12;
    if (id === 'ic_limit') return (cb.playerStatus.str || 0) >= 2;
    if (id === 'si_catalyst') return alive.some(e => (e.status.poison || 0) > 0);
    if (id === 'si_finisher') return cb.attacksPlayedTurn >= 2;
    if (id === 'df_dualcast') return cb.orbs.length > 0;
    if (id === 'df_allforone') return cb.discardPile.some(c => getCardCost(c, cb) === 0);
    return false;
  }

  function renderCardHtml(inst, opts = {}) {
    const def = CARDS[inst.id];
    if (!def) return '';
    const cb = opts.combat || null;
    const cost = getCardCost(inst, cb);
    const isX = def.cost === 'X';
    const costTxt = def.unplayable ? '×' : isX ? 'X' : cost;
    const canAfford = cb ? (!def.unplayable && (isX || cost <= cb.energy)) : true;
    const typeLabel = def.type === 'attack' ? '攻击' : def.type === 'skill' ? '技能' : def.type === 'power' ? '能力' : def.type === 'status' ? '状态' : '诅咒';
    const descHtml = highlightKeywords(Engine.formatCardDesc(inst, cb, opts.hoverEnemy || null));
    const kws = extractCardKeywords(inst);
    const kwAttr = kws.length ? `data-kw="${kws.join(',')}"` : '';
    const costCls = def.unplayable ? 'cost-cant' : (!isX && cost === 0) ? 'cost-zero' : '';
    const synergy = cb && canAfford && isCardSynergyActive(inst, cb);
    const extraCls = [
      'game-card',
      `rarity-${def.rarity}`,
      `type-${def.type}`,
      cb ? (canAfford ? 'playable' : 'unplayable') : '',
      synergy ? 'synergy-active' : '',
      opts.selected ? 'selected' : '',
      opts.picked ? 'picked' : '',
    ].filter(Boolean).join(' ');

    return `
      <div class="${extraCls}" ${kwAttr} ${opts.attrs || ''}>
        <div class="card-cost ${costCls}">${costTxt}</div>
        <div class="card-header ${inst.upgraded ? 'upgraded' : ''}">${def.name}${inst.upgraded ? '+' : ''}</div>
        <div class="card-art-box">
          <span>${def.icon || '✦'}</span>
          <span class="card-type-pill t-${def.type}">${typeLabel}</span>
        </div>
        <div class="card-desc"><div>${descHtml}</div></div>
        ${opts.hotkey ? `<span class="card-hotkey">[${opts.hotkey}]</span>` : ''}
      </div>`;
  }

  function renderEnemyDmgBadge(enemyEl, host, dmgTotal, perHit, hits, enemy, icon = '⚔') {
    const isLethal = dmgTotal >= (enemy.hp + enemy.block);
    if (isLethal) {
      enemyEl.classList.add('is-lethal');
      host.innerHTML = `<div class="lethal-badge">💀 斩杀</div><div class="dmg-preview-pill lethal">-${dmgTotal}</div>`;
    } else {
      const txt = hits > 1 ? `${perHit}×${hits}=${dmgTotal}` : `${dmgTotal}`;
      host.innerHTML = `<div class="dmg-preview-pill">${icon} ${txt}</div>`;
    }
  }

  function updateTargetHoverPreview() {
    const cb = Engine.state.combat;
    const run = Engine.state.run;
    document.querySelectorAll('.enemy-unit').forEach(el => {
      el.classList.remove('is-lethal', 'drag-over');
      const host = el.querySelector('.enemy-preview-host');
      if (host) host.innerHTML = '';
    });
    if (Engine.state.screen !== 'combat' || !cb || cb.phase !== 'player') return;

    const alive = cb.enemies.filter(e => e.hp > 0);
    const hoverEnemy = hoveredEnemyUid ? alive.find(e => e.uid === hoveredEnemyUid) : null;
    const lockedIdx = dragCardIdx >= 0 ? dragCardIdx : cb.selectedCardIndex;
    const activeIdx = lockedIdx >= 0 ? lockedIdx : hoveredHandIdx;
    const activeCard = (activeIdx >= 0 && cb.hand[activeIdx]) ? cb.hand[activeIdx] : null;
    const activeDef = activeCard ? CARDS[activeCard.id] : null;
    const activeAffordable = activeCard && activeDef && !activeDef.unplayable && (activeDef.cost === 'X' || getCardCost(activeCard, cb) <= cb.energy);

    // Highlight enemy directly under pointer during drag
    if (dragState && dragState.active && dragState.targetType === 'enemy' && hoverEnemy) {
      const dragEl = document.querySelector(`.enemy-unit[data-uid="${hoverEnemy.uid}"]`);
      if (dragEl) dragEl.classList.add('drag-over');
    }

    // Live-update active single-target card description against hovered enemy (or sole alive enemy)
    const previewTarget = hoverEnemy || (alive.length === 1 ? alive[0] : null);
    if (activeCard && activeDef && activeDef.target === 'enemy') {
      const cardDescEl = document.querySelector(`.hand-fan .game-card[data-idx="${activeIdx}"] .card-desc > div`);
      if (cardDescEl) {
        cardDescEl.innerHTML = highlightKeywords(Engine.formatCardDesc(activeCard, cb, previewTarget || null));
      }
    }

    // AoE Attack preview across ALL alive enemies when hovering or dragging an affordable AoE attack!
    if (activeAffordable && activeDef.type === 'attack' && activeDef.target === 'all') {
      alive.forEach(e => {
        const el = document.querySelector(`.enemy-unit[data-uid="${e.uid}"]`);
        const host = el && el.querySelector('.enemy-preview-host');
        if (!el || !host) return;
        const prev = Engine.previewCardAttackDamage(activeCard, e);
        if (prev) renderEnemyDmgBadge(el, host, prev.total, prev.perHit, prev.hits, e, '💥');
      });
      return;
    }

    // Single-target Attack preview (hovered enemy, OR auto-preview sole alive enemy when hovering/dragging!)
    const targetForPreview = hoverEnemy || (activeAffordable && activeDef.target === 'enemy' && alive.length === 1 ? alive[0] : null);
    if (!targetForPreview) return;
    const enemyEl = document.querySelector(`.enemy-unit[data-uid="${targetForPreview.uid}"]`);
    const host = enemyEl && enemyEl.querySelector('.enemy-preview-host');
    if (!enemyEl || !host) return;

    if (activeAffordable && activeDef.type === 'attack' && activeDef.target === 'enemy') {
      const prev = Engine.previewCardAttackDamage(activeCard, targetForPreview);
      if (prev) renderEnemyDmgBadge(enemyEl, host, prev.total, prev.perHit, prev.hits, targetForPreview, '⚔');
    } else if (pendingPotionSlot >= 0 && run && run.potions[pendingPotionSlot] === 'fire' && hoverEnemy) {
      renderEnemyDmgBadge(enemyEl, host, 20, 20, 1, hoverEnemy, '🔥');
    }
  }

  // =========================================================================
  // TOP PERSISTENT HUD & RELIC STRIP
  // =========================================================================
  function renderTopHud(run) {
    const pilot = Engine.getPilot(run.pilotId);
    const arch = ARCHETYPES[pilot.classId];
    const actNames = ['', '第1幕·外环星港', '第2幕·绯红要塞', '第3幕·终焉尖塔'];
    const actLabel = run.act <= 3 ? actNames[run.act] : `无尽第${run.act}幕`;

    const potionsHtml = run.potions.map((pid, idx) => {
      if (!pid) return `<div class="potion-slot" data-tip-t="空药剂槽" data-tip-b="战利品或银河黑市可获取战术药剂">·</div>`;
      const p = POTIONS[pid];
      const activeCls = (pendingPotionSlot === idx || openPotionSlot === idx) ? 'selected' : '';
      const tipAttrs = openPotionSlot === idx ? '' : `data-tip-t="${p.icon} ${p.name}" data-tip-s="点击打开操作菜单" data-tip-b="${p.desc}"`;
      return `<button class="potion-slot filled ${activeCls}" data-act="potion" data-idx="${idx}" ${tipAttrs}>${p.icon}</button>`;
    }).join('');

    let potionPopoverHtml = '';
    if (openPotionSlot >= 0 && run.potions[openPotionSlot]) {
      const pdef = POTIONS[run.potions[openPotionSlot]];
      if (pdef) {
        const st = Engine.state;
        const inCombatPlayer = st.screen === 'combat' && st.combat && st.combat.phase === 'player';
        let canUse = false;
        let useLabel = '使用';
        if (pdef.target === 'passive') {
          canUse = false;
          useLabel = '被动触发';
        } else if (pdef.target === 'anytime') {
          canUse = true;
          useLabel = '使用';
        } else if (inCombatPlayer) {
          canUse = true;
          useLabel = '使用';
        } else {
          canUse = false;
          useLabel = '仅战斗可用';
        }
        const tagTxt = pdef.target === 'passive' ? '被动药剂' : pdef.target === 'anytime' ? '随时可用' : pdef.target === 'enemy' ? '单体敌机目标' : pdef.target === 'all' ? '全体敌机目标' : '自身增益';
        potionPopoverHtml = `
          <div class="potion-popover" data-potion-popover="1">
            <div class="pp-head">
              <span class="pp-icon">${pdef.icon}</span>
              <div>
                <div class="pp-name">${pdef.name}</div>
                <div class="pp-tag">${tagTxt}</div>
              </div>
            </div>
            <div class="pp-desc">${pdef.desc}</div>
            <div class="pp-actions">
              <button class="btn btn-sm ${canUse ? 'btn-primary' : ''}" data-act="potion_use" data-idx="${openPotionSlot}" ${canUse ? '' : 'disabled'}>${useLabel}</button>
              <button class="btn btn-sm btn-danger" data-act="potion_discard" data-idx="${openPotionSlot}">丢弃</button>
            </div>
          </div>`;
      }
    }

    const hexChipsHtml = (run.hextechs || []).map(h => {
      const def = HEXTECH_AUGMENTS[h.id];
      const tMeta = def && HEXTECH_TIERS[def.tier];
      if (!def || !tMeta) return '';
      const extra = (h.id === 'hx_g_last_stand' && h.used) ? '<span class="relic-cnt">已觉醒</span>' : (h.id === 'hx_s_celestial1' && h.overflowBlock > 0 ? `<span class="relic-cnt">+${h.overflowBlock}🛡</span>` : '');
      return `<div class="hex-chip hx-tier-${def.tier}" data-tip-t="${def.icon} ${def.name}" data-tip-s="${tMeta.badge} · ${def.tag}" data-tip-b="${def.desc}"><span class="hx-dot">⬡</span><span>${def.icon} ${def.name}</span>${extra}</div>`;
    }).join('');

    const relicsHtml = run.relics.map(r => {
      const def = RELICS[r.id];
      if (!def) return '';
      const showCnt = def.maxCounter ? `<span class="relic-cnt">${r.counter}/${def.maxCounter}</span>` : (r.id === 'pilot_clark' && r.used ? '<span class="relic-cnt">已用</span>' : '');
      return `<div class="relic-chip tier-${def.tier}" data-tip-t="${def.icon} ${def.name}" data-tip-s="星核遗物" data-tip-b="${def.desc}"><span>${def.icon}</span><span>${def.name}</span>${showCnt}</div>`;
    }).join('');

    const actShort = run.act <= 3 ? `M${run.act}` : `∞${run.act}`;
    const fastOn = Engine.isFastMode();
    return `
      <header class="top-hud">
        <div class="hud-group hud-left">
          <div class="hud-pilot">
            <img src="${pilot.portrait}" alt="${pilot.name}" />
            <div>
              <div class="hud-pilot-name">${pilot.name}</div>
              <div class="hud-pilot-cls" style="color:${arch.color}">${arch.name}</div>
            </div>
          </div>
          <div class="hud-stat hud-hp">♥ ${run.hp}/${run.maxHp}</div>
          <div class="hud-stat hud-gold">◈ ${run.gold}</div>
          <div class="hud-stat hud-floor">🗼 <span class="hud-act-full">${actLabel} · </span><span class="hud-act-short">${actShort}·</span>${run.floor}层</div>
          ${run.ascension > 0 ? `<div class="hud-stat hud-asc">A${run.ascension}</div>` : ''}
          <div class="potion-bar">${potionsHtml}</div>
        </div>
        <div class="hud-group hud-right">
          ${Engine.state.screen !== 'map' ? `<button class="btn btn-sm" data-act="open_map_peek" title="查看星图 [M]">🗺<span class="hud-btn-txt"> 星图</span></button>` : ''}
          <button class="btn btn-sm" data-act="open_deck" title="查看牌库 [D]">🃏<span class="hud-btn-txt"> 牌库</span> <span class="hud-deck-cnt">(${run.deck.length})</span></button>
          <button class="btn btn-sm" data-act="open_guide" title="玩法攻略">📖<span class="hud-btn-txt"> 攻略</span></button>
          <button class="btn btn-sm ${fastOn ? 'btn-fast-on' : ''}" data-act="toggle_speed" title="战斗速度切换（当前 ${fastOn ? '2× 极速' : '1× 标准'}）">⚡${fastOn ? '2×' : '1×'}</button>
          <button class="btn btn-sm" data-act="toggle_mute" title="静音切换">${AudioSFX.isMuted() ? '🔇' : '🔊'}</button>
          <button class="btn btn-sm" data-act="to_title" title="保存并返回机库">🏠<span class="hud-btn-txt"> 机库</span></button>
        </div>
      </header>
      ${potionPopoverHtml}
      <div class="relic-strip">${hexChipsHtml}${hexChipsHtml && relicsHtml ? '<span class="strip-sep"></span>' : ''}${relicsHtml}</div>`;
  }

  // =========================================================================
  // TITLE / 14-PILOT CINEMATIC HANGAR SCREEN
  // =========================================================================
  function summarizeStarterDeck(deckIds) {
    const counts = new Map();
    for (const cid of deckIds) counts.set(cid, (counts.get(cid) || 0) + 1);
    return [...counts.entries()].map(([cid, cnt]) => {
      const def = CARDS[cid];
      return { id: cid, name: def ? def.name : cid, type: def ? def.type : 'skill', count: cnt };
    });
  }

  function renderTitleScreen() {
    const meta = PlatformSDK.getMeta();
    const selPilot = Engine.getPilot(Engine.state.selectedPilotId);
    const arch = ARCHETYPES[selPilot.classId];
    const startRelic = RELICS[selPilot.relicId];
    const sigDef = CARDS[selPilot.sigCard];
    const isSelCleared = !!(meta.clearedPilots && meta.clearedPilots[selPilot.id]);

    const filtered = archFilter === 'all' ? PILOTS : PILOTS.filter(p => p.classId === archFilter);
    const countBy = (cls) => PILOTS.filter(p => p.classId === cls).length;
    const tabs = [
      { id: 'all', label: `全部 (${PILOTS.length})`, color: '#b7a7ff' },
      { id: 'ironclad', label: `🔴 铁壁轰炸 (${countBy('ironclad')})`, color: ARCHETYPES.ironclad.color },
      { id: 'silent', label: `🟢 幽影潜行 (${countBy('silent')})`, color: ARCHETYPES.silent.color },
      { id: 'defect', label: `🔵 星核矩阵 (${countBy('defect')})`, color: ARCHETYPES.defect.color },
      { id: 'watcher', label: `🟣 观测神谕 (${countBy('watcher')})`, color: ARCHETYPES.watcher.color },
    ];

    const pilotTilesHtml = filtered.map(p => {
      const a = ARCHETYPES[p.classId];
      const cleared = meta.clearedPilots && meta.clearedPilots[p.id];
      return `
        <button class="pilot-tile ${p.id === selPilot.id ? 'selected' : ''} ${filtered.length <= 5 ? 'tile-wide' : ''}"
          style="--tile-cls:${a.color}" data-act="sel_pilot" data-id="${p.id}">
          <div class="pilot-tile-img-wrap">
            <img class="pilot-tile-zodiac" src="${p.zodiacIcon}" alt="${p.zodiac}" />
            <span class="pilot-tile-cls-dot" style="background:${a.color};color:${a.color}"></span>
            <img class="p-art" src="${p.portrait}" alt="${p.name}" />
            ${cleared ? `<span class="pilot-tile-win">★</span>` : ''}
          </div>
          <div class="pilot-tile-name">${p.name}</div>
          <div class="pilot-tile-sub">${p.zodiac}</div>
          <div class="pilot-tile-bar" style="background:${a.color}"></div>
        </button>`;
    }).join('');

    const deckChipsHtml = summarizeStarterDeck(selPilot.starterDeck).map(item => `
      <span class="starter-chip t-${item.type}">${item.name} <b>×${item.count}</b></span>
    `).join('');

    const archTags = arch.desc.split('·').map(s => s.trim()).filter(Boolean);
    const hasSavedRun = !!(meta.activeRun && meta.activeRun.map);
    const savedPilot = hasSavedRun ? Engine.getPilot(meta.activeRun.pilotId) : null;

    return `
      <div class="title-screen" style="--arch-color:${arch.color};--arch-glow:${arch.glow}">
        <div class="hangar-shell">
          <header class="title-topbar">
            <div class="game-logo">
              <div class="logo-emblem">⚡</div>
              <div>
                <h1>雷霆尖塔：星海驾驶员</h1>
                <p>THUNDER SPIRE · 14 位官方雷霆驾驶员 × 杀戮尖塔深度策略构筑</p>
              </div>
            </div>
            <div class="topbar-right">
              <div class="topbar-kpis">
                <span class="tk-item">🏆 <b>${meta.bestScore || 0}</b> 分</span>
                <span class="tk-item">★ <b>${Object.keys(meta.clearedPilots || {}).length}/14</b> 通关</span>
                <span class="tk-item">🗼 <b>${meta.bestFloor || 0}</b> 层</span>
              </div>
              <div class="title-tools">
                <button class="btn btn-sm" data-act="open_leaderboard">🏆 排行榜</button>
                <button class="btn btn-sm" data-act="open_achievements">🏅 成就 (${Object.keys(meta.achievements||{}).length}/${PlatformSDK.ACHIEVEMENT_DEFS.length})</button>
                <button class="btn btn-sm" data-act="open_guide">📖 攻略</button>
                <button class="btn btn-sm ${Engine.isFastMode() ? 'btn-fast-on' : ''}" data-act="toggle_speed" title="战斗速度切换（1× / 2×）">⚡${Engine.isFastMode() ? '2×' : '1×'}</button>
                <button class="btn btn-sm" data-act="toggle_mute">${AudioSFX.isMuted() ? '🔇' : '🔊'}</button>
              </div>
            </div>
          </header>

          <section class="hangar-showcase">
            <!-- Left: Dramatic Holographic Pilot Hero Stage -->
            <div class="hero-stage">
              <div class="hero-stage-bg">
                <div class="hero-orbit-ring ring-outer"></div>
                <div class="hero-orbit-ring ring-inner"></div>
                <img class="hero-zodiac-watermark" src="${selPilot.zodiacIcon}" alt="${selPilot.zodiac}" />
                <div class="hero-pedestal-glow"></div>
              </div>

              <div class="hero-stage-top">
                <span class="hero-arch-pill" style="color:${arch.color};border-color:${arch.color}">
                  <span class="hero-arch-dot" style="background:${arch.color}"></span>
                  ${arch.name} · ${arch.en}
                </span>
                <span class="hero-zodiac-pill">
                  <img src="${selPilot.zodiacIcon}" alt="${selPilot.zodiac}" />
                  ${selPilot.zodiac}
                </span>
                ${isSelCleared ? `<span class="hero-cleared-pill">★ 已征服尖塔</span>` : ''}
              </div>

              <div class="hero-portrait-frame">
                <img class="hero-stage-img" src="${selPilot.portrait}" alt="${selPilot.name}" />
              </div>

              <div class="hero-nameplate">
                <div class="hero-np-head">
                  <div class="hero-np-title">
                    <span class="hero-np-name">${selPilot.name}</span>
                    <span class="hero-np-alias">「${selPilot.title}」</span>
                  </div>
                  <div class="dossier-stats">
                    <span style="color:#ff7c8a">♥ ${selPilot.maxHp}</span>
                    <span style="color:var(--gold)">◈ ${selPilot.gold}</span>
                    <span style="color:var(--primary)">🃏 10张</span>
                  </div>
                </div>
                <div class="hero-np-lore">${selPilot.lore}</div>
              </div>
            </div>

            <!-- Right: Tactical Loadout & Launch Console -->
            <div class="hero-console">
              <div class="arch-banner">
                <div class="arch-banner-top">
                  <span class="arch-banner-title" style="color:${arch.color}">✦ ${arch.name}流派特性</span>
                  <div class="arch-tag-pills">
                    ${archTags.map(t => `<span class="arch-tag-pill">${t}</span>`).join('')}
                  </div>
                </div>
                <div class="arch-banner-desc">${selPilot.playstyle}</div>
              </div>

              <div class="loadout-split">
                <div class="loadout-left">
                  <div class="relic-showcase-card">
                    <div class="rsc-head">
                      <div class="rsc-icon">${startRelic.icon}</div>
                      <div>
                        <div class="rsc-kicker">专属星核遗物</div>
                        <div class="rsc-name">${startRelic.name}</div>
                      </div>
                    </div>
                    <div class="rsc-desc">${startRelic.desc}</div>
                  </div>

                  <div class="starter-deck-box">
                    <div class="sdb-title">🃏 初始 10 张牌组构成</div>
                    <div class="sdb-chips">${deckChipsHtml}</div>
                  </div>
                </div>

                <div class="loadout-right">
                  <div class="sig-card-label">✦ 专属王牌卡牌</div>
                  <div class="sig-card-stage">
                    ${renderCardHtml({ id: selPilot.sigCard, upgraded: false })}
                  </div>
                </div>
              </div>

              <div class="console-footer">
                <div class="mode-controls-row">
                  <div class="asc-row">
                    <div>
                      <div style="font-weight:800;font-size:12px;color:#f472b6">进阶挑战 (A0~10)</div>
                      <div style="font-size:10.5px;color:var(--muted)">已解锁 A${meta.maxAscUnlocked || 0}</div>
                    </div>
                    <div class="asc-ctrl">
                      <button class="btn btn-sm" data-act="asc_dec" ${Engine.state.selectedAscension<=0?'disabled':''}>−</button>
                      <span class="asc-val">A${Engine.state.selectedAscension}</span>
                      <button class="btn btn-sm" data-act="asc_inc" ${Engine.state.selectedAscension>=(meta.maxAscUnlocked||0)?'disabled':''}>+</button>
                    </div>
                  </div>
                  <button class="hex-mode-toggle ${Engine.state.selectedHextech ? 'on' : ''}" data-act="toggle_hextech"
                    data-tip-t="⬡ 星海海克斯科技 Mod" data-tip-s="${Engine.state.selectedHextech ? '已启用（推荐）' : '已关闭（原版经典）'}"
                    data-tip-b="每幕开局三选一银色/黄金/棱彩海克斯强化，且每张卡自带 1 次独立免费刷新骰子！全 38 枚超爽机制等你构筑！">
                    <div class="hmt-left">
                      <span class="hmt-hex">⬡</span>
                      <div>
                        <div class="hmt-title">海克斯强化 Mod</div>
                        <div class="hmt-sub">${Engine.state.selectedHextech ? '银/金/棱彩三选一 + 刷新' : '经典原版规则'}</div>
                      </div>
                    </div>
                    <span class="hmt-pill">${Engine.state.selectedHextech ? 'ON' : 'OFF'}</span>
                  </button>
                </div>

                <div class="launch-actions ${hasSavedRun ? 'has-resume' : ''}">
                  <button class="btn btn-primary btn-lg btn-launch" data-act="start_run">🚀 派遣 ${selPilot.name} 攀登雷霆尖塔${Engine.state.selectedHextech ? '（海克斯）' : ''}</button>
                  ${hasSavedRun ? `<button class="btn btn-gold btn-lg" data-act="resume_run">⏩ 继续存档（${savedPilot.name} · ${meta.activeRun.floor}层 · ♥${meta.activeRun.hp}/${meta.activeRun.maxHp}）</button>` : ''}
                </div>
              </div>
            </div>
          </section>

          <footer class="roster-dock">
            <div class="roster-dock-head">
              <div class="arch-tabs">
                ${tabs.map(t => `<button class="arch-tab ${archFilter===t.id?'active':''}" style="--tab-color:${t.color}" data-act="filter_arch" data-id="${t.id}">${t.label}</button>`).join('')}
              </div>
              <div class="roster-count-hint">点击选择出击驾驶员 · 共 14 位雷霆全员</div>
            </div>
            <div class="pilot-grid ${filtered.length <= 5 ? 'is-filtered' : ''}">${pilotTilesHtml}</div>
          </footer>
        </div>
      </div>`;
  }

  // =========================================================================
  // AUTHENTIC SLAY-THE-SPIRE STAR-CHART SCROLL MAP (Tall Steep Paths, Crisp Vector Icons, Legend Highlight)
  // =========================================================================
  const MAP_SVG_ICONS = {
    monster: `<svg viewBox="0 0 28 28" class="m-glyph" aria-hidden="true"><path d="M21 5.5L18.8 6.2L9.5 17.5L10.5 18.5L21.8 9.2L22.5 7Z" fill="currentColor" opacity="0.28"/><path d="M7 5.5L9.2 6.2L18.5 17.5L17.5 18.5L6.2 9.2L5.5 7Z" fill="currentColor" opacity="0.28"/><path d="M21.5 6L9.5 18M6.5 21L9.5 18M7.2 15.8L12.2 20.8M6.5 6L18.5 18M21.5 21L18.5 18M20.8 15.8L15.8 20.8" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    elite: `<svg viewBox="0 0 28 28" class="m-glyph" aria-hidden="true"><path d="M6 7C6 11 8 12.5 9.5 13C8.5 15 9 18.5 11.5 20V22.5H16.5V20C19 18.5 19.5 15 18.5 13C20 12.5 22 11 22 7C20.2 9.2 18.6 9.8 17.4 9.5C16.2 8.2 11.8 8.2 10.6 9.5C9.4 9.8 7.8 9.2 6 7Z" fill="currentColor" opacity="0.22"/><path d="M6 7C6 11 8 12.5 9.5 13C8.5 15 9 18.5 11.5 20V22.5H16.5V20C19 18.5 19.5 15 18.5 13C20 12.5 22 11 22 7C20.2 9.2 18.6 9.8 17.4 9.5C16.2 8.2 11.8 8.2 10.6 9.5C9.4 9.8 7.8 9.2 6 7Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="11.8" cy="14.5" r="1.4" fill="currentColor"/><circle cx="16.2" cy="14.5" r="1.4" fill="currentColor"/><path d="M12.5 20V22.5M15.5 20V22.5" stroke="currentColor" stroke-width="1.6"/></svg>`,
    event: `<svg viewBox="0 0 28 28" class="m-glyph" aria-hidden="true"><path d="M10 10.2C10 7.6 11.9 6 14.3 6C16.8 6 18.5 7.5 18.5 9.8C18.5 11.6 17.4 12.7 15.7 13.7C14.5 14.4 14 15.1 14 16.5V17.4" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round"/><circle cx="14" cy="21.4" r="1.8" fill="currentColor"/></svg>`,
    shop: `<svg viewBox="0 0 28 28" class="m-glyph" aria-hidden="true"><path d="M10.5 7.5L12 10.5H16L17.5 7.5L15.2 6H12.8L10.5 7.5Z" fill="currentColor" opacity="0.3"/><path d="M10.5 7.5L12 10.5H16L17.5 7.5M11.5 10.5C8 12 7 15.2 7.4 18.5C7.8 21 10.4 22.5 14 22.5C17.6 22.5 20.2 21 20.6 18.5C21 15.2 20 12 16.5 10.5H11.5Z" fill="currentColor" opacity="0.18"/><path d="M10.5 7.5L12 10.5H16L17.5 7.5M11.5 10.5C8 12 7 15.2 7.4 18.5C7.8 21 10.4 22.5 14 22.5C17.6 22.5 20.2 21 20.6 18.5C21 15.2 20 12 16.5 10.5H11.5Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M14 13.5V19.5M11.5 16.5H16.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>`,
    rest: `<svg viewBox="0 0 28 28" class="m-glyph" aria-hidden="true"><path d="M14.2 5.5C14.8 8.8 11.2 10.6 11.2 14C11.2 16.1 12.6 17.6 14.3 17.6C16.3 17.6 17.8 15.9 17.8 13.6C17.8 11.7 16.8 10 15.9 8.8C18.5 10.2 20 12.6 20 15.2C20 18.2 17.4 20.2 14 20.2C10.5 20.2 8 18 8 14.8C8 11.2 11.4 8.6 14.2 5.5Z" fill="currentColor" opacity="0.28" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M7.5 22.5L20.5 19.8M7.5 19.8L20.5 22.5" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/></svg>`,
    chest: `<svg viewBox="0 0 28 28" class="m-glyph" aria-hidden="true"><rect x="5.5" y="8.5" width="17" height="13.5" rx="2.5" fill="currentColor" opacity="0.2" stroke="currentColor" stroke-width="2"/><path d="M5.5 14H22.5M12.5 12.5H15.5V16.5H12.5Z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>`,
  };

  function hashSeed(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return Math.abs(h);
  }

  function computeForwardReachable(map, startIds) {
    const nodeById = new Map(map.nodes.map(n => [n.id, n]));
    const vis = new Set();
    const q = [...startIds];
    while (q.length) {
      const id = q.shift();
      if (vis.has(id)) continue;
      vis.add(id);
      const n = nodeById.get(id);
      if (n && n.next) n.next.forEach(nid => { if (!vis.has(nid)) q.push(nid); });
    }
    return vis;
  }

  function updateMapHoverPreview() {
    const run = Engine.state.run;
    const map = run && run.map;
    if (!map) return;
    document.querySelectorAll('.map-node.route-hi, .map-node.route-dim').forEach(el => el.classList.remove('route-hi', 'route-dim'));
    document.querySelectorAll('.map-edge.route-hi, .map-edge.route-dim').forEach(el => el.classList.remove('route-hi', 'route-dim'));
    if (!hoveredMapNodeId) return;
    const fwd = computeForwardReachable(map, [hoveredMapNodeId]);
    if (map.currentNodeId) fwd.add(map.currentNodeId);
    document.querySelectorAll('.map-node[data-node-id]').forEach(el => {
      const nid = el.dataset.nodeId;
      if (fwd.has(nid)) el.classList.add('route-hi');
      else if (!el.classList.contains('visited')) el.classList.add('route-dim');
    });
    document.querySelectorAll('.map-edge[data-from]').forEach(el => {
      const from = el.dataset.from;
      const to = el.dataset.to;
      const inRoute = (from === map.currentNodeId && to === hoveredMapNodeId) || (fwd.has(from) && fwd.has(to) && from !== map.currentNodeId);
      if (inRoute) el.classList.add('route-hi');
      else el.classList.add('route-dim');
    });
  }

  function updateMapLegendHighlight() {
    const activeType = hoveredLegendType || pinnedLegendType;
    document.querySelectorAll('.map-node[data-node-type]').forEach(el => {
      const match = !!activeType && el.dataset.nodeType === activeType;
      el.classList.toggle('legend-hi', match);
      el.classList.toggle('legend-dim', !!activeType && !match && !el.classList.contains('visited'));
    });
    document.querySelectorAll('.map-legend-item[data-legend-type]').forEach(el => {
      el.classList.toggle('active', el.dataset.legendType === pinnedLegendType);
      el.classList.toggle('hovering', el.dataset.legendType === hoveredLegendType);
    });
  }

  function renderMapContent(map, interactive = true) {
    const run = Engine.state.run;
    const pilot = run ? Engine.getPilot(run.pilotId) : null;
    const reachable = Engine.getReachableNodeIds();
    const reachSet = new Set(reachable);
    const futureSet = computeForwardReachable(map, reachable);
    const nodeById = new Map(map.nodes.map(n => [n.id, n]));

    // Build traveled edge set from visitedPath
    const traveledEdges = new Set();
    const vp = Array.isArray(map.visitedPath) ? map.visitedPath : [];
    for (let i = 0; i < vp.length - 1; i++) {
      traveledEdges.add(`${vp[i]}->${vp[i + 1]}`);
    }

    // Generous Slay-the-Spire scroll geometry: 540 x 1140 -> steep 44°-90° climbing paths!
    const VB_W = 540;
    const VB_H = 1140;
    const colXs = [110, 216, 324, 430];
    const rowY = (r) => (r === 9 ? 94 : 1062 - r * 100);
    const seedSalt = `${map.act}_${map.bossTid || 'b'}`;
    const nodeCoord = (n) => {
      if (n.type === 'boss') {
        return { x: 270, y: rowY(9), xPct: 50, yPct: (rowY(9) / VB_H) * 100 };
      }
      const h = hashSeed(`${seedSalt}_${n.id}`);
      const jx = ((h % 19) - 9) * 1.1;       // gentle ±10px organic horizontal offset
      const jy = (((h >> 5) % 11) - 5) * 1.0; // gentle ±5px organic vertical offset
      const x = colXs[Math.max(0, Math.min(3, n.col))] + jx;
      const y = rowY(n.row) + jy;
      return { x, y, xPct: (x / VB_W) * 100, yPct: (y / VB_H) * 100 };
    };

    const coordsById = new Map();
    map.nodes.forEach(n => coordsById.set(n.id, nodeCoord(n)));

    const activeRows = new Set(reachable.map(id => nodeById.get(id)?.row).filter(r => r !== undefined));
    const names = { monster:'遭遇战', elite:'精英守卫', event:'星海奇遇', shop:'银河黑市', rest:'星港休整', chest:'星海宝箱', boss:'位面首领' };
    const textIcons = { monster:'⚔', elite:'☠', event:'?', shop:'💎', rest:'🔥', chest:'🎁', boss:'👑' };

    // Subtle left-margin floor markers (clean, zero clutter!)
    let floorRailHtml = '';
    for (let r = 0; r <= 9; r++) {
      const yPct = (rowY(r) / VB_H) * 100;
      const absFloor = (map.act - 1) * 10 + r + 1;
      const isCurRow = activeRows.has(r);
      const rowBadge = r === 9 ? 'BOSS' : `${absFloor}F`;
      floorRailHtml += `<div class="map-floor-tag ${isCurRow ? 'active' : ''} ${r === 9 ? 'is-boss' : ''}" style="top:${yPct.toFixed(3)}%">${rowBadge}</div>`;
    }

    // Build authentic Slay-the-Spire stepping-stone dotted paths (vector-trimmed + gentle natural bow!)
    const edgePaths = { dim: [], future: [], traveled: [], next: [] };
    map.nodes.forEach(n => {
      const p1 = coordsById.get(n.id);
      n.next.forEach(nid => {
        const t = nodeById.get(nid);
        if (!t) return;
        const p2 = coordsById.get(nid);
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const dist = Math.hypot(dx, dy) || 1;
        const ux = dx / dist;
        const uy = dy / dist;
        const padStart = n.type === 'boss' ? 50 : 24;
        const padEnd = t.type === 'boss' ? 66 : 24;
        const sx = p1.x + ux * padStart;
        const sy = p1.y + uy * padStart;
        const ex = p2.x - ux * padEnd;
        const ey = p2.y - uy * padEnd;
        const eh = hashSeed(`${n.id}_${t.id}`);
        const bow = ((eh % 9) - 4) * 1.9;
        const mx = (sx + ex) / 2 - uy * bow;
        const my = (sy + ey) / 2 + ux * bow;
        const d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`;

        const isTraveled = traveledEdges.has(`${n.id}->${t.id}`) || (!vp.length && n.visited && t.visited);
        const isNext = (n.id === map.currentNodeId && reachSet.has(t.id));
        const isFuture = futureSet.has(n.id) && futureSet.has(t.id);
        const bucket = isNext ? 'next' : isTraveled ? 'traveled' : isFuture ? 'future' : 'dim';
        edgePaths[bucket].push(`<path class="map-edge edge-${bucket}" data-from="${n.id}" data-to="${t.id}" d="${d}" fill="none" />`);
      });
    });
    const svgEdges = [...edgePaths.dim, ...edgePaths.future, ...edgePaths.traveled, ...edgePaths.next].join('');

    const bossTpl = (map.bossTid && ENEMY_TEMPLATES[map.bossTid]) ? ENEMY_TEMPLATES[map.bossTid] : null;
    const bossIntel = (map.bossTid && BOSS_INTEL[map.bossTid]) ? BOSS_INTEL[map.bossTid] : '';
    const bossShort = bossTpl ? bossTpl.name.replace(/\s*\[.*?\]/, '') : '位面首领';

    // Clean icon-only nodes (ONLY Boss displays a title plaque — zero repetitive Chinese text spam!)
    const nodesHtml = map.nodes.map(n => {
      const pos = coordsById.get(n.id);
      const isReach = reachSet.has(n.id);
      const isCur = n.id === map.currentNodeId;
      const isFuture = !isReach && !n.visited && futureSet.has(n.id);
      const isUnreach = !isReach && !n.visited && !isCur && !futureSet.has(n.id);
      const cls = [
        'map-node',
        `type-${n.type}`,
        n.visited ? 'visited' : '',
        isCur ? 'current' : '',
        (interactive && isReach) ? 'reachable' : '',
        (!interactive && isReach) ? 'peek-next' : '',
        isFuture ? 'future' : '',
        isUnreach ? 'unreachable' : '',
      ].filter(Boolean).join(' ');

      const absFloor = (map.act - 1) * 10 + n.row + 1;
      const tipTitle = (n.type === 'boss' && bossTpl) ? `👑 ${bossShort}` : `${textIcons[n.type]} ${names[n.type]}`;
      const tipSub = n.type === 'boss' ? `第 ${absFloor} 层 · 本幕位面首领` : `第 ${absFloor} 层`;
      const tipBody = (n.type === 'boss' && bossIntel)
        ? `${bossIntel}${interactive && isReach ? '（点击跃迁决战！）' : ''}`
        : (interactive && isReach ? '点击跃迁进入此节点！（悬停可预览前方完整航线）' : isCur ? '当前所在星域节点' : n.visited ? '已探索节点' : isFuture ? '前方可达航线节点（悬停可预览分支）' : '已错过分支');

      const innerContent = (n.type === 'boss' && bossTpl && bossTpl.sprite)
        ? `<img class="map-boss-thumb" src="${bossTpl.sprite}" alt="${bossShort}" /><span class="map-boss-crown">👑</span><span class="map-boss-nameplate">${bossShort}</span>`
        : `<span class="map-node-icon">${MAP_SVG_ICONS[n.type] || textIcons[n.type]}</span>`;

      const statusBadge = isCur && pilot
        ? `<img class="map-here-badge" src="${pilot.portrait}" alt="${pilot.name}" />`
        : (n.visited && !isCur ? `<span class="map-done-stamp">✓</span>` : '');

      const canClick = interactive && isReach;
      return `
        <button type="button" class="${cls}" data-node-id="${n.id}" data-node-type="${n.type}"
          style="left:${pos.xPct.toFixed(3)}%;top:${pos.yPct.toFixed(3)}%"
          ${canClick ? `data-act="enter_node" data-id="${n.id}"` : 'tabindex="-1"'}
          data-tip-t="${tipTitle}"
          data-tip-s="${tipSub}"
          data-tip-b="${tipBody}">
          ${innerContent}
          ${statusBadge}
        </button>`;
    }).join('');

    return `
      <div class="map-scroll-sheet">
        <div class="map-scroll-ornament top">✦ 星 域 航 图 · ACT ${map.act} ✦</div>
        <div class="map-inner">
          <svg class="map-svg" viewBox="0 0 ${VB_W} ${VB_H}" preserveAspectRatio="none">
            ${svgEdges}
          </svg>
          ${floorRailHtml}
          ${nodesHtml}
        </div>
        <div class="map-scroll-ornament bottom">▲ 向上攀登尖塔 · 拖动或滚轮浏览航线 ▲</div>
      </div>`;
  }

  function renderHextechScreen() {
    const run = Engine.state.run;
    const draft = Engine.state.hextechDraft;
    if (!run || !draft) return '';
    const tier = HEXTECH_TIERS[draft.tier] || HEXTECH_TIERS.silver;
    const pilot = Engine.getPilot(run.pilotId);
    const stageTxt = draft.stage <= 3 ? `第 ${draft.stage} 幕海克斯强化（${(run.hextechs?.length || 0) + 1}/3）` : `无尽星渊 · 第 ${draft.stage} 幕海克斯`;

    const cardsHtml = draft.choices.map((hid, idx) => {
      const aug = HEXTECH_AUGMENTS[hid];
      if (!aug) return '';
      const rerollsLeft = (draft.rerolls && draft.rerolls[idx]) || 0;
      const isClassMatch = aug.classBias && aug.classBias === run.classId;
      return `
        <div class="hex-slot-col">
          <button class="hex-card hx-tier-${aug.tier}" data-act="pick_hextech" data-idx="${idx}">
            <div class="hex-card-top">
              <span class="hex-tag-pill">${aug.tag}</span>
              ${isClassMatch ? `<span class="hex-match-pill">✦ 流派契合</span>` : ''}
            </div>
            <div class="hex-emblem-wrap">
              <div class="hex-emblem-hex"><span>${aug.icon}</span></div>
            </div>
            <div class="hex-card-name">${aug.name}</div>
            <div class="hex-card-desc">${aug.desc}</div>
            <div class="hex-card-cta">⬡ 点击装载此海克斯核心</div>
          </button>
          <button class="btn btn-sm hex-reroll-btn" data-act="reroll_hextech" data-idx="${idx}" ${rerollsLeft <= 0 ? 'disabled' : ''}>
            ${rerollsLeft > 0 ? `🎲 刷新此槽 (${rerollsLeft})` : '已刷新'}
          </button>
        </div>`;
    }).join('');

    return `
      <div class="room-center">
        <div class="room-panel hextech-panel hx-stage-${draft.tier}">
          <div class="hextech-header">
            <div class="hextech-tier-badge hx-tier-${draft.tier}">${tier.badge}</div>
            <div class="room-title" style="margin:2px 0">⬡ 星海海克斯核心抉择 · ${stageTxt}</div>
            <div class="hextech-sub">
              为驾驶员 <strong style="color:var(--gold)">${pilot.name}</strong> 装配一枚海克斯科技芯片！${tier.subtitle}
            </div>
            <div class="hextech-hint">💡 每个槽位可免费独立刷新 1 次；可随时点右上角「🗺 星图 / 🃏 牌库」对照决策</div>
          </div>
          <div class="hextech-grid">${cardsHtml}</div>
        </div>
      </div>`;
  }

  function renderBlessingScreen() {
    const run = Engine.state.run;
    const bl = Engine.state.blessing;
    const pilot = Engine.getPilot(run.pilotId);
    const arch = ARCHETYPES[pilot.classId];
    const bossTid = run.map && run.map.bossTid;
    const bossTpl = bossTid && ENEMY_TEMPLATES[bossTid];
    const bossName = bossTpl ? bossTpl.name.replace(/\s*\[.*?\]/, '') : '位面首领';

    return `
      <div class="room-center">
        <div class="room-panel blessing-panel">
          <div class="blessing-hero">
            <div class="blessing-pilot-box">
              <img src="${pilot.portrait}" alt="${pilot.name}" />
            </div>
            <div class="blessing-intro">
              <div class="room-title" style="text-align:left">🌌 星穹启航赐福 · 第 0 层</div>
              <div class="blessing-sub">
                驾驶员 <strong style="color:var(--gold)">${pilot.name}</strong>（<span style="color:${arch.color}">${arch.name}</span>）已就绪！
                本幕第 10 层位面首领已侦测：<strong style="color:#ff8e99">👑 ${bossName}</strong>。选择一项星穹赐福，制定你的开局战略：
              </div>
              <div class="blessing-tip">（可先点右上角「🗺 星图」查看航线与首领情报再选赐福）</div>
            </div>
          </div>
          <div class="blessing-grid">
            ${(bl?.options || []).map((opt, idx) => `
              <button class="blessing-card tone-${opt.tone}" data-act="choose_blessing" data-idx="${idx}">
                <div class="blessing-card-top">
                  <span class="blessing-icon">${opt.icon}</span>
                  <div class="blessing-card-head">
                    <div class="blessing-title">${opt.title}</div>
                    <span class="blessing-tag">${opt.tag}</span>
                  </div>
                </div>
                <div class="blessing-desc">${opt.desc}</div>
              </button>`).join('')}
          </div>
        </div>
      </div>`;
  }

  function renderMapScreen() {
    const run = Engine.state.run;
    const actInfos = {
      1: { name: '第 1 幕 · 外环星港', desc: '熟悉牌组循环，搜集核心输出与防御组件。第 5 层必遇星海宝箱，第 9 层休整舱，第 10 层迎战外环首领！' },
      2: { name: '第 2 幕 · 绯红要塞', desc: '敌机火力骤增且擅长多段连击与护盾联动！优先提升 AoE 清场、过牌效率与核心能力牌。' },
      3: { name: '第 3 幕 · 终焉尖塔', desc: '最终决战星域！面对时空吞噬者或觉醒星神·摩根零号，检验你构筑的终极引擎！' },
    };
    const info = actInfos[run.act] || { name: `无尽星渊 · 第 ${run.act} 幕`, desc: '突破极限的无尽星域！每层敌机持续强化，冲击全服无尽榜巅峰！' };
    const bossTid = run.map && run.map.bossTid;
    const bossTpl = bossTid && ENEMY_TEMPLATES[bossTid];
    const bossIntel = (bossTid && BOSS_INTEL[bossTid]) || '';
    const bossShort = bossTpl ? bossTpl.name.replace(/\s*\[.*?\]/, '') : '位面首领';

    const legendItems = [
      { type: 'monster', label: '遭遇战', sub: '常规敌机' },
      { type: 'elite', label: '精英守卫', sub: '必掉遗物' },
      { type: 'event', label: '星海奇遇', sub: '随机事件' },
      { type: 'shop', label: '银河黑市', sub: '购牌删牌' },
      { type: 'rest', label: '星港休整', sub: '回血/锻造' },
      { type: 'chest', label: '星海宝箱', sub: '免费遗物' },
    ];

    return `
      <div class="map-screen">
        <div class="map-stage-wrap">
          <div class="map-viewport" id="map-scroll-box">
            ${renderMapContent(run.map, true)}
          </div>
          <div class="map-float-ctrls">
            <button class="map-jump-btn" data-act="map_jump_boss" title="滚动到顶层查看首领与终段航线">👑 顶层首领</button>
            <button class="map-jump-btn" data-act="map_jump_here" title="回到当前可选楼层">📍 当前层</button>
            <button class="map-jump-btn" data-act="open_boss_intel" title="查看本幕位面首领详细机制">📋 首领情报</button>
          </div>
        </div>
        <aside class="map-sidebar">
          <div class="map-act-title">${info.name}</div>
          ${bossTpl ? `
            <div class="boss-intel-card">
              <div class="dossier-box-head">
                <span>👑 本幕首领情报</span>
                <span style="font-size:10.5px;color:#ff8e99">第 ${run.act * 10} 层</span>
              </div>
              <div class="boss-intel-body">
                <div class="boss-intel-art"><img src="${bossTpl.sprite}" alt="${bossShort}" /></div>
                <div class="boss-intel-info">
                  <div class="boss-intel-name">${bossShort}</div>
                  <div class="boss-intel-desc">${bossIntel}</div>
                </div>
              </div>
            </div>` : ''}
          <p style="font-size:11.5px;color:#cdd4f4;line-height:1.45">${info.desc}</p>
          <div class="map-legend-wrap">
            <div class="map-legend-head">🗺 图例筛选（悬停/点击高亮同类房间）</div>
            <div class="map-legend">
              ${legendItems.map(it => `
                <button type="button" class="map-legend-item type-${it.type} ${pinnedLegendType===it.type?'active':''}"
                  data-act="toggle_legend" data-id="${it.type}" data-legend-type="${it.type}">
                  <span class="mli-ico">${MAP_SVG_ICONS[it.type]}</span>
                  <span class="mli-txt"><b>${it.label}</b><small>${it.sub}</small></span>
                </button>`).join('')}
            </div>
          </div>
          <div class="dossier-box">
            <div class="dossier-box-head"><span>📊 本局进度</span></div>
            <div class="dossier-box-body">
              <div>已探索：${run.floor} 层 · 击败精英：${run.stats.elitesSlain}</div>
              <div>牌库规模：${run.deck.length} 张（升级 ${run.deck.filter(c=>c.upgraded).length} 张）</div>
              <div>星核遗物：${run.relics.length} 件${run.hextechs?.length ? ` · 海克斯：${run.hextechs.length} 枚` : ''}</div>
            </div>
          </div>
          <div style="font-size:11px;color:var(--gold);line-height:1.42">
            💡 拖动星图或滚轮浏览全塔；悬停任意节点点亮前方航线；点击金色脉冲图标即可出击！
          </div>
        </aside>
      </div>`;
  }

  // =========================================================================
  // COMBAT SCREEN
  // =========================================================================
  function renderIntentBadge(e) {
    if (!e.intent || e.hp <= 0) return '';
    const it = e.intent;
    let cls = 'i-buff', icon = '⬆', txt = it.label;
    if (it.type.includes('atk')) {
      cls = 'i-atk';
      const eff = Engine.calcEnemyIntentDamage(e, it.dmg);
      icon = it.type.includes('debuff') ? '⚔⬇' : it.type.includes('blk') ? '⚔🛡' : '⚔';
      txt = it.hits ? `${eff} × ${it.hits}` : `${eff}`;
    } else if (it.type === 'blk' || it.type === 'blk_debuff') {
      cls = 'i-blk'; icon = it.type === 'blk_debuff' ? '🛡⬇' : '🛡'; txt = `+${it.blk}`;
    } else if (it.type === 'debuff') {
      cls = 'i-debuff'; icon = '⬇'; txt = it.label;
    } else if (it.type === 'sleep') {
      cls = 'i-sleep'; icon = '💤'; txt = it.label;
    } else if (it.type === 'summon') {
      cls = 'i-buff'; icon = '📡'; txt = it.label;
    }
    const tipBody = it.desc || `${it.label}${it.dmg ? `（预计造成 ${Engine.calcEnemyIntentDamage(e, it.dmg)}${it.hits?`×${it.hits}`:''} 伤害）` : ''}`;
    return `<div class="intent-badge ${cls}" data-tip-t="敌机意图：${it.label}" data-tip-b="${tipBody}">${icon} ${txt}</div>`;
  }

  function renderCombatScreen() {
    const run = Engine.state.run;
    const cb = Engine.state.combat;
    const pilot = Engine.getPilot(run.pilotId);
    const focus = cb.playerStatus.focus || 0;

    // Wingman Orbs Rack
    let orbsHtml = '';
    if (cb.orbSlots > 0 || cb.orbs.length > 0) {
      const slots = Math.max(cb.orbSlots, cb.orbs.length);
      const items = [];
      for (let i = 0; i < slots; i++) {
        const o = cb.orbs[i];
        if (!o) {
          items.push(`<div class="orb-slot" data-tip-t="空僚机槽位" data-tip-b="生成闪电/寒冰/暗影/等离子僚机填满，溢出时自动激发最左侧僚机！">○</div>`);
        } else {
          const meta = {
            lightning: ['⚡', Math.max(0, 3 + focus), `闪电僚机：回合末打随机 ${Math.max(0,3+focus)} 伤，激发打 ${Math.max(0,8+focus)} 伤`],
            frost: ['❄', Math.max(0, 2 + focus), `寒冰僚机：回合末 +${Math.max(0,2+focus)} 护盾，激发 +${Math.max(0,5+focus)} 护盾`],
            dark: ['🕳', o.darkDmg, `暗影僚机：回合末蓄力 +${Math.max(0,6+focus)}，激发对最低血敌机造成 ${o.darkDmg} 伤`],
            plasma: ['☀️', '+1⚡', `等离子僚机：回合初 +1 能量，激发 +2 能量`],
          }[o.type];
          items.push(`<div class="orb-slot filled orb-${o.type}" data-tip-t="${meta[0]} 僚机 #${i+1}${i===0?' (最前/优先激发)':''}" data-tip-b="${meta[2]}"><span>${meta[0]}</span><span class="orb-val">${meta[1]}</span></div>`);
        }
      }
      orbsHtml = `<div class="orb-rack">${items.join('')}</div>`;
    }

    // Stance & Mantra badge
    let stanceHtml = '';
    if (cb.stance !== 'none' || cb.mantra > 0 || run.classId === 'watcher') {
      const stMap = {
        none: ['⚪ 中立姿态', ''],
        calm: ['🌊 平静姿态（退出+2⚡）', 'calm'],
        wrath: ['🔥 暴走姿态（2×伤/承伤）', 'wrath'],
        divinity: ['👑 执剑神性（3×伤害！）', 'divinity'],
      }[cb.stance];
      stanceHtml = `<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:center">
        ${cb.stance !== 'none' ? `<span class="stance-pill ${stMap[1]}">${stMap[0]}</span>` : ''}
        ${cb.mantra > 0 || pilot.id === 41 ? `<span class="stance-pill divinity" data-tip-t="执剑威慑度" data-tip-b="累计达到 10 点自动踏入「执剑神性」（本回合 3 倍伤害 + 3 能量）！">⚔ 威慑 ${cb.mantra}/10</span>` : ''}
      </div>`;
    }

    const selCard = cb.selectedCardIndex >= 0 ? cb.hand[cb.selectedCardIndex] : null;
    const pendingPotDef = (pendingPotionSlot >= 0 && run.potions[pendingPotionSlot]) ? POTIONS[run.potions[pendingPotionSlot]] : null;
    const needTarget = (selCard && CARDS[selCard.id]?.target === 'enemy') || (pendingPotDef && pendingPotDef.target === 'enemy');

    // Total incoming enemy attack damage for current turn
    const totalIncoming = cb.enemies.reduce((sum, e) => {
      if (e.hp > 0 && e.intent && e.intent.type && e.intent.type.includes('atk') && e.intent.dmg) {
        return sum + Engine.calcEnemyIntentDamage(e, e.intent.dmg) * (e.intent.hits || 1);
      }
      return sum;
    }, 0);

    let incomingBannerHtml = '';
    if (totalIncoming > 0) {
      if (cb.block >= totalIncoming) {
        incomingBannerHtml = `<div class="tactical-pill incoming-safe" data-tip-t="本回合来袭总伤害" data-tip-b="敌方合计造成 ${totalIncoming} 点攻击伤害，当前 ${cb.block} 点护盾已完全格挡！">🛡 来袭 ${totalIncoming} · 已完全格挡</div>`;
      } else {
        const deficit = totalIncoming - cb.block;
        incomingBannerHtml = `<div class="tactical-pill incoming-danger" data-tip-t="本回合来袭总伤害" data-tip-b="敌方合计攻击 ${totalIncoming} 点，当前护盾 ${cb.block}，预计损失 -${deficit} HP！">⚠ 来袭 ${totalIncoming} · 预计掉血 -${deficit}</div>`;
      }
    }

    let targetPromptHtml = '';
    if (selCard && CARDS[selCard.id]) {
      const cardName = CARDS[selCard.id].name + (selCard.upgraded ? '+' : '');
      targetPromptHtml = `<div class="tactical-pill targeting-prompt">🎯 请选择一名敌机作为【${cardName}】的目标（点空白/Esc取消）</div>`;
    } else if (pendingPotDef) {
      targetPromptHtml = `<div class="tactical-pill targeting-prompt">🎯 请选择一名敌机作为【${pendingPotDef.name}】的目标（点空白/Esc取消）</div>`;
    }

    const hoverEnemyObj = hoveredEnemyUid ? cb.enemies.find(e => e.uid === hoveredEnemyUid && e.hp > 0) : null;
    const nowPhase = performance.now() - animEpoch;
    const pilotFloatDelay = -((nowPhase % 3200) / 1000);
    const enemyFloatDelay = -((nowPhase % 2800) / 1000);

    const enemiesHtml = cb.enemies.map((e, eIdx) => {
      const hpPct = Math.max(0, Math.min(100, (e.hp / e.maxHp) * 100));
      let specBadge = '';
      if (typeof e.timeWarp === 'number') specBadge = `<div class="enemy-special-badge" data-tip-t="时空法则" data-tip-b="每打出 12 张牌强制结束回合且 Boss +2 火力！">⏰ 时钟 ${e.timeWarp}/12</div>`;
      else if (e.mode === 'offense' && e.modeShift > 0) specBadge = `<div class="enemy-special-badge" data-tip-t="形态切换阈值" data-tip-b="再造成 ${e.modeShift} 点血量伤害即可打断重炮迫使其进入防御态！">⚙ 切换阈值 ${e.modeShift}</div>`;
      else if (e.asleep > 0) specBadge = `<div class="enemy-special-badge">💤 休眠中 (${e.asleep})</div>`;
      else if (e.phase === 1) specBadge = `<div class="enemy-special-badge">✦ 一阶段（拥有觉醒复活）</div>`;
      else if (e.phase === 2) specBadge = `<div class="enemy-special-badge" style="color:#ff6b7a">🔥 二阶段·星神觉醒</div>`;
      if (e.prismaticResonance > 0) {
        specBadge += `<div class="enemy-special-badge hx-res-badge" data-tip-t="🌈 棱彩海克斯共鸣" data-tip-b="因你持有 ${e.prismaticResonance} 枚棱彩海克斯，该强敌最大生命提升 +${e.prismaticResonance * 15}%！">🌈 棱彩共鸣 +${e.prismaticResonance * 15}%HP</div>`;
      }
      const eDelay = (enemyFloatDelay - eIdx * 0.45).toFixed(3);

      return `
        <div class="enemy-unit ${e.hp<=0?'dead':''} ${e.isBoss?'is-boss':''} ${needTarget && e.hp>0?'targetable':''} ${cb.actingEnemyUid===e.uid?'acting':''}"
          data-uid="${e.uid}" data-act="click_enemy">
          <div class="enemy-preview-host"></div>
          ${renderIntentBadge(e)}
          <div class="enemy-sprite-wrap">
            <img src="${e.sprite}" alt="${e.name}" style="animation-delay:${eDelay}s" />
          </div>
          <div class="enemy-name">${e.name}</div>
          ${specBadge}
          <div class="hp-bar-box ${e.block>0?'has-block':''}">
            ${e.block > 0 ? `<div class="block-badge">${e.block}</div>` : ''}
            <div class="hp-fill" style="width:${hpPct}%"></div>
            <div class="hp-text">${e.hp} / ${e.maxHp}</div>
          </div>
          <div class="status-row">${renderStatusPills(e.status)}</div>
        </div>`;
    }).join('');

    const handDenseCls = cb.hand.length >= 9 ? 'super-dense' : cb.hand.length >= 7 ? 'dense' : '';
    const handHtml = cb.hand.map((inst, idx) => {
      const n = cb.hand.length;
      const mid = (n - 1) / 2;
      const rot = (idx - mid) * (n >= 8 ? 2.2 : 3.2);
      const lift = Math.abs(idx - mid) * 3.5;
      return renderCardHtml(inst, {
        combat: cb,
        selected: idx === cb.selectedCardIndex,
        hotkey: idx < 9 ? idx + 1 : null,
        hoverEnemy: idx === cb.selectedCardIndex ? hoverEnemyObj : null,
        attrs: `data-act="click_hand" data-idx="${idx}" style="--card-i:${idx};--card-lift:${lift}px;--card-rot:${rot}deg;transform:translateY(${lift}px) rotate(${rot}deg);z-index:${idx+1}"`
      });
    }).join('');

    const hpPct = Math.max(0, Math.min(100, (run.hp / run.maxHp) * 100));

    // Smart End-Turn readiness & soft misclick double-confirm guard
    const hasPlayableCard = hasPlayableHandCard(cb);
    const endTurnReady = cb.phase === 'player' && !hasPlayableCard;
    const confirmingEnd = cb.phase === 'player' && cb.energy >= 2 && hasPlayableCard && Date.now() < endTurnConfirmUntil;
    let endTurnHtml = '敌机行动...';
    if (cb.phase === 'player') {
      if (!hasPlayableCard) {
        endTurnHtml = `<span>结束回合 [E] ✓</span>`;
      } else if (confirmingEnd) {
        endTurnHtml = `<span class="et-confirm-txt">余 ${cb.energy}⚡ · 再点确认结束</span>`;
      } else if (cb.energy > 0) {
        endTurnHtml = `<span>结束回合 [E]</span><span class="et-rem">(余${cb.energy}⚡)</span>`;
      } else {
        endTurnHtml = `<span>结束回合 [E]</span>`;
      }
    }

    const arenaFlashCls = pendingStanceFlash ? `arena-flash-${pendingStanceFlash}` : '';
    const shieldPulseCls = pendingShieldPulse ? 'shield-pulse' : '';
    const pilotLungeCls = pendingPilotLunge ? 'pilot-lunge' : '';
    const turnEnterCls = pendingTurnEnter ? 'turn-enter' : '';
    pendingStanceFlash = null;
    pendingShieldPulse = false;
    pendingPilotLunge = false;
    pendingTurnEnter = false;

    const logDrawerHtml = (logDrawerOpen && cb.logs.length) ? `
      <div class="combat-log-drawer" data-log-drawer="1">
        <div class="cld-head">
          <span>📜 战斗日志（最近 ${Math.min(12, cb.logs.length)} 条）</span>
          <button class="btn btn-sm" data-act="toggle_log">✕</button>
        </div>
        <div class="cld-list">
          ${cb.logs.slice(0, 12).map((line, i) => `<div class="cld-row ${i===0?'latest':''}"><span class="cld-idx">#${cb.logs.length - i}</span><span>${line}</span></div>`).join('')}
        </div>
      </div>` : '';

    return `
      <div class="combat-screen">
        <div class="combat-banner-bar">
          ${incomingBannerHtml}
          ${targetPromptHtml || (cb.logs[0] ? `<button class="combat-log-strip ${logDrawerOpen ? 'open' : ''}" data-act="toggle_log" title="点击展开最近 12 条战斗日志">📜 <span class="log-txt">${cb.logs[0]}</span> <span class="log-caret">${logDrawerOpen ? '▲' : '▼'}</span></button>` : '')}
        </div>
        ${logDrawerHtml}
        <div class="battle-arena ${arenaFlashCls}" id="battle-drop-zone">
          <div class="arena-drop-banner" id="arena-drop-banner"></div>
          <div class="pilot-stage">
            ${orbsHtml}
            <div class="pilot-avatar-rig stance-${cb.stance} ${shieldPulseCls} ${pilotLungeCls}">
              <img class="battle-pilot-img" src="${pilot.portrait}" alt="${pilot.name}" style="animation-delay:${pilotFloatDelay.toFixed(3)}s" />
            </div>
            ${stanceHtml}
            <div class="hp-bar-box ${cb.block>0?'has-block':''}">
              ${cb.block > 0 ? `<div class="block-badge">${cb.block}</div>` : ''}
              <div class="hp-fill" style="width:${hpPct}%"></div>
              <div class="hp-text">${run.hp} / ${run.maxHp}</div>
            </div>
            <div class="status-row">${renderStatusPills(cb.playerStatus)}</div>
          </div>
          <div class="enemy-cluster">${enemiesHtml}</div>
        </div>

        <div class="hand-dock">
          <div class="dock-side">
            <div class="energy-orb" data-tip-t="星能反应堆" data-tip-b="每回合重置为 ${cb.baseEnergy} 点能量，用于打出卡牌。">
              <span class="e-num">${cb.energy}/${cb.baseEnergy}</span>
              <span class="e-lbl">ENERGY</span>
            </div>
            <button class="pile-btn" data-act="open_pile" data-pile="draw">
              <span>📚 抽牌</span><span class="p-cnt">${cb.drawPile.length}</span>
            </button>
          </div>

          <div class="hand-fan ${handDenseCls} ${turnEnterCls}">${handHtml}</div>

          <div class="dock-side">
            <button class="end-turn-btn ${endTurnReady ? 'ready-end' : ''} ${confirmingEnd ? 'confirm-end' : ''}" data-act="end_turn" ${cb.phase!=='player'?'disabled':''}>
              ${endTurnHtml}
            </button>
            <button class="pile-btn" data-act="open_pile" data-pile="discard">
              <span>♻ 弃牌</span><span class="p-cnt">${cb.discardPile.length}</span>
            </button>
            ${cb.exhaustPile.length > 0 ? `<button class="pile-btn" data-act="open_pile" data-pile="exhaust"><span>🔥 消耗</span><span class="p-cnt">${cb.exhaustPile.length}</span></button>` : ''}
          </div>
        </div>
      </div>`;
  }

  // =========================================================================
  // ROOMS: REWARD / BOSS RELIC / REST / SHOP / EVENT / RESULT
  // =========================================================================
  function renderRewardScreen() {
    const rw = Engine.state.reward;
    const pot = rw.potionId ? POTIONS[rw.potionId] : null;
    const potFull = Engine.state.run.potions.every(p => p !== null);

    return `
      <div class="room-center">
        <div class="room-panel">
          <div class="room-title">${rw.kind === 'chest' ? '🎁 星海宝箱开启！' : rw.kind === 'boss' ? '👑 位面首领击破！战利品结算' : '⚔ 战斗胜利！'}</div>
          <div class="reward-loot-row">
            ${rw.gold > 0 ? `<button class="btn ${rw.goldClaimed?'':'btn-gold'}" data-act="claim_gold" ${rw.goldClaimed?'disabled':''}>◈ ${rw.goldClaimed ? `已拾取 ${rw.gold} 星币` : `拾取 ${rw.gold} 星币`}</button>` : ''}
            ${rw.relics.map(r => `<div class="relic-chip tier-${r.tier}" style="padding:7px 12px;font-size:13px">${r.icon} 已获遗物：<strong>${r.name}</strong>（${r.desc}）</div>`).join('')}
            ${pot ? `<button class="btn ${rw.potionClaimed?'':'btn-primary'}" data-act="claim_potion" ${rw.potionClaimed||potFull?'disabled':''}>${pot.icon} ${rw.potionClaimed ? '已装填药剂' : potFull ? `药剂槽已满 (${pot.name})` : `拾取：${pot.name}`}</button>` : ''}
          </div>

          ${!rw.cardClaimed && rw.cards.length ? `
            <div class="room-sub">选择 1 张卡牌加入你的牌库（精简牌库也是高阶策略，可跳过）</div>
            <div class="card-choices-row">
              ${rw.cards.map((c, i) => renderCardHtml(c, { attrs: `data-act="claim_card" data-idx="${i}"` })).join('')}
            </div>
            <div style="display:flex;justify-content:center">
              <button class="btn btn-sm reward-skip-btn" data-act="skip_reward_card">跳过选牌（保持牌库精简）</button>
            </div>` : (rw.cards.length ? `<div class="room-sub" style="color:var(--green)">${rw.cardSkipped ? '✓ 已跳过选牌，保持牌库精简！' : '✓ 已将新卡牌收入牌库！'}</div>` : '')}

          <div style="display:flex;justify-content:center;gap:12px;margin-top:4px">
            <button class="btn btn-primary" data-act="finish_reward">
              ${rw.isBossTransition ? '👑 前往挑选 Boss 星核遗物 →' : '🗺 返回星图继续推进 →'}
            </button>
          </div>
        </div>
      </div>`;
  }

  function renderBossRelicScreen() {
    const choices = Engine.state.bossRelicChoices || [];
    return `
      <div class="room-center">
        <div class="room-panel">
          <div class="room-title">👑 选择你的 Boss 星核遗物</div>
          <div class="room-sub">强力遗物往往伴随战术代价，选定后将修复生命并跃迁至下一星域！</div>
          <div class="boss-relic-grid">
            ${choices.map(r => `
              <button class="boss-relic-card" data-act="pick_boss_relic" data-id="${r.id}">
                <div style="font-size:44px">${r.icon}</div>
                <div style="font-size:16px;font-weight:900;color:var(--gold)">${r.name}</div>
                <div style="font-size:12.5px;color:#dde2ff;line-height:1.45">${r.desc}</div>
              </button>`).join('')}
          </div>
          <div style="display:flex;justify-content:center">
            <button class="btn" data-act="pick_boss_relic" data-id="">跳过遗物，直接跃迁 →</button>
          </div>
        </div>
      </div>`;
  }

  function renderRestScreen() {
    const run = Engine.state.run;
    const healAmt = Math.round(run.maxHp * 0.30);
    const noRest = Engine.hasRelic('boss_coffee');
    const canSmith = run.deck.some(c => !c.upgraded && CARDS[c.id] && CARDS[c.id].up);

    return `
      <div class="room-center">
        <div class="room-panel">
          <div class="room-title">🔥 星港休整舱</div>
          <div class="room-sub">在危机四伏的尖塔中稍作喘息，选择一项战备操作：</div>
          <div class="rest-options">
            <button class="rest-card" data-act="rest_heal" ${noRest?'disabled':''}>
              <div class="rest-icon">💚</div>
              <div style="font-size:17px;font-weight:900;color:#4ade80">休整回复</div>
              <div style="font-size:12.5px;color:var(--muted)">${noRest ? '因「星港咖啡滤杯」无法休整回血！' : `回复 30% 最大生命（+${healAmt} HP）`}</div>
            </button>
            <button class="rest-card" data-act="rest_smith" ${!canSmith?'disabled':''}>
              <div class="rest-icon">⚒️</div>
              <div style="font-size:17px;font-weight:900;color:var(--gold)">锻造强化</div>
              <div style="font-size:12.5px;color:var(--muted)">选择牌库中任意 1 张卡牌永久升级为 +！</div>
            </button>
          </div>
          <div style="display:flex;justify-content:center">
            <button class="btn btn-sm" data-act="leave_event">直接离开 →</button>
          </div>
        </div>
      </div>`;
  }

  function renderShopScreen() {
    const run = Engine.state.run;
    const sh = Engine.state.shop;
    return `
      <div class="room-center">
        <div class="room-panel" style="max-width:980px">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
            <div class="room-title" style="text-align:left">💎 银河黑市补给站</div>
            <div style="display:flex;gap:10px;align-items:center">
              <span class="hud-stat hud-gold">持有星币：◈ ${run.gold}</span>
              <button class="btn btn-primary" data-act="leave_shop">离开黑市 →</button>
            </div>
          </div>
          ${sh.rebateMsg ? `<div class="shop-rebate-banner">${sh.rebateMsg}</div>` : ''}
          <div class="shop-grid">
            <div class="shop-cards-row">
              ${sh.cards.map((it, idx) => `
                <div class="shop-card-wrap" style="${it.sold?'opacity:0.25;pointer-events:none':''}">
                  ${renderCardHtml(it.card, { attrs: `data-act="buy_card" data-idx="${idx}"` })}
                  <div class="shop-price ${it.sale?'sale':''} ${run.gold<it.price?'cant':''}">${it.sale?'5折 ':''}◈ ${it.price}</div>
                </div>`).join('')}
            </div>
            <div class="shop-bottom-row">
              <div class="shop-box">
                <div class="shop-box-title">✦ 星核遗物</div>
                <div class="shop-item-row">
                  ${sh.relics.map((it, idx) => `
                    <button class="shop-mini-btn" data-act="buy_relic" data-idx="${idx}" ${it.sold||run.gold<it.price?'disabled':''}
                      data-tip-t="${it.relic.icon} ${it.relic.name}" data-tip-b="${it.relic.desc}">
                      <span style="font-size:22px">${it.relic.icon}</span>
                      <span>${it.relic.name}</span>
                      <span style="color:var(--gold);font-weight:900">${it.sold?'已购':'◈ '+it.price}</span>
                    </button>`).join('')}
                </div>
              </div>
              <div class="shop-box">
                <div class="shop-box-title">🧪 战术药剂</div>
                <div class="shop-item-row">
                  ${sh.potions.map((it, idx) => {
                    const p = POTIONS[it.potionId];
                    return `
                      <button class="shop-mini-btn" data-act="buy_potion" data-idx="${idx}" ${it.sold||run.gold<it.price?'disabled':''}
                        data-tip-t="${p.icon} ${p.name}" data-tip-b="${p.desc}">
                        <span style="font-size:22px">${p.icon}</span>
                        <span>${p.name}</span>
                        <span style="color:var(--gold);font-weight:900">${it.sold?'已购':'◈ '+it.price}</span>
                      </button>`;
                  }).join('')}
                </div>
              </div>
              <div class="shop-box" style="align-items:center;justify-content:center;text-align:center">
                <div class="shop-box-title">✂ 卡牌移除服务</div>
                <button class="btn btn-danger" data-act="buy_remove" ${sh.removedHere||run.gold<sh.removePrice?'disabled':''}>
                  ${sh.removedHere ? '本店已使用' : `移除 1 张牌 (◈ ${sh.removePrice})`}
                </button>
                <div style="font-size:11px;color:var(--muted)">删掉基础打击/防御是构筑强力套牌的秘诀！</div>
              </div>
            </div>
          </div>
        </div>
      </div>`;
  }

  function renderEventScreen() {
    const ev = Engine.state.event;
    const helper = { run: Engine.state.run };
    return `
      <div class="room-center">
        <div class="room-panel" style="max-width:760px">
          <div class="room-title">? ${ev.title}</div>
          <div class="event-layout">
            <div class="event-visual">
              ${ev.portrait ? `<img src="${ev.portrait}" alt="${ev.title}" />` : `<span>${ev.icon || '🌌'}</span>`}
            </div>
            <div class="event-body">
              <p style="font-size:14px;color:#dde2ff;line-height:1.55">${ev.text}</p>
              ${ev.resolvedText ? `
                <div class="dossier-box" style="border-color:var(--gold)">
                  <div class="dossier-box-head"><span>✦ 结果</span></div>
                  <div class="dossier-box-body" style="font-size:13.5px;color:#fff">${ev.resolvedText}</div>
                </div>
                <button class="btn btn-primary" data-act="leave_event">继续前进 →</button>
              ` : ev.options.map((o, idx) => `
                <button class="event-opt tone-${o.tone||'safe'}" data-act="event_opt" data-idx="${idx}" ${o.disabled && o.disabled(helper)?'disabled':''}>
                  ${o.label}
                </button>`).join('')}
            </div>
          </div>
        </div>
      </div>`;
  }

  function renderResultScreen(won) {
    const res = Engine.state.runResult;
    const run = Engine.state.run;
    const pilot = Engine.getPilot(res.pilotId);

    return `
      <div class="room-center">
        <div class="room-panel" style="max-width:820px">
          <div class="room-title" style="font-size:26px;color:${won?'var(--gold)':'#ff6b7a'}">
            ${won ? '🏆 雷霆尖塔征服成功！' : '💥 战机损毁 · 攀塔中止'}
          </div>
          <div class="room-sub">${pilot.name}（${pilot.zodiac}） · 抵达第 ${res.floor} 层 · 进阶 A${res.ascension} · 用时 ${Math.floor(res.elapsedSec/60)}分${res.elapsedSec%60}秒</div>

          <div class="score-grid">
            <div class="dossier-box">
              <div class="dossier-box-head"><span>📊 尖塔复合计分明细</span></div>
              <div class="score-list">
                ${res.breakdown.map(b => `<div class="score-row"><span>${b.label}</span><strong style="color:var(--gold)">+${b.pts}</strong></div>`).join('')}
              </div>
              <div class="score-total" style="margin-top:8px">总分：${res.score}</div>
            </div>
            <div class="dossier-box" style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;text-align:center">
              <img src="${pilot.portrait}" alt="${pilot.name}" style="max-height:124px;object-fit:contain;filter:drop-shadow(0 6px 14px rgba(0,0,0,0.7))" />
              ${(run.hextechs && run.hextechs.length) ? `
                <div class="result-hex-strip">
                  ${run.hextechs.map(h => {
                    const def = HEXTECH_AUGMENTS[h.id];
                    const tm = def && HEXTECH_TIERS[def.tier];
                    if (!def || !tm) return '';
                    return `<div class="hex-chip hx-tier-${def.tier}" data-tip-t="${def.icon} ${def.name}" data-tip-s="${tm.badge}" data-tip-b="${def.desc}"><span>⬡ ${def.icon} ${def.name}</span></div>`;
                  }).join('')}
                </div>` : ''}
              <div class="result-relic-strip">
                ${run.relics.map(r => {
                  const def = RELICS[r.id];
                  if (!def) return '';
                  return `<div class="result-relic-icon tier-${def.tier}" data-tip-t="${def.icon} ${def.name}" data-tip-s="星核遗物" data-tip-b="${def.desc}">${def.icon}</div>`;
                }).join('')}
              </div>
              <div style="font-size:12px;color:#cdd4f4">
                牌库 ${res.deckSize} 张 · 遗物 ${run.relics.length} 件 · 最高单击 ${run.stats.maxSingleHit} 伤 · 单回合最高护盾 ${run.stats.maxBlockTurn}
              </div>
              <div style="font-size:11.5px;color:var(--green)">✓ 成绩已同步至「轻舟创游」全服多维排行榜</div>
            </div>
          </div>

          <div style="display:flex;justify-content:center;gap:12px;flex-wrap:wrap">
            ${won ? `<button class="btn btn-gold" data-act="enter_endless">🌌 挑战无尽星渊（冲击无尽榜！）</button>` : ''}
            <button class="btn btn-primary" data-act="quick_restart">🔄 用 ${pilot.name} 一键重开</button>
            <button class="btn" data-act="open_leaderboard">🏆 查看全服榜单</button>
            <button class="btn" data-act="to_title">🏠 返回机库换驾驶员</button>
          </div>
        </div>
      </div>`;
  }

  // =========================================================================
  // MODALS (Picker, Deck/Pile, Map Peek, Leaderboard, Achievements, Guide)
  // =========================================================================
  function renderPickerModal() {
    const pk = Engine.state.picker;
    if (!pk) return '';
    let diffHtml = '';
    if (pk.showUpgradePreview && pk.selected.length === 1) {
      const orig = pk.cards[pk.selected[0]];
      const upCopy = { ...orig, upgraded: true };
      diffHtml = `
        <div class="upgrade-diff">
          ${renderCardHtml(orig)}
          <div style="font-size:28px;color:#4ade80;font-weight:900">➡</div>
          ${renderCardHtml(upCopy)}
        </div>`;
    }
    return `
      <div class="modal-backdrop">
        <div class="modal-box">
          <div class="modal-head">
            <div>
              <h2>${pk.title}</h2>
              <div style="font-size:12px;color:var(--muted)">${pk.subtitle}（已选 ${pk.selected.length}/${pk.maxSelect}）</div>
            </div>
            ${pk.allowCancel || pk.minSelect === 0 ? `<button class="btn btn-sm" data-act="picker_cancel">取消</button>` : ''}
          </div>
          <div class="modal-body">
            ${diffHtml}
            <div class="deck-grid">
              ${pk.cards.map((c, i) => renderCardHtml(c, { picked: pk.selected.includes(i), attrs: `data-act="picker_toggle" data-idx="${i}"` })).join('')}
            </div>
          </div>
          <div class="modal-foot">
            ${pk.allowCancel || pk.minSelect === 0 ? `<button class="btn" data-act="picker_cancel">${pk.minSelect===0?'跳过/不弃牌':'返回'}</button>` : ''}
            <button class="btn btn-primary" data-act="picker_confirm" ${pk.selected.length < pk.minSelect ? 'disabled' : ''}>确认选择</button>
          </div>
        </div>
      </div>`;
  }

  function renderActiveModal() {
    if (!activeModal) return '';
    if (activeModal.type === 'deck') {
      const fullDeck = (Engine.state.run && Engine.state.run.deck) ? Engine.state.run.deck : (activeModal.cards || []);
      let atkCnt = 0, sklCnt = 0, pwrCnt = 0, otherCnt = 0, upCnt = 0, costSum = 0, costCount = 0;
      fullDeck.forEach(c => {
        const def = CARDS[c.id];
        if (!def) return;
        if (def.type === 'attack') atkCnt++;
        else if (def.type === 'skill') sklCnt++;
        else if (def.type === 'power') pwrCnt++;
        else otherCnt++;
        if (c.upgraded) upCnt++;
        if (!def.unplayable && def.cost !== 'X' && def.cost >= 0) {
          costSum += getCardCost(c, null);
          costCount++;
        }
      });
      const avgCost = costCount > 0 ? (costSum / costCount).toFixed(1) : '0.0';
      const filtered = fullDeck.filter(c => {
        const def = CARDS[c.id];
        if (!def || deckFilter === 'all') return true;
        if (deckFilter === 'other') return def.type === 'status' || def.type === 'curse';
        return def.type === deckFilter;
      });
      const sorted = sortCardsForDisplay(filtered, true);
      const filterDefs = [
        { id: 'all', label: `全部 (${fullDeck.length})` },
        { id: 'attack', label: `⚔ 攻击 (${atkCnt})` },
        { id: 'skill', label: `🛡 技能 (${sklCnt})` },
        { id: 'power', label: `✦ 能力 (${pwrCnt})` },
        { id: 'other', label: `☠ 状态诅咒 (${otherCnt})` },
      ];
      return `
        <div class="modal-backdrop" data-act="close_modal_bg">
          <div class="modal-box">
            <div class="modal-head">
              <div>
                <h2>🃏 ${activeModal.title}（${fullDeck.length} 张）</h2>
                <div class="deck-summary-bar">攻击 ${atkCnt} · 技能 ${sklCnt} · 能力 ${pwrCnt} · 升级 ${upCnt} · 均费 ${avgCost}</div>
              </div>
              <button class="btn btn-sm" data-act="close_modal">✕ 关闭</button>
            </div>
            <div class="deck-filter-row">
              ${filterDefs.map(f => `<button class="deck-filter-pill ${deckFilter===f.id?'active':''}" data-act="deck_filter" data-id="${f.id}">${f.label}</button>`).join('')}
            </div>
            <div class="modal-body">
              ${sorted.length ? `<div class="deck-grid">${sorted.map(c => renderCardHtml(c)).join('')}</div>` : `<p style="text-align:center;color:var(--muted);padding:32px">当前筛选条件下暂无卡牌</p>`}
            </div>
          </div>
        </div>`;
    }
    if (activeModal.type === 'pile') {
      const list = activeModal.cards || [];
      return `
        <div class="modal-backdrop" data-act="close_modal_bg">
          <div class="modal-box">
            <div class="modal-head">
              <div>
                <h2>${activeModal.title}（${list.length} 张）</h2>
                ${activeModal.subtitle ? `<div class="modal-head-sub">${activeModal.subtitle}</div>` : ''}
              </div>
              <button class="btn btn-sm" data-act="close_modal">✕ 关闭</button>
            </div>
            <div class="modal-body">
              ${list.length ? `<div class="deck-grid">${list.map(c => renderCardHtml(c)).join('')}</div>` : `<p style="text-align:center;color:var(--muted);padding:32px">当前牌堆为空</p>`}
            </div>
          </div>
        </div>`;
    }
    if (activeModal.type === 'map_peek') {
      return `
        <div class="modal-backdrop" data-act="close_modal_bg">
          <div class="modal-box" style="max-width:700px">
            <div class="modal-head">
              <h2>🗺 当前星域航图预览</h2>
              <button class="btn btn-sm" data-act="close_modal">✕ 关闭</button>
            </div>
            <div class="modal-body" style="padding:8px">
              ${renderMapContent(Engine.state.run.map, false)}
            </div>
          </div>
        </div>`;
    }
    if (activeModal.type === 'achievements') {
      const unlocked = PlatformSDK.getMeta().achievements || {};
      const cnt = Object.keys(unlocked).length;
      return `
        <div class="modal-backdrop" data-act="close_modal_bg">
          <div class="modal-box">
            <div class="modal-head">
              <h2>🏅 星海成就殿堂（${cnt} / ${PlatformSDK.ACHIEVEMENT_DEFS.length}）</h2>
              <button class="btn btn-sm" data-act="close_modal">✕ 关闭</button>
            </div>
            <div class="modal-body">
              <div class="ach-grid">
                ${PlatformSDK.ACHIEVEMENT_DEFS.map(a => {
                  const ok = !!unlocked[a.key];
                  const badge = a.tier === 'platinum' ? '💎' : a.tier === 'gold' ? '🏆' : a.tier === 'silver' ? '🥈' : '🥉';
                  return `
                    <div class="ach-card ${ok?'unlocked':''}">
                      <div style="font-size:26px">${ok ? badge : '🔒'}</div>
                      <div>
                        <div style="font-weight:800;color:${ok?'var(--gold)':'#cbd5e1'}">${a.title}</div>
                        <div style="font-size:11.5px;color:var(--muted)">${a.desc}</div>
                      </div>
                    </div>`;
                }).join('')}
              </div>
            </div>
          </div>
        </div>`;
    }
    if (activeModal.type === 'leaderboard') {
      const boardDef = PlatformSDK.BOARD_DEFS.find(b => b.key === lbBoardKey) || PlatformSDK.BOARD_DEFS[0];
      const entry = lbCache[lbBoardKey];
      const meta = PlatformSDK.getMeta();
      let rowsHtml = '';
      if (!entry) {
        rowsHtml = `<tr><td colspan="4" style="text-align:center;color:var(--muted);padding:24px">正在拉取全服榜单数据...</td></tr>`;
      } else if (entry.online && entry.data) {
        const list = entry.data.records || entry.data.items || [];
        if (!list.length) {
          rowsHtml = `<tr><td colspan="4" style="text-align:center;color:var(--muted);padding:24px">本榜单暂无记录，快来夺取首位！</td></tr>`;
        } else {
          rowsHtml = list.map((r, i) => `
            <tr class="${r.isMe?'me':''}">
              <td><strong>#${r.rank || i+1}</strong></td>
              <td>${r.nickname || r.userName || '星海驾驶员'}</td>
              <td style="color:var(--gold);font-weight:800">${r.score ?? Math.round((r.durationMs||0)/1000)} ${boardDef.scoreUnit}</td>
              <td style="color:var(--muted)">${r.summary || ''}</td>
            </tr>`).join('');
        }
      } else {
        // Local fallback records
        const recs = (meta.recentRuns || []).slice(0, 10);
        rowsHtml = recs.length ? recs.map((r, i) => `
          <tr class="me">
            <td>#${i+1}</td>
            <td>本地记录 · ${r.pilotName}</td>
            <td style="color:var(--gold);font-weight:800">${r.score} 分</td>
            <td style="color:var(--muted)">${r.won?'通关':'第'+r.floor+'层'} · A${r.ascension}</td>
          </tr>`).join('') : `<tr><td colspan="4" style="text-align:center;color:var(--muted);padding:24px">本地调试模式（推送至轻舟平台后展示全服排行）。完成首局后将显示记录！</td></tr>`;
      }
      return `
        <div class="modal-backdrop" data-act="close_modal_bg">
          <div class="modal-box">
            <div class="modal-head">
              <h2>🏆 全服星海排行榜</h2>
              <button class="btn btn-sm" data-act="close_modal">✕ 关闭</button>
            </div>
            <div class="modal-body">
              <div class="lb-tabs">
                ${PlatformSDK.BOARD_DEFS.map(b => `<button class="btn btn-sm ${lbBoardKey===b.key?'btn-primary':''}" data-act="lb_tab" data-id="${b.key}">${b.title}</button>`).join('')}
              </div>
              <div style="font-size:12px;color:var(--muted);margin-bottom:10px">${boardDef.desc} ｜ 个人战绩：最高 ${meta.bestScore} 分 · 通关 ${meta.totalWins} 次 · 最高层数 ${meta.bestFloor} 层</div>
              <table class="lb-table">
                <thead><tr><th>排名</th><th>驾驶员</th><th>成绩</th><th>战报摘要</th></tr></thead>
                <tbody>${rowsHtml}</tbody>
              </table>
            </div>
          </div>
        </div>`;
    }
    if (activeModal.type === 'confirm_leave') {
      return `
        <div class="modal-backdrop" data-act="close_modal_bg">
          <div class="modal-box" style="max-width:460px">
            <div class="modal-head">
              <h2>⚠ 正在战斗中 · 返回机库确认</h2>
              <button class="btn btn-sm" data-act="close_modal">✕</button>
            </div>
            <div class="modal-body" style="display:flex;flex-direction:column;gap:14px">
              <p style="font-size:13.5px;color:#dde2ff;line-height:1.55">
                当前处于战斗中：返回机库会重置本场战斗，但你的层数、牌库与遗物已云端保存，可随时继续！
              </p>
              <div class="confirm-leave-actions">
                <button class="btn btn-primary" data-act="close_modal">继续战斗</button>
                <button class="btn" data-act="confirm_leave_save">保存并返回机库</button>
                <button class="btn btn-danger" data-act="confirm_leave_forfeit">放弃本局</button>
              </div>
            </div>
          </div>
        </div>`;
    }
    if (activeModal.type === 'boss_intel') {
      const run = Engine.state.run;
      const bossTid = run && run.map && run.map.bossTid;
      const bossTpl = bossTid && ENEMY_TEMPLATES[bossTid];
      const bossIntel = (bossTid && BOSS_INTEL[bossTid]) || '强大的位面首领正镇守本幕终点，请做好万全准备！';
      const bossShort = bossTpl ? bossTpl.name.replace(/\s*\[.*?\]/, '') : '位面首领';
      return `
        <div class="modal-backdrop" data-act="close_modal_bg">
          <div class="modal-box" style="max-width:460px">
            <div class="modal-head">
              <h2>👑 本幕位面首领情报</h2>
              <button class="btn btn-sm" data-act="close_modal">✕ 关闭</button>
            </div>
            <div class="modal-body" style="display:flex;flex-direction:column;align-items:center;gap:12px;text-align:center">
              ${bossTpl ? `<div class="boss-modal-art"><img src="${bossTpl.sprite}" alt="${bossShort}" /></div>` : ''}
              <div style="font-size:18px;font-weight:900;color:#ff8e99">${bossTpl ? bossTpl.name : bossShort}</div>
              ${bossTpl ? `<div class="hud-stat hud-floor">第 ${run.act * 10} 层 · 基础耐久 ${bossTpl.hp[0]}~${bossTpl.hp[1]} HP</div>` : ''}
              <div class="dossier-box" style="width:100%;text-align:left">
                <div class="dossier-box-head"><span>🎯 战术侦察警告</span></div>
                <div class="dossier-box-body" style="font-size:13px">${bossIntel}</div>
              </div>
              <button class="btn btn-primary" data-act="close_modal">了解，继续规划航线</button>
            </div>
          </div>
        </div>`;
    }
    if (activeModal.type === 'guide') {
      return `
        <div class="modal-backdrop" data-act="close_modal_bg">
          <div class="modal-box">
            <div class="modal-head">
              <h2>📖 雷霆尖塔 · 杀戮尖塔深度玩法指南</h2>
              <button class="btn btn-sm" data-act="close_modal">✕ 关闭</button>
            </div>
            <div class="modal-body" style="display:flex;flex-direction:column;gap:10px;font-size:13px;line-height:1.55">
              <div class="dossier-box">
                <div class="dossier-box-head"><span>1. 核心战斗循环与意图预判</span></div>
                <div class="dossier-box-body">每回合获得 <strong>3 点能量</strong> 并抽 5 张牌。点击卡牌（单目标敌机较多时再点目标，或直接拖拽到敌机身上）即可打出。每台敌机头顶会<strong>精确预告</strong>下回合行动（⚔攻击 / 🛡防御 / ⬆增益 / ⬇减益），请先看意图再决定叠护盾还是集火秒杀！护盾每回合重置（壁垒/残影/卡尺除外）。</div>
              </div>
              <div class="dossier-box">
                <div class="dossier-box-head"><span>2. 四大星穹流派 × 14 位雷霆驾驶员</span></div>
                <div class="dossier-box-body">
                  <div>• <strong style="color:#ff6b6b">铁壁轰炸（罗伊/巴利尔/布莱德/克拉克）</strong>：堆【火力】倍增重刃、叠高额护盾打全甲冲锋，或利用【消耗】引擎抽牌叠盾！</div>
                  <div>• <strong style="color:#4ade80">幽影潜行（莉亚/米尔娜/罗西纳/玛尔）</strong>：0费【脉冲飞刃】连击、【腐蚀】配合催化翻倍/尸爆清屏，或高频弃牌回能循环！</div>
                  <div>• <strong style="color:#38bdf8">星核矩阵（娜塔莉/塔迪斯/黛比）</strong>：在僚机槽生成【闪电/寒冰/暗影/等离子】僚机，堆【聚焦】并高频【激发】形成全自动炮阵！</div>
                  <div>• <strong style="color:#c084fc">观测神谕（罗辑/伊莲娜/维多利亚）</strong>：在【平静(退态+2能)】与【暴走(双倍伤害与承伤)】间切换，或攒满 10 点【威慑值】踏入 3 倍伤害【执剑神性】！</div>
                </div>
              </div>
              <div class="dossier-box">
                <div class="dossier-box-head"><span>3. 攀塔路线与黑市构筑秘诀</span></div>
                <div class="dossier-box-body">共 3 大幕（30 层），击败第 3 幕终焉首领即可通关并解锁<strong>进阶模式 (A1~A10)</strong> 与 <strong>无尽星渊</strong>！记住高阶铁律：① 不是每张战利品牌都要拿，保持牌库精简；② 黑市优先移除基础打击/防御；③ 精英守卫虽然凶险，但必掉强力星核遗物；④ 休整舱优先升级核心牌（如跃迁暴走、双重释放、腐蚀催化）。</div>
              </div>
              <div class="dossier-box">
                <div class="dossier-box-head"><span>4. 星海海克斯强化（Hextech Mod）</span></div>
                <div class="dossier-box-body">每幕开局（第1/2/3幕及无尽每幕）均可从 3 枚<strong>白银 / 黄金 / 棱彩</strong>海克斯核心中任选 1 枚，且<strong>每个槽位自带 1 次独立免费刷新骰子</strong>！全 38 枚超爽强化涵盖<strong>珠光莲花全牌暴击、无限火力、升级咯全库升金、伺机待发首轮零费、利滚利、背水一战</strong>及四大职业专属超频！</div>
              </div>
              <div class="dossier-box">
                <div class="dossier-box-head"><span>5. 快捷键操作</span></div>
                <div class="dossier-box-body">数字键 <code>1~9</code> 快捷选牌/出牌 ｜ <code>E</code> 结束回合 ｜ <code>D</code> 查看完整牌库 ｜ <code>M</code> 查看星图 ｜ <code>Esc</code> 取消选牌或关闭弹窗。</div>
              </div>
            </div>
          </div>
        </div>`;
    }
    return '';
  }

  function cancelPointerDrag() {
    if (!dragState) {
      dragCardIdx = -1;
      return;
    }
    if (dragState.ghostEl && dragState.ghostEl.parentNode) {
      dragState.ghostEl.parentNode.removeChild(dragState.ghostEl);
    }
    if (dragState.cardEl) {
      dragState.cardEl.classList.remove('is-dragging', 'drag-aiming');
    }
    const zone = document.getElementById('battle-drop-zone');
    if (zone) zone.classList.remove('drop-ready');
    const banner = document.getElementById('arena-drop-banner');
    if (banner) { banner.classList.remove('show'); banner.textContent = ''; }
    document.querySelectorAll('.enemy-unit.drag-target-hint').forEach(el => el.classList.remove('drag-target-hint', 'targetable'));
    dragState = null;
    dragCardIdx = -1;
    hoveredEnemyUid = null;
    updateTargetHoverPreview();
  }

  function spawnCastBurstForCard(def, x, y) {
    if (!def) return;
    const col = def.type === 'attack' ? '#ff6b7a' : def.type === 'power' ? '#ffe08a' : '#38bdf8';
    spawnBurst(x, y, col, 14);
  }

  // =========================================================================
  // MAIN RENDER
  // =========================================================================
  function render() {
    hideTip();
    cancelPointerDrag();
    hoveredHandIdx = -1;
    hoveredMapNodeId = null;
    hoveredLegendType = null;
    const st = Engine.state;
    if (st.screen !== 'map') pinnedLegendType = null;
    if (st.screen !== 'combat') {
      beams.length = 0;
      particles.length = 0;
      floaters.length = 0;
      pendingPotionSlot = -1;
      hoveredEnemyUid = null;
      logDrawerOpen = false;
    } else {
      if (pendingPotionSlot >= 0 && (!st.run || !st.run.potions[pendingPotionSlot])) pendingPotionSlot = -1;
      if (hoveredEnemyUid && (!st.combat || !st.combat.enemies.some(e => e.uid === hoveredEnemyUid && e.hp > 0))) {
        hoveredEnemyUid = null;
      }
    }
    if (openPotionSlot >= 0 && (st.screen === 'title' || !st.run || !st.run.potions[openPotionSlot])) {
      openPotionSlot = -1;
    }
    let html = '';
    if (st.screen === 'title') {
      html = renderTitleScreen();
    } else {
      html += renderTopHud(st.run);
      html += `<main class="main-stage">`;
      if (st.screen === 'blessing') html += renderBlessingScreen();
      else if (st.screen === 'hextech') html += renderHextechScreen();
      else if (st.screen === 'map') html += renderMapScreen();
      else if (st.screen === 'combat') html += renderCombatScreen();
      else if (st.screen === 'reward') html += renderRewardScreen();
      else if (st.screen === 'boss_relic') html += renderBossRelicScreen();
      else if (st.screen === 'rest') html += renderRestScreen();
      else if (st.screen === 'shop') html += renderShopScreen();
      else if (st.screen === 'event') html += renderEventScreen();
      else if (st.screen === 'victory') html += renderResultScreen(true);
      else if (st.screen === 'gameover') html += renderResultScreen(false);
      html += `</main>`;
    }
    html += renderPickerModal();
    html += renderActiveModal();
    app.innerHTML = html;

    // Position anchored potion popover below the selected slot
    if (openPotionSlot >= 0) {
      const slotEl = document.querySelector(`.potion-slot[data-act="potion"][data-idx="${openPotionSlot}"]`);
      const popEl = document.querySelector('.potion-popover');
      if (slotEl && popEl) {
        const sr = slotEl.getBoundingClientRect();
        const pr = popEl.getBoundingClientRect();
        const left = Math.max(8, Math.min(window.innerWidth - pr.width - 8, sr.left + sr.width / 2 - pr.width / 2));
        const top = Math.min(window.innerHeight - pr.height - 8, sr.bottom + 6);
        popEl.style.left = `${left}px`;
        popEl.style.top = `${top}px`;
      }
    }

    // Auto-scroll map to reachable node comfortably in lower view (works for main map & map_peek modal!)
    if (st.screen === 'map' || (activeModal && activeModal.type === 'map_peek')) {
      const box = st.screen === 'map'
        ? document.getElementById('map-scroll-box')
        : document.querySelector('.modal-backdrop .modal-body');
      const reachEl = box && (box.querySelector('.map-node.reachable') || box.querySelector('.map-node.peek-next') || box.querySelector('.map-node.current'));
      if (box && reachEl) {
        const boxRect = box.getBoundingClientRect();
        const rRect = reachEl.getBoundingClientRect();
        const relTop = (rRect.top - boxRect.top) + box.scrollTop;
        const targetY = relTop - box.clientHeight * 0.76;
        box.scrollTop = Math.max(0, targetY);
      }
      if (pinnedLegendType) updateMapLegendHighlight();
    } else if (st.screen === 'combat') {
      updateTargetHoverPreview();
    }
  }

  async function openLeaderboard(key = 'default') {
    lbBoardKey = key;
    activeModal = { type: 'leaderboard' };
    render();
    const res = await PlatformSDK.fetchLeaderboard(key);
    lbCache[key] = res;
    if (activeModal && activeModal.type === 'leaderboard') render();
  }

  // =========================================================================
  // EVENT DELEGATION (Clicks, Right-Click, Drag-and-Drop, Keyboard, Tooltips)
  // =========================================================================
  function bindEvents() {
    app.addEventListener('click', (ev) => {
      if (suppressNextClick) {
        suppressNextClick = false;
        return;
      }
      pointerPos = { x: ev.clientX, y: ev.clientY };
      const el = ev.target.closest('[data-act]');
      const inPopover = !!ev.target.closest('[data-potion-popover]');
      const inLogDrawer = !!ev.target.closest('[data-log-drawer]');
      if (!el) {
        let dirty = false;
        if (openPotionSlot >= 0 && !inPopover) { openPotionSlot = -1; dirty = true; }
        if (logDrawerOpen && !inLogDrawer) { logDrawerOpen = false; dirty = true; }
        if ((Engine.state.combat && Engine.state.combat.selectedCardIndex >= 0) || pendingPotionSlot >= 0) {
          if (Engine.state.combat) Engine.state.combat.selectedCardIndex = -1;
          pendingPotionSlot = -1;
          hoveredEnemyUid = null;
          dirty = true;
        }
        if (dirty) { AudioSFX.click(); render(); }
        return;
      }
      const act = el.dataset.act;
      const id = el.dataset.id;
      const idx = parseInt(el.dataset.idx, 10);

      // Auto-dismiss transient popovers when triggering unrelated actions
      if (openPotionSlot >= 0 && !['potion', 'potion_use', 'potion_discard'].includes(act)) {
        openPotionSlot = -1;
      }
      if (logDrawerOpen && act !== 'toggle_log') {
        logDrawerOpen = false;
      }

      switch (act) {
        case 'filter_arch': {
          archFilter = id;
          if (id !== 'all') {
            const cur = Engine.getPilot(Engine.state.selectedPilotId);
            if (!cur || cur.classId !== id) {
              const first = PILOTS.find(p => p.classId === id);
              if (first) Engine.state.selectedPilotId = first.id;
            }
          }
          AudioSFX.click();
          render();
          break;
        }
        case 'sel_pilot': Engine.selectPilot(parseInt(id, 10)); break;
        case 'asc_dec': Engine.selectAscension(Engine.state.selectedAscension - 1); break;
        case 'asc_inc': Engine.selectAscension(Engine.state.selectedAscension + 1); break;
        case 'toggle_hextech': Engine.toggleHextechMode(); break;
        case 'start_run': Engine.startNewRun(Engine.state.selectedPilotId, Engine.state.selectedAscension, Engine.state.selectedHextech); break;
        case 'resume_run': Engine.resumeSavedRun(); break;
        case 'choose_blessing': Engine.chooseBlessing(idx); break;
        case 'pick_hextech': Engine.pickHextech(idx); break;
        case 'reroll_hextech': Engine.rerollHextechSlot(idx); break;
        case 'quick_restart': Engine.startNewRun(Engine.state.run.pilotId, Engine.state.run.ascension, Engine.state.run.hextechEnabled); break;
        case 'to_title':
          if (Engine.state.screen === 'combat' && Engine.state.combat && Engine.state.combat.phase !== 'ended') {
            activeModal = { type: 'confirm_leave' };
            AudioSFX.click();
            render();
          } else {
            activeModal = null; pendingPotionSlot = -1; openPotionSlot = -1; logDrawerOpen = false;
            clearEndTurnGuard();
            Engine.abandonRunToTitle(false);
          }
          break;
        case 'confirm_leave_save':
          activeModal = null; pendingPotionSlot = -1; openPotionSlot = -1; logDrawerOpen = false;
          clearEndTurnGuard();
          Engine.abandonRunToTitle(false);
          break;
        case 'confirm_leave_forfeit':
          activeModal = null; pendingPotionSlot = -1; openPotionSlot = -1; logDrawerOpen = false;
          clearEndTurnGuard();
          Engine.abandonRunToTitle(true);
          break;
        case 'open_boss_intel':
          activeModal = { type: 'boss_intel' };
          AudioSFX.click();
          render();
          break;
        case 'toggle_mute': AudioSFX.toggleMute(); render(); break;
        case 'toggle_speed': Engine.toggleFastMode(); break;
        case 'toggle_log': logDrawerOpen = !logDrawerOpen; AudioSFX.click(); render(); break;
        case 'enter_node':
          pinnedLegendType = null;
          hoveredLegendType = null;
          Engine.enterMapNode(id);
          break;
        case 'toggle_legend':
          pinnedLegendType = (pinnedLegendType === id ? null : id);
          AudioSFX.click();
          updateMapLegendHighlight();
          break;
        case 'map_jump_boss': {
          const box = document.getElementById('map-scroll-box');
          if (box) box.scrollTo({ top: 0, behavior: 'smooth' });
          AudioSFX.click();
          break;
        }
        case 'map_jump_here': {
          const box = document.getElementById('map-scroll-box');
          const reachEl = box && (box.querySelector('.map-node.reachable') || box.querySelector('.map-node.current'));
          if (box && reachEl) {
            const boxRect = box.getBoundingClientRect();
            const rRect = reachEl.getBoundingClientRect();
            const relTop = (rRect.top - boxRect.top) + box.scrollTop;
            box.scrollTo({ top: Math.max(0, relTop - box.clientHeight * 0.76), behavior: 'smooth' });
          }
          AudioSFX.click();
          break;
        }
        case 'click_hand': {
          pendingPotionSlot = -1;
          const cb = Engine.state.combat;
          const inst = cb && cb.hand[idx];
          const def = inst && CARDS[inst.id];
          const played = Engine.playCard(idx, null);
          if (played && def) spawnCastBurstForCard(def, ev.clientX, ev.clientY - 40);
          break;
        }
        case 'click_enemy': {
          const uid = el.dataset.uid;
          if (pendingPotionSlot >= 0) {
            const slot = pendingPotionSlot;
            pendingPotionSlot = -1;
            Engine.usePotion(slot, uid);
          } else if (Engine.state.combat && Engine.state.combat.selectedCardIndex >= 0) {
            const cIdx = Engine.state.combat.selectedCardIndex;
            const inst = Engine.state.combat.hand[cIdx];
            const def = inst && CARDS[inst.id];
            const played = Engine.playCard(cIdx, uid);
            if (played && def) spawnCastBurstForCard(def, ev.clientX, ev.clientY);
          }
          break;
        }
        case 'end_turn': requestEndTurn(); break;
        case 'potion': {
          const pid = Engine.state.run && Engine.state.run.potions[idx];
          if (!pid) break;
          if (Engine.state.combat) Engine.state.combat.selectedCardIndex = -1;
          pendingPotionSlot = -1;
          openPotionSlot = (openPotionSlot === idx ? -1 : idx);
          AudioSFX.click();
          render();
          break;
        }
        case 'potion_use': {
          const pid = Engine.state.run && Engine.state.run.potions[idx];
          const pdef = pid && POTIONS[pid];
          openPotionSlot = -1;
          if (!pdef) { render(); break; }
          if (Engine.state.combat) Engine.state.combat.selectedCardIndex = -1;
          if (pdef.target === 'enemy' && Engine.state.screen === 'combat') {
            const alive = Engine.state.combat.enemies.filter(e => e.hp > 0);
            if (alive.length === 1) Engine.usePotion(idx, alive[0].uid);
            else { pendingPotionSlot = idx; AudioSFX.click(); render(); }
          } else {
            pendingPotionSlot = -1;
            Engine.usePotion(idx);
          }
          break;
        }
        case 'potion_discard':
          openPotionSlot = -1;
          if (pendingPotionSlot === idx) pendingPotionSlot = -1;
          Engine.discardPotion(idx);
          break;
        case 'claim_gold': Engine.claimRewardGold(); break;
        case 'claim_card': Engine.claimRewardCard(idx); break;
        case 'skip_reward_card': Engine.skipRewardCard(); break;
        case 'claim_potion': Engine.claimRewardPotion(); break;
        case 'finish_reward': Engine.finishRewardScreen(); break;
        case 'pick_boss_relic': Engine.pickBossRelic(id); break;
        case 'enter_endless': Engine.enterEndlessSpire(); break;
        case 'rest_heal': Engine.restHeal(); break;
        case 'rest_smith': Engine.restSmith(); break;
        case 'buy_card': Engine.buyShopCard(idx); break;
        case 'buy_relic': Engine.buyShopRelic(idx); break;
        case 'buy_potion': Engine.buyShopPotion(idx); break;
        case 'buy_remove': Engine.buyShopRemoval(); break;
        case 'leave_shop': Engine.leaveShop(); break;
        case 'event_opt': Engine.chooseEventOption(idx); break;
        case 'leave_event': Engine.leaveEvent(); break;
        case 'picker_toggle': hideTip(); Engine.togglePickerIndex(idx); break;
        case 'picker_confirm': Engine.confirmPicker(); break;
        case 'picker_cancel': Engine.cancelPicker(); break;
        case 'open_deck':
          deckFilter = 'all';
          activeModal = { type: 'deck', title: '完整牌库', cards: Engine.state.run.deck };
          AudioSFX.click(); render(); break;
        case 'deck_filter':
          deckFilter = id || 'all';
          AudioSFX.click(); render(); break;
        case 'open_pile': {
          const p = el.dataset.pile;
          const cb = Engine.state.combat;
          if (!cb) break;
          if (p === 'draw') {
            activeModal = {
              type: 'pile',
              title: '📚 抽牌堆',
              subtitle: '（按费用排序展示，不泄露抽牌顺序）',
              cards: sortCardsForDisplay(cb.drawPile, false),
            };
          } else if (p === 'discard') {
            activeModal = { type: 'pile', title: '♻ 弃牌堆', cards: cb.discardPile.slice() };
          } else {
            activeModal = { type: 'pile', title: '🔥 消耗堆', cards: cb.exhaustPile.slice() };
          }
          AudioSFX.click(); render(); break;
        }
        case 'open_map_peek': activeModal = { type: 'map_peek' }; AudioSFX.click(); render(); break;
        case 'open_leaderboard': AudioSFX.click(); openLeaderboard(lbBoardKey); break;
        case 'lb_tab': AudioSFX.click(); openLeaderboard(id); break;
        case 'open_achievements': activeModal = { type: 'achievements' }; AudioSFX.click(); render(); break;
        case 'open_guide': activeModal = { type: 'guide' }; AudioSFX.click(); render(); break;
        case 'close_modal': activeModal = null; AudioSFX.click(); render(); break;
        case 'close_modal_bg':
          if (ev.target === el) { activeModal = null; AudioSFX.click(); render(); }
          break;
      }
    });

    // Right click potion to discard, or right click anywhere in combat to cancel targeting
    app.addEventListener('contextmenu', (ev) => {
      const pot = ev.target.closest('[data-act="potion"]');
      if (pot) {
        ev.preventDefault();
        const pidx = parseInt(pot.dataset.idx, 10);
        if (pendingPotionSlot === pidx) pendingPotionSlot = -1;
        if (openPotionSlot === pidx) openPotionSlot = -1;
        Engine.discardPotion(pidx);
        return;
      }
      if (dragState) {
        ev.preventDefault();
        cancelPointerDrag();
        AudioSFX.click();
        return;
      }
      if ((Engine.state.combat && Engine.state.combat.selectedCardIndex >= 0) || pendingPotionSlot >= 0 || openPotionSlot >= 0) {
        ev.preventDefault();
        if (Engine.state.combat) Engine.state.combat.selectedCardIndex = -1;
        pendingPotionSlot = -1;
        openPotionSlot = -1;
        hoveredEnemyUid = null;
        AudioSFX.click();
        render();
      }
    });

    // Smooth Pointer-Event Card Drag-and-Drop & Authentic StS Map Click-Drag Panning
    app.addEventListener('pointerdown', (ev) => {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      const st = Engine.state;
      // Map click-and-drag scroll panning (mouse only; touch already scrolls natively!)
      if (ev.pointerType === 'mouse' && !ev.target.closest('.map-node.reachable') && !ev.target.closest('button')) {
        const mapBox = ev.target.closest('#map-scroll-box');
        if (mapBox) {
          mapPanState = { box: mapBox, startY: ev.clientY, startScroll: mapBox.scrollTop, moved: false };
          mapBox.classList.add('is-panning');
          return;
        }
      }
      if (st.screen !== 'combat' || !st.combat || st.combat.phase !== 'player' || activeModal || st.picker) return;
      const cardEl = ev.target.closest('.hand-fan .game-card.playable[data-act="click_hand"]');
      if (!cardEl) return;
      const idx = parseInt(cardEl.dataset.idx, 10);
      const inst = st.combat.hand[idx];
      const def = inst && CARDS[inst.id];
      if (!def || def.unplayable) return;
      const rect = cardEl.getBoundingClientRect();
      dragState = {
        idx,
        pointerId: ev.pointerId,
        startX: ev.clientX,
        startY: ev.clientY,
        lastX: ev.clientX,
        x: ev.clientX,
        y: ev.clientY,
        active: false,
        targetType: def.target,
        cardName: def.name + (inst.upgraded ? '+' : ''),
        cardDef: def,
        cardEl,
        ghostEl: null,
        rectW: rect.width,
        rectH: rect.height,
        readyToCast: false,
      };
    });

    function getDropThresholdY() {
      const dock = document.querySelector('.hand-dock');
      if (!dock) return window.innerHeight * 0.72;
      return dock.getBoundingClientRect().top + 22;
    }

    window.addEventListener('pointermove', (ev) => {
      pointerPos = { x: ev.clientX, y: ev.clientY };
      if (mapPanState) {
        const dy = ev.clientY - mapPanState.startY;
        if (Math.abs(dy) > 4) mapPanState.moved = true;
        mapPanState.box.scrollTop = mapPanState.startScroll - dy;
        return;
      }
      if (!dragState || ev.pointerId !== dragState.pointerId) return;
      const dx = ev.clientX - dragState.startX;
      const dy = ev.clientY - dragState.startY;
      const velX = ev.clientX - dragState.lastX;
      dragState.lastX = ev.clientX;
      dragState.x = ev.clientX;
      dragState.y = ev.clientY;

      if (!dragState.active) {
        if (Math.hypot(dx, dy) < 12) return;
        dragState.active = true;
        dragCardIdx = dragState.idx;
        if (Engine.state.combat && Engine.state.combat.selectedCardIndex >= 0) {
          Engine.state.combat.selectedCardIndex = -1;
          document.querySelectorAll('.hand-fan .game-card.selected').forEach(x => x.classList.remove('selected'));
        }
        pendingPotionSlot = -1;
        openPotionSlot = -1;
        hideTip();
        AudioSFX.hover();

        if (dragState.targetType === 'enemy') {
          dragState.cardEl.classList.add('drag-aiming');
          document.querySelectorAll('.enemy-unit:not(.dead)').forEach(el => {
            el.classList.add('targetable', 'drag-target-hint');
          });
        } else {
          dragState.cardEl.classList.add('is-dragging');
          const ghost = dragState.cardEl.cloneNode(true);
          ghost.removeAttribute('data-act');
          ghost.removeAttribute('data-kw');
          ghost.classList.remove('is-dragging', 'selected');
          ghost.classList.add('drag-ghost-card');
          ghost.style.width = `${dragState.rectW}px`;
          ghost.style.height = `${dragState.rectH}px`;
          ghost.style.left = `${ev.clientX - dragState.rectW / 2}px`;
          ghost.style.top = `${ev.clientY - dragState.rectH / 2}px`;
          document.body.appendChild(ghost);
          dragState.ghostEl = ghost;
        }
      }

      const dropY = getDropThresholdY();
      const aboveDock = ev.clientY < dropY;
      const zone = document.getElementById('battle-drop-zone');
      const banner = document.getElementById('arena-drop-banner');
      const cb = Engine.state.combat;
      const alive = cb ? cb.enemies.filter(e => e.hp > 0) : [];

      if (dragState.targetType === 'enemy') {
        const hitEl = document.elementFromPoint(ev.clientX, ev.clientY);
        const enemyEl = hitEl ? hitEl.closest('.enemy-unit:not(.dead)') : null;
        const nextUid = enemyEl ? enemyEl.dataset.uid : null;
        if (hoveredEnemyUid !== nextUid) {
          hoveredEnemyUid = nextUid;
          updateTargetHoverPreview();
        }
        const autoSolo = !enemyEl && aboveDock && alive.length === 1;
        dragState.readyToCast = !!enemyEl || autoSolo;
        if (zone) zone.classList.toggle('drop-ready', dragState.readyToCast);
        if (banner) {
          if (enemyEl) {
            const eObj = alive.find(e => e.uid === nextUid);
            banner.textContent = `🎯 松手施放【${dragState.cardName}】→ ${eObj ? eObj.name : '目标'}`;
            banner.classList.add('show');
          } else if (autoSolo) {
            banner.textContent = `🎯 松手攻击【${alive[0].name}】`;
            banner.classList.add('show');
          } else {
            banner.textContent = `🎯 拖向敌机锁定【${dragState.cardName}】目标`;
            banner.classList.add('show');
          }
        }
      } else {
        dragState.readyToCast = aboveDock;
        if (dragState.ghostEl) {
          const tilt = Math.max(-11, Math.min(11, velX * 0.45));
          dragState.ghostEl.style.left = `${ev.clientX - dragState.rectW / 2}px`;
          dragState.ghostEl.style.top = `${ev.clientY - dragState.rectH / 2}px`;
          dragState.ghostEl.style.transform = `scale(${aboveDock ? 1.06 : 0.98}) rotate(${tilt.toFixed(1)}deg)`;
          dragState.ghostEl.classList.toggle('ready-cast', aboveDock);
        }
        if (zone) zone.classList.toggle('drop-ready', aboveDock);
        if (banner) {
          if (aboveDock) {
            banner.textContent = `✨ 松手释放【${dragState.cardName}】`;
            banner.classList.add('show');
          } else {
            banner.classList.remove('show');
          }
        }
        updateTargetHoverPreview();
      }
    });

    window.addEventListener('pointerup', (ev) => {
      if (mapPanState) {
        mapPanState.box.classList.remove('is-panning');
        if (mapPanState.moved) {
          suppressNextClick = true;
          requestAnimationFrame(() => { suppressNextClick = false; });
        }
        mapPanState = null;
      }
      if (!dragState || ev.pointerId !== dragState.pointerId) return;
      const ds = dragState;
      if (!ds.active) {
        dragState = null;
        return;
      }
      suppressNextClick = true;
      requestAnimationFrame(() => { suppressNextClick = false; });

      const cb = Engine.state.combat;
      const alive = cb ? cb.enemies.filter(e => e.hp > 0) : [];
      const dropY = getDropThresholdY();
      const aboveDock = ev.clientY < dropY;
      let targetUid = null;
      let shouldPlay = false;

      if (ds.targetType === 'enemy') {
        const hitEl = document.elementFromPoint(ev.clientX, ev.clientY);
        const enemyEl = hitEl ? hitEl.closest('.enemy-unit:not(.dead)') : null;
        if (enemyEl) {
          targetUid = enemyEl.dataset.uid;
          shouldPlay = true;
        } else if (aboveDock && alive.length === 1) {
          targetUid = alive[0].uid;
          shouldPlay = true;
        }
      } else if (aboveDock) {
        shouldPlay = true;
      }

      const playIdx = ds.idx;
      const playDef = ds.cardDef;
      cancelPointerDrag();
      if (shouldPlay) {
        const played = Engine.playCard(playIdx, targetUid);
        if (played) spawnCastBurstForCard(playDef, ev.clientX, ev.clientY);
      }
    });

    window.addEventListener('pointercancel', (ev) => {
      if (dragState && ev.pointerId === dragState.pointerId) cancelPointerDrag();
    });

    window.addEventListener('pointerdown', (ev) => {
      pointerPos = { x: ev.clientX, y: ev.clientY };
    });

    // Tooltips, Card Keyword Glossary, Map Route Preview, & Enemy Target Hover Preview
    app.addEventListener('pointerover', (ev) => {
      if (dragState && dragState.active) return;
      const t = ev.target.closest('[data-tip-t]');
      if (t) {
        showTip(t.dataset.tipT, t.dataset.tipS || '', t.dataset.tipB || '', ev);
      } else {
        const kwCard = ev.target.closest('.game-card[data-kw]');
        const inUpgradeDiff = !!(kwCard && kwCard.closest('.upgrade-diff'));
        const isTargeting = Engine.state.screen === 'combat' && Engine.state.combat && (Engine.state.combat.selectedCardIndex >= 0 || pendingPotionSlot >= 0);
        if (kwCard && !inUpgradeDiff && !isTargeting && openPotionSlot < 0) {
          showKeywordTip(kwCard.dataset.kw.split(','), ev, kwCard.closest('.hand-fan') ? kwCard : null);
        }
      }
      const mapNode = ev.target.closest('.map-node[data-node-id]');
      if (mapNode && hoveredMapNodeId !== mapNode.dataset.nodeId) {
        if (mapNode.classList.contains('reachable') || mapNode.classList.contains('future') || mapNode.classList.contains('peek-next')) {
          hoveredMapNodeId = mapNode.dataset.nodeId;
          updateMapHoverPreview();
        }
      }
      const legItem = ev.target.closest('.map-legend-item[data-legend-type]');
      if (legItem && hoveredLegendType !== legItem.dataset.legendType) {
        hoveredLegendType = legItem.dataset.legendType;
        updateMapLegendHighlight();
      }
      const card = ev.target.closest('.hand-fan .game-card');
      if (card) {
        if (!ev.relatedTarget || !card.contains(ev.relatedTarget)) AudioSFX.hover();
        const cIdx = parseInt(card.dataset.idx, 10);
        if (!Number.isNaN(cIdx) && hoveredHandIdx !== cIdx) {
          hoveredHandIdx = cIdx;
          updateTargetHoverPreview();
        }
      }
      const enemy = ev.target.closest('.enemy-unit:not(.dead)');
      if (enemy && hoveredEnemyUid !== enemy.dataset.uid) {
        hoveredEnemyUid = enemy.dataset.uid;
        updateTargetHoverPreview();
      }
    });
    app.addEventListener('pointermove', (ev) => {
      if (dragState && dragState.active) return;
      moveTip(ev);
    });
    app.addEventListener('pointerout', (ev) => {
      if (dragState && dragState.active) return;
      const t = ev.target.closest('[data-tip-t]');
      if (t && (!ev.relatedTarget || !t.contains(ev.relatedTarget))) hideTip();
      const kwCard = ev.target.closest('.game-card[data-kw]');
      if (kwCard && (!ev.relatedTarget || !kwCard.contains(ev.relatedTarget))) hideTip();
      const mapNode = ev.target.closest('.map-node[data-node-id]');
      if (mapNode && (!ev.relatedTarget || !mapNode.contains(ev.relatedTarget))) {
        if (hoveredMapNodeId === mapNode.dataset.nodeId) {
          hoveredMapNodeId = null;
          updateMapHoverPreview();
        }
      }
      const legItem = ev.target.closest('.map-legend-item[data-legend-type]');
      if (legItem && (!ev.relatedTarget || !legItem.contains(ev.relatedTarget))) {
        if (hoveredLegendType === legItem.dataset.legendType) {
          hoveredLegendType = null;
          updateMapLegendHighlight();
        }
      }
      const card = ev.target.closest('.hand-fan .game-card');
      if (card && (!ev.relatedTarget || !card.contains(ev.relatedTarget))) {
        const cIdx = parseInt(card.dataset.idx, 10);
        if (hoveredHandIdx === cIdx) {
          hoveredHandIdx = -1;
          updateTargetHoverPreview();
        }
      }
      const enemy = ev.target.closest('.enemy-unit');
      if (enemy && (!ev.relatedTarget || !enemy.contains(ev.relatedTarget))) {
        if (hoveredEnemyUid === enemy.dataset.uid) {
          hoveredEnemyUid = null;
          updateTargetHoverPreview();
        }
      }
    });

    // Keyboard Shortcuts
    window.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        if (dragState) { cancelPointerDrag(); AudioSFX.click(); return; }
        if (openPotionSlot >= 0) { openPotionSlot = -1; AudioSFX.click(); render(); return; }
        if (logDrawerOpen) { logDrawerOpen = false; AudioSFX.click(); render(); return; }
        if (activeModal) { activeModal = null; render(); return; }
        if (Engine.state.picker) { Engine.cancelPicker(); return; }
        if ((Engine.state.combat && Engine.state.combat.selectedCardIndex >= 0) || pendingPotionSlot >= 0) {
          if (Engine.state.combat) Engine.state.combat.selectedCardIndex = -1;
          pendingPotionSlot = -1;
          hoveredEnemyUid = null;
          AudioSFX.click();
          render();
        }
        return;
      }
      if (activeModal || Engine.state.picker) return;
      const k = ev.key.toLowerCase();
      if (Engine.state.screen === 'combat' && Engine.state.combat?.phase === 'player') {
        if (k === 'e') { requestEndTurn(); return; }
        if (k >= '1' && k <= '9') {
          const i = parseInt(k, 10) - 1;
          if (i < Engine.state.combat.hand.length) { openPotionSlot = -1; Engine.playCard(i, null); }
        }
      }
      if (Engine.state.run && Engine.state.screen !== 'title') {
        if (k === 'd') { deckFilter = 'all'; openPotionSlot = -1; activeModal = { type: 'deck', title: '完整牌库', cards: Engine.state.run.deck }; render(); }
        if (k === 'm' && Engine.state.screen !== 'map') { openPotionSlot = -1; activeModal = { type: 'map_peek' }; render(); }
      }
    });
  }

  async function boot() {
    resizeCanvases();
    window.addEventListener('resize', resizeCanvases);
    requestAnimationFrame(animLoop);
    Engine.setListeners((st, reason) => {
      if (reason === 'turn_start') pendingTurnEnter = true;
      if (['turn_start', 'card_played', 'enemy_turn', 'combat_win', 'new_run', 'title'].includes(reason)) {
        clearEndTurnGuard();
      }
      render();
    }, handleVfx);
    bindEvents();
    render();
    await PlatformSDK.init(() => {
      if (Engine.state.screen === 'title') render();
    });
    render();
  }

  return { boot, render };
})();

window.addEventListener('DOMContentLoaded', () => UI.boot());
