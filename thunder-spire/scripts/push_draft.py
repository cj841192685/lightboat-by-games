import base64
import json
import os
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HTML_PATH = os.path.join(ROOT, "game.html")
BANNER_PATH = os.path.join(ROOT, "banner.svg")
ASSETS_DIR = os.path.join(ROOT, "assets")

BASE_API = "https://lightboat.feishuapp.com/app/app_17m36kt3srm/openapi/games"
AUTH_TOKEN = os.environ.get("QINGZHOU_AUTH_TOKEN", "")
UPLOAD_TOKEN = os.environ.get("QINGZHOU_UPLOAD_TOKEN", "")
if not AUTH_TOKEN or not UPLOAD_TOKEN:
    raise SystemExit("请先通过环境变量设置 QINGZHOU_AUTH_TOKEN 和 QINGZHOU_UPLOAD_TOKEN 后再执行推送。")

HEADERS = {
    "Authorization": f"Bearer {AUTH_TOKEN}",
    "X-Upload-Token": UPLOAD_TOKEN,
    "Content-Type": "application/json",
}

html = open(HTML_PATH, "r", encoding="utf-8").read()
banner_url = "data:image/svg+xml;base64," + base64.b64encode(open(BANNER_PATH, "rb").read()).decode("ascii")

tag_groups = [
    {"dimensionKey": "genre", "dimensionLabel": "核心品类", "tags": ["策略卡牌", "肉鸽构筑", "回合制策略"]},
    {"dimensionKey": "mechanics", "dimensionLabel": "细分玩法机制", "tags": ["类杀戮尖塔爬塔", "海克斯科技三选一(银/金/棱彩)", "每槽独立刷新骰子", "卡组构筑与删牌精简", "敌方意图预告", "四大职业流派引擎", "星核遗物与药剂联动", "分支星图路线抉择", "进阶模式(A0~A10)与无尽星渊"]},
    {"dimensionKey": "perspective", "dimensionLabel": "维度与视角", "tags": ["2D 横版", "2D 俯视星图"]},
    {"dimensionKey": "visualStyle", "dimensionLabel": "美术与视觉风格", "tags": ["暗夜星际UI", "全息矩阵风", "雷霆原版立绘与敌机"]},
    {"dimensionKey": "coreAppeal", "dimensionLabel": "核心能力与爽点", "tags": ["卡组构筑深度策略", "流派连携核爆爽感", "高难进阶极限决策", "多角色重复可玩性"]},
    {"dimensionKey": "controls", "dimensionLabel": "操作与输入方式", "tags": ["纯鼠标点击", "支持卡牌拖拽出牌", "触屏友好", "快捷键辅助(1~9/E/D/M/Esc)"]},
    {"dimensionKey": "multiplayer", "dimensionLabel": "玩家人数与联机", "tags": ["单人挑战", "异步全服排行榜", "五大独立分榜竞技"]},
    {"dimensionKey": "pacing", "dimensionLabel": "单局时长与节奏", "tags": ["思考与操作并重", "随时云端断点续玩", "单局12~20分钟"]},
    {"dimensionKey": "scoringMode", "dimensionLabel": "计分与胜负模式", "tags": ["高分榜", "多阶独立排行榜", "杀戮尖塔复合计分", "最短用时竞速", "无尽爬塔层数榜"]},
    {"dimensionKey": "progression", "dimensionLabel": "进度与局外系统", "tags": ["闯关进度保存", "多角色可选", "云端跨设备中局续玩", "A0~A10进阶解锁", "16项专属成就"]},
    {"dimensionKey": "difficulty", "dimensionLabel": "上手门槛与难度", "tags": ["自带新手引导", "易上手难精通", "进阶A10硬核攀登"]},
    {"dimensionKey": "themeIp", "dimensionLabel": "题材与 IP 关联", "tags": ["雷霆战机IP衍生", "经典杀戮尖塔致敬"]},
    {"dimensionKey": "audioVisual", "dimensionLabel": "视听与反馈质感", "tags": ["Web Audio合成音效", "粒子爆裂特效", "激光束与飘字反馈", "动态伤盾实时计算"]},
    {"dimensionKey": "techStack", "dimensionLabel": "技术栈与运行形态", "tags": ["逻辑与静态资源分离", "Canvas特效层+DOM卡牌", "零外链离线可用"]},
    {"dimensionKey": "playtestNotes", "dimensionLabel": "实测体验与推荐场景", "tags": ["桌面/手机全适配", "雷霆战机情怀必玩", "杀戮尖塔老粉狂喜"]},
    {"dimensionKey": "gameplay", "dimensionLabel": "玩法类型", "tags": ["策略卡牌", "回合制对战"]},
    {"dimensionKey": "theme", "dimensionLabel": "题材风格", "tags": ["科幻机甲", "星际空战"]},
    {"dimensionKey": "session_pace", "dimensionLabel": "单局节奏", "tags": ["分时段推进", "轻竞技"]},
    {
        "dimensionKey": "thunder_spire_features",
        "dimensionLabel": "雷霆尖塔构筑特色",
        "tags": [
            "14位雷霆全员驾驶员",
            "38枚白银/黄金/棱彩海克斯强化",
            "铁壁/幽影/矩阵/神谕四大体系",
            "139+可升级卡牌与专属王牌",
            "45+星核遗物与14种战术药剂",
            "6大史诗首领(时钟/双阶段/形态切换)",
            "星海奇遇与僚机驾驶员驰援",
        ],
    },
]

achievements = [
    {"key": "first_blood", "title": "星海首胜", "description": "首次击败雷霆尖塔的敌方编队", "tier": "bronze", "icon": "crosshair", "hidden": False},
    {"key": "elite_hunter", "title": "精英猎手", "description": "击溃精英守卫并缴获星核遗物", "tier": "bronze", "icon": "target", "hidden": False},
    {"key": "act1_clear", "title": "突破外环星港", "description": "击败第 1 幕首领，进入绯红要塞", "tier": "bronze", "icon": "rocket", "hidden": False},
    {"key": "act2_clear", "title": "攻克绯红要塞", "description": "击败第 2 幕首领，直抵终焉尖塔", "tier": "silver", "icon": "flame", "hidden": False},
    {"key": "spire_victor", "title": "尖塔征服者", "description": "击败第 3 幕终焉首领，征服雷霆尖塔！", "tier": "gold", "icon": "trophy", "hidden": False},
    {"key": "perfect_boss", "title": "零损王牌", "description": "无伤击败任意一幕的首领（未损失生命）", "tier": "gold", "icon": "shield", "hidden": False},
    {"key": "block_fortress", "title": "绝对壁垒", "description": "单回合内累计获得 50 点及以上护盾", "tier": "silver", "icon": "shield", "hidden": False},
    {"key": "overkill_strike", "title": "歼星重击", "description": "单次攻击造成 60 点及以上超高伤害", "tier": "silver", "icon": "zap", "hidden": False},
    {"key": "poison_master", "title": "天蝎蚀星", "description": "令单个敌人叠加 30 层及以上腐蚀", "tier": "silver", "icon": "skull", "hidden": False},
    {"key": "orb_architect", "title": "矩阵架构师", "description": "单场战斗累计激发 8 次及以上僚机充能球", "tier": "silver", "icon": "sparkles", "hidden": False},
    {"key": "swordholder_divinity", "title": "执剑威慑时刻", "description": "进入「执剑神性」姿态并单回合打出 80+ 伤害", "tier": "gold", "icon": "crown", "hidden": False},
    {"key": "minimalist", "title": "极简构筑师", "description": "以 12 张或更少卡牌通关第 3 幕", "tier": "platinum", "icon": "gem", "hidden": False},
    {"key": "relic_hoarder", "title": "星核收藏家", "description": "单局同时持有 10 件及以上星核遗物", "tier": "silver", "icon": "award", "hidden": False},
    {"key": "speed_climber", "title": "极速破塔", "description": "在 10 分钟（600 秒）内通关全部 3 幕", "tier": "gold", "icon": "timer", "hidden": False},
    {"key": "multi_pilot_ace", "title": "全能舰队统帅", "description": "使用至少 3 名不同流派的驾驶员完成通关", "tier": "gold", "icon": "medal", "hidden": False},
    {"key": "ascension_master", "title": "星穹登神者", "description": "通关进阶模式（A1+）或闯入无尽星渊第 35 层", "tier": "platinum", "icon": "crown", "hidden": False},
    {"key": "hextech_awakening", "title": "海克斯觉醒", "description": "在海克斯科技模式中单局集齐 3 枚海克斯强化", "tier": "silver", "icon": "zap", "hidden": False},
    {"key": "prismatic_overlord", "title": "棱彩超频主宰", "description": "携带棱彩海克斯击败至少 1 名位面首领", "tier": "gold", "icon": "sparkles", "hidden": False},
    {"key": "spire_heart_slayer", "title": "终焉核粉碎者", "description": "击败第 4 幕隐藏终极首领「星海终焉核」，达成真结局！", "tier": "platinum", "icon": "crown", "hidden": False},
    {"key": "daily_challenger", "title": "每日星海先锋", "description": "完成一次每日固定种子挑战并结算成绩", "tier": "silver", "icon": "calendar", "hidden": False},
]

leaderboards = [
    {"boardKey": "default", "title": "星海积分总榜", "description": "按杀戮尖塔复合积分排行（层数/精英/无伤首领/进阶/极简/速通）", "scoreMode": "high_score", "scoreUnit": "分", "resetPeriod": "none"},
    {"boardKey": "ascension", "title": "进阶攀登榜", "description": "按最高通关进阶等级排行，同阶按积分决胜", "scoreMode": "high_score", "scoreUnit": "阶", "resetPeriod": "none"},
    {"boardKey": "speedrun", "title": "极速通关榜", "description": "通关三幕终焉尖塔最短用时竞速榜", "scoreMode": "low_time", "scoreUnit": "秒", "resetPeriod": "none"},
    {"boardKey": "endless", "title": "无尽星渊榜", "description": "通关后进入无尽星渊，按突破最高层数排行", "scoreMode": "high_score", "scoreUnit": "层", "resetPeriod": "none"},
    {"boardKey": "daily", "title": "今日巅峰榜", "description": "每日北京时间 0 点自动重置的当日最高积分榜", "scoreMode": "high_score", "scoreUnit": "分", "resetPeriod": "daily"},
]

description = (
    "【雷霆战机全员驾驶员 × 杀戮尖塔深度肉鸽卡牌构筑】\n"
    "收录《雷霆战机》全部 14 位官方驾驶员、四大职业流派、140+ 可升级卡牌（含完整幽影弃牌收益引擎）、45+ 星核遗物与 14 种战术药剂！\n\n"
    "【全新 50 枚海克斯科技（含 12 枚 ✈️ 雷霆战机专属海克斯）】\n"
    "涵盖白银（擦弹充能模组、武器升级胶囊、僚机追踪齐射、高能护盾电容）、黄金（雷霆暴走引擎、终极雷霆爆弹、副炮穿甲矩阵、星海空投补给）与棱彩（战神双机合体、星海晶核风暴、王牌领航编队、永烬凤凰复活核）！\n\n"
    "【完整三幕 + 第 4 幕隐藏终极战「星海终焉核」+ 真种子每日挑战 + 无尽星渊 + A0~A10 进阶】\n"
    "全新实装 16 套科幻 SVG 卡面徽章、四幕动态全息战场、六边形能量护盾、多段错峰 Combo 连击与斩杀谢幕演出、3 轨 Web Audio 合成星际 BGM、一键极速开局与战败精准复盘报告！自带📜历史战绩、📚星海图鉴、云端跨设备中局断点续玩、20 项专属成就与五大排行榜！"
)

payload = {
    "gameId": "e8274902-d3c2-4f58-9b88-f2aef0fc7db3",
    "title": "雷霆尖塔：星海驾驶员",
    "tagline": "14位雷霆战机驾驶员 × 杀戮尖塔 + 50枚海克斯强化（含12枚雷霆专属）+ 每日挑战与第4幕隐藏终焉核！",
    "description": description,
    "sourceType": "html",
    "htmlContent": html,
    "bannerUrl": banner_url,
    "scoreMode": "high_score",
    "scoreUnit": "分",
    "desktopOnly": False,
    "submitForReview": False,
    "updateScope": "content",
    "changelog": (
        "【深度游玩体验与打击感全面重构（100% 保留 50 海克斯/第 4 幕/每日挑战/图鉴）】\n"
        "1. 战斗视觉与布局重塑：根治 1280×720 与 960×600 下手牌底部截断，5~10 张手牌完整悬浮不裁切；内置 16 套内联 SVG 科幻战术卡面徽章取代单调 Emoji，强化攻/技/能/王牌光边与高危牌红框警示；升级四幕差异化动态星云战场、透视全息战台与玩家六边形护盾能量场。\n"
        "2. 救活打击感、斩杀谢幕与敌方回合：跨渲染持久化受击震动/闪白/破盾/海克斯芯片金光弹跳，新增出牌飞迹与分级震屏；斩杀最后一名敌机触发 120ms 顿帧+金色星爆冲击波延迟谢幕（不再 0ms 硬切吞爆炸）；多段攻击 65ms 错峰结算 + Combo 连击徽章；重写 2 阶段队列化敌方回合（先蓄力前冲再出招，根除定时器竞态），血条新增预计扣血脉冲红条、混合意图明示具体负面图标。\n"
        "3. 3 轨合成星际 BGM 与爽点音效：新增探索/常规战/Boss 战动态合成 BGM，补齐暴击金属共鸣、破盾晶碎、击杀低频爆炸、连击爬升与海克斯开奖音效，悬停音加 65ms 节流防鬼畜。\n"
        "4. 15 秒快车道、前 3 层速热与流派补齐：机库新增罗伊新手推荐与「⚡ 一键极速开局」，首局 3 步非阻塞浮动气泡引导，修复看牌库重置星图滚动；Act 1 前 3 层常规怪减血 22%、14 驾驶员起手融入流派核心牌、战利品金币自动入账 + 1 次免费刷新 + 流派/已持有标；补齐幽影弃牌流 3 张核心卡（神经反射/战术回流/影刃突袭），修复源计划植入护盾与回响形态遇选牌框吞第二发 Bug；触屏端先预览再施放防误触。\n"
        "5. 结算情绪复盘发动机：新增 4 项最高光数据、致命来源精准诊断与反制建议、最终牌库缩略展板、下一成就进度条与一键同角色再来一局。"
    ),
    "tagGroups": tag_groups,
    "achievements": achievements,
    "leaderboards": leaderboards,
}

def post_json(url, obj):
    req = urllib.request.Request(
        url,
        data=json.dumps(obj, ensure_ascii=False).encode("utf-8"),
        headers=HEADERS,
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {e.code} on {url}: {err_body}")

print("1) Pushing game HTML draft...")
res = post_json(f"{BASE_API}/push", payload)
print("PUSH RESPONSE:", json.dumps(res, ensure_ascii=False, indent=2))
game_id = res.get("gameId") or (res.get("data") or {}).get("gameId")
assert game_id, f"Missing gameId in response: {res}"

with open(os.path.join(ROOT, "scripts", "last_push_response.json"), "w", encoding="utf-8") as f:
    json.dump(res, f, ensure_ascii=False, indent=2)

print(f"\n2) Checking remote asset manifest for gameId={game_id}...")
vreq = urllib.request.Request(f"{BASE_API}/assets?gameId={game_id}", headers=HEADERS, method="GET")
with urllib.request.urlopen(vreq, timeout=30) as vresp:
    manifest = json.loads(vresp.read().decode("utf-8"))
    remote_list = manifest.get("assets") or manifest.get("items") or manifest.get("data") or []
    remote_paths = set((x.get("assetPath") or x.get("path") or "") for x in remote_list if isinstance(x, dict))
    print(f"Existing remote assets: {len(remote_list)}")

uploaded = 0
for dp, _, files in os.walk(ASSETS_DIR):
    for fn in sorted(files):
        if fn.startswith("."):
            continue
        full = os.path.join(dp, fn)
        rel = os.path.relpath(full, ASSETS_DIR).replace("\\", "/")
        if rel in remote_paths:
            continue
        raw = open(full, "rb").read()
        b64 = base64.b64encode(raw).decode("ascii")
        ares = post_json(f"{BASE_API}/assets/upload", {
            "gameId": game_id,
            "assetPath": rel,
            "contentBase64": b64,
        })
        uploaded += 1
        print(f"  [+{uploaded:2d}] uploaded missing {rel} -> ok={ares.get('ok', True)}")

print(f"All static assets verified! Newly uploaded: {uploaded}, Total remote: {len(remote_list) + uploaded}")
