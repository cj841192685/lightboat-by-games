// Slay the Spire x TFT Hextech Augment System (38 Augments: 12 Silver, 14 Gold, 12 Prismatic)
// Each Act grants a 3-choice Hextech Draft with per-slot independent rerolls!

const HEXTECH_TIERS = {
  silver: {
    id: 'silver',
    name: '白银海克斯',
    short: '银辉',
    badge: '🥈 白银海克斯',
    color: '#cbd5e1',
    accent: '#94a3b8',
    glow: 'rgba(203, 213, 225, 0.35)',
    subtitle: '稳健润滑与战术增益 · 夯实构筑基础',
  },
  gold: {
    id: 'gold',
    name: '黄金海克斯',
    short: '耀金',
    badge: '🥇 黄金海克斯',
    color: '#ffe08a',
    accent: '#f59e0b',
    glow: 'rgba(255, 224, 138, 0.48)',
    subtitle: '流派核心质变 · 暴击/复利/连携全面引爆',
  },
  prismatic: {
    id: 'prismatic',
    name: '棱彩海克斯',
    short: '棱彩',
    badge: '🌈 棱彩海克斯',
    color: '#f0abfc',
    accent: '#38bdf8',
    glow: 'rgba(232, 121, 249, 0.58)',
    subtitle: '规则颠覆级超频神技 · 精英与首领也将感应棱彩共鸣 (+12% HP)',
  },
};

const HEXTECH_AUGMENTS = {
  // =========================================================================
  // 🥈 SILVER AUGMENTS (12)
  // =========================================================================
  hx_s_cyber: {
    id: 'hx_s_cyber', tier: 'silver', icon: '🦾', name: '源计划植入', tag: '遗物联动',
    desc: '每持有 1 件星核遗物，最大生命 +2（立即生效），且每场战斗开始额外获得等量初始护盾。',
  },
  hx_s_metabolic: {
    id: 'hx_s_metabolic', tier: 'silver', icon: '⚡', name: '代谢增速器', tag: '续航过牌',
    desc: '每攀登 1 层恢复 2 HP；每场战斗第 1 回合额外抽 1 张牌。',
  },
  hx_s_celestial1: {
    id: 'hx_s_celestial1', tier: 'silver', icon: '💫', name: '星界赐福 I', tag: '全能吸血',
    desc: '战斗胜利时回复（击杀敌机数 × 3）点生命；溢出治疗转化为下场战斗初始护盾（上限 12）。',
  },
  hx_s_feather: {
    id: 'hx_s_feather', tier: 'silver', icon: '🪶', name: '羽量级战机', tag: '低费强化',
    desc: '所有 0 费与 1 费攻击牌伤害 +2，技能牌护盾 +2！',
  },
  hx_s_windfall: {
    id: 'hx_s_windfall', tier: 'silver', icon: '💰', name: '意外之财', tag: '瞬间经济',
    desc: '立即获得 +110 星币，且银河黑市移除卡牌费用永久 -25%。',
  },
  hx_s_item_bag: {
    id: 'hx_s_item_bag', tier: 'silver', icon: '🎁', name: '潘多拉补给箱', tag: '战备空投',
    desc: '立即获得 1 件随机普通星核遗物，并补给 1 瓶随机战术药剂。',
  },
  hx_s_second_wind: {
    id: 'hx_s_second_wind', tier: 'silver', icon: '🍃', name: '复苏之风', tag: '中盘续航',
    desc: '每场战斗第 3 回合开始时，恢复 8 HP 并立即获得 +1 能量。',
  },
  hx_s_thrill: {
    id: 'hx_s_thrill', tier: 'silver', icon: '🎯', name: '狩猎律动', tag: '击杀连动',
    desc: '每当你在战斗中击杀 1 名敌机，立即 +1 能量、抽 1 张牌并回复 3 HP！',
  },
  hx_s_ascension1: {
    id: 'hx_s_ascension1', tier: 'silver', icon: '🚀', name: '飞升协议', tag: '后期爆发',
    desc: '每场战斗到达第 4 回合时，你立即永久获得本场 +3 火力与 +3 机动！',
  },
  hx_s_prep: {
    id: 'hx_s_prep', tier: 'silver', icon: '🔧', name: '战备整训', tag: '临时精炼',
    desc: '每场战斗第 1 回合抽牌后，随机将手牌中的 2 张牌本场临时升级为 + 版本！',
  },
  hx_s_smart_shop: {
    id: 'hx_s_smart_shop', tier: 'silver', icon: '🏷️', name: '精打细算', tag: '黑市折扣',
    desc: '银河黑市所有商品与删牌永久享 8 折，每次进入黑市额外获赠 25 星币。',
  },
  hx_s_first_aid: {
    id: 'hx_s_first_aid', tier: 'silver', icon: '🛡️', name: '护盾增幅器', tag: '防御强化',
    desc: '你通过卡牌获得的所有护盾值永久提升 +20%（至少额外 +1 护盾）。',
  },

  // =========================================================================
  // 🥇 GOLD AUGMENTS (14)
  // =========================================================================
  hx_g_lotus: {
    id: 'hx_g_lotus', tier: 'gold', icon: '🪷', name: '珠光莲花', tag: '全牌暴击',
    desc: '你的所有攻击牌获得 30% 暴击率，暴击时造成 1.6× 伤害并迸发金色爆破！',
  },
  hx_g_compound: {
    id: 'hx_g_compound', tier: 'gold', icon: '📈', name: '利滚利', tag: '金币复利',
    desc: '立即获得 +80 星币；每场战斗胜利后额外结算当前星币 10% 的复利（单次最高 +50）！',
  },
  hx_g_golden_ticket: {
    id: 'hx_g_golden_ticket', tier: 'gold', icon: '🎫', name: '黄金门票', tag: '选牌与返现',
    desc: '战斗战利品选牌扩展为 4 选 1！在银河黑市购物时有 50% 概率触发免单返现 60% 星币。',
  },
  hx_g_double_trouble: {
    id: 'hx_g_double_trouble', tier: 'gold', icon: '👯', name: '双倍麻烦', tag: '双重连射',
    desc: '每回合你打出的第 1 张 0 费或 1 费攻击牌，会自动额外追加 1 次 75% 威力的追击！',
  },
  hx_g_last_stand: {
    id: 'hx_g_last_stand', tier: 'gold', icon: '🔥', name: '背水一战', tag: '免死觉醒',
    desc: '首次濒死时免死并回复至 35% 最大生命，随后整局永久获得 +3 火力、+3 机动与每回合 +1 能量！',
  },
  hx_g_binary: {
    id: 'hx_g_binary', tier: 'gold', icon: '📡', name: '二进制空投', tag: '免费金卡',
    desc: '每场战斗第 1 回合向手牌空投 1 张本回合 0 费的随机本职业稀有金卡！',
  },
  hx_g_smithy: {
    id: 'hx_g_smithy', tier: 'gold', icon: '⚒️', name: '活体锻炉', tag: '持续锻造',
    desc: '立即随机永久升级 2 张牌；此后每进入休整舱或每胜 3 场战斗，自动永久升级 1 张牌！',
  },
  hx_g_vamp: {
    id: 'hx_g_vamp', tier: 'gold', icon: '🩸', name: '星界赐福 II', tag: '战中汲取',
    desc: '战斗中每累计造成 35 点伤害，立即回复 2 HP（单场上限 14 HP）并获得 3 点护盾！',
  },
  hx_g_axiom: {
    id: 'hx_g_axiom', tier: 'gold', icon: '🌀', name: '公理圆弧', tag: '连击永动',
    desc: '每回合当你累计打出第 5 张牌时，立即回复 +1 能量并额外抽 2 张牌！',
  },
  hx_g_battery: {
    id: 'hx_g_battery', tier: 'gold', icon: '🔋', name: '蓝电池', tag: '蓄能爆发',
    desc: '每场战斗第 1 回合 +2 能量；之后任意回合结束若仍有剩余能量，下回合额外 +1 能量！',
  },
  hx_g_class_iron: {
    id: 'hx_g_class_iron', tier: 'gold', icon: '🌋', name: '铁壁过载', tag: '铁壁专精', classBias: 'ironclad',
    desc: '每当你消耗 1 张牌，对全体敌人造成 6 点伤害并获得 +1 临时火力；若回合初保有护盾再 +4 护盾。',
  },
  hx_g_class_silent: {
    id: 'hx_g_class_silent', tier: 'gold', icon: '🗡️', name: '毒刃风暴', tag: '幽影专精', classBias: 'silent',
    desc: '每回合开始向手牌加入 1 张「脉冲飞刃+」；每次打出 0 费牌或弃牌时对随机敌机施加 2 层腐蚀！',
  },
  hx_g_class_defect: {
    id: 'hx_g_class_defect', tier: 'gold', icon: '💠', name: '矩阵超频', tag: '星核专精', classBias: 'defect',
    desc: '每场战斗开始永久 +1 僚机槽位、+2 聚焦，并立即生成 1 枚寒冰僚机！',
  },
  hx_g_class_watcher: {
    id: 'hx_g_class_watcher', tier: 'gold', icon: '☯️', name: '神谕律动', tag: '神谕专精', classBias: 'watcher',
    desc: '每次切换姿态立即获得 +4 护盾、+2 威慑值，并额外抽 1 张牌（每回合最多抽 2 张）！',
  },

  // =========================================================================
  // 🌈 PRISMATIC AUGMENTS (12)
  // =========================================================================
  hx_p_jeweled_gauntlet: {
    id: 'hx_p_jeweled_gauntlet', tier: 'prismatic', icon: '💎', name: '珠光莲花 III', tag: '终极暴击',
    desc: '所有攻击伤害获得 55% 暴击率与 2.0× 双倍暴伤！每次暴击还会额外为你充能 2 点护盾！',
  },
  hx_p_urf: {
    id: 'hx_p_urf', tier: 'prismatic', icon: '⚡', name: '无限火力', tag: '全维超频',
    desc: '每回合基础能量永久 +1、抽牌数永久 +1！且每回合打出第 3 张牌后，随机 1 张手牌本回合变为 0 费！',
  },
  hx_p_level_up: {
    id: 'hx_p_level_up', tier: 'prismatic', icon: '🌟', name: '升级咯！', tag: '全库升金',
    desc: '立即将牌库中所有可升级卡牌全部永久升级为 +！且此后获得的一切新牌均自动升级为 +！',
  },
  hx_p_cruel_pact: {
    id: 'hx_p_cruel_pact', tier: 'prismatic', icon: '🩸', name: '残酷契约', tag: '血换神装',
    desc: '立即支付 15% 当前生命，立刻夺取 2 件随机稀有星核遗物 + 150 星币 + 战斗永久开场 +4 火力！',
  },
  hx_p_think_fast: {
    id: 'hx_p_think_fast', tier: 'prismatic', icon: '⏱️', name: '伺机待发·棱彩', tag: '首轮零费',
    desc: '每场战斗第 1 回合额外抽 2 张牌，且首回合抽到的全部手牌费用临时归 0！',
  },
  hx_p_march: {
    id: 'hx_p_march', tier: 'prismatic', icon: '🌠', name: '进化之路', tag: '无限成长',
    desc: '每攀登 1 层楼层：最大生命 +2、随机永久升级 1 张牌！战斗中永久获得 (1 + 当前层数÷4) 点火力！',
  },
  hx_p_prism_ticket: {
    id: 'hx_p_prism_ticket', tier: 'prismatic', icon: '👑', name: '棱彩黑市VIP', tag: '财富霸主',
    desc: '立即获得 +220 星币，银河黑市全场 5 折！且每赢下 2 场战斗必定额外空投 1 件星核遗物！',
  },
  hx_p_echo_matrix: {
    id: 'hx_p_echo_matrix', tier: 'prismatic', icon: '🪞', name: '回响矩阵', tag: '永久双发',
    desc: '永久内置「回响形态」（每回合首张牌自动释放 2 次！），且所有 2 费及以上重型牌伤害与护盾 +25%！',
  },
  hx_p_glass_cannon: {
    id: 'hx_p_glass_cannon', tier: 'prismatic', icon: '☄️', name: '超新星重炮', tag: '极致核爆',
    desc: '你的所有攻击伤害永久 +50%，开场直接对全体敌人降下 15 点轨道轰炸！（代价：开场自身 1 层易伤）',
  },
  hx_p_fortress_god: {
    id: 'hx_p_fortress_god', tier: 'prismatic', icon: '🏰', name: '天穹壁垒', tag: '不灭要塞',
    desc: '永久内置「星穹壁垒」（护盾回合初永不消失）且回合末自动 +10 护盾；护盾 ≥ 25 时攻击伤害 +50%！',
  },
  hx_p_divine_oracle: {
    id: 'hx_p_divine_oracle', tier: 'prismatic', icon: '☀️', name: '星神降临', tag: '神性连发',
    desc: '每场战斗开场自带 6 点威慑值，此后每打出任意 1 张牌均 +1 威慑值（满 10 自动进入 3 倍伤执剑神性）！',
  },
  hx_p_pandora_relics: {
    id: 'hx_p_pandora_relics', tier: 'prismatic', icon: '🧰', name: '潘多拉星核库', tag: '军火狂潮',
    desc: '立即获得 3 件随机星核遗物（必含稀有级）、药剂槽上限扩容至 4 格并空投 2 瓶随机药剂！',
  },
};
