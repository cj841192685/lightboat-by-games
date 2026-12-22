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
    "收录《雷霆战机》全部 14 位官方驾驶员（罗伊、莉亚、维多利亚、布莱德、巴利尔、罗西纳、克拉克、米尔娜、娜塔莉、塔迪斯、玛尔、伊莲娜、罗辑、黛比），"
    "每位驾驶员均拥有官方立绘、星座徽章、贴合原版技能的专属星核遗物与专属王牌卡牌！\n\n"
    "【四大杀戮尖塔核心体系 · 115+ 可升级卡牌】\n"
    "• 铁壁轰炸（罗伊/巴利尔/布莱德/克拉克）：火力倍增、壁垒护盾猛撞、恶魔引擎与腐化消耗永动；\n"
    "• 幽影潜行（莉亚/米尔娜/罗西纳/玛尔）：0费脉冲飞刃、剧毒腐蚀催化与尸爆病毒、弃牌抽滤循环；\n"
    "• 星核矩阵（娜塔莉/塔迪斯/黛比）：闪电/寒冰/暗影/等离子僚机充能球、聚焦增幅、回响形态与0费超频利爪；\n"
    "• 观测神谕（罗辑/伊莲娜/维多利亚）：平静(+2能)/暴走(双倍伤)/执剑神性(3倍伤+3能)姿态起舞、威慑咒语、星图占卜与跃迁穹顶。\n\n"
    "【全新实装：杀戮尖塔 × 星海海克斯强化 Mod（默认开启，可自由切换）】\n"
    "每幕开局（第1/2/3幕与无尽星渊每幕）弹出 3 选 1 白银/黄金/棱彩海克斯核心，且每张海克斯自带 1 次独立免费刷新骰子！收录 38 枚超爽海克斯强化（珠光莲花全牌暴击、无限火力、升级咯全库升金、伺机待发首轮全手牌0费、利滚利、背水一战免死觉醒、回响矩阵、天穹壁垒、星神降临及四大职业专属超频），携带棱彩海克斯时精英与首领还将触发「棱彩共鸣」试炼！\n\n"
    "【完整三幕 30 层 + 无尽星渊 + 进阶 A0~A10】\n"
    "严格平面无交叉贝塞尔分支星图、清晰敌机意图预告、银河黑市移牌、休整舱锻造强化对比、14种战术药剂、45+星核遗物、12大星海奇遇以及 6 大机制首领"
    "（六芒分炎、守护者形态切换、量子收藏家、超能毁灭炮、时空吞噬者12牌时钟、觉醒星神·摩根零号二阶段）！\n\n"
    "【操作与五大排行榜】\n"
    "支持丝滑 Pointer 拖拽出牌、点击选牌与快捷键（1~9出牌、E结束回合、D查牌库、M查星图、Esc取消）。已接入云端跨设备中局断点续玩、18项专属成就与五大排行榜！"
)

payload = {
    "gameId": "e8274902-d3c2-4f58-9b88-f2aef0fc7db3",
    "title": "雷霆尖塔：星海驾驶员",
    "tagline": "14位雷霆战机驾驶员 × 杀戮尖塔 + 38枚白银/黄金/棱彩海克斯强化 Mod！独立刷新、四大流派与无尽星渊！",
    "description": description,
    "sourceType": "html",
    "htmlContent": html,
    "bannerUrl": banner_url,
    "scoreMode": "high_score",
    "scoreUnit": "分",
    "desktopOnly": False,
    "submitForReview": False,
    "changelog": (
        "【两轮深度数值校准与底层稳定性重构】\n"
        "• 奇遇事件全量重构与幕数分层：重做「远古军工进化舱」（方案B：随机升3张基础牌扣22%最大生命 / 自选升1张扣6HP / 安全离开）；同步校准「超新星锻炉」「星海偶遇」「量子镜像」「黑洞祭坛」「废弃医疗舱」「黄金星核」「记忆石碑」「幽灵议会(45%最大生命)」「面壁者缓存」收益代价，并加入第2幕起解锁高维事件的分层机制。\n"
        "• 38枚海克斯削峰填谷与职业纯化：修复跨职业海克斯污染（职业专精不再出现于非本职业卡池）；削弱毒刃风暴/背水一战/无限火力/进化之路/星神降临/天穹壁垒/飞升协议等超模项，补强狩猎律动(单挑每3回合触发)/精打细算/铁壁过载/双倍麻烦/黄金门票/二进制空投/伺机待发/珠光莲花III/升级咯；棱彩共鸣调至+15%HP，并引入海克斯模式分幕试炼倍率。\n"
        "• 10层短幕战斗曲线、黑市经济与14位驾驶员平衡：校准三幕精英/首领血量与爆发尖峰（修复超能战神双+3火力、收藏家3回合全减益、暗星蜂群3只暴走、守护者高阈值与六芒星第2回合过载），优化A0~A10平滑进阶；每幕保底2座黑市且全线降价约15%；补强罗伊/维多利亚(按累计获得星币加火力消费不掉落)/伊莲娜/娜塔莉/布莱德，微调巴利尔/米尔娜/玛尔。\n"
        "• 关键Bug修复：根除「枯枝重构仪+炼狱齐射」死循环卡死、反伤致死后多段卡空指针崩溃、以及「星图占卜」叠抽牌导致弃牌堆异常的底层问题。"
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
