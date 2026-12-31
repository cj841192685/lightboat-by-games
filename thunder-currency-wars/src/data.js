// ==================== DATA DEFINITIONS ====================

const RANKS = (() => {
  const list = [];
  const tiers = [
    { code: 'A1', name: '青铜', subs: ['Ⅰ', 'Ⅱ', 'Ⅲ'], color: '#cd8c52', bg: 'rgba(205,140,82,0.16)' },
    { code: 'A2', name: '翠钢', subs: ['Ⅰ', 'Ⅱ', 'Ⅲ'], color: '#45d483', bg: 'rgba(69,212,131,0.16)' },
    { code: 'A3', name: '钴银', subs: ['Ⅰ', 'Ⅱ', 'Ⅲ'], color: '#74c0fc', bg: 'rgba(116,192,252,0.16)' },
    { code: 'A4', name: '冰钛', subs: ['Ⅰ', 'Ⅱ', 'Ⅲ'], color: '#66e3ff', bg: 'rgba(102,227,255,0.16)' },
    { code: 'A5', name: '紫金', subs: ['Ⅰ', 'Ⅱ', 'Ⅲ'], color: '#c084fc', bg: 'rgba(192,132,252,0.18)' },
    { code: 'A6', name: '投资大师', subs: ['Ⅰ', 'Ⅱ', 'Ⅲ'], color: '#f472b6', bg: 'rgba(244,114,182,0.18)' },
    { code: 'A7', name: '资本帝王', subs: ['Ⅰ', 'Ⅱ', 'Ⅲ'], color: '#fb923c', bg: 'rgba(251,146,60,0.20)' },
  ];
  let idx = 1;
  for (const t of tiers) {
    for (const s of t.subs) {
      const diffScale = 1 + (idx - 1) * 0.11;
      list.push({
        idx,
        code: t.code,
        tierName: t.name,
        title: `${t.code} ${t.name}${s}`,
        short: `${t.name}${s}`,
        color: t.color,
        bg: t.bg,
        hpMult: Number(diffScale.toFixed(2)),
        dmgMult: Number((1 + (idx - 1) * 0.06).toFixed(2)),
        rateMult: Number((1 + (idx - 1) * 0.011).toFixed(2)),
        scoreValue: idx * 100,
      });
      idx++;
    }
  }
  // A8 财富造物主 1~20阶 (idx 22~41)
  for (let sub = 1; sub <= 20; sub++) {
    const diffScale = 3.45 + (sub - 1) * 0.16;
    list.push({
      idx,
      code: 'A8',
      tierName: '财富造物主',
      title: `A8 财富造物主·${sub}阶`,
      short: `造物主·${sub}`,
      color: '#ffe08a',
      bg: 'rgba(255,224,138,0.22)',
      hpMult: Number(diffScale.toFixed(2)),
      dmgMult: Number((2.3 + (sub - 1) * 0.095).toFixed(2)),
      rateMult: Number((1.24 + (sub - 1) * 0.012).toFixed(2)),
      scoreValue: idx * 100,
    });
    idx++;
  }
  return list;
})();

// Per-Plane Escalation Multipliers
const PLANE_DIFF = {
  1: {
    plane: 1, name: '位面Ⅰ · 霓虹轨道都市', bg: 'bg_1',
    hpMult: 1.0, dmgMult: 1.0, rateMult: 1.0, bossHpBars: 1,
    bossName: '铁壁巡航母舰', bossSprite: 'en_09',
    subtitle: '联邦外环航道 · 15秒极速合2★与爆金起飞',
  },
  2: {
    plane: 2, name: '位面Ⅱ · 暗物质黑洞带', bg: 'bg_2',
    hpMult: 1.35, dmgMult: 1.42, rateMult: 1.1, bossHpBars: 2,
    bossName: '暗金撕裂霸主', bossSprite: 'en_08',
    subtitle: '高能黑洞跃迁 · 敌舰血量×1.35 / 火力×1.42 / 射速+10%',
  },
  3: {
    plane: 3, name: '位面Ⅲ · 绯红摩根星域', bg: 'bg_3',
    hpMult: 1.82, dmgMult: 1.92, rateMult: 1.2, bossHpBars: 3,
    bossName: '摩根虚空主宰', bossSprite: 'en_10',
    subtitle: '终焉绯红深空 · 敌舰血量×1.82 / 火力×1.92 / 射速+20%',
  },
};

function getRankByIdx(idx) {
  const clamped = Math.max(1, Math.min(RANKS.length, idx || 1));
  return RANKS[clamped - 1];
}

// 10 Synergies: 6 Factions + 4 Roles
const SYNERGIES = {
  federation: {
    id: 'federation', name: '地球联邦', kind: '派系', color: '#60a5fa',
    levels: [2, 4, 5],
    desc: '全队射速与弹幕排数提升，高阶激活联邦火力网',
    bonuses: [
      { fireRate: 0.16, extraShot: 0, dmg: 0, text: '全队攻速 +16%' },
      { fireRate: 0.34, extraShot: 1, dmg: 0.12, text: '全队攻速 +34%，主炮弹幕 +1 排，增伤 +12%' },
      { fireRate: 0.58, extraShot: 2, dmg: 0.38, text: '联邦全军：全队攻速 +58%，弹幕 +2 排，增伤 +38%' },
    ],
  },
  alien: {
    id: 'alien', name: '星盟异种', kind: '派系', color: '#c084fc',
    levels: [2, 3],
    desc: '弹幕附带数据易伤，全队暴击率与暴击伤害飙升',
    bonuses: [
      { critRate: 0.2, critDmg: 0.32, text: '全队暴击率 +20%，暴伤 +32%' },
      { critRate: 0.4, critDmg: 0.75, vuln: 0.18, text: '全队暴击率 +40%，暴伤 +75%，命中易伤 +18%（独立乘区）' },
    ],
  },
  phoenix: {
    id: 'phoenix', name: '燃爆凤凰', kind: '派系', color: '#fb7185',
    levels: [2, 3],
    desc: '攻击叠加燃素印记，叠满触发范围「燃爆冲击波」',
    bonuses: [
      { burnDmg: 0.8, radius: 78, text: '每 5 次命中引爆燃爆冲击（80%×2.2 范围伤害）' },
      { burnDmg: 1.65, radius: 118, text: '每 4 次命中引爆超级燃爆（165%×2.2 范围伤害 + 灼烧）' },
    ],
  },
  frost: {
    id: 'frost', name: '绝对零度', kind: '派系', color: '#38bdf8',
    levels: [2, 3],
    desc: '冰霜弹幕减速敌机与敌方弹幕，提升护盾上限并触发碎冰增伤',
    bonuses: [
      { slow: 0.22, shieldBonus: 0.22, text: '敌弹减速 22%，编队护盾 +22%' },
      { slow: 0.4, shieldBonus: 0.48, dmg: 0.18, text: '敌弹减速 40%，编队护盾 +48%，每 5 秒冰封敌机，碎冰全队增伤 +18%' },
    ],
  },
  night: {
    id: 'night', name: '暗夜超维', kind: '派系', color: '#a78bfa',
    levels: [2, 3, 4],
    desc: '后台支援充能大幅加速，并周期召唤超维分身斩击清弹',
    bonuses: [
      { supportSpeed: 0.24, text: '后台支援频率 +24%' },
      { supportSpeed: 0.44, slash: true, text: '后台支援 +44%，每 4 秒释放超维剑气斩碎敌弹' },
      { supportSpeed: 0.62, slash: true, dmg: 0.16, text: '后台支援 +62%，高频双刃剑气清弹，全队增伤 +16%' },
    ],
  },
  mars: {
    id: 'mars', name: '星海战神', kind: '传奇', color: '#ffe08a',
    levels: [1, 2, 3],
    desc: '5费传奇战神羁绊：登场自带战神威压，共享超载暴走',
    bonuses: [
      { allDmg: 0.15, hpPct: 0.15, text: '全队增伤 +15%，护盾 +15%' },
      { allDmg: 0.35, hpPct: 0.3, overdriveBonus: 0.3, text: '全队增伤 +35%，护盾 +30%，暴走增伤 +30%' },
      { allDmg: 0.58, hpPct: 0.5, overdriveBonus: 0.5, text: '战神降世：全队增伤 +58%，开局即刻触发超级暴走！' },
    ],
  },
  laser: {
    id: 'laser', name: '穿透激光', kind: '职能', color: '#22d3ee',
    levels: [2, 4],
    desc: '激光与穿甲弹幕穿透多个敌人，提升全队增伤并对首领额外重创',
    bonuses: [
      { pierce: 1, dmg: 0.1, bossDmg: 0.18, text: '弹幕穿透 +1 目标，全队增伤 +10%，对首领独立增伤 +18%' },
      { pierce: 3, dmg: 0.22, bossDmg: 0.42, text: '弹幕穿透 +3 目标，全队增伤 +22%，对首领独立增伤 +42%' },
    ],
  },
  barrage: {
    id: 'barrage', name: '弹幕风暴', kind: '职能', color: '#facc15',
    levels: [2, 4],
    desc: '全队弹幕数量扩张，每次射击附加侧翼散射火网',
    bonuses: [
      { bonusProjectiles: 1, text: '每次齐射额外 +1 枚弹幕（伤害 +22%）' },
      { bonusProjectiles: 2, atkPct: 0.28, text: '每次齐射额外 +2 枚弹幕，全队攻击 +28%' },
    ],
  },
  overdrive: {
    id: 'overdrive', name: '暴走核心', kind: '职能', color: '#f97316',
    levels: [2, 4],
    desc: '暴走充能速率翻倍，进入超级暴走时回复护盾并狂暴输出',
    bonuses: [
      { energyGain: 0.55, odDmg: 0.28, text: '暴走充能 +55%，暴走期间额外增伤 +28%' },
      { energyGain: 1.15, odDmg: 0.68, text: '暴走充能 +115%，暴走增伤 +68%，开启暴走回盾 25%' },
    ],
  },
  wealth: {
    id: 'wealth', name: '财富枢纽', kind: '职能', color: '#fde047',
    levels: [2, 3],
    desc: '货币战争滚雪球流派：空战击杀掉落额外星币，存款转化为伤害',
    bonuses: [
      { goldChance: 0.22, goldToDmg: 0.007, goldDmgCap: 0.55, text: '击杀 22% 掉星币，每 1 存款 +0.7% 增伤（上限 +55%）' },
      { goldChance: 0.42, goldToDmg: 0.015, goldDmgCap: 1.25, text: '击杀 42% 掉星币，每 1 存款 +1.5% 增伤（上限 +125%）' },
    ],
  },
};

// 18 Authentic Clover Classic Units (1~5 Cost)
const UNITS = [
  {
    id: 'p01', name: '雷霆突击', cost: 1, sprite: 'sp_p01', icon: 'ic_p01',
    synergies: ['federation', 'barrage'], prefRow: 'front',
    atk: 27, hp: 180, rate: 3.85, pattern: 'spread', color: '#a78bfa',
    recGear: ['grav', 'twinclock', 'beam'], altGear: ['fort', 'godslayer', 'volt'],
    skillName: '三向脉冲', skillDesc: '前排领航：高速三向脉冲齐射；前台位置赋能提升 +25% 攻击与 +15% 攻速。',
  },
  {
    id: 'p02', name: '雷霆尖锋', cost: 1, sprite: 'sp_p02', icon: 'ic_p02',
    synergies: ['federation', 'laser'], prefRow: 'front',
    atk: 37, hp: 170, rate: 2.85, pattern: 'laser', color: '#38bdf8',
    recGear: ['godslayer', 'beam', 'grav'], altGear: ['starprism', 'fort', 'volt'],
    skillName: '穿透粒子炮', skillDesc: '发射贯穿全屏高能粒子光柱，轻松洞穿纵列敌机群。',
  },
  {
    id: 'p03', name: '怒火凤凰', cost: 1, sprite: 'sp_p03', icon: 'ic_p03',
    synergies: ['phoenix', 'barrage'], prefRow: 'back',
    atk: 35, hp: 160, rate: 2.85, pattern: 'missile', color: '#fb923c',
    recGear: ['over', 'novacore', 'mint'], altGear: ['bountygun', 'twinclock', 'grav'],
    skillName: '烈焰飞弹', skillDesc: '后台支援：闪现突入战场发射带尾焰烟迹的追踪烈焰飞弹并叠加燃素。',
  },
  {
    id: 'p04', name: '神魔异形', cost: 1, sprite: 'sp_p04', icon: 'ic_p04',
    synergies: ['alien', 'laser'], prefRow: 'front',
    atk: 35, hp: 175, rate: 3.05, pattern: 'crescent', color: '#d946ef',
    recGear: ['starprism', 'beam', 'volt'], altGear: ['godslayer', 'aegiscoil', 'grav'],
    skillName: '贯穿斩波', skillDesc: '发射宽幅月牙贯穿斩击波，高频破甲并触发暴击。',
  },
  {
    id: 'p05', name: '极光幻影', cost: 2, sprite: 'sp_p05', icon: 'ic_p05',
    synergies: ['federation', 'laser'], prefRow: 'back',
    atk: 64, hp: 220, rate: 2.55, pattern: 'beam', color: '#60a5fa',
    recGear: ['godslayer', 'beam', 'novacore'], altGear: ['fort', 'starprism', 'over'],
    skillName: '天基极光炮', skillDesc: '后台支援：折跃登场锁定最高血量目标轰出超宽贯穿极光巨柱！',
  },
  {
    id: 'p06', name: '智慧曙光', cost: 2, sprite: 'sp_p06', icon: 'ic_p06',
    synergies: ['federation', 'wealth'], prefRow: 'back',
    atk: 52, hp: 230, rate: 2.95, pattern: 'spread', color: '#fde047',
    recGear: ['goldcrown', 'mint', 'bountygun'], altGear: ['over', 'twinclock', 'moon'],
    skillName: '曙光吸金阵', skillDesc: '后台支援：散射星光弹幕，大幅扩大磁力吸金范围并额外产出星币！',
  },
  {
    id: 'p08', name: 'X翼冰河', cost: 2, sprite: 'sp_p08', icon: 'ic_p08',
    synergies: ['frost', 'overdrive'], prefRow: 'front',
    atk: 49, hp: 265, rate: 3.2, pattern: 'frost', color: '#67e8f9',
    recGear: ['soul', 'moon', 'aegiscoil'], altGear: ['over', 'fort', 'novacore'],
    skillName: '凝聚态冰刃', skillDesc: '前排领航：齐射菱形寒霜冰晶棱柱减速敌机，加速全队暴走充能。',
  },
  {
    id: 'p07', name: '魔王刀锋', cost: 2, sprite: 'sp_p07', icon: 'ic_p07',
    synergies: ['night', 'overdrive'], prefRow: 'front',
    atk: 50, hp: 235, rate: 3.45, pattern: 'blade', color: '#c084fc',
    recGear: ['novacore', 'over', 'beam'], altGear: ['starprism', 'grav', 'volt'],
    skillName: '暗黑超维刃', skillDesc: '前排领航：发射弧形暗夜月牙刀光，超级暴走期间额外增伤 +35%！',
  },
  {
    id: 'p11', name: '焚天战隼', cost: 3, sprite: 'sp_p11', icon: 'ic_p11',
    synergies: ['phoenix', 'overdrive'], prefRow: 'front',
    atk: 70, hp: 310, rate: 3.65, pattern: 'flame', color: '#f97316',
    recGear: ['novacore', 'over', 'grav'], altGear: ['godslayer', 'beam', 'moon'],
    skillName: '燃素升温炮', skillDesc: '发射烈焰火球+灼烧残影，每发叠2层燃素，叠满5层引爆范围燃爆冲击！',
  },
  {
    id: 'p10', name: '星河守望', cost: 3, sprite: 'sp_p10', icon: 'ic_p10',
    synergies: ['frost', 'wealth'], prefRow: 'back',
    atk: 80, hp: 300, rate: 2.85, pattern: 'prism', color: '#38bdf8',
    recGear: ['goldcrown', 'mint', 'moon'], altGear: ['soul', 'bountygun', 'over'],
    skillName: '时空折跃补给', skillDesc: '后台支援：周期回复护盾、释放冰晶脉冲减速敌弹(-30%)并空投星币！',
  },
  {
    id: 'p12', name: '超验幽灵', cost: 3, sprite: 'sp_p12', icon: 'ic_p12',
    synergies: ['alien', 'barrage'], prefRow: 'back',
    atk: 74, hp: 285, rate: 3.35, pattern: 'ghost', color: '#e879f9',
    recGear: ['starprism', 'volt', 'beam'], altGear: ['twinclock', 'grav', 'bountygun'],
    skillName: '数据流分裂弹', skillDesc: '后台支援：闪现发射命中后二次分裂的追踪数据弹，强化全队暴击。',
  },
  {
    id: 'p13', name: '天穹掠影', cost: 4, sprite: 'sp_p13', icon: 'ic_p13',
    synergies: ['night', 'barrage'], prefRow: 'front',
    atk: 92, hp: 395, rate: 4.15, pattern: 'twin', color: '#b7a7ff',
    recGear: ['twinclock', 'grav', 'volt'], altGear: ['beam', 'bountygun', 'fort'],
    skillName: '双生谐振影', skillDesc: '前排领航：召唤双翼幻影同步倾泻双倍弹幕风暴，火力铺满全屏！',
  },
  {
    id: 'p14', name: '超荷风暴', cost: 4, sprite: 'sp_p14', icon: 'ic_p14',
    synergies: ['alien', 'laser'], prefRow: 'front',
    atk: 108, hp: 405, rate: 3.55, pattern: 'volt', color: '#60a5fa',
    recGear: ['volt', 'starprism', 'beam'], altGear: ['godslayer', 'grav', 'aegiscoil'],
    skillName: '虚电子连锁雷', skillDesc: '发射锯齿高压电弧球，命中后自动跳跃连锁闪电贯穿全场敌机！',
  },
  {
    id: 'm02', name: '自由悍将', cost: 5, sprite: 'sp_m02', icon: 'ic_m02', isMars: true,
    synergies: ['mars', 'federation', 'barrage'], prefRow: 'front',
    atk: 126, hp: 550, rate: 4.55, pattern: 'mars_barrage', color: '#38e0ff',
    recGear: ['grav', 'godslayer', 'twinclock'], altGear: ['beam', 'fort', 'bountygun'],
    skillName: '自由全弹发射', skillDesc: '【传奇战神】前台全弹齐射+带烟迹追踪导弹暴雨，清屏统治力拉满！',
  },
  {
    id: 'm03', name: '暗夜神锋', cost: 5, sprite: 'sp_m03', icon: 'ic_m03', isMars: true,
    synergies: ['mars', 'night', 'laser'], prefRow: 'front',
    atk: 148, hp: 530, rate: 3.85, pattern: 'mars_blade', color: '#c084fc',
    recGear: ['godslayer', 'beam', 'starprism'], altGear: ['volt', 'novacore', 'over'],
    skillName: '超维双刃斩', skillDesc: '【传奇战神】挥出金色巨型双刃月牙剑气，贯穿 BOSS 并斩碎沿途敌弹！',
  },
  {
    id: 'm06', name: '永烬荒炎', cost: 5, sprite: 'sp_m06', icon: 'ic_m06', isMars: true,
    synergies: ['mars', 'phoenix', 'overdrive'], prefRow: 'front',
    atk: 156, hp: 540, rate: 3.75, pattern: 'mars_phoenix', color: '#f97316',
    recGear: ['novacore', 'over', 'grav'], altGear: ['godslayer', 'moon', 'soul'],
    skillName: '永烬天火凤鸣', skillDesc: '【传奇战神】倾泻炽烈天火核球引爆全屏燃爆火海，极速拉满超级暴走！',
  },
  {
    id: 'm04', name: '冰河领主', cost: 5, sprite: 'sp_m04', icon: 'ic_m04', isMars: true,
    synergies: ['mars', 'frost', 'wealth'], prefRow: 'back',
    atk: 165, hp: 520, rate: 3.5, pattern: 'mars_glacier', color: '#38bdf8',
    recGear: ['goldcrown', 'mint', 'bountygun'], altGear: ['over', 'grav', 'moon'],
    skillName: '绝对零度印钞', skillDesc: '【传奇战神】后台闪现引爆全屏冰霜裂纹冻结敌机并空投钻石星币雨！',
  },
  {
    id: 'm08', name: '幻翎千影', cost: 5, sprite: 'sp_m08', icon: 'ic_m08', isMars: true,
    synergies: ['mars', 'night', 'overdrive'], prefRow: 'back',
    atk: 150, hp: 510, rate: 3.65, pattern: 'mars_feather', color: '#f472b6',
    recGear: ['twinclock', 'over', 'novacore'], altGear: ['mint', 'volt', 'starprism'],
    skillName: '千影羽翼共舞', skillDesc: '【传奇战神】全队独立攻速+25%，后台展开全屏粉金羽翼流光狂暴追击！',
  },
];

const UNIT_MAP = Object.fromEntries(UNITS.map((u) => [u.id, u]));

const LEVEL_CAP = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const LEVEL_XP = [0, 2, 2, 4, 6, 10, 16, 24, 36, 48, 999];
const SHOP_ODDS = {
  1: [100, 0, 0, 0, 0],
  2: [85, 15, 0, 0, 0],
  3: [75, 25, 0, 0, 0],
  4: [55, 35, 10, 0, 0],
  5: [38, 35, 21, 6, 0],
  6: [26, 30, 28, 14, 2],
  7: [18, 24, 30, 22, 6],
  8: [13, 18, 25, 29, 15],
  9: [9, 14, 20, 31, 26],
  10: [7, 11, 16, 30, 36],
};

// Base Gear (6) + Advanced Mars Gear (15 dedicated + 1 fallback omni = 16!)
const BASE_ITEMS = {
  atk: { id: 'atk', name: '巡航导弹核', icon: 'eq_atk', tier: 'base', stats: { atkPct: 0.2 }, desc: '攻击力 +20%' },
  spd: { id: 'spd', name: '机关炮模组', icon: 'eq_spd', tier: 'base', stats: { ratePct: 0.2 }, desc: '攻击速度 +20%' },
  def: { id: 'def', name: '金刚合金盾', icon: 'eq_def', tier: 'base', stats: { hpFlat: 200 }, desc: '编队护盾 +200' },
  eng: { id: 'eng', name: '聚能暴走核', icon: 'eq_eng', tier: 'base', stats: { energyPct: 0.35 }, desc: '暴走充能 +35%' },
  crt: { id: 'crt', name: '闪电球线圈', icon: 'eq_crt', tier: 'base', stats: { critRate: 0.2 }, desc: '暴击率 +20%' },
  eco: { id: 'eco', name: '晶矿采集器', icon: 'eq_eco', tier: 'base', stats: { goldDrop: 0.14 }, desc: '击杀额外 +14% 掉星币' },
};

const ADV_ITEMS = {
  grav: {
    id: 'grav', name: '反重力推进器', icon: 'eq_adv_grav', tier: 'adv',
    recipe: ['atk', 'spd'],
    stats: { atkPct: 0.24, ratePct: 0.24, rampRate: 0.025 },
    desc: '攻击+24%，攻速+24%；每次射击叠+2.5%攻速（上限+100%）并按35%转化为攻击%',
  },
  beam: {
    id: 'beam', name: '死光超导主炮', icon: 'eq_adv_beam', tier: 'adv',
    recipe: ['atk', 'crt'],
    stats: { atkPct: 0.38, critRate: 0.28, critDmg: 0.5 },
    desc: '攻击+38%，暴击+28%，暴伤+50%，单点毁灭核爆',
  },
  fort: {
    id: 'fort', name: '强袭重装炮台', icon: 'eq_adv_fort', tier: 'adv',
    recipe: ['atk', 'def'],
    stats: { atkPct: 0.3, hpFlat: 360, extraShot: 1 },
    desc: '攻击+30%，护盾+360，主炮齐射额外 +1 排弹幕',
  },
  over: {
    id: 'over', name: '暴走过载引擎', icon: 'eq_adv_over', tier: 'adv',
    recipe: ['spd', 'eng'],
    stats: { ratePct: 0.32, energyPct: 0.7, odDmg: 0.45 },
    desc: '攻速+32%，暴走充能+70%，超级暴走期间增伤 +45%',
  },
  volt: {
    id: 'volt', name: '风暴连锁电翼', icon: 'eq_adv_volt', tier: 'adv',
    recipe: ['spd', 'crt'],
    stats: { ratePct: 0.3, critRate: 0.26, chainVolt: true },
    desc: '攻速+30%，暴击+26%，暴击触发3目标连锁闪电弹射',
  },
  mint: {
    id: 'mint', name: '星际印钞核心', icon: 'eq_adv_mint', tier: 'adv',
    recipe: ['eng', 'eco'],
    stats: { energyPct: 0.45, goldDrop: 0.3, roundGold: 3 },
    desc: '暴走充能+45%，击杀+30%掉币，每回合结束派息 +3 星币！',
  },
  soul: {
    id: 'soul', name: '绝对壁垒核心', icon: 'eq_adv_soul', tier: 'adv',
    recipe: ['def', 'def'],
    stats: { hpFlat: 660, hpPct: 0.16, shieldRegen: 30, shieldRegenPct: 0.018 },
    desc: '护盾+660与+16%，战斗中每秒修复 30+1.8% 最大护盾，铜墙铁壁！',
  },
  moon: {
    id: 'moon', name: '原力月光护盾', icon: 'eq_adv_moon', tier: 'adv',
    recipe: ['def', 'eng'],
    stats: { hpFlat: 400, hpPct: 0.08, energyPct: 0.5, odShield: 220, odShieldPct: 0.12 },
    desc: '护盾+400与+8%，充能+50%，每次超级暴走立即恢复 220+12% 最大护盾',
  },
  godslayer: {
    id: 'godslayer', name: '弑神重炮', icon: 'eq_adv_beam', tier: 'adv',
    recipe: ['atk', 'atk'],
    stats: { atkPct: 0.58, bossDmg: 0.28 },
    desc: '攻击力+58%，对位面首领与重型敌舰独立增伤 +28%，极致破甲重炮！',
  },
  twinclock: {
    id: 'twinclock', name: '双联超频仪', icon: 'eq_adv_over', tier: 'adv',
    recipe: ['spd', 'spd'],
    stats: { ratePct: 0.58, atkPct: 0.18 },
    desc: '攻速+58%，攻击+18%，让主C与后台支援进入疯狂极速倾泻！',
  },
  starprism: {
    id: 'starprism', name: '星爆棱镜', icon: 'eq_adv_volt', tier: 'adv',
    recipe: ['crt', 'crt'],
    stats: { critRate: 0.48, critDmg: 0.78 },
    desc: '暴击率+48%，暴击伤害+78%（溢出暴击率按1:1.5转为暴伤），毁天灭地！',
  },
  goldcrown: {
    id: 'goldcrown', name: '复利金冠', icon: 'eq_adv_mint', tier: 'adv',
    recipe: ['eco', 'eco'],
    stats: { goldDrop: 0.36, roundGold: 4, goldToDmg: 0.006, goldDmgCap: 0.5 },
    desc: '击杀+36%掉币，每回合派息 +4 星币，每10存款+6%增伤（上限+50%）！',
  },
  bountygun: {
    id: 'bountygun', name: '赏金猎手炮', icon: 'eq_adv_fort', tier: 'adv',
    recipe: ['atk', 'eco'],
    stats: { atkPct: 0.36, goldDrop: 0.28, roundGold: 2 },
    desc: '攻击+36%，击杀+28%掉币，每回合额外赏金 +2 星币，越打越富！',
  },
  novacore: {
    id: 'novacore', name: '超新星爆核', icon: 'eq_adv_grav', tier: 'adv',
    recipe: ['atk', 'eng'],
    stats: { atkPct: 0.34, energyPct: 0.65, odDmg: 0.38 },
    desc: '攻击+34%，暴走充能+65%，超级暴走期间增伤 +38%！',
  },
  aegiscoil: {
    id: 'aegiscoil', name: '雷霆反击壁垒', icon: 'eq_adv_moon', tier: 'adv',
    recipe: ['crt', 'def'],
    stats: { hpFlat: 420, critRate: 0.24, critDmg: 0.38 },
    desc: '护盾+420，暴击+24%，暴伤+38%，攻守兼备的铁血暴击护盾！',
  },
  omni: {
    id: 'omni', name: '超维战神模块', icon: 'eq_adv_omni', tier: 'adv',
    recipe: ['any', 'any'],
    stats: { atkPct: 0.18, ratePct: 0.16, hpFlat: 240, critRate: 0.14, goldDrop: 0.12 },
    desc: '全能泛用装：攻击+18%，攻速+16%，护盾+240，暴击+14%，掉币+12%',
  },
};

const ALL_ITEMS = { ...BASE_ITEMS, ...ADV_ITEMS };

function synthesizeItem(idA, idB) {
  const pair = [idA, idB].sort().join('+');
  for (const adv of Object.values(ADV_ITEMS)) {
    if (adv.id === 'omni') {
      continue;
    }
    const r = [...adv.recipe].sort().join('+');
    if (r === pair) {
      return adv.id;
    }
  }
  return 'omni';
}

function getRecipesForBaseItem(baseId) {
  const list = [];
  for (const otherId of Object.keys(BASE_ITEMS)) {
    const advId = synthesizeItem(baseId, otherId);
    list.push({
      otherId,
      other: BASE_ITEMS[otherId],
      advId,
      adv: ADV_ITEMS[advId],
      isDedicated: advId !== 'omni',
    });
  }
  list.sort((a, b) => (b.isDedicated ? 1 : 0) - (a.isDedicated ? 1 : 0));
  return list;
}

// 5 Curated Strategy Guide Lineups
const GUIDE_COMPS = [
  {
    id: 'guide_fed_grav',
    name: '联邦反重力极速流',
    badge: 'S+ 新手首选 · 赌3★神阵',
    color: '#60a5fa',
    summary: '致敬星铁1费反重力流！低费追3★雷霆突击叠加无限射速，6后台火力全开+自由悍将全屏导弹轰炸。',
    synergies: ['地球联邦(5)', '弹幕风暴(4)', '星海战神(2)'],
    frontUnits: ['p01', 'p02', 'm02', 'p13'],
    backUnits: ['p05', 'p06', 'p12', 'p03', 'm08', 'p10'],
    carries: ['p01', 'm02'],
    gearRecs: [
      { unitId: 'p01', role: '前期主C (追3★)', items: ['grav', 'twinclock', 'beam'] },
      { unitId: 'm02', role: '后期战神主C', items: ['grav', 'godslayer', 'twinclock'] },
      { unitId: 'p06', role: '经济核心辅助', items: ['goldcrown', 'mint'] },
    ],
    tips: '开局直接合成 2★【雷霆突击】并吃下 1-2 爆金福利关大笔星币，在 Lv.4~Lv.5 顺手追 3★ 配【反重力推进器+双联超频仪】；中后期借高额被动经验轻松冲 Lv.9~10 满编 6 后台！',
  },
  {
    id: 'guide_phoenix_od',
    name: '永烬凤凰暴走燃爆流',
    badge: 'S 爆发清屏 · 暴走连爆',
    color: '#fb7185',
    summary: '高频叠加燃素引爆大范围燃爆冲击波，配合超新星爆核与6后台支援瞬间进入超级暴走火海清屏！',
    synergies: ['燃爆凤凰(3)', '暴走核心(4)', '星海战神(3)'],
    frontUnits: ['p11', 'm06', 'p07', 'p08'],
    backUnits: ['p03', 'm08', 'm04', 'p10', 'p12', 'p05'],
    carries: ['p11', 'm06'],
    gearRecs: [
      { unitId: 'm06', role: '终极战神主C', items: ['novacore', 'over', 'grav'] },
      { unitId: 'p11', role: '中期燃爆核', items: ['novacore', 'over', 'godslayer'] },
      { unitId: 'p03', role: '后台挂火辅', items: ['mint', 'bountygun'] },
    ],
    tips: '前期用【怒火凤凰+X翼冰河+魔王刀锋】过渡，中期拿到【焚天战隼】立刻发力；5费【永烬荒炎+幻翎千影+冰河领主】三战神齐聚开局即刻超级暴走！',
  },
  {
    id: 'guide_night_blade',
    name: '暗夜超维双刃清弹流',
    badge: 'S+ 高段位A8冲榜',
    color: '#c084fc',
    summary: '4暗夜超维让6后台支援高频闪现秀大招！金色双刃月牙斩碎敌方满屏弹幕，高段位A8冲榜必学。',
    synergies: ['暗夜超维(4)', '星海战神(3)', '暴走核心(2)'],
    frontUnits: ['m03', 'p13', 'p07', 'p04'],
    backUnits: ['m08', 'p12', 'p05', 'p10', 'm04', 'p06'],
    carries: ['m03', 'p13'],
    gearRecs: [
      { unitId: 'm03', role: '核心斩弹战神', items: ['godslayer', 'beam', 'starprism'] },
      { unitId: 'p13', role: '双生弹幕副C', items: ['twinclock', 'grav', 'volt'] },
      { unitId: 'm08', role: '后台全队提速', items: ['twinclock', 'over'] },
    ],
    tips: '4暗夜超维把后台支援冷却压到极致，6架后台支援机轮番折跃进场轰炸；1-4/2-4 遭遇关量力冲击高危拿进阶神装，速冲 Lv.8~Lv.9 搜【暗夜神锋+幻翎千影】！',
  },
  {
    id: 'guide_frost_wealth',
    name: '冰河印钞大亨滚雪球',
    badge: 'A+ 经济碾压 · 越富越强',
    color: '#38bdf8',
    summary: '3财富枢纽+复利金冠把存款星币转化为全队巨额增伤！搭配每面第2关爆金福利，轻松攒百币拉满10人口！',
    synergies: ['绝对零度(3)', '财富枢纽(3)', '地球联邦(5)'],
    frontUnits: ['p08', 'p01', 'p02', 'm02'],
    backUnits: ['m04', 'p10', 'p06', 'p05', 'm08', 'p03'],
    carries: ['m04', 'p08'],
    gearRecs: [
      { unitId: 'm04', role: '冰河印钞战神', items: ['goldcrown', 'mint', 'bountygun'] },
      { unitId: 'p08', role: '前排冰盾主坦', items: ['soul', 'moon', 'aegiscoil'] },
      { unitId: 'p10', role: '后台回盾产币', items: ['goldcrown', 'mint'] },
    ],
    tips: '利用每阶段第 2 关爆金福利与【智慧曙光+星河守望】疯狂印钞，合成【复利金冠+星际印钞核心】攒够 80+ 星币享受全队翻倍增伤，后期直接拉 Lv.10 追 3★ 传奇战神！',
  },
  {
    id: 'guide_alien_volt',
    name: '异种链雷贯通激光流',
    badge: 'S 暴击融化BOSS',
    color: '#a78bfa',
    summary: '星盟异种+星爆棱镜超高暴击暴伤 + 4穿透激光专克多管血 BOSS，6后台炮火齐鸣瞬间蒸发全场。',
    synergies: ['星盟异种(3)', '穿透激光(4)', '星海战神(2)'],
    frontUnits: ['p14', 'p04', 'p02', 'm03'],
    backUnits: ['p05', 'p12', 'p06', 'p10', 'm08', 'p03'],
    carries: ['p14', 'p05'],
    gearRecs: [
      { unitId: 'p14', role: '连锁雷电主C', items: ['volt', 'starprism', 'beam'] },
      { unitId: 'p05', role: '后台天基激光', items: ['godslayer', 'beam', 'starprism'] },
      { unitId: 'p12', role: '数据分裂增爆', items: ['starprism', 'volt'] },
    ],
    tips: '利用【神魔异形+雷霆尖锋+极光幻影】前期稳血，4费【超荷风暴】佩戴【风暴连锁电翼+星爆棱镜】后暴击连锁雷弹射全场，专杀高危遭遇与三大位面首领！',
  },
];

// 7 Investment Environments (chosen at run start)
const ENVIRONMENTS = [
  {
    id: 'bull_market', name: '星际大牛市', icon: '📈', color: '#ffe08a',
    desc: '最大存钱利息上限提升至 +8 星币（80星币吃满），开局额外赠送 6 星币！',
    effect: { maxInterest: 8, startGold: 6 },
  },
  {
    id: 'arms_rush', name: '军备狂潮', icon: '⚡', color: '#60a5fa',
    desc: '每回合获得 2 次免费刷新商店机会，且开局额外赠送 1 件简易装备。',
    effect: { freeRerollsPerRound: 2, startItems: 1 },
  },
  {
    id: 'crystal_rain', name: '水晶陨石雨', icon: '💎', color: '#38bdf8',
    desc: '空战中敌机掉落黄金星币与武器升级球的概率翻倍！',
    effect: { lootMult: 2.0 },
  },
  {
    id: 'mars_era', name: '战神降临纪元', icon: '👑', color: '#f472b6',
    desc: '商店高费与 5 费战神刷新大幅提前，Lv.5 即可刷出传奇战神，高费概率全面提升！',
    effect: { highTierBoost: true },
  },
  {
    id: 'overdrive_zone', name: '超载引力带', icon: '🔥', color: '#f97316',
    desc: '全队暴走充能速度 +60%，每次战斗额外获得 +1 枚终极雷霆爆弹！',
    effect: { energyMult: 1.6, extraBomb: 1 },
  },
  {
    id: 'fortress_fund', name: '联邦军工基金', icon: '🛡️', color: '#45d483',
    desc: '指挥官初始生命 +25，编队护盾 +25%，每次连胜额外 +2 星币！',
    effect: { startHp: 25, shieldMult: 1.25, winStreakGold: 2 },
  },
  {
    id: 'high_roller', name: '星海豪赌客', icon: '🎲', color: '#f472b6',
    desc: '【赌狗狂喜】商店刷新永久降为 1 星币、每回合 +1 免费刷、开局 +8 币（利息上限降为 +3）！',
    effect: { rerollCostOverride: 1, freeRerollsPerRound: 1, startGold: 8, maxInterest: 3 },
  },
];

// 19 Investment Strategies (15 Classic + 4 Rule-Changing Gambling / Comeback Protocols!)
const STRATEGIES = [
  { id: 'compound_king', name: '复利之王', tier: 'gold', desc: '立即获得 14 星币，且最大利息上限 +3！', apply: (g) => { g.gold += 14; g.maxInterest += 3; } },
  { id: 'free_roll_pass', name: '无限黑市券', tier: 'silver', desc: '立即获得 5 次免费刷新，且后续每回合 +1 次免费刷新。', apply: (g) => { g.freeRerolls += 5; g.freeRerollsPerRound += 1; } },
  {
    id: 'fast_level',
    name: '跃迁扩编协议',
    tier: 'gold',
    desc: '编队等级立即 +1（保留当前已累积经验并提升人口上限），并获得 6 星币！（满级 Lv.10 自动改为补偿 +20 星币 + 3 次免费刷新）',
    apply: (g) => {
      if (g.level >= 10) {
        g.gold += 20;
        g.freeRerolls += 3;
        return '已达满级 Lv.10，自动改为补偿 +20 星币 + 3 次免费刷新！';
      }
      g.gainXp(0, true);
      g.gold += 6;
      return `编队直升 Lv.${g.level}（人口上限 ${g.getMaxDeploy()}，原有经验已完整保留），并获得 +6 星币！`;
    },
  },
  { id: 'mars_airdrop', name: '战神紧急空投', tier: 'prismatic', desc: '立即空投 1 架随机 5 费传奇战神 + 1 件进阶战神装备！', apply: (g) => { g.grantRandomMars(); g.grantRandomAdvItem(); } },
  { id: 'gear_foundry', name: '雷霆军工坊', tier: 'gold', desc: '立即获得 3 件随机简易装备，快速锻造战神进阶神装！', apply: (g) => { g.grantRandomBaseItem(); g.grantRandomBaseItem(); g.grantRandomBaseItem(); } },
  { id: 'super_overdrive', name: '永恒暴走芯片', tier: 'prismatic', desc: '全队伤害 +28%，超级暴走持续时间延长 50%！', apply: (g) => { g.globalBuffs.dmg += 0.28; g.globalBuffs.odDur += 0.5; } },
  { id: 'emergency_heal', name: '星港紧急维修', tier: 'silver', desc: '立即恢复 35 点指挥官生命，编队护盾上限 +30%！', apply: (g) => { g.cmdHp = Math.min(g.maxCmdHp, g.cmdHp + 35); g.globalBuffs.shield += 0.3; } },
  { id: 'glass_cannon', name: '零和风险投资', tier: 'prismatic', desc: '全队伤害 +45%，攻速 +25%，每次胜利额外掠夺 +4 星币，但编队护盾 -18%！', apply: (g) => { g.globalBuffs.dmg += 0.45; g.globalBuffs.rate += 0.25; g.globalBuffs.winGold += 4; g.globalBuffs.shield -= 0.18; } },
  { id: 'backline_amp', name: '僚机协同矩阵', tier: 'gold', desc: '后台支援机位输出与频率 +50%，并立即赠送 8 星币。', apply: (g) => { g.globalBuffs.backAmp += 0.5; g.gold += 8; } },
  { id: 'frontline_ace', name: '王牌领航赋能', tier: 'gold', desc: '前台领航战机获得双倍位置赋能效果，护盾 +35%！', apply: (g) => { g.globalBuffs.frontAmp += 0.35; g.globalBuffs.shield += 0.35; } },
  { id: 'star_dup', name: '量子升星复制器', tier: 'prismatic', desc: '优先复制即将升星（2/3或8/9）或最高星/最高费的未满星战机（全员满 3★ 自动补偿 +18 星币！）', apply: (g) => g.duplicateBestUnit() },
  { id: 'crit_storm', name: '超维暴击协议', tier: 'silver', desc: '全队暴击率 +25%，暴击伤害 +45%！', apply: (g) => { g.globalBuffs.critRate += 0.25; g.globalBuffs.critDmg += 0.45; } },
  { id: 'bomb_stockpile', name: '终极兵器弹药库', tier: 'silver', desc: '每场空战额外携带 +1 枚终极雷霆爆弹，且爆弹伤害翻倍！', apply: (g) => { g.globalBuffs.extraBomb += 1; g.globalBuffs.bombDmg += 1.0; } },
  { id: 'tax_rebate', name: '星际退税法案', tier: 'silver', desc: '立即获得 10 星币；每次购买经验返还 1 星币。', apply: (g) => { g.gold += 10; g.globalBuffs.xpRebate += 1; } },
  { id: 'crystal_magnet', name: '全屏超导磁铁', tier: 'silver', desc: '战斗中自动吸附全屏水晶与道具，击杀额外 +15% 掉币！', apply: (g) => { g.globalBuffs.fullMagnet = true; g.globalBuffs.goldDrop += 0.15; } },
  // 4 NEW Rule-Changing High-Excitement Gambling / Comeback Strategies!
  {
    id: 'last_stand',
    name: '背水一战',
    tier: 'prismatic',
    desc: '【豪赌翻盘】扣除 30 指挥官生命（保底留 1 血），立刻空投 1 架随机 5 费传奇战神 + 22 星币；生命 ≤ 40 时全队独立增伤 +35%！',
    apply: (g) => {
      const paid = Math.max(0, Math.min(30, g.cmdHp - 1));
      g.cmdHp = Math.max(1, g.cmdHp - 30);
      g.gold += 22;
      g.totalGoldEarned += 22;
      g.globalBuffs.lastStand = true;
      g.grantRandomMars();
      return `以 -${paid} HP 血祭换得 5 费战神 + 22 星币！生命 ≤40 激活 +35% 狂怒增伤！`;
    },
  },
  {
    id: 'goblin_vault',
    name: '连败地精宝箱',
    tier: 'gold',
    desc: '【收菜流】立即获 +10 星币；此后每次战败额外开启地精宝箱（+6 星币 + 1 件简易装备），且连败补贴翻倍！',
    apply: (g) => {
      g.gold += 10;
      g.totalGoldEarned += 10;
      g.globalBuffs.goblinVault = true;
      return '获得 +10 星币！此后每次战败都将爆出地精宝箱（+6 币 + 1 散件）且连败补贴翻倍！';
    },
  },
  {
    id: 'all_in_gamble',
    name: '孤注一掷',
    tier: 'prismatic',
    desc: '【彻底梭哈】全队伤害 +38%、暴击 +22%，商店刷新永久降为 1 星币；但本局不再获得存款利息（每回合拉满爽 D）！',
    apply: (g) => {
      g.globalBuffs.dmg += 0.38;
      g.globalBuffs.critRate += 0.22;
      g.globalBuffs.noInterest = true;
      g.globalBuffs.rerollCost1 = true;
      g.freeRerolls += 3;
      return '刷店永久降至 1 星币且全队大幅强化！告别存钱，每回合拉满梭哈追三！';
    },
  },
  {
    id: 'low_cost_overclock',
    name: '低费超限协议',
    tier: 'gold',
    desc: '【赌狗追三】所有 1~2 费 3★ 战机获得额外 +45% 增伤与 +30% 攻速，并立即获得 8 星币 + 6 次免费刷新！',
    apply: (g) => {
      g.globalBuffs.lowCostOverclock = true;
      g.gold += 8;
      g.totalGoldEarned += 8;
      g.freeRerolls += 6;
      return '1~2 费 3★ 战神化已激活（+45%增伤/+30%攻速），附赠 +8 币与 6 次免费刷新！';
    },
  },
];

// Encounter Special Affixes (adds tension & tactical variety to Encounter nodes!)
const ENCOUNTER_AFFIXES = [
  { id: 'fast_bullets', icon: '🔥', name: '狂暴推进', desc: '敌方弹幕飞行速度 +16%，但击杀额外 +15% 掉币', bulletSpdMult: 1.16, hpMult: 1.0, fireRateMult: 1.0, goldBonus: 0.15 },
  { id: 'nano_armor', icon: '🛡️', name: '纳米装甲', desc: '敌舰护甲增厚 +15% 血量，击破必多掉暴走能量球', bulletSpdMult: 1.0, hpMult: 1.15, fireRateMult: 1.0, energyBonus: true },
  { id: 'rapid_salvo', icon: '⚡', name: '电磁过载', desc: '敌舰齐射频率 +14%，适合王牌手操疯狂擦弹充能！', bulletSpdMult: 1.0, hpMult: 1.0, fireRateMult: 1.14, goldBonus: 0.1 },
  { id: 'golden_bounty', icon: '💎', name: '黄金赏金舰', desc: '全员携带双倍赏金矿舱，空战击杀星币爆率翻倍！', bulletSpdMult: 1.05, hpMult: 1.08, fireRateMult: 1.04, doubleCoin: true },
];

function buildEncounterTierDesc(tier) {
  const rewards = [];
  if (tier.bonusGold > 0) { rewards.push(`+${tier.bonusGold} 星币`); }
  if (tier.rewardBase > 0) { rewards.push(`${tier.rewardBase} 件简易装备`); }
  if (tier.rewardAdv > 0) { rewards.push(`${tier.rewardAdv} 件战神进阶装`); }
  if (tier.rewardUnitCost > 0) {
    rewards.push(tier.rewardUnitCost >= 4 ? `1 架 ${tier.rewardUnitCost}~5 费高费/传奇战机` : `1 架 ${tier.rewardUnitCost}~${Math.min(4, tier.rewardUnitCost + 1)} 费战机`);
  }
  const rewardStr = rewards.join(' + ');
  const hpTxt = `×${Number(tier.hpMult).toFixed(2)}`;
  const dmgTxt = `×${Number(tier.dmgMult).toFixed(2)}`;
  if (tier.id === 'low') {
    return `敌舰血量 ${hpTxt} / 火力 ${dmgTxt}。适合过渡稳血，胜利稳拿 ${rewardStr}。`;
  }
  if (tier.id === 'mid') {
    return `敌舰血量 ${hpTxt} / 火力 ${dmgTxt}。击败赏金舰队可赢取 ${rewardStr}！`;
  }
  return `敌舰血量 ${hpTxt} / 火力 ${dmgTxt}！战败扣血 ×${Number(tier.cmdLossMult).toFixed(2)}；若成功击溃直接爆出 ${rewardStr}！`;
}

const ENCOUNTER_TIERS = [
  {
    id: 'low',
    name: '低危稳健遭遇',
    stars: '★★☆',
    badge: '风险低 · 稳拿收益',
    tierClass: 'tier-silver',
    color: '#93c5fd',
    hpMult: 0.92,
    dmgMult: 0.9,
    cmdLossMult: 0.75,
    bonusGold: 6,
    rewardBase: 1,
    rewardAdv: 0,
    rewardUnitCost: 0,
    desc: '',
  },
  {
    id: 'mid',
    name: '中危悬赏遭遇',
    stars: '★★★☆',
    badge: '风险适中 · 双倍军工',
    tierClass: 'tier-gold',
    color: '#ffe08a',
    hpMult: 1.24,
    dmgMult: 1.14,
    cmdLossMult: 1.0,
    bonusGold: 12,
    rewardBase: 2,
    rewardAdv: 0,
    rewardUnitCost: 2,
    desc: '',
  },
  {
    id: 'high',
    name: '高危极限遭遇',
    stars: '★★★★★',
    badge: '极高风险 · 战神大奖',
    tierClass: 'tier-prismatic',
    color: '#f472b6',
    hpMult: 1.62,
    dmgMult: 1.35,
    cmdLossMult: 1.3,
    bonusGold: 18,
    rewardBase: 0,
    rewardAdv: 1,
    rewardUnitCost: 4,
    desc: '',
  },
];
ENCOUNTER_TIERS.forEach((t) => { t.desc = buildEncounterTierDesc(t); });

// Supply Bundle Generator (1-3 / 2-3 / 3-3 high-density airdrop packs!)
function generateSupplyBundles(plane, isPreBoss, excludedDefIds = null) {
  const randPick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const baseKeys = Object.keys(BASE_ITEMS);
  const advKeys = Object.keys(ADV_ITEMS).filter((k) => k !== 'omni');
  const isExcluded = (id) => Boolean(excludedDefIds && excludedDefIds.has(id));

  const pickFromIds = (ids) => {
    const avail = ids.filter((id) => !isExcluded(id));
    return randPick(avail.length > 0 ? avail : ids);
  };
  const unitsByCost = (minC, maxC) => UNITS.filter((u) => u.cost >= minC && u.cost <= maxC);
  const pickUnitId = (minC, maxC) => {
    const pool = unitsByCost(minC, maxC);
    const avail = pool.filter((u) => !isExcluded(u.id));
    return randPick(avail.length > 0 ? avail : pool).id;
  };

  if (plane === 1) {
    // 1-3 Mid-Plane 1 Power Spike Supply Pack
    return [
      {
        id: 'sup_p1_front',
        name: '前线火力军需包',
        tier: 'gold',
        tag: '2~3费双机 + 核心散件×2',
        units: [pickUnitId(2, 2), pickUnitId(3, 3)],
        items: ['atk', randPick(['spd', 'crt'])],
        gold: 6,
        freeRolls: 2,
        desc: '直接提速前中排核心战力，附带双进攻散件落地直合进阶神装！',
      },
      {
        id: 'sup_p1_econ',
        name: '星海财团暴富包',
        tier: 'silver',
        tag: '经济战机 + 14星币 + 3免费刷',
        units: [pickFromIds(['p06', 'p10'])],
        items: ['eco', randPick(['eng', 'atk'])],
        gold: 14,
        freeRolls: 3,
        desc: '滚雪球大亨最爱！直接带走经济核心战机 + 14 星币吃满高额利息！',
      },
      {
        id: 'sup_p1_proto',
        name: '高阶原型空投包',
        tier: 'prismatic',
        tag: '4费紫卡 + 成品进阶装',
        units: [pickUnitId(4, 4)],
        items: [randPick(['grav', 'beam', 'godslayer', 'twinclock', 'novacore'])],
        gold: 5,
        freeRolls: 1,
        desc: '提前空投 4 费王牌（天穹掠影/超荷风暴）+ 成品战神进阶神装瞬间锁血！',
      },
    ];
  }

  if (plane === 2) {
    // 2-3 Plane 2 Spike Supply Pack
    return [
      {
        id: 'sup_p2_mars',
        name: '传奇战神先遣包',
        tier: 'prismatic',
        tag: '5费战神 + 战神进阶装',
        units: [pickUnitId(5, 5)],
        items: [randPick(advKeys)],
        gold: 8,
        freeRolls: 2,
        desc: '提前迎请 1 架 5 费传奇雷霆战神 + 1 件战神进阶神装，横扫位面Ⅱ！',
      },
      {
        id: 'sup_p2_forge',
        name: '军工豪华锻造包',
        tier: 'gold',
        tag: '4费双机 + 进阶装 + 散件',
        units: [pickUnitId(4, 4), pickUnitId(3, 4)],
        items: [randPick(advKeys), randPick(baseKeys)],
        gold: 10,
        freeRolls: 2,
        desc: '双高费主力配成品进阶神装 + 10 星币，装备党一步到位！',
      },
      {
        id: 'sup_p2_fleet',
        name: '满编财团运营包',
        tier: 'silver',
        tag: '高费双机 + 20星币 + 4免费刷',
        units: [pickUnitId(3, 4), pickUnitId(3, 4)],
        items: [randPick(['eco', 'eng']), randPick(['atk', 'spd'])],
        gold: 20,
        freeRolls: 4,
        desc: '超级运营礼包！大笔星币直接助你冲刺 Lv.9~Lv.10 满编 10 人口舰队！',
      },
    ];
  }

  // 3-3 Endgame Mega Supply Pack!
  return [
    {
      id: 'sup_p3_mars2',
      name: '终极战神决战包',
      tier: 'prismatic',
      tag: '5费战神×2 + 进阶神装',
      units: [pickUnitId(5, 5), pickUnitId(5, 5)],
      items: [randPick(advKeys)],
      gold: 10,
      freeRolls: 2,
      desc: '顶级终局空投！直接交付双 5 费传奇战神冲刺 2★/3★ 决战摩根虚空主宰！',
    },
    {
      id: 'sup_p3_armory',
      name: '神装满配军械包',
      tier: 'gold',
      tag: '5费战神 + 双战神进阶装',
      units: [pickUnitId(5, 5)],
      items: [randPick(['godslayer', 'grav', 'beam', 'starprism']), randPick(['twinclock', 'novacore', 'soul', 'goldcrown'])],
      gold: 8,
      freeRolls: 2,
      desc: '瞬间拉满核心主C！一次性交付 2 件顶级成品神装 + 1 架传奇战神！',
    },
    {
      id: 'sup_p3_tycoon',
      name: '造物主金库梭哈包',
      tier: 'gold',
      tag: '5费战神 + 28星币 + 6免费刷',
      units: [pickUnitId(5, 5)],
      items: [randPick(advKeys)],
      gold: 28,
      freeRolls: 6,
      desc: '终极追三狂欢！28 星币 + 6 次免费刷新 + 传奇战神 + 进阶神装！',
    },
  ];
}

// Golden 18 Stages across 3 Planes (3 × 6 high-density exhilarating stages: 10~14 min/run!)
const STAGES = [
  // ==================== PLANE 1: 霓虹轨道都市 (1-1 ~ 1-6) ====================
  {
    id: '1-1', plane: 1, step: 1, planeName: '位面Ⅰ · 霓虹轨道都市', bg: 'bg_1',
    name: '轨道前哨巡逻', type: 'normal', duration: 18, baseGold: 6,
    enemies: [
      { sprite: 'en_01', name: '星盟巡航机', count: 6, hp: 410, dmg: 10, fireRate: 0.6, pattern: 'aim', score: 60 },
      { sprite: 'en_05', name: '蓝翼护卫舰', count: 2, hp: 880, dmg: 13, fireRate: 0.55, pattern: 'fan3', score: 120 },
    ],
    rewardItem: 'base', affix: '合出 2★ 雷霆突击，首战火力压制爽赢！',
  },
  {
    id: '1-2', plane: 1, step: 2, planeName: '位面Ⅰ · 霓虹轨道都市', bg: 'bg_1',
    name: '🎁 爆金福利 · 黄金宝库舰队', type: 'reward', duration: 17, baseGold: 5,
    enemies: [
      { sprite: 'en_01', name: '水晶运钞机', count: 7, hp: 420, dmg: 5, fireRate: 0.25, pattern: 'aim', score: 90, lootPinata: true },
      { sprite: 'en_05', name: '黄金宝库舰', count: 2, hp: 1150, dmg: 7, fireRate: 0.3, pattern: 'fan3', score: 180, lootPinata: true },
    ],
    rewardItem: 'base', triggerStrategy: true, affix: '🎁 击爆金库狂喷 20+ 星币雨 + 必爆超级暴走 + 选核心策略！',
  },
  {
    id: '1-3', plane: 1, step: 3, planeName: '位面Ⅰ · 霓虹轨道都市', bg: 'bg_1',
    name: '📦 空投补给 · 轨道军需三选一', type: 'supply', isPreBoss: false, duration: 0, baseGold: 7,
    enemies: [], rewardItem: 'none', affix: '📦 战机+装备打包三选一，免费领取并推进波次！',
  },
  {
    id: '1-4', plane: 1, step: 4, planeName: '位面Ⅰ · 霓虹轨道都市', bg: 'bg_1',
    name: '⚔️ 高危遭遇 · 轨道赏金猎人', type: 'encounter', duration: 22, baseGold: 7,
    enemies: [
      { sprite: 'en_05', name: '赏金重装舰', count: 5, hp: 2250, dmg: 18, fireRate: 0.78, pattern: 'fan3', score: 190 },
      { sprite: 'en_08', name: '赏金突击首领', count: 2, hp: 4400, dmg: 22, fireRate: 0.84, pattern: 'fan5', score: 310 },
    ],
    rewardItem: 'none', affix: '⚔️ 自选三档悬赏（含敌方特殊词条），高危赢战神进阶装！',
  },
  {
    id: '1-5', plane: 1, step: 5, planeName: '位面Ⅰ · 霓虹轨道都市', bg: 'bg_1',
    name: '精英拦截 · 天枢重装编队', type: 'normal', duration: 22, baseGold: 8,
    enemies: [
      { sprite: 'en_05', name: '天枢近卫机', count: 7, hp: 2350, dmg: 18, fireRate: 0.8, pattern: 'aim', score: 150 },
      { sprite: 'en_09', name: '轨道猎杀舰', count: 3, hp: 5200, dmg: 22, fireRate: 0.84, pattern: 'ring', score: 300 },
    ],
    rewardItem: 'base', affix: '首领前哨精英战：俯冲编队 + 环状火网',
  },
  {
    id: '1-6', plane: 1, step: 6, planeName: '位面Ⅰ · 霓虹轨道都市', bg: 'bg_1',
    name: '👑 位面首领 · 铁壁巡航母舰', type: 'boss', duration: 30, baseGold: 11,
    boss: { sprite: 'en_09', name: '铁壁巡航母舰', hp: 46000, dmg: 23, fireRate: 1.08, patterns: ['fan5', 'ring', 'laserSweep', 'aimBurst'], score: 700 },
    enemies: [
      { sprite: 'en_01', name: '护航机', count: 5, hp: 3100, dmg: 16, fireRate: 0.7, pattern: 'aim', score: 90 },
    ],
    rewardItem: 'adv', affix: '👑 位面Ⅰ决战：横向激光扫射 + 环形光弹，必爆进阶神装！',
  },

  // ==================== PLANE 2: 暗物质黑洞带 (2-1 ~ 2-6) ====================
  {
    id: '2-1', plane: 2, step: 1, planeName: '位面Ⅱ · 暗物质黑洞带', bg: 'bg_2',
    name: '视界边缘突围', type: 'normal', duration: 21, baseGold: 9,
    enemies: [
      { sprite: 'en_05', name: '暗影护卫舰', count: 6, hp: 4600, dmg: 24, fireRate: 0.84, pattern: 'fan3', score: 160 },
      { sprite: 'en_08', name: '暗金撕裂舰', count: 3, hp: 7800, dmg: 28, fireRate: 0.88, pattern: 'spiral', score: 260 },
    ],
    rewardItem: 'base', affix: '交叉冲锋 + 螺旋暗能弹幕',
  },
  {
    id: '2-2', plane: 2, step: 2, planeName: '位面Ⅱ · 暗物质黑洞带', bg: 'bg_2',
    name: '🎁 爆金福利 · 黑洞财宝舰队', type: 'reward', duration: 18, baseGold: 9,
    enemies: [
      { sprite: 'en_05', name: '引力采矿船', count: 7, hp: 3600, dmg: 9, fireRate: 0.32, pattern: 'aim', score: 160, lootPinata: true },
      { sprite: 'en_08', name: '黑洞宝藏舰', count: 3, hp: 7800, dmg: 11, fireRate: 0.36, pattern: 'ring', score: 320, lootPinata: true },
    ],
    rewardItem: 'base2', triggerStrategy: true, affix: '🎁 狂爆星币雨 + 双散件 + 解锁【📊 第二轮投资策略三选一】！',
  },
  {
    id: '2-3', plane: 2, step: 3, planeName: '位面Ⅱ · 暗物质黑洞带', bg: 'bg_2',
    name: '📦 空投补给 · 跃迁王牌军需', type: 'supply', isPreBoss: false, duration: 0, baseGold: 10,
    enemies: [], rewardItem: 'none', affix: '📦 5费战神先遣 / 双高费神装 / 20星币运营包三选一！',
  },
  {
    id: '2-4', plane: 2, step: 4, planeName: '位面Ⅱ · 暗物质黑洞带', bg: 'bg_2',
    name: '⚔️ 高危遭遇 · 暗金赏金猎杀', type: 'encounter', duration: 23, baseGold: 10,
    enemies: [
      { sprite: 'en_08', name: '赏金撕裂舰', count: 5, hp: 14500, dmg: 30, fireRate: 0.92, pattern: 'fan5', score: 310 },
      { sprite: 'en_09', name: '深空猎杀旗舰', count: 3, hp: 22500, dmg: 34, fireRate: 0.96, pattern: 'ring', score: 440 },
    ],
    rewardItem: 'none', affix: '⚔️ 特殊词条高阶悬赏，冲击高危赢战神进阶装！',
  },
  {
    id: '2-5', plane: 2, step: 5, planeName: '位面Ⅱ · 暗物质黑洞带', bg: 'bg_2',
    name: '精英死战 · 奇点重巡舰队', type: 'normal', duration: 23, baseGold: 11,
    enemies: [
      { sprite: 'en_08', name: '奇点卫士', count: 6, hp: 18000, dmg: 32, fireRate: 0.94, pattern: 'spiral', score: 340 },
      { sprite: 'en_10', name: '暗金执行母舰', count: 2, hp: 36000, dmg: 36, fireRate: 0.98, pattern: 'ring', score: 580 },
    ],
    rewardItem: 'adv', affix: '强敌精英战：通关必爆 1 件成品战神进阶神装！',
  },
  {
    id: '2-6', plane: 2, step: 6, planeName: '位面Ⅱ · 暗物质黑洞带', bg: 'bg_2',
    name: '👑 位面首领 · 暗金撕裂霸主', type: 'boss', duration: 34, baseGold: 14,
    boss: { sprite: 'en_08', name: '暗金撕裂霸主', hp: 245000, dmg: 35, fireRate: 1.24, patterns: ['spiral', 'laserSweep', 'fan5', 'ring'], score: 1500 },
    enemies: [
      { sprite: 'en_05', name: '黑洞近卫', count: 6, hp: 14000, dmg: 26, fireRate: 0.84, pattern: 'fan3', score: 180 },
    ],
    rewardItem: 'adv', affix: '👑 位面Ⅱ决战（双管血）：横向扫射激光 + 黄金螺旋弹！',
  },

  // ==================== PLANE 3: 绯红摩根星域 (3-1 ~ 3-6) ====================
  {
    id: '3-1', plane: 3, step: 1, planeName: '位面Ⅲ · 绯红摩根星域', bg: 'bg_3',
    name: '猩红前哨强攻', type: 'normal', duration: 22, baseGold: 12,
    enemies: [
      { sprite: 'en_08', name: '猩红突击舰', count: 6, hp: 18500, dmg: 36, fireRate: 0.96, pattern: 'fan5', score: 340 },
      { sprite: 'en_09', name: '猩红重巡舰', count: 4, hp: 25500, dmg: 40, fireRate: 1.0, pattern: 'ring', score: 440 },
    ],
    rewardItem: 'base', affix: '猩红高密度交叉矩阵',
  },
  {
    id: '3-2', plane: 3, step: 2, planeName: '位面Ⅲ · 绯红摩根星域', bg: 'bg_3',
    name: '🎁 爆金福利 · 摩根皇家财库', type: 'reward', duration: 18, baseGold: 13,
    enemies: [
      { sprite: 'en_08', name: '皇家金矿船', count: 7, hp: 15500, dmg: 12, fireRate: 0.36, pattern: 'aim', score: 260, lootPinata: true },
      { sprite: 'en_10', name: '造物主金库舰', count: 3, hp: 34000, dmg: 15, fireRate: 0.42, pattern: 'spiral', score: 660, lootPinata: true },
    ],
    rewardItem: 'adv', triggerStrategy: true, affix: '🎁 终局福利关：超级金币雨 + 成品神装 +【📊 终极策略三选一】！',
  },
  {
    id: '3-3', plane: 3, step: 3, planeName: '位面Ⅲ · 绯红摩根星域', bg: 'bg_3',
    name: '📦 终极补给 · 造物主军火库', type: 'supply', isPreBoss: true, duration: 0, baseGold: 13,
    enemies: [], rewardItem: 'none', affix: '📦 双5费战神 / 双顶级神装 / 28星币梭哈包终极三选一！',
  },
  {
    id: '3-4', plane: 3, step: 4, planeName: '位面Ⅲ · 绯红摩根星域', bg: 'bg_3',
    name: '⚔️ 高危遭遇 · 终焉深渊试炼', type: 'encounter', duration: 24, baseGold: 13,
    enemies: [
      { sprite: 'en_09', name: '深渊毁灭舰', count: 6, hp: 31000, dmg: 44, fireRate: 1.06, pattern: 'spiral', score: 560 },
      { sprite: 'en_10', name: '虚空审判舰', count: 3, hp: 52000, dmg: 48, fireRate: 1.1, pattern: 'ring', score: 840 },
    ],
    rewardItem: 'none', affix: '⚔️ 终极BOSS前最后一次豪赌悬赏遭遇，冲击满星战神！',
  },
  {
    id: '3-5', plane: 3, step: 5, planeName: '位面Ⅲ · 绯红摩根星域', bg: 'bg_3',
    name: '精英决战 · 暗黑意识体禁卫', type: 'normal', duration: 24, baseGold: 14,
    enemies: [
      { sprite: 'en_09', name: '意识体分舰', count: 7, hp: 31000, dmg: 44, fireRate: 1.08, pattern: 'fan5', score: 560 },
      { sprite: 'en_10', name: '深渊统治舰', count: 3, hp: 54000, dmg: 48, fireRate: 1.12, pattern: 'ring', score: 900 },
    ],
    rewardItem: 'adv', affix: '终极精英死战：必爆 1 件成品战神进阶神装！',
  },
  {
    id: '3-6', plane: 3, step: 6, planeName: '位面Ⅲ · 绯红摩根星域', bg: 'bg_3',
    name: '👑 终极首领 · 摩根虚空主宰', type: 'boss', duration: 40, baseGold: 20,
    boss: { sprite: 'en_10', name: '摩根虚空主宰', hp: 620000, dmg: 46, fireRate: 1.42, patterns: ['spiral', 'laserSweep', 'ring', 'aimBurst'], score: 3500 },
    enemies: [
      { sprite: 'en_08', name: '虚空侍从', count: 6, hp: 28000, dmg: 36, fireRate: 0.9, pattern: 'fan3', score: 340 },
    ],
    rewardItem: 'none', affix: '👑 终极决战（三管血狂暴）：虚空扫射激光 + 终焉花瓣弹幕！',
  },
];

// 20 Achievements (keys 100% preserved for Qingzhou platform compatibility!)
const ACHIEVEMENTS_DEF = [
  { key: 'first_sortie', title: '星海启航', description: '完成首场雷霆货币空战并取得胜利', tier: 'bronze', icon: 'rocket' },
  { key: 'first_clear', title: '位面征服者', description: '首次通关全部三大星海位面（黄金18关）并击败摩根虚空主宰', tier: 'silver', icon: 'trophy' },
  { key: 'three_star_ace', title: '三星王牌', description: '通过三合一将任意战机合成至 3★ 满星形态', tier: 'silver', icon: 'star' },
  { key: 'mars_awakening', title: '战神降临', description: '招募并上阵 5 费传奇「雷霆战神」机体', tier: 'gold', icon: 'crown' },
  { key: 'mars_three_star', title: '神格满星', description: '将任意 5 费传奇战神合成至 3★ 终极神格', tier: 'platinum', icon: 'sparkles' },
  { key: 'gear_synthesis', title: '军工大师', description: '将 2 件简易模组合成 1 件战神进阶装备', tier: 'bronze', icon: 'zap' },
  { key: 'gear_collector_3', title: '满配神装王牌', description: '为同一架战机穿戴满 3 件战神进阶装备', tier: 'silver', icon: 'shield' },
  { key: 'instant_star_buy', title: '一键追星大师', description: '在商店点击「一键买齐升星」购齐多张卡完成升星', tier: 'bronze', icon: 'sparkles' },
  { key: 'supply_collector', title: '星海空投大亨', description: '单局内在补给站累计领取 3 次战机装备打包补给', tier: 'bronze', icon: 'compass' },
  { key: 'interest_tycoon', title: '星际复利大亨', description: '单回合持有 50 星币以上吃满高额利息', tier: 'silver', icon: 'gem' },
  { key: 'win_streak_5', title: '势不可挡', description: '单局内达成 5 连胜记录', tier: 'silver', icon: 'flame' },
  { key: 'perfect_victory', title: '无伤指挥官', description: '保持 100 满指挥官生命值通关全部 18 关', tier: 'gold', icon: 'shield' },
  { key: 'overdrive_storm', title: '超级暴走', description: '在空战中激活全队「超级暴走」状态', tier: 'bronze', icon: 'zap' },
  { key: 'synergy_master', title: '银河联军', description: '同时激活 4 个及以上不同星域/职能羁绊', tier: 'gold', icon: 'award' },
  { key: 'full_ten_squad', title: '十舰满编舰队', description: '同时上阵满编 10 架战机（4前台 + 6后台）出击', tier: 'silver', icon: 'rocket' },
  { key: 'high_risk_encounter', title: '高危赏金猎人', description: '在遭遇关卡选择「高危极限」难度并成功击溃敌舰', tier: 'gold', icon: 'flame' },
  { key: 'plane_three_arrival', title: '跃迁绯红深空', description: '击溃前两大位面首领，成功跃迁进入位面Ⅲ·绯红摩根星域', tier: 'gold', icon: 'target' },
  { key: 'rank_purple_gold', title: '紫金分水岭', description: '职级晋升至 A5 紫金及以上', tier: 'gold', icon: 'medal' },
  { key: 'rank_emperor', title: '资本帝王', description: '职级晋升至 A7 资本帝王及以上', tier: 'platinum', icon: 'crown' },
  { key: 'rank_creator', title: '财富造物主', description: '登顶最高职级 A8 财富造物主！', tier: 'platinum', icon: 'trophy' },
];

// ==================== LIVE BALANCE CONFIG LOADER (config/balance_config.json) ====================
const PLANE_RANK_WEIGHTS = {
  1: { hp: 0.16, dmg: 0.18, rate: 0.18 },
  2: { hp: 0.56, dmg: 0.54, rate: 0.54 },
  3: { hp: 1.0, dmg: 1.0, rate: 1.0 },
};

const ECON = {
  startLevel: 3,
  startGold: 12,
  baseMaxInterest: 5,
  rerollCost: 2,
  buyXpCost: 4,
  buyXpAmount: 4,
  passiveXpPerRound: 4,
  startCommanderHp: 100,
  maxStreakBonusGold: 3,
  streakBonusTable: [0, 0, 1, 1, 2, 3],
  winBaseBonusGold: 1,
  poolCopiesByCost: { '1': 22, '2': 18, '3': 15, '4': 12, '5': 9 },
  starMultipliers: { '1': 1.0, '2': 1.85, '3': 3.35 },
  lowCostThreeStarBonus: { '1': 1.48, '2': 1.24 },
  empowerAtkBonus: 0.25,
  empowerFrontRateBonus: 0.15,
  backlineDpsRatio: 0.88,
  extraShotDmgScale: 0.22,
  gravMaxRampPct: 1.0,
  gravSpeedToAtkRatio: 0.35,
  overdriveDurationSec: 6.5,
  overdriveRateMult: 1.55,
  overdriveDmgMult: 1.45,
  bombBaseDmgMult: 3.6,
  baseSquadShield: 260,
  defeatCmdLossBase: { normal: 14, encounter: 20, boss: 26 },
  rankPromoThresholds: { highHp: 70, midHp: 40, highJumpMaxRankIdx: 15, midJumpMaxRankIdx: 18 },
};

function getEffectiveRankMults(rank, plane) {
  const r = rank || RANKS[0];
  const w = PLANE_RANK_WEIGHTS[plane] || PLANE_RANK_WEIGHTS[3];
  return {
    hpMult: Number((1 + ((r.hpMult || 1) - 1) * w.hp).toFixed(3)),
    dmgMult: Number((1 + ((r.dmgMult || 1) - 1) * w.dmg).toFixed(3)),
    rateMult: Number((1 + ((r.rateMult || 1) - 1) * w.rate).toFixed(3)),
  };
}

function getStageTotalHp(stage, rank, encounterTier = null, encounterAffix = null) {
  if (!stage || stage.type === 'supply') {
    return 0;
  }
  const planeDiff = PLANE_DIFF[stage.plane] || PLANE_DIFF[1];
  const effRank = getEffectiveRankMults(rank, stage.plane);
  const encMult = encounterTier ? encounterTier.hpMult : 1.0;
  const affixHp = encounterAffix ? (encounterAffix.hpMult || 1.0) : 1.0;
  const scale = planeDiff.hpMult * effRank.hpMult * encMult * affixHp;
  let total = 0;
  for (const grp of (stage.enemies || [])) {
    total += Math.round(grp.hp * scale) * grp.count;
  }
  if (stage.boss) {
    total += Math.round(stage.boss.hp * scale);
  }
  return total;
}

function getStageRequiredDps(stage, rank, encounterTier = null, encounterAffix = null) {
  if (!stage || stage.type === 'supply') {
    return 0;
  }
  const totalHp = getStageTotalHp(stage, rank, encounterTier, encounterAffix);
  const effectiveDuration = Math.max(1, (stage.duration || 20) * 0.86);
  return Math.max(1, Math.round(totalHp / effectiveDuration));
}

function getStageMaxBulletDmg(stage, rank, encounterTier = null) {
  if (!stage || stage.type === 'supply') {
    return 0;
  }
  const planeDiff = PLANE_DIFF[stage.plane] || PLANE_DIFF[1];
  const effRank = getEffectiveRankMults(rank, stage.plane);
  const encMult = encounterTier ? encounterTier.dmgMult : 1.0;
  const scale = planeDiff.dmgMult * effRank.dmgMult * encMult;
  let maxBaseDmg = 0;
  for (const grp of (stage.enemies || [])) {
    if (grp.dmg > maxBaseDmg) {
      maxBaseDmg = grp.dmg;
    }
  }
  if (stage.boss && stage.boss.dmg > maxBaseDmg) {
    maxBaseDmg = stage.boss.dmg;
  }
  return Math.max(1, Math.round(maxBaseDmg * scale));
}

function getStreakGold(streak) {
  const abs = Math.abs(streak || 0);
  const tbl = Array.isArray(ECON.streakBonusTable) ? ECON.streakBonusTable : [0, 0, 1, 1, 2, 3];
  if (abs >= tbl.length) {
    return tbl[tbl.length - 1];
  }
  return tbl[abs] || 0;
}

function getUnitSellRefund(def, stars) {
  if (!def) {
    return 1;
  }
  if (stars === 1) {
    return def.cost;
  }
  if (def.cost === 1) {
    return stars === 3 ? 9 : 3;
  }
  if (stars === 2) {
    return Math.max(2, def.cost * 3 - 1);
  }
  return Math.max(5, def.cost * 9 - 2);
}

function formatCompactNum(n) {
  const v = Math.round(n || 0);
  if (v >= 1000000) {
    return `${(v / 1000000).toFixed(2)}M`;
  }
  if (v >= 10000) {
    return `${(v / 1000).toFixed(1)}k`;
  }
  return String(v);
}

function getUnitStarMult(def, stars) {
  const baseMult = Number(ECON.starMultipliers[String(stars)] || 1.0);
  if (stars >= 3 && def && ECON.lowCostThreeStarBonus) {
    const lowBonus = Number(ECON.lowCostThreeStarBonus[String(def.cost)] || 1.0);
    return baseMult * lowBonus;
  }
  return baseMult;
}

// Unified HSR 5-Bucket Multiplicative Combat Estimator
function estimateSquadCombatStats({ frontUnits = [], backUnits = [], syns = {}, globalBuffs = {}, env = null, gold = 0, cmdHp = 100, isBoss = false }) {
  const all = [
    ...frontUnits.map((u) => ({ u, row: 'front' })),
    ...backUnits.map((u) => ({ u, row: 'back' })),
  ];
  const hasFeather = all.some((x) => x.u.defId === 'm08');
  const featherMult = hasFeather ? 1.25 : 1.0;
  const odSynLv = syns.overdrive ? syns.overdrive.level : 0;
  const marsLv = syns.mars ? syns.mars.level : 0;
  const odUptime = Math.min(0.65, 0.22 + odSynLv * 0.14 + (marsLv >= 3 ? 0.12 : 0));
  const lastStandActive = Boolean(globalBuffs.lastStand && cmdHp <= 40);

  let totalDps = 0;
  let totalShield = ECON.baseSquadShield;
  let itemShieldPct = 0;

  for (const { u, row } of all) {
    const def = UNIT_MAP[u.defId];
    if (!def) {
      continue;
    }
    const sm = getUnitStarMult(def, u.stars);
    const emp = def.prefRow === row;

    const baseAtk = def.atk * sm;
    let atkPct = emp ? (row === 'front' ? ECON.empowerAtkBonus + (globalBuffs.frontAmp || 0) : ECON.empowerAtkBonus) : 0;
    let dmgPct = (globalBuffs.dmg || 0) + (lastStandActive ? 0.35 : 0);
    let ratePct = (emp && row === 'front' ? ECON.empowerFrontRateBonus : 0) + (globalBuffs.rate || 0);
    if (globalBuffs.lowCostOverclock && u.stars >= 3 && def.cost <= 2) {
      dmgPct += 0.45;
      ratePct += 0.3;
    }
    let extraShot = 0;
    let critRate = 0.08 + (globalBuffs.critRate || 0);
    let critDmg = 1.55 + (globalBuffs.critDmg || 0);
    let hpFlat = 0;
    let odDmg = def.id === 'p07' ? 0.35 : 0;
    let itemBossDmg = 0;
    let hasGrav = false;
    let chainBonus = 0;

    for (const itId of (u.items || [])) {
      const it = ALL_ITEMS[itId];
      if (!it || !it.stats) {
        continue;
      }
      const st = it.stats;
      if (st.atkPct) { atkPct += st.atkPct; }
      if (st.ratePct) { ratePct += st.ratePct; }
      if (st.hpFlat) { hpFlat += st.hpFlat; }
      if (st.hpPct) { itemShieldPct += st.hpPct; }
      if (st.critRate) { critRate += st.critRate; }
      if (st.critDmg) { critDmg += st.critDmg; }
      if (st.extraShot) { extraShot += st.extraShot; }
      if (st.odDmg) { odDmg += st.odDmg; }
      if (st.bossDmg) { itemBossDmg += st.bossDmg; }
      if (st.goldToDmg) { dmgPct += Math.min(st.goldDmgCap || 0.5, gold * st.goldToDmg); }
      if (st.rampRate) { hasGrav = true; }
      if (st.chainVolt) { chainBonus += 0.18; }
    }
    if (hasGrav) {
      const avgRamp = (ECON.gravMaxRampPct || 1.0) * 0.55;
      ratePct += avgRamp;
      atkPct += avgRamp * (ECON.gravSpeedToAtkRatio || 0.35);
    }
    if (def.id === 'p14') {
      chainBonus += isBoss ? 0.14 : 0.38;
    }
    if (def.id === 'p12') {
      chainBonus += 0.32;
    }

    if (syns.federation) {
      ratePct += syns.federation.fireRate || 0;
      extraShot += syns.federation.extraShot || 0;
      dmgPct += syns.federation.dmg || 0;
    }
    if (syns.alien) {
      critRate += syns.alien.critRate || 0;
      critDmg += syns.alien.critDmg || 0;
    }
    if (syns.barrage) {
      extraShot += syns.barrage.bonusProjectiles || 0;
      atkPct += syns.barrage.atkPct || 0;
    }
    if (syns.mars) {
      dmgPct += syns.mars.allDmg || 0;
      odDmg += syns.mars.overdriveBonus || 0;
    }
    if (syns.laser && syns.laser.dmg) {
      dmgPct += syns.laser.dmg;
    }
    if (syns.frost && syns.frost.dmg) {
      dmgPct += syns.frost.dmg;
    }
    if (syns.night) {
      if (syns.night.dmg) { dmgPct += syns.night.dmg; }
      if (row === 'back') { ratePct += syns.night.supportSpeed || 0; }
    }
    if (syns.wealth && syns.wealth.goldToDmg) {
      dmgPct += Math.min(syns.wealth.goldDmgCap || 0.95, gold * syns.wealth.goldToDmg);
    }
    if (syns.overdrive) {
      odDmg += syns.overdrive.odDmg || 0;
    }
    if (row === 'back' && globalBuffs.backAmp) {
      dmgPct += globalBuffs.backAmp;
      ratePct += globalBuffs.backAmp * 0.45;
    }

    const phoenixMult = syns.phoenix
      ? (syns.phoenix.level >= 2 ? 1.5 : 1.22)
      : ((def.id === 'p11' || def.id === 'm06') ? 1.12 : 1.0);
    const bossBonus = isBoss ? ((syns.laser && syns.laser.bossDmg ? syns.laser.bossDmg : 0) + itemBossDmg) : (itemBossDmg * 0.35);
    const vulnMult = (syns.alien && syns.alien.level >= 2 ? (1 + (syns.alien.vuln || 0.18)) : 1.0)
      * (1 + bossBonus);

    // Overflow crit converts to critDmg (1:1.5) when wearing Starprism!
    const hasPrism = (u.items || []).includes('starprism');
    if (hasPrism && critRate > 1.0) {
      critDmg += (critRate - 1.0) * 1.5;
    }
    critRate = Math.min(1.0, critRate);
    const critMult = 1 + critRate * (critDmg - 1);
    const shotScale = 1 + extraShot * ECON.extraShotDmgScale;
    const odShotScale = 1 + (extraShot + 1) * ECON.extraShotDmgScale;
    const rowMult = row === 'back' ? ECON.backlineDpsRatio : 1.0;
    const odBurstMult = (ECON.overdriveDmgMult + odDmg) * ECON.overdriveRateMult * (odShotScale / shotScale);
    const odAvgMult = (1 - odUptime) + odUptime * odBurstMult;

    const unitDps = baseAtk * (1 + atkPct) * (1 + dmgPct) * def.rate * (1 + ratePct) * featherMult
      * shotScale * critMult * vulnMult * phoenixMult * (1 + chainBonus) * rowMult * odAvgMult * 0.8;

    totalDps += unitDps;
    totalShield += Math.round(def.hp * sm + hpFlat);
  }

  const shieldMult = Math.max(0.35, 1
    + (syns.frost ? syns.frost.shieldBonus || 0 : 0)
    + (syns.mars ? syns.mars.hpPct || 0 : 0)
    + itemShieldPct
    + (globalBuffs.shield || 0)
    + (env && env.effect && env.effect.shieldMult ? env.effect.shieldMult - 1 : 0));

  return {
    totalDps: Math.round(totalDps),
    maxShield: Math.round(totalShield * shieldMult),
  };
}

(function applyBalanceConfig() {
  const cfg = typeof BALANCE_CONFIG === 'object' && BALANCE_CONFIG ? BALANCE_CONFIG : null;
  if (!cfg) {
    return;
  }
  if (cfg.economy) {
    Object.assign(ECON, cfg.economy);
    if (cfg.economy.starMultipliers) {
      ECON.starMultipliers = { ...ECON.starMultipliers, ...cfg.economy.starMultipliers };
    }
    if (cfg.economy.lowCostThreeStarBonus) {
      ECON.lowCostThreeStarBonus = { ...ECON.lowCostThreeStarBonus, ...cfg.economy.lowCostThreeStarBonus };
    }
    if (cfg.economy.defeatCmdLossBase) {
      ECON.defeatCmdLossBase = { ...ECON.defeatCmdLossBase, ...cfg.economy.defeatCmdLossBase };
    }
    if (cfg.economy.poolCopiesByCost) {
      ECON.poolCopiesByCost = { ...ECON.poolCopiesByCost, ...cfg.economy.poolCopiesByCost };
    }
    if (cfg.economy.rankPromoThresholds) {
      ECON.rankPromoThresholds = { ...ECON.rankPromoThresholds, ...cfg.economy.rankPromoThresholds };
    }
  }
  if (cfg.rankScaling) {
    if (cfg.rankScaling.planeRankWeights) {
      for (const pk of ['1', '2', '3']) {
        if (cfg.rankScaling.planeRankWeights[pk]) {
          PLANE_RANK_WEIGHTS[Number(pk)] = { ...PLANE_RANK_WEIGHTS[Number(pk)], ...cfg.rankScaling.planeRankWeights[pk] };
        }
      }
    }
    const a17 = cfg.rankScaling.a1ToA7 || {};
    const a8 = cfg.rankScaling.a8Creator || {};
    for (const r of RANKS) {
      if (r.idx <= 21) {
        const k = r.idx - 1;
        r.hpMult = Number((1 + k * (a17.hpStepPerSubRank ?? 0.11)).toFixed(2));
        r.dmgMult = Number((1 + k * (a17.dmgStepPerSubRank ?? 0.06)).toFixed(2));
        r.rateMult = Number((1 + k * (a17.rateStepPerSubRank ?? 0.011)).toFixed(2));
      } else {
        const sub = r.idx - 22;
        r.hpMult = Number(((a8.baseHpMult ?? 3.45) + sub * (a8.hpStepPerTier ?? 0.16)).toFixed(2));
        r.dmgMult = Number(((a8.baseDmgMult ?? 2.3) + sub * (a8.dmgStepPerTier ?? 0.095)).toFixed(2));
        r.rateMult = Number(((a8.baseRateMult ?? 1.24) + sub * (a8.rateStepPerTier ?? 0.012)).toFixed(2));
      }
    }
  }
  if (cfg.planes) {
    for (const pKey of ['1', '2', '3']) {
      const pCfg = cfg.planes[pKey];
      if (pCfg && PLANE_DIFF[Number(pKey)]) {
        Object.assign(PLANE_DIFF[Number(pKey)], pCfg);
      }
    }
  }
  if (cfg.levels) {
    for (let lv = 1; lv <= 10; lv++) {
      const lvCfg = cfg.levels[String(lv)];
      if (lvCfg) {
        if (typeof lvCfg.maxDeploy === 'number') { LEVEL_CAP[lv] = lvCfg.maxDeploy; }
        if (typeof lvCfg.xpToNext === 'number') { LEVEL_XP[lv] = lvCfg.xpToNext; }
        if (Array.isArray(lvCfg.shopOdds) && lvCfg.shopOdds.length === 5) {
          SHOP_ODDS[lv] = [...lvCfg.shopOdds];
        }
      }
    }
  }
  if (Array.isArray(cfg.units)) {
    for (const uCfg of cfg.units) {
      const target = UNIT_MAP[uCfg.id];
      if (target) {
        for (const f of ['name', 'cost', 'prefRow', 'atk', 'hp', 'rate', 'synergies', 'recGear', 'altGear']) {
          if (uCfg[f] !== undefined) {
            target[f] = uCfg[f];
          }
        }
      }
    }
  }
  if (cfg.synergies) {
    for (const [sId, sCfg] of Object.entries(cfg.synergies)) {
      if (SYNERGIES[sId]) {
        if (sCfg.name) { SYNERGIES[sId].name = sCfg.name; }
        if (Array.isArray(sCfg.levels)) { SYNERGIES[sId].levels = sCfg.levels; }
        if (Array.isArray(sCfg.bonuses)) { SYNERGIES[sId].bonuses = sCfg.bonuses; }
      }
    }
  }
  if (cfg.baseItems) {
    for (const [id, bCfg] of Object.entries(cfg.baseItems)) {
      if (BASE_ITEMS[id]) {
        if (bCfg.name) { BASE_ITEMS[id].name = bCfg.name; }
        if (bCfg.stats) { BASE_ITEMS[id].stats = bCfg.stats; }
        if (bCfg.desc) { BASE_ITEMS[id].desc = bCfg.desc; }
      }
    }
  }
  if (cfg.advItems) {
    for (const [id, aCfg] of Object.entries(cfg.advItems)) {
      if (ADV_ITEMS[id]) {
        if (aCfg.name) { ADV_ITEMS[id].name = aCfg.name; }
        if (aCfg.recipe) { ADV_ITEMS[id].recipe = aCfg.recipe; }
        if (aCfg.stats) { ADV_ITEMS[id].stats = aCfg.stats; }
        if (aCfg.desc) { ADV_ITEMS[id].desc = aCfg.desc; }
      }
    }
  }
  if (Array.isArray(cfg.encounterTiers)) {
    for (const tCfg of cfg.encounterTiers) {
      const target = ENCOUNTER_TIERS.find((x) => x.id === tCfg.id);
      if (target) {
        Object.assign(target, tCfg);
      }
    }
    ENCOUNTER_TIERS.forEach((t) => { t.desc = buildEncounterTierDesc(t); });
  }
  if (Array.isArray(cfg.stages)) {
    const stMap = Object.fromEntries(STAGES.map((s) => [s.id, s]));
    for (const sCfg of cfg.stages) {
      const target = stMap[sCfg.id];
      if (!target) {
        continue;
      }
      for (const f of ['name', 'duration', 'baseGold', 'rewardItem', 'triggerStrategy']) {
        if (sCfg[f] !== undefined) {
          target[f] = sCfg[f];
        }
      }
      if (sCfg.boss && target.boss) {
        Object.assign(target.boss, sCfg.boss);
      }
      if (Array.isArray(sCfg.enemies) && target.enemies) {
        sCfg.enemies.forEach((eCfg, i) => {
          if (target.enemies[i]) {
            Object.assign(target.enemies[i], eCfg);
          }
        });
      }
    }
  }
})();
