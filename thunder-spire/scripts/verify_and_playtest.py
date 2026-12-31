import http.server
import os
import re
import threading
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRATCH = r"C:\Users\Administrator\.gemini\antigravity\brain\ce1240e6-0cd9-4227-a1ff-0a5ffbc51ff0\scratch"
os.makedirs(SCRATCH, exist_ok=True)

# 1. Static checks
html = open(os.path.join(ROOT, "game.html"), encoding="utf-8").read()
assert not re.findall(r'(?:src|href)=["\']https?://', html), "External CDN detected!"
asset_refs = sorted(set(re.findall(r'\./assets/[a-zA-Z0-9_./-]+', html)))
for ref in asset_refs:
    full = os.path.join(ROOT, ref[2:].replace("/", os.sep))
    assert os.path.exists(full), f"Missing referenced asset: {ref}"
print(f"[STATIC] {len(asset_refs)} asset paths verified on disk. Zero external CDN.")

for hook in ["QINGZHOU_SUBMIT_SCORE", "qzLeaderboard", "qzCloudSave", "QINGZHOU_UNLOCK_ACHIEVEMENT"]:
    assert hook in html, f"Missing Qingzhou hook: {hook}"
print("[STATIC] Qingzhou SDK hooks verified.")


def check_hand_unclipped(page, label):
    rep = page.evaluate("""() => {
      const cards = [...document.querySelectorAll('.hand-fan .game-card')];
      const vh = window.innerHeight;
      const vw = window.innerWidth;
      const clipped = [];
      let maxBottom = 0;
      let svgCnt = 0;
      cards.forEach((c, i) => {
        const r = c.getBoundingClientRect();
        maxBottom = Math.max(maxBottom, r.bottom);
        if (c.querySelector('.card-emblem-svg')) svgCnt++;
        if (r.bottom > vh + 0.5 || r.top < -0.5 || r.left < -2 || r.right > vw + 2) {
          clipped.push({ i, top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), vh, vw });
        }
      });
      return {
        count: cards.length,
        svgCnt,
        maxBottom: Math.round(maxBottom),
        vh,
        clipped,
        overflowX: document.documentElement.scrollWidth > window.innerWidth,
        overflowY: document.documentElement.scrollHeight > window.innerHeight,
      };
    }""")
    print(f"[HAND CHECK {label}]", rep)
    assert rep["count"] > 0, f"No cards rendered for {label}"
    assert rep["svgCnt"] == rep["count"], f"Missing SVG card emblems in {label}: {rep}"
    assert not rep["clipped"], f"Hand cards clipped in {label}: {rep['clipped']}"
    assert not rep["overflowX"] and not rep["overflowY"], f"Outer overflow in {label}: {rep}"
    return rep


# 2. Local HTTP server
class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)
    def log_message(self, format, *args):
        pass


httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
port = httpd.server_address[1]
t = threading.Thread(target=httpd.serve_forever, daemon=True)
t.start()
url = f"http://127.0.0.1:{port}/game.html"
print(f"[SERVER] Serving on {url}")

errors = []
failed_reqs = []

with sync_playwright() as p:
    try:
        browser = p.chromium.launch(headless=True, channel="chrome")
    except Exception:
        browser = p.chromium.launch(headless=True, channel="msedge")
    page = browser.new_page(viewport={"width": 1280, "height": 720})
    page.on("pageerror", lambda e: errors.append(f"PAGEERROR: {e}"))
    page.on("console", lambda m: errors.append(f"CONSOLE_ERR: {m.text}") if m.type == "error" else None)
    page.on("requestfailed", lambda r: failed_reqs.append(f"REQ_FAIL: {r.url}"))

    page.goto(url, wait_until="networkidle")
    page.wait_for_timeout(450)

    # Check 14 pilots, 50 Hextechs, Roy recommended badge, Quick Start button, zero overflow
    title_rep = page.evaluate("""() => {
      const imgs = [...document.querySelectorAll('img')];
      return {
        total: imgs.length,
        broken: imgs.filter(i => !i.complete || i.naturalWidth === 0).map(i => i.src),
        overflowX: document.documentElement.scrollWidth > window.innerWidth,
        overflowY: document.documentElement.scrollHeight > window.innerHeight,
        pilotTiles: document.querySelectorAll('.pilot-tile').length,
        hexCount: Object.keys(HEXTECH_AUGMENTS).length,
        tfHexCount: Object.values(HEXTECH_AUGMENTS).filter(h => h.tfExclusive).length,
        hasRoyRec: !!document.querySelector('.hero-rec-pill'),
        hasQuickStart: !!document.querySelector('[data-act="quick_start"]'),
      };
    }""")
    print("[TITLE 1280x720]", title_rep)
    assert title_rep["pilotTiles"] == 14, f"Expected 14 pilots, got {title_rep['pilotTiles']}"
    assert title_rep["hexCount"] == 50, f"Expected 50 Hextechs, got {title_rep['hexCount']}"
    assert title_rep["tfHexCount"] == 12, f"Expected 12 TF Hextechs, got {title_rep['tfHexCount']}"
    assert title_rep["hasRoyRec"], "Missing Roy beginner recommendation badge!"
    assert title_rep["hasQuickStart"], "Missing Quick Start button!"
    assert not title_rep["broken"], f"Broken images on title: {title_rep['broken']}"
    assert not title_rep["overflowX"] and not title_rep["overflowY"], "Outer scrollbar overflow on title!"
    page.screenshot(path=os.path.join(SCRATCH, "01_title_roy.png"))

    # Test Codex, History, Achievements, Leaderboard modals
    for act in ["open_codex", "open_history", "open_achievements", "open_leaderboard"]:
        page.click(f'[data-act="{act}"]')
        page.wait_for_timeout(120)
        page.click('[data-act="close_modal"]')
        page.wait_for_timeout(80)

    # Test 15-sec Quick Start (Roy -> Hextech Draft -> Auto Floor 1 Combat!)
    page.click('[data-act="quick_start"]')
    page.wait_for_timeout(250)
    assert page.locator('.hex-card').count() == 3, "Quick start should open Act 1 Hextech draft!"
    page.click('[data-act="pick_hextech"][data-idx="0"]')
    page.wait_for_timeout(350)
    assert page.locator('.combat-screen').count() == 1, "Picking Hextech from Quick Start should jump straight into Floor 1 Combat!"
    check_hand_unclipped(page, "1280x720_5cards")
    page.screenshot(path=os.path.join(SCRATCH, "02_combat_quickstart_roy.png"))

    # Check 10-card hand unclipped + hexagonal shield field + holo pedestals!
    page.evaluate("""() => {
      const cb = Engine.state.combat;
      cb.block = 18;
      while (cb.hand.length < 10) {
        cb.hand.push({ uid: 't10_' + cb.hand.length, id: 'ic_strike', upgraded: false });
      }
      UI.render();
    }""")
    page.wait_for_timeout(180)
    check_hand_unclipped(page, "1280x720_10cards")
    assert page.locator('.pilot-hex-shield').count() == 1, "Hexagonal energy shield should render when block > 0!"
    assert page.locator('.holo-pedestal').count() >= 2, "Holographic pedestals should render under pilot & enemies!"
    page.screenshot(path=os.path.join(SCRATCH, "03_combat_10cards_hexshield.png"))

    # Test Multi-hit Combo + Victory Climax Delay (520ms) -> Reward Screen (Auto-gold, Tags, Owned xN, Free Reroll)
    page.evaluate("""() => {
      Engine.startNewRun(41, 0, true);
      Engine.chooseBlessing(0);
      if (Engine.state.screen === 'hextech') Engine.pickHextech(0);
      Engine.enterMapNode(Engine.getReachableNodeIds()[0]);
      const cb = Engine.state.combat;
      cb.energy = 6;
      cb.hand.unshift({ uid: 'combo_1', id: 'wt_tantrum', upgraded: true });
      cb.hand.unshift({ uid: 'combo_0', id: 'wt_prostrate', upgraded: false });
      cb.enemies = [cb.enemies[0]];
      cb.enemies[0].hp = 10;
      cb.enemies[0].block = 0;
      cb.enemies[0].status.curlUp = 0;
      UI.render();
    }""")
    page.wait_for_timeout(150)
    # Play prostrate then tantrum (4 hits -> triggers Combo 3+ & kills enemy -> victory_delay!)
    page.click('.hand-fan .game-card[data-idx="0"]')
    page.wait_for_timeout(120)
    page.click('.hand-fan .game-card[data-idx="0"]')
    page.wait_for_timeout(120)
    alive_e = page.locator('.enemy-unit.targetable')
    if alive_e.count() > 0:
        alive_e.first.click()
    page.wait_for_timeout(180)
    combo_check = page.evaluate("""() => ({
      screen: Engine.state.screen,
      phase: Engine.state.combat ? Engine.state.combat.phase : null,
      maxCombo: Engine.state.run.stats.maxCombo,
      hasComboBadge: !!document.querySelector('.combo-badge'),
    })""")
    print("[COMBO & VICTORY DELAY]", combo_check)
    assert combo_check["maxCombo"] >= 3, f"Expected maxCombo >= 3, got {combo_check}"

    # Wait for 520ms + stagger delay to smoothly enter Reward screen
    page.wait_for_timeout(950)
    assert page.locator('[data-act="finish_reward"]').count() == 1, "Should enter Reward screen after victory delay!"
    rw_check = page.evaluate("""() => ({
      autoGold: !!document.querySelector('.reward-gold-auto'),
      tags: document.querySelectorAll('.rcs-tag').length,
      owned: document.querySelectorAll('.rcs-owned').length,
      rerollBtn: !!document.querySelector('[data-act="reroll_reward"]'),
      beforeIds: Engine.state.reward.cards.map(c => c.id),
    })""")
    print("[REWARD SCREEN]", rw_check)
    assert rw_check["autoGold"], "Reward gold should auto-credit!"
    assert rw_check["tags"] >= 3 and rw_check["owned"] >= 3, "Reward cards missing archetype tags / owned counts!"
    assert rw_check["rerollBtn"], "Missing free reward reroll button!"
    page.screenshot(path=os.path.join(SCRATCH, "04_reward_enhanced.png"))

    # Click Free Reroll and verify cards change
    page.click('[data-act="reroll_reward"]')
    page.wait_for_timeout(150)
    after_ids = page.evaluate("() => Engine.state.reward.cards.map(c => c.id)")
    assert after_ids != rw_check["beforeIds"], "Reward reroll did not refresh cards!"
    page.click('[data-act="claim_card"][data-idx="0"]')
    page.wait_for_timeout(120)
    page.click('[data-act="finish_reward"]')
    page.wait_for_timeout(200)

    # Test Map scroll preservation across pressing 'D' (open/close Deck) + Quick First Floor button!
    page.evaluate("""() => {
      Engine.startNewRun(0, 0, false);
      Engine.chooseBlessing(0);
    }""")
    page.wait_for_timeout(220)
    assert page.locator('[data-act="quick_first_floor"]').count() == 1, "Missing quick first floor strike button on map!"
    page.evaluate("() => { const b = document.getElementById('map-scroll-box'); if (b) b.scrollTop = 260; }")
    page.wait_for_timeout(100)
    page.keyboard.press("d")
    page.wait_for_timeout(150)
    page.keyboard.press("d")
    page.wait_for_timeout(180)
    scroll_after = page.evaluate("() => document.getElementById('map-scroll-box')?.scrollTop || 0")
    print(f"[MAP SCROLL PRESERVE] scrollTop after D toggle: {scroll_after}")
    assert abs(scroll_after - 260) < 12, f"Map scroll jumped on D toggle! Got {scroll_after}"

    # Test Rosina Silent Discard Core Cards (si_reflex, si_tactician, si_eviscerate) + hx_s_cyber >= 4 + Echo Form w/ Picker!
    mech_check = page.evaluate("""() => {
      // 1) Rosina Discard Synergy
      Engine.startNewRun(7, 0, false);
      Engine.chooseBlessing(0);
      Engine.enterMapNode(Engine.getReachableNodeIds()[0]);
      const cb = Engine.state.combat;
      const hasStarterReflex = Engine.state.run.deck.some(c => c.id === 'si_reflex');
      cb.hand = [
        { uid: 'd_prep', id: 'si_prep', upgraded: true },
        { uid: 'd_ref', id: 'si_reflex', upgraded: false },
        { uid: 'd_tac', id: 'si_tactician', upgraded: false },
        { uid: 'd_evi', id: 'si_eviscerate', upgraded: false },
      ];
      cb.drawPile = [
        { uid: 'dr1', id: 'si_strike', upgraded: false },
        { uid: 'dr2', id: 'si_strike', upgraded: false },
        { uid: 'dr3', id: 'si_defend', upgraded: false },
        { uid: 'dr4', id: 'si_defend', upgraded: false },
        { uid: 'dr5', id: 'si_strike', upgraded: false },
      ];
      cb.energy = 1;
      const eviCostBefore = getCardCost(cb.hand[3], cb);
      Engine.playCard(0, null); // opens 2-card discard picker
      const pk = Engine.state.picker;
      const idxRef = pk.cards.findIndex(c => c.uid === 'd_ref');
      const idxTac = pk.cards.findIndex(c => c.uid === 'd_tac');
      Engine.togglePickerIndex(idxRef);
      Engine.togglePickerIndex(idxTac);
      Engine.confirmPicker();
      const eviInst = cb.hand.find(c => c.uid === 'd_evi');
      const eviCostAfter = eviInst ? getCardCost(eviInst, cb) : -99;
      const discardRes = {
        hasStarterReflex,
        discardsThisTurn: cb.discardsThisTurn,
        energyAfter: cb.energy, // started 1 + Rosina 1 + Tactician 1 = 3!
        handLenAfter: cb.hand.length, // started 4 -1 prep +2 draw -2 discard +1 Rosina +2 Reflex = 6!
        eviCostBefore,
        eviCostAfter, // 3 - 2 = 1!
      };

      // 2) hx_s_cyber >= 4 block even with 1 relic
      Engine.startNewRun(0, 0, true);
      Engine.chooseBlessing(0);
      Engine.state.run.hextechs = [{ id: 'hx_s_cyber', counter: 0, used: false, overflowBlock: 0 }];
      Engine.state.run.hextechDraft = null;
      Engine.state.hextechDraft = null;
      Engine.state.screen = 'map';
      Engine.enterMapNode(Engine.getReachableNodeIds()[0]);
      const cyberBlock = Engine.state.combat.block;

      // 3) Echo Form + state.picker (si_acrobat played twice!)
      const cb3 = Engine.state.combat;
      cb3.playerStatus.echoForm = 1;
      cb3.cardsPlayedTurn = 0;
      cb3.energy = 3;
      cb3.hand = [
        { uid: 'ec_acro', id: 'si_acrobat', upgraded: false },
        { uid: 'ec_s1', id: 'ic_strike', upgraded: false },
        { uid: 'ec_s2', id: 'ic_defend', upgraded: false },
      ];
      cb3.drawPile = [
        { uid: 'ed1', id: 'ic_strike', upgraded: false },
        { uid: 'ed2', id: 'ic_strike', upgraded: false },
        { uid: 'ed3', id: 'ic_strike', upgraded: false },
        { uid: 'ed4', id: 'ic_defend', upgraded: false },
        { uid: 'ed5', id: 'ic_defend', upgraded: false },
        { uid: 'ed6', id: 'ic_defend', upgraded: false },
      ];
      Engine.playCard(0, null); // 1st play draws 3 -> opens discard picker #1
      const picker1Open = !!Engine.state.picker;
      Engine.togglePickerIndex(0);
      Engine.confirmPicker(); // resolves play #1 -> triggers Echo play #2 -> draws 3 -> opens discard picker #2!
      const picker2Open = !!Engine.state.picker;
      if (picker2Open) {
        Engine.togglePickerIndex(0);
        Engine.confirmPicker();
      }
      const echoCardsDiscarded = cb3.discardPile.length; // 2 discarded + 1 si_acrobat = 3!

      return { discardRes, cyberBlock, picker1Open, picker2Open, echoCardsDiscarded };
    }""")
    print("[MECHANICS CHECK]", mech_check)
    assert mech_check["discardRes"]["hasStarterReflex"], "Rosina should start with si_reflex!"
    assert mech_check["discardRes"]["discardsThisTurn"] == 2
    assert mech_check["discardRes"]["energyAfter"] >= 3, f"Tactician + Rosina should grant energy: {mech_check['discardRes']}"
    assert mech_check["discardRes"]["eviCostBefore"] == 3 and mech_check["discardRes"]["eviCostAfter"] == 1, f"Eviscerate cost didn't reduce: {mech_check['discardRes']}"
    assert mech_check["cyberBlock"] >= 4, f"hx_s_cyber block should be >= 4, got {mech_check['cyberBlock']}"
    assert mech_check["picker1Open"] and mech_check["picker2Open"], "Echo Form + state.picker swallowed 2nd play!"
    assert mech_check["echoCardsDiscarded"] == 3, f"Expected 3 cards in discard after Echo Acrobat, got {mech_check['echoCardsDiscarded']}"

    # Test Daily Challenge flow
    page.evaluate("() => { Engine.abandonRunToTitle(true); }")
    page.wait_for_timeout(150)
    page.click('[data-act="start_daily"]')
    page.wait_for_timeout(220)
    daily_ok = page.evaluate("() => !!(Engine.state.run && Engine.state.run.isDaily)")
    assert daily_ok, "Daily challenge failed to launch!"

    # Test Gameover Debrief UI (final deck recap, highlights, cause of death, next achievement bar, quick restart)
    page.evaluate("""() => {
      Engine.chooseBlessing(0);
      if (Engine.state.screen === 'hextech') Engine.pickHextech(0);
      Engine.enterMapNode(Engine.getReachableNodeIds()[0]);
      Engine.state.run.stats.maxSingleHit = 44;
      Engine.state.run.stats.maxCombo = 7;
      Engine.state.run.stats.maxBlockTurn = 32;
      Engine.state.run.lastDamageSource = {
        enemyTid: 'jaw_worm', enemyName: '重颚猎杀舰', intentLabel: '破甲咬合', dmg: 14, floor: 1, act: 1, turn: 2
      };
      Engine.state.run.hp = 1;
      // Trigger fatal enemy attack via direct enemyAttack or finishRun
      Engine.state.combat.enemies[0].intent = { type:'atk', dmg:30, label:'破甲咬合', fn: c => c.enemyAttack(Engine.state.combat.enemies[0], 30) };
      Engine.state.combat.block = 0;
      Engine.endPlayerTurn();
    }""")
    page.wait_for_timeout(650)
    debrief_rep = page.evaluate("""() => ({
      screen: Engine.state.screen,
      highlights: document.querySelectorAll('.rh-kpi').length,
      hasDebrief: !!document.querySelector('.debrief-box'),
      deckChips: document.querySelectorAll('.rd-chip').length,
      hasNextAch: !!document.querySelector('.next-ach-box'),
      hasQuickRestart: !!document.querySelector('[data-act="quick_restart"]'),
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
      overflowY: document.documentElement.scrollHeight > window.innerHeight,
    })""")
    print("[DEBRIEF GAMEOVER]", debrief_rep)
    assert debrief_rep["screen"] == "gameover", f"Expected gameover screen, got {debrief_rep}"
    assert debrief_rep["highlights"] == 4 and debrief_rep["hasDebrief"] and debrief_rep["deckChips"] >= 4
    assert debrief_rep["hasNextAch"] and debrief_rep["hasQuickRestart"]
    assert not debrief_rep["overflowX"] and not debrief_rep["overflowY"], "Outer overflow on gameover debrief!"
    page.screenshot(path=os.path.join(SCRATCH, "05_gameover_debrief.png"))

    # Test Compact 960x600 Viewport (5 cards AND 10 cards completely unclipped!)
    page.set_viewport_size({"width": 960, "height": 600})
    page.evaluate("""() => {
      Engine.quickStartRun(0, 0, false);
    }""")
    page.wait_for_timeout(320)
    check_hand_unclipped(page, "960x600_5cards")
    page.screenshot(path=os.path.join(SCRATCH, "06_compact_960x600_5cards.png"))

    page.evaluate("""() => {
      const cb = Engine.state.combat;
      cb.block = 12;
      while (cb.hand.length < 10) {
        cb.hand.push({ uid: 'c10_' + cb.hand.length, id: 'ic_defend', upgraded: false });
      }
      UI.render();
    }""")
    page.wait_for_timeout(200)
    check_hand_unclipped(page, "960x600_10cards")
    page.screenshot(path=os.path.join(SCRATCH, "07_compact_960x600_10cards.png"))

    # Also screenshot Act 2 Boss battlefield atmosphere at 1280x720
    page.set_viewport_size({"width": 1280, "height": 720})
    page.evaluate("""() => {
      Engine.startNewRun(17, 0, true);
      Engine.chooseBlessing(0);
      if (Engine.state.screen === 'hextech') Engine.pickHextech(0);
      Engine.state.run.act = 2;
      Engine.state.run.floor = 20;
      const bossNode = Engine.state.run.map.nodes.find(n => n.type === 'boss');
      Engine.state.run.map.currentNodeId = null;
      bossNode.row = 0;
      Engine.state.run.map.bossGroup = ['boss_automaton'];
      Engine.enterMapNode(bossNode.id);
      Engine.state.combat.block = 24;
      Engine.state.combat.comboCount = 6;
      UI.render();
    }""")
    page.wait_for_timeout(250)
    check_hand_unclipped(page, "1280x720_act2_boss")
    page.screenshot(path=os.path.join(SCRATCH, "08_act2_boss_atmosphere.png"))

    browser.close()

httpd.shutdown()

assert not failed_reqs, f"Failed requests: {failed_reqs}"
assert not errors, f"Runtime JS errors: {errors}"
print("\nALL PLAYTEST ASSERTIONS PASSED WITH ZERO ERRORS!")
