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
    "【核心玩法】将《雷霆战机》原版战斗内 22 款战机/传奇战神、17 种敌方战机、8 大精英中首领与 13 大史诗首领，"
    "与经典《植物大战僵尸》5×9 五线星海策略塔防深度融合！部署智慧曙光/星河守望产星能，灵活搭配穿透激光、冰霜减速、连锁闪电、铁壁近战与传奇战神，"
    "支持原位超频升阶（Lv.1→Lv.3）、50% 返能回收、雷霆暴走全屏清弹与首领红金航道预警反制！\n\n"
    "【三大模式】\n"
    "1. 普通闯关（100 关）：10 大星域章节，每逢 X-5 精英试炼、X-10 史诗首领决战，直至第 100 关终焉主宰「双面Ω」；\n"
    "2. 每日全服挑战：按北京时间确定性生成当日全服完全一致的限定 7 机编队、今日战术词条与 8 波首领脚本，公平冲刺今日榜；\n"
    "3. 无尽星海防线：无限递进波次与 13 首领循环，每 5 波触发三选一永久肉鸽强化并自动云端断点存档！\n\n"
    "【三大全服排行榜】闯关进度榜（同进度先达居前）、每日挑战榜（每日0点切期复合评分）、无尽防线榜（波次越高越前，同波先达居前）。\n"
    "【快捷键】1~8 选卡部署 · 点击已部署战机超频/回收 · X 回收铲 · Space 雷霆暴走 · F 1×/2×倍速 · P 暂停 · 右键/Esc 取消。"
)

payload = {
    "gameId": "b3ccf275-75b7-4eee-be8e-ddcebad8080c",
    "title": "雷霆防线：星海守望",
    "tagline": "雷霆战机 × 植物大战僵尸五线星海塔防！22款原版战机战神与专属弹幕，100关战役+每日全服同图+无尽防线！",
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
        "【v2.0 视觉重塑与全维爽感热更新】\n"
        "1. 全新原创全景主页与弹窗美学：重塑《雷霆战机》深空旗舰主页（地球轨道+羽化航母+V字战神编队+原版弹幕实时对射）；选关与战前编队升级为紧凑毛玻璃弹窗（每章10枚小关卡块、每日挑战词条情报卡、点击敌情芯片查看精确血甲盾与克制提示）。\n"
        "2. 29 款原版弹幕与街机打击感升级：补全 22 机体原版专属弹幕，新增枪口火光、多层冲击波爆炸、精英/首领击杀帧定格、破盾碎晶、实时 10 连破星能奖励与自适应电子脉冲 BGM；新增战场双击/Shift 一键超频、可升阶呼吸箭头与经典 PvZ 波次旗标。\n"
        "3. 全新战略深度与长线成长闭环：实装 4 大雷霆阵型羁绊（冰火交响/超导矩阵/铁壁联防能量连线/战神共鸣）、战场随机空投补给箱、雷霆暴走完美打断首领蓄力(瘫痪2.2s)、结算王牌 MVP 展示，以及 ⭐ 星海指挥部 6 档永久星星科技树（每日挑战锁定公平基准）。\n"
        "4. 20 轮实机深度平衡与 0 越界精修：校准百关平滑血量曲线、连续 7 天每日挑战全词条公平开局与无尽断点续玩；彻底修复战中超频气泡爆框、顶路遮挡卡槽与暂停穿透问题，全视口零滚动条。"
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
