import base64
import json
import os
import urllib.request
import urllib.error

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HTML_PATH = os.path.join(ROOT, "game.html")
BANNER_PATH = os.path.join(ROOT, "assets/banner.svg")
PUSH_URL = "https://lightboat.feishuapp.com/app/app_17m36kt3srm/openapi/games/push"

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
banner_url = None
if os.path.exists(BANNER_PATH):
    banner_svg = open(BANNER_PATH, "rb").read()
    banner_url = "data:image/svg+xml;base64," + base64.b64encode(banner_svg).decode("ascii")

tag_groups = [
    {"dimensionKey": "genre", "dimensionLabel": "核心品类", "tags": ["策略自走棋", "弹幕射击", "融合策略"]},
    {"dimensionKey": "mechanics", "dimensionLabel": "细分玩法机制", "tags": ["经济利息运营", "三合一升星", "前后排位置赋能", "装备二合一合成", "投资环境与三选一策略", "超级暴走与清屏爆弹", "羁绊刷牌追踪", "阵容攻略与装备推荐"]},
    {"dimensionKey": "perspective", "dimensionLabel": "维度与视角", "tags": ["2D 竖版弹幕航道", "2D 策略布阵棋盘"]},
    {"dimensionKey": "visualStyle", "dimensionLabel": "美术与视觉风格", "tags": ["暗夜星际UI", "科幻机甲战神", "霓虹弹幕特效"]},
    {"dimensionKey": "coreAppeal", "dimensionLabel": "核心能力与爽点", "tags": ["经济滚雪球爽感", "羁绊构筑策略", "满屏弹幕清屏", "段位冲分保底"]},
    {"dimensionKey": "controls", "dimensionLabel": "操作与输入方式", "tags": ["鼠标/触屏拖拽换位", "触屏友好", "支持智能领航挂机", "快捷键辅助(1~5/Space/D/F/E/P/B/Esc)"]},
    {"dimensionKey": "multiplayer", "dimensionLabel": "玩家人数与联机", "tags": ["单人挑战", "异步全服段位排行榜"]},
    {"dimensionKey": "pacing", "dimensionLabel": "单局时长与节奏", "tags": ["短局快节奏(3~6分钟)", "思考与操作并重", "支持2倍速战斗"]},
    {"dimensionKey": "scoringMode", "dimensionLabel": "计分与胜负模式", "tags": ["星铁职级段位榜(A1~A8)", "高段位优先/同段位先达居前", "战败不掉段保底"]},
    {"dimensionKey": "progression", "dimensionLabel": "进度与局外系统", "tags": ["云端跨设备存档", "云端中局断点续玩", "41阶职级天梯", "20项满配专属成就"]},
    {"dimensionKey": "difficulty", "dimensionLabel": "上手门槛与难度", "tags": ["自带新手引导", "智能编队与领航", "高阶A8硬核攀登"]},
    {"dimensionKey": "themeIp", "dimensionLabel": "题材与 IP 关联", "tags": ["雷霆战机IP衍生", "星铁货币战争玩法融合"]},
    {"dimensionKey": "audioVisual", "dimensionLabel": "视听与反馈质感", "tags": ["Web Audio合成音效", "粒子爆裂特效", "实时DPS输出统计", "雷霆原版机甲贴图"]},
    {"dimensionKey": "techStack", "dimensionLabel": "技术栈与运行形态", "tags": ["单文件HTML5", "Canvas 60fps弹幕引擎", "零外链内嵌资源"]},
    {"dimensionKey": "playtestNotes", "dimensionLabel": "实测体验与推荐场景", "tags": ["午休摸鱼首选", "桌面/手机全适配", "自走棋与打飞机双倍爽感"]},
    {"dimensionKey": "currency_thunder_fusion", "dimensionLabel": "雷霆货币融合特色", "tags": ["18款经典战机与5费战神", "10大星域职能羁绊", "三大位面30关完整路线", "4前台+6后台满编10人口", "奖励关与三档遭遇关", "战机装备打包补给站", "一键推荐合装与免费卸装"]},
]

achievements = [
    {"key": "first_sortie", "title": "星海启航", "description": "完成首场雷霆货币空战并取得胜利", "tier": "bronze", "icon": "rocket", "hidden": False},
    {"key": "first_clear", "title": "位面征服者", "description": "首次通关全部三大星海位面并击败摩根虚空主宰", "tier": "silver", "icon": "trophy", "hidden": False},
    {"key": "three_star_ace", "title": "三星王牌", "description": "通过三合一将任意战机合成至 3★ 满星形态", "tier": "silver", "icon": "star", "hidden": False},
    {"key": "mars_awakening", "title": "战神降临", "description": "招募并上阵 5 费传奇「雷霆战神」机体", "tier": "gold", "icon": "crown", "hidden": False},
    {"key": "mars_three_star", "title": "神格满星", "description": "将任意 5 费传奇战神合成至 3★ 终极神格", "tier": "platinum", "icon": "sparkles", "hidden": False},
    {"key": "gear_synthesis", "title": "军工大师", "description": "将 2 件简易模组合成 1 件战神进阶装备", "tier": "bronze", "icon": "zap", "hidden": False},
    {"key": "gear_collector_3", "title": "满配神装王牌", "description": "为同一架战机穿戴满 3 件战神进阶装备", "tier": "silver", "icon": "shield", "hidden": False},
    {"key": "instant_star_buy", "title": "一键追星大师", "description": "在商店触发一次点击直接买齐多张卡完成升星", "tier": "bronze", "icon": "sparkles", "hidden": False},
    {"key": "supply_collector", "title": "星海空投大亨", "description": "单局内在补给站累计领取 3 次以上战机装备打包补给", "tier": "bronze", "icon": "compass", "hidden": False},
    {"key": "interest_tycoon", "title": "星际复利大亨", "description": "单回合持有 50 星币以上吃满高额利息", "tier": "silver", "icon": "gem", "hidden": False},
    {"key": "win_streak_5", "title": "势不可挡", "description": "单局内达成 5 连胜记录", "tier": "silver", "icon": "flame", "hidden": False},
    {"key": "perfect_victory", "title": "无伤指挥官", "description": "保持 100 满指挥官生命值通关全部 30 关", "tier": "gold", "icon": "shield", "hidden": False},
    {"key": "overdrive_storm", "title": "超级暴走", "description": "在空战中激活全队「超级暴走」状态", "tier": "bronze", "icon": "zap", "hidden": False},
    {"key": "synergy_master", "title": "银河联军", "description": "同时激活 4 个及以上不同星域/职能羁绊", "tier": "gold", "icon": "award", "hidden": False},
    {"key": "full_ten_squad", "title": "十舰满编舰队", "description": "同时上阵满编 10 架战机（4前台 + 6后台）出击", "tier": "silver", "icon": "rocket", "hidden": False},
    {"key": "high_risk_encounter", "title": "高危赏金猎人", "description": "在遭遇关卡选择「高危极限」难度并成功击溃敌舰", "tier": "gold", "icon": "flame", "hidden": False},
    {"key": "plane_three_arrival", "title": "跃迁绯红深空", "description": "击溃前两大位面首领，成功跃迁进入位面Ⅲ·绯红摩根星域", "tier": "gold", "icon": "target", "hidden": False},
    {"key": "rank_purple_gold", "title": "紫金分水岭", "description": "职级晋升至 A5 紫金及以上", "tier": "gold", "icon": "medal", "hidden": False},
    {"key": "rank_emperor", "title": "资本帝王", "description": "职级晋升至 A7 资本帝王及以上", "tier": "platinum", "icon": "crown", "hidden": False},
    {"key": "rank_creator", "title": "财富造物主", "description": "登顶最高职级 A8 财富造物主！", "tier": "platinum", "icon": "trophy", "hidden": False},
]

description = (
    "【融合核心玩法】将《雷霆战机》经典竖版弹幕空战与《崩坏：星穹铁道》「货币战争」经济自走棋深度结合！"
    "开局 Lv.3 三人口（Lv.N = N 人口），遵循 50 币满息(+5)、公共限量牌库（5费战神9张）、1费全星无损回购与五大独立乘区体系；"
    "招募 18 款雷霆原版战机与 5 费传奇战神，开局三选一投资环境、直接拖拽布阵/合装/拖底栏出售、看实时战备评估条决策运营；"
    "空战期锁定 9:16 竖版弹幕航道，支持智能领航与随时拖拽/WASD 接管，吃水晶触发超级暴走并按 [B] 释放雷霆爆弹清屏！\n\n"
    "【星铁段位榜规则】完整复刻 A1 青铜 → A8 财富造物主（1~20阶）共 41 阶职级，战败永不掉段！"
    "通关剩血 ≥70 连跳 +3 阶、≥40 连跳 +2 阶；全服按最高职级排名，同段位先达者居前！已接入云端跨设备存档、中局自动断点续玩与 20 项专属成就。"
)

changelog = (
    "【UI 极简减负与视觉静谧全面重构（6 大 HCI 升级）】\n"
    "- 信息渐进披露：左侧星海羁绊默认仅展示已上阵/追踪项（底部可折叠展开全部）；右侧战机情报默认精简为 4 项高频决策卡（可一键展开完整属性与全套推荐，商店买前预览直接内联技能说明），移除重复 DPS 芯片与冗长文案。\n"
    "- 顶栏 5 锚点 + ☰ 更多菜单：合并本局环境与策略胶囊，连胜/连败仅在 ≥1 时显示；将天梯、成就、详细数值模式、音效与返回大厅收纳进 ☰ 菜单。\n"
    "- 精简结论视图 vs 详细数值模式（可持久化切换）：战备评估默认给出直白结论与行动建议，商店与等级区去噪隐藏牌库余量与五色概率条，开启详细模式随时还原硬核全数值。\n"
    "- 棋盘与路线去表格化：10 关路线改为极简点状时间轴；19 个空槽静息态静默弱化，仅选机/拖拽时亮起「✓ 赋能位」引导；军械库移除扳手模式并新增顶部「⚡ 一键推荐合装」直达按钮与动态槽位。\n"
    "- 严控 90/10 暗夜视觉色彩预算：全局收敛中性深岩灰，将高饱和焦点留给升星/攻略卡、一键合装与「🚀 出击迎战」，并同步适配 7 步新手引导与 390px 移动端。\n"
    "【空战手感、平衡与云端续玩（持续热更）】\n"
    "- 支持擦弹充能、相对拖拽、自动/手动暂停、后台锁敌与 60fps 弹幕优化；五大流派 A1~A8-20 数值均衡；接入云端中局断点续玩、上轮 DPS 复盘、原生触控拖拽与 1~5/Space/D/F/E/P/B/Esc 全键鼠快捷键。"
)

payload = {
    "gameId": "0e8f10bb-8d90-41e5-958e-29f4b4092d21",
    "title": "雷霆货币战争：星海造物主",
    "tagline": "雷霆战机弹幕空战 × 星铁货币战争自走棋！囤币吃息、三合一升星、战神合体，冲刺A8财富造物主！",
    "description": description,
    "sourceType": "html",
    "htmlContent": html,
    "scoreMode": "high_score",
    "scoreUnit": "段位分",
    "desktopOnly": False,
    "submitForReview": False,
    "updateScope": "content",
    "changelog": changelog,
    "tagGroups": tag_groups,
    "achievements": achievements,
}

req = urllib.request.Request(
    PUSH_URL,
    data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
    headers=HEADERS,
    method="POST",
)

try:
    with urllib.request.urlopen(req, timeout=60) as resp:
        body = resp.read().decode("utf-8")
        print("PUSH SUCCESS:")
        print(body)
        with open(f"{ROOT}/scripts/last_push_response.json", "w", encoding="utf-8") as f:
            f.write(body)
except urllib.error.HTTPError as e:
    print(f"HTTP ERROR {e.code}:")
    print(e.read().decode("utf-8", errors="replace"))
    raise SystemExit(1)
