// ==================== HCI-DRIVEN UI CONTROLLER (LOBBY, 100-STAGE MAP, DECK BUILDER, HUD, MODALS) ====================
import {
  UNITS, UNIT_MAP, UNIT_CATEGORIES, isUnitUnlocked, getUnitEffectiveDps,
  TITAN_FUSION_RECIPES, HYBRID_MODS, getPartnerHints, FUSED_M00_DEF,
} from './data_units.js';
import { ENEMIES } from './data_enemies.js';
import {
  CHAPTERS, buildCampaignStage, buildDailyChallenge, computeDailyScore,
  getBeijingDateStr, getBeijingCountdownStr, getRecommendedDeck, ACHIEVEMENTS,
  STAR_TECHS, getTotalCampaignStars, getActiveStarTechs, getNextUnlockPreview,
  TERRAIN_DEFS, COMMANDER_SKILLS, COMMANDER_SKILL_MAP, DEFAULT_SKILLS,
} from './data_stages.js';
import { AudioFX } from './audio.js';
import { Platform, assetUrl } from './platform.js';

const $ = (id) => document.getElementById(id);

export class GameUI {
  constructor(engine, showcase = null) {
    this.engine = engine;
    this.showcase = showcase;
    this.currentScreen = 'home';
    this.activeChapter = 1;
    this.prepStage = null;
    this.prepDeck = [];
    this.prepSkills = [...DEFAULT_SKILLS];
    this.prepCat = 'all';
    this.inspectedUnitId = 'p06';
    this.endlessSnap = null;
    this.dailyStageCache = buildDailyChallenge(getBeijingDateStr());
    this.dailyTimerInterval = null;
    this.lastInspectedUid = null;
    this.modalCancelCallback = null;

    this.bindStaticEvents();
    this.bindKeyboardShortcuts();
    this.startDailyClock();
  }

  async init() {
    Platform.onAchievementToast = (ach) => {
      this.showToast(`🏅 解锁成就：${ach.title}`, 'gold', 3000);
    };
    Platform.onSyncStatus = (ready) => {
      const el = $('cloud-status-pill');
      if (el) el.textContent = ready ? '☁ 云端已同步' : '💾 本地存档';
    };

    await Platform.initCloud();
    this.endlessSnap = await Platform.loadEndlessCheckpoint();
    this.renderHome();
    this.updateMuteButtons();
    this.showcase?.start();
  }

  showScreen(name) {
    this.currentScreen = name;
    ['home', 'battle'].forEach(s => {
      const el = $(`screen-${s}`);
      if (el) el.classList.toggle('active', s === name);
    });
    if (name === 'home') {
      this.showcase?.start();
    } else {
      this.showcase?.stop();
    }
    // Hide seed tooltip when leaving battle screen
    if (name !== 'battle') {
      this.engine.stop();
      $('seed-tooltip')?.classList.add('hidden');
      $('unit-popover')?.classList.add('hidden');
      $('hybrid-choice-popover')?.classList.add('hidden');
      $('pause-overlay')?.classList.add('hidden');
    }
  }

  showToast(msg, tone = '', durationMs = 2400) {
    const stack = $('toast-stack');
    if (!stack) return;
    // Cap to 2 simultaneous toasts so notifications NEVER obstruct modals or gameplay!
    while (stack.children.length >= 2) {
      stack.firstElementChild.remove();
    }
    const div = document.createElement('div');
    div.className = `toast ${tone}`;
    div.textContent = msg;
    stack.appendChild(div);
    setTimeout(() => {
      div.style.opacity = '0';
      div.style.transition = 'opacity 0.22s';
      setTimeout(() => div.remove(), 230);
    }, durationMs);
  }

  updateMuteButtons() {
    if ($('btn-home-mute')) $('btn-home-mute').textContent = AudioFX.muted ? '🔇 音效关' : '🔊 音效开';
    if ($('btn-battle-mute')) $('btn-battle-mute').textContent = AudioFX.muted ? '🔇' : '🔊';
  }

  startDailyClock() {
    const tick = () => {
      const today = getBeijingDateStr();
      if (this.dailyStageCache.dateStr !== today) {
        this.dailyStageCache = buildDailyChallenge(today);
        if (this.currentScreen === 'home') this.renderHome();
      }
      const subEl = $('home-daily-sub');
      if (subEl) {
        const dRec = Platform.profile.dailyRecords?.[today];
        const m = this.dailyStageCache.mutator;
        subEl.textContent = dRec
          ? `最佳 ${dRec.score.toLocaleString()}分 · ${getBeijingCountdownStr()}`
          : `${m.name} · ${getBeijingCountdownStr()}`;
      }
    };
    tick();
    this.dailyTimerInterval = setInterval(tick, 1000);
  }

  // ==================== 1. LIVING DIORAMA HOME HUB ====================
  renderHome() {
    const p = Platform.profile;
    const maxCleared = p.maxStageCleared || 0;
    const totalStars = Object.values(p.stageStars || {}).reduce((a, b) => a + b, 0);
    const nextStage = Math.min(100, maxCleared + 1);
    const nextChapter = CHAPTERS[Math.floor((nextStage - 1) / 10)];
    const unlockedCount = UNITS.filter(u => isUnitUnlocked(u, maxCleared, p.bestEndlessWave || 0)).length;

    // Commander rank title by campaign/endless progress
    const rankTitle = maxCleared >= 100 ? '终焉主宰' : maxCleared >= 70 ? '战神统帅' : maxCleared >= 40 ? '星海准将' : maxCleared >= 15 ? '王牌舰长' : '星海新锐';
    if ($('home-rank-tag')) $('home-rank-tag').textContent = rankTitle;
    if ($('home-campaign-stars')) $('home-campaign-stars').textContent = `${totalStars}/300`;
    if ($('home-unlock-count')) $('home-unlock-count').textContent = `${unlockedCount}/22`;
    if ($('home-endless-best')) $('home-endless-best').textContent = `${p.bestEndlessWave || 0}波`;
    if ($('home-campaign-progress')) $('home-campaign-progress').textContent = `${maxCleared} / 100 关`;
    if ($('home-total-kills')) $('home-total-kills').textContent = (p.totalKills || 0).toLocaleString();
    if ($('home-ach-badge')) $('home-ach-badge').textContent = `${(p.unlockedAchievements || []).length}/${ACHIEVEMENTS.length}`;
    if ($('home-codex-badge')) $('home-codex-badge').textContent = `${unlockedCount}/22`;
    const activeTechs = getActiveStarTechs(totalStars);
    if ($('home-tech-badge')) $('home-tech-badge').textContent = `${activeTechs.length}/${STAR_TECHS.length}`;

    // Bottom Dock Card 1: Campaign Continue (concise text -> zero truncation!)
    if ($('home-camp-title')) {
      $('home-camp-title').textContent = maxCleared >= 100 ? '再战第 100 关' : (maxCleared === 0 ? '开启第 1 关' : `继续第 ${nextStage} 关`);
    }
    if ($('home-camp-sub')) {
      const shortCh = nextChapter.name.replace(/^星域[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+\s*·\s*/, '').slice(0, 4);
      $('home-camp-sub').textContent = `${shortCh} · ${ENEMIES[nextChapter.boss].name}`;
    }

    // Bottom Dock Card 2: Daily Challenge
    const daily = this.dailyStageCache;
    if ($('home-daily-date')) $('home-daily-date').textContent = daily.dateStr.slice(5);
    const dRec = p.dailyRecords?.[daily.dateStr];
    if ($('home-daily-sub')) {
      $('home-daily-sub').textContent = dRec
        ? `最佳 ${dRec.score.toLocaleString()}分 · ${getBeijingCountdownStr()}`
        : `${daily.mutator.name} · ${getBeijingCountdownStr()}`;
    }

    // Bottom Dock Card 3: Endless
    const hasSnap = Boolean(this.endlessSnap && this.endlessSnap.active);
    if ($('home-endless-title')) {
      $('home-endless-title').textContent = hasSnap ? `续玩第 ${this.endlessSnap.waveNum} 波` : '无尽防线';
    }
    if ($('home-endless-sub')) {
      $('home-endless-sub').textContent = hasSnap
        ? `断点就绪 · 最高 ${p.bestEndlessWave || 0} 波`
        : `最高 ${p.bestEndlessWave || 0} 波 · 13首领循环`;
    }
    $('btn-home-endless-new')?.classList.toggle('hidden', !hasSnap);

    // Bottom Dock Card 4: 100-Stage Modal
    if ($('home-select-sub')) {
      $('home-select-sub').textContent = `10星域 · ★ ${totalStars}/300`;
    }

    // Configure Live Diorama Showcase with current chapter Boss & player's coolest Titan!
    const unlockedTitans = UNITS.filter(u => u.isTitan && !u.isInstant && isUnitUnlocked(u, maxCleared, p.bestEndlessWave || 0));
    const flagshipTitan = unlockedTitans.length ? unlockedTitans[unlockedTitans.length - 1].id : 'm03';
    this.showcase?.configure({
      bossId: daily.bossId || nextChapter.boss || 'boss11',
      titanId: flagshipTitan,
      allyIds: ['p01', 'p03'],
    });
  }

  // ==================== 2. COMPACT 100-STAGE POPUP MODAL (SMALL BLOCKS, ZERO SIDEBAR LIST) ====================
  openStagesModal(focusChapter = null) {
    const p = Platform.profile;
    const maxCleared = p.maxStageCleared || 0;
    const nextStage = Math.min(100, maxCleared + 1);
    const targetCh = focusChapter || Math.floor((nextStage - 1) / 10) + 1;
    const totalStars = Object.values(p.stageStars || {}).reduce((a, b) => a + b, 0);

    $('stages-progress-summary').textContent = `${maxCleared}/100 关 · ★ ${totalStars}/300`;

    // Compact quick-jump Roman chapter pills along top
    const roman = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ', 'Ⅷ', 'Ⅸ', 'Ⅹ'];
    const navEl = $('stages-quick-nav');
    navEl.innerHTML = CHAPTERS.map(ch =>
      `<button class="ch-jump-pill ${ch.id === targetCh ? 'active' : ''}" data-jump-ch="${ch.id}">${roman[ch.id - 1]} · ${(ch.id - 1) * 10 + 1}-${ch.id * 10}</button>`
    ).join('');

    // Render Next-Unlock Goal Banner + ALL 10 chapters × 10 compact small stage chips right inside the popup!
    const nextUnlock = getNextUnlockPreview(maxCleared, p.bestEndlessWave || 0);
    const nextTech = STAR_TECHS.find(t => totalStars < t.starsReq) || null;
    const goalStripHtml = (nextUnlock || nextTech) ? `
      <div class="stages-goal-strip">
        ${nextUnlock ? `
          <div class="sg-item">
            <img src="${assetUrl(nextUnlock.sprite)}" alt="${nextUnlock.name}" />
            <div>
              <strong>下个新机体：${nextUnlock.isTitan ? '👑 ' : ''}${nextUnlock.name}</strong>
              <span>通关第 ${nextUnlock.unlockStage - 1} 关解锁（还差 ${Math.max(1, nextUnlock.unlockStage - 1 - maxCleared)} 关）</span>
            </div>
          </div>
        ` : ''}
        ${nextTech ? `
          <div class="sg-item sg-tech" id="btn-stages-open-tech">
            <span class="sg-icon">${nextTech.icon}</span>
            <div>
              <strong>下项星海科技：${nextTech.name}</strong>
              <span>累计 ★ ${totalStars}/${nextTech.starsReq} 激活 · 点击查看科技树 →</span>
            </div>
          </div>
        ` : ''}
      </div>
    ` : '';

    const bodyEl = $('stages-compact-body');
    bodyEl.innerHTML = goalStripHtml + CHAPTERS.map(ch => {
      const start = (ch.id - 1) * 10 + 1;
      const boss = ENEMIES[ch.boss];
      let clearedInCh = 0;
      let chipsHtml = '';
      for (let i = 0; i < 10; i++) {
        const s = start + i;
        const locked = s > maxCleared + 1;
        const cleared = s <= maxCleared;
        const isCurrent = s === nextStage;
        const isBoss = i === 9;
        const isMid = i === 4;
        const st = p.stageStars?.[String(s)] || 0;
        if (cleared) clearedInCh++;
        const unlockUnits = UNITS.filter(u => u.unlockStage === s + 1);
        const starsHtml = locked
          ? '<span style="font-size:9px;opacity:.75">🔒</span>'
          : [1, 2, 3].map(n => `<span class="${n <= st ? '' : 'dim'}">★</span>`).join('');
        const unlockTip = unlockUnits.length ? ` · 通关解锁 ${unlockUnits.map(u => u.name).join('、')}` : '';
        const tip = `第 ${s} 关${isBoss ? ` [首领 ${boss.name}]` : isMid ? ' [精英试炼]' : ''}${unlockTip}`;
        chipsHtml += `
          <button class="stage-tile ${locked ? 'locked' : ''} ${cleared ? 'cleared' : ''} ${isCurrent ? 'current' : ''} ${isBoss ? 'boss' : isMid ? 'midboss' : ''}" data-stage="${s}" title="${tip}">
            ${unlockUnits.length ? '<span class="stage-unlock-dot" title="通关解锁新机体"></span>' : ''}
            ${isBoss ? '<span class="stage-corner">👑</span>' : isMid ? '<span class="stage-corner">⚔</span>' : ''}
            <span class="stage-num">${s}</span>
            <span class="stage-stars">${starsHtml}</span>
          </button>
        `;
      }
      return `
        <div class="ch-block" id="ch-block-${ch.id}">
          <div class="ch-block-head">
            <div class="ch-block-title">
              <span>${ch.name}</span>
              <span class="pill ${clearedInCh === 10 ? 'gold' : ''}" style="font-size:10px;padding:1px 7px">${clearedInCh}/10</span>
            </div>
            <div class="ch-block-boss">
              <img src="${assetUrl(boss.sprite)}" alt="${boss.name}" />
              <span>Boss ${boss.name}</span>
            </div>
          </div>
          <div class="stage-chip-row">${chipsHtml}</div>
        </div>
      `;
    }).join('');

    navEl.querySelectorAll('[data-jump-ch]').forEach(btn => {
      btn.addEventListener('click', () => {
        AudioFX.playClick();
        navEl.querySelectorAll('.ch-jump-pill').forEach(x => x.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById(`ch-block-${btn.dataset.jumpCh}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });

    bodyEl.querySelectorAll('.stage-tile:not(.locked)').forEach(tile => {
      tile.addEventListener('click', () => {
        AudioFX.playClick();
        $('stages-modal').classList.add('hidden');
        this.openPrepScreen(buildCampaignStage(Number(tile.dataset.stage)));
      });
    });
    $('btn-stages-open-tech')?.addEventListener('click', () => {
      AudioFX.playClick();
      $('stages-modal').classList.add('hidden');
      this.openStarTechModal();
    });

    $('stages-modal').classList.remove('hidden');
    requestAnimationFrame(() => {
      document.getElementById(`ch-block-${targetCh}`)?.scrollIntoView({ block: 'nearest' });
    });
  }

  // ==================== 3. PRE-BATTLE BRIEFING & 8-CARD DECK PICKER ====================
  openPrepScreen(stageConfig, endlessResumeSnap = null) {
    this.prepStage = stageConfig;
    this.pendingEndlessSnap = endlessResumeSnap;
    const p = Platform.profile;

    if (stageConfig.fixedDeck) {
      this.prepDeck = [...stageConfig.fixedDeck];
    } else {
      // Load user's saved deck filtered by unlocked units, or smart recommend
      const validSaved = (p.savedDeck || []).filter(id => {
        const u = UNIT_MAP[id];
        return u && isUnitUnlocked(u, p.maxStageCleared, p.bestEndlessWave);
      });
      this.prepDeck = validSaved.length >= 4
        ? validSaved.slice(0, 8)
        : getRecommendedDeck(stageConfig, p.maxStageCleared, p.bestEndlessWave);
    }

    if (stageConfig.fixedSkills) {
      this.prepSkills = [...stageConfig.fixedSkills];
    } else {
      const validSk = (p.savedSkills || DEFAULT_SKILLS).filter(id => Boolean(COMMANDER_SKILL_MAP[id]));
      this.prepSkills = validSk.length === 2 ? validSk : [...DEFAULT_SKILLS];
    }

    this.prepCat = 'all';
    this.inspectedUnitId = this.prepDeck[0] || 'p06';
    this.renderPrepScreen();
    $('prep-modal').classList.remove('hidden');
  }

  renderPrepScreen() {
    const st = this.prepStage;
    const p = Platform.profile;
    const isLockedDeck = Boolean(st.fixedDeck);

    $('prep-stage-title').textContent = st.title;
    $('prep-stage-sub').textContent = st.subtitle;
    $('prep-deck-count').textContent = this.prepDeck.length;
    $('prep-deck-lock-note').textContent = isLockedDeck
      ? '（今日全服统一限定编队 · 公平锁定）'
      : (() => {
        const tCount = getActiveStarTechs(getTotalCampaignStars(p)).length;
        return tCount > 0 ? `点击下方增删 · ⭐已激活 ${tCount} 项星海科技` : '点击下方机体增删';
      })();
    $('btn-prep-recommend').classList.toggle('hidden', isLockedDeck);

    // Selected 8 slots
    const slotsEl = $('prep-selected-slots');
    let slotsHtml = '';
    for (let i = 0; i < 8; i++) {
      const id = this.prepDeck[i];
      const u = id ? UNIT_MAP[id] : null;
      if (u) {
        slotsHtml += `
          <div class="sel-slot filled ${u.isTitan ? 'titan' : ''}" data-slot="${i}" title="${u.name} (${u.cost}星能)">
            <img src="${assetUrl(u.sprite)}" alt="${u.name}" />
            <span class="slot-cost">${u.cost}</span>
          </div>
        `;
      } else {
        slotsHtml += `<div class="sel-slot"><span style="font-size:10px;color:var(--text-muted)">${isLockedDeck ? '—' : `槽${i + 1}`}</span></div>`;
      }
    }
    slotsEl.innerHTML = slotsHtml;
    slotsEl.querySelectorAll('.sel-slot.filled').forEach(el => {
      el.addEventListener('click', () => {
        const idx = Number(el.dataset.slot);
        const uid = this.prepDeck[idx];
        this.inspectedUnitId = uid;
        if (!isLockedDeck) {
          this.prepDeck.splice(idx, 1);
          AudioFX.playClick();
        }
        this.renderPrepScreen();
      });
    });

    // Pre-Battle Deck Synergy & Canonical Mars Titan Fusion Combo Strip!
    const comboStrip = $('prep-combo-strip');
    if (comboStrip) {
      const deckSet = new Set(this.prepDeck);
      const assembledFusions = TITAN_FUSION_RECIPES.filter(r => deckSet.has(r.a) && deckSet.has(r.b));
      const hasFrost = deckSet.has('p08') || deckSet.has('m04');
      const hasFlame = deckSet.has('p03') || deckSet.has('p11') || deckSet.has('m06');
      const techCnt = ['p02', 'p05', 'p14', 'm03', 'm07'].filter(id => deckSet.has(id)).length;
      const hasTank = deckSet.has('p07') || deckSet.has('m01');
      const titanCnt = this.prepDeck.filter(id => UNIT_MAP[id]?.isTitan && !UNIT_MAP[id]?.isInstant).length;

      const fusionHtml = assembledFusions.length > 0
        ? `<span class="combo-lbl gold">👑 可合体:</span>` + assembledFusions.map(r => {
            const aU = UNIT_MAP[r.a], bU = UNIT_MAP[r.b];
            const res = r.resultId === 'm00' ? FUSED_M00_DEF : UNIT_MAP[r.resultId];
            return `<span class="combo-chip gold" title="${aU?.name} + ${bU?.name} ➜ ${res?.name}（${r.skillName}）：${r.passiveDesc}">${res?.name}</span>`;
          }).join('')
        : `<span class="combo-hint">💡 编入配对战机可场上合体战神（如 雷霆突击+雷霆尖锋 → 雷霆无双）</span>`;

      const synHtml = [
        { active: hasFrost && hasFlame, label: '❄️🔥冰火交响', tip: '冰霜+烈焰同场：融化增伤 +35%' },
        { active: techCnt >= 2, label: `⚡超导矩阵${techCnt < 2 ? `(${techCnt}/2)` : ''}`, tip: '≥2款穿透/激光/闪电战机：全军暴击 +16%' },
        { active: hasTank, label: '🛡️铁壁联防', tip: '壁垒正后方紧邻友机：前排减伤22%+后排攻速18%' },
        { active: titanCnt >= 2 || assembledFusions.length >= 2, label: '👑战神共鸣', tip: '≥2款常驻战神在场：全军伤害+15%/暴走充能+30%' },
      ].map(s => `<span class="combo-syn ${s.active ? 'active' : ''}" title="${s.tip}">${s.label}</span>`).join('');

      comboStrip.innerHTML = `<div class="combo-row">${fusionHtml}</div><div class="combo-row">${synHtml}</div>`;
    }

    // Commander 4-Choose-2 Active Tactical Skills
    const skBox = $('prep-skill-pills');
    if (skBox) {
      const isLockedSkills = Boolean(st.fixedSkills);
      skBox.innerHTML = COMMANDER_SKILLS.map(sk => {
        const active = this.prepSkills.includes(sk.id);
        const slotIdx = this.prepSkills.indexOf(sk.id);
        const keyBadge = slotIdx === 0 ? '[Q]' : slotIdx === 1 ? '[W]' : '';
        return `
          <button class="prep-skill-pill ${active ? 'active' : ''} ${isLockedSkills ? 'locked' : ''}" data-skid="${sk.id}" title="${sk.name} (CD ${sk.cooldown}s)：${sk.desc}">
            <span>${sk.icon} ${sk.shortName}</span>
            ${keyBadge ? `<em class="sk-key">${keyBadge}</em>` : ''}
          </button>
        `;
      }).join('');
      if (!isLockedSkills) {
        skBox.querySelectorAll('.prep-skill-pill').forEach(btn => {
          btn.addEventListener('click', () => {
            const sid = btn.dataset.skid;
            const pos = this.prepSkills.indexOf(sid);
            if (pos >= 0) {
              if (this.prepSkills.length > 1) {
                this.prepSkills.splice(pos, 1);
                AudioFX.playClick();
              }
            } else {
              if (this.prepSkills.length >= 2) this.prepSkills.shift();
              this.prepSkills.push(sid);
              AudioFX.playClick();
            }
            this.renderPrepScreen();
          });
        });
      }
    }

    // Sector Terrain Intel Chips
    const trBox = $('prep-terrain-chips');
    if (trBox) {
      const uniqueKinds = Array.from(new Set((st.terrains || []).map(t => t.kind)));
      if (uniqueKinds.length > 0) {
        trBox.innerHTML = uniqueKinds.map(k => {
          const td = TERRAIN_DEFS[k];
          if (!td) return '';
          return `<span class="terrain-chip" style="border-color:${td.color}66;color:${td.color}" title="${td.desc}">${td.icon} ${td.name}</span>`;
        }).join('');
      } else {
        trBox.innerHTML = `<span class="terrain-chip">🌌 动态星域地形（每5波轮换）</span>`;
      }
    }

    // Enemy Preview Chips (clickable to inspect exact HP/Armor/Shield & counterplay!)
    const enemies = st.previewEnemies || ['c01', 'c02', 'b01', 'a01', 'boss01'];
    const enemyBox = $('prep-enemy-chips');
    enemyBox.innerHTML = enemies.map(eid => {
      const e = ENEMIES[eid];
      if (!e) return '';
      return `
        <div class="enemy-chip ${e.isBoss || e.isElite ? 'boss' : ''}" data-eid="${eid}" title="点击查看敌机情报：${e.name}">
          <img src="${assetUrl(e.sprite)}" alt="${e.name}" />
          <span>${e.name}</span>
        </div>
      `;
    }).join('');
    enemyBox.querySelectorAll('.enemy-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        AudioFX.playClick();
        this.renderEnemyInspector(chip.dataset.eid);
      });
    });

    // Category Tabs (in Daily locked-deck mode, replace filter tabs with rich Daily Mutator Intel card!)
    const tabsEl = $('prep-cat-tabs');
    if (isLockedDeck && st.mutator) {
      const m = st.mutator;
      const bossName = st.bossId && ENEMIES[st.bossId] ? ENEMIES[st.bossId].name : '神秘首领';
      tabsEl.innerHTML = `
        <div class="daily-mutator-banner">
          <div class="dm-left">
            <span class="dm-icon">${m.icon}</span>
            <div class="dm-text">
              <strong>今日词条 · ${m.name}</strong>
              <span>${m.desc}</span>
            </div>
          </div>
          <div class="dm-pills">
            <span class="pill gold">💎 初始 ${st.startEnergy}</span>
            <span class="pill">👑 ${bossName}</span>
          </div>
        </div>
      `;
    } else {
      tabsEl.innerHTML = UNIT_CATEGORIES.map(c =>
        `<button class="cat-tab ${c.id === this.prepCat ? 'active' : ''}" data-cat="${c.id}">${c.label}</button>`
      ).join('');
      tabsEl.querySelectorAll('.cat-tab').forEach(b => {
        b.addEventListener('click', () => {
          this.prepCat = b.dataset.cat;
          this.renderPrepScreen();
        });
      });
    }

    // Roster Grid (show only fixedDeck in Daily, or full 22 roster in Campaign/Endless)
    const list = isLockedDeck
      ? this.prepDeck.map(id => UNIT_MAP[id])
      : UNITS.filter(u => this.prepCat === 'all' || u.category === this.prepCat);

    const gridEl = $('prep-unit-grid');
    gridEl.innerHTML = list.map(u => {
      const unlocked = isLockedDeck || isUnitUnlocked(u, p.maxStageCleared, p.bestEndlessWave);
      const picked = this.prepDeck.includes(u.id);
      return `
        <div class="unit-pick-card ${u.isTitan ? 'titan' : ''} ${picked ? 'picked' : ''} ${!unlocked ? 'locked' : ''}" data-uid="${u.id}">
          <span class="unit-pick-tag">${u.roleTag}</span>
          <img src="${assetUrl(u.sprite)}" alt="${u.name}" />
          <div class="unit-pick-name">${u.name}</div>
          <div class="unit-pick-sub">${unlocked ? `💎 ${u.cost}` : `🔒 破第${Math.max(1, u.unlockStage - 1)}关`}</div>
        </div>
      `;
    }).join('');

    gridEl.querySelectorAll('.unit-pick-card').forEach(card => {
      card.addEventListener('mouseenter', () => {
        this.inspectedUnitId = card.dataset.uid;
        this.renderUnitInspector();
      });
      card.addEventListener('click', () => {
        const uid = card.dataset.uid;
        this.inspectedUnitId = uid;
        const u = UNIT_MAP[uid];
        const unlocked = isLockedDeck || isUnitUnlocked(u, p.maxStageCleared, p.bestEndlessWave);
        if (!unlocked) {
          AudioFX.playError();
          const endlessHint = u.unlockEndless > 0 ? `（或无尽第 ${u.unlockEndless} 波）` : '';
          this.showToast(`通关第 ${u.unlockStage - 1} 关${endlessHint}解锁「${u.name}」`, 'warn');
          this.renderUnitInspector();
          return;
        }
        if (!isLockedDeck) {
          const pos = this.prepDeck.indexOf(uid);
          if (pos >= 0) {
            this.prepDeck.splice(pos, 1);
            AudioFX.playClick();
          } else if (this.prepDeck.length < 8) {
            this.prepDeck.push(uid);
            AudioFX.playClick();
          } else {
            AudioFX.playError();
            this.showToast('最多编入 8 款战机/战神，先点击上方卡槽移除再替换', 'warn');
          }
          this.renderPrepScreen();
        } else {
          this.renderUnitInspector();
        }
      });
    });

    this.renderUnitInspector();
  }

  renderUnitInspector() {
    const u = UNIT_MAP[this.inspectedUnitId] || UNITS[0];
    const dps1 = getUnitEffectiveDps(u, 1);
    const dps3 = getUnitEffectiveDps(u, 3);
    const partnerHints = getPartnerHints(u.id);
    const titanRecipe = u.isTitan ? TITAN_FUSION_RECIPES.find(r => r.resultId === u.id) : null;
    let fusionNoteHtml = '';
    if (titanRecipe) {
      const aU = UNIT_MAP[titanRecipe.a], bU = UNIT_MAP[titanRecipe.b];
      fusionNoteHtml = `
        <div class="insp-fusion-box">
          <strong>👑 原版战神合体配方 · ${titanRecipe.skillName}</strong>
          <div>场上将 <b>${aU?.name}</b> + <b>${bU?.name}</b> 拖拽或叠加至同格即可合体${titanRecipe.fusionFee > 0 ? `（充能 +${titanRecipe.fusionFee}）` : '（免差价）'}！</div>
        </div>
      `;
    } else if (partnerHints.length > 0) {
      const lines = partnerHints.map(h =>
        `+ <b>${h.partner.name}</b> ➜ <b class="gold">👑 ${h.titan.name}</b>（${h.recipe.skillName}）`
      ).join('<br/>');
      fusionNoteHtml = `
        <div class="insp-fusion-box">
          <strong>👑 场上战神合体路线（直接拖拽叠加！）</strong>
          <div>${lines}</div>
        </div>
      `;
    }
    $('prep-inspector').innerHTML = `
      <div class="insp-hero">
        <img src="${assetUrl(u.sprite)}" alt="${u.name}" />
        <div style="flex:1;min-width:0">
          <span class="pill ${u.isTitan ? 'gold' : ''} insp-role-pill">${u.isTitan ? '👑 战神' : '✈ 战机'} · ${u.roleTag}</span>
          <h3 style="font-size:16px;margin-top:4px">${u.name}</h3>
          <div class="sub-muted">${u.title}</div>
        </div>
        ${u.bulletSprite ? `<img src="${assetUrl(u.bulletSprite)}" alt="专属弹幕" title="原版专属弹幕样式" style="width:42px;height:42px;transform:rotate(90deg);background:rgba(12,14,22,0.9);border-radius:8px;padding:4px;border:1px solid rgba(255,224,138,0.35)" />` : ''}
      </div>
      <div class="insp-stats-grid">
        <div class="stat-cell"><span>部署星能</span><strong class="gold">💎 ${u.cost}</strong></div>
        <div class="stat-cell"><span>冷却时间</span><strong>${u.cooldown}s</strong></div>
        <div class="stat-cell"><span>基础护盾 HP</span><strong>${u.isInstant ? '瞬发核爆' : u.hp}</strong></div>
        <div class="stat-cell"><span>${u.isInstant ? '范围真伤' : 'Lv.1→Lv.3 DPS'}</span><strong>${u.isInstant ? u.atk : `${dps1} → ${dps3}`}</strong></div>
      </div>
      <p style="font-size:12px;color:var(--text-muted);line-height:1.5">${u.desc}</p>
      ${fusionNoteHtml}
      <div style="margin-top:auto;font-size:11px;color:var(--primary);background:rgba(183,167,255,0.08);padding:6px 9px;border-radius:8px;">
        💡 场上拖拽机体可「🌀 跃迁换路」或「👑 双机合体 / 杂交改装」；双击一键超频！
      </div>
    `;
  }

  renderEnemyInspector(eid) {
    const e = ENEMIES[eid];
    if (!e) return;
    const scale = this.prepStage?.hpScale || 1;
    const realHp = Math.round(e.hp * scale);
    const realArmor = Math.round((e.armor || 0) * scale);
    const realShield = Math.round((e.shield || 0) * scale);
    $('prep-inspector').innerHTML = `
      <div class="insp-hero">
        <img src="${assetUrl(e.sprite)}" alt="${e.name}" style="border-color:rgba(255,92,122,0.45)" />
        <div style="flex:1;min-width:0">
          <span class="pill ${e.isBoss || e.isElite ? 'gold' : ''} insp-role-pill">${e.isBoss ? '👑 章节首领' : e.isElite ? '⚔ 精英中首领' : '👾 敌方战机'}</span>
          <h3 style="font-size:16px;margin-top:4px;color:#ffd4dd">${e.name}</h3>
          <div class="sub-muted">${e.title || '点击任意己方战机切回编队详情'}</div>
        </div>
      </div>
      <div class="insp-stats-grid">
        <div class="stat-cell"><span>本关估算生命</span><strong style="color:#ff8aa0">${realHp.toLocaleString()}</strong></div>
        <div class="stat-cell"><span>护甲 / 能量盾</span><strong class="gold">${realArmor ? `甲${realArmor}` : '无甲'} · ${realShield ? `盾${realShield}` : '无盾'}</strong></div>
        <div class="stat-cell"><span>推进移速</span><strong>${e.speed} px/s</strong></div>
        <div class="stat-cell"><span>近战/技能威力</span><strong>${Math.round(e.dps * (this.prepStage?.dmgScale || 1))}/s</strong></div>
      </div>
      <p style="font-size:12px;color:var(--text-muted);line-height:1.55">${e.desc}</p>
      <div style="margin-top:auto;font-size:11px;color:#ffd4dd;background:rgba(255,92,122,0.10);border:1px solid rgba(255,92,122,0.28);padding:7px 9px;border-radius:8px;">
        🎯 提示：悬停或点击左侧任意我方战机即可切回机体详情面板。
      </div>
    `;
  }

  // ==================== 4. LIVE BATTLE HUD ====================
  launchBattle() {
    if (!this.prepDeck.length) {
      AudioFX.playError();
      this.showToast('请至少选择 1 款战机出击！', 'warn');
      return;
    }
    if (!this.prepStage.fixedDeck) {
      Platform.profile.savedDeck = [...this.prepDeck];
      if (!this.prepStage.fixedSkills && this.prepSkills.length === 2) {
        Platform.profile.savedSkills = [...this.prepSkills];
      }
      Platform.saveProfile(false);
    }
    if (this.prepStage.mode === 'endless' && !this.pendingEndlessSnap) {
      this.prepStage = this.buildEndlessStageConfig(null);
      Platform.clearEndlessCheckpoint();
      this.endlessSnap = null;
    }
    $('prep-modal').classList.add('hidden');
    $('stages-modal').classList.add('hidden');
    $('result-modal').classList.add('hidden');
    this.showScreen('battle');
    this.renderSeedDockInitial(this.prepDeck);
    this.renderWaveMarkers(this.prepStage);
    this.engine.startBattle(this.prepStage, this.prepDeck, this.pendingEndlessSnap, this.prepSkills);
    this.pendingEndlessSnap = null;
    if (!Platform.profile.tutorialSeen) {
      Platform.profile.tutorialSeen = true;
      Platform.saveProfile(false);
      this.showToast('💡 战机可拖拽「🌀跃迁换路」或叠放「👑双机合体(雷霆突击+雷霆尖锋=雷霆无双)」！按 Q/W 释放主动技！', 'gold', 4600);
    }
  }

  getUnitRoleTheme(u) {
    if (!u) return 'dps';
    if (u.isTitan) return 'titan';
    if (u.category === 'eco' || u.produceAmount) return 'eco';
    if (u.hp >= 2000) return 'tank';
    if (u.category === 'ctrl' || u.slowFactor) return 'ctrl';
    return 'dps';
  }

  showSeedTooltip(idx, cardEl) {
    const tip = $('seed-tooltip');
    const id = this.engine.deck[idx];
    const u = id ? UNIT_MAP[id] : null;
    if (!tip || !u || !cardEl) return;
    const cost = this.engine.getUnitCost(u);
    const cd = this.engine.getUnitCooldown(u).toFixed(1);
    const dps = getUnitEffectiveDps(u, 1);
    const partnerHints = getPartnerHints(u.id);
    const deployedIds = new Set(this.engine.units.map(x => x.def.id));

    let fusionHtml = '';
    if (partnerHints.length > 0) {
      fusionHtml = `<div class="st-fusions">${partnerHints.map(h => {
        const ready = deployedIds.has(h.partner.id);
        const titanName = h.recipe.resultId === 'm00' ? FUSED_M00_DEF.name : h.titan.name;
        const fee = h.recipe.fusionFee > 0 ? ` (+${h.recipe.fusionFee})` : '';
        return `<div class="st-fuse-row ${ready ? 'ready' : ''}">${ready ? '✨【场上就绪】' : '👑 合体：'}+ ${h.partner.name} → <strong>${titanName}</strong>${fee}</div>`;
      }).join('')}</div>`;
    } else if (u.isTitan) {
      const rec = TITAN_FUSION_RECIPES.find(r => r.resultId === u.id);
      if (rec) {
        const aU = UNIT_MAP[rec.a], bU = UNIT_MAP[rec.b];
        fusionHtml = `<div class="st-fusions"><div class="st-fuse-row">👑 亦可用 <strong>${aU?.name}+${bU?.name}</strong> 场上合体</div></div>`;
      }
    }

    tip.innerHTML = `
      <div class="st-head">
        <strong>${u.name}</strong>
        <span class="pill ${u.isTitan ? 'gold' : ''}" style="font-size:9.5px;padding:1px 6px">${u.roleTag}</span>
        <span class="st-cost">💎 ${cost}</span>
      </div>
      <div class="st-meta">CD ${cd}s · ${u.isInstant ? `范围真伤 ${u.atk}` : `HP ${u.hp} · 输出 ${dps}/s`}</div>
      <div class="st-desc">${u.shortDesc}</div>
      ${fusionHtml}
    `;
    tip.classList.remove('hidden');
    const r = cardEl.getBoundingClientRect();
    const tw = Math.max(210, tip.offsetWidth || 230);
    const left = Math.max(10, Math.min(window.innerWidth - tw - 10, r.left + r.width / 2 - tw / 2));
    tip.style.left = `${left}px`;
    tip.style.top = `${r.bottom + 6}px`;
  }

  hideSeedTooltip() {
    $('seed-tooltip')?.classList.add('hidden');
  }

  renderSeedDockInitial(deckIds) {
    const dock = $('hud-seed-dock');
    dock.innerHTML = deckIds.map((id, idx) => {
      const u = UNIT_MAP[id];
      const theme = this.getUnitRoleTheme(u);
      return `
        <div class="seed-card role-${theme} ${u.isTitan ? 'titan' : ''}" data-idx="${idx}" draggable="true">
          <span class="seed-key">${idx + 1}</span>
          <span class="seed-role">${u.roleTag}</span>
          <span class="seed-fusion-badge hidden">👑可合体</span>
          <div class="seed-art-wrap">
            <img src="${assetUrl(u.sprite)}" alt="${u.name}" />
            <span class="seed-cost">${this.engine.getUnitCost(u)}</span>
            <div class="seed-cd-veil hidden"></div>
            <div class="seed-cd-label hidden"></div>
          </div>
          <div class="seed-foot">
            <span class="seed-name">${u.name}</span>
          </div>
        </div>
      `;
    }).join('');

    dock.querySelectorAll('.seed-card').forEach(el => {
      const idx = Number(el.dataset.idx);
      el.addEventListener('click', () => this.engine.selectCard(idx));
      el.addEventListener('mouseenter', () => {
        this.engine.setHoveredDeckIdx(idx);
        this.showSeedTooltip(idx, el);
      });
      el.addEventListener('mouseleave', () => {
        this.engine.setHoveredDeckIdx(-1);
        this.hideSeedTooltip();
      });
      el.addEventListener('dragstart', (e) => {
        this.hideSeedTooltip();
        e.dataTransfer?.setData('text/plain', String(idx));
        this.engine.selectCard(idx);
      });
      el.addEventListener('dragend', () => {
        this.engine.setHoveredDeckIdx(-1);
      });
    });
  }

  renderWaveMarkers(stageCfg) {
    const box = $('hud-wave-markers');
    if (!box) return;
    if (!stageCfg || stageCfg.mode === 'endless' || !stageCfg.waves?.length) {
      // Endless: every 5th wave is a Boss milestone at 100% of the 5-wave loop
      box.innerHTML = `<span class="wave-mark" style="left:60%" title="第3波精英中波"></span><span class="wave-mark boss" style="left:99%" title="第5波首领决战"></span>`;
      return;
    }
    const total = stageCfg.waves.length;
    box.innerHTML = stageCfg.waves
      .filter(w => w.isFlag || w.isBossWave || w.isMidBossWave)
      .map(w => {
        const pct = Math.min(99, Math.max(8, Math.round((w.waveNum / total) * 100)));
        const isBoss = Boolean(w.isBossWave || w.isMidBossWave);
        const tip = w.isBossWave ? '首领决战波' : w.isMidBossWave ? '精英中首领波' : `第 ${w.waveNum} 波大攻势`;
        return `<span class="wave-mark ${isBoss ? 'boss' : ''}" style="left:${pct}%" title="${tip}"></span>`;
      })
      .join('');
  }

  updateBattleHud(snap) {
    if (!snap) return;
    const eEl = $('hud-energy');
    const prevE = Number(eEl.dataset.val || 0);
    if (snap.energy > prevE && prevE > 0) {
      eEl.classList.remove('pop');
      void eEl.offsetWidth;
      eEl.classList.add('pop');
      setTimeout(() => eEl.classList.remove('pop'), 180);
    }
    eEl.dataset.val = String(snap.energy);
    eEl.textContent = snap.energy;
    const stageLbl = $('hud-stage-label');
    stageLbl.textContent = snap.title;
    stageLbl.title = snap.mutatorTip || snap.fullTitle || snap.title;
    $('hud-wave-label').textContent = snap.mode === 'endless'
      ? `第 ${snap.curWave} 波`
      : `波次 ${snap.curWave}/${snap.totalWaves}`;
    $('hud-wave-fill').style.width = `${Math.round(snap.waveProgress * 100)}%`;
    $('hud-mowers').textContent = `${snap.mowersLeft}/5`;
    if ($('hud-rem-enemies')) $('hud-rem-enemies').textContent = String(snap.remainingEnemies ?? 0);
    $('btn-early-wave').classList.toggle('hidden', !snap.canEarlyCall);

    // Seed cards state (including live 👑可合体 flow glow, pre-selection state, & Stage 1 onboarding!)
    const cards = $('hud-seed-dock').querySelectorAll('.seed-card');
    snap.deck.forEach((c, i) => {
      const el = cards[i];
      if (!el) return;
      const isUnavailable = !c.affordable || c.cd > 0.05;
      const isFuseReady = Boolean(c.fusionReady);
      el.classList.toggle('selected', c.selected && !isUnavailable);
      el.classList.toggle('preselected', c.selected && isUnavailable);
      el.classList.toggle('disabled', isUnavailable && !c.selected);
      el.classList.toggle('fusion-ready', isFuseReady);
      el.classList.toggle('onboarding-pulse', snap.onboardingCardIdx === i && !c.selected && !isUnavailable);
      const fuseBadge = el.querySelector('.seed-fusion-badge');
      if (fuseBadge) {
        fuseBadge.classList.toggle('hidden', !isFuseReady);
      }
      el.querySelector('.seed-cost').textContent = c.cost;
      const veil = el.querySelector('.seed-cd-veil');
      const cdLbl = el.querySelector('.seed-cd-label');
      if (c.cd > 0.05) {
        veil.classList.remove('hidden');
        veil.style.height = `${Math.min(100, (c.cd / c.maxCd) * 100)}%`;
        if (cdLbl) {
          cdLbl.classList.remove('hidden');
          cdLbl.textContent = `${c.cd.toFixed(1)}s`;
        }
      } else {
        veil.classList.add('hidden');
        if (cdLbl) cdLbl.classList.add('hidden');
      }
    });

    // Boss Bar (exact real-time HP / Armor / Shield percentages + Wing Sub-Turrets + Break-Stun!)
    const bossBar = $('hud-boss-bar');
    if (snap.boss) {
      bossBar.classList.remove('hidden');
      bossBar.classList.toggle('enraged', Boolean(snap.boss.enraged));
      const wingTag = snap.boss.wingsAlive > 0 ? ` · 副炮${snap.boss.wingsAlive}/2` : ' · 双炮已毁(-44%伤)';
      const breakTag = snap.boss.breakStun ? ' [⚡破防+60%易伤]' : '';
      $('boss-bar-name').textContent = `👑 ${snap.boss.name}${snap.boss.enraged ? ' [🔥狂暴]' : ''}${breakTag}${wingTag}`;
      const armorTxt = snap.boss.armor > 0 ? ` · 甲${snap.boss.armor.toLocaleString()}` : '';
      const shieldTxt = snap.boss.shield > 0 ? ` · 盾${snap.boss.shield.toLocaleString()}` : '';
      $('boss-bar-hp-text').textContent = `${snap.boss.hp.toLocaleString()} / ${snap.boss.maxHp.toLocaleString()}${armorTxt}${shieldTxt}`;
      $('boss-bar-hp').style.width = `${Math.max(0, Math.min(100, (snap.boss.hp / Math.max(1, snap.boss.maxHp)) * 100))}%`;
      const armorDenom = Math.max(snap.boss.maxArmor || 0, snap.boss.armor || 0);
      const armorEl = $('boss-bar-armor');
      armorEl.style.width = armorDenom > 0 && snap.boss.armor > 0
        ? `${Math.max(0, Math.min(100, (snap.boss.armor / armorDenom) * 100))}%`
        : '0%';
      const shieldDenom = Math.max(snap.boss.maxShield || 0, snap.boss.shield || 0);
      const shieldEl = $('boss-bar-shield');
      shieldEl.style.width = shieldDenom > 0 && snap.boss.shield > 0
        ? `${Math.max(0, Math.min(100, (snap.boss.shield / shieldDenom) * 100))}%`
        : '0%';
    } else {
      bossBar.classList.add('hidden');
    }

    // Overdrive Bar
    const odBtn = $('btn-overdrive');
    const odReady = snap.overdrive >= 100 && !snap.overdriveActive;
    odBtn.classList.toggle('ready', odReady);
    odBtn.classList.toggle('active-fury', Boolean(snap.overdriveActive));
    $('od-fill').style.width = snap.overdriveActive ? `${Math.min(100, (snap.overdriveTimer / 8.0) * 100)}%` : `${snap.overdrive}%`;
    $('od-label').textContent = snap.overdriveActive
      ? `🔥 暴走割草中！攻速+185% (${snap.overdriveTimer.toFixed(1)}s)`
      : odReady
        ? '⚡ 雷霆暴走就绪！点击或按 [Space]'
        : `⚡ 雷霆暴走充能 ${snap.overdrive}%`;

    // Commander Dual Active Skills (Q / W) & Tactical Warp Pill!
    (snap.skills || []).forEach((sk, idx) => {
      const btn = $(`btn-skill-${idx}`);
      const lbl = $(`skill-${idx}-label`);
      const cdEl = $(`skill-${idx}-cd`);
      if (!btn || !sk.def) return;
      const onCd = sk.cd > 0.05;
      btn.classList.toggle('targeting', Boolean(sk.targeting));
      btn.classList.toggle('on-cd', onCd);
      btn.title = `${sk.def.name} [${idx === 0 ? 'Q' : 'W'}] (CD ${sk.maxCd}s)：${sk.def.desc}`;
      if (lbl) lbl.textContent = `${sk.def.icon} ${sk.def.shortName}`;
      if (cdEl) {
        cdEl.classList.toggle('hidden', !onCd);
        if (onCd) cdEl.textContent = `${Math.ceil(sk.cd)}s`;
      }
    });
    const warpEl = $('hud-warp-pill');
    if (warpEl) {
      const remCd = snap.warpCharges < snap.warpMaxCharges
        ? ` (${Math.max(0.1, snap.warpCooldown - snap.warpChargeTimer).toFixed(0)}s)`
        : '';
      warpEl.textContent = `🌀 跃迁 ${snap.warpCharges}/${snap.warpMaxCharges}${remCd}`;
      warpEl.classList.toggle('active', Boolean(snap.warpActive));
      warpEl.classList.toggle('empty', snap.warpCharges <= 0);
    }

    // Live Squad Synergy Badges, UP Capsule Alert & Crate Crit Surge Pill!
    const synEl = $('hud-synergies');
    if (synEl) {
      const chips = [];
      if (snap.timeStopTimer > 0.1) {
        chips.push(`<span class="syn-chip syn-crit">⏱️ 时停 ${snap.timeStopTimer.toFixed(1)}s</span>`);
      }
      if (snap.upCapsuleCount > 0) {
        chips.push(`<span class="syn-chip syn-crit" title="战场上存在 UP 武器胶囊，拖拽或点击后装配给战机！">⚡ UP胶囊×${snap.upCapsuleCount}</span>`);
      }
      if (snap.crateCritTimer > 0.1) {
        chips.push(`<span class="syn-chip syn-crit" title="空投必暴增益激活中！">🎯 必暴 ${snap.crateCritTimer.toFixed(1)}s</span>`);
      }
      (snap.activeSynergies || []).forEach(s => {
        chips.push(`<span class="syn-chip" title="${s.desc}">${s.icon} ${s.name}</span>`);
      });
      const nextHtml = chips.join('');
      if (synEl.dataset.prev !== nextHtml) {
        synEl.dataset.prev = nextHtml;
        synEl.innerHTML = nextHtml;
      }
    }

    // Bottom tools state
    $('btn-shovel').classList.toggle('active', snap.shovelMode);
    $('btn-magnet').classList.toggle('active', snap.autoMagnet);
    $('btn-magnet').textContent = snap.autoMagnet ? '🧲 磁吸:开' : '🧲 磁吸:关';
    $('btn-speed').textContent = `⏩ ${snap.gameSpeed}×`;
    $('btn-speed').classList.toggle('active', snap.gameSpeed > 1);
    $('pause-overlay').classList.toggle('hidden', !snap.paused || this.engine.waitingForPerkChoice);
    $('pause-stage-info').textContent = `${snap.fullTitle || snap.title} · 已击毁 ${snap.kills} 架敌机`;
  }

  updateUnitPopover(info) {
    const pop = $('unit-popover');
    if (!info) {
      pop.classList.add('hidden');
      this.lastInspectedUid = null;
      return;
    }
    this.lastInspectedUid = info.uid;
    pop.classList.remove('hidden');

    // Fill text FIRST so offsetWidth reflects exact real rendered width!
    $('pop-name').textContent = info.def.name;
    $('pop-lv').textContent = `Lv.${info.level}${info.upTier >= 2 ? ' · MAX' : info.upTier === 1 ? ' · UP' : ''}`;
    const extraBadge = $('pop-extra-badge');
    if (extraBadge) {
      const extraTxt = info.fusionSkillName ? `👑 ${info.fusionSkillName}` : (info.hybridModLabel || '');
      extraBadge.textContent = extraTxt;
      extraBadge.classList.toggle('hidden', !extraTxt);
    }
    const dpsNow = info.liveDps ?? getUnitEffectiveDps(info.def, info.level);
    const dpsNext = info.nextLiveDps ?? (info.level < 3 && !info.isTemp ? getUnitEffectiveDps(info.def, info.level + 1) : null);
    const shieldTxt = info.shieldHp > 0 ? `+盾${info.shieldHp}` : '';
    const statTail = dpsNext ? `实时输出 ${dpsNow}→${dpsNext}/s` : `实时输出 ${dpsNow}/s`;
    $('pop-stats').textContent = `HP ${info.hp}/${info.maxHp}${shieldTxt} · ${statTail}`;
    const bStatEl = $('pop-battle-stats');
    if (bStatEl) {
      const parts = [`📊 本局伤害 ${(info.dealtDmg || 0).toLocaleString()}`, `击毁 ${info.killCount || 0}`];
      if (info.producedEco > 0) parts.push(`产矿 +${info.producedEco}`);
      bStatEl.textContent = parts.join(' · ');
      bStatEl.classList.remove('hidden');
    }

    const ocBtn = $('pop-btn-oc');
    if (info.isTemp) {
      ocBtn.disabled = true;
      ocBtn.textContent = '⏳ 临时单位';
    } else if (info.ocCost === null) {
      ocBtn.disabled = true;
      ocBtn.textContent = '★ 满阶';
    } else {
      ocBtn.disabled = !info.canAffordOc;
      ocBtn.textContent = `⚡ Lv.${info.level + 1} (${info.ocCost})`;
    }
    const warpBtn = $('pop-btn-warp');
    if (warpBtn) {
      warpBtn.textContent = `🌀 跃迁(${info.warpCharges}/${info.warpMaxCharges})`;
    }
    $('pop-btn-recycle').textContent = `♻ +${info.refund}`;
    const tipEl = $('pop-tip');
    if (tipEl) tipEl.classList.toggle('hidden', false);

    // Smart Vertical Flip (flip BELOW on top lane L1 so it NEVER overlaps top Seed Cards!)
    const flipBelow = info.screenY < 255;
    pop.classList.toggle('flip-below', flipBelow);

    // Smart Horizontal Clamp using live rendered width!
    const halfW = Math.max(138, Math.ceil(pop.offsetWidth / 2) + 12);
    const clampedX = Math.max(halfW, Math.min(window.innerWidth - halfW, info.screenX));
    const clampedY = flipBelow
      ? Math.min(window.innerHeight - 150, info.screenY)
      : Math.max(145, info.screenY - 22);
    pop.style.left = `${clampedX}px`;
    pop.style.top = `${clampedY}px`;
  }

  updateHybridChoicePopover(info) {
    const pop = $('hybrid-choice-popover');
    if (!pop) return;
    if (!info) {
      pop.classList.add('hidden');
      return;
    }
    $('unit-popover')?.classList.add('hidden');
    pop.classList.remove('hidden');
    $('hc-title').textContent = `${info.modIcon} ${info.hostName} × ${info.donorName}`;
    const refundNote = info.ocRefund > 0 ? `（返超频 +${info.ocRefund} 星能）` : '';
    $('hc-desc').textContent = `杂交将消耗 Lv.${info.donorLevel} ${info.donorName} 为 ${info.hostName} 安装【${info.modLabel}】${refundNote}`;
    $('hc-btn-swap').textContent = `🔀 仅战术换位 (${info.warpCharges}/${info.warpMaxCharges})`;
    $('hc-btn-hybrid').textContent = `🧬 杂交改装 (${info.modLabel})`;

    const flipBelow = info.screenY < 245;
    pop.classList.toggle('flip-below', flipBelow);
    const halfW = Math.max(150, Math.ceil(pop.offsetWidth / 2) + 12);
    const clampedX = Math.max(halfW, Math.min(window.innerWidth - halfW, info.screenX));
    const clampedY = flipBelow
      ? Math.min(window.innerHeight - 150, info.screenY)
      : Math.max(145, info.screenY - 22);
    pop.style.left = `${clampedX}px`;
    pop.style.top = `${clampedY}px`;
  }

  showEndlessPerkModal(clearedWave, choices, kind = 'endless') {
    $('unit-popover')?.classList.add('hidden');
    $('hybrid-choice-popover')?.classList.add('hidden');
    this.engine.selectedUnit = null;
    const subEl = document.querySelector('#perk-modal .perk-sub');
    if (kind === 'wave_mod') {
      $('perk-modal-title').textContent = `🎲 第 ${clearedWave} 波凯旋 · 战地改造三选一`;
      if (subEl) subEl.textContent = '成功抵御中段攻势！挑选 1 项本关专属战地改造模块，迎击后续巨浪与首领：';
    } else if (kind === 'endless_start') {
      $('perk-modal-title').textContent = '🏆 ★300 终焉星海指令 · 开局强化三选一';
      if (subEl) subEl.textContent = '二阶满星科技生效！无尽防线开局立即挑选 1 项永久强化：';
    } else {
      $('perk-modal-title').textContent = `✨ 坚守第 ${clearedWave} 波凯旋 · 战术补给三选一`;
      if (subEl) subEl.textContent = '恭喜击溃首领波次！进度已自动云端存档，选择 1 项永久强化继续冲刺无尽榜：';
    }
    const box = $('perk-cards');
    box.innerHTML = choices.map(pk => `
      <div class="perk-card" data-perk="${pk.id}">
        <div class="perk-icon">${pk.icon}</div>
        <div class="perk-title">${pk.title}</div>
        <div class="perk-desc">${pk.desc}</div>
      </div>
    `).join('');
    box.querySelectorAll('.perk-card').forEach(el => {
      el.addEventListener('click', () => {
        $('perk-modal').classList.add('hidden');
        this.engine.applyEndlessPerk(el.dataset.perk);
      });
    });
    $('perk-modal').classList.remove('hidden');
  }

  // ==================== 5. BATTLE RESULT & LEADERBOARD SUBMISSION ====================
  async handleBattleEnd(res) {
    $('unit-popover').classList.add('hidden');
    $('hybrid-choice-popover')?.classList.add('hidden');
    const modal = $('result-modal');
    const badge = $('result-badge');
    const title = $('result-title');
    const starsEl = $('result-stars');
    const metricsEl = $('result-metrics');
    const extraEl = $('result-extra');
    const actionsEl = $('result-actions');

    let extraHtml = '';

    // Shared Battle MVP & Combo Showcase Strip (strong dopamine & deck pride!)
    const mvpHtml = res.mvp ? `
      <div class="result-mvp-card">
        <img src="${assetUrl(res.mvp.sprite)}" alt="${res.mvp.name}" />
        <div class="mvp-info">
          <div class="mvp-head">
            <span class="pill gold">🏆 本场王牌 MVP</span>
            <strong>${res.mvp.name}</strong>
          </div>
          <div class="mvp-stats">
            ${res.mvp.dmg > 0 ? `总输出 <strong class="gold">${res.mvp.dmg.toLocaleString()}</strong>${res.mvp.sharePct > 0 ? ` (${res.mvp.sharePct}%)` : ''}` : ''}
            ${res.mvp.eco > 0 ? ` · 产星能 <strong class="gold">+${res.mvp.eco}</strong>` : ''}
            ${res.mvp.kills > 0 ? ` · 击毁 <strong>${res.mvp.kills}</strong>` : ''}
            ${res.maxCombo >= 5 ? ` · 最高 <strong class="gold">${res.maxCombo}连破</strong>` : ''}
          </div>
        </div>
      </div>
    ` : '';

    // Top-5 Squad Damage Share Bars!
    const dmgBoardHtml = (res.damageBoard && res.damageBoard.length > 0) ? `
      <div class="result-dmg-board">
        <div class="rdb-head">📊 全队主力输出占比 (Top ${res.damageBoard.length})${res.maxCombo >= 5 ? ` · <span class="gold">最高 ${res.maxCombo} 连破</span>` : ''}</div>
        ${res.damageBoard.map((row, idx) => `
          <div class="rdb-row">
            <img src="${assetUrl(row.sprite)}" alt="${row.name}" />
            <span class="rdb-name">${idx === 0 ? '👑 ' : ''}${row.name}</span>
            <div class="rdb-bar-track"><div class="rdb-bar-fill ${idx === 0 ? 'top' : ''}" style="width:${Math.max(4, row.sharePct)}%"></div></div>
            <span class="rdb-val">${row.dmg > 0 ? `${row.dmg.toLocaleString()} (${row.sharePct}%)` : `💎+${row.eco}`}</span>
          </div>
        `).join('')}
      </div>
    ` : mvpHtml;

    // Precision Root-Cause Defeat Diagnosis Card!
    const buildDefeatDiagnosis = () => {
      const bi = res.breachInfo;
      const tips = [];
      let headline = '防线承受高密度攻势突破';
      if (bi) {
        headline = `第 ${bi.waveNum} 波 · 第 ${bi.lane} 航道被【${bi.enemyName}】突破防线！`;
        if (bi.hasShield) tips.push('🛡 敌方带正面护盾：优先用「雷霆尖锋 / 超荷风暴 / 游星骇客」无视护盾直伤！');
        else if (bi.enemyAbility === 'vault') tips.push('⚡ 跃迁敌机跳格：部署「强袭斗士」拦停或用拖拽「🌀 战术跃迁」补位！');
        else if (bi.enemyAbility === 'kamikaze') tips.push('💣 高速自爆单位：用「X翼冰河」减速并在中后排提前集火点杀！');
        else if (bi.isBoss) tips.push('👑 首领攻坚：首领蓄力红金航道时按 [Space] 雷霆暴走可完美打断并触发破防瘫痪！');
        else if (bi.hasArmor) tips.push('🧱 重甲敌舰：搭配「神魔异形」破甲易伤或「怒火凤凰 + X翼冰河」触发冰火融化！');
        else tips.push(`🎯 建议提前在第 ${bi.lane} 航道部署前排壁垒或「X翼冰河」控场，危急时拖拽友机「🌀 战术跃迁」换路救急！`);
      }
      if ((res.fusionCount || 0) === 0) {
        tips.push('👑 本局尚未触发战神合体：把「雷霆突击 + 雷霆尖锋」叠放同格即可直接唤醒常驻战神【雷霆无双】！');
      } else if ((res.warpUsedCount || 0) === 0) {
        tips.push('🌀 善用拖拽战机「战术跃迁」把空闲航道主力瞬移到缺口航道！');
      }
      return `
        <div class="result-diag-card">
          <div class="diag-title">🎯 精准复盘诊断 · ${headline}</div>
          ${tips.map(t => `<div class="diag-tip">${t}</div>`).join('')}
        </div>
      `;
    };

    if (res.mode === 'campaign') {
      const prevStarsTotal = getTotalCampaignStars(Platform.profile);
      badge.textContent = res.won ? 'MISSION ACCOMPLISHED' : 'DEFENSE BREACHED';
      badge.className = `result-badge ${res.won ? '' : 'defeat'}`;
      title.textContent = res.won ? `第 ${res.stage.stageNum} 关防线大捷！` : `第 ${res.stage.stageNum} 关防线失守`;
      starsEl.textContent = res.won ? '★'.repeat(res.stars) + '☆'.repeat(3 - res.stars) : '☆☆☆';
      metricsEl.innerHTML = `
        <div class="result-metric"><span>${res.won ? '通关用时' : '坚持用时'}</span><strong>${Math.round(res.clearSeconds)}s</strong></div>
        <div class="result-metric"><span>${res.won ? '防线拦截艇' : '推进波次'}</span><strong>${res.won ? `${res.mowersLeft} / 5` : `${res.wavesReached || Math.min(res.totalWaves, res.wavesCleared + 1)} / ${res.totalWaves}`}</strong></div>
        <div class="result-metric"><span>击毁敌机</span><strong>${res.kills}</strong></div>
      `;

      const nextStageNum = Math.min(100, res.stage.stageNum + 1);
      if (res.won) {
        const sub = await Platform.submitCampaignProgress(res.stage.stageNum, res.stars);
        const newStarsTotal = getTotalCampaignStars(Platform.profile);
        // Celebrate newly unlocked Star Tech Mastery nodes!
        const newlyTech = STAR_TECHS.find(t => prevStarsTotal < t.starsReq && newStarsTotal >= t.starsReq);
        if (newlyTech) {
          this.showToast(`⭐ 星海科技激活：${newlyTech.name} — ${newlyTech.desc}`, 'gold', 3800);
          extraHtml += `<div style="color:var(--gold);font-weight:800;margin-bottom:5px">⭐ 星海科技解锁：【${newlyTech.icon} ${newlyTech.name}】${newlyTech.desc}！</div>`;
        }
        if (res.stage.stageNum >= 1) Platform.unlockAchievements('first_clear');
        if (res.stage.stageNum >= 10) Platform.unlockAchievements('boss_slayer_1');
        if (res.stage.stageNum >= 25) Platform.unlockAchievements('stage_25');
        if (res.stage.stageNum >= 50) Platform.unlockAchievements('stage_50');
        if (res.stage.stageNum >= 80) Platform.unlockAchievements('stage_80');
        if (res.stage.stageNum >= 100) Platform.unlockAchievements('stage_100');
        if (res.stage.bossId && ENEMIES[res.stage.bossId]?.isBoss && res.mowersLeft === 5) {
          Platform.unlockAchievements('flawless_boss');
        }
        if (sub.submitted) {
          extraHtml += `<div style="color:var(--gold);font-weight:700;margin-bottom:5px">🏆 已刷新全服闯关进度榜：第 ${res.stage.stageNum} 关！</div>`;
        }
        const unlockedList = (res.stage.unlockNextList && res.stage.unlockNextList.length)
          ? res.stage.unlockNextList
          : (res.stage.unlockNext ? [res.stage.unlockNext] : []);
        if (unlockedList.length > 0) {
          const namesStr = unlockedList.map(nu => `【${nu.isTitan ? '👑 ' : ''}${nu.name}】(${nu.roleTag})`).join('、');
          extraHtml += `<div style="color:var(--success);font-weight:800;margin-bottom:6px">🎉 刚刚解锁新战机：${namesStr}！可在编队中立即上阵！</div>`;
        }
        // Eye-catching Next-Stage Unlock / Boss Preview Card!
        if (res.stage.stageNum < 100) {
          const nextCfg = buildCampaignStage(nextStageNum);
          const nextStageUnlock = nextCfg.unlockNextList?.[0] || null;
          const nextBoss = nextCfg.bossId ? ENEMIES[nextCfg.bossId] : null;
          if (nextStageUnlock) {
            extraHtml += `
              <div class="result-next-preview">
                <img src="${assetUrl(nextStageUnlock.sprite)}" alt="${nextStageUnlock.name}" />
                <div>
                  <span class="pill gold" style="font-size:9.5px;padding:1px 6px">🎁 下关惊喜预告</span>
                  <strong>通关第 ${nextStageNum} 关即解锁【${nextStageUnlock.isTitan ? '👑 ' : ''}${nextStageUnlock.name}】</strong>
                  <span class="sub-muted">${nextStageUnlock.shortDesc}</span>
                </div>
              </div>
            `;
          } else if (nextBoss) {
            extraHtml += `
              <div class="result-next-preview preview-boss">
                <img src="${assetUrl(nextBoss.sprite)}" alt="${nextBoss.name}" />
                <div>
                  <span class="pill" style="font-size:9.5px;padding:1px 6px;color:#ff94a4;border-color:rgba(255,92,122,0.5)">⚔ 下关首领预警</span>
                  <strong>第 ${nextStageNum} 关迎战【${nextBoss.name}】</strong>
                  <span class="sub-muted">${nextBoss.desc.slice(0, 38)}…</span>
                </div>
              </div>
            `;
          } else {
            const nextUn = getNextUnlockPreview(Platform.profile.maxStageCleared, Platform.profile.bestEndlessWave);
            if (nextUn) {
              const left = Math.max(1, nextUn.unlockStage - 1 - Platform.profile.maxStageCleared);
              extraHtml += `
                <div class="result-next-preview">
                  <img src="${assetUrl(nextUn.sprite)}" alt="${nextUn.name}" />
                  <div>
                    <span class="pill gold" style="font-size:9.5px;padding:1px 6px">🎯 新战机预告</span>
                    <strong>距解锁【${nextUn.isTitan ? '👑 ' : ''}${nextUn.name}】仅差 ${left} 关！</strong>
                    <span class="sub-muted">${nextUn.shortDesc}</span>
                  </div>
                </div>
              `;
            }
          }
        }
      } else {
        extraHtml = buildDefeatDiagnosis();
      }
      extraHtml = dmgBoardHtml + extraHtml;

      actionsEl.innerHTML = `
        ${res.won && res.stage.stageNum < 100 ? `<button id="res-next-direct" class="btn btn-gold btn-lg">🚀 沿用阵容·直接开打第 ${nextStageNum} 关</button>` : ''}
        ${res.won && res.stage.stageNum < 100 ? `<button id="res-next-prep" class="btn btn-outline">🛠 调整编队</button>` : ''}
        ${!res.won ? `<button id="res-direct-retry" class="btn btn-gold btn-lg">⚡ 直接重开本关</button>` : ''}
        ${!res.won ? `<button id="res-retry" class="btn btn-outline">🛠 调整编队</button>` : ''}
        <button id="res-home" class="btn btn-outline">🏠 大厅</button>
      `;
      $('res-next-direct')?.addEventListener('click', () => {
        AudioFX.playDeploy(true);
        modal.classList.add('hidden');
        this.prepStage = buildCampaignStage(nextStageNum);
        this.pendingEndlessSnap = null;
        this.launchBattle();
      });
      $('res-next-prep')?.addEventListener('click', () => {
        modal.classList.add('hidden');
        this.openPrepScreen(buildCampaignStage(nextStageNum));
      });
      $('res-direct-retry')?.addEventListener('click', () => {
        AudioFX.playDeploy(true);
        modal.classList.add('hidden');
        this.prepStage = buildCampaignStage(res.stage.stageNum);
        this.pendingEndlessSnap = null;
        this.launchBattle();
      });
      $('res-retry')?.addEventListener('click', () => {
        modal.classList.add('hidden');
        this.openPrepScreen(buildCampaignStage(res.stage.stageNum));
      });
    } else if (res.mode === 'daily') {
      const scored = computeDailyScore(res);
      badge.textContent = res.won ? 'DAILY CHALLENGE CLEARED' : 'DAILY ATTEMPT RECORDED';
      badge.className = `result-badge ${res.won ? '' : 'defeat'}`;
      title.textContent = `今日挑战得分：${scored.total.toLocaleString()} 分`;
      starsEl.textContent = res.won ? '★'.repeat(res.stars) + '☆'.repeat(3 - res.stars) : `推进至第 ${res.wavesReached || Math.min(res.totalWaves, res.wavesCleared + 1)}/${res.totalWaves} 波`;
      metricsEl.innerHTML = `
        <div class="result-metric"><span>挑战总分</span><strong>${scored.total.toLocaleString()}</strong></div>
        <div class="result-metric"><span>防线留存</span><strong>${res.mowersLeft} / 5</strong></div>
        <div class="result-metric"><span>战斗用时</span><strong>${Math.round(res.clearSeconds)}s</strong></div>
      `;
      await Platform.submitDailyScore(res.stage.dateStr, scored.total, {
        won: res.won,
        clearSec: res.clearSeconds,
        clearSeconds: res.clearSeconds,
        mowersLeft: res.mowersLeft,
        wavesCleared: res.wavesCleared,
        totalWaves: res.totalWaves,
      });
      if (res.won) Platform.unlockAchievements('daily_first');
      if (scored.total >= 16500) Platform.unlockAchievements('daily_master');

      extraHtml = dmgBoardHtml + (!res.won ? buildDefeatDiagnosis() : '') + scored.breakdown.map(b =>
        `<div class="breakdown-row"><span>${b.label}</span><strong class="gold">+${b.value.toLocaleString()}</strong></div>`
      ).join('') + `<div style="margin-top:6px;color:var(--primary);font-size:11.5px">🏆 战绩已自动同步至「今日全服挑战榜」（每日 0 点刷新）</div>`;

      actionsEl.innerHTML = `
        <button id="res-direct-retry" class="btn btn-gold btn-lg">⚡ 直接重开</button>
        <button id="res-retry" class="btn btn-outline">🛠 查看编队</button>
        <button id="res-rank" class="btn btn-primary">🏆 今日榜</button>
        <button id="res-home" class="btn btn-outline">🏠 大厅</button>
      `;
      $('res-direct-retry')?.addEventListener('click', () => {
        AudioFX.playDeploy(true);
        modal.classList.add('hidden');
        const freshDaily = buildDailyChallenge(getBeijingDateStr());
        this.prepStage = freshDaily;
        this.prepDeck = [...freshDaily.fixedDeck];
        this.pendingEndlessSnap = null;
        this.launchBattle();
      });
      $('res-retry')?.addEventListener('click', () => {
        modal.classList.add('hidden');
        this.openPrepScreen(buildDailyChallenge(getBeijingDateStr()));
      });
      $('res-rank')?.addEventListener('click', () => {
        modal.classList.add('hidden');
        this.showScreen('home');
        this.renderHome();
        this.openLeaderboardsModal('daily');
      });
    } else {
      // Endless Result
      badge.textContent = 'ENDLESS RECORD';
      badge.className = 'result-badge';
      title.textContent = `无尽星海 · 最终坚守 ${res.wavesCleared} 波！`;
      starsEl.textContent = res.wavesCleared >= 25 ? '👑 深空传奇' : res.wavesCleared >= 10 ? '⭐ 精英指挥官' : '🚀 星海卫士';
      metricsEl.innerHTML = `
        <div class="result-metric"><span>最终通过波次</span><strong>${res.wavesCleared} 波</strong></div>
        <div class="result-metric"><span>累计击毁敌机</span><strong>${res.kills}</strong></div>
        <div class="result-metric"><span>历史最佳</span><strong>${Math.max(res.wavesCleared, Platform.profile.bestEndlessWave)} 波</strong></div>
      `;
      if (res.wavesCleared > 0) {
        await Platform.submitEndlessWave(res.wavesCleared, res.kills);
      }
      this.endlessSnap = null;
      extraHtml = dmgBoardHtml + buildDefeatDiagnosis() + `<div style="color:var(--gold);font-weight:700;margin-top:4px">🏆 最高波次已同步至「无尽防线榜」！</div>`;
      actionsEl.innerHTML = `
        <button id="res-direct-retry" class="btn btn-gold btn-lg">⚡ 直接重开</button>
        <button id="res-retry" class="btn btn-outline">🛠 调整编队</button>
        <button id="res-rank" class="btn btn-primary">🏆 无尽榜</button>
        <button id="res-home" class="btn btn-outline">🏠 大厅</button>
      `;
      $('res-direct-retry')?.addEventListener('click', () => {
        AudioFX.playDeploy(true);
        modal.classList.add('hidden');
        this.prepStage = this.buildEndlessStageConfig(null);
        this.pendingEndlessSnap = null;
        Platform.clearEndlessCheckpoint();
        this.endlessSnap = null;
        this.launchBattle();
      });
      $('res-retry')?.addEventListener('click', () => {
        modal.classList.add('hidden');
        this.openEndlessPrep();
      });
      $('res-rank')?.addEventListener('click', () => {
        modal.classList.add('hidden');
        this.showScreen('home');
        this.renderHome();
        this.openLeaderboardsModal('endless');
      });
    }

    extraEl.innerHTML = extraHtml;
    $('res-home')?.addEventListener('click', async () => {
      modal.classList.add('hidden');
      this.endlessSnap = await Platform.loadEndlessCheckpoint();
      this.renderHome();
      this.showScreen('home');
    });
    modal.classList.remove('hidden');
  }

  // ==================== 6. MODALS (LEADERBOARDS, CODEX, ACHIEVEMENTS, HCI GUIDE) ====================
  openModal(title, bodyHtml, onCancel = null) {
    this.modalCancelCallback = onCancel;
    $('modal-title').textContent = title;
    $('modal-body').innerHTML = bodyHtml;
    $('modal-backdrop').classList.remove('hidden');
  }

  closeGenericModal(triggerCancel = true) {
    const cb = this.modalCancelCallback;
    this.modalCancelCallback = null;
    $('modal-backdrop').classList.add('hidden');
    if (triggerCancel && typeof cb === 'function') cb();
  }

  async openLeaderboardsModal(initialBoard = 'default') {
    const boards = [
      { key: 'default', label: '🏆 闯关进度榜', unit: '关', rule: '规则：按普通闯关最高通关进度排名（1~100关）；相同进度按谁最先达到该关卡排名靠前！' },
      { key: 'daily', label: '📅 每日挑战榜', unit: '分', rule: '规则：每日全服统一限定编队与波次，按「通关分 + 防线完整 + 速通 + 经济效率 + 零战损」总分排名，每日北京时间 0 点自动重置！' },
      { key: 'endless', label: '♾️ 无尽防线榜', unit: '波', rule: '规则：按无尽模式最高通过波次排名；相同波次按谁最先达到该波次排名靠前！' },
    ];
    let currentKey = initialBoard;
    this._lbFetchSeq = (this._lbFetchSeq || 0) + 1;

    const renderBoard = async (key) => {
      currentKey = key;
      const mySeq = ++this._lbFetchSeq;
      const b = boards.find(x => x.key === key) || boards[0];
      const tabs = boards.map(x => `<button class="cat-tab ${x.key === key ? 'active' : ''}" data-bkey="${x.key}">${x.label}</button>`).join('');
      this.openModal('全服三大云端排行榜', `
        <div class="tab-bar">${tabs}</div>
        <div class="lb-rule-note">${b.rule}</div>
        <div id="lb-content" class="sub-muted" style="padding:20px;text-align:center">正在拉取轻舟云端榜单数据...</div>
      `);
      $('modal-body').querySelectorAll('[data-bkey]').forEach(btn => {
        btn.addEventListener('click', () => renderBoard(btn.dataset.bkey));
      });

      const res = await Platform.fetchLeaderboard(key, 50);
      // Guard against async tab race when user switches tabs or closes modal mid-fetch!
      if (mySeq !== this._lbFetchSeq || currentKey !== key || $('modal-backdrop').classList.contains('hidden')) return;
      const data = res?.data || {};
      const entries = data.entries || data.list || data.records || [];
      const contentEl = $('lb-content');
      if (!contentEl) return;

      if (!entries.length) {
        contentEl.innerHTML = `<div style="padding:28px;text-align:center">暂无上榜记录，立即出击抢占全服第一名！</div>`;
        return;
      }
      const rows = entries.map((e, i) => {
        const rank = e.rank || (i + 1);
        const name = e.playerName || e.nickname || e.userName || `指挥官#${rank}`;
        const score = e.score ?? 0;
        const summary = e.summary || '';
        const isMe = Boolean(e.isMe || (data.myRank && data.myRank === rank));
        return `
          <tr class="${isMe ? 'me' : ''}">
            <td><strong>${rank <= 3 ? ['🥇', '🥈', '🥉'][rank - 1] : `#${rank}`}</strong></td>
            <td>${name}${isMe ? ' <span class="pill gold">我</span>' : ''}</td>
            <td><strong class="gold">${score.toLocaleString()} ${b.unit}</strong></td>
            <td class="sub-muted">${summary}</td>
          </tr>
        `;
      }).join('');

      contentEl.innerHTML = `
        <div style="display:flex;justify-content:space-between;margin-bottom:8px;font-size:12px">
          <span>${res.live ? '☁ 轻舟云端实时榜单' : '💾 本地预览（推送到轻舟平台后展示全服排行）'}</span>
          <span>我的排名：<strong class="gold">${data.myRank ? `第 ${data.myRank} 名` : '未上榜'}</strong></span>
        </div>
        <table class="lb-table">
          <thead><tr><th>排名</th><th>指挥官</th><th>战绩</th><th>详情</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      `;
    };
    renderBoard(currentKey);
  }

  openCodexModal(tab = 'units') {
    const render = (t) => {
      const tabs = `
        <div class="tab-bar">
          <button class="cat-tab ${t === 'fusion' ? 'active' : ''}" data-ct="fusion">👑 战神合体配方 (9+6)</button>
          <button class="cat-tab ${t === 'units' ? 'active' : ''}" data-ct="units">✈️ 我方战机与战神 (22)</button>
          <button class="cat-tab ${t === 'enemies' ? 'active' : ''}" data-ct="enemies">👾 敌方编队与精英 (25)</button>
          <button class="cat-tab ${t === 'bosses' ? 'active' : ''}" data-ct="bosses">💀 史诗首领档案 (13)</button>
        </div>
      `;
      let contentHtml = '';
      if (t === 'fusion') {
        const titanCards = TITAN_FUSION_RECIPES.map(r => {
          const a = UNIT_MAP[r.a], b = UNIT_MAP[r.b];
          const res = r.resultId === 'm00' ? FUSED_M00_DEF : UNIT_MAP[r.resultId];
          return `
            <div class="fusion-recipe-card">
              <div class="fr-formula">
                <div class="fr-unit"><img src="${assetUrl(a.sprite)}" alt="${a.name}" /><span>${a.name}</span></div>
                <span class="fr-op">+</span>
                <div class="fr-unit"><img src="${assetUrl(b.sprite)}" alt="${b.name}" /><span>${b.name}</span></div>
                <span class="fr-op">➜</span>
                <div class="fr-unit fr-titan"><img src="${assetUrl(res.sprite)}" alt="${res.name}" /><span class="gold">👑 ${res.name}</span></div>
              </div>
              <div class="fr-meta">
                <span class="pill gold" style="font-size:10px">${r.skillName}</span>
                <span class="sub-muted">${r.fusionFee > 0 ? `合体充能 +${r.fusionFee}星能` : '场上直接免费合体'}</span>
              </div>
              <div class="codex-desc">${r.passiveDesc}</div>
            </div>
          `;
        }).join('');
        const hybridCards = Object.values(HYBRID_MODS).map(hm => {
          const donorNames = hm.donors.map(id => UNIT_MAP[id]?.name || id).join(' / ');
          return `
            <div class="codex-item" style="border-color:${hm.color}55">
              <div style="font-size:26px;line-height:1;padding:6px">${hm.icon}</div>
              <div class="codex-info">
                <h4 style="color:${hm.color}">${hm.name}${hm.tankName ? ` / ${hm.tankName}` : ''}</h4>
                <div class="codex-meta">材料机：${donorNames} ➜ 拖至任意非战神主机</div>
                <div class="codex-desc">${hm.desc}</div>
              </div>
            </div>
          `;
        }).join('');
        contentHtml = `
          <div class="lb-rule-note">🔥 100% 还原《雷霆战机》原版 9 大战神合体路线！战斗中直接把两架兼容基础战机<strong>拖拽叠放</strong>（或持卡直接拍在搭档身上）即可触发金色光柱清弹合体，无需提前解锁战神单卡！</div>
          <div class="fusion-recipe-grid">${titanCards}</div>
          <h4 style="margin:14px 0 8px;color:#7dd3fc;font-size:13.5px">🔧 跨系杂交改装（非正统配对也可自由改装！）</h4>
          <div class="codex-grid">${hybridCards}</div>
        `;
      } else if (t === 'units') {
        const cards = UNITS.map(u => `
          <div class="codex-item ${u.isTitan ? 'titan' : ''}">
            <div class="codex-art-col">
              <img src="${assetUrl(u.sprite)}" alt="${u.name}" />
              ${u.bulletSprite ? `<img class="codex-bullet-mini" src="${assetUrl(u.bulletSprite)}" alt="弹幕" title="原版专属弹幕样式" />` : ''}
            </div>
            <div class="codex-info">
              <h4>${u.name} <span class="pill ${u.isTitan ? 'gold' : ''}" style="font-size:10px">${u.roleTag}</span></h4>
              <div class="codex-meta">💎 ${u.cost} · CD ${u.cooldown}s · HP ${u.isInstant ? '瞬发' : u.hp} · DPS ${getUnitEffectiveDps(u, 1)}</div>
              <div class="codex-desc">${u.desc}</div>
            </div>
          </div>
        `).join('');
        contentHtml = `<div class="codex-grid">${cards}</div>`;
      } else if (t === 'enemies') {
        const list = Object.values(ENEMIES).filter(e => !e.isBoss);
        const cards = list.map(e => `
          <div class="codex-item ${e.isElite ? 'boss' : ''}">
            <img src="${assetUrl(e.sprite)}" alt="${e.name}" />
            <div class="codex-info">
              <h4>${e.name} ${e.isElite ? '<span class="pill gold">精英</span>' : ''}</h4>
              <div class="codex-meta">基础HP ${e.hp}${e.armor ? ` +甲${e.armor}` : ''}${e.shield ? ` +盾${e.shield}` : ''} · 移速 ${e.speed}</div>
              <div class="codex-desc">${e.desc}</div>
            </div>
          </div>
        `).join('');
        contentHtml = `<div class="codex-grid">${cards}</div>`;
      } else {
        const list = Object.values(ENEMIES).filter(e => e.isBoss);
        const cards = list.map(e => `
          <div class="codex-item boss">
            <img src="${assetUrl(e.sprite)}" alt="${e.name}" />
            <div class="codex-info">
              <h4>👑 ${e.name} <span class="sub-muted">${e.title || ''}</span></h4>
              <div class="codex-meta">基准HP ${e.hp}${e.armor ? ` +甲${e.armor}` : ''}${e.shield ? ` +盾${e.shield}` : ''} · 双侧可拆副炮</div>
              <div class="codex-desc">${e.desc}</div>
            </div>
          </div>
        `).join('');
        contentHtml = `<div class="codex-grid">${cards}</div>`;
      }
      this.openModal('雷霆星海战机、战神合体与敌情图鉴', `${tabs}${contentHtml}`);
      $('modal-body').querySelectorAll('[data-ct]').forEach(b => b.addEventListener('click', () => render(b.dataset.ct)));
    };
    render(tab);
  }

  openStarTechModal() {
    const totalStars = getTotalCampaignStars(Platform.profile);
    const active = getActiveStarTechs(totalStars);
    const maxReq = STAR_TECHS[STAR_TECHS.length - 1].starsReq;
    const pct = Math.min(100, Math.round((totalStars / maxReq) * 100));
    const cards = STAR_TECHS.map(t => {
      const unlocked = totalStars >= t.starsReq;
      return `
        <div class="tech-card ${unlocked ? 'unlocked' : ''}">
          <div class="tech-head">
            <span class="tech-icon">${t.icon}</span>
            <div class="tech-title-wrap">
              <h4>${t.name}</h4>
              <span class="pill ${unlocked ? 'gold' : 'pill-subtle'}" style="font-size:10px">${unlocked ? '✅ 已激活' : `🔒 需 ★ ${t.starsReq}`}</span>
            </div>
          </div>
          <p class="tech-desc">${t.desc}</p>
        </div>
      `;
    }).join('');
    this.openModal('⭐ 星海指挥部 · 星星科技树', `
      <div class="tech-summary-bar">
        <div>
          <strong>已获得战役星数：<span class="gold">★ ${totalStars}</span> / 300</strong>
          <div class="sub-muted">通过普通闯关赢取星级即可永久激活强力科技（仅闯关与无尽生效，每日挑战锁定公平基准）</div>
        </div>
        <span class="pill gold">已激活 ${active.length} / ${STAR_TECHS.length}</span>
      </div>
      <div class="tech-prog-track"><div class="tech-prog-fill" style="width:${pct}%"></div></div>
      <div class="tech-grid">${cards}</div>
    `);
  }

  openAchievementsModal() {
    const unlocked = new Set(Platform.profile.unlockedAchievements || []);
    const html = `
      <div style="margin-bottom:10px;font-size:12.5px">已解锁 <strong class="gold">${unlocked.size} / ${ACHIEVEMENTS.length}</strong> 项专属星海成就（与轻舟平台同步弹窗）</div>
      <div class="ach-grid">
        ${ACHIEVEMENTS.map(a => `
          <div class="ach-card tier-${a.tier} ${unlocked.has(a.key) ? 'unlocked' : ''}">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;gap:6px">
              <strong>${unlocked.has(a.key) ? '🏅' : '🔒'} ${a.title}</strong>
              <span class="pill ${a.tier === 'platinum' || a.tier === 'gold' ? 'gold' : ''}" style="font-size:10px">${a.tier.toUpperCase()}</span>
            </div>
            <div class="sub-muted">${a.desc}</div>
          </div>
        `).join('')}
      </div>
    `;
    this.openModal('星海指挥官成就殿堂', html);
  }

  openGuideModal() {
    this.openModal('v3.0 终极玩法指南 & 人机交互设计架构', `
      <div class="guide-grid">
        <div class="prep-deck-box">
          <h4 style="color:var(--gold);margin-bottom:6px">🔥 v3.0 五大核心爽感玩法</h4>
          <ul style="padding-left:16px;display:flex;flex-direction:column;gap:6px;font-size:12px;color:var(--text-muted)">
            <li><strong style="color:var(--text)">👑 原版双机战神合体 + 杂交改装</strong>：直接将两架兼容战机拖拽叠放（或持卡拍在搭档身上）瞬间合体！如 <b>雷霆突击+雷霆尖锋=雷霆无双</b>、<b>神魔异形+智慧曙光=自由悍将</b>、<b>怒火凤凰+极光幻影=强袭斗士</b>等全部 9 大原版配方；非正统配对还可触发「💎金矿壁垒 / ❄️寒霜 / 🔥烈焰 / ⚡雷暴」等 6 种杂交改装！</li>
            <li><strong style="color:var(--text)">🌀 战术跃迁换路</strong>：直接拖拽场上战机到空位或友机即可瞬移换路（6s回充，2~3层充能），落地自带空间冲击击退与 0.65s 无敌，躲开首领死光额外奖励 +12% 暴走！</li>
            <li><strong style="color:var(--text)">🎲 10章星域地形 & 波次肉鸽</strong>：能量超导格、极寒加速道、熔岩超载格、虚空传送门、可击碎陨石掩体（爆UP胶囊！），中段波次通关必弹 3 选 1 战地改造模块！</li>
            <li><strong style="color:var(--text)">⚡ UP 武器胶囊 & 指挥官双主动技 [Q/W]</strong>：精英与副炮必掉 UP 胶囊，拖给战机触发 4~5 排宽屏弹幕过载！战前 4 选 2 携带「引力黑洞 / 时停力场 / 轨道电磁炮 / 全线护盾」！</li>
            <li><strong style="color:var(--text)">💀 多部位拆解首领 & 300★二阶科技</strong>：拆毁首领双侧副炮爆 UP 胶囊并永久削弱火力 -44%，击碎首领烈焰/冰封陨球触发 3 秒破防眩晕 (+60%易伤)！</li>
          </ul>
        </div>
        <div class="prep-deck-box">
          <h4 style="color:var(--primary);margin-bottom:6px">⌨️ 快捷键 & 4大雷霆羁绊</h4>
          <ul style="padding-left:16px;display:flex;flex-direction:column;gap:6px;font-size:12px;color:var(--text-muted)">
            <li><strong style="color:var(--text)">极速操控键位</strong>：<kbd>1~8</kbd> 选卡布阵/叠放合体 · <kbd>Q</kbd>/<kbd>W</kbd> 指挥官双主动技 · <kbd>Space</kbd> 雷霆暴走 · <kbd>X</kbd> 回收 · <kbd>F</kbd> 2×倍速 · <kbd>P</kbd> 暂停 · <kbd>Esc</kbd> 取消。</li>
            <li><strong style="color:var(--text)">4 大雷霆羁绊</strong>：❄️🔥冰火交响(+35%~55%融化伤) · ⚡超导矩阵(+16%暴击) · 🛡️铁壁联防(前排减伤22%+后排攻速18%) · 👑战神共鸣(+15%伤/+30%暴走)。</li>
            <li><strong style="color:var(--text)">原位超频 & 跃迁</strong>：双击或 Shift+点击战机一键超频至 Lv.2/Lv.3；点击战机弹出菜单也可点「🌀 跃迁」方便手机单手换路！</li>
          </ul>
        </div>
      </div>
    `);
  }

  buildEndlessStageConfig(resumeSnap = null) {
    return {
      mode: 'endless',
      stageNum: 0,
      title: resumeSnap ? `无尽星海防线 · 续玩第 ${resumeSnap.waveNum} 波` : '无尽星海防线 · 无限波次挑战',
      subtitle: '自由编排 8 槽顶配舰队，每 5 波挑战循环首领并获选永久肉鸽强化！',
      map: './assets/maps/bg_03.jpg',
      accent: '#b7a7ff',
      hpScale: 1.0,
      dmgScale: 1.0,
      startEnergy: 250,
      mowersCount: 5,
      totalWaves: 999,
      waves: [],
      previewEnemies: ['c01', 'c03', 'b01', 'b04', 'a01', 'a08', 'mb01', 'boss01', 'boss09', 'boss11'],
      fixedDeck: null,
    };
  }

  openEndlessPrep(resumeSnap = null) {
    this.openPrepScreen(this.buildEndlessStageConfig(resumeSnap), resumeSnap);
  }

  // ==================== EVENT BINDINGS ====================
  bindStaticEvents() {
    $('btn-home-tech')?.addEventListener('click', () => { AudioFX.playClick(); this.openStarTechModal(); });
    $('btn-home-codex-fusion')?.addEventListener('click', () => { AudioFX.playClick(); this.openCodexModal('fusion'); });
    $('btn-home-leaderboards').addEventListener('click', () => { AudioFX.playClick(); this.openLeaderboardsModal('default'); });
    $('btn-home-codex-units').addEventListener('click', () => { AudioFX.playClick(); this.openCodexModal('units'); });
    $('btn-home-codex-enemies').addEventListener('click', () => { AudioFX.playClick(); this.openCodexModal('enemies'); });
    $('btn-home-achievements').addEventListener('click', () => { AudioFX.playClick(); this.openAchievementsModal(); });
    $('btn-home-guide').addEventListener('click', () => { AudioFX.playClick(); this.openGuideModal(); });
    $('btn-home-guide-icon')?.addEventListener('click', () => { AudioFX.playClick(); this.openGuideModal(); });
    $('btn-home-mute').addEventListener('click', () => { AudioFX.toggleMute(); this.updateMuteButtons(); });

    $('btn-campaign-continue').addEventListener('click', () => {
      const cleared = Platform.profile.maxStageCleared || 0;
      if (cleared === 0) {
        // Zero-friction Stage 1: skip prep modal and jump STRAIGHT into battle with curated fusion-ready deck!
        AudioFX.playDeploy(true);
        const st1 = buildCampaignStage(1);
        this.prepStage = st1;
        this.prepDeck = ['p06', 'p01', 'p02', 'p07', 'p08', 'p03', 'p05', 'm00'];
        this.prepSkills = [...DEFAULT_SKILLS];
        this.pendingEndlessSnap = null;
        this.launchBattle();
        return;
      }
      AudioFX.playClick();
      const next = Math.min(100, cleared + 1);
      this.openPrepScreen(buildCampaignStage(next));
    });
    $('btn-campaign-select').addEventListener('click', () => { AudioFX.playClick(); this.openStagesModal(); });
    $('btn-daily-play').addEventListener('click', () => { AudioFX.playClick(); this.openPrepScreen(buildDailyChallenge(getBeijingDateStr())); });
    $('btn-endless-primary').addEventListener('click', () => {
      AudioFX.playClick();
      this.openEndlessPrep(this.endlessSnap && this.endlessSnap.active ? this.endlessSnap : null);
    });
    $('btn-home-endless-new')?.addEventListener('click', () => { AudioFX.playClick(); this.openEndlessPrep(null); });

    // Compact 100-Stage Modal close & jump
    $('btn-stages-close').addEventListener('click', () => $('stages-modal').classList.add('hidden'));
    $('stages-modal').addEventListener('click', (e) => {
      if (e.target === $('stages-modal')) $('stages-modal').classList.add('hidden');
    });
    $('btn-stages-jump-next').addEventListener('click', () => {
      AudioFX.playClick();
      $('stages-modal').classList.add('hidden');
      const next = Math.min(100, (Platform.profile.maxStageCleared || 0) + 1);
      this.openPrepScreen(buildCampaignStage(next));
    });

    // Prep modal close (click ✕ or backdrop)
    const closePrep = () => {
      AudioFX.playClick();
      $('prep-modal').classList.add('hidden');
      if (this.currentScreen !== 'home') {
        this.renderHome();
        this.showScreen('home');
      }
    };
    $('btn-prep-close').addEventListener('click', closePrep);
    $('prep-modal').addEventListener('click', (e) => {
      if (e.target === $('prep-modal')) closePrep();
    });
    $('btn-prep-recommend').addEventListener('click', () => {
      AudioFX.playOverclock();
      this.prepDeck = getRecommendedDeck(this.prepStage, Platform.profile.maxStageCleared, Platform.profile.bestEndlessWave);
      this.renderPrepScreen();
      this.showToast('✨ 已按当前敌情自动配置最优 8 卡编队！', 'gold');
    });
    $('btn-prep-launch').addEventListener('click', () => { AudioFX.playDeploy(true); this.launchBattle(); });

    // Battle controls
    $('btn-overdrive').addEventListener('click', () => this.engine.triggerOverdrive());
    $('btn-skill-0')?.addEventListener('click', () => this.engine.triggerCommanderSkill(0));
    $('btn-skill-1')?.addEventListener('click', () => this.engine.triggerCommanderSkill(1));
    $('btn-shovel').addEventListener('click', () => this.engine.toggleShovel());
    $('btn-magnet').addEventListener('click', () => {
      const on = this.engine.toggleAutoMagnet();
      this.showToast(on ? '🧲 自动磁吸已开启：落地晶体自动飞入星能槽' : '🧲 自动磁吸已关闭：悬停或点击拾取晶体', '');
    });
    $('btn-speed').addEventListener('click', () => { AudioFX.playClick(); this.engine.toggleSpeed(); });
    $('btn-pause').addEventListener('click', () => {
      if (this.engine.waitingForPerkChoice || this.engine.ended) return;
      AudioFX.playClick();
      this.engine.setPaused(!this.engine.paused);
    });
    $('btn-resume').addEventListener('click', () => {
      if (this.engine.waitingForPerkChoice || this.engine.ended) return;
      AudioFX.playClick();
      this.engine.setPaused(false);
    });
    $('btn-pause-restart').addEventListener('click', () => {
      AudioFX.playClick();
      if (this.engine.mode === 'endless') {
        Platform.clearEndlessCheckpoint();
        this.endlessSnap = null;
        this.pendingEndlessSnap = null;
        this.prepStage = this.buildEndlessStageConfig(null);
      } else if (this.engine.mode === 'daily') {
        const freshDaily = buildDailyChallenge(getBeijingDateStr());
        this.prepStage = freshDaily;
        this.prepDeck = [...freshDaily.fixedDeck];
      } else if (this.prepStage?.stageNum) {
        this.prepStage = buildCampaignStage(this.prepStage.stageNum);
      }
      this.launchBattle();
    });
    const exitToHome = async () => {
      AudioFX.playClick();
      // Save CURRENT waveNum (never waveNum + 1 mid-wave!) so quitting mid-wave cannot skip waves
      if (
        this.engine.mode === 'endless'
        && this.engine.endlessWaveNum > 1
        && !this.engine.waitingForPerkChoice
        && this.engine.betweenWaveTimer <= 0
      ) {
        this.engine.saveEndlessCheckpointNow(this.engine.endlessWaveNum);
      }
      // Persist accumulated totalKills on retreat
      Platform.saveProfile(true);
      this.engine.stop();
      this.endlessSnap = await Platform.loadEndlessCheckpoint();
      this.renderHome();
      this.showScreen('home');
    };
    const promptRetreatConfirm = () => {
      if (this.engine.ended) {
        exitToHome();
        return;
      }
      AudioFX.playClick();
      const wasPaused = this.engine.paused;
      const canTogglePause = !this.engine.waitingForPerkChoice;
      if (canTogglePause && !wasPaused) this.engine.setPaused(true);
      const isEndless = this.engine.mode === 'endless';
      const detail = isEndless
        ? (this.engine.endlessWaveNum > 1
          ? `确定要撤退并返回大厅吗？将保存当前第 ${this.engine.endlessWaveNum} 波断点与本局击毁记录。`
          : '当前处于无尽第 1 波，撤退不会生成断点（本局击毁记录将保留）。确定返回大厅吗？')
        : '当前战斗仍在进行中，确定要撤退并返回大厅吗？本局已击毁敌机数将自动保留。';
      const restorePause = () => {
        if (canTogglePause && !wasPaused && this.currentScreen === 'battle' && !this.engine.ended) {
          this.engine.setPaused(false);
        }
      };
      this.openModal('确认撤退返回大厅？', `
        <div class="confirm-dialog">
          <p class="confirm-desc">${detail}</p>
          <div class="confirm-actions">
            <button id="btn-confirm-stay" class="btn btn-primary btn-lg">▶ 继续战斗</button>
            <button id="btn-confirm-retreat" class="btn btn-danger btn-lg">🏠 确认撤退</button>
          </div>
        </div>
      `, restorePause);
      $('btn-confirm-stay')?.addEventListener('click', () => {
        AudioFX.playClick();
        this.closeGenericModal(true);
      });
      $('btn-confirm-retreat')?.addEventListener('click', () => {
        this.closeGenericModal(false);
        exitToHome();
      });
    };
    $('btn-pause-quit').addEventListener('click', exitToHome);
    $('btn-battle-exit').addEventListener('click', promptRetreatConfirm);
    $('btn-battle-mute').addEventListener('click', () => { AudioFX.toggleMute(); this.updateMuteButtons(); });
    $('btn-early-wave').addEventListener('click', () => this.engine.callNextWaveEarly());

    // In-Situ Popover
    $('pop-close').addEventListener('click', () => this.engine.cancelSelection());
    $('pop-btn-oc').addEventListener('click', () => {
      if (this.lastInspectedUid) this.engine.overclockUnit(this.lastInspectedUid);
    });
    $('pop-btn-warp')?.addEventListener('click', () => {
      if (this.lastInspectedUid) this.engine.beginWarpFromPopover(this.lastInspectedUid);
    });
    $('pop-btn-recycle').addEventListener('click', () => {
      if (this.lastInspectedUid) this.engine.recycleUnit(this.lastInspectedUid);
    });

    // In-Situ Hybrid Choice Safety Popover
    $('hc-close')?.addEventListener('click', () => { AudioFX.playClick(); this.engine.resolveHybridChoice('cancel'); });
    $('hc-btn-swap')?.addEventListener('click', () => this.engine.resolveHybridChoice('swap'));
    $('hc-btn-hybrid')?.addEventListener('click', () => this.engine.resolveHybridChoice('hybrid'));

    // Modal close
    $('modal-close').addEventListener('click', () => this.closeGenericModal(true));
    $('modal-backdrop').addEventListener('click', (e) => {
      if (e.target === $('modal-backdrop')) this.closeGenericModal(true);
    });
  }

  bindKeyboardShortcuts() {
    window.addEventListener('keydown', (e) => {
      if (e.key === 'm' || e.key === 'M') {
        AudioFX.toggleMute();
        this.updateMuteButtons();
        return;
      }
      if (this.currentScreen !== 'battle') {
        if (e.key === 'Escape') {
          if (!$('prep-modal').classList.contains('hidden')) $('btn-prep-close').click();
          else if (!$('stages-modal').classList.contains('hidden')) $('stages-modal').classList.add('hidden');
          else if (!$('modal-backdrop').classList.contains('hidden')) this.closeGenericModal(true);
        }
        return;
      }
      // Gate ALL battle hotkeys whenever perk-modal, result-modal, or confirm modal is open!
      const perkOpen = !$('perk-modal').classList.contains('hidden');
      const resultOpen = !$('result-modal').classList.contains('hidden');
      const genericModalOpen = !$('modal-backdrop').classList.contains('hidden');
      if (perkOpen || resultOpen || this.engine.waitingForPerkChoice || this.engine.ended) {
        return;
      }
      if (genericModalOpen) {
        if (e.key === 'Escape') this.closeGenericModal(true);
        return;
      }
      if (e.key >= '1' && e.key <= '8') {
        this.engine.selectCard(Number(e.key) - 1);
      } else if (e.key === 'q' || e.key === 'Q') {
        this.engine.triggerCommanderSkill(0);
      } else if (e.key === 'w' || e.key === 'W') {
        this.engine.triggerCommanderSkill(1);
      } else if (e.key === 'x' || e.key === 'X') {
        this.engine.toggleShovel();
      } else if (e.key === ' ') {
        e.preventDefault();
        this.engine.triggerOverdrive();
      } else if (e.key === 'f' || e.key === 'F') {
        this.engine.toggleSpeed();
      } else if (e.key === 'p' || e.key === 'P') {
        this.engine.setPaused(!this.engine.paused);
      } else if (e.key === 'Escape') {
        if (this.engine.pendingHybridChoice || this.engine.selectedCardIdx >= 0 || this.engine.shovelMode || this.engine.selectedUnit || this.engine.activeSkillTargetingIdx >= 0 || this.engine.warpSourceUnit || this.engine.selectedUpUid !== null) {
          this.engine.cancelSelection();
        } else {
          this.engine.setPaused(!this.engine.paused);
        }
      }
    });
  }
}
