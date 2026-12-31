import base64
import concurrent.futures
import json
import os
import sys
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE_API = "https://lightboat.feishuapp.com/app/app_17m36kt3srm/openapi/games"

AUTH_TOKEN = os.environ.get("QINGZHOU_AUTH_TOKEN", "")
UPLOAD_TOKEN = os.environ.get("QINGZHOU_UPLOAD_TOKEN", "")
if not AUTH_TOKEN or not UPLOAD_TOKEN:
    raise SystemExit("Missing QINGZHOU_AUTH_TOKEN or QINGZHOU_UPLOAD_TOKEN environment variables.")

HEADERS = {
    "Authorization": f"Bearer {AUTH_TOKEN}",
    "X-Upload-Token": UPLOAD_TOKEN,
    "Content-Type": "application/json",
}

CODE_FILE_PATHS = [
    "css/style.css",
    "js/data_units.js",
    "js/data_enemies.js",
    "js/data_stages.js",
    "js/audio.js",
    "js/platform.js",
    "js/engine.js",
    "js/home_showcase.js",
    "js/ui.js",
    "js/main.js",
]

# Crisp Dark-Arcade SVG Banner (#11131c, #1a1d29, #b7a7ff, #ffe08a)
BANNER_SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#191d32"/>
      <stop offset="55%" stop-color="#11131c"/>
      <stop offset="100%" stop-color="#1e1528"/>
    </linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#ffe08a"/>
      <stop offset="100%" stop-color="#f59e0b"/>
    </linearGradient>
    <linearGradient id="beam" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#b7a7ff" stop-opacity="0"/>
      <stop offset="40%" stop-color="#b7a7ff" stop-opacity="0.85"/>
      <stop offset="100%" stop-color="#ffe08a" stop-opacity="0.1"/>
    </linearGradient>
  </defs>
  <rect width="960" height="540" fill="url(#bg)"/>
  <g stroke="#b7a7ff" stroke-opacity="0.12" stroke-width="1">
    <line x1="80" y1="120" x2="880" y2="120"/><line x1="80" y1="210" x2="880" y2="210"/>
    <line x1="80" y1="300" x2="880" y2="300"/><line x1="80" y1="390" x2="880" y2="390"/>
    <line x1="80" y1="480" x2="880" y2="480"/>
    <line x1="160" y1="120" x2="160" y2="480"/><line x1="320" y1="120" x2="320" y2="480"/>
    <line x1="480" y1="120" x2="480" y2="480"/><line x1="640" y1="120" x2="640" y2="480"/>
    <line x1="800" y1="120" x2="800" y2="480"/>
  </g>
  <rect x="210" y="246" width="540" height="16" rx="8" fill="url(#beam)"/>
  <rect x="240" y="336" width="460" height="10" rx="5" fill="url(#beam)" opacity="0.65"/>
  <g transform="translate(185,254)">
    <polygon points="56,0 -26,-32 -12,0 -26,32" fill="#b7a7ff" stroke="#ffe08a" stroke-width="3"/>
    <polygon points="34,0 -10,-14 -4,0 -10,14" fill="#ffe08a"/>
  </g>
  <g transform="translate(760,254)">
    <polygon points="-66,0 28,-46 10,-16 42,-28 24,0 42,28 10,16 28,46" fill="#ff5c7a" fill-opacity="0.85" stroke="#ffe08a" stroke-width="3"/>
    <circle cx="-10" cy="0" r="14" fill="#1a1d29" stroke="#ffe08a" stroke-width="3"/>
  </g>
  <rect x="64" y="48" width="236" height="30" rx="15" fill="#1a1d29" stroke="#b7a7ff" stroke-opacity="0.5"/>
  <text x="182" y="68" fill="#b7a7ff" font-family="sans-serif" font-size="14" font-weight="800" text-anchor="middle" letter-spacing="2">THUNDER DEFENSE · PVZ</text>
  <text x="480" y="168" fill="#eef1ff" font-family="PingFang SC, Microsoft YaHei, sans-serif" font-size="60" font-weight="900" text-anchor="middle">雷霆防线：<tspan fill="url(#gold)">星海守望</tspan></text>
  <text x="480" y="454" fill="#b7a7ff" font-family="PingFang SC, Microsoft YaHei, sans-serif" font-size="22" font-weight="700" text-anchor="middle">22款原版战机战神 · 百关战役 · 每日全服同图 · 无尽波次</text>
</svg>"""

banner_data_path = os.path.join(ROOT, "scripts", "banner_data_url.txt")
if os.path.exists(banner_data_path):
    banner_url = open(banner_data_path, "r", encoding="ascii").read().strip()
else:
    banner_url = "data:image/svg+xml;base64," + base64.b64encode(BANNER_SVG.encode("utf-8")).decode("ascii")

html_content = open(os.path.join(ROOT, "index.html"), "r", encoding="utf-8").read()
code_files = [
    {"filePath": rel, "content": open(os.path.join(ROOT, rel), "r", encoding="utf-8").read()}
    for rel in CODE_FILE_PATHS
]

tag_groups = [
    {"dimensionKey": "genre", "dimensionLabel": "核心品类", "tags": ["策略塔防", "弹幕射击", "休闲策略"]},
    {"dimensionKey": "mechanics", "dimensionLabel": "细分玩法机制", "tags": ["5×9五线网格防线", "星能产矿经济", "原位超频升阶(Lv1~Lv3)", "雷霆暴走清弹", "首领航道预警反制", "每日全服同图限定挑战", "无尽波次三选一肉鸽"]},
    {"dimensionKey": "perspective", "dimensionLabel": "维度与视角", "tags": ["2D 横版", "2D 棋盘/网格"]},
    {"dimensionKey": "visualStyle", "dimensionLabel": "美术与视觉风格", "tags": ["暗夜星际UI", "科幻机甲战神", "霓虹弹幕特效"]},
    {"dimensionKey": "coreAppeal", "dimensionLabel": "核心能力与爽点", "tags": ["策略布阵与兵种克制", "战神降临满屏火力", "百关攀登与全服竞榜", "零疲劳磁吸经济"]},
    {"dimensionKey": "controls", "dimensionLabel": "操作与输入方式", "tags": ["纯鼠标点击", "鼠标拖拽布阵", "触屏友好", "快捷键支持(1~8/X/Space/F/P/Esc)"]},
    {"dimensionKey": "multiplayer", "dimensionLabel": "玩家人数与联机", "tags": ["单人挑战", "异步全服排行榜", "每日全服同图竞速积分"]},
    {"dimensionKey": "pacing", "dimensionLabel": "单局时长与节奏", "tags": ["短局快节奏(1~3分钟)", "思考与操作并重", "支持2倍速与提前召唤波次"]},
    {"dimensionKey": "scoringMode", "dimensionLabel": "计分与胜负模式", "tags": ["多阶独立排行榜", "同进度先达排名靠前", "每日复合竞速积分榜"]},
    {"dimensionKey": "progression", "dimensionLabel": "进度与局外系统", "tags": ["闯关进度保存", "百关渐进解锁22机体", "无尽云端断点续玩", "16项专属成就"]},
    {"dimensionKey": "difficulty", "dimensionLabel": "上手门槛与难度", "tags": ["自带新手引导", "一键智能推荐编队", "高关与无尽硬核策略上限"]},
    {"dimensionKey": "themeIp", "dimensionLabel": "题材与 IP 关联", "tags": ["雷霆战机IP衍生", "植物大战僵尸经典塔防玩法"]},
    {"dimensionKey": "audioVisual", "dimensionLabel": "视听与反馈质感", "tags": ["Web Audio合成音效", "粒子爆裂特效", "原版战机战神与Lucid首领贴图"]},
    {"dimensionKey": "techStack", "dimensionLabel": "技术栈与运行形态", "tags": ["多文件ES模块化HTML5", "Canvas 60fps引擎", "独立静态资源分离"]},
    {"dimensionKey": "playtestNotes", "dimensionLabel": "实测体验与推荐场景", "tags": ["午休摸鱼首选", "桌面/手机全适配", "HCI硕士论文交互规范实装"]},
    {"dimensionKey": "gameplay", "dimensionLabel": "玩法类型", "tags": ["策略塔防"]},
    {"dimensionKey": "theme", "dimensionLabel": "题材风格", "tags": ["科幻机甲", "星际空战"]},
    {"dimensionKey": "session_pace", "dimensionLabel": "单局节奏", "tags": ["短局快节奏", "分时段推进"]},
    {
        "dimensionKey": "thunder_pvz_features",
        "dimensionLabel": "雷霆星海塔防特色",
        "tags": [
            "13款经典战机+9大传奇战神",
            "17种敌机+8精英+13史诗首领",
            "10星域100关完整战役",
            "每日全服同图限定挑战",
            "无限波次无尽防线与断点续玩",
            "原位超频升阶与50%返能回收",
            "HCI人机交互硕士SDH-5界面架构",
        ],
    },
]

achievements = [
    {"key": "first_clear", "title": "防线启航", "description": "通过普通闯关第 1 关，打响雷霆防线第一战", "tier": "bronze", "icon": "rocket", "hidden": False},
    {"key": "boss_slayer_1", "title": "赤狼陨落", "description": "击败第 10 关章节首领「赤色之狼」", "tier": "bronze", "icon": "target", "hidden": False},
    {"key": "stage_25", "title": "星海守卫者", "description": "普通闯关突破第 25 关", "tier": "silver", "icon": "shield", "hidden": False},
    {"key": "stage_50", "title": "半程征服者", "description": "普通闯关突破第 50 关并击败「破坏者Ⅲ」", "tier": "silver", "icon": "medal", "hidden": False},
    {"key": "stage_80", "title": "战神总司令", "description": "普通闯关突破第 80 关并解锁全部传奇战神", "tier": "gold", "icon": "crown", "hidden": False},
    {"key": "stage_100", "title": "百关终焉主宰", "description": "通关全部 100 关并击败最终首领「双面Ω」！", "tier": "platinum", "icon": "trophy", "hidden": False},
    {"key": "daily_first", "title": "全服同频", "description": "首次通关「每日全服挑战」关卡", "tier": "bronze", "icon": "compass", "hidden": False},
    {"key": "daily_master", "title": "今日王牌指挥", "description": "在「每日全服挑战」中取得 16,500 分以上佳绩", "tier": "gold", "icon": "star", "hidden": False},
    {"key": "endless_10", "title": "无尽星海·十波", "description": "在无尽防线中成功坚守至第 10 波", "tier": "bronze", "icon": "flame", "hidden": False},
    {"key": "endless_25", "title": "深空钢铁壁垒", "description": "在无尽防线中成功坚守至第 25 波", "tier": "silver", "icon": "shield", "hidden": False},
    {"key": "endless_50", "title": "永恒星海传说", "description": "在无尽防线中成功坚守至第 50 波！", "tier": "platinum", "icon": "crown", "hidden": False},
    {"key": "overclock_max", "title": "终极超频", "description": "将任意战机或战神在战场上超频升阶至 Lv.3", "tier": "bronze", "icon": "zap", "hidden": False},
    {"key": "titan_deploy", "title": "战神降临", "description": "在战斗中部署任意高阶常驻传奇战神", "tier": "bronze", "icon": "sparkles", "hidden": False},
    {"key": "overdrive_blast", "title": "雷霆暴走", "description": "触发全军「雷霆暴走」状态横扫敌阵", "tier": "bronze", "icon": "zap", "hidden": False},
    {"key": "flawless_boss", "title": "滴水不漏", "description": "在保留全部 5 台防线拦截艇的情况下击败任意章节首领", "tier": "gold", "icon": "award", "hidden": False},
    {"key": "nuke_ace", "title": "星核清场专家", "description": "单次「雷霆无双」核爆同时摧毁 6 架及以上敌机", "tier": "silver", "icon": "flame", "hidden": False},
    {"key": "first_fusion", "title": "战神合体！", "description": "在战场上首次通过双机叠放合成任意原版传奇战神", "tier": "bronze", "icon": "sparkles", "hidden": False},
    {"key": "hybrid_engineer", "title": "星海改装师", "description": "通过非正统双机叠放完成 3 次跨系杂交改装", "tier": "silver", "icon": "zap", "hidden": False},
    {"key": "warp_dodge", "title": "星海魔术师", "description": "使用战术跃迁换路成功躲避首领死光或锁定打击", "tier": "silver", "icon": "compass", "hidden": False},
    {"key": "boss_disarm", "title": "拆炮破防专家", "description": "拆毁首领双侧副炮并击碎蓄力陨球触发破防眩晕", "tier": "gold", "icon": "target", "hidden": False},
]

leaderboards = [
    {
        "boardKey": "default",
        "title": "闯关进度榜",
        "description": "按普通闯关最高通过关卡（1~100关）排名，相同关卡进度按谁先达到该关卡排名靠前",
        "scoreMode": "high_score",
        "scoreUnit": "关",
        "resetPeriod": "none",
    },
    {
        "boardKey": "daily",
        "title": "每日挑战榜",
        "description": "每日北京时间0点重置，全服统一限定战机/战神与波次，按通关分+防线完整+速通+经济效率综合计分",
        "scoreMode": "high_score",
        "scoreUnit": "分",
        "resetPeriod": "daily",
    },
    {
        "boardKey": "endless",
        "title": "无尽防线榜",
        "description": "按无尽星海最高坚守波次排名，相同波次按谁先达到该波次排名靠前",
        "scoreMode": "high_score",
        "scoreUnit": "波",
        "resetPeriod": "none",
    },
]

description = (
    "【v3.1 融合体验与雷霆打击感终极重构 · 开局 60 秒即爽合传奇战神！】\n"
    "将《雷霆战机》原版 22 款战机/传奇战神、17 种敌机、8 大精英与 13 大史诗首领，与《PvZ 融合版》式双机合体、实时舰队跃迁、轻肉鸽地形深度融合！\n\n"
    "【五大核心爽点】\n"
    "1. 👑 原版 9 大战神场上双机合体 + 实时流光引导 + 6 种跨系杂交改装：场上已有配对机时，顶部卡坞自动亮起「👑可合体」流光，悬停/拖拽即在友机格亮起「👑 叠放合体 → 雷霆无双!」脉冲信标，叠放瞬间 120ms 顿帧 + 金紫光柱清弹觉醒！\n"
    "2. 🌀 战术跃迁实时换路 & 手动空中抢收：拖拽场上战机瞬移换格（6s 回充 + 落地击退无敌），躲首领死光奖 +12% 暴走；保留自动磁吸省心体验，主动抢收空中晶体额外触发 +25% 星能暴击与 2× 暴走充能！\n"
    "3. 🎲 10 章星域特色地形 & 波次战地改造三选一 & 1~35 关高频解锁：前 5 关每关必解新战机/战神，全 22 机 35 关内集齐！\n"
    "4. ⚡ UP 武器胶囊 & 指挥官双主动技 [Q/W] & 全分层伤害飘字/摇滚 BGM：普攻/破甲/暴击全分层飘字 + 金属命中/破甲碎裂音效 + 3 档动态电子摇滚 BGM！\n"
    "5. 💀 多部位拆解首领 & 300★ 十项星海科技 & 一秒连打下一关：早期 Boss 新增可打断红金蓄力 + 66%/33% 破甲瘫痪爆晶；结算支持 Top-5 输出占比、精准败因诊断与「沿用阵容直接开打下一关」！"
)

payload = {
    "gameId": "b3ccf275-75b7-4eee-be8e-ddcebad8080c",
    "title": "雷霆防线：星海守望",
    "tagline": "雷霆战机 × 融合塔防！原版9大战神场上双机合体、战术跃迁换路、10章地形波次肉鸽与UP弹幕过载！",
    "description": description,
    "sourceType": "html",
    "htmlContent": html_content,
    "codeFiles": code_files,
    "bannerUrl": banner_url,
    "scoreMode": "high_score",
    "scoreUnit": "关",
    "desktopOnly": False,
    "submitForReview": False,
    "updateScope": "content",
    "changelog": (
        "【v3.1 核心爽感、双机合体引导与雷霆打击感深度重构（完整保留 v3.0 融合版全套玩法）】\n"
        "1. 实时「双机战神合体」流光引导与觉醒仪式：场上部署配对机一半时，卡坞另一半自动亮起流光金边与「👑可合体」角标；悬停/选卡/拖拽时战场上直接亮起「👑 叠放合体 → 雷霆无双!」/「🔧 杂交改装」脉冲信标，叠放合体触发 120ms 顿帧 + 金紫光柱冲天 + 全屏清弹 + 战神觉醒横幅，第 1 关 45 秒即可爽合战神！\n"
        "2. 雷霆级打击感与视听盛宴：彻底开放全伤害分层飘字（普攻白字/破甲金字/暴击红金震动大字），补齐金属命中声、破甲碎裂声、空投提示音与抢收升调音，升级 3 档动态电子摇滚 BGM；普攻全弹幕补离子拖尾与短连射节奏，敌机新增受击微后仰、星形火花、破甲飞片、残血黑烟、冰蓝霜晶与灼烧烈焰、多层火球爆炸。\n"
        "3. 终结开局发呆 & 解锁曲线压缩至 1~35 关：第 1 关免编队窗直入战场，开局预部署 1 架「智慧曙光」，首波延迟压至 2.5s~3.2s；前 5 关每关必解锁新战机/战神，全部 22 款机体前 35 关集齐（兼容旧存档）。\n"
        "4. 微操正反馈与态势透明化：主动抢收空中晶体奖 +25% 星能暴击与 2× 暴走充能；第 5/10/20 关精英与首领补齐 1.8s 可打断蓄力预警与 66%/33% 破甲瘫痪爆晶、换道 1.2s 预告与宽容受击；卡坞按定位色彩编码不截断+悬停战术卡+预选卡+单机实时战绩；新增右侧 2.5s 航道来袭预警、平滑进度条/余敌数与「⚠️ 缺口」警示。\n"
        "5. 一秒连打心流与精准复盘：通关结算主推「🚀 沿用阵容·直接开打下一关」，新增 Top-5 主力输出占比条、精准败因诊断卡、下关新机预告与编队页实时合体/羁绊汇总。"
    ),
    "tagGroups": tag_groups,
    "achievements": achievements,
    "leaderboards": leaderboards,
}

print(f"Pushing modular HTML5 game: index.html ({len(html_content)} bytes) + {len(code_files)} codeFiles...")
req = urllib.request.Request(
    f"{BASE_API}/push",
    data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
    headers=HEADERS,
    method="POST",
)
try:
    with urllib.request.urlopen(req, timeout=60) as resp:
        res = json.loads(resp.read().decode("utf-8"))
except urllib.error.HTTPError as e:
    print(f"PUSH HTTP ERROR {e.code}:")
    print(e.read().decode("utf-8", errors="replace"))
    sys.exit(1)

print("PUSH RESULT:", json.dumps(res, ensure_ascii=False, indent=2))
game_id = res.get("gameId") or res.get("id")
if not game_id:
    raise SystemExit("No gameId in push response!")

with open(os.path.join(ROOT, "scripts", "last_push_response.json"), "w", encoding="utf-8") as f:
    json.dump(res, f, ensure_ascii=False, indent=2)

# Upload only new/updated static assets (check remote manifest first to save bandwidth, always sync bullets & crystal!)
vreq0 = urllib.request.Request(f"{BASE_API}/assets?gameId={game_id}", headers=HEADERS, method="GET")
existing_paths = set()
try:
    with urllib.request.urlopen(vreq0, timeout=30) as vresp0:
        m0 = json.loads(vresp0.read().decode("utf-8"))
        arr0 = m0.get("assets", m0) if isinstance(m0, dict) else m0
        if isinstance(arr0, list):
            for it in arr0:
                if isinstance(it, dict) and it.get("assetPath"):
                    existing_paths.add(it["assetPath"])
except Exception:
    pass

assets_dir = os.path.join(ROOT, "assets")
asset_list = []
for r, _, files in os.walk(assets_dir):
    for fn in sorted(files):
        if fn.startswith("."):
            continue
        full = os.path.join(r, fn)
        rel = os.path.relpath(full, assets_dir).replace("\\", "/")
        if rel not in existing_paths:
            asset_list.append((rel, full))

print(f"Uploading {len(asset_list)} missing static assets (existing={len(existing_paths)}) to gameId={game_id}...")


def upload_one(item):
    rel, full = item
    b64 = base64.b64encode(open(full, "rb").read()).decode("ascii")
    body = json.dumps({"gameId": game_id, "assetPath": rel, "contentBase64": b64}).encode("utf-8")
    for attempt in range(3):
        try:
            areq = urllib.request.Request(f"{BASE_API}/assets/upload", data=body, headers=HEADERS, method="POST")
            with urllib.request.urlopen(areq, timeout=60) as aresp:
                return rel, True, aresp.read().decode("utf-8")
        except Exception as exc:
            if attempt == 2:
                return rel, False, str(exc)


ok_count = 0
fail_list = []
with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
    for rel, ok, msg in ex.map(upload_one, asset_list):
        if ok:
            ok_count += 1
        else:
            fail_list.append((rel, msg))
            print("UPLOAD FAILED:", rel, msg)

print(f"Assets uploaded: {ok_count}/{len(asset_list)}")
if fail_list:
    raise SystemExit(f"Some assets failed to upload: {fail_list}")

# Verify asset manifest from platform
vreq = urllib.request.Request(f"{BASE_API}/assets?gameId={game_id}", headers=HEADERS, method="GET")
with urllib.request.urlopen(vreq, timeout=30) as vresp:
    manifest = json.loads(vresp.read().decode("utf-8"))
assets_remote = manifest.get("assets", manifest) if isinstance(manifest, dict) else manifest
print(f"VERIFIED REMOTE ASSETS COUNT: {len(assets_remote) if isinstance(assets_remote, list) else manifest}")
print("PREVIEW URL:", res.get("previewUrl"))
print("GAME ID:", game_id)
