// ==================== 22 AUTHENTIC THUNDER FIGHTER UNITS (13 HERO FIGHTERS + 9 MARS TITANS) ====================
// Every unit now carries its EXACT authentic Clover Classic bullet sprite(s) extracted from clover-classic-client-autotest!

export const UNIT_CATEGORIES = [
  { id: 'all', label: '全部机体' },
  { id: 'eco', label: '经济/辅助' },
  { id: 'dps', label: '主力输出' },
  { id: 'ctrl', label: '壁垒/控场' },
  { id: 'titan', label: '传奇战神' },
];

export const ALL_BULLET_SPRITES = [
  './assets/bullets/b_p01.png', './assets/bullets/b_p02.png', './assets/bullets/b_p03.png',
  './assets/bullets/b_p04.png', './assets/bullets/b_p05.png', './assets/bullets/b_p06.png',
  './assets/bullets/b_p07.png', './assets/bullets/b_p08.png', './assets/bullets/b_p08_beam.png',
  './assets/bullets/b_p10.png', './assets/bullets/b_p11.png', './assets/bullets/b_p12.png',
  './assets/bullets/b_p13.png', './assets/bullets/b_p13_sub.png', './assets/bullets/b_p14.png',
  './assets/bullets/b_p14_orb.png', './assets/bullets/b_m00.png', './assets/bullets/b_m01.png',
  './assets/bullets/b_m01_beam.png', './assets/bullets/b_m02.png', './assets/bullets/b_m02_mis.png',
  './assets/bullets/b_m03.png', './assets/bullets/b_m04.png', './assets/bullets/b_m05.png',
  './assets/bullets/b_m06.png', './assets/bullets/b_m06_beam.png', './assets/bullets/b_m07.png',
  './assets/bullets/b_m08.png', './assets/bullets/b_m08_bz.png',
];

export const UNITS = [
  // ---------- 13 CLASSIC HERO FIGHTERS ----------
  {
    id: 'p06', name: '智慧曙光', title: '星能产矿核心', category: 'eco', isTitan: false,
    sprite: './assets/fighters/p06.png', bulletSprite: './assets/bullets/b_p06.png', color: '#e879f9',
    cost: 50, cooldown: 6.5, hp: 300,
    atk: 10, fireInterval: 2.1, range: 7.5, pattern: 'dawn_fan',
    produceAmount: 25, produceInterval: 8.0, firstProduce: 3.2,
    unlockStage: 1, unlockEndless: 0,
    roleTag: '产矿',
    shortDesc: '每8s产+25星能·三向曙光散射',
    desc: '防线经济发动机！周期性生成+25星能晶体，并发射原版「智慧曙光」紫晶扇形散弹自卫。建议开局优先部署3~5架。',
  },
  {
    id: 'p01', name: '雷霆突击', title: '标准脉冲战机', category: 'dps', isTitan: false,
    sprite: './assets/fighters/p01.png', bulletSprite: './assets/bullets/b_p01.png', color: '#818cf8',
    cost: 100, cooldown: 5.0, hp: 340,
    atk: 28, fireInterval: 1.12, range: 9.5, pattern: 'plasma',
    unlockStage: 1, unlockEndless: 0,
    roleTag: '脉冲',
    shortDesc: '原版三联蓝紫脉冲齐射',
    desc: '地球联邦主力英雄战机，发射经典三联蓝紫脉冲弹幕，造价低廉、冷却极快，是前中期航道中坚。',
  },
  {
    id: 'p07', name: '魔王刀锋', title: '近战双刃壁垒', category: 'ctrl', isTitan: false,
    sprite: './assets/fighters/p07.png', bulletSprite: './assets/bullets/b_p07.png', color: '#c084fc',
    cost: 100, cooldown: 13.0, hp: 2400,
    atk: 34, fireInterval: 1.0, range: 1.75, pattern: 'melee_blade',
    unlockStage: 1, unlockEndless: 0,
    roleTag: '铁壁',
    shortDesc: '高血前排+原版暗黑激光刃连斩',
    desc: '2400高额护盾前排壁垒！阻挡敌舰推进的同时挥出原版暗黑超维光刃劈砍前方1.7格敌机。',
  },
  {
    id: 'p08', name: 'X翼冰河', title: '极寒减速射手', category: 'ctrl', isTitan: false,
    sprite: './assets/fighters/p08.png', bulletSprite: './assets/bullets/b_p08.png', beamSprite: './assets/bullets/b_p08_beam.png', color: '#38bdf8',
    cost: 150, cooldown: 7.0, hp: 360,
    atk: 30, fireInterval: 1.28, range: 9.5, pattern: 'frost',
    slowFactor: 0.42, slowDuration: 4.5,
    unlockStage: 1, unlockEndless: 0,
    roleTag: '减速',
    shortDesc: '极寒冰晶射线·减速42%并降敌攻速',
    desc: '发射原版凝聚态极寒冰晶与冰河激光束，命中后令敌机移速降低42%、攻击频率降低35%！',
  },
  {
    id: 'p02', name: '雷霆尖锋', title: '穿透粒子激光', category: 'dps', isTitan: false,
    sprite: './assets/fighters/p02.png', bulletSprite: './assets/bullets/b_p02.png', color: '#c084fc',
    cost: 175, cooldown: 7.0, hp: 360,
    atk: 44, fireInterval: 1.55, range: 9.5, pattern: 'pierce_fang',
    ignoreShield: true,
    unlockStage: 1, unlockEndless: 0,
    roleTag: '穿透',
    shortDesc: '原版双联紫电穿甲尖锋·无视蓝盾',
    desc: '发射原版高能穿透粒子双锋，瞬间贯穿整条航道全部敌机并直接无视「蓝盾护卫舰」正面护盾！',
  },
  {
    id: 'p03', name: '怒火凤凰', title: '烈焰溅射导弹', category: 'dps', isTitan: false,
    sprite: './assets/fighters/p03.png', bulletSprite: './assets/bullets/b_p03.png', color: '#fb923c',
    cost: 200, cooldown: 8.5, hp: 320,
    atk: 52, fireInterval: 2.05, range: 9.5, pattern: 'splash_missile',
    splashRadius: 1.2, splashDamage: 28, burnDps: 12, burnDuration: 3.0,
    unlockStage: 1, unlockEndless: 0,
    roleTag: '溅射',
    shortDesc: '原版烈焰重型导弹·爆破溅射+灼烧',
    desc: '齐射原版重型烈焰火凤导弹，命中后引发大范围爆炸溅射并施加3秒灼烧，克制高密度敌机编队。',
  },
  {
    id: 'p04', name: '神魔异形', title: '双联贯穿弹幕', category: 'dps', isTitan: false,
    sprite: './assets/fighters/p04.png', bulletSprite: './assets/bullets/b_p04.png', color: '#38bdf8',
    cost: 175, cooldown: 7.0, hp: 340,
    atk: 25, fireInterval: 1.45, range: 9.5, pattern: 'double_crescent',
    pierceCount: 3, vulnPct: 0.15, vulnDuration: 3.5,
    unlockStage: 1, unlockEndless: 0,
    roleTag: '破甲',
    shortDesc: '原版双联异形穿甲弹·贯穿+15%易伤',
    desc: '并排齐射原版神魔异形星盟贯穿弹，连续贯穿3名目标并赋予15%破甲易伤，提升全队集火效率。',
  },
  {
    id: 'p05', name: '极光幻影', title: '天基极光主炮', category: 'dps', isTitan: false,
    sprite: './assets/fighters/p05.png', bulletSprite: './assets/bullets/b_p05.png', beamSprite: './assets/bullets/b_p05.png', color: '#ffe08a',
    cost: 225, cooldown: 10.0, hp: 300,
    atk: 140, fireInterval: 2.95, range: 10.5, pattern: 'sniper_beam',
    bossBonus: 0.35, ignoreShield: true,
    unlockStage: 1, unlockEndless: 0,
    roleTag: '极光炮',
    shortDesc: '原版黄金极光巨炮·对精英/首领+35%',
    desc: '蓄能轰出原版金色天基极光主炮，锁定同线最高血量目标并无视前盾，对精英与首领造成+35%重创！',
  },
  {
    id: 'p10', name: '星河守望', title: '双核产矿维修', category: 'eco', isTitan: false,
    sprite: './assets/fighters/p10.png', bulletSprite: './assets/bullets/b_p10.png', color: '#fb7185',
    cost: 125, cooldown: 13.5, hp: 420,
    atk: 16, fireInterval: 2.0, range: 7.5, pattern: 'star_prism',
    produceAmount: 50, produceInterval: 8.5, firstProduce: 3.8,
    healAmount: 26, healInterval: 3.0, healRadius: 1.5,
    unlockStage: 2, unlockEndless: 0,
    roleTag: '双产+治疗',
    shortDesc: '产+50星能+修复3×3友机·星河棱镜弹',
    desc: '量子时空补给舰！单格双倍产矿(+50星能/8.5s)、每3秒治疗周围3×3友机，并齐射原版星河绯红棱镜弹！',
  },
  {
    id: 'p14', name: '超荷风暴', title: '虚电子连锁雷', category: 'dps', isTitan: false,
    sprite: './assets/fighters/p14.png', bulletSprite: './assets/bullets/b_p14.png', subBulletSprite: './assets/bullets/b_p14_orb.png', color: '#60a5fa',
    cost: 200, cooldown: 9.0, hp: 340,
    atk: 34, fireInterval: 1.4, range: 8.8, pattern: 'chain_lightning',
    chainTargets: 4, stunDuration: 0.22, ignoreShield: true,
    unlockStage: 3, unlockEndless: 3,
    roleTag: '雷暴球',
    shortDesc: '原版虚电子雷暴球+跨线4连闪电',
    desc: '发射原版高压虚电子闪电并引爆巨型等离子雷球，自动跨航道连锁4名敌机并麻痹，克制分裂舰海啸！',
  },
  {
    id: 'p11', name: '焚天战隼', title: '燃素升温炎流', category: 'dps', isTitan: false,
    sprite: './assets/fighters/p11.png', bulletSprite: './assets/bullets/b_p11.png', color: '#f97316',
    cost: 225, cooldown: 9.5, hp: 360,
    atk: 18, fireInterval: 0.55, range: 8.8, pattern: 'ramp_flame',
    rampPerStack: 0.12, rampMaxStacks: 10,
    unlockStage: 4, unlockEndless: 5,
    roleTag: '升温熔甲',
    shortDesc: '原版紫炎彗星连射·连击最高+120%伤',
    desc: '高频连射原版燃素紫炎彗星弹，连续命中同一重甲/首领时层层升温至最高+120%伤害，专精熔化Boss！',
  },
  {
    id: 'p12', name: '超验幽灵', title: '三线数据幽灵弹', category: 'dps', isTitan: false,
    sprite: './assets/fighters/p12.png', bulletSprite: './assets/bullets/b_p12.png', color: '#34d399',
    cost: 225, cooldown: 10.0, hp: 330,
    atk: 28, fireInterval: 1.65, range: 10.0, pattern: 'tri_homing',
    pierceCount: 2, slowFactor: 0.22, slowDuration: 2.2,
    unlockStage: 9, unlockEndless: 10,
    roleTag: '三线穿透',
    shortDesc: '原版翠绿数据流刃·三线穿透+微减速',
    desc: '向本航道及上下相邻航道同时发射3道贯穿2目标并附带22%减速的原版超验数据流弹幕，部署在中排可轻松覆盖全局防线。',
  },
  {
    id: 'p13', name: '天穹掠影', title: '双生谐振四连', category: 'dps', isTitan: false,
    sprite: './assets/fighters/p13.png', bulletSprite: './assets/bullets/b_p13.png', subBulletSprite: './assets/bullets/b_p13_sub.png', color: '#f472b6',
    cost: 275, cooldown: 11.0, hp: 350,
    atk: 23, fireInterval: 1.45, range: 9.5, pattern: 'quad_burst',
    unlockStage: 15, unlockEndless: 15,
    roleTag: '双影四连',
    shortDesc: '原版紫晶主弹+苍蓝双翼幻影齐射',
    desc: '双生谐振引擎驱动幻影协击，主炮与侧翼同步倾斜原版紫晶与苍蓝四连弹幕，最强常规单线炮台！',
  },

  // ---------- 9 LEGENDARY MARS TITANS ----------
  {
    id: 'm00', name: '雷霆无双', title: '星核聚变核爆', category: 'titan', isTitan: true, isInstant: true,
    sprite: './assets/titans/m00.png', bulletSprite: './assets/bullets/b_m00.png', color: '#a78bfa',
    cost: 150, cooldown: 26.0, hp: 9999,
    atk: 1850, fireInterval: 1.0, range: 1.6, pattern: 'orbital_nuke',
    splashRadius: 1.75, stunDuration: 2.5,
    unlockStage: 1, unlockEndless: 0,
    roleTag: '瞬发核爆',
    shortDesc: '3×3星核爆发+八向无双晶刃',
    desc: '【瞬发战神】降临目标格引爆3×3星核聚变并向四周迸发8道原版无双晶刃，造成巨额真伤与2.5秒眩晕！',
  },
  {
    id: 'm01', name: '强袭斗士', title: '重装泰坦堡垒', category: 'titan', isTitan: true, isTallBlock: true,
    sprite: './assets/titans/m01.png', bulletSprite: './assets/bullets/b_m01.png', beamSprite: './assets/bullets/b_m01_beam.png', color: '#facc15',
    cost: 225, cooldown: 16.0, hp: 5600,
    atk: 68, fireInterval: 1.45, range: 6.0, pattern: 'titan_siege',
    reflectPct: 0.25,
    unlockStage: 5, unlockEndless: 5,
    roleTag: '泰坦铁壁',
    shortDesc: '5600铁壁·原版紫雷重炮+双联穿甲枪',
    desc: '【传奇战神】5600超厚壁垒拦截跃迁跳格、反弹25%近战伤害，并交替轰出原版强袭紫光重炮与穿甲连射！',
  },
  {
    id: 'm03', name: '暗夜神锋', title: '超维斩弹剑神', category: 'titan', isTitan: true,
    sprite: './assets/titans/m03.png', bulletSprite: './assets/bullets/b_m03.png', color: '#ffe08a',
    cost: 375, cooldown: 17.5, hp: 1200,
    atk: 130, fireInterval: 1.25, range: 9.8, pattern: 'void_cleave',
    ignoreShield: true, destroyBullets: true, executePct: 0.15,
    unlockStage: 6, unlockEndless: 8,
    roleTag: '四刃斩弹',
    shortDesc: '原版四联黄金双刃·贯穿全线+斩碎敌弹',
    desc: '【传奇战神】挥出原版巨型四联黄金超维弯刃贯穿整条航道，直接斩碎沿途敌方弹幕并斩杀<15%非首领敌机！',
  },
  {
    id: 'm04', name: '冰河领主', title: '绝对零度战神', category: 'titan', isTitan: true,
    sprite: './assets/titans/m04.png', bulletSprite: './assets/bullets/b_m04.png', beamSprite: './assets/bullets/b_p08_beam.png', color: '#38bdf8',
    cost: 350, cooldown: 18.0, hp: 1050,
    atk: 56, fireInterval: 1.4, range: 9.8, pattern: 'glacier_lord',
    slowFactor: 0.55, slowDuration: 5.0,
    freezeInterval: 9.0, freezeDuration: 2.2,
    produceAmount: 35, produceInterval: 12.0, firstProduce: 8.0,
    unlockStage: 11, unlockEndless: 12,
    roleTag: '冰封+产矿',
    shortDesc: '原版三线极冰枪+绝对零度冰封+产矿',
    desc: '【传奇战神】齐射原版三航道极寒晶枪减速55%，每9秒触发3×3绝对零度冰封，并周期产出+35星能！',
  },
  {
    id: 'm07', name: '游星骇客', title: '矩阵超频辅助', category: 'titan', isTitan: true,
    sprite: './assets/titans/m07.png', bulletSprite: './assets/bullets/b_m07.png', color: '#34d399',
    cost: 300, cooldown: 17.0, hp: 980,
    atk: 46, fireInterval: 1.3, range: 9.5, pattern: 'hacker_pulse',
    auraRateBonus: 0.35, auraDmgBonus: 0.25, auraRadius: 1.5,
    vulnPct: 0.30, vulnDuration: 5.0, stripShield: true,
    unlockStage: 18, unlockEndless: 18,
    roleTag: '超频光环',
    shortDesc: '3×3友军超频+原版黑客三角数据镖',
    desc: '【传奇战神】展开3×3量子超频矩阵大幅强化周边友军(+35%攻速/+25%伤)，发射原版数据侵入镖破除敌盾！',
  },
  {
    id: 'm05', name: '群星意志', title: '时空黑洞战神', category: 'titan', isTitan: true,
    sprite: './assets/titans/m05.png', bulletSprite: './assets/bullets/b_m05.png', color: '#c4b5fd',
    cost: 300, cooldown: 18.0, hp: 1050,
    atk: 50, fireInterval: 1.1, range: 9.8, pattern: 'gravity_star',
    vortexInterval: 3.8, vortexDamage: 220, vortexPushback: 74,
    unlockStage: 21, unlockEndless: 20,
    roleTag: '星光击退',
    shortDesc: '原版星辉光脉弹+高频黑洞强力击退',
    desc: '【传奇战神】连射原版炽白星辉脉冲弹，每3.8秒召唤群星引力黑洞将敌群击退74像素并造成220跨航道重击！',
  },
  {
    id: 'm02', name: '自由悍将', title: '全弹幕领主战神', category: 'titan', isTitan: true,
    sprite: './assets/titans/m02.png', bulletSprite: './assets/bullets/b_m02.png', subBulletSprite: './assets/bullets/b_m02_mis.png', color: '#38e0ff',
    cost: 400, cooldown: 18.5, hp: 1150,
    atk: 35, fireInterval: 1.2, range: 10.0, pattern: 'freedom_barrage',
    missileInterval: 4.2, missileCount: 4, missileDamage: 105,
    unlockStage: 26, unlockEndless: 25,
    roleTag: '全弹暴雨',
    shortDesc: '原版五向自由光束+全图4连战神导弹',
    desc: '【传奇战神】地球联邦旗舰战神！五向高密原版自由光束铺屏齐射，每4.2秒额外倾泻4枚原版紫金追踪导弹！',
  },
  {
    id: 'm06', name: '永烬荒炎', title: '天火凤凰战神', category: 'titan', isTitan: true,
    sprite: './assets/titans/m06.png', bulletSprite: './assets/bullets/b_m06.png', beamSprite: './assets/bullets/b_m06_beam.png', color: '#ff6b35',
    cost: 425, cooldown: 19.0, hp: 1150,
    atk: 78, fireInterval: 1.15, range: 9.8, pattern: 'inferno_beam',
    burnDps: 38, burnDuration: 4.0, novaEvery: 5, novaDamage: 255, ignoreShield: true,
    unlockStage: 31, unlockEndless: 30,
    roleTag: '荒炎巨炮',
    shortDesc: '原版熔岩荒炎光束+每5发凤鸣新星',
    desc: '【传奇战神】轰出原版炽红熔岩荒炎光束与双翼余烬弹，灼烧沿途全敌，每第5发引爆255超大范围凤鸣新星！',
  },
  {
    id: 'm08', name: '幻翎千影', title: '全图光羽终极战神', category: 'titan', isTitan: true,
    sprite: './assets/titans/m08.png', bulletSprite: './assets/bullets/b_m08.png', bzBulletSprite: './assets/bullets/b_m08_bz.png', color: '#f9a8d4',
    cost: 450, cooldown: 20.0, hp: 1120,
    atk: 35, fireInterval: 1.25, range: 12.0, pattern: 'feather_storm',
    featherCount: 6, laneRateBonus: 0.15,
    unlockStage: 36, unlockEndless: 35,
    roleTag: '千影光羽',
    shortDesc: '原版6连流光羽翼全图锁杀+航道加速',
    desc: '【终极战神】每1.25秒齐射6枚原版流光幻翎（暴走/满阶切换璀璨碧金羽）全图追杀危急敌机，并为同线友军提供攻速光环（叠加上限+30%）！',
  },
];

export const UNIT_MAP = Object.fromEntries(UNITS.map(u => [u.id, u]));

// ==================== AUTHENTIC CLOVER-CLASSIC MARS TITAN FUSION RECIPES (cfg_mars_data.json) ====================
// 100% faithful to original Thunder Fighter (clover-classic-client) Mars Titan activation pairs!
export const FUSED_M00_DEF = {
  ...UNIT_MAP.m00,
  id: 'm00',
  name: '雷霆无双',
  title: '雷霆不息·常驻战神体',
  isInstant: false,
  isFusedWushuang: true,
  overclockBaseCost: 325,
  hp: 1280,
  atk: 54,
  fireInterval: 1.05,
  range: 10.2,
  pattern: 'wushuang_titan',
  novaInterval: 5.5,
  novaDamage: 245,
  ignoreShield: true,
  roleTag: '无双战神',
  shortDesc: '三向穿透无双晶刃 + 每5.5s八向星核裂变',
  desc: '【合体常驻战神】由「雷霆突击 + 雷霆尖锋」合体觉醒！诞生瞬间引爆星核聚变清弹，并永久常驻发射三向穿透无双晶刃与八向星核裂变！',
};

export const TITAN_FUSION_RECIPES = [
  {
    id: 'fusion_m00', a: 'p01', b: 'p02', resultId: 'm00', fusionFee: 0,
    skillName: '雷霆不息',
    passiveDesc: '合体瞬间引爆星核清弹，化作常驻战神「雷霆无双」：三向穿透晶刃 + 每5.5s八向裂变！',
  },
  {
    id: 'fusion_m01', a: 'p03', b: 'p05', resultId: 'm01', fusionFee: 0,
    skillName: '聚能贯日',
    passiveDesc: '重装泰坦继承凤凰灼烧与极光首领增伤：紫雷重炮附带烈焰灼烧且对首领/精英伤害 +35%！',
  },
  {
    id: 'fusion_m02', a: 'p04', b: 'p06', resultId: 'm02', fusionFee: 75,
    skillName: '喋血悍将',
    passiveDesc: '全弹幕五向光束附带 15% 破甲易伤，并保留智慧曙光每 9s 产出 +25 星能！',
  },
  {
    id: 'fusion_m03', a: 'p06', b: 'p07', resultId: 'm03', fusionFee: 125,
    skillName: '暗夜裁决',
    passiveDesc: '四刃黄金斩弹斩杀阈值提升至 20%，且每 10s 额外产出 +25 星能与 +400 护盾上限！',
  },
  {
    id: 'fusion_m04', a: 'p07', b: 'p08', resultId: 'm04', fusionFee: 0,
    skillName: '凛冬之志',
    passiveDesc: '继承魔王壁垒 +1000 护盾上限，绝对零度冰封结束时额外触发极寒碎冰爆发并掉落星能！',
  },
  {
    id: 'fusion_m05', a: 'p08', b: 'p10', resultId: 'm05', fusionFee: 0,
    skillName: '群星加冕',
    passiveDesc: '黑洞引力附带 40% 寒霜减速，并继承星河守望周期产矿(+35)与 3×3 友军治疗！',
  },
  {
    id: 'fusion_m06', a: 'p10', b: 'p11', resultId: 'm06', fusionFee: 0,
    skillName: '业火燎原',
    passiveDesc: '荒炎巨炮连击附带升温增伤（最高 +50%），并继承 3×3 战地维修光环！',
  },
  {
    id: 'fusion_m07', a: 'p11', b: 'p12', resultId: 'm07', fusionFee: 0,
    skillName: '权限劫持',
    passiveDesc: '游星骇客数据镖升级为三航道齐射并附加灼烧，3×3 友军超频增伤提升至 +35%！',
  },
  {
    id: 'fusion_m08', a: 'p12', b: 'p13', resultId: 'm08', fusionFee: 0,
    skillName: '神辉不灭',
    passiveDesc: '幻翎光羽齐射增至 8 枚全图锁杀并附带 25% 减速，濒死触发 1 次神辉不灭满血复活！',
  },
];

// Cross-Class Slot Fusion (Hybrid Modification for non-canonical fighter pairs!)
export const HYBRID_MODS = {
  gold_mine: {
    id: 'gold_mine', icon: '💎', name: '金矿改装', tankName: '金矿壁垒', color: '#ffe08a',
    donors: ['p06', 'p10'],
    desc: '附带每 9.5s 产 +25 星能；若装于壁垒前排则升级为「金矿壁垒」，承伤还可额外爆星能！',
  },
  frost_mod: {
    id: 'frost_mod', icon: '❄️', name: '寒霜改装', color: '#38bdf8',
    donors: ['p08'],
    desc: '所有攻击附带 35% 极寒减速 (3.5s)，轻松触发冰火融化！',
  },
  flame_mod: {
    id: 'flame_mod', icon: '🔥', name: '烈焰改装', color: '#fb923c',
    donors: ['p03', 'p11'],
    desc: '攻击附加高热灼烧 (22/s · 3s) 与 +15% 伤害，并可触发冰火融化！',
  },
  storm_mod: {
    id: 'storm_mod', icon: '⚡', name: '雷暴改装', color: '#60a5fa',
    donors: ['p14'],
    desc: '每 3 次攻击额外引爆 2 连跨线连锁闪电并麻痹敌机 0.2s！',
  },
  aegis_mod: {
    id: 'aegis_mod', icon: '🛡️', name: '铁壁改装', color: '#c084fc',
    donors: ['p07'],
    desc: '生命上限 +1200 并回满血量，近战受击反弹 25% 伤害！',
  },
  pierce_mod: {
    id: 'pierce_mod', icon: '◈', name: '穿甲改装', color: '#e879f9',
    donors: ['p02', 'p04'],
    desc: '主武器无视正面能量护盾、弹道贯穿 +1 并附带 15% 破甲易伤！',
  },
};

export function findTitanFusionRecipe(idA, idB) {
  if (!idA || !idB || idA === idB) return null;
  return TITAN_FUSION_RECIPES.find(r => (r.a === idA && r.b === idB) || (r.a === idB && r.b === idA)) || null;
}

export function findHybridMod(donorDef, targetUnit) {
  if (!donorDef || !targetUnit || !targetUnit.def) return null;
  if (donorDef.isTitan || donorDef.isInstant) return null;
  if (targetUnit.def.isTitan || targetUnit.def.isInstant) return null;
  if (donorDef.id === targetUnit.def.id) return null;
  if (targetUnit.hybridMod) return null; // max 1 hybrid mod per unit for crisp clarity & balance
  // Canonical Mars Titan fusion ALWAYS takes priority
  if (findTitanFusionRecipe(donorDef.id, targetUnit.def.id)) return null;
  for (const mod of Object.values(HYBRID_MODS)) {
    if (!mod.donors.includes(donorDef.id)) continue;
    // Prevent redundant same-function mod
    if (mod.id === 'gold_mine' && targetUnit.def.produceAmount) continue;
    if (mod.id === 'frost_mod' && targetUnit.def.slowFactor) continue;
    if (mod.id === 'aegis_mod' && targetUnit.def.hp >= 2000) continue;
    return mod;
  }
  return null;
}

export function getPartnerHints(unitId) {
  const hints = [];
  for (const r of TITAN_FUSION_RECIPES) {
    if (r.a === unitId || r.b === unitId) {
      const partnerId = r.a === unitId ? r.b : r.a;
      const partner = UNIT_MAP[partnerId];
      const titan = UNIT_MAP[r.resultId];
      if (partner && titan) {
        hints.push({ recipe: r, partner, titan });
      }
    }
  }
  return hints;
}

export const OVERCLOCK_CONFIG = [
  { level: 1, label: 'Lv.1', costRatio: 0, dmgMult: 1.0, rateMult: 1.0, hpMult: 1.0, ecoMult: 1.0 },
  { level: 2, label: 'Lv.2 超频', costRatio: 0.72, dmgMult: 1.48, rateMult: 1.15, hpMult: 1.55, ecoMult: 1.45 },
  { level: 3, label: 'Lv.3 终极', costRatio: 1.05, dmgMult: 2.08, rateMult: 1.32, hpMult: 2.35, ecoMult: 1.95 },
];

export function isUnitUnlocked(unit, maxStageCleared, bestEndlessWave) {
  if (!unit) return false;
  if (unit.unlockStage <= 1) return true;
  if (maxStageCleared + 1 >= unit.unlockStage) return true;
  if (unit.unlockEndless > 0 && bestEndlessWave >= unit.unlockEndless) return true;
  return false;
}

export function getUnitEffectiveDps(unit, level = 1, liveOpts = null) {
  const oc = OVERCLOCK_CONFIG[Math.min(2, Math.max(0, level - 1))];
  const mult = liveOpts?.dmgMult != null ? liveOpts.dmgMult : oc.dmgMult;
  const rate = liveOpts?.rateMult != null ? liveOpts.rateMult : (oc.rateMult || 1.0);
  if (unit.isInstant) return Math.round(unit.atk * mult);
  let shots = 1;
  if (unit.pattern === 'dawn_fan') shots = 1.35; // 3 × 0.45
  else if (unit.pattern === 'star_prism') shots = 1.2; // 2 × 0.60
  else if (unit.pattern === 'double_crescent') shots = 2.0;
  else if (unit.pattern === 'tri_homing') shots = 3.0;
  else if (unit.pattern === 'quad_burst') shots = 4.0;
  else if (unit.pattern === 'freedom_barrage') shots = 4.2;
  else if (unit.pattern === 'feather_storm') shots = liveOpts?.fusionRecipeId === 'fusion_m08' ? 8 : (unit.featherCount || 6);
  else if (unit.pattern === 'glacier_lord') shots = 3.0;
  else if (unit.pattern === 'chain_lightning') shots = (unit.chainTargets || 4) + (liveOpts?.hybridMod === 'pierce_mod' ? 1 : 0);
  else if (unit.pattern === 'wushuang_titan') shots = 3.0;
  else if (unit.pattern === 'inferno_beam') shots = 1.36; // main beam (1.0) + twin ember bolts (2 × 0.18)
  else if (unit.pattern === 'titan_siege') shots = 1.12; // 2 shots × 1.10 + 1 beam × 1.15 avg
  else if (unit.pattern === 'ramp_flame') shots = 1 + (unit.rampPerStack || 0.12) * (unit.rampMaxStacks || 10) * 0.5;
  else if (unit.pattern === 'hacker_pulse' && liveOpts?.fusionRecipeId === 'fusion_m07') shots = 3.0;

  let base = (unit.atk * shots * mult * rate) / unit.fireInterval;

  // UP Capsule spread bolts bonus
  const upTier = liveOpts?.upTier || 0;
  if (upTier >= 1) {
    const upShotMult = upTier >= 2 ? (4 * 0.34) : (2 * 0.28);
    base += (unit.atk * upShotMult * mult * rate) / unit.fireInterval;
  }

  // Burn DoT (unit native or flame_mod / fused passives)
  const nativeBurn = unit.burnDps || 0;
  const modBurn = liveOpts?.hybridMod === 'flame_mod' ? 22
    : (liveOpts?.fusionRecipeId === 'fusion_m07' ? 24 : (liveOpts?.fusionRecipeId === 'fusion_m01' ? 20 : 0));
  const burnDps = Math.max(nativeBurn, modBurn);
  if (burnDps > 0) base += burnDps * mult;

  // Hybrid storm mod: every 3rd shot 2-hop chain lightning (2 × 0.9 = 1.8x atk every 3 shots)
  if (liveOpts?.hybridMod === 'storm_mod') {
    base += (unit.atk * 0.6 * mult * rate) / unit.fireInterval;
  }

  if (unit.missileDamage) base += (unit.missileCount * unit.missileDamage * mult * rate) / unit.missileInterval;
  if (unit.vortexDamage) base += (unit.vortexDamage * mult) / unit.vortexInterval;
  if (unit.novaDamage && unit.novaEvery) base += (unit.novaDamage * mult * rate) / (unit.fireInterval * unit.novaEvery);
  else if (unit.novaDamage && unit.novaInterval) base += (unit.novaDamage * mult) / unit.novaInterval;
  return Math.round(base);
}
