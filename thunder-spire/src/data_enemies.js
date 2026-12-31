// 3 Full Acts of Slay the Spire-grade Enemies, Elites & 6 Iconic Bosses using official Thunder Fighter sprites

const ENEMY_TEMPLATES = {
  // ===== ACT 1 NORMALS (Tuned ~22% snappier for brisk 2-3 turn early clears) =====
  cultist: {
    id:'cultist', name:'虚空信徒艇', sprite:'./assets/enemies/scout.png', spriteFilter:'hue-rotate(250deg) saturate(1.55) brightness(1.06)', hp:[35,40],
    nextIntent(e, turn) {
      if (turn === 1) return { type:'buff', label:'星海吟唱', desc:'每回合末永久 +3 火力！', fn: c => c.enemyGainStatus(e, 'ritual', 3) };
      return { type:'atk', dmg:6, label:'黑暗激光', fn: c => c.enemyAttack(e, 6) };
    }
  },
  jaw_worm: {
    id:'jaw_worm', name:'重颚猎杀舰', sprite:'./assets/enemies/raider.png', hp:[32,36],
    nextIntent(e, turn) {
      if (turn === 1) return { type:'atk', dmg:11, label:'破甲咬合', fn: c => c.enemyAttack(e, 11) };
      const r = (turn + e.seed) % 3;
      if (r === 0) return { type:'buff_blk', blk:6, label:'过载吼叫', desc:'+3 火力，+6 护盾', fn: c => { c.enemyGainStatus(e,'str',3); c.enemyGainBlock(e,6); } };
      if (r === 1) return { type:'atk_blk', dmg:7, blk:5, label:'冲撞护壁', fn: c => { c.enemyAttack(e,7); c.enemyGainBlock(e,5); } };
      return { type:'atk', dmg:11, label:'破甲咬合', fn: c => c.enemyAttack(e, 11) };
    }
  },
  louse_a: {
    id:'louse_a', name:'赤甲裂变机', sprite:'./assets/enemies/scout_b.png', hp:[12,15],
    init(e) { e.status.curlUp = 5; },
    nextIntent(e, turn) {
      if (turn % 3 === 0) return { type:'buff', label:'火力蓄能', desc:'+3 火力', fn: c => c.enemyGainStatus(e,'str',3) };
      return { type:'atk', dmg:6, label:'脉冲撞击', fn: c => c.enemyAttack(e, 6) };
    }
  },
  louse_b: {
    id:'louse_b', name:'苍甲干扰机', sprite:'./assets/enemies/scout.png', spriteFilter:'hue-rotate(115deg) saturate(1.25) brightness(1.02)', hp:[13,16],
    init(e) { e.status.curlUp = 6; },
    nextIntent(e, turn) {
      if (turn % 2 === 0) return { type:'debuff', label:'干扰波', desc:'施加 2 层虚弱', fn: c => c.debuffPlayer('weak', 2) };
      return { type:'atk', dmg:5, label:'脉冲撞击', fn: c => c.enemyAttack(e, 5) };
    }
  },
  slime_m: {
    id:'slime_m', name:'腐蚀星胶体', sprite:'./assets/enemies/raider_b.png', hp:[26,30],
    nextIntent(e, turn) {
      if (turn % 2 === 1) return { type:'atk_debuff', dmg:8, label:'酸液喷射', desc:'8伤 + 1张虚空粘液', fn: c => { c.enemyAttack(e,8); c.addCardToDiscard('st_slimed', e.uid); } };
      return { type:'debuff', label:'神经粘附', desc:'施加 1 虚弱 + 1 脆弱', fn: c => { c.debuffPlayer('weak',1); c.debuffPlayer('frail',1); } };
    }
  },
  looter: {
    id:'looter', name:'星际掠夺艇', sprite:'./assets/enemies/striker.png', hp:[34,38],
    nextIntent(e, turn) {
      if (turn <= 2) return { type:'atk', dmg:10, label:'劫掠齐射', desc:'10伤 并劫走 12 星币', fn: c => { c.enemyAttack(e,10); c.stealGold(e,12); } };
      if (turn === 3) return { type:'atk_blk', dmg:12, blk:6, label:'掩护重炮', fn: c => { c.enemyAttack(e,12); c.enemyGainBlock(e,6); } };
      return { type:'atk', dmg:14, label:'突围炮击', fn: c => c.enemyAttack(e,14) };
    }
  },
  fungi_drone: {
    id:'fungi_drone', name:'孢子电磁艇', sprite:'./assets/enemies/striker_b.png', hp:[19,22],
    onDeath(e, c) { c.debuffPlayer('vuln', 2); c.log(`${e.name} 爆裂！你获得 2 层易伤！`); },
    nextIntent(e, turn) {
      if (turn % 2 === 0) return { type:'buff', label:'增殖蓄能', desc:'+3 火力', fn: c => c.enemyGainStatus(e,'str',3) };
      return { type:'atk', dmg:6, label:'电磁针刺', fn: c => c.enemyAttack(e,6) };
    }
  },

  // ===== ACT 1 ELITES =====
  elite_nob: {
    id:'elite_nob', name:'暗红猛攻舰 [精英]', sprite:'./assets/enemies/gunship_b.png', hp:[74,80], isElite:true,
    nextIntent(e, turn) {
      if (turn === 1) return { type:'buff', label:'狂怒咆哮', desc:'获得【激怒2】：你每打技能牌它+2火力！', fn: c => c.enemyGainStatus(e,'enrage',2) };
      if (turn % 3 === 2) return { type:'atk_debuff', dmg:12, label:'碎颅重锤', desc:'12伤 + 2层易伤', fn: c => { c.enemyAttack(e,12); c.debuffPlayer('vuln',2); } };
      return { type:'atk', dmg:14, label:'猛烈突击', fn: c => c.enemyAttack(e,14) };
    }
  },
  elite_sentry: {
    id:'elite_sentry', name:'哨兵炮塔 [精英]', sprite:'./assets/enemies/interceptor.png', hp:[35,39], isElite:true,
    init(e) { e.status.artifact = 1; },
    nextIntent(e, turn) {
      const odd = (turn + (e.slotIndex || 0)) % 2 === 1;
      if (odd) return { type:'debuff', label:'晕眩脉冲', desc:'向弃牌堆洗入 2 张「晕眩」', fn: c => { c.addCardToDiscard('st_dazed'); c.addCardToDiscard('st_dazed'); } };
      return { type:'atk', dmg:9, label:'激光束', fn: c => c.enemyAttack(e, 9) };
    }
  },
  elite_lagavulin: {
    id:'elite_lagavulin', name:'休眠磁环堡垒 [精英]', sprite:'./assets/enemies/ring_elite.png', hp:[88,94], isElite:true,
    init(e) { e.status.metallicize = 8; e.block = (e.block || 0) + 8; e.asleep = 3; e.awakeTurn = 0; },
    onDamaged(e, dmg, c) {
      if (e.asleep > 0) {
        e.asleep = 0;
        e.status.metallicize = 0;
        e.intent = { type:'sleep', label:'⚡ 警报惊醒！', desc:'已被伤害惊醒，金属化解除！下回合将发动磁能攻击！', fn: () => {} };
        if (c && c.log) c.log(`${e.name} 被攻击惊醒！金属化护甲已解除！`);
      }
    },
    nextIntent(e, turn) {
      if (e.asleep > 0) {
        return { type:'sleep', label:`休眠充能 (${e.asleep})`, desc:'受到血量伤害或倒计时结束苏醒！', fn: () => { e.asleep--; if(e.asleep<=0) e.status.metallicize=0; } };
      }
      e.awakeTurn = (e.awakeTurn || 0) + 1;
      if (e.awakeTurn % 3 === 0) return { type:'debuff', label:'虹吸力场', desc:'永久降低你 1 火力与 1 机动！', fn: c => { c.debuffPlayer('str', -1); c.debuffPlayer('dex', -1); } };
      return { type:'atk', dmg:14, label:'磁能重击', fn: c => c.enemyAttack(e, 14) };
    }
  },

  // ===== ACT 1 BOSSES =====
  boss_hexaghost: {
    id:'boss_hexaghost', name:'六芒星焚毁者 [第1幕首领]', sprite:'./assets/enemies/boss_hexa.png', hp:[185,195], isBoss:true,
    nextIntent(e, turn, c) {
      if (turn === 1) return { type:'buff', label:'六芒点亮', desc:'下回合将依据你当前生命值发动六连炙烤！', fn: () => {} };
      if (turn === 2) {
        const per = Math.max(2, Math.floor(c.player.hp / 15) + 1);
        return { type:'atk', dmg:per, hits:6, label:'六芒分炎', desc:`按当前HP比例发动 ${per}×6 打击！`, fn: ctx => { for(let i=0;i<6;i++) ctx.enemyAttack(e, per); } };
      }
      const cyc = (turn - 3) % 6;
      if (cyc === 0 || cyc === 3) return { type:'atk_debuff', dmg:6, label:'灼炎射线', desc:'6伤 + 1张系统灼伤', fn: ctx => { ctx.enemyAttack(e,6); ctx.addCardToDiscard('st_burn'); } };
      if (cyc === 1 || cyc === 4) return { type:'atk', dmg:5, hits:2, label:'双星撞击', fn: ctx => { ctx.enemyAttack(e,5); ctx.enemyAttack(e,5); } };
      if (cyc === 2) return { type:'buff_blk', blk:12, label:'恒星聚炎', desc:'+1 火力，+12 护盾', fn: ctx => { ctx.enemyGainStatus(e,'str',1); ctx.enemyGainBlock(e,12); } };
      return { type:'atk_debuff', dmg:3, hits:6, label:'地狱熔炉', desc:'3×6 伤 + 洗入 2 张高热灼伤+！', fn: ctx => { for(let i=0;i<6;i++) ctx.enemyAttack(e,3); ctx.addCardToDiscard('st_burn_p'); ctx.addCardToDiscard('st_burn_p'); } };
    }
  },
  boss_guardian: {
    id:'boss_guardian', name:'重装守护者 Mk-IV [第1幕首领]', sprite:'./assets/enemies/boss_guard.png', hp:[180,190], isBoss:true,
    init(e) { e.mode = 'offense'; e.modeShiftMax = 26; e.modeShift = 26; },
    onDamaged(e, dmg, c) {
      if (e.mode === 'offense') {
        e.modeShift -= dmg;
        if (e.modeShift <= 0) {
          e.mode = 'defense';
          e.status.thorns = (e.status.thorns || 0) + 2;
          c.enemyGainBlock(e, 18);
          e.defTurn = 0;
          e.intent = { type:'atk', dmg:9, label:'防御展开·铁幕反击', desc:'已切换防御形态(+2反伤,+18盾)！', fn: ctx => ctx.enemyAttack(e, 9) };
          c.log(`${e.name} 触发形态切换！进入防御姿态并获得 18 护盾与 2 反伤！`);
        }
      }
    },
    nextIntent(e, turn) {
      if (e.mode === 'defense') {
        e.defTurn = (e.defTurn || 0) + 1;
        if (e.defTurn === 1) return { type:'atk', dmg:9, label:'铁甲滚压', fn: c => c.enemyAttack(e, 9) };
        return {
          type:'atk', dmg:7, hits:2, label:'双联猛击·切换攻态',
          desc:'7×2 伤害并解除反伤恢复进攻形态',
          fn: c => {
            c.enemyAttack(e,7); c.enemyAttack(e,7);
            e.mode = 'offense'; e.status.thorns = 0;
            e.modeShiftMax += 8; e.modeShift = e.modeShiftMax;
          }
        };
      }
      const cyc = (turn - 1) % 4;
      if (cyc === 0) return { type:'blk', blk:7, label:'能量充能', fn: c => c.enemyGainBlock(e, 7) };
      if (cyc === 1) return { type:'atk', dmg:24, label:'歼星重炮', desc:'高伤单发重炮！累积伤害打断其形态！', fn: c => c.enemyAttack(e, 24) };
      if (cyc === 2) return { type:'debuff', label:'排热脉冲', desc:'施加 2 虚弱 + 2 易伤', fn: c => { c.debuffPlayer('weak',2); c.debuffPlayer('vuln',2); } };
      return { type:'atk', dmg:5, hits:4, label:'旋风扫射', fn: c => { for(let i=0;i<4;i++) c.enemyAttack(e, 5); } };
    }
  },

  // ===== ACT 2 NORMALS =====
  chosen: {
    id:'chosen', name:'绯红裁决者', sprite:'./assets/enemies/gunship.png', hp:[82,88],
    nextIntent(e, turn) {
      if (turn === 2) return { type:'debuff', label:'星咒烙印', desc:'获得【咒印】：打非攻击牌洗入晕眩', fn: c => c.debuffPlayer('hex', 1) };
      if (turn % 2 === 1) return { type:'atk', dmg:15, label:'裁决光刃', fn: c => c.enemyAttack(e,15) };
      return { type:'atk_debuff', dmg:11, label:'削弱打击', desc:'11伤 + 2层虚弱', fn: c => { c.enemyAttack(e,11); c.debuffPlayer('weak',2); } };
    }
  },
  spheric: {
    id:'spheric', name:'星环壁垒舰', sprite:'./assets/enemies/ring_elite.png', hp:[24,26],
    init(e) { e.block = 38; e.status.barricade = 1; e.status.artifact = 2; },
    nextIntent(e, turn) {
      if (turn === 1) return { type:'blk', blk:15, label:'矩阵加固', desc:'护盾不会消失！', fn: c => c.enemyGainBlock(e,15) };
      if (turn === 2) return { type:'atk_debuff', dmg:10, label:'脆弱脉冲', desc:'10伤 + 3脆弱', fn: c => { c.enemyAttack(e,10); c.debuffPlayer('frail',3); } };
      return { type:'atk', dmg:10, hits:2, label:'双联穿甲', fn: c => { c.enemyAttack(e,10); c.enemyAttack(e,10); } };
    }
  },
  byrd: {
    id:'byrd', name:'暗星蜂群机', sprite:'./assets/enemies/scout_b.png', hp:[22,26],
    nextIntent(e, turn) {
      if (turn % 3 === 0) return { type:'buff', label:'编队齐鸣', desc:'+1 火力', fn: c => c.enemyGainStatus(e,'str',1) };
      return { type:'atk', dmg:2, hits:3, label:'速射蜂群', fn: c => { for(let i=0;i<3;i++) c.enemyAttack(e,2); } };
    }
  },
  centurion: {
    id:'centurion', name:'星盟重盾舰', sprite:'./assets/enemies/cyber_elite.png', hp:[72,78],
    nextIntent(e, turn, c) {
      if (turn % 2 === 0 && c.aliveEnemies().length > 1) {
        return { type:'blk', blk:15, label:'联合护盾', desc:'为所有友军提供 15 护盾', fn: ctx => ctx.aliveEnemies().forEach(en => ctx.enemyGainBlock(en, 15)) };
      }
      return { type:'atk', dmg:13, label:'重盾猛击', fn: ctx => ctx.enemyAttack(e,13) };
    }
  },
  mystic: {
    id:'mystic', name:'绯红修复艇', sprite:'./assets/enemies/striker_b.png', hp:[48,54],
    nextIntent(e, turn, c) {
      const wounded = c.aliveEnemies().some(en => en.hp < en.maxHp - 12);
      if (wounded && turn % 2 === 0) return { type:'buff', label:'纳米修复', desc:'全体敌机回复 14 HP', fn: ctx => ctx.aliveEnemies().forEach(en => ctx.enemyHeal(en, 14)) };
      if (turn % 3 === 1) return { type:'buff', label:'战意增幅', desc:'全体敌机 +2 火力', fn: ctx => ctx.aliveEnemies().forEach(en => ctx.enemyGainStatus(en,'str',2)) };
      return { type:'atk_debuff', dmg:8, label:'虚弱光束', desc:'8伤 + 2脆弱', fn: ctx => { ctx.enemyAttack(e,8); ctx.debuffPlayer('frail',2); } };
    }
  },

  // ===== ACT 2 ELITES =====
  elite_slaver_r: {
    id:'elite_slaver_r', name:'暗星枷锁舰 [精英]', sprite:'./assets/enemies/striker.png', hp:[44,48], isElite:true,
    nextIntent(e, turn) {
      if (turn === 1) return { type:'atk', dmg:10, label:'突袭穿刺', fn: c => c.enemyAttack(e,10) };
      if (turn === 2) return { type:'atk_debuff', dmg:8, label:'破甲锁链', desc:'8伤 + 2层易伤', fn: c => { c.enemyAttack(e,8); c.debuffPlayer('vuln',2); } };
      return { type:'atk', dmg:12, label:'连环斩击', fn: c => c.enemyAttack(e,12) };
    }
  },
  elite_slaver_m: {
    id:'elite_slaver_m', name:'暗星督战队 [精英]', sprite:'./assets/enemies/gunship_b.png', hp:[50,56], isElite:true,
    nextIntent(e, turn) {
      return { type:'atk_debuff', dmg:8, label:'裂伤鞭笞', desc:'8伤 + 1张装甲破损', fn: c => { c.enemyAttack(e,8); c.addCardToDiscard('st_wound'); } };
    }
  },
  elite_slaver_b: {
    id:'elite_slaver_b', name:'暗星干扰舰 [精英]', sprite:'./assets/enemies/interceptor.png', hp:[42,46], isElite:true,
    nextIntent(e, turn) {
      if (turn % 2 === 0) return { type:'atk_debuff', dmg:8, label:'力场压制', desc:'8伤 + 2层虚弱', fn: c => { c.enemyAttack(e,8); c.debuffPlayer('weak',2); } };
      return { type:'atk', dmg:10, label:'激光突刺', fn: c => c.enemyAttack(e,10) };
    }
  },
  elite_stabbing: {
    id:'elite_stabbing', name:'极速穿刺机 [精英]', sprite:'./assets/enemies/cyber_elite.png', hp:[136,146], isElite:true,
    init(e) { e.stabCount = 2; },
    nextIntent(e, turn) {
      if (turn % 3 === 0) return { type:'atk', dmg:18, label:'单发贯通', desc:'18伤（若掉血则洗入伤口）', fn: c => { if(c.enemyAttack(e,18)>0) c.addCardToDiscard('st_wound'); } };
      const hits = e.stabCount;
      return {
        type:'atk', dmg:5, hits, label:`极速连刺 ×${hits}`,
        desc:`5×${hits} 伤（每回合次数递增！掉血洗入伤口）`,
        fn: c => {
          let hpLost = 0;
          for(let i=0;i<hits;i++) hpLost += c.enemyAttack(e, 5);
          if (hpLost > 0) c.addCardToDiscard('st_wound');
          e.stabCount = Math.min(6, e.stabCount + 1);
        }
      };
    }
  },

  // ===== ACT 2 BOSSES =====
  boss_collector: {
    id:'boss_collector', name:'量子收藏家 [第2幕首领]', sprite:'./assets/enemies/boss_archon.png', hp:[235,250], isBoss:true,
    nextIntent(e, turn, c) {
      const minions = c.aliveEnemies().filter(en => en !== e).length;
      if (turn === 1 || (minions === 0 && turn % 3 === 1)) {
        return { type:'summon', label:'召唤星火侍从', desc:'召唤 2 台护卫机！', fn: ctx => { ctx.spawnEnemy('torch_head'); ctx.spawnEnemy('torch_head'); } };
      }
      if (turn === 4) {
        return { type:'debuff', label:'终极量子诅咒', desc:'施加 2 虚弱 + 2 脆弱 + 2 易伤！', fn: ctx => { ctx.debuffPlayer('weak',2); ctx.debuffPlayer('frail',2); ctx.debuffPlayer('vuln',2); } };
      }
      if (turn % 3 === 0) {
        return { type:'buff_blk', blk:12, label:'收藏家号令', desc:'全体友军 +2 火力，自身 +12 护盾', fn: ctx => { ctx.enemyGainBlock(e,12); ctx.aliveEnemies().forEach(en=>ctx.enemyGainStatus(en,'str',2)); } };
      }
      return { type:'atk', dmg:16, label:'星炎冲击', fn: ctx => ctx.enemyAttack(e,16) };
    }
  },
  torch_head: {
    id:'torch_head', name:'星火护卫机', sprite:'./assets/enemies/scout.png', hp:[30,34],
    nextIntent(e) { return { type:'atk', dmg:7, label:'火焰冲撞', fn: c => c.enemyAttack(e,7) }; }
  },
  boss_automaton: {
    id:'boss_automaton', name:'超能战神机甲 [第2幕首领]', sprite:'./assets/enemies/boss_auto.png', hp:[250,265], isBoss:true,
    init(e) { e.status.artifact = 3; },
    nextIntent(e, turn) {
      const cyc = (turn - 1) % 7;
      if (cyc === 0) return { type:'summon', label:'部署量子球体', desc:'召唤 2 台充能护盾球', fn: c => { c.spawnEnemy('bronze_orb'); c.spawnEnemy('bronze_orb'); } };
      if (cyc === 1 || cyc === 3) return { type:'atk', dmg:8, hits:2, label:'双联脉冲', fn: c => { c.enemyAttack(e,8); c.enemyAttack(e,8); } };
      if (cyc === 2 || cyc === 4) return { type:'buff_blk', blk:10, label:'核心增压', desc:'+2 火力，+10 护盾', fn: c => { c.enemyGainStatus(e,'str',2); c.enemyGainBlock(e,10); } };
      if (cyc === 5) return { type:'atk', dmg:40, label:'⚠ 超能毁灭炮', desc:'超致命 40 点高能主炮！务必叠满护盾！下回合将过热宕机。', fn: c => c.enemyAttack(e,40) };
      return { type:'sleep', label:'⚡ 核心过热宕机', desc:'超能毁灭炮后过热宕机，本回合无法行动！抓住时机全力反击！', fn: () => {} };
    }
  },
  bronze_orb: {
    id:'bronze_orb', name:'青铜充能球', sprite:'./assets/enemies/scout_b.png', hp:[36,42],
    nextIntent(e, turn) {
      if (turn % 2 === 0) return { type:'blk', blk:10, label:'支援护盾', desc:'为首领提供 10 护盾', fn: c => { const b=c.aliveEnemies().find(x=>x.isBoss)||e; c.enemyGainBlock(b,10); } };
      return { type:'atk', dmg:7, label:'激光束', fn: c => c.enemyAttack(e,7) };
    }
  },

  // ===== ACT 3 NORMALS =====
  orb_walker: {
    id:'orb_walker', name:'恒星漫步机', sprite:'./assets/enemies/gunship.png', hp:[92,98],
    init(e) { e.status.ritual = 3; },
    nextIntent(e, turn) {
      if (turn % 2 === 1) return { type:'atk_debuff', dmg:11, label:'日珥焚烧', desc:'11伤 + 洗入 1 张灼伤', fn: c => { c.enemyAttack(e,11); c.addCardToDiscard('st_burn'); } };
      return { type:'atk', dmg:16, label:'等离子爪击', fn: c => c.enemyAttack(e,16) };
    }
  },
  spiker: {
    id:'spiker', name:'刺棘反伤舰', sprite:'./assets/enemies/raider_b.png', hp:[52,58],
    init(e) { e.status.thorns = 4; },
    nextIntent(e, turn) {
      if (turn % 2 === 0) return { type:'buff', label:'尖刺延伸', desc:'+2 反伤荆棘', fn: c => c.enemyGainStatus(e,'thorns',2) };
      return { type:'atk', dmg:9, label:'荆棘撞击', fn: c => c.enemyAttack(e,9) };
    }
  },
  darkling: {
    id:'darkling', name:'暗影双子舰', sprite:'./assets/enemies/interceptor.png', hp:[52,58],
    nextIntent(e, turn) {
      if (turn % 3 === 0) return { type:'blk', blk:12, label:'暗影护壁', fn: c => c.enemyGainBlock(e,12) };
      return { type:'atk', dmg:9, hits:2, label:'双影斩', fn: c => { c.enemyAttack(e,9); c.enemyAttack(e,9); } };
    }
  },
  transient: {
    id:'transient', name:'虚空瞬息体', sprite:'./assets/enemies/cyber_elite.png', hp:[180,190],
    init(e) { e.status.shifting = 1; e.status.fading = 5; },
    nextIntent(e, turn) {
      const d = 24 + (turn - 1) * 8;
      return { type:'atk', dmg:d, label:'坍缩冲击', desc:'每受 1 点伤本回合-1火力！5回合后自行消散', fn: c => { c.enemyAttack(e,d); e.status.fading--; if(e.status.fading<=0){ e.hp=0; c.log(`${e.name} 已在虚空中消散！`); } } };
    }
  },

  // ===== ACT 3 ELITES =====
  elite_gianthead: {
    id:'elite_gianthead', name:'时空巨首 [第3幕精英]', sprite:'./assets/enemies/ring_elite.png', hp:[275,295], isElite:true,
    init(e) { e.status.slow = 1; e.countdown = 4; },
    nextIntent(e, turn) {
      if (e.countdown > 1) {
        const left = e.countdown;
        return { type:'atk', dmg:13, label:`倒计时 ${left}...`, desc:'具有【迟缓】：本回合每打1张牌它多受10%伤害！', fn: c => { c.enemyAttack(e,13); e.countdown--; } };
      }
      const d = 36 + Math.max(0, turn - 4) * 5;
      return { type:'atk', dmg:d, label:'⏰ 审判降临', desc:`每回合伤害递增！利用连击叠加迟缓击杀！`, fn: c => c.enemyAttack(e,d) };
    }
  },
  elite_nemesis: {
    id:'elite_nemesis', name:'虚空幻影 [第3幕精英]', sprite:'./assets/enemies/gunship_b.png', hp:[165,175], isElite:true,
    nextIntent(e, turn) {
      if (turn % 2 === 1) {
        return {
          type:'atk_debuff', dmg:7, hits:3, label:'幽影三连 + 相位虚化',
          desc:'下回合将获得【无实体】(所有伤害降为1) + 洗入灼伤！',
          fn: c => {
            for(let i=0;i<3;i++) c.enemyAttack(e,7);
            c.addCardToDiscard('st_burn'); c.addCardToDiscard('st_burn');
            e.status.intangible = 1;
          }
        };
      }
      return { type:'atk', dmg:32, label:'虚空死镰', desc:'本回合无实体免疫爆发，准备防御 32 伤！', fn: c => c.enemyAttack(e,32) };
    }
  },

  // ===== ACT 3 FINAL BOSSES =====
  boss_timeeater: {
    id:'boss_timeeater', name:'时空吞噬者·克洛诺斯 [终焉首领]', sprite:'./assets/enemies/boss_chrono.png', hp:[350,370], isBoss:true,
    init(e) { e.timeWarp = 0; e.hasted = false; },
    nextIntent(e, turn) {
      if (!e.hasted && e.hp <= e.maxHp * 0.5) {
        return {
          type:'buff', label:'⏳ 时间回溯', desc:'回复至 50% HP 并清除自身所有负面状态！',
          fn: c => {
            e.hasted = true;
            e.hp = Math.max(e.hp, Math.floor(e.maxHp * 0.5));
            e.status.vuln = 0; e.status.weak = 0; e.status.poison = 0;
            c.enemyGainBlock(e, 24);
            c.log(`${e.name} 发动时间回溯！清除所有负面效果并恢复半血！`);
          }
        };
      }
      const cyc = (turn - 1) % 3;
      if (cyc === 0) return { type:'atk', dmg:7, hits:3, label:'时隙连斩', desc:'【时钟法则】每打出12张牌强制结束回合并使Boss+2火力！', fn: c => { for(let i=0;i<3;i++) c.enemyAttack(e,7); } };
      if (cyc === 1) return { type:'atk_debuff', dmg:26, label:'重击降维', desc:'26伤 + 1虚弱 + 1脆弱 + 2张粘液', fn: c => { c.enemyAttack(e,26); c.debuffPlayer('weak',1); c.debuffPlayer('frail',1); c.addCardToDiscard('st_slimed'); c.addCardToDiscard('st_slimed'); } };
      return { type:'blk_debuff', blk:20, label:'时空涟漪', desc:'+20护盾 + 施加 2 虚弱与 2 易伤', fn: c => { c.enemyGainBlock(e,20); c.debuffPlayer('weak',2); c.debuffPlayer('vuln',2); } };
    }
  },
  boss_awakened: {
    id:'boss_awakened', name:'觉醒星神·摩根零号 [终焉首领]', sprite:'./assets/enemies/boss_morgan.png', hp:[205,220], isBoss:true,
    init(e) { e.phase = 1; e.status.curiosity = 2; e.status.regen = 5; },
    onPhaseDeath(e, c) {
      if (e.phase === 1) {
        e.phase = 2;
        e.maxHp = Math.round(e.maxHp * 1.05);
        e.hp = e.maxHp;
        e.status.curiosity = 0;
        e.status.vuln = 0; e.status.weak = 0; e.status.poison = 0;
        e.status.regen = 8;
        e.name = '摩根零号·星神觉醒 [二阶段]';
        e.intent = {
          type: 'buff',
          label: '✦ 核心重构·觉醒中',
          desc: '二阶段核心重塑中（本回合不攻击），下回合发动终焉弹幕！',
          fn: () => {}
        };
        c.log('⚠ 摩根零号核心重构！进入第二阶段【星神觉醒】！！');
        AudioSFX.stance('wrath');
        return true; // prevented death
      }
      return false;
    },
    nextIntent(e, turn) {
      if (e.phase === 1) {
        if (turn % 2 === 1) return { type:'atk', dmg:18, label:'星神斩击', desc:'【好奇2】每打出能力牌Boss永久+2火力！', fn: c => c.enemyAttack(e,18) };
        return { type:'atk', dmg:6, hits:4, label:'灵魂连击', fn: c => { for(let i=0;i<4;i++) c.enemyAttack(e,6); } };
      }
      // Phase 2
      if (turn % 3 === 1) return { type:'atk', dmg:34, label:'终焉暗星炮', fn: c => c.enemyAttack(e,34) };
      if (turn % 3 === 2) return { type:'atk_debuff', dmg:16, label:'虚空侵蚀', desc:'16伤 + 洗入 2 张晕眩', fn: c => { c.enemyAttack(e,16); c.addCardToDiscard('st_dazed'); c.addCardToDiscard('st_dazed'); } };
      return { type:'atk', dmg:10, hits:3, label:'星海天罚', fn: c => { for(let i=0;i<3;i++) c.enemyAttack(e,10); } };
    }
  },

  // ===== ACT 4 HIDDEN CORE BOSS (SLAY THE SPIRE HEART-STYLE) =====
  boss_spire_core: {
    id:'boss_spire_core', name:'星海终焉核 [第4幕·隐藏终极]', sprite:'./assets/enemies/boss_morgan.png',
    spriteFilter:'hue-rotate(-38deg) saturate(1.68) contrast(1.12)',
    hp:[520,520], isBoss:true, isHeart:true,
    init(e) {
      e.invincibleCap = 180;
      e.status.invincible = 180;
      e.status.beatOfDeath = 1;
      e.buffCount = 0;
    },
    nextIntent(e, turn) {
      if (turn === 1) {
        return {
          type:'debuff', label:'⚠ 终焉威压',
          desc:'施加 2 虚弱 + 2 脆弱 + 2 易伤，并向抽牌堆洗入灼伤/伤口/晕眩/粘液！',
          fn: c => {
            c.debuffPlayer('weak', 2);
            c.debuffPlayer('frail', 2);
            c.debuffPlayer('vuln', 2);
            ['st_burn', 'st_wound', 'st_dazed', 'st_slimed'].forEach(cid => c.addCardToDrawRandom(cid));
          }
        };
      }
      const cyc = (turn - 2) % 3;
      if (cyc === 0) {
        return {
          type:'atk', dmg:2, hits:12, label:'💥 星脉弹幕 2×12',
          desc:'12 连发高频弹幕！极度考验护盾与虚弱压制！',
          fn: c => { for (let i = 0; i < 12; i++) c.enemyAttack(e, 2); }
        };
      }
      if (cyc === 1) {
        return {
          type:'atk', dmg:42, label:'☄️ 终焉湮灭炮',
          desc:'42 点超高单发核爆炮击！务必叠满护盾或开启无实体！',
          fn: c => c.enemyAttack(e, 42)
        };
      }
      return {
        type:'buff', label:'💓 终焉核心律动',
        desc:'清除负火力，永久 +2 火力，并逐步强化护甲与心跳反伤！',
        fn: c => {
          e.buffCount = (e.buffCount || 0) + 1;
          if ((e.status.str || 0) < 0) {
            const cleared = -e.status.str;
            e.status.str = 0;
            if ((e.status.strBack || 0) > 0) {
              e.status.strBack = Math.max(0, e.status.strBack - cleared);
            }
          }
          c.enemyGainStatus(e, 'str', 2);
          if (e.buffCount === 1) c.enemyGainStatus(e, 'artifact', 2);
          else if (e.buffCount === 2) { e.status.beatOfDeath = (e.status.beatOfDeath || 1) + 1; c.log('💓 星海终焉核心跳加速！每次出牌反伤 +1！'); }
          else if (e.buffCount >= 3) c.enemyGainStatus(e, 'str', 6);
        }
      };
    }
  }
};

const BOSS_INTEL = {
  boss_hexaghost: '第 2 回合依当前生命发动 6 连炙烤，随后高频洗入「灼伤」；建议备足持续输出与高额护盾！',
  boss_guardian: '第 2 回合蓄力 24 伤歼星重炮，累积伤害可打断并迫使其切换防御反伤态；注意留足爆发与防反伤手段！',
  boss_collector: '召唤 2 台星火护卫并施加全体减益与友军火力增幅；优先准备 AoE 清场与爆发能力！',
  boss_automaton: '自带 3 层人工制品，第 6 回合发动 40 伤超能毁灭炮后第 7 回合过热宕机；务必留好满额护盾！',
  boss_timeeater: '每打出 12 张牌强制结束回合且 Boss +2 火力，半血触发时间回溯清负面；高单卡质量优于高频杂耍！',
  boss_awakened: '一阶段每打能力牌永久 +2 火力，击破后二阶段星神觉醒满血复活！谨慎规划能力牌与爆发节奏！',
  boss_spire_core: '隐藏终极首领！每回合受击上限 180 血，且你每打 1 张牌承受心跳反伤！交替释放 2×12 弹幕与 42 伤湮灭炮！',
};

const ENCOUNTERS = {
  1: {
    easy: [['cultist'], ['jaw_worm'], ['louse_a','louse_b']],
    normal: [['slime_m','louse_a'], ['looter'], ['fungi_drone','fungi_drone'], ['cultist','louse_b'], ['jaw_worm','louse_a']],
    elite: [['elite_nob'], ['elite_sentry','elite_sentry','elite_sentry'], ['elite_lagavulin']],
    boss: [['boss_hexaghost'], ['boss_guardian']]
  },
  2: {
    easy: [['chosen'], ['byrd','byrd','byrd']],
    normal: [['centurion','mystic'], ['spheric'], ['chosen','louse_b'], ['looter','mystic']],
    elite: [['elite_slaver_r','elite_slaver_m','elite_slaver_b'], ['elite_stabbing']],
    boss: [['boss_collector'], ['boss_automaton']]
  },
  3: {
    easy: [['orb_walker'], ['darkling','darkling']],
    normal: [['spiker','orb_walker'], ['transient'], ['darkling','spiker','louse_a']],
    elite: [['elite_gianthead'], ['elite_nemesis']],
    boss: [['boss_timeeater'], ['boss_awakened','cultist']]
  }
};

function createScaledEnemy(tid, idx, act, kind, asc, hextechEnabled = false, randFn = Math.random, isSummon = false) {
  const effAct = ((act - 1) % 3) + 1;
  const endlessLoop = Math.floor((act - 1) / 3);
  const hxActMult = hextechEnabled ? (effAct === 1 ? 1.03 : effAct === 2 ? 1.08 : 1.12) : 1.0;
  const hpMult = (1 + asc * 0.045 + endlessLoop * 0.45) * (kind === 'boss' && asc >= 4 ? 1.08 : 1) * hxActMult;
  const tpl = ENEMY_TEMPLATES[tid];
  const baseHp = tpl.hp[0] + Math.floor(randFn() * (tpl.hp[1] - tpl.hp[0] + 1));
  const maxHp = Math.round(baseHp * hpMult);
  const enemy = {
    uid: `${tid}_${idx}_${Date.now()}_${Math.floor(randFn() * 1e6).toString(36)}`,
    tid,
    name: tpl.name,
    sprite: tpl.sprite,
    spriteFilter: tpl.spriteFilter || '',
    hp: maxHp,
    maxHp,
    block: 0,
    isElite: !!tpl.isElite,
    isBoss: !!tpl.isBoss,
    isHeart: !!tpl.isHeart,
    isSummon: !!isSummon,
    slotIndex: idx,
    seed: Math.floor(randFn() * 99),
    status: {},
    intent: null,
  };
  if (asc >= 3 && (enemy.isElite || enemy.isBoss)) enemy.status.str = (enemy.status.str || 0) + 1;
  if (asc >= 7 && !enemy.isElite && !enemy.isBoss) enemy.status.str = (enemy.status.str || 0) + 1;
  if (asc >= 8 && enemy.isElite) enemy.block += 8;
  if (asc >= 10 && enemy.isBoss) enemy.status.str = (enemy.status.str || 0) + 1;
  if (endlessLoop > 0 && !enemy.isHeart) enemy.status.str = (enemy.status.str || 0) + endlessLoop * 2;
  if (tpl.init) tpl.init(enemy);
  if (enemy.isHeart && asc >= 5) enemy.status.beatOfDeath = 2;
  return enemy;
}

function spawnEncounterEnemies(act, kind, floor, asc, forcedGroup = null, hextechEnabled = false, randFn = Math.random) {
  const effAct = ((act - 1) % 3) + 1;
  const pool = ENCOUNTERS[effAct][kind] || ENCOUNTERS[1].normal;
  const group = (Array.isArray(forcedGroup) && forcedGroup.length)
    ? forcedGroup
    : pool[Math.floor(randFn() * pool.length)];
  return group.map((tid, idx) => createScaledEnemy(tid, idx, act, kind, asc, hextechEnabled, randFn, false));
}
