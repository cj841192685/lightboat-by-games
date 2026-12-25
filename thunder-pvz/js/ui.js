// ==================== HCI-DRIVEN UI CONTROLLER (LOBBY, 100-STAGE MAP, DECK BUILDER, HUD, MODALS) ====================
import { UNITS, UNIT_MAP, UNIT_CATEGORIES, isUnitUnlocked, getUnitEffectiveDps } from './data_units.js';
import { ENEMIES } from './data_enemies.js';
import {
  CHAPTERS, buildCampaignStage, buildDailyChallenge, computeDailyScore,
  getBeijingDateStr, getBeijingCountdownStr, getRecommendedDeck, ACHIEVEMENTS,
  STAR_TECHS, getTotalCampaignStars, getActiveStarTechs, getNextUnlockPreview,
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
    this.prepCat = 'all';
    this.inspectedUnitId = 'p06';
    this.endlessSnap = null;
    this.dailyStageCache = buildDailyChallenge(getBeijingDateStr());
    this.dailyTimerInterval = null;
    this.lastInspectedUid = null;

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
    if (name !== 'battle') {
      this.engine.stop();
      $('unit-popover')?.classList.add('hidden');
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
    if ($('home-ach-badge')) $('home-ach-badge').textContent = `${(p.unlockedAchievements || []).length}/16`;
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
        const unlockU = UNITS.find(u => u.unlockStage === s + 1);
        const starsHtml = locked
          ? '<span style="font-size:9px;opacity:.75">🔒</span>'
          : [1, 2, 3].map(n => `<span class="${n <= st ? '' : 'dim'}">★</span>`).join('');
        const tip = `第 ${s} 关${isBoss ? ` [首领 ${boss.name}]` : isMid ? ' [精英试炼]' : ''}${unlockU ? ` · 通关解锁 ${unlockU.name}` : ''}`;
        chipsHtml += `
          <button class="stage-tile ${locked ? 'locked' : ''} ${cleared ? 'cleared' : ''} ${isCurrent ? 'current' : ''} ${isBoss ? 'boss' : isMid ? 'midboss' : ''}" data-stage="${s}" title="${tip}">
            ${unlockU ? '<span class="stage-unlock-dot" title="通关解锁新机体"></span>' : ''}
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
          <div class="unit-pick-sub">${unlocked ? `💎 ${u.cost}` : `🔒 第${u.unlockStage}关`}</div>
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
          this.showToast(`通关第 ${u.unlockStage - 1} 关（或无尽第 ${u.unlockEndless} 波）解锁「${u.name}」`, 'warn');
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
      <p style="font-size:12px;color:var(--text-muted);line-height:1.55">${u.desc}</p>
      <div style="margin-top:auto;font-size:11px;color:var(--primary);background:rgba(183,167,255,0.08);padding:7px 9px;border-radius:8px;">
        💡 战中点击已部署的机体即可「⚡ 超频升阶 (Lv.1→Lv.3)」，双击或 Shift+点击一键快升！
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
      Platform.saveProfile(false);
    }
    $('prep-modal').classList.add('hidden');
    $('stages-modal').classList.add('hidden');
    this.showScreen('battle');
    this.renderSeedDockInitial(this.prepDeck);
    this.renderWaveMarkers(this.prepStage);
    this.engine.startBattle(this.prepStage, this.prepDeck, this.pendingEndlessSnap);
    this.pendingEndlessSnap = null;
    if (!Platform.profile.tutorialSeen) {
      Platform.profile.tutorialSeen = true;
      Platform.saveProfile(false);
      const ecoUnit = this.prepDeck.map(id => UNIT_MAP[id]).find(u => u && u.produceAmount);
      const ecoName = ecoUnit ? ecoUnit.name : '智慧曙光';
      this.showToast(`💡 先部署「${ecoName}」产星能，点击已部署战机可原位超频 Lv.2/Lv.3！`, 'gold', 4200);
    }
  }

  renderSeedDockInitial(deckIds) {
    const dock = $('hud-seed-dock');
    dock.innerHTML = deckIds.map((id, idx) => {
      const u = UNIT_MAP[id];
      return `
        <div class="seed-card ${u.isTitan ? 'titan' : ''}" data-idx="${idx}" draggable="true" title="${u.name} (${u.shortDesc})">
          <span class="seed-key">${idx + 1}</span>
          <span class="seed-role">${u.roleTag}</span>
          <img src="${assetUrl(u.sprite)}" alt="${u.name}" />
          <div class="seed-foot">
            <span class="seed-name">${u.name}</span>
            <span class="seed-cost">${this.engine.getUnitCost(u)}</span>
          </div>
          <div class="seed-cd-veil hidden"></div>
        </div>
      `;
    }).join('');

    dock.querySelectorAll('.seed-card').forEach(el => {
      const idx = Number(el.dataset.idx);
      el.addEventListener('click', () => this.engine.selectCard(idx));
      el.addEventListener('dragstart', (e) => {
        e.dataTransfer?.setData('text/plain', String(idx));
        this.engine.selectCard(idx);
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
    $('btn-early-wave').classList.toggle('hidden', !snap.canEarlyCall);

    // Seed cards state
    const cards = $('hud-seed-dock').querySelectorAll('.seed-card');
    snap.deck.forEach((c, i) => {
      const el = cards[i];
      if (!el) return;
      el.classList.toggle('selected', c.selected);
      el.classList.toggle('disabled', !c.affordable || c.cd > 0.05);
      el.querySelector('.seed-cost').textContent = c.cost;
      const veil = el.querySelector('.seed-cd-veil');
      if (c.cd > 0.05) {
        veil.classList.remove('hidden');
        veil.style.height = `${Math.min(100, (c.cd / c.maxCd) * 100)}%`;
        veil.textContent = `${c.cd.toFixed(1)}s`;
      } else {
        veil.classList.add('hidden');
      }
    });

    // Boss Bar (exact real-time HP / Armor / Shield percentages + enraged crimson glow!)
    const bossBar = $('hud-boss-bar');
    if (snap.boss) {
      bossBar.classList.remove('hidden');
      bossBar.classList.toggle('enraged', Boolean(snap.boss.enraged));
      $('boss-bar-name').textContent = `👑 ${snap.boss.name}${snap.boss.enraged ? ' [🔥狂暴阶段]' : ''}`;
      const armorTxt = snap.boss.armor > 0 ? ` · 甲${snap.boss.armor.toLocaleString()}` : '';
      const shieldTxt = snap.boss.shield > 0 ? ` · 盾${snap.boss.shield.toLocaleString()}` : '';
      $('boss-bar-hp-text').textContent = `${snap.boss.hp.toLocaleString()} / ${snap.boss.maxHp.toLocaleString()}${armorTxt}${shieldTxt}`;
      $('boss-bar-hp').style.width = `${Math.max(0, Math.min(100, (snap.boss.hp / snap.boss.maxHp) * 100))}%`;
      $('boss-bar-armor').style.width = snap.boss.maxArmor > 0
        ? `${Math.max(0, Math.min(100, (snap.boss.armor / snap.boss.maxArmor) * 100))}%`
        : '0%';
      $('boss-bar-shield').style.width = snap.boss.maxShield > 0
        ? `${Math.max(0, Math.min(100, (snap.boss.shield / snap.boss.maxShield) * 100))}%`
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

    // Live Squad Synergy Badges & Crate Crit Surge Pill!
    const synEl = $('hud-synergies');
    if (synEl) {
      const chips = [];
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
    $('pop-lv').textContent = `Lv.${info.level}`;
    const dpsNow = getUnitEffectiveDps(info.def, info.level);
    const dpsNext = info.level < 3 ? getUnitEffectiveDps(info.def, info.level + 1) : null;
    const statTail = dpsNext ? `输出 ${dpsNow}→${dpsNext}/s` : `满阶输出 ${dpsNow}/s`;
    $('pop-stats').textContent = `HP ${info.hp}/${info.maxHp} · ${statTail}`;

    const ocBtn = $('pop-btn-oc');
    if (info.ocCost === null) {
      ocBtn.disabled = true;
      ocBtn.textContent = '★ 已达满阶';
    } else {
      ocBtn.disabled = !info.canAffordOc;
      ocBtn.textContent = `⚡ 升至Lv.${info.level + 1} (${info.ocCost})`;
    }
    $('pop-btn-recycle').textContent = `♻ 回收 (+${info.refund})`;
    const tipEl = $('pop-tip');
    if (tipEl) tipEl.classList.toggle('hidden', info.ocCost === null);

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

  showEndlessPerkModal(clearedWave, choices) {
    $('unit-popover')?.classList.add('hidden');
    this.engine.selectedUnit = null;
    $('perk-modal-title').textContent = `✨ 坚守第 ${clearedWave} 波凯旋 · 战术补给三选一`;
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

    if (res.mode === 'campaign') {
      const prevStarsTotal = getTotalCampaignStars(Platform.profile);
      badge.textContent = res.won ? 'MISSION ACCOMPLISHED' : 'DEFENSE BREACHED';
      badge.className = `result-badge ${res.won ? '' : 'defeat'}`;
      title.textContent = res.won ? `第 ${res.stage.stageNum} 关防线大捷！` : `第 ${res.stage.stageNum} 关防线失守`;
      starsEl.textContent = res.won ? '★'.repeat(res.stars) + '☆'.repeat(3 - res.stars) : '☆☆☆';
      metricsEl.innerHTML = `
        <div class="result-metric"><span>${res.won ? '通关用时' : '坚持用时'}</span><strong>${Math.round(res.clearSeconds)}s</strong></div>
        <div class="result-metric"><span>${res.won ? '防线拦截艇' : '推进波次'}</span><strong>${res.won ? `${res.mowersLeft} / 5` : `${res.wavesCleared} / ${res.totalWaves}`}</strong></div>
        <div class="result-metric"><span>击毁敌机</span><strong>${res.kills}</strong></div>
      `;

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
          extraHtml += `<div style="color:var(--gold);font-weight:700;margin-bottom:5px">🏆 已刷新全服闯关进度榜：第 ${res.stage.stageNum} 关（同关先达排名靠前）！</div>`;
        }
        if (res.stage.unlockNext) {
          const nu = res.stage.unlockNext;
          extraHtml += `<div style="color:var(--success);font-weight:700">🎉 解锁新机体：【${nu.name}】(${nu.roleTag})！可在编队面板中立即启用！</div>`;
        } else {
          const nextUn = getNextUnlockPreview(Platform.profile.maxStageCleared, Platform.profile.bestEndlessWave);
          if (nextUn) {
            const left = Math.max(1, nextUn.unlockStage - 1 - Platform.profile.maxStageCleared);
            extraHtml += `<div class="sub-muted">🎯 距解锁新机体【${nextUn.isTitan ? '👑 ' : ''}${nextUn.name}】仅差 <strong class="gold">${left} 关</strong>！</div>`;
          } else {
            extraHtml += `<div class="sub-muted">云端进度已自动保存，随时继续冲刺百关终焉！</div>`;
          }
        }
      } else {
        extraHtml = `<div class="sub-muted">💡 战术建议：尝试激活「❄️🔥 冰火交响」或「🛡️ 铁壁联防」羁绊，双击已部署战机可一键快速超频升阶！</div>`;
      }
      extraHtml = mvpHtml + extraHtml;

      const nextStageNum = Math.min(100, res.stage.stageNum + 1);
      actionsEl.innerHTML = `
        ${res.won && res.stage.stageNum < 100 ? `<button id="res-next" class="btn btn-gold btn-lg">🚀 挑战第 ${nextStageNum} 关</button>` : ''}
        <button id="res-retry" class="btn btn-primary">↻ 再战本关</button>
        <button id="res-home" class="btn btn-outline">🏠 返回大厅</button>
      `;
      $('res-next')?.addEventListener('click', () => {
        modal.classList.add('hidden');
        this.openPrepScreen(buildCampaignStage(nextStageNum));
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
      starsEl.textContent = res.won ? '★'.repeat(res.stars) + '☆'.repeat(3 - res.stars) : `推进 ${res.wavesCleared}/${res.totalWaves} 波`;
      metricsEl.innerHTML = `
        <div class="result-metric"><span>挑战总分</span><strong>${scored.total.toLocaleString()}</strong></div>
        <div class="result-metric"><span>防线留存</span><strong>${res.mowersLeft} / 5</strong></div>
        <div class="result-metric"><span>战斗用时</span><strong>${Math.round(res.clearSeconds)}s</strong></div>
      `;
      await Platform.submitDailyScore(res.stage.dateStr, scored.total, res);
      if (res.won) Platform.unlockAchievements('daily_first');
      if (scored.total >= 16500) Platform.unlockAchievements('daily_master');

      extraHtml = mvpHtml + scored.breakdown.map(b =>
        `<div class="breakdown-row"><span>${b.label}</span><strong class="gold">+${b.value.toLocaleString()}</strong></div>`
      ).join('') + `<div style="margin-top:6px;color:var(--primary);font-size:11.5px">🏆 战绩已自动同步至「今日全服挑战榜」（每日 0 点刷新）</div>`;

      actionsEl.innerHTML = `
        <button id="res-retry" class="btn btn-gold btn-lg">↻ 再冲更高分</button>
        <button id="res-rank" class="btn btn-primary">🏆 查看今日榜</button>
        <button id="res-home" class="btn btn-outline">🏠 返回大厅</button>
      `;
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
      extraHtml = mvpHtml + `<div style="color:var(--gold);font-weight:700">🏆 最高波次已同步至「无尽防线榜」（波次越多越靠前，同波次先达居前）！</div>`;
      actionsEl.innerHTML = `
        <button id="res-retry" class="btn btn-gold btn-lg">♾️ 再战无尽</button>
        <button id="res-rank" class="btn btn-primary">🏆 无尽排行榜</button>
        <button id="res-home" class="btn btn-outline">🏠 返回大厅</button>
      `;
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
  openModal(title, bodyHtml) {
    $('modal-title').textContent = title;
    $('modal-body').innerHTML = bodyHtml;
    $('modal-backdrop').classList.remove('hidden');
  }

  async openLeaderboardsModal(initialBoard = 'default') {
    const boards = [
      { key: 'default', label: '🏆 闯关进度榜', unit: '关', rule: '规则：按普通闯关最高通关进度排名（1~100关）；相同进度按谁最先达到该关卡排名靠前！' },
      { key: 'daily', label: '📅 每日挑战榜', unit: '分', rule: '规则：每日全服统一限定编队与波次，按「通关分 + 防线完整 + 速通 + 经济效率 + 零战损」总分排名，每日北京时间 0 点自动重置！' },
      { key: 'endless', label: '♾️ 无尽防线榜', unit: '波', rule: '规则：按无尽模式最高通过波次排名；相同波次按谁最先达到该波次排名靠前！' },
    ];
    let currentKey = initialBoard;

    const renderBoard = async (key) => {
      currentKey = key;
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
          <button class="cat-tab ${t === 'units' ? 'active' : ''}" data-ct="units">✈️ 我方战机与战神 (22)</button>
          <button class="cat-tab ${t === 'enemies' ? 'active' : ''}" data-ct="enemies">👾 敌方编队与精英 (25)</button>
          <button class="cat-tab ${t === 'bosses' ? 'active' : ''}" data-ct="bosses">👑 史诗首领档案 (13)</button>
        </div>
      `;
      let cards = '';
      if (t === 'units') {
        cards = UNITS.map(u => `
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
      } else if (t === 'enemies') {
        const list = Object.values(ENEMIES).filter(e => !e.isBoss);
        cards = list.map(e => `
          <div class="codex-item ${e.isElite ? 'boss' : ''}">
            <img src="${assetUrl(e.sprite)}" alt="${e.name}" />
            <div class="codex-info">
              <h4>${e.name} ${e.isElite ? '<span class="pill gold">精英</span>' : ''}</h4>
              <div class="codex-meta">基础HP ${e.hp}${e.armor ? ` +甲${e.armor}` : ''}${e.shield ? ` +盾${e.shield}` : ''} · 移速 ${e.speed}</div>
              <div class="codex-desc">${e.desc}</div>
            </div>
          </div>
        `).join('');
      } else {
        const list = Object.values(ENEMIES).filter(e => e.isBoss);
        cards = list.map(e => `
          <div class="codex-item boss">
            <img src="${assetUrl(e.sprite)}" alt="${e.name}" />
            <div class="codex-info">
              <h4>👑 ${e.name} <span class="sub-muted">${e.title || ''}</span></h4>
              <div class="codex-meta">基准HP ${e.hp}${e.armor ? ` +甲${e.armor}` : ''}${e.shield ? ` +盾${e.shield}` : ''}</div>
              <div class="codex-desc">${e.desc}</div>
            </div>
          </div>
        `).join('');
      }
      this.openModal('雷霆星海战机与敌情图鉴', `${tabs}<div class="codex-grid">${cards}</div>`);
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
    this.openModal('操作指引 & 人机交互硕士设计架构（SDH-5）', `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <div class="prep-deck-box">
          <h4 style="color:var(--gold);margin-bottom:6px">🎮 30 秒极速上手 & 进阶技巧</h4>
          <ul style="padding-left:16px;display:flex;flex-direction:column;gap:6px;font-size:12px;color:var(--text-muted)">
            <li><strong style="color:var(--text)">产矿与布阵</strong>：先部署产矿机，数字键 <kbd>1~8</kbd> 或拖拽快速布阵；双击/Shift+点击场上战机可<strong>一键超频</strong>至 Lv.2 (+65%攻) / Lv.3 (+165%攻)！</li>
            <li><strong style="color:var(--text)">4 大雷霆羁绊</strong>：❄️🔥冰火交响(+35%融化伤) · ⚡超导矩阵(+16%暴击) · 🛡️铁壁联防(前排减伤22%+后排攻速18%) · 👑战神共鸣(+15%伤/+30%暴走)。</li>
            <li><strong style="color:var(--text)">大波警报 & 暴走割草 [Space]</strong>：逢旗标大波触发「有一大波敌机即将到达战场」高能警报并涌出密集敌潮！此时释放雷霆暴走，全军<strong>攻速 +185% · 弹幕穿透 · 附加双翼金弹 · 击杀连环殉爆并续时</strong>，畅享满屏割草快感；在首领蓄力时释放还可完美打断并瘫痪 2.2s！</li>
            <li><strong style="color:var(--text)">随机空投 & 星星科技</strong>：战场会随机空投紫色补给箱（全卡瞬冷/必暴/+120星能）；攒闯关星星可永久激活 6 项⭐星海科技！</li>
          </ul>
        </div>
        <div class="prep-deck-box">
          <h4 style="color:var(--primary);margin-bottom:6px">🎓 HCI 硕士毕业论文落地亮点</h4>
          <ul style="padding-left:16px;display:flex;flex-direction:column;gap:6px;font-size:12px;color:var(--text-muted)">
            <li><strong style="color:var(--text)">Norman 双鸿沟缩减</strong>：全息单/三线射界预览 + 可升阶金色呼吸箭头 + 首领 1.6s 轨道预警与完美打断。</li>
            <li><strong style="color:var(--text)">Fitts 定律人体工学</strong>：顶部居中大卡坞 + 58px 悬停磁吸 + 底部统一暗夜玻璃工具坞，彻底杜绝误点疲劳。</li>
            <li><strong style="color:var(--text)">Hick-Hyman 决策减负</strong>：22 款机体经弹窗化 4 类分组+一键推荐编队收敛至 ≤8 槽，每日挑战公平锁定阵容直入战场。</li>
            <li><strong style="color:var(--text)">90/10 暗夜认知预算</strong>：#11131c 深空底盘突出原版弹幕与状态双编码，波次进度条内嵌经典 PvZ 首领旗标。</li>
          </ul>
        </div>
      </div>
    `);
  }

  openEndlessPrep(resumeSnap = null) {
    const endlessCfg = {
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
    this.openPrepScreen(endlessCfg, resumeSnap);
  }

  // ==================== EVENT BINDINGS ====================
  bindStaticEvents() {
    $('btn-home-tech')?.addEventListener('click', () => { AudioFX.playClick(); this.openStarTechModal(); });
    $('btn-home-leaderboards').addEventListener('click', () => { AudioFX.playClick(); this.openLeaderboardsModal('default'); });
    $('btn-home-codex-units').addEventListener('click', () => { AudioFX.playClick(); this.openCodexModal('units'); });
    $('btn-home-codex-enemies').addEventListener('click', () => { AudioFX.playClick(); this.openCodexModal('enemies'); });
    $('btn-home-achievements').addEventListener('click', () => { AudioFX.playClick(); this.openAchievementsModal(); });
    $('btn-home-guide').addEventListener('click', () => { AudioFX.playClick(); this.openGuideModal(); });
    $('btn-home-guide-icon')?.addEventListener('click', () => { AudioFX.playClick(); this.openGuideModal(); });
    $('btn-home-mute').addEventListener('click', () => { AudioFX.toggleMute(); this.updateMuteButtons(); });

    $('btn-campaign-continue').addEventListener('click', () => {
      AudioFX.playClick();
      const next = Math.min(100, (Platform.profile.maxStageCleared || 0) + 1);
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
    $('btn-shovel').addEventListener('click', () => this.engine.toggleShovel());
    $('btn-magnet').addEventListener('click', () => {
      const on = this.engine.toggleAutoMagnet();
      this.showToast(on ? '🧲 自动磁吸已开启：落地晶体自动飞入星能槽' : '🧲 自动磁吸已关闭：悬停或点击拾取晶体', '');
    });
    $('btn-speed').addEventListener('click', () => { AudioFX.playClick(); this.engine.toggleSpeed(); });
    $('btn-pause').addEventListener('click', () => { AudioFX.playClick(); this.engine.setPaused(!this.engine.paused); });
    $('btn-resume').addEventListener('click', () => { AudioFX.playClick(); this.engine.setPaused(false); });
    $('btn-pause-restart').addEventListener('click', () => {
      AudioFX.playClick();
      this.launchBattle();
    });
    const exitToHome = async () => {
      AudioFX.playClick();
      if (this.engine.mode === 'endless' && this.engine.endlessWaveNum > 1) {
        this.engine.saveEndlessCheckpointNow();
      }
      this.engine.stop();
      this.endlessSnap = await Platform.loadEndlessCheckpoint();
      this.renderHome();
      this.showScreen('home');
    };
    $('btn-pause-quit').addEventListener('click', exitToHome);
    $('btn-battle-exit').addEventListener('click', exitToHome);
    $('btn-battle-mute').addEventListener('click', () => { AudioFX.toggleMute(); this.updateMuteButtons(); });
    $('btn-early-wave').addEventListener('click', () => this.engine.callNextWaveEarly());

    // In-Situ Popover
    $('pop-close').addEventListener('click', () => this.engine.cancelSelection());
    $('pop-btn-oc').addEventListener('click', () => {
      if (this.lastInspectedUid) this.engine.overclockUnit(this.lastInspectedUid);
    });
    $('pop-btn-recycle').addEventListener('click', () => {
      if (this.lastInspectedUid) this.engine.recycleUnit(this.lastInspectedUid);
    });

    // Modal close
    $('modal-close').addEventListener('click', () => $('modal-backdrop').classList.add('hidden'));
    $('modal-backdrop').addEventListener('click', (e) => {
      if (e.target === $('modal-backdrop')) $('modal-backdrop').classList.add('hidden');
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
          else if (!$('modal-backdrop').classList.contains('hidden')) $('modal-backdrop').classList.add('hidden');
        }
        return;
      }
      if (e.key >= '1' && e.key <= '8') {
        this.engine.selectCard(Number(e.key) - 1);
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
        if (this.engine.selectedCardIdx >= 0 || this.engine.shovelMode || this.engine.selectedUnit) {
          this.engine.cancelSelection();
        } else {
          this.engine.setPaused(!this.engine.paused);
        }
      }
    });
  }
}
