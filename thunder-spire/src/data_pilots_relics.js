// All 14 Official Thunder Fighter Pilots (from clover-classic-client) + 4 Slay the Spire Archetypes + Relics & Potions

const ARCHETYPES = {
  ironclad: {
    id: 'ironclad',
    name: '铁壁轰炸',
    en: 'IRONCLAD',
    color: '#ff6b6b',
    glow: 'rgba(255,107,107,0.35)',
    desc: '力量堆叠 · 护盾碾压 · 过载消耗流',
    guide: '擅长提升【火力】翻倍输出、利用【护盾】打出猛撞斩杀，或触发【消耗】抽牌/叠盾永动。'
  },
  silent: {
    id: 'silent',
    name: '幽影潜行',
    en: 'SILENT',
    color: '#4ade80',
    glow: 'rgba(74,222,128,0.32)',
    desc: '飞刃连击 · 腐蚀剧毒 · 弃牌循环流',
    guide: '擅长0费【脉冲飞刃】狂轰、叠加【腐蚀】配合催化剂倍增秒杀，或高频【弃牌】抽牌回能。'
  },
  defect: {
    id: 'defect',
    name: '星核矩阵',
    en: 'DEFECT',
    color: '#38bdf8',
    glow: 'rgba(56,189,248,0.34)',
    desc: '僚机充能球 · 聚焦增幅 · 0费超频流',
    guide: '在3~6格僚机槽位中生成【闪电/寒冰/暗影/等离子】僚机，堆高【聚焦】并频繁【激发】清场。'
  },
  watcher: {
    id: 'watcher',
    name: '观测神谕',
    en: 'WATCHER',
    color: '#c084fc',
    glow: 'rgba(192,132,252,0.38)',
    desc: '姿态切换 · 执剑神性 · 星图占卜流',
    guide: '在【平静(退态+2能)】与【暴走(双倍伤)】间起舞，或攒满10点【威慑值】进入3倍伤害【执剑神性】！'
  }
};

// All 14 Pilots extracted verbatim from d:\work\clover-classic-client\config_json\cfg_pilot_data.json
const PILOTS = [
  // ===== IRONCLAD (4 Pilots) =====
  {
    id: 0, slug: 'roy', name: '罗伊', title: '希望之光', zodiac: '天马座',
    classId: 'ironclad', maxHp: 80, gold: 99, accent: '#38bdf8',
    portrait: './assets/pilots/pilot_0.png', zodiacIcon: './assets/zodiac/zodiac_0.png',
    lore: '肩负使命的热血少年，执着顽强，拥有一颗金子般的心，承载着人类的希望。',
    relicId: 'pilot_roy',
    starterDeck: ['ic_strike','ic_strike','ic_strike','ic_pommel','ic_defend','ic_defend','ic_defend','ic_defend','ic_bash','sig_roy'],
    sigCard: 'sig_roy',
    playstyle: '战后回血 + 定时武器临时升级，最稳健的全能开荒王牌。'
  },
  {
    id: 6, slug: 'balier', name: '巴利尔', title: '蛮牛壁垒', zodiac: '金牛座',
    classId: 'ironclad', maxHp: 86, gold: 99, accent: '#2dd4bf',
    portrait: './assets/pilots/pilot_6.png', zodiacIcon: './assets/zodiac/zodiac_6.png',
    lore: '金牛座守卫，最受士兵爱戴的星盟将军，稳重可靠，数次孤身一人断后，掩护大军撤退。',
    relicId: 'pilot_balier',
    starterDeck: ['ic_strike','ic_strike','ic_strike','ic_shrug','ic_defend','ic_defend','ic_defend','ic_defend','ic_bash','sig_balier'],
    sigCard: 'sig_balier',
    playstyle: '超高血量与开局护盾金属化，专精叠甲反伤与护盾猛撞。'
  },
  {
    id: 5, slug: 'brad', name: '布莱德', title: '充能火花', zodiac: '白羊座',
    classId: 'ironclad', maxHp: 80, gold: 99, accent: '#fb923c',
    portrait: './assets/pilots/pilot_5.png', zodiacIcon: './assets/zodiac/zodiac_5.png',
    lore: '白羊座守卫，冲动狂放的星盟先锋，从不把任何人放在眼里。',
    relicId: 'pilot_brad',
    starterDeck: ['ic_strike','ic_strike','ic_strike','ic_twin','ic_defend','ic_defend','ic_defend','ic_defend','ic_bash','sig_brad'],
    sigCard: 'sig_brad',
    playstyle: '开局自带火力加成与高能爆弹爆发，追求速战速决的狂攻先锋。'
  },
  {
    id: 8, slug: 'clark', name: '克拉克', title: '灰烬重燃', zodiac: '巨蟹座',
    classId: 'ironclad', maxHp: 82, gold: 99, accent: '#a78bfa',
    portrait: './assets/pilots/pilot_8.png', zodiacIcon: './assets/zodiac/zodiac_8.png',
    lore: '巨蟹座守卫，冷酷倔强，与妹妹相依为命，兄妹二人从小就被摩根收养，对摩根十分忠心。',
    relicId: 'pilot_clark',
    starterDeck: ['ic_strike','ic_strike','ic_strike','ic_truegrit','ic_defend','ic_defend','ic_defend','ic_defend','ic_bash','sig_clark'],
    sigCard: 'sig_clark',
    playstyle: '消耗手牌回能叠盾 + 一次濒死复活爆发，高上限消耗流专家。'
  },

  // ===== SILENT (4 Pilots) =====
  {
    id: 1, slug: 'lia', name: '莉亚', title: '星辰守护', zodiac: '天龙座',
    classId: 'silent', maxHp: 72, gold: 99, accent: '#c084fc',
    portrait: './assets/pilots/pilot_1.png', zodiacIcon: './assets/zodiac/zodiac_1.png',
    lore: '莉莎的姐姐，来去无踪的星盟特种部队指挥官，冷艳的面孔下掩藏着惊天的秘密。',
    relicId: 'pilot_lia',
    starterDeck: ['si_strike','si_strike','si_strike','si_backflip','si_defend','si_defend','si_defend','si_defend','si_neutralize','sig_lia'],
    sigCard: 'sig_lia',
    playstyle: '首回合多抽2牌 + 连打技能自动生成量子护盾，丝滑控场大师。'
  },
  {
    id: 12, slug: 'mirna', name: '米尔娜', title: '战火熄灭', zodiac: '天蝎座',
    classId: 'silent', maxHp: 70, gold: 99, accent: '#f43f5e',
    portrait: './assets/pilots/pilot_12.png', zodiacIcon: './assets/zodiac/zodiac_12.png',
    lore: '天蝎座守卫，温柔坚强，由于不满星盟残酷统治而毅然率领部下反叛，成为结束战争的功臣。',
    relicId: 'pilot_mirna',
    starterDeck: ['si_strike','si_strike','si_strike','si_deadly','si_defend','si_defend','si_defend','si_defend','si_neutralize','sig_mirna'],
    sigCard: 'sig_mirna',
    playstyle: '开局全体停火虚弱并挂毒，天蝎剧毒流与防守反击的绝对王者。'
  },
  {
    id: 7, slug: 'rosina', name: '罗西纳', title: '同步本能', zodiac: '双子座',
    classId: 'silent', maxHp: 72, gold: 99, accent: '#60a5fa',
    portrait: './assets/pilots/pilot_7.png', zodiacIcon: './assets/zodiac/zodiac_7.png',
    lore: '双子座守卫，出身卑微，善变腹黑，传闻他为了替心爱的少女治病而把自己卖到了权贵之家。',
    relicId: 'pilot_rosina',
    starterDeck: ['si_strike','si_strike','si_reflex','si_defend','si_defend','si_defend','si_defend','si_survivor','si_prep','sig_rosina'],
    sigCard: 'sig_rosina',
    playstyle: '每回合首次弃牌即抽牌+回能+叠盾，自带战术准备的无限弃牌操盘手。'
  },
  {
    id: 21, slug: 'mar', name: '玛尔', title: '杀意领域', zodiac: '水瓶座',
    classId: 'silent', maxHp: 72, gold: 99, accent: '#facc15',
    portrait: './assets/pilots/pilot_21.png', zodiacIcon: './assets/zodiac/zodiac_21.png',
    lore: '因觉醒了新人类资质而获得特赦的死刑犯，原本是杀手，对议长摩根有着狂热的崇拜心。',
    relicId: 'pilot_mar',
    starterDeck: ['si_strike','si_strike','si_strike','si_bladedance','si_defend','si_defend','si_defend','si_defend','si_neutralize','sig_mar'],
    sigCard: 'sig_mar',
    playstyle: '单回合 3 连击即展开杀意增伤领域与脉冲飞刃，刀刀见血的刺客流。'
  },

  // ===== DEFECT (3 Pilots) =====
  {
    id: 17, slug: 'natalie', name: '娜塔莉', title: '能量倾泻', zodiac: '蛇夫座',
    classId: 'defect', maxHp: 75, gold: 99, accent: '#34d399',
    portrait: './assets/pilots/pilot_17.png', zodiacIcon: './assets/zodiac/zodiac_17.png',
    lore: '联邦天才科学家，也是曾经的传奇驾驶员。看似奔放性感的背后藏着一颗细腻温柔的心。',
    relicId: 'pilot_natalie',
    starterDeck: ['df_strike','df_strike','df_strike','df_ball','df_defend','df_defend','df_defend','df_defend','df_dualcast','sig_natalie'],
    sigCard: 'sig_natalie',
    playstyle: '开局闪电僚机 + 激发充能触发超级暴走回能抽牌，经典故障机器人大师。'
  },
  {
    id: 20, slug: 'tardis', name: '塔迪斯', title: '连环爆破', zodiac: '六分仪座',
    classId: 'defect', maxHp: 74, gold: 99, accent: '#60a5fa',
    portrait: './assets/pilots/pilot_20.png', zodiacIcon: './assets/zodiac/zodiac_20.png',
    lore: '高级战术指挥官，以近乎预知的战场判断而闻名，具体身份成谜。',
    relicId: 'pilot_tardis',
    starterDeck: ['df_strike','df_strike','df_strike','df_coldsnap','df_defend','df_defend','df_defend','df_defend','df_coolheaded','sig_tardis'],
    sigCard: 'sig_tardis',
    playstyle: '开局双僚机 + 每次激发引发全屏连环溅射爆破，暗影核爆指挥官。'
  },
  {
    id: 42, slug: 'debbie', name: '黛比', title: '质能转化', zodiac: '英仙座',
    classId: 'defect', maxHp: 72, gold: 99, accent: '#f472b6',
    portrait: './assets/pilots/pilot_42.png', zodiacIcon: './assets/zodiac/zodiac_42.png',
    lore: '实验室中长大的天才少女，出生前被进行了基因改造，所做科研成果数是其年龄的百倍以上。',
    relicId: 'pilot_debbie',
    starterDeck: ['df_strike','df_strike','df_strike','df_compile','df_defend','df_defend','df_defend','df_defend','df_zap','sig_debbie'],
    sigCard: 'sig_debbie',
    playstyle: '自带+1聚焦 + 盈余能量转化随机僚机与护盾，黑科技创造流天才少女。'
  },

  // ===== WATCHER (3 Pilots) =====
  {
    id: 41, slug: 'luoji', name: '罗辑', title: '执剑威慑', zodiac: '执剑人',
    classId: 'watcher', maxHp: 72, gold: 99, accent: '#f87171',
    portrait: './assets/pilots/pilot_41.png', zodiacIcon: './assets/zodiac/zodiac_41.png',
    lore: '一名合格的面壁者。在强加使命与三体入侵的多重压迫中，领悟出自己手中的威慑利剑。',
    relicId: 'pilot_luoji',
    starterDeck: ['wt_strike','wt_strike','wt_strike','wt_prostrate','wt_defend','wt_defend','wt_defend','wt_defend','wt_vigilance','sig_luoji'],
    sigCard: 'sig_luoji',
    playstyle: '每打技能积累威慑值，满10自动踏入3倍伤害+3能量的【执剑神性】降维打击！'
  },
  {
    id: 40, slug: 'elena', name: '伊莲娜', title: '芳华新生', zodiac: '处女座',
    classId: 'watcher', maxHp: 76, gold: 99, accent: '#a78bfa',
    portrait: './assets/pilots/pilot_40.png', zodiacIcon: './assets/zodiac/zodiac_40.png',
    lore: '克拉克的妹妹，柔弱害羞，从小就与哥哥相依为命，视摩根为父亲，在星盟中有着“铃兰公主”的美名。',
    relicId: 'pilot_elena',
    starterDeck: ['wt_strike','wt_strike','wt_flurry','wt_defend','wt_defend','wt_defend','wt_defend','wt_vigilance','wt_emptyfist','sig_elena'],
    sigCard: 'sig_elena',
    playstyle: '自带月盈奇迹 + 切换姿态回血且溢出治疗转等量护盾，攻守一体的姿态舞者。'
  },
  {
    id: 2, slug: 'victoria', name: '维多利亚', title: '点石成金', zodiac: '天鹰座',
    classId: 'watcher', maxHp: 74, gold: 150, accent: '#ffe08a',
    portrait: './assets/pilots/pilot_2.png', zodiacIcon: './assets/zodiac/zodiac_2.png',
    lore: '银河之心海盗团团长，傲娇叛逆，少女时就从豪门出走，星际间到处流传着她的故事。',
    relicId: 'pilot_victoria',
    starterDeck: ['wt_strike','wt_strike','wt_cutfate','wt_defend','wt_defend','wt_defend','wt_defend','wt_eruption','wt_vigilance','sig_victoria'],
    sigCard: 'sig_victoria',
    playstyle: '150高额启动星币 + 战利品+35%金币 + 财富转化火力，黑市扫货暴富流！'
  }
];

const RELICS = {
  // ---- 14 Pilot Starters ----
  pilot_roy:      { id:'pilot_roy', name:'希望之光', tier:'starter', icon:'🌟', desc:'战斗结束回复 6 HP。第 1 回合及此后每第 2 回合开始随机临时升级 1 张手牌。' },
  pilot_balier:   { id:'pilot_balier', name:'蛮牛壁垒', tier:'starter', icon:'🛡', desc:'每场战斗开始获得 10 护盾与 2 层金属化（回合末+2盾）。' },
  pilot_brad:     { id:'pilot_brad', name:'充能火花', tier:'starter', icon:'🔥', desc:'战斗开始获得 +2 火力。具有「消耗」词条的攻击牌额外造成 +4 伤害。' },
  pilot_clark:    { id:'pilot_clark', name:'灰烬重燃', tier:'starter', icon:'💀', desc:'每消耗 1 张牌获得 3 护盾。每局首次致命伤时免死并回复至 25% HP、获得 +3 火力。' },
  pilot_lia:      { id:'pilot_lia', name:'星辰守护', tier:'starter', icon:'💠', desc:'每场战斗首回合额外抽 2 张牌。单回合每打出 3 张技能牌获得 6 护盾。' },
  pilot_mirna:    { id:'pilot_mirna', name:'战火熄灭', tier:'starter', icon:'🦂', desc:'每场战斗开始对全体敌人施加 1 层虚弱与 3 层腐蚀。' },
  pilot_rosina:   { id:'pilot_rosina', name:'同步本能', tier:'starter', icon:'♊', desc:'每回合首次主动弃牌时，额外抽 1 张牌、获得 1 点能量并获得 3 点护盾。' },
  pilot_mar:      { id:'pilot_mar', name:'杀意领域', tier:'starter', icon:'🩸', desc:'单回合打出第 3 张牌起，本回合获得 +2 临时火力并生成 1 张「脉冲飞刃」。' },
  pilot_natalie:  { id:'pilot_natalie', name:'能量倾泻', tier:'starter', icon:'⚡', desc:'战斗开始生成 1 枚闪电僚机。每累计激发 2 次僚机，获得 +1 能量并抽 1 牌。' },
  pilot_tardis:   { id:'pilot_tardis', name:'连环爆破', tier:'starter', icon:'💥', desc:'战斗开始生成 1 暗影与 1 寒冰僚机。每次激发僚机额外对全体敌人造成 4 伤害。' },
  pilot_debbie:   { id:'pilot_debbie', name:'质能转化', tier:'starter', icon:'🧬', desc:'战斗开始获得 +1 聚焦。回合结束若有剩余能量，每点消耗并转化为 1 随机僚机与 4 护盾。' },
  pilot_luoji:    { id:'pilot_luoji', name:'执剑威慑', tier:'starter', icon:'⚔', desc:'战斗开始获得 3 点威慑值。每打出 1 张技能牌获得 +1 威慑值（每回合最多 3 次，满10进入执剑神性）。' },
  pilot_elena:    { id:'pilot_elena', name:'芳华新生', tier:'starter', icon:'🌸', desc:'开局手牌加入1张0费保留「月盈奇迹」。每回合首次切换姿态回 3 HP，溢出治疗转等量护盾。' },
  pilot_victoria: { id:'pilot_victoria', name:'点石成金', tier:'starter', icon:'👑', desc:'战斗金币奖励 +35%。本局每累计获得 220 星币，战斗开场永久获得 +1 火力（最多 +4，消费不掉落）。' },

  // ---- Common / Uncommon / Rare / Shop Relics ----
  vajra:          { id:'vajra', name:'金刚星核', tier:'common', icon:'🔺', desc:'每场战斗开始获得 +1 火力。' },
  oddly_smooth:   { id:'oddly_smooth', name:'流光护石', tier:'common', icon:'🪨', desc:'每场战斗开始获得 +1 机动。' },
  anchor:         { id:'anchor', name:'跃迁锚锭', tier:'common', icon:'⚓', desc:'每场战斗第 1 回合开始获得 10 护盾。' },
  bag_prep:       { id:'bag_prep', name:'战术补给袋', tier:'common', icon:'🎒', desc:'每场战斗第 1 回合额外抽 2 张牌。' },
  lantern:        { id:'lantern', name:'聚变提灯', tier:'common', icon:'🏮', desc:'每场战斗第 1 回合获得 +1 能量。' },
  orichalcum:     { id:'orichalcum', name:'奥利哈刚甲', tier:'common', icon:'🛡️', desc:'回合结束若护盾为 0，自动获得 6 点护盾。' },
  akabeko:        { id:'akabeko', name:'红牛推进器', tier:'common', icon:'🐂', desc:'每场战斗打出的第 1 张攻击牌额外造成 +8 伤害。' },
  pen_nib:        { id:'pen_nib', name:'十连增幅器', tier:'common', icon:'✒️', desc:'每累计打出 10 张攻击牌，第 10 张攻击牌造成双倍伤害！', counter: 0, maxCounter: 10 },
  hourglass:      { id:'hourglass', name:'水银沙漏', tier:'uncommon', icon:'⏳', desc:'你的每回合开始对所有敌人造成 3 点穿透伤害。' },
  horn_cleat:     { id:'horn_cleat', name:'二段电磁盾', tier:'uncommon', icon:'🧲', desc:'每场战斗第 2 回合开始获得 14 护盾。' },
  shuriken:       { id:'shuriken', name:'手里剑芯片', tier:'uncommon', icon:'✴️', desc:'单回合每打出 3 张攻击牌，获得 +1 火力。' },
  kunai:          { id:'kunai', name:'苦无机动翼', tier:'uncommon', icon:'🗡️', desc:'单回合每打出 3 张攻击牌，获得 +1 机动。' },
  ornamental_fan: { id:'ornamental_fan', name:'折扇力场', tier:'uncommon', icon:'🌀', desc:'单回合每打出 3 张攻击牌，获得 4 护盾。' },
  letter_opener:  { id:'letter_opener', name:'裁纸激光刃', tier:'uncommon', icon:'⚡', desc:'单回合每打出 3 张技能牌，对全体敌人造成 5 伤害。' },
  paper_phrog:    { id:'paper_phrog', name:'共振破甲仪', tier:'uncommon', icon:'🐸', desc:'易伤状态使敌人受到的攻击伤害由 +50% 提升至 +75%！' },
  snecko_skull:   { id:'snecko_skull', name:'毒蛇颅核', tier:'uncommon', icon:'🐍', desc:'每当你对敌人施加腐蚀时，额外多施加 +1 层。' },
  data_disk:      { id:'data_disk', name:'星核数据盘', tier:'uncommon', icon:'💿', desc:'每场战斗开始获得 +1 聚焦（提升所有僚机效果）。' },
  teardrop:       { id:'teardrop', name:'星泪挂坠', tier:'uncommon', icon:'💧', desc:'每场战斗开始默认进入「平静」姿态。' },
  meat_on_bone:   { id:'meat_on_bone', name:'应急纳米针', tier:'uncommon', icon:'💉', desc:'战斗结束若生命值 ≤ 50%，额外回复 12 HP。' },
  calipers:       { id:'calipers', name:'卡尺稳压器', tier:'rare', icon:'📐', desc:'回合开始时护盾不再清零，仅流失 15 点！' },
  ice_cream:      { id:'ice_cream', name:'超导储能罐', tier:'rare', icon:'🧊', desc:'未用完的能量可跨回合保留累积！' },
  tungsten_rod:   { id:'tungsten_rod', name:'钨金偏导甲', tier:'rare', icon:'🧱', desc:'每次失去生命值时，减少 1 点损失。' },
  dead_branch:    { id:'dead_branch', name:'枯枝重构仪', tier:'rare', icon:'🌿', desc:'每消耗 1 张牌，向手牌加入 1 张随机本职业卡牌！' },
  unagi_belt:     { id:'unagi_belt', name:'星际黑市VIP卡', tier:'shop', icon:'💳', desc:'商店所有商品与移牌服务永久享受 7 折优惠！' },
  lee_waffle:     { id:'lee_waffle', name:'星舰能量饼', tier:'shop', icon:'🧇', desc:'拾取时立即 +7 最大生命值并回满生命！' },

  // ---- Boss Relics ----
  boss_overdrive: { id:'boss_overdrive', name:'聚变超载核心', tier:'boss', icon:'☢️', desc:'每回合 +1 能量。代价：战斗开始随机向抽牌堆洗入 2 张「伤口」。' },
  boss_coffee:    { id:'boss_coffee', name:'星港咖啡滤杯', tier:'boss', icon:'☕', desc:'每回合 +1 能量。代价：无法在休整舱回血（仍可强化卡牌）。' },
  boss_sozu:      { id:'boss_sozu', name:'禁药封锁器', tier:'boss', icon:'🚫', desc:'每回合 +1 能量。代价：无法再获取新的战术药剂。' },
  boss_philo:     { id:'boss_philo', name:'星穹哲人石', tier:'boss', icon:'🔮', desc:'每回合 +1 能量。代价：所有敌人战斗开始获得 +1 火力。' },
  boss_snecko:    { id:'boss_snecko', name:'斯尼科之眼', tier:'boss', icon:'👁️', desc:'每回合额外抽 +2 张牌！代价：抽到的卡牌费用在 0~3 之间随机变动。' },
  boss_blackstar: { id:'boss_blackstar', name:'暗黑双星', tier:'boss', icon:'★', desc:'此后每击败一名精英守卫，掉落 2 件星核遗物！' },
  boss_astrolabe: { id:'boss_astrolabe', name:'星穹浑天仪', tier:'boss', icon:'🧭', desc:'拾取时随机将牌库中 3 张基础牌蜕变为强力升级牌（+）！' },
  boss_pyramid:   { id:'boss_pyramid', name:'符文金字塔', tier:'boss', icon:'🔺', desc:'回合结束不再自动弃掉手牌（上限10张，状态/诅咒除外）！' },
};

const POTIONS = {
  fire:      { id:'fire', name:'高爆火药剂', rarity:'common', icon:'🔥', color:'#ff6b6b', target:'enemy', desc:'对单个敌人造成 20 点伤害。' },
  block:     { id:'block', name:'量子护盾剂', rarity:'common', icon:'🛡️', color:'#60a5fa', target:'self', desc:'立即获得 14 点护盾。' },
  energy:    { id:'energy', name:'超频能源剂', rarity:'uncommon', icon:'⚡', color:'#ffe08a', target:'self', desc:'本回合立即获得 +2 能量。' },
  strength:  { id:'strength', name:'泰坦火力剂', rarity:'uncommon', icon:'💪', color:'#fb923c', target:'self', desc:'本场战斗永久获得 +2 火力。' },
  dexterity: { id:'dexterity', name:'疾风机动剂', rarity:'uncommon', icon:'🪽', color:'#4ade80', target:'self', desc:'本场战斗永久获得 +2 机动。' },
  swift:     { id:'swift', name:'神经加速剂', rarity:'uncommon', icon:'🃏', color:'#b7a7ff', target:'self', desc:'立即抽 3 张牌。' },
  explosive: { id:'explosive', name:'星爆破片罐', rarity:'common', icon:'💣', color:'#f43f5e', target:'all', desc:'对全体敌人造成 12 点伤害。' },
  poison:    { id:'poison', name:'天蝎腐蚀剂', rarity:'uncommon', icon:'🧪', color:'#22c55e', target:'enemy', desc:'对单个敌人施加 7 层腐蚀。' },
  fear:      { id:'fear', name:'破甲共振剂', rarity:'common', icon:'🎯', color:'#f59e0b', target:'enemy', desc:'对单个敌人施加 3 层易伤。' },
  weak:      { id:'weak', name:'停火干扰剂', rarity:'common', icon:'📉', color:'#94a3b8', target:'enemy', desc:'对单个敌人施加 3 层虚弱。' },
  focus:     { id:'focus', name:'星核聚焦液', rarity:'uncommon', icon:'🔵', color:'#38bdf8', target:'self', desc:'本场战斗获得 +2 聚焦并生成 1 闪电僚机。' },
  stance:    { id:'stance', name:'狂暴同步液', rarity:'uncommon', icon:'🟣', color:'#c084fc', target:'self', desc:'立即进入「暴走」姿态并抽 1 张牌。' },
  fairy:     { id:'fairy', name:'瓶中星灵', rarity:'rare', icon:'🧚', color:'#f9a8d4', target:'passive', desc:'被动：受到致命伤害时自动消耗，回复至 30% 最大生命！' },
  fruit:     { id:'fruit', name:'星能原浆', rarity:'rare', icon:'🍇', color:'#a3e635', target:'anytime', desc:'永久增加 +5 最大生命值并回复 5 HP（战斗外可用）。' },
};
