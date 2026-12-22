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
    subtitle: '规则颠覆级超频神技 · 精英与首领也将感应棱彩共鸣 (+15% HP)',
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
    desc: '所有 0 费牌伤害/护盾 +2，所有 1 费攻击牌伤害 +2、技能牌护盾 +1！',
  },
  hx_s_windfall: {
    id: 'hx_s_windfall', tier: 'silver', icon: '💰', name: '意外之财', tag: '瞬间经济',
    desc: '立即获得 +110 星币与 1 瓶随机药剂，且银河黑市移除卡牌费用永久 -25%。',
  },
  hx_s_item_bag: {
    id: 'hx_s_item_bag', tier: 'silver', icon: '🎁', name: '潘多拉补给箱', tag: '战备空投',
    desc: '立即获得 1 件随机普通星核遗物，并补给 1 瓶随机战术药剂。',
  },
  hx_s_second_wind: {
    id: 'hx_s_second_wind', tier: 'silver', icon: '🍃', name: '复苏之风', tag: '中盘续航',
    desc: '每场战斗第 3 回合开始时，恢复 5 HP 并立即获得 +1 能量。',
  },
  hx_s_thrill: {
    id: 'hx_s_thrill', tier: 'silver', icon: '🎯', name: '狩猎律动', tag: '击杀连动',
    desc: '击杀敌机时 +1 能量、抽 1 牌并回 2 HP；若开场仅 1 名敌机，每第 3 回合（第 1/4/7... 回合）+1 能量并抽 1 牌！',
  },
  hx_s_ascension1: {
    id: 'hx_s_ascension1', tier: 'silver', icon: '🚀', name: '飞升协议', tag: '后期爆发',
    desc: '每场战斗到达第 4 回合时，你立即永久获得本场 +2 火力与 +2 机动！',
  },
  hx_s_prep: {
    id: 'hx_s_prep', tier: 'silver', icon: '🔧', name: '战备整训', tag: '临时精炼',
    desc: '每场战斗第 1 回合抽牌后，随机将手牌 2 张牌本场临时升级为 +，并额外获得 5 点护盾！',
  },
  hx_s_smart_shop: {
    id: 'hx_s_smart_shop', tier: 'silver', icon: '🏷️', name: '精打细算', tag: '黑市折扣',
    desc: '立即获得 +40 星币；银河黑市所有商品与删牌永久 8 折，每次进入黑市再获赠 25 星币。',
  },
  hx_s_first_aid: {
    id: 'hx_s_first_aid', tier: 'silver', icon: '🛡️', name: '护盾增幅器', tag: '防御强化',
    desc: '你通过卡牌获得的所有护盾值永久提升 +15%（至少额外 +1 护盾）。',
  },

  // =========================================================================
  // 🥇 GOLD AUGMENTS (14)
  // =========================================================================
  hx_g_lotus: {
    id: 'hx_g_lotus', tier: 'gold', icon: '🪷', name: '珠光莲花', tag: '全牌暴击',
    desc: '你的所有攻击牌获得 35% 暴击率，暴击时造成 1.65× 伤害并迸发金色爆破！',
  },
  hx_g_compound: {
    id: 'hx_g_compound', tier: 'gold', icon: '📈', name: '利滚利', tag: '金币复利',
    desc: '立即获得 +80 星币；每场战斗胜利后额外结算当前星币 10% 的复利（单次最高 +45）！',
  },
  hx_g_golden_ticket: {
    id: 'hx_g_golden_ticket', tier: 'gold', icon: '🎫', name: '黄金门票', tag: '选牌与返现',
    desc: '立即获得 +80 星币，战利品选牌扩展为 4 选 1！黑市购物时有 50% 概率触发返现 50% 星币。',
  },
  hx_g_double_trouble: {
    id: 'hx_g_double_trouble', tier: 'gold', icon: '👯', name: '双倍麻烦', tag: '双重连射',
    desc: '每回合你打出的第 1 张 0 费或 1 费攻击牌，会自动额外追加 1 次 75% 威力的追击！',
  },
  hx_g_last_stand: {
    id: 'hx_g_last_stand', tier: 'gold', icon: '🔥', name: '背水一战', tag: '免死觉醒',
    desc: '首次濒死时免死并回复至 30% 最大生命（当场 +2 能量与 15 护盾），随后整局永久 +2 火力、+2 机动！',
  },
  hx_g_binary: {
    id: 'hx_g_binary', tier: 'gold', icon: '📡', name: '二进制空投', tag: '免费金卡',
    desc: '每场战斗第 1 回合获得 +1 能量，并向手牌空投 1 张本回合 0 费的随机本职业稀有升级金卡（+）！',
  },
  hx_g_smithy: {
    id: 'hx_g_smithy', tier: 'gold', icon: '⚒️', name: '活体锻炉', tag: '持续锻造',
    desc: '立即随机永久升级 2 张牌；此后每进入休整舱或每胜 3 场战斗，自动永久升级 1 张牌！',
  },
  hx_g_vamp: {
    id: 'hx_g_vamp', tier: 'gold', icon: '🩸', name: '星界赐福 II', tag: '战中汲取',
    desc: '战斗中每累计造成 45 点伤害，立即回复 2 HP（单场上限 10 HP）并获得 2 点护盾！',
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
    desc: '战斗首回合获得 4 护盾并加入 1 张 0 费「钢铁毅力」；每消耗 1 张牌对全体造成 5 伤害并 +3 护盾！',
  },
  hx_g_class_silent: {
    id: 'hx_g_class_silent', tier: 'gold', icon: '🗡️', name: '毒刃风暴', tag: '幽影专精', classBias: 'silent',
    desc: '每回合开始向手牌加入 1 张「脉冲飞刃」；打出 0 费牌或弃牌时对随机敌机施加 1 层腐蚀（每回合最多 3 次）！',
  },
  hx_g_class_defect: {
    id: 'hx_g_class_defect', tier: 'gold', icon: '💠', name: '矩阵超频', tag: '星核专精', classBias: 'defect',
    desc: '每场战斗开始永久 +1 僚机槽位、+1 聚焦，并立即生成 1 枚寒冰僚机！',
  },
  hx_g_class_watcher: {
    id: 'hx_g_class_watcher', tier: 'gold', icon: '☯️', name: '神谕律动', tag: '神谕专精', classBias: 'watcher',
    desc: '每次切换姿态立即获得 +3 护盾与 +1 威慑值，且每回合首次切换姿态额外抽 1 张牌！',
  },

  // =========================================================================
  // 🌈 PRISMATIC AUGMENTS (12)
  // =========================================================================
  hx_p_jeweled_gauntlet: {
    id: 'hx_p_jeweled_gauntlet', tier: 'prismatic', icon: '💎', name: '珠光莲花 III', tag: '终极暴击',
    desc: '所有攻击伤害获得 55% 暴击率与 1.9× 暴伤！每次暴击还会额外为你充能 3 点护盾！',
  },
  hx_p_urf: {
    id: 'hx_p_urf', tier: 'prismatic', icon: '⚡', name: '无限火力', tag: '全维超频',
    desc: '每回合基础能量永久 +1！且每回合打出第 3 张牌后，随机 1 张手牌本回合费用变为 0！',
  },
  hx_p_level_up: {
    id: 'hx_p_level_up', tier: 'prismatic', icon: '🌟', name: '升级咯！', tag: '全库升金',
    desc: '立即将牌库所有可升级牌永久升级为 +，此后新牌均自动升级+；且每场首回合额外抽 1 张牌！',
  },
  hx_p_cruel_pact: {
    id: 'hx_p_cruel_pact', tier: 'prismatic', icon: '🩸', name: '残酷契约', tag: '血换神装',
    desc: '立即支付 20% 最大生命（至少保留 1 HP），夺取 1 稀有 + 1 非普通遗物、120 星币与开场永久 +3 火力！',
  },
  hx_p_think_fast: {
    id: 'hx_p_think_fast', tier: 'prismatic', icon: '⏱️', name: '伺机待发·棱彩', tag: '首轮零费',
    desc: '每场首回合抽 +2 张牌且全部手牌本回合 0 费！此后每第 4 回合随机 1 张手牌本回合费用归 0！',
  },
  hx_p_march: {
    id: 'hx_p_march', tier: 'prismatic', icon: '🌠', name: '进化之路', tag: '无限成长',
    desc: '每攀登 2 层楼层：最大生命 +2 并随机永久升级 1 张牌！战斗中永久获得 (1 + 当前层数÷6) 点火力！',
  },
  hx_p_prism_ticket: {
    id: 'hx_p_prism_ticket', tier: 'prismatic', icon: '👑', name: '棱彩黑市VIP', tag: '财富霸主',
    desc: '立即获得 +200 星币与 1 件随机非普通/稀有遗物，黑市全场 5 折！每胜 3 场再空投 1 件星核遗物！',
  },
  hx_p_echo_matrix: {
    id: 'hx_p_echo_matrix', tier: 'prismatic', icon: '🪞', name: '回响矩阵', tag: '永久双发',
    desc: '永久内置「回响形态」（每回合首张牌自动释放 2 次！），且所有 2 费及以上重型牌伤害与护盾 +15%！',
  },
  hx_p_glass_cannon: {
    id: 'hx_p_glass_cannon', tier: 'prismatic', icon: '☄️', name: '超新星重炮', tag: '极致核爆',
    desc: '所有攻击伤害永久 +40%，开场直接对全体敌人降下 14 点轨道轰炸！（代价：开场自身 1 层易伤）',
  },
  hx_p_fortress_god: {
    id: 'hx_p_fortress_god', tier: 'prismatic', icon: '🏰', name: '天穹壁垒', tag: '不灭要塞',
    desc: '永久内置「星穹壁垒」（护盾回合初永不消失）且回合末自动 +7 护盾；护盾 ≥ 25 时攻击伤害 +35%！',
  },
  hx_p_divine_oracle: {
    id: 'hx_p_divine_oracle', tier: 'prismatic', icon: '☀️', name: '星神降临', tag: '神性连发',
    desc: '每场战斗开场自带 4 点威慑值，此后每累计打出 2 张牌获得 +1 威慑值（满 10 自动进入 3 倍伤执剑神性）！',
  },
  hx_p_pandora_relics: {
    id: 'hx_p_pandora_relics', tier: 'prismatic', icon: '🧰', name: '潘多拉星核库', tag: '军火狂潮',
    desc: '立即获得 3 件随机星核遗物（必含稀有级）、药剂槽上限扩容至 4 格并空投 2 瓶随机药剂！',
  },
};
