// ==================== 17 REGULAR ENEMIES + 8 MINI-BOSSES + 13 EPIC BOSSES ====================

export const ENEMIES = {
  // ---------- LIGHT TIER ----------
  c01: {
    id: 'c01', name: '轻型侦察机', tier: 'light', sprite: './assets/enemies/c01.png',
    hp: 120, armor: 0, shield: 0, speed: 26, dps: 28, size: 54, energyDrop: 0.14, score: 40,
    desc: '星盟常规量产侦察机，编队推进的基础单位。',
  },
  c02: {
    id: 'c02', name: '护甲突击艇', tier: 'light', sprite: './assets/enemies/c02.png',
    hp: 120, armor: 160, shield: 0, speed: 25, dps: 32, size: 56, energyDrop: 0.18, score: 75,
    desc: '加装复合外甲的突击艇，需先击破外甲才能重创本体。',
  },
  c03: {
    id: 'c03', name: '猩红掠袭者', tier: 'light', sprite: './assets/enemies/c03.png',
    hp: 140, armor: 0, shield: 0, speed: 39, dps: 34, size: 56, energyDrop: 0.22, score: 85,
    desc: '高速疾驰的猩红截击机，建议用冰霜减速或前排刀锋阻截！',
  },
  c04: {
    id: 'c04', name: '跃迁幽影机', tier: 'light', sprite: './assets/enemies/c04.png',
    hp: 210, armor: 0, shield: 0, speed: 36, dps: 36, size: 54, energyDrop: 0.20, score: 110,
    ability: 'vault',
    desc: '首次遭遇己方战机时触发量子跃迁跳过1格！会被「强袭斗士」直接拦停。',
  },
  c05: {
    id: 'c05', name: '烈焰自爆梭', tier: 'light', sprite: './assets/enemies/c05.png',
    hp: 165, armor: 0, shield: 0, speed: 42, dps: 40, size: 56, energyDrop: 0.20, score: 120,
    ability: 'kamikaze', blastDmg: 420,
    desc: '高速冲锋并于接触首架己方战机时引爆420范围烈焰伤害！需提前集火击毁。',
  },

  // ---------- MEDIUM TIER ----------
  b01: {
    id: 'b01', name: '铁壁巡逻舰', tier: 'medium', sprite: './assets/enemies/b01.png',
    hp: 150, armor: 420, shield: 0, speed: 22, dps: 42, size: 62, energyDrop: 0.25, score: 140,
    desc: '搭载420重合金装甲的推进舰，抗击打能力极强。',
  },
  b02: {
    id: 'b02', name: '黄金激光艇', tier: 'medium', sprite: './assets/enemies/b02.png',
    hp: 260, armor: 0, shield: 0, speed: 24, dps: 26, size: 62, energyDrop: 0.24, score: 150,
    ability: 'ranged', attackRange: 3.6, fireInterval: 2.3, bulletDmg: 28,
    desc: '在3.6格距离悬停并向己方前排发射激光炮！优先用狙击或暗夜神锋反制。',
  },
  b03: {
    id: 'b03', name: '翠影分裂舰', tier: 'medium', sprite: './assets/enemies/b03.png',
    hp: 310, armor: 0, shield: 0, speed: 26, dps: 38, size: 62, energyDrop: 0.22, score: 160,
    ability: 'split', splitType: 'c01', splitCount: 2,
    desc: '被击毁时立即分裂出2架轻型侦察机继续推进！溅射与连锁闪电克星。',
  },
  b04: {
    id: 'b04', name: '蓝盾护卫舰', tier: 'medium', sprite: './assets/enemies/b04.png',
    hp: 190, armor: 0, shield: 340, speed: 23, dps: 38, size: 64, energyDrop: 0.26, score: 170,
    desc: '前方展开340能量盾抵挡普通实弹，穿透激光/连锁闪电/骇客弹可直接穿透！',
  },
  b05: {
    id: 'b05', name: '剧毒干扰舰', tier: 'medium', sprite: './assets/enemies/b05.png',
    hp: 340, armor: 0, shield: 0, speed: 23, dps: 40, size: 62, energyDrop: 0.26, score: 175,
    ability: 'emp_aura',
    desc: '持续释放EMP脉冲，令周围1.6格内己方战机攻速降低30%。',
  },

  // ---------- HEAVY TIER ----------
  a01: {
    id: 'a01', name: '联邦叛变母舰', tier: 'heavy', sprite: './assets/enemies/a01.png',
    hp: 780, armor: 0, shield: 0, speed: 16, dps: 56, size: 74, energyDrop: 0.45, score: 260,
    ability: 'carrier', spawnType: 'c01', spawnInterval: 7.5,
    desc: '重型护航母舰，每7.5秒向所在航道投放1架侦察机。',
  },
  a05: {
    id: 'a05', name: '冰霜重巡舰', tier: 'heavy', sprite: './assets/enemies/a05.png',
    hp: 860, armor: 200, shield: 0, speed: 20, dps: 60, size: 74, energyDrop: 0.45, score: 280,
    frostResist: 0.5,
    desc: '极寒耐受型重巡，冰霜减速效果减半，正面突破力强。',
  },
  a08: {
    id: 'a08', name: '暗金重装舰', tier: 'heavy', sprite: './assets/enemies/a08.png',
    hp: 1150, armor: 300, shield: 0, speed: 15, dps: 95, size: 78, energyDrop: 0.55, score: 340,
    desc: '超重型攻坚战舰，95点超高近战摧毁力能迅速击碎常规壁垒！',
  },
  a09: {
    id: 'a09', name: '极光磁暴舰', tier: 'heavy', sprite: './assets/enemies/a09.png',
    hp: 920, armor: 0, shield: 220, speed: 19, dps: 58, size: 76, energyDrop: 0.50, score: 310,
    ability: 'half_emp',
    desc: '生命首次降至50%以下时爆发全线磁暴，令同线友机短暂停火2秒！',
  },
  a10: {
    id: 'a10', name: '虚空暗影舰', tier: 'heavy', sprite: './assets/enemies/a10.png',
    hp: 1050, armor: 0, shield: 0, speed: 22, dps: 68, size: 76, energyDrop: 0.55, score: 350,
    ability: 'phase_shift',
    desc: '累计承受35%生命伤害时瞬时虚空相位跃迁0.8格并短瞬减伤！',
  },
  yunshi: {
    id: 'yunshi', name: '陨石星体', tier: 'heavy', sprite: './assets/enemies/yunshi.png',
    hp: 980, armor: 0, shield: 0, speed: 27, dps: 115, size: 70, energyDrop: 0.40, score: 260,
    immuneSlow: true, noRotate: true,
    desc: '高速滚落的巨型星海陨石！完全免疫冰霜减速与眩晕，碾压前排。',
  },
  timebomb: {
    id: 'timebomb', name: '定时星雷', tier: 'medium', sprite: './assets/enemies/timebomb.png',
    hp: 240, armor: 0, shield: 0, speed: 34, dps: 50, size: 54, energyDrop: 0.25, score: 150,
    ability: 'kamikaze', blastDmg: 560, noRotate: true,
    desc: '武装星际水雷，接触我方单位瞬间引发560毁灭爆破！',
  },

  // ---------- 8 MINI-BOSS ELITES ----------
  mb01: {
    id: 'mb01', name: '重装红色机', tier: 'miniboss', isElite: true, sprite: './assets/enemies/mb01.png',
    hp: 1650, armor: 300, shield: 0, speed: 15, dps: 72, size: 88, energyDrop: 1.0, score: 500,
    ability: 'ranged', attackRange: 4.5, fireInterval: 2.8, bulletDmg: 42,
    chargeSkill: 'elite_cannon', chargeCd: 7.2,
    desc: '【精英中首领】重装双炮火力强劲，会蓄力红金航道重炮（按 Space 雷霆暴走可完美打断！）',
  },
  mb02: {
    id: 'mb02', name: '凶鸟', tier: 'miniboss', isElite: true, sprite: './assets/enemies/mb02.png',
    hp: 1850, armor: 0, shield: 280, speed: 19, dps: 76, size: 88, energyDrop: 1.0, score: 540,
    ability: 'ranged', attackRange: 5.0, fireInterval: 2.4, bulletDmg: 44,
    desc: '【精英中首领】高频能量炮齐射并自带正面能源护盾。',
  },
  mb03: {
    id: 'mb03', name: '猛禽', tier: 'miniboss', isElite: true, sprite: './assets/enemies/mb03.png',
    hp: 2050, armor: 220, shield: 0, speed: 18, dps: 82, size: 90, energyDrop: 1.0, score: 580,
    ability: 'carrier', spawnType: 'c03', spawnInterval: 8.5,
    desc: '【精英中首领】机动重型突击舰，周期放飞猩红掠袭者突袭。',
  },
  mb04: {
    id: 'mb04', name: '亡灵·R', tier: 'miniboss', isElite: true, sprite: './assets/enemies/mb04.png',
    hp: 2150, armor: 0, shield: 0, speed: 20, dps: 85, size: 88, energyDrop: 1.0, score: 620,
    ability: 'phase_shift',
    desc: '【精英中首领】暗影幽灵改造体，受损触发相位突进躲避致命火力。',
  },
  mb05: {
    id: 'mb05', name: '铁甲蜥蜴', tier: 'miniboss', isElite: true, sprite: './assets/enemies/mb05.png',
    hp: 2400, armor: 450, shield: 0, speed: 14, dps: 98, size: 92, energyDrop: 1.0, score: 660,
    frostResist: 0.5,
    desc: '【精英中首领】生化合金重甲巨兽，极高耐受与破坏力。',
  },
  mb08: {
    id: 'mb08', name: '钢铁甲虫', tier: 'miniboss', isElite: true, sprite: './assets/enemies/mb08.png',
    hp: 2350, armor: 350, shield: 0, speed: 15, dps: 88, size: 90, energyDrop: 1.0, score: 680,
    ability: 'regen', regenPct: 0.018,
    desc: '【精英中首领】搭载纳米自愈甲壳，每秒缓慢修复自身装甲，需高爆发击杀！',
  },
  mb09: {
    id: 'mb09', name: '幻影Ⅶ', tier: 'miniboss', isElite: true, sprite: './assets/enemies/mb09.png',
    hp: 2500, armor: 0, shield: 360, speed: 17, dps: 92, size: 92, energyDrop: 1.0, score: 720,
    ability: 'ranged', attackRange: 5.5, fireInterval: 2.0, bulletDmg: 54,
    desc: '【精英中首领】搭载双联死光炮的幻影精英，远程火力极度致命。',
  },
  mb10: {
    id: 'mb10', name: '夺魂者', tier: 'miniboss', isElite: true, sprite: './assets/enemies/mb10.png',
    hp: 2750, armor: 350, shield: 320, speed: 18, dps: 105, size: 94, energyDrop: 1.0, score: 780,
    ability: 'half_emp',
    desc: '【精英中首领】暗金收割机，高甲高盾并在半血释放磁暴震荡。',
  },

  // ---------- 13 ICONIC LARGE BOSSES ----------
  boss01: {
    id: 'boss01', name: '赤色之狼', title: '第1章首领', tier: 'boss', isBoss: true, sprite: './assets/bosses/boss01.png',
    hp: 4200, armor: 0, shield: 0, speed: 18, dps: 130, size: 126, score: 1800,
    bossSkills: ['orbital_beam', 'lane_volley', 'summon_pack'], skillCd: 6.2, summonType: 'c01',
    desc: '【章节首领】外环狼群指挥舰！蓄力 1.8s 红金狼牙死光（Space 雷霆暴走可完美打断）并召唤侦察狼群。',
  },
  boss01b: {
    id: 'boss01b', name: '白银之狐', title: '第2章首领', tier: 'boss', isBoss: true, sprite: './assets/bosses/boss01b.png',
    hp: 3800, armor: 0, shield: 300, speed: 24, dps: 150, size: 128, score: 2000,
    bossSkills: ['orbital_beam', 'frost_barrage', 'lane_volley'], skillCd: 5.9, summonType: 'c04',
    desc: '【章节首领】高机动冰原战舰！高频换道蓄力 1.8s 极寒穿透光束（Space 暴走可打断）并空投跃迁机。',
  },
  boss02: {
    id: 'boss02', name: '银河灰烬', title: '第3章首领', tier: 'boss', isBoss: true, sprite: './assets/bosses/boss02.png',
    hp: 4100, armor: 350, shield: 0, speed: 18, dps: 160, size: 130, score: 2200,
    bossSkills: ['orbital_beam', 'summon_pack'], skillCd: 6.2, summonType: 'c05',
    desc: '【章节首领】星云重炮母舰！1.6秒预警后轰出毁灭贯通光束并投放自爆梭。',
  },
  boss03: {
    id: 'boss03', name: '暗黑魔碟', title: '第4章首领', tier: 'boss', isBoss: true, sprite: './assets/bosses/boss03.png',
    hp: 4400, armor: 0, shield: 600, speed: 20, dps: 165, size: 130, score: 2400,
    bossSkills: ['emp_storm', 'shield_recharge'], skillCd: 6.4, summonType: 'b04',
    desc: '【章节首领】引力圆盘要塞！周期重构暗黑护盾并释放跨线EMP压制我方火力。',
  },
  boss04: {
    id: 'boss04', name: '破坏者Ⅲ', title: '第5章首领', tier: 'boss', isBoss: true, sprite: './assets/bosses/boss04.png',
    hp: 4900, armor: 600, shield: 0, speed: 15, dps: 180, size: 134, score: 2600,
    bossSkills: ['orbital_beam', 'summon_pack'], skillCd: 5.8, summonType: 'b01',
    desc: '【章节首领】重甲攻坚巨兽！双联歼星炮与铁壁护卫群轮番碾压防线。',
  },
  boss05: {
    id: 'boss05', name: '太空原种', title: '第6章首领', tier: 'boss', isBoss: true, sprite: './assets/bosses/boss05.png',
    hp: 5100, armor: 0, shield: 0, speed: 18, dps: 175, size: 132, score: 2800,
    bossSkills: ['summon_pack', 'bio_regen'], skillCd: 5.6, summonType: 'b03',
    desc: '【章节首领】异种生化母体！不断孵化翠影分裂舰并自愈伤口，需持续高DPS压制！',
  },
  boss06: {
    id: 'boss06', name: '破晓雷神', title: '第7章首领', tier: 'boss', isBoss: true, sprite: './assets/bosses/boss06.png',
    hp: 5300, armor: 300, shield: 500, speed: 21, dps: 185, size: 134, score: 3000,
    bossSkills: ['thunder_strike', 'emp_storm'], skillCd: 5.5, summonType: 'a09',
    desc: '【章节首领】雷电仲裁者！锁定我方高价值战机劈下轨道落雷，善用「雷霆无双/暗夜神锋」应对。',
  },
  boss07: {
    id: 'boss07', name: '夺权者Ⅹ', title: '第8章首领', tier: 'boss', isBoss: true, sprite: './assets/bosses/boss07.png',
    hp: 5600, armor: 550, shield: 450, speed: 17, dps: 195, size: 138, score: 3200,
    bossSkills: ['orbital_beam', 'lane_volley', 'summon_pack'], skillCd: 5.2, summonType: 'b02',
    desc: '【章节首领】星际霸权旗舰！全线死光扫描与激光舰集群协同推进。',
  },
  boss09: {
    id: 'boss09', name: '炼狱魔神', title: '第9章首领', tier: 'boss', isBoss: true, sprite: './assets/bosses/boss09.png',
    hp: 7400, armor: 500, shield: 500, speed: 20, dps: 210, size: 138, score: 3500,
    bossSkills: ['dual_beam', 'thunder_strike', 'summon_pack'], skillCd: 5.0, summonType: 'a08',
    desc: '【章节首领】绯红深渊魔神！血量低于40%进入狂暴形态，双航道炼狱死光齐发！',
  },
  boss11: {
    id: 'boss11', name: '双面Ω', title: '第10章终极首领', tier: 'boss', isBoss: true, sprite: './assets/bosses/boss11.png',
    hp: 9600, armor: 650, shield: 1050, speed: 21, dps: 230, size: 144, score: 5000,
    bossSkills: ['dual_beam', 'shield_recharge', 'thunder_strike', 'summon_pack'], skillCd: 4.6, summonType: 'a10',
    desc: '【百关终焉首领】双极性星海奇点主宰！交替发动双线毁灭死光、量子护盾与虚空召唤！',
  },
  // Extra 3 Bosses for Daily Challenge & Endless Boss Cycle
  boss01d: {
    id: 'boss01d', name: '暗黑狼王', title: '暗夜精英首领', tier: 'boss', isBoss: true, sprite: './assets/bosses/boss01d.png',
    hp: 4500, armor: 300, shield: 300, speed: 23, dps: 185, size: 132, score: 2600,
    bossSkills: ['lane_volley', 'thunder_strike', 'summon_pack'], skillCd: 5.4, summonType: 'c03',
    desc: '【特殊首领】暗黑强化狼王，疾风换道突袭与高频狼群召唤！',
  },
  boss03b: {
    id: 'boss03b', name: '金光拂晓', title: '圣盾精英首领', tier: 'boss', isBoss: true, sprite: './assets/bosses/boss03b.png',
    hp: 4800, armor: 450, shield: 650, speed: 19, dps: 180, size: 132, score: 2700,
    bossSkills: ['shield_recharge', 'orbital_beam', 'summon_pack'], skillCd: 5.5, summonType: 'b04',
    desc: '【特殊首领】黄金圣盾母碟，厚重再生护盾考验穿透与破甲体系！',
  },
  boss08: {
    id: 'boss08', name: '赫拉之神', title: '翡翠星神首领', tier: 'boss', isBoss: true, sprite: './assets/bosses/boss08.png',
    hp: 5400, armor: 200, shield: 500, speed: 22, dps: 195, size: 136, score: 3100,
    bossSkills: ['dual_beam', 'bio_regen', 'emp_storm'], skillCd: 5.2, summonType: 'b05',
    desc: '【特殊首领】翡翠圣翼星神，融合再生、干扰与双轨光束的完美试炼！',
  },
};

export const BOSS_CYCLE = [
  'boss01', 'boss01b', 'boss02', 'boss03', 'boss04',
  'boss05', 'boss06', 'boss07', 'boss09', 'boss11',
  'boss01d', 'boss03b', 'boss08',
];
