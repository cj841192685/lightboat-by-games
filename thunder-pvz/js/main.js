// ==================== ENTRYPOINT BOOTSTRAP ====================
import { BattleEngine } from './engine.js';
import { HomeShowcase } from './home_showcase.js';
import { GameUI } from './ui.js';

const canvas = document.getElementById('battle-canvas');
const homeCanvas = document.getElementById('home-showcase-canvas');
let ui = null;

const showcase = new HomeShowcase(homeCanvas);

const engine = new BattleEngine(canvas, {
  onHudUpdate: (snap) => ui?.updateBattleHud(snap),
  onUnitInspect: (info) => ui?.updateUnitPopover(info),
  onHybridChoice: (info) => ui?.updateHybridChoicePopover(info),
  onToast: (msg, tone) => ui?.showToast(msg, tone),
  onEndlessPerkPrompt: (waveNum, choices, kind) => ui?.showEndlessPerkModal(waveNum, choices, kind),
  onBattleEnd: (res) => ui?.handleBattleEnd(res),
});

ui = new GameUI(engine, showcase);
ui.init();

// Expose clean debug hooks for automated verification
window.__THUNDER_PVZ__ = { engine, ui, showcase };
