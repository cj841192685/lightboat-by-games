// Complete Slay the Spire-grade Card Library (115+ cards across 4 classes + 14 Pilot Signatures + Colorless + Status/Curse)
// Every card supports base and upgraded (+) forms, keywords (exhaust, innate, ethereal, retain, unplayable), and dynamic description formatting.

const CARDS = {
  // =========================================================================
  // 14 PILOT SIGNATURE CARDS
  // =========================================================================
  sig_roy: {
    id:'sig_roy', name:'希望觉醒', cls:'ironclad', rarity:'special', type:'attack', target:'enemy', icon:'🌟',
    cost:1, dmg:9, up:{ dmg:13 },
    desc:'造成 {dmg} 伤害。随机将手牌 1 张牌本场升级为 +，抽 1 张牌。',
    fx: (ctx, u) => { ctx.hitTarget(u ? 13 : 9); ctx.upgradeRandomHand(1); ctx.draw(1); }
  },
  sig_balier: {
    id:'sig_balier', name:'蛮牛冲撞', cls:'ironclad', rarity:'special', type:'attack', target:'enemy', icon:'🐂',
    cost:1, blk:6, up:{ blk:10 },
    desc:'获得 {blk} 护盾，再造成等同于你当前护盾值的伤害。',
    fx: (ctx, u) => { ctx.gainBlock(u ? 10 : 6); ctx.hitTarget(ctx.player.block, { isBodySlam: true }); }
  },
  sig_brad: {
    id:'sig_brad', name:'高能爆弹', cls:'ironclad', rarity:'special', type:'attack', target:'all', icon:'💣',
    cost:1, dmg:12, exhaust:true, up:{ dmg:17 },
    desc:'对全体造成 {dmg} 伤害并施加 1 层易伤，抽 1 张牌。消耗。',
    descUp:'对全体造成 {dmg} 伤害并施加 <span class="val-up">2</span> 层易伤，抽 1 张牌。消耗。',
    fx: (ctx, u) => { ctx.hitAll(u ? 17 : 12); ctx.debuffAll('vuln', u ? 2 : 1); ctx.draw(1); }
  },
  sig_clark: {
    id:'sig_clark', name:'灰烬协议', cls:'ironclad', rarity:'special', type:'skill', target:'self', icon:'🔥',
    cost:0, exhaust:true, up:{ draw:3 },
    desc:'选择消耗手牌 1 张牌，获得 +2 能量并抽 {m} 张牌。消耗。',
    m: u => u ? 3 : 2,
    fx: (ctx, u) => {
      ctx.pickHandCard('选择 1 张手牌消耗', (idx) => {
        if (idx >= 0) ctx.exhaustFromHand(idx);
        ctx.gainEnergy(2);
        ctx.draw(u ? 3 : 2);
      });
    }
  },
  sig_lia: {
    id:'sig_lia', name:'量子折射', cls:'silent', rarity:'special', type:'skill', target:'self', icon:'💠',
    cost:1, blk:7, up:{ blk:10 },
    desc:'获得 {blk} 护盾。弃掉 1 张手牌，下回合额外抽 1 张牌。',
    descUp:'获得 {blk} 护盾。弃掉 1 张手牌，下回合额外抽 <span class="val-up">2</span> 张牌。',
    fx: (ctx, u) => {
      ctx.gainBlock(u ? 10 : 7);
      ctx.addPlayerStatus('drawNext', u ? 2 : 1);
      ctx.pickHandCard('选择 1 张手牌弃掉', (idx) => { if (idx >= 0) ctx.discardFromHand(idx); });
    }
  },
  sig_mirna: {
    id:'sig_mirna', name:'天蝎毒针', cls:'silent', rarity:'special', type:'skill', target:'enemy', icon:'🦂',
    cost:1, up:{ m:8 },
    desc:'施加 {m} 层腐蚀与 1 层虚弱，抽 1 张牌。',
    descUp:'施加 {m} 层腐蚀与 <span class="val-up">2</span> 层虚弱，抽 1 张牌。',
    m: u => u ? 8 : 5,
    fx: (ctx, u) => { ctx.debuffTarget('poison', u ? 8 : 5); ctx.debuffTarget('weak', u ? 2 : 1); ctx.draw(1); }
  },
  sig_rosina: {
    id:'sig_rosina', name:'双子连携', cls:'silent', rarity:'special', type:'skill', target:'self', icon:'♊',
    cost:1, up:{ cost:0 },
    desc:'抽 2 张牌并弃 1 张。若弃掉攻击牌，向手牌加入 2 张「脉冲飞刃」。',
    fx: (ctx, u) => {
      ctx.draw(2);
      ctx.pickHandCard('选择 1 张手牌弃掉', (idx) => {
        if (idx >= 0) {
          const card = ctx.combat.hand[idx];
          ctx.discardFromHand(idx);
          if (card && CARDS[card.id]?.type === 'attack') {
            ctx.addTempCardToHand('si_shiv', 2);
          }
        }
      });
    }
  },
  sig_mar: {
    id:'sig_mar', name:'猎杀印记', cls:'silent', rarity:'special', type:'attack', target:'enemy', icon:'🩸',
    cost:1, dmg:6, up:{ dmg:9 },
    desc:'造成 {dmg} 伤害，向手牌加入 2 张 0 费「脉冲飞刃」。',
    descUp:'造成 {dmg} 伤害，向手牌加入 <span class="val-up">3</span> 张 0 费「脉冲飞刃」。',
    fx: (ctx, u) => { ctx.hitTarget(u ? 9 : 6); ctx.addTempCardToHand('si_shiv', u ? 3 : 2); }
  },
  sig_natalie: {
    id:'sig_natalie', name:'超频倾泻', cls:'defect', rarity:'special', type:'skill', target:'self', icon:'⚡',
    cost:1, up:{ cost:0 },
    desc:'生成 1 枚闪电僚机并激发最前僚机 1 次，抽 1 张牌。',
    fx: (ctx) => { ctx.channelOrb('lightning'); ctx.evokeOrb(1); ctx.draw(1); }
  },
  sig_tardis: {
    id:'sig_tardis', name:'预知引爆', cls:'defect', rarity:'special', type:'skill', target:'self', icon:'💥',
    cost:1, up:{ m:3 },
    desc:'生成 1 枚闪电僚机，激发最前僚机 1 次，星图占卜 {m} 张。',
    m: u => u ? 3 : 2,
    fx: (ctx, u) => { ctx.channelOrb('lightning'); ctx.evokeOrb(1); ctx.scry(u ? 3 : 2); }
  },
  sig_debbie: {
    id:'sig_debbie', name:'质能重构', cls:'defect', rarity:'special', type:'skill', target:'self', icon:'🧬',
    cost:1, up:{ cost:0 },
    desc:'生成 1 枚随机僚机，并向手牌加入 1 张本回合 0 费的随机星核牌。',
    fx: (ctx) => {
      const types = ['lightning', 'frost', 'dark'];
      const rFn = ctx.rng || Math.random;
      ctx.channelOrb(types[Math.floor(rFn() * types.length)]);
      ctx.addRandomClassCardToHand('defect', true);
    }
  },
  sig_luoji: {
    id:'sig_luoji', name:'黑暗森林咒语', cls:'watcher', rarity:'special', type:'attack', target:'enemy', icon:'🌌',
    cost:1, dmg:8, up:{ dmg:11, m:5 },
    desc:'造成 {dmg} 伤害并获得 {m} 点威慑值。若处于「执剑神性」，改为对全体造成 2 次伤害！',
    m: u => u ? 5 : 4,
    fx: (ctx, u) => {
      const d = u ? 11 : 8;
      if (ctx.combat.stance === 'divinity') {
        ctx.hitAll(d);
        ctx.hitAll(d);
      } else {
        ctx.hitTarget(d);
      }
      ctx.gainMantra(u ? 5 : 4);
    }
  },
  sig_elena: {
    id:'sig_elena', name:'铃兰绽放', cls:'watcher', rarity:'special', type:'attack', target:'enemy', icon:'🌸',
    cost:1, dmg:8, up:{ dmg:11, m:6 },
    desc:'造成 {dmg} 伤害，回复 {m} HP（溢出转等量护盾）。若已在「暴走」改为退出姿态并抽 1 张牌，否则进入「暴走」。',
    m: u => u ? 6 : 4,
    fx: (ctx, u) => {
      ctx.hitTarget(u ? 11 : 8);
      ctx.healPlayer(u ? 6 : 4, true);
      if (ctx.combat.stance === 'wrath') {
        ctx.enterStance('none');
        ctx.draw(1);
      } else {
        ctx.enterStance('wrath');
      }
    }
  },
  sig_victoria: {
    id:'sig_victoria', name:'银河掠夺', cls:'watcher', rarity:'special', type:'attack', target:'enemy', icon:'💰',
    cost:1, dmg:10, blk:4, retain:true, up:{ dmg:14, blk:6, m:20 },
    desc:'保留。造成 {dmg} 伤害并获得 {blk} 护盾，同时获取 {m} 星币（若斩杀则星币翻倍）。',
    m: u => u ? 20 : 12,
    fx: (ctx, u) => {
      const killed = ctx.hitTarget(u ? 14 : 10);
      ctx.gainBlock(u ? 6 : 4);
      const g = (u ? 20 : 12) * (killed ? 2 : 1);
      ctx.gainGold(g);
    }
  },

  // =========================================================================
  // 🔴 IRONCLAD (铁壁轰炸 · 23 Cards)
  // =========================================================================
  ic_strike: { id:'ic_strike', name:'星炮打击', cls:'ironclad', rarity:'basic', type:'attack', target:'enemy', icon:'⚔', cost:1, dmg:6, up:{ dmg:9 }, desc:'造成 {dmg} 点伤害。', fx:(c,u)=>c.hitTarget(u?9:6) },
  ic_defend: { id:'ic_defend', name:'装甲防御', cls:'ironclad', rarity:'basic', type:'skill', target:'self', icon:'🛡', cost:1, blk:5, up:{ blk:8 }, desc:'获得 {blk} 点护盾。', fx:(c,u)=>c.gainBlock(u?8:5) },
  ic_bash:   { id:'ic_bash', name:'破甲重击', cls:'ironclad', rarity:'basic', type:'attack', target:'enemy', icon:'🔨', cost:2, dmg:8, up:{ dmg:10, m:3 }, m:u=>u?3:2, desc:'造成 {dmg} 伤害，施加 {m} 层易伤。', fx:(c,u)=>{ c.hitTarget(u?10:8); c.debuffTarget('vuln', u?3:2); } },
  ic_cleave: { id:'ic_cleave', name:'横扫激光', cls:'ironclad', rarity:'common', type:'attack', target:'all', icon:'🌙', cost:1, dmg:8, up:{ dmg:11 }, desc:'对全体敌人造成 {dmg} 伤害。', fx:(c,u)=>c.hitAll(u?11:8) },
  ic_twin:   { id:'ic_twin', name:'双联火炮', cls:'ironclad', rarity:'common', type:'attack', target:'enemy', icon:'⚔', cost:1, dmg:5, hits:2, up:{ dmg:7 }, desc:'造成 {dmg} × 2 次伤害。', fx:(c,u)=>{ c.hitTarget(u?7:5); c.hitTarget(u?7:5); } },
  ic_pommel: { id:'ic_pommel', name:'冲撞抽击', cls:'ironclad', rarity:'common', type:'attack', target:'enemy', icon:'💥', cost:1, dmg:9, up:{ dmg:10, m:2 }, m:u=>u?2:1, desc:'造成 {dmg} 伤害，抽 {m} 张牌。', fx:(c,u)=>{ c.hitTarget(u?10:9); c.draw(u?2:1); } },
  ic_shrug:  { id:'ic_shrug', name:'耸肩护甲', cls:'ironclad', rarity:'common', type:'skill', target:'self', icon:'🛡', cost:1, blk:8, up:{ blk:11 }, desc:'获得 {blk} 护盾，抽 1 张牌。', fx:(c,u)=>{ c.gainBlock(u?11:8); c.draw(1); } },
  ic_flex:   { id:'ic_flex', name:'过载肌肉', cls:'ironclad', rarity:'common', type:'skill', target:'self', icon:'💪', cost:0, up:{ m:4 }, m:u=>u?4:2, desc:'本回合获得 +{m} 临时火力（回合末失效）。', fx:(c,u)=>{ const n=u?4:2; c.addPlayerStatus('str', n); c.debuffPlayer('strDown', n); } },
  ic_heavy:  { id:'ic_heavy', name:'重刃歼灭', cls:'ironclad', rarity:'common', type:'attack', target:'enemy', icon:'🗡', cost:2, dmg:14, strMult:3, up:{ strMult:5 }, m:u=>u?5:3, desc:'造成 {dmg} 伤害。火力对此牌生效 {m} 倍！', fx:(c,u)=>c.hitTarget(14, { strMult: u?5:3 }) },
  ic_bodyslam:{ id:'ic_bodyslam', name:'全甲冲锋', cls:'ironclad', rarity:'common', type:'attack', target:'enemy', icon:'☄️', cost:1, up:{ cost:0 }, desc:'造成等同于你当前护盾值的伤害。', fx:(c)=>c.hitTarget(c.player.block, { isBodySlam:true }) },
  ic_truegrit:{ id:'ic_truegrit', name:'钢铁毅力', cls:'ironclad', rarity:'common', type:'skill', target:'self', icon:'🔥', cost:1, blk:7, up:{ blk:9 }, desc:'获得 {blk} 护盾，随机消耗 1 张手牌。', descUp:'获得 {blk} 护盾，<span class="val-up">自选</span>消耗 1 张手牌。', fx:(c,u)=>{ c.gainBlock(u?9:7); if(u){ c.pickHandCard('选择 1 张手牌消耗', idx=>{ if(idx>=0) c.exhaustFromHand(idx); }); } else { c.exhaustRandomHand(); } } },
  ic_inflame:{ id:'ic_inflame', name:'火力增压', cls:'ironclad', rarity:'uncommon', type:'power', target:'self', icon:'🔥', cost:1, up:{ m:3 }, m:u=>u?3:2, desc:'能力：本场战斗永久获得 +{m} 火力。', fx:(c,u)=>c.addPlayerStatus('str', u?3:2) },
  ic_metal:  { id:'ic_metal', name:'金属装甲化', cls:'ironclad', rarity:'uncommon', type:'power', target:'self', icon:'⚙', cost:1, up:{ m:4 }, m:u=>u?4:3, desc:'能力：每回合结束自动获得 {m} 点护盾。', fx:(c,u)=>c.addPlayerStatus('metallicize', u?4:3) },
  ic_fnp:    { id:'ic_fnp', name:'无痛力场', cls:'ironclad', rarity:'uncommon', type:'power', target:'self', icon:'🛡', cost:1, up:{ m:4 }, m:u=>u?4:3, desc:'能力：每当你消耗 1 张牌，获得 {m} 点护盾。', fx:(c,u)=>c.addPlayerStatus('feelNoPain', u?4:3) },
  ic_embrace:{ id:'ic_embrace', name:'暗黑汲取', cls:'ironclad', rarity:'uncommon', type:'power', target:'self', icon:'🌑', cost:2, up:{ cost:1 }, desc:'能力：每当你消耗 1 张牌，抽 1 张牌。', fx:(c)=>c.addPlayerStatus('darkEmbrace', 1) },
  ic_whirl:  { id:'ic_whirl', name:'旋风弹幕', cls:'ironclad', rarity:'uncommon', type:'attack', target:'all', icon:'🌀', cost:'X', dmg:5, up:{ dmg:8 }, desc:'消耗所有能量 X，对全体敌人造成 {dmg} × X 次伤害。', fx:(c,u,x)=>{ for(let i=0;i<x;i++) c.hitAll(u?8:5); } },
  ic_entrench:{ id:'ic_entrench', name:'绝对巩固', cls:'ironclad', rarity:'uncommon', type:'skill', target:'self', icon:'🏰', cost:2, up:{ cost:1 }, desc:'使你当前的护盾值翻倍！', fx:(c)=>c.gainBlock(c.player.block, { raw:true }) },
  ic_carnage:{ id:'ic_carnage', name:'猩红毁灭', cls:'ironclad', rarity:'uncommon', type:'attack', target:'enemy', icon:'🩸', cost:2, dmg:20, ethereal:true, up:{ dmg:28 }, desc:'虚无。造成 {dmg} 点超高伤害。', fx:(c,u)=>c.hitTarget(u?28:20) },
  ic_shock:  { id:'ic_shock', name:'震荡脉冲', cls:'ironclad', rarity:'uncommon', type:'skill', target:'all', icon:'⚡', cost:2, exhaust:true, up:{ m:5 }, m:u=>u?5:3, desc:'对全体敌人施加 {m} 层虚弱与 {m} 层易伤。消耗。', fx:(c,u)=>{ const n=u?5:3; c.debuffAll('weak', n); c.debuffAll('vuln', n); } },
  ic_battletrance:{ id:'ic_battletrance', name:'战斗狂热', cls:'ironclad', rarity:'uncommon', type:'skill', target:'self', icon:'👁', cost:0, up:{ m:4 }, m:u=>u?4:3, desc:'抽 {m} 张牌。本回合无法再通过卡牌抽牌。', fx:(c,u)=>{ c.draw(u?4:3); c.debuffPlayer('noDraw', 1); } },
  ic_demon:  { id:'ic_demon', name:'恶魔引擎', cls:'ironclad', rarity:'rare', type:'power', target:'self', icon:'😈', cost:3, up:{ m:3 }, m:u=>u?3:2, desc:'能力：每回合开始永久获得 +{m} 火力！', fx:(c,u)=>c.addPlayerStatus('demonForm', u?3:2) },
  ic_barricade:{ id:'ic_barricade', name:'星穹壁垒', cls:'ironclad', rarity:'rare', type:'power', target:'self', icon:'🧱', cost:3, up:{ cost:2 }, desc:'能力：护盾在回合开始时不再消失！', fx:(c)=>c.addPlayerStatus('barricade', 1) },
  ic_corrupt:{ id:'ic_corrupt', name:'过载腐化', cls:'ironclad', rarity:'rare', type:'power', target:'self', icon:'☠', cost:3, up:{ cost:2 }, desc:'能力：所有技能牌费用变为 0，打出后消耗！', fx:(c)=>c.addPlayerStatus('corruption', 1) },
  ic_limit:  { id:'ic_limit', name:'极限突破', cls:'ironclad', rarity:'rare', type:'skill', target:'self', icon:'🚀', cost:1, exhaust:true, up:{ exhaust:false }, desc:'使你当前的火力翻倍！消耗。', descUp:'使你当前的火力翻倍！<span class="val-up">（不再消耗）</span>', fx:(c)=>{ const s=c.player.status.str||0; if(s>0) c.addPlayerStatus('str', s); } },
  ic_offering:{ id:'ic_offering', name:'血能献祭', cls:'ironclad', rarity:'rare', type:'skill', target:'self', icon:'🩸', cost:0, exhaust:true, up:{ m:5 }, m:u=>u?5:3, desc:'失去 6 HP，获得 +2 能量并抽 {m} 张牌。消耗。', fx:(c,u)=>{ c.loseHpDirect(6); c.gainEnergy(2); c.draw(u?5:3); } },
  ic_feed:   { id:'ic_feed', name:'吞噬星核', cls:'ironclad', rarity:'rare', type:'attack', target:'enemy', icon:'🦷', cost:1, dmg:10, exhaust:true, up:{ dmg:12, m:4 }, m:u=>u?4:3, desc:'造成 {dmg} 伤害。若击杀敌人，永久 +{m} 最大生命！消耗。', fx:(c,u)=>{ if(c.hitTarget(u?12:10)) c.gainMaxHp(u?4:3); } },
  ic_fiend:  { id:'ic_fiend', name:'炼狱齐射', cls:'ironclad', rarity:'rare', type:'attack', target:'enemy', icon:'☄️', cost:2, dmg:7, exhaust:true, up:{ dmg:10 }, desc:'消耗所有其余手牌，每消耗 1 张便造成 {dmg} 伤害！消耗。', fx:(c,u)=>{ const n=c.exhaustAllHand(); for(let i=0;i<n;i++) c.hitTarget(u?10:7); } },

  // =========================================================================
  // 🟢 SILENT (幽影潜行 · 24 Cards)
  // =========================================================================
  si_strike: { id:'si_strike', name:'隐刃打击', cls:'silent', rarity:'basic', type:'attack', target:'enemy', icon:'🗡', cost:1, dmg:6, up:{ dmg:9 }, desc:'造成 {dmg} 点伤害。', fx:(c,u)=>c.hitTarget(u?9:6) },
  si_defend: { id:'si_defend', name:'光学迷彩', cls:'silent', rarity:'basic', type:'skill', target:'self', icon:'🛡', cost:1, blk:5, up:{ blk:8 }, desc:'获得 {blk} 点护盾。', fx:(c,u)=>c.gainBlock(u?8:5) },
  si_neutralize:{ id:'si_neutralize', name:'战术中和', cls:'silent', rarity:'basic', type:'attack', target:'enemy', icon:'🎯', cost:0, dmg:3, up:{ dmg:4, m:2 }, m:u=>u?2:1, desc:'造成 {dmg} 伤害，施加 {m} 层虚弱。', fx:(c,u)=>{ c.hitTarget(u?4:3); c.debuffTarget('weak', u?2:1); } },
  si_survivor:{ id:'si_survivor', name:'极限求生', cls:'silent', rarity:'basic', type:'skill', target:'self', icon:'💨', cost:1, blk:8, up:{ blk:11 }, desc:'获得 {blk} 护盾，弃掉 1 张手牌。', fx:(c,u)=>{ c.gainBlock(u?11:8); c.pickHandCard('选择 1 张手牌弃掉', idx=>{ if(idx>=0) c.discardFromHand(idx); }); } },
  si_shiv:   { id:'si_shiv', name:'脉冲飞刃', cls:'silent', rarity:'token', type:'attack', target:'enemy', icon:'🔪', cost:0, dmg:4, exhaust:true, isShiv:true, up:{ dmg:6 }, desc:'造成 {dmg} 伤害。消耗。', fx:(c,u)=>c.hitTarget(u?6:4, { isShiv:true }) },
  si_bladedance:{ id:'si_bladedance', name:'星刃之舞', cls:'silent', rarity:'common', type:'skill', target:'self', icon:'⚔', cost:1, up:{ m:4 }, m:u=>u?4:3, desc:'向手牌加入 {m} 张 0 费「脉冲飞刃」。', fx:(c,u)=>c.addTempCardToHand('si_shiv', u?4:3) },
  si_deadly: { id:'si_deadly', name:'剧毒弹幕', cls:'silent', rarity:'common', type:'skill', target:'enemy', icon:'☠', cost:1, up:{ m:7 }, m:u=>u?7:5, desc:'施加 {m} 层腐蚀。', fx:(c,u)=>c.debuffTarget('poison', u?7:5) },
  si_cloak:  { id:'si_cloak', name:'幽影斗篷', cls:'silent', rarity:'common', type:'skill', target:'self', icon:'🧥', cost:1, blk:6, up:{ m:2 }, m:u=>u?2:1, desc:'获得 {blk} 护盾，加入 {m} 张「脉冲飞刃」。', fx:(c,u)=>{ c.gainBlock(6); c.addTempCardToHand('si_shiv', u?2:1); } },
  si_acrobat:{ id:'si_acrobat', name:'星际杂技', cls:'silent', rarity:'common', type:'skill', target:'self', icon:'🌀', cost:1, up:{ m:4 }, m:u=>u?4:3, desc:'抽 {m} 张牌，然后弃掉 1 张手牌。', fx:(c,u)=>{ c.draw(u?4:3); c.pickHandCard('选择 1 张手牌弃掉', idx=>{ if(idx>=0) c.discardFromHand(idx); }); } },
  si_prep:   { id:'si_prep', name:'战术准备', cls:'silent', rarity:'common', type:'skill', target:'self', icon:'📋', cost:0, up:{ m:2 }, m:u=>u?2:1, desc:'抽 {m} 张牌，弃 {m} 张牌。', fx:(c,u)=>{ const n=u?2:1; c.draw(n); c.pickHandCards(n, '弃掉手牌', idxs=>idxs.forEach(i=>c.discardFromHand(i))); } },
  si_backflip:{ id:'si_backflip', name:'空翻规避', cls:'silent', rarity:'common', type:'skill', target:'self', icon:'🪽', cost:1, blk:5, up:{ blk:8 }, desc:'获得 {blk} 护盾，抽 2 张牌。', fx:(c,u)=>{ c.gainBlock(u?8:5); c.draw(2); } },
  si_daggerthrow:{ id:'si_daggerthrow', name:'飞刀投掷', cls:'silent', rarity:'common', type:'attack', target:'enemy', icon:'🗡', cost:1, dmg:9, up:{ dmg:12 }, desc:'造成 {dmg} 伤害。抽 1 张牌，弃 1 张牌。', fx:(c,u)=>{ c.hitTarget(u?12:9); c.draw(1); c.pickHandCard('选择 1 张手牌弃掉', idx=>{ if(idx>=0) c.discardFromHand(idx); }); } },
  si_daggerspray:{ id:'si_daggerspray', name:'暴雨飞刀', cls:'silent', rarity:'common', type:'attack', target:'all', icon:'🌧', cost:1, dmg:4, hits:2, up:{ dmg:6 }, desc:'对全体敌人造成 {dmg} × 2 次伤害。', fx:(c,u)=>{ c.hitAll(u?6:4); c.hitAll(u?6:4); } },
  si_accuracy:{ id:'si_accuracy', name:'精准制导', cls:'silent', rarity:'uncommon', type:'power', target:'self', icon:'🎯', cost:1, up:{ m:6 }, m:u=>u?6:4, desc:'能力：所有「脉冲飞刃」伤害永久 +{m}！', fx:(c,u)=>c.addPlayerStatus('accuracy', u?6:4) },
  si_footwork:{ id:'si_footwork', name:'幽影步法', cls:'silent', rarity:'uncommon', type:'power', target:'self', icon:'👟', cost:1, up:{ m:3 }, m:u=>u?3:2, desc:'能力：本场战斗永久获得 +{m} 机动（增加护盾）。', fx:(c,u)=>c.addPlayerStatus('dex', u?3:2) },
  si_fumes:  { id:'si_fumes', name:'致命毒雾', cls:'silent', rarity:'uncommon', type:'power', target:'self', icon:'☣', cost:1, up:{ m:3 }, m:u=>u?3:2, desc:'能力：每回合开始对全体敌人施加 {m} 层腐蚀。', fx:(c,u)=>c.addPlayerStatus('fumes', u?3:2) },
  si_catalyst:{ id:'si_catalyst', name:'腐蚀催化', cls:'silent', rarity:'uncommon', type:'skill', target:'enemy', icon:'🧪', cost:1, exhaust:true, up:{ m:3 }, m:u=>u?3:2, desc:'令目标当前的腐蚀层数变为 {m} 倍！！消耗。', fx:(c,u)=>{ const e=c.target; if(e && e.status.poison>0){ const mult=u?3:2; c.setEnemyPoison(e, e.status.poison * mult); } } },
  si_legsweep:{ id:'si_legsweep', name:'电磁扫腿', cls:'silent', rarity:'uncommon', type:'skill', target:'enemy', icon:'🦵', cost:2, blk:11, up:{ blk:14, m:3 }, m:u=>u?3:2, desc:'获得 {blk} 护盾，对目标施加 {m} 层虚弱。', fx:(c,u)=>{ c.gainBlock(u?14:11); c.debuffTarget('weak', u?3:2); } },
  si_blur:   { id:'si_blur', name:'残影护膜', cls:'silent', rarity:'uncommon', type:'skill', target:'self', icon:'🌫', cost:1, blk:5, up:{ blk:8 }, desc:'获得 {blk} 护盾。下回合开始时护盾不会消失！', fx:(c,u)=>{ c.gainBlock(u?8:5); c.addPlayerStatus('blur', 1); } },
  si_backstab:{ id:'si_backstab', name:'暗影背刺', cls:'silent', rarity:'uncommon', type:'attack', target:'enemy', icon:'🗡', cost:0, dmg:11, innate:true, exhaust:true, up:{ dmg:15 }, desc:'固有。造成 {dmg} 伤害。消耗。', fx:(c,u)=>c.hitTarget(u?15:11) },
  si_bouncing:{ id:'si_bouncing', name:'弹跳毒瓶', cls:'silent', rarity:'uncommon', type:'skill', target:'all', icon:'🍾', cost:2, up:{ m:4 }, m:u=>u?4:3, desc:'随机 {m} 次对敌方施加 3 层腐蚀。', fx:(c,u)=>{ const n=u?4:3; for(let i=0;i<n;i++) c.debuffRandom('poison', 3); } },
  si_finisher:{ id:'si_finisher', name:'终结连斩', cls:'silent', rarity:'uncommon', type:'attack', target:'enemy', icon:'⚡', cost:1, dmg:6, up:{ dmg:8 }, desc:'本回合此前每打出过 1 张攻击牌，便造成 1 次 {dmg} 伤害！', fx:(c,u)=>{ const n=c.combat.attacksPlayedTurn || 0; for(let i=0;i<n;i++) c.hitTarget(u?8:6); } },
  si_gamble: { id:'si_gamble', name:'精密赌博', cls:'silent', rarity:'uncommon', type:'skill', target:'self', icon:'🎲', cost:0, exhaust:true, up:{ exhaust:false }, desc:'弃掉所有其余手牌，并抽取等量的新牌。消耗。', descUp:'弃掉所有其余手牌，并抽取等量的新牌。<span class="val-up">（不再消耗）</span>', fx:(c)=>{ const n=c.discardAllHand(); if(n>0) c.draw(n); } },
  si_reflex: { id:'si_reflex', name:'神经反射', cls:'silent', rarity:'uncommon', type:'skill', target:'self', icon:'⚡', cost:-1, unplayable:true, up:{ m:3 }, m:u=>u?3:2, desc:'不可打出。每当此牌从手牌被弃置时，立即抽 {m} 张牌！', onDiscard:(c,u)=>{ c.draw(u?3:2); c.log(`⚡ 神经反射触发！弃牌额外抽 ${u?3:2} 张牌！`); } },
  si_tactician: { id:'si_tactician', name:'战术回流', cls:'silent', rarity:'uncommon', type:'skill', target:'self', icon:'🔋', cost:-1, unplayable:true, up:{ m:2 }, m:u=>u?2:1, desc:'不可打出。每当此牌从手牌被弃置时，立即获得 +{m} 点能量！', onDiscard:(c,u)=>{ c.gainEnergy(u?2:1); c.log(`🔋 战术回流触发！弃牌回能 +${u?2:1}⚡！`); } },
  si_eviscerate: { id:'si_eviscerate', name:'影刃突袭', cls:'silent', rarity:'uncommon', type:'attack', target:'enemy', icon:'⚔', cost:3, dmg:7, hits:3, up:{ dmg:9 }, desc:'造成 {dmg} × 3 次伤害。本回合你每弃置 1 张牌，此牌费用 -1！', fx:(c,u)=>{ const d=u?9:7; c.hitTarget(d); c.hitTarget(d); c.hitTarget(d); } },
  si_terror: { id:'si_terror', name:'致命锁定', cls:'silent', rarity:'uncommon', type:'skill', target:'enemy', icon:'🎯', cost:1, exhaust:true, up:{ cost:0 }, desc:'对目标施加 99 层易伤！消耗。', fx:(c)=>c.debuffTarget('vuln', 99) },
  si_adren:  { id:'si_adren', name:'肾上腺素', cls:'silent', rarity:'rare', type:'skill', target:'self', icon:'💉', cost:0, exhaust:true, up:{ m:2 }, m:u=>u?2:1, desc:'获得 +{m} 能量并抽 2 张牌。消耗。', fx:(c,u)=>{ c.gainEnergy(u?2:1); c.draw(2); } },
  si_afterimg:{ id:'si_afterimg', name:'量子残影', cls:'silent', rarity:'rare', type:'power', target:'self', icon:'👻', cost:1, up:{ innate:true }, desc:'能力：每打出任意 1 张牌，获得 1 点护盾！', descUp:'<span class="val-up">固有。</span>能力：每打出任意 1 张牌，获得 1 点护盾！', fx:(c)=>c.addPlayerStatus('afterImage', 1) },
  si_thousand:{ id:'si_thousand', name:'千刃风暴', cls:'silent', rarity:'rare', type:'power', target:'self', icon:'🌪', cost:2, up:{ m:2 }, m:u=>u?2:1, desc:'能力：每当你打出任意 1 张牌，对全体敌人造成 {m} 点伤害！', fx:(c,u)=>c.addPlayerStatus('thousandCuts', u?2:1) },
  si_corpse: { id:'si_corpse', name:'尸爆病毒', cls:'silent', rarity:'rare', type:'skill', target:'enemy', icon:'💥', cost:2, up:{ m:9 }, m:u=>u?9:6, desc:'施加 {m} 层腐蚀。目标阵亡时对全体敌人造成等同其最大生命值的爆炸伤害！', fx:(c,u)=>{ c.debuffTarget('poison', u?9:6); if(c.target) c.target.status.corpse = (c.target.status.corpse||0)+1; } },
  si_wraith: { id:'si_wraith', name:'幽魂相位', cls:'silent', rarity:'rare', type:'power', target:'self', icon:'👁️', cost:3, ethereal:true, up:{ m:3, ethereal:false }, m:u=>u?3:2, desc:'虚无。获得 {m} 层无实体（一切伤害降为 1）！每回合末 -1 机动。', descUp:'获得 {m} 层无实体（一切伤害降为 1）！每回合末 -1 机动。<span class="val-up">（不再虚无）</span>', fx:(c,u)=>{ c.addPlayerStatus('intangible', u?3:2); c.debuffPlayer('wraithDown', 1); } },
  si_glass:  { id:'si_glass', name:'星晶刃', cls:'silent', rarity:'rare', type:'attack', target:'enemy', icon:'💎', cost:1, dmg:8, hits:2, up:{ dmg:12 }, desc:'造成 {dmg} × 2 次伤害（本场每打出一次基础伤害 -2）。', fx:(c,u,x,inst)=>{ const base=(u?12:8)-(inst.decay||0); const d=Math.max(2,base); c.hitTarget(d); c.hitTarget(d); inst.decay=(inst.decay||0)+2; } },

  // =========================================================================
  // 🔵 DEFECT (星核矩阵 · 24 Cards)
  // =========================================================================
  df_strike: { id:'df_strike', name:'脉冲打击', cls:'defect', rarity:'basic', type:'attack', target:'enemy', icon:'⚡', cost:1, dmg:6, up:{ dmg:9 }, desc:'造成 {dmg} 点伤害。', fx:(c,u)=>c.hitTarget(u?9:6) },
  df_defend: { id:'df_defend', name:'矩阵防御', cls:'defect', rarity:'basic', type:'skill', target:'self', icon:'🛡', cost:1, blk:5, up:{ blk:8 }, desc:'获得 {blk} 点护盾。', fx:(c,u)=>c.gainBlock(u?8:5) },
  df_zap:    { id:'df_zap', name:'闪电充能', cls:'defect', rarity:'basic', type:'skill', target:'self', icon:'🌩', cost:1, up:{ cost:0 }, desc:'生成 1 枚闪电僚机（回合末打随机3伤，激发8伤）。', fx:(c)=>c.channelOrb('lightning') },
  df_dualcast:{ id:'df_dualcast', name:'双重释放', cls:'defect', rarity:'basic', type:'skill', target:'self', icon:'💫', cost:1, up:{ cost:0 }, desc:'激发你最前方的僚机 2 次！', fx:(c)=>c.evokeOrb(2) },
  df_ball:   { id:'df_ball', name:'球状闪电', cls:'defect', rarity:'common', type:'attack', target:'enemy', icon:'⚡', cost:1, dmg:7, up:{ dmg:10 }, desc:'造成 {dmg} 伤害，生成 1 枚闪电僚机。', fx:(c,u)=>{ c.hitTarget(u?10:7); c.channelOrb('lightning'); } },
  df_coolheaded:{ id:'df_coolheaded', name:'酷寒脉冲', cls:'defect', rarity:'common', type:'skill', target:'self', icon:'❄', cost:1, up:{ m:2 }, m:u=>u?2:1, desc:'生成 1 枚寒冰僚机（回合末+2盾，激发+5盾），抽 {m} 张牌。', fx:(c,u)=>{ c.channelOrb('frost'); c.draw(u?2:1); } },
  df_coldsnap:{ id:'df_coldsnap', name:'冰霜突袭', cls:'defect', rarity:'common', type:'attack', target:'enemy', icon:'🧊', cost:1, dmg:6, up:{ dmg:9 }, desc:'造成 {dmg} 伤害，生成 1 枚寒冰僚机。', fx:(c,u)=>{ c.hitTarget(u?9:6); c.channelOrb('frost'); } },
  df_claw:   { id:'df_claw', name:'超频利爪', cls:'defect', rarity:'common', type:'attack', target:'enemy', icon:'🐾', cost:0, dmg:3, isClaw:true, up:{ dmg:5 }, desc:'造成 {dmg} 伤害。本场所有「超频利爪」伤害永久 +2！', fx:(c,u)=>{ c.hitTarget((u?5:3) + (c.combat.clawBonus||0)); c.combat.clawBonus = (c.combat.clawBonus||0) + 2; } },
  df_beam:   { id:'df_beam', name:'光束扫射', cls:'defect', rarity:'common', type:'attack', target:'enemy', icon:'🔦', cost:0, dmg:3, up:{ dmg:4, m:2 }, m:u=>u?2:1, desc:'造成 {dmg} 伤害，施加 {m} 层易伤。', fx:(c,u)=>{ c.hitTarget(u?4:3); c.debuffTarget('vuln', u?2:1); } },
  df_compile:{ id:'df_compile', name:'编译驱动', cls:'defect', rarity:'common', type:'attack', target:'enemy', icon:'💻', cost:1, dmg:7, up:{ dmg:10 }, desc:'造成 {dmg} 伤害。你每拥有 1 种不同僚机便抽 1 张牌。', fx:(c,u)=>{ c.hitTarget(u?10:7); const kinds=new Set(c.combat.orbs.map(o=>o.type)); if(kinds.size>0) c.draw(kinds.size); } },
  df_holo:   { id:'df_holo', name:'全息回收', cls:'defect', rarity:'common', type:'skill', target:'self', icon:'📽', cost:1, blk:3, exhaust:true, up:{ blk:5, exhaust:false }, desc:'获得 {blk} 护盾，从弃牌堆选 1 张牌回手。消耗。', descUp:'获得 {blk} 护盾，从弃牌堆选 1 张牌回手！<span class="val-up">（不再消耗）</span>', fx:(c,u)=>{ c.gainBlock(u?5:3); c.pickDiscardCard('从弃牌堆取 1 张牌回手', idx=>{ if(idx>=0) c.retrieveFromDiscard(idx); }); } },
  df_sweeping:{ id:'df_sweeping', name:'扫射光束', cls:'defect', rarity:'common', type:'attack', target:'all', icon:'📡', cost:1, dmg:6, up:{ dmg:9 }, desc:'对全体敌人造成 {dmg} 伤害，抽 1 张牌。', fx:(c,u)=>{ c.hitAll(u?9:6); c.draw(1); } },
  df_battery:{ id:'df_battery', name:'充能电池', cls:'defect', rarity:'common', type:'skill', target:'self', icon:'🔋', cost:1, blk:7, up:{ blk:10 }, desc:'获得 {blk} 护盾，下回合获得 +1 能量。', fx:(c,u)=>{ c.gainBlock(u?10:7); c.addPlayerStatus('energyNext', 1); } },
  df_turbo:  { id:'df_turbo', name:'涡轮过载', cls:'defect', rarity:'common', type:'skill', target:'self', icon:'⚡', cost:0, up:{ m:3 }, m:u=>u?3:2, desc:'本回合获得 +{m} 能量。向弃牌堆洗入 1 张「晕眩」。', fx:(c,u)=>{ c.gainEnergy(u?3:2); c.addCardToDiscard('st_dazed'); } },
  df_defrag: { id:'df_defrag', name:'碎片整理', cls:'defect', rarity:'uncommon', type:'power', target:'self', icon:'🧩', cost:1, up:{ m:2 }, m:u=>u?2:1, desc:'能力：本场永久获得 +{m} 聚焦（大幅增强所有僚机）！', fx:(c,u)=>c.addPlayerStatus('focus', u?2:1) },
  df_capac:  { id:'df_capac', name:'槽位扩容', cls:'defect', rarity:'uncommon', type:'power', target:'self', icon:'➕', cost:1, up:{ m:3 }, m:u=>u?3:2, desc:'能力：增加 {m} 个僚机槽位（最多 6 格）。', fx:(c,u)=>c.addOrbSlots(u?3:2) },
  df_glacier:{ id:'df_glacier', name:'冰川壁垒', cls:'defect', rarity:'uncommon', type:'skill', target:'self', icon:'🏔', cost:2, blk:7, up:{ blk:10 }, desc:'获得 {blk} 护盾，生成 2 枚寒冰僚机！', fx:(c,u)=>{ c.gainBlock(u?10:7); c.channelOrb('frost'); c.channelOrb('frost'); } },
  df_darkness:{ id:'df_darkness', name:'暗影奇点', cls:'defect', rarity:'uncommon', type:'skill', target:'self', icon:'🕳', cost:1, up:{ m:2 }, desc:'生成 1 枚暗影僚机（每回合蓄力，激发重击最低血敌机）。', descUp:'生成 1 枚暗影僚机，并<span class="val-up">立即触发所有暗影僚机蓄力 1 次</span>！', fx:(c,u)=>{ c.channelOrb('dark'); if(u) c.triggerDarkOrbs(); } },
  df_tempest:{ id:'df_tempest', name:'雷暴过载', cls:'defect', rarity:'uncommon', type:'skill', target:'self', icon:'⛈', cost:'X', exhaust:true, up:{ xBonus:1 }, desc:'消耗所有能量 X，生成 X 枚闪电僚机！消耗。', descUp:'消耗所有能量 X，生成 <span class="val-up">X+1</span> 枚闪电僚机！消耗。', fx:(c,u,x)=>{ const n=x+(u?1:0); for(let i=0;i<n;i++) c.channelOrb('lightning'); } },
  df_fusion: { id:'df_fusion', name:'核聚变炉', cls:'defect', rarity:'uncommon', type:'skill', target:'self', icon:'☀️', cost:2, up:{ cost:1 }, desc:'生成 1 枚等离子僚机（每回合初+1能量，激发+2能量）！', fx:(c)=>c.channelOrb('plasma') },
  df_loop:   { id:'df_loop', name:'矩阵环路', cls:'defect', rarity:'uncommon', type:'power', target:'self', icon:'🔁', cost:1, up:{ m:2 }, m:u=>u?2:1, desc:'能力：每回合开始，最前方的僚机额外触发 {m} 次被动！', fx:(c,u)=>c.addPlayerStatus('loop', u?2:1) },
  df_skim:   { id:'df_skim', name:'高速扫描', cls:'defect', rarity:'uncommon', type:'skill', target:'self', icon:'📡', cost:1, up:{ m:4 }, m:u=>u?4:3, desc:'抽 {m} 张牌。', fx:(c,u)=>c.draw(u?4:3) },
  df_electro:{ id:'df_electro', name:'电磁过载', cls:'defect', rarity:'rare', type:'power', target:'self', icon:'⛈', cost:2, up:{ m:3 }, m:u=>u?3:2, desc:'能力：闪电僚机改为攻击全体敌人！并生成 {m} 枚闪电僚机。', fx:(c,u)=>{ c.addPlayerStatus('electro', 1); for(let i=0;i<(u?3:2);i++) c.channelOrb('lightning'); } },
  df_biased: { id:'df_biased', name:'认知偏差', cls:'defect', rarity:'rare', type:'power', target:'self', icon:'🧠', cost:1, up:{ m:5 }, m:u=>u?5:4, desc:'能力：立即获得 +{m} 聚焦！但每回合开始失去 1 点聚焦。', fx:(c,u)=>{ c.addPlayerStatus('focus', u?5:4); c.debuffPlayer('bias', 1); } },
  df_echo:   { id:'df_echo', name:'回响形态', cls:'defect', rarity:'rare', type:'power', target:'self', icon:'🪞', cost:3, ethereal:true, up:{ ethereal:false }, desc:'虚无。能力：每回合打出的第 1 张牌自动打出 2 次！', descUp:'能力：每回合打出的第 1 张牌自动打出 2 次！<span class="val-up">（不再虚无）</span>', fx:(c)=>c.addPlayerStatus('echoForm', 1) },
  df_buffer: { id:'df_buffer', name:'相位缓冲', cls:'defect', rarity:'rare', type:'power', target:'self', icon:'🫧', cost:2, up:{ m:2 }, m:u=>u?2:1, desc:'能力：完全免疫接下来 {m} 次生命值损失！', fx:(c,u)=>c.addPlayerStatus('buffer', u?2:1) },
  df_allforone:{ id:'df_allforone', name:'全面重启', cls:'defect', rarity:'rare', type:'attack', target:'enemy', icon:'♻', cost:2, dmg:10, up:{ dmg:14 }, desc:'造成 {dmg} 伤害，将弃牌堆中所有 0 费牌全部取回手牌！', fx:(c,u)=>{ c.hitTarget(u?14:10); c.retrieveAllZeroCost(); } },
  df_hyper:  { id:'df_hyper', name:'超能毁灭光束', cls:'defect', rarity:'rare', type:'attack', target:'all', icon:'☄️', cost:2, dmg:26, up:{ dmg:34 }, desc:'对全体敌人造成 {dmg} 点巨额伤害！失去 3 点聚焦。', fx:(c,u)=>{ c.hitAll(u?34:26); c.debuffPlayer('focus', -3); } },
  df_seek:   { id:'df_seek', name:'量子检索', cls:'defect', rarity:'rare', type:'skill', target:'self', icon:'🔍', cost:0, exhaust:true, up:{ m:2 }, m:u=>u?2:1, desc:'从抽牌堆任选 {m} 张牌直接加入手牌！消耗。', fx:(c,u)=>{ c.pickDrawCards(u?2:1, '从抽牌堆检索入手', idxs=>idxs.forEach(i=>c.retrieveFromDraw(i))); } },

  // =========================================================================
  // 🟣 WATCHER (观测神谕 · 24 Cards)
  // =========================================================================
  wt_strike: { id:'wt_strike', name:'星芒打击', cls:'watcher', rarity:'basic', type:'attack', target:'enemy', icon:'✨', cost:1, dmg:6, up:{ dmg:9 }, desc:'造成 {dmg} 点伤害。', fx:(c,u)=>c.hitTarget(u?9:6) },
  wt_defend: { id:'wt_defend', name:'神谕壁垒', cls:'watcher', rarity:'basic', type:'skill', target:'self', icon:'🛡', cost:1, blk:5, up:{ blk:8 }, desc:'获得 {blk} 点护盾。', fx:(c,u)=>c.gainBlock(u?8:5) },
  wt_eruption:{ id:'wt_eruption', name:'跃迁暴走', cls:'watcher', rarity:'basic', type:'attack', target:'enemy', icon:'🔥', cost:2, dmg:9, up:{ cost:1 }, desc:'造成 {dmg} 伤害，进入「暴走」姿态（造成与承受均 2 倍伤害）。', fx:(c)=>{ c.hitTarget(9); c.enterStance('wrath'); } },
  wt_vigilance:{ id:'wt_vigilance', name:'平静凝视', cls:'watcher', rarity:'basic', type:'skill', target:'self', icon:'🌊', cost:2, blk:8, up:{ blk:12 }, desc:'获得 {blk} 护盾，进入「平静」姿态（退出时获得 +2 能量）。', fx:(c,u)=>{ c.gainBlock(u?12:8); c.enterStance('calm'); } },
  wt_miracle:{ id:'wt_miracle', name:'月盈奇迹', cls:'watcher', rarity:'token', type:'skill', target:'self', icon:'🌙', cost:0, retain:true, exhaust:true, up:{ m:2 }, m:u=>u?2:1, desc:'保留。获得 +{m} 能量。消耗。', fx:(c,u)=>c.gainEnergy(u?2:1) },
  wt_flurry: { id:'wt_flurry', name:'心流连击', cls:'watcher', rarity:'common', type:'attack', target:'enemy', icon:'💨', cost:0, dmg:4, isFlurry:true, up:{ dmg:6 }, desc:'造成 {dmg} 伤害。每当你切换姿态，此牌自动从弃牌堆回到手牌！', fx:(c,u)=>c.hitTarget(u?6:4) },
  wt_emptyfist:{ id:'wt_emptyfist', name:'虚空重拳', cls:'watcher', rarity:'common', type:'attack', target:'enemy', icon:'👊', cost:1, dmg:9, up:{ dmg:14 }, desc:'造成 {dmg} 伤害，退出当前姿态。', fx:(c,u)=>{ c.hitTarget(u?14:9); c.enterStance('none'); } },
  wt_emptybody:{ id:'wt_emptybody', name:'空灵之躯', cls:'watcher', rarity:'common', type:'skill', target:'self', icon:'🕊', cost:1, blk:7, up:{ blk:10 }, desc:'获得 {blk} 护盾，退出当前姿态。', fx:(c,u)=>{ c.gainBlock(u?10:7); c.enterStance('none'); } },
  wt_emptymind:{ id:'wt_emptymind', name:'空明之心', cls:'watcher', rarity:'uncommon', type:'skill', target:'self', icon:'🧠', cost:1, up:{ m:3 }, m:u=>u?3:2, desc:'抽 {m} 张牌，退出当前姿态。', fx:(c,u)=>{ c.draw(u?3:2); c.enterStance('none'); } },
  wt_cutfate:{ id:'wt_cutfate', name:'截断命运', cls:'watcher', rarity:'common', type:'attack', target:'enemy', icon:'✂', cost:1, dmg:7, up:{ dmg:9, m:3 }, m:u=>u?3:2, desc:'造成 {dmg} 伤害。星图占卜 {m} 张，抽 1 张牌。', fx:(c,u)=>{ c.hitTarget(u?9:7); c.scry(u?3:2, ()=>c.draw(1)); } },
  wt_thirdeye:{ id:'wt_thirdeye', name:'全视之眼', cls:'watcher', rarity:'common', type:'skill', target:'self', icon:'👁', cost:1, blk:7, up:{ blk:9, m:5 }, m:u=>u?5:3, desc:'获得 {blk} 护盾，星图占卜 {m} 张。', fx:(c,u)=>{ c.gainBlock(u?9:7); c.scry(u?5:3); } },
  wt_prostrate:{ id:'wt_prostrate', name:'执剑宣誓', cls:'watcher', rarity:'common', type:'skill', target:'self', icon:'🙏', cost:0, blk:4, up:{ m:3 }, m:u=>u?3:2, desc:'获得 {blk} 护盾与 {m} 点威慑值。', fx:(c,u)=>{ c.gainBlock(4); c.gainMantra(u?3:2); } },
  wt_protect:{ id:'wt_protect', name:'星穹守护', cls:'watcher', rarity:'common', type:'skill', target:'self', icon:'🛡', cost:2, blk:12, retain:true, up:{ blk:16 }, desc:'保留。获得 {blk} 护盾。', fx:(c,u)=>c.gainBlock(u?16:12) },
  wt_consecrate:{ id:'wt_consecrate', name:'星光涤荡', cls:'watcher', rarity:'common', type:'attack', target:'all', icon:'✴️', cost:0, dmg:5, up:{ dmg:8 }, desc:'对全体敌人造成 {dmg} 伤害。', fx:(c,u)=>c.hitAll(u?8:5) },
  wt_bowling:{ id:'wt_bowling', name:'连锁星击', cls:'watcher', rarity:'common', type:'attack', target:'enemy', icon:'🎳', cost:1, dmg:7, up:{ dmg:10 }, desc:'场上每有 1 名存活敌机，便对目标造成 1 次 {dmg} 伤害！', fx:(c,u)=>{ const n=c.aliveEnemies().length; for(let i=0;i<n;i++) c.hitTarget(u?10:7); } },
  wt_tantrum:{ id:'wt_tantrum', name:'怒火倾泻', cls:'watcher', rarity:'uncommon', type:'attack', target:'enemy', icon:'💢', cost:1, dmg:3, hits:3, up:{ hits:4 }, m:u=>u?4:3, desc:'造成 {dmg} × {m} 伤害，进入「暴走」姿态！', fx:(c,u)=>{ const h=u?4:3; for(let i=0;i<h;i++) c.hitTarget(3); c.enterStance('wrath'); } },
  wt_fearno: { id:'wt_fearno', name:'无畏定心', cls:'watcher', rarity:'uncommon', type:'attack', target:'enemy', icon:'☯', cost:1, dmg:8, up:{ dmg:11 }, desc:'造成 {dmg} 伤害。若目标意图为攻击，进入「平静」姿态！', fx:(c,u)=>{ const intentAtk = c.target && c.target.intent && c.target.intent.type.includes('atk'); c.hitTarget(u?11:8); if(intentAtk) c.enterStance('calm'); } },
  wt_innerp: { id:'wt_innerp', name:'内心平静', cls:'watcher', rarity:'uncommon', type:'skill', target:'self', icon:'🪷', cost:1, up:{ m:4 }, m:u=>u?4:3, desc:'若已在「平静」姿态则抽 {m} 张牌；否则进入「平静」姿态。', fx:(c,u)=>{ if(c.combat.stance==='calm') c.draw(u?4:3); else c.enterStance('calm'); } },
  wt_fortress:{ id:'wt_fortress', name:'心灵堡垒', cls:'watcher', rarity:'uncommon', type:'power', target:'self', icon:'🏯', cost:1, up:{ m:6 }, m:u=>u?6:4, desc:'能力：每次切换姿态，立即获得 {m} 点护盾！', fx:(c,u)=>c.addPlayerStatus('mentalFortress', u?6:4) },
  wt_rushdown:{ id:'wt_rushdown', name:'急行猛攻', cls:'watcher', rarity:'uncommon', type:'power', target:'self', icon:'⚡', cost:1, up:{ cost:0 }, desc:'能力：每当你进入「暴走」姿态，立即抽 2 张牌！', fx:(c)=>c.addPlayerStatus('rushdown', 2) },
  wt_foresight:{ id:'wt_foresight', name:'星穹预见', cls:'watcher', rarity:'uncommon', type:'power', target:'self', icon:'🔭', cost:1, up:{ m:4 }, m:u=>u?4:3, desc:'能力：每回合开始自动星图占卜 {m} 张牌！', fx:(c,u)=>c.addPlayerStatus('foresight', u?4:3) },
  wt_worship:{ id:'wt_worship', name:'威慑宣言', cls:'watcher', rarity:'uncommon', type:'skill', target:'self', icon:'📡', cost:2, up:{ retain:true, m:6 }, m:u=>u?6:5, desc:'获得 {m} 点威慑值（满 10 自动进入 3 倍伤执剑神性！）。', descUp:'<span class="val-up">保留。</span>获得 {m} 点威慑值（满 10 自动进入 3 倍伤执剑神性！）。', fx:(c,u)=>c.gainMantra(u?6:5) },
  wt_windmill:{ id:'wt_windmill', name:'蓄力风车斩', cls:'watcher', rarity:'uncommon', type:'attack', target:'enemy', icon:'🗡', cost:2, dmg:10, retain:true, up:{ dmg:14, m:6 }, m:u=>u?6:4, desc:'保留。造成 {dmg} 伤害。每在手中保留 1 回合伤害 +{m}！', fx:(c,u,x,inst)=>c.hitTarget((u?14:10) + (inst.retainBonus||0)) },
  wt_talkhand:{ id:'wt_talkhand', name:'印记回响', cls:'watcher', rarity:'uncommon', type:'attack', target:'enemy', icon:'✋', cost:1, dmg:5, exhaust:true, up:{ dmg:7, m:3 }, m:u=>u?3:2, desc:'造成 {dmg} 伤害。此后每次攻击该敌人，你获得 {m} 护盾！消耗。', fx:(c,u)=>{ c.hitTarget(u?7:5); if(c.target) c.target.status.blockReturn=(c.target.status.blockReturn||0)+(u?3:2); } },
  wt_ragnarok:{ id:'wt_ragnarok', name:'诸神黄昏', cls:'watcher', rarity:'rare', type:'attack', target:'all', isRandomTarget:true, icon:'☄️', cost:3, dmg:5, hits:5, up:{ dmg:6, hits:6 }, m:u=>u?6:5, desc:'对随机敌人连续降下 {m} 次 {dmg} 点天罚伤害！', fx:(c,u)=>{ const h=u?6:5, d=u?6:5; for(let i=0;i<h;i++) c.hitRandom(d); } },
  wt_vault:  { id:'wt_vault', name:'跃迁穹顶', cls:'watcher', rarity:'rare', type:'skill', target:'self', icon:'⏭', cost:3, exhaust:true, up:{ cost:2 }, desc:'立即结束本回合，跳过敌人行动并立刻开始你的额外新回合！！消耗。', fx:(c)=>{ c.combat.vaultExtraTurn = true; } },
  wt_devotion:{ id:'wt_devotion', name:'面壁执念', cls:'watcher', rarity:'rare', type:'power', target:'self', icon:'🌠', cost:1, up:{ m:3 }, m:u=>u?3:2, desc:'能力：每回合开始自动获得 {m} 点威慑值！', fx:(c,u)=>c.addPlayerStatus('devotion', u?3:2) },
  wt_scrawl: { id:'wt_scrawl', name:'星图疾书', cls:'watcher', rarity:'rare', type:'skill', target:'self', icon:'📜', cost:1, exhaust:true, up:{ cost:0 }, desc:'抽牌直到手牌达到上限（10 张）！消耗。', fx:(c)=>{ const need = Math.max(0, 10 - c.combat.hand.length); if(need>0) c.draw(need); } },
  wt_blasphemy:{ id:'wt_blasphemy', name:'执剑决断', cls:'watcher', rarity:'rare', type:'skill', target:'self', icon:'⚔', cost:1, exhaust:true, up:{ retain:true }, desc:'直接进入「执剑神性」（本回合 3 倍伤害 + 3 能量）！若未取胜下回合初失去 35 HP。消耗。', descUp:'<span class="val-up">保留。</span>直接进入「执剑神性」（3 倍伤害 + 3 能量）！若未取胜下回合初失去 35 HP。消耗。', fx:(c)=>{ c.enterStance('divinity'); c.addPlayerStatus('blasphemy', 1); } },

  // =========================================================================
  // ⬜ COLORLESS / SHOP / EVENT SPECIAL CARDS (9 Cards)
  // =========================================================================
  cl_flash:  { id:'cl_flash', name:'灵光闪击', cls:'colorless', rarity:'uncommon', type:'attack', target:'enemy', icon:'⚡', cost:0, dmg:4, up:{ dmg:7 }, desc:'造成 {dmg} 伤害，抽 1 张牌。', fx:(c,u)=>{ c.hitTarget(u?7:4); c.draw(1); } },
  cl_finesse:{ id:'cl_finesse', name:'精妙偏导', cls:'colorless', rarity:'uncommon', type:'skill', target:'self', icon:'✨', cost:0, blk:3, up:{ blk:6 }, desc:'获得 {blk} 护盾，抽 1 张牌。', fx:(c,u)=>{ c.gainBlock(u?6:3); c.draw(1); } },
  cl_panacea:{ id:'cl_panacea', name:'万能抗毒剂', cls:'colorless', rarity:'uncommon', type:'skill', target:'self', icon:'💊', cost:0, exhaust:true, up:{ m:2 }, m:u=>u?2:1, desc:'获得 {m} 层人工制品（抵消下次负面状态）。消耗。', fx:(c,u)=>c.addPlayerStatus('artifact', u?2:1) },
  cl_shackles:{ id:'cl_shackles', name:'暗影枷锁', cls:'colorless', rarity:'uncommon', type:'skill', target:'enemy', icon:'⛓', cost:0, exhaust:true, up:{ m:15 }, m:u=>u?15:9, desc:'令目标本回合失去 {m} 点火力！消耗。', fx:(c,u)=>{ const n=u?15:9; if(c.target){ c.debuffTarget('strLossTemp', n); } } },
  cl_trip:   { id:'cl_trip', name:'扰频震荡', cls:'colorless', rarity:'uncommon', type:'skill', target:'all', icon:'📡', cost:0, exhaust:true, up:{ m:3 }, m:u=>u?3:2, desc:'对全体敌人施加 {m} 层易伤与 {m} 层虚弱。消耗。', fx:(c,u)=>{ const n=u?3:2; c.debuffAll('vuln', n); c.debuffAll('weak', n); } },
  cl_master: { id:'cl_master', name:'战略大师', cls:'colorless', rarity:'rare', type:'skill', target:'self', icon:'♟', cost:0, innate:true, exhaust:true, up:{ m:4 }, m:u=>u?4:3, desc:'固有。立即抽 {m} 张牌。消耗。', fx:(c,u)=>c.draw(u?4:3) },
  cl_apotheosis:{ id:'cl_apotheosis', name:'战术神化', cls:'colorless', rarity:'rare', type:'skill', target:'self', icon:'👑', cost:2, exhaust:true, up:{ cost:1 }, desc:'将你本场战斗中的所有卡牌全部升级为 +！！消耗。', fx:(c)=>c.upgradeEntireCombatDeck() },
  cl_greed:  { id:'cl_greed', name:'黄金之手', cls:'colorless', rarity:'rare', type:'attack', target:'enemy', icon:'💎', cost:2, dmg:20, up:{ dmg:25, m:25 }, m:u=>u?25:20, desc:'造成 {dmg} 伤害。若击杀敌人，获得 {m} 星币！', fx:(c,u)=>{ if(c.hitTarget(u?25:20)) c.gainGold(u?25:20); } },
  cl_madness:{ id:'cl_madness', name:'超频狂想', cls:'colorless', rarity:'uncommon', type:'skill', target:'self', icon:'🌀', cost:1, exhaust:true, up:{ cost:0 }, desc:'随机令手牌中 1 张费用 >0 的牌本场战斗费用变为 0！消耗。', fx:(c)=>c.makeRandomHandZeroCost() },
  cl_apparition:{ id:'cl_apparition', name:'幽灵投影', cls:'colorless', rarity:'special', type:'skill', target:'self', icon:'👻', cost:1, ethereal:true, exhaust:true, up:{ ethereal:false }, desc:'虚无。获得 1 层无实体（本回合一切伤害降为 1）。消耗。', descUp:'获得 1 层无实体（本回合一切伤害降为 1）。消耗。<span class="val-up">（不再虚无）</span>', fx:(c)=>c.addPlayerStatus('intangible', 1) },
  tf_smart_bomb:{ id:'tf_smart_bomb', name:'雷霆爆弹', cls:'colorless', rarity:'special', type:'attack', target:'all', icon:'💣', cost:0, dmg:24, exhaust:true, up:{ dmg:32 }, desc:'清除敌方全体护盾，对全体敌机造成 {dmg} 伤害并施加 2 层虚弱。消耗。', fx:(c,u)=>{ c.aliveEnemies().forEach(e=>{ e.block = 0; }); c.hitAll(u?32:24); c.debuffAll('weak', 2); } },

  // =========================================================================
  // 🔥 STATUS & CURSE CARDS
  // =========================================================================
  st_burn:   { id:'st_burn', name:'系统灼伤', cls:'status', rarity:'status', type:'status', target:'self', icon:'🔥', cost:-1, unplayable:true, desc:'不可打出。回合结束若仍在手牌中，受到 2 点灼烧伤害。' },
  st_burn_p: { id:'st_burn_p', name:'高热灼伤+', cls:'status', rarity:'status', type:'status', target:'self', icon:'🔥', cost:-1, unplayable:true, desc:'不可打出。回合结束若仍在手牌中，受到 4 点灼烧伤害。' },
  st_wound:  { id:'st_wound', name:'装甲破损', cls:'status', rarity:'status', type:'status', target:'self', icon:'🩹', cost:-1, unplayable:true, desc:'不可打出。占据手牌空间。' },
  st_dazed:  { id:'st_dazed', name:'神经晕眩', cls:'status', rarity:'status', type:'status', target:'self', icon:'💫', cost:-1, unplayable:true, ethereal:true, desc:'不可打出。虚无（回合末自动消耗）。' },
  st_slimed: { id:'st_slimed', name:'虚空粘液', cls:'status', rarity:'status', type:'skill', target:'self', icon:'🟢', cost:1, exhaust:true, desc:'花费 1 能量清除。消耗。', fx:()=>{} },
  cu_clumsy: { id:'cu_clumsy', name:'诅咒·失重', cls:'curse', rarity:'curse', type:'curse', target:'self', icon:'🌑', cost:-1, unplayable:true, ethereal:true, desc:'诅咒。不可打出，虚无。' },
  cu_pain:   { id:'cu_pain', name:'诅咒·痛楚', cls:'curse', rarity:'curse', type:'curse', target:'self', icon:'🩸', cost:-1, unplayable:true, desc:'诅咒。当此牌在手时，每打出 1 张牌失去 1 HP。' },
  cu_parasite:{ id:'cu_parasite', name:'诅咒·星虫寄生', cls:'curse', rarity:'curse', type:'curse', target:'self', icon:'🪱', cost:-1, unplayable:true, desc:'诅咒。不可打出。从牌库移除时失去 3 点最大生命。' },
};

function getCardDef(id) { return CARDS[id]; }

function getCardCost(inst, combat) {
  if (!inst) return 0;
  const def = CARDS[inst.id];
  if (!def) return 0;
  if (def.unplayable || def.cost === -1) return -1;
  if (def.cost === 'X') return combat ? combat.energy : 0;
  if (inst.tempZero || inst.combatZero) return 0;
  if (combat && combat.playerStatus?.corruption > 0 && def.type === 'skill') return 0;
  let c;
  if (typeof inst.sneckoCost === 'number') c = inst.sneckoCost;
  else if (inst.upgraded && def.up && def.up.cost !== undefined) c = def.up.cost;
  else c = def.cost;
  if (combat && combat.aceFormationActive && inst.id.startsWith('sig_')) {
    c = Math.max(0, c - 1);
  }
  if (combat && inst.id === 'si_eviscerate' && combat.discardsThisTurn > 0) {
    c = Math.max(0, c - combat.discardsThisTurn);
  }
  return c;
}

const HIGH_RISK_CARDS = new Set([
  'ic_offering', 'wt_blasphemy', 'ic_fiend', 'ic_corrupt', 'df_hyper', 'df_biased', 'si_wraith'
]);

function getCardArchetypeTag(id) {
  const def = CARDS[id];
  if (!def) return { label: '✦ 战术', cls: 'tag-gen' };
  if (id.startsWith('sig_')) return { label: '👑 王牌', cls: 'tag-ace' };
  if (['ic_inflame','ic_flex','ic_heavy','ic_demon','ic_limit','ic_twin','ic_whirl','ic_carnage'].includes(id)) return { label: '🔥 力量', cls: 'tag-str' };
  if (['ic_bodyslam','ic_entrench','ic_barricade','ic_metal','ic_shrug','ic_defend','si_blur','si_legsweep','si_footwork','df_glacier','wt_protect','wt_fortress'].includes(id)) return { label: '🛡 壁垒', cls: 'tag-blk' };
  if (['ic_truegrit','ic_fnp','ic_embrace','ic_corrupt','ic_fiend','ic_offering','ic_feed'].includes(id)) return { label: '🌑 消耗', cls: 'tag-exh' };
  if (['si_deadly','si_fumes','si_catalyst','si_bouncing','si_corpse'].includes(id)) return { label: '☠ 腐蚀', cls: 'tag-poi' };
  if (['si_bladedance','si_cloak','si_accuracy','si_finisher','si_afterimg','si_thousand','si_backstab','si_daggerspray','si_shiv'].includes(id)) return { label: '🗡 飞刃', cls: 'tag-shv' };
  if (['si_acrobat','si_prep','si_daggerthrow','si_gamble','si_survivor','si_reflex','si_tactician','si_eviscerate'].includes(id)) return { label: '🔄 弃牌', cls: 'tag-dis' };
  if (def.cls === 'defect') {
    if (['df_claw','df_beam','df_allforone','df_turbo','df_skim','df_seek','df_holo'].includes(id)) return { label: '⚡ 超频', cls: 'tag-orb' };
    return { label: '💠 僚机', cls: 'tag-orb' };
  }
  if (def.cls === 'watcher') {
    if (['wt_prostrate','wt_worship','wt_devotion','wt_blasphemy'].includes(id)) return { label: '👑 神性', cls: 'tag-sta' };
    return { label: '☯ 姿态', cls: 'tag-sta' };
  }
  if (def.cls === 'ironclad') return { label: '🔥 铁壁', cls: 'tag-str' };
  if (def.cls === 'silent') return { label: '🗡 幽影', cls: 'tag-shv' };
  return { label: '✨ 通用', cls: 'tag-gen' };
}

function getClassRewardPool(cls) {
  const pool = { common: [], uncommon: [], rare: [] };
  for (const id of Object.keys(CARDS)) {
    const c = CARDS[id];
    if (c.cls === cls && (c.rarity === 'common' || c.rarity === 'uncommon' || c.rarity === 'rare')) {
      pool[c.rarity].push(id);
    }
  }
  return pool;
}

function getColorlessPool() {
  return Object.keys(CARDS).filter(id => CARDS[id].cls === 'colorless' && CARDS[id].rarity !== 'special');
}
