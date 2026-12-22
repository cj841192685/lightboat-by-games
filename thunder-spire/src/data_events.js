// 14 Authentic Slay the Spire-flavored Sci-Fi Events (including Thunder Fighter Co-Pilot Encounters!)

function generateRandomEvent(run, forcedId = null) {
  const otherPilots = PILOTS.filter(p => p.id !== run.pilotId);
  const ally = otherPilots[Math.floor(Math.random() * otherPilots.length)];
  const ghostHpLoss = Math.max(0, Math.min(run.maxHp - 20, Math.round(run.maxHp * 0.30)));

  const EVENTS = [
    {
      id: 'copilot_meet',
      title: `星海偶遇：${ally.name}驰援`,
      portrait: ally.portrait,
      text: `跃迁航道中，${ally.zodiac}驾驶员「${ally.name}」向你发来加密通讯：“前方的尖塔火力密集，需要我的战术支援吗？”`,
      options: [
        {
          label: `接受 ${ally.name} 的王牌秘技（获得「${CARDS[ally.sigCard].name}」并升级+）`,
          tone: 'good',
          apply: (g) => { g.addCardToDeck(ally.sigCard, true); return `获得跨流派王牌【${CARDS[ally.sigCard].name}+】！`; }
        },
        {
          label: `协同整备（回复 20 HP 并随机升级 1 张卡牌）`,
          tone: 'safe',
          apply: (g) => { g.healOutCombat(20); const c = g.upgradeRandomDeckCard(); return `回复 20 HP${c ? `，强化了【${CARDS[c.id].name}+】` : ''}！`; }
        },
        {
          label: `交换星币情报（获得 65 星币）`,
          tone: 'gold',
          apply: (g) => { g.gainGold(65); return '获得 65 星币！'; }
        }
      ]
    },
    {
      id: 'golden_idol',
      title: '星海黄金星核',
      icon: '🗿',
      text: '废弃的古代星舰核心室中央悬浮着一枚价值连城的黄金星核，周围布满激光触发器。',
      options: [
        {
          label: '强行夺取（获得 140 星币，但承受 14 点激光伤害）',
          tone: 'risk',
          apply: (g) => { g.gainGold(140); g.damageOutCombat(14); return '夺得 140 星币，装甲受损失去 14 HP！'; }
        },
        {
          label: '引爆核心提取能量（永久 +6 最大生命，获得 1 张诅咒「失重」）',
          tone: 'risk',
          apply: (g) => { g.gainMaxHp(6); g.addCardToDeck('cu_clumsy', false); return '+6 最大生命值，牌库混入了「诅咒·失重」。'; }
        },
        {
          label: '谨慎离开（无事发生）',
          tone: 'safe',
          apply: () => '安全撤离核心室。'
        }
      ]
    },
    {
      id: 'upgrade_pod',
      title: '远古军工进化舱',
      icon: '⚒️',
      text: '舱内闪烁着高维量子光束：“检测到过时基础武器，可一键升级所有打击与防御……代价是过载损伤。”',
      options: [
        {
          label: '全面强化所有「打击」与「防御」（全部升级+，失去 12 HP）',
          tone: 'good',
          apply: (g) => {
            let n = 0;
            g.run.deck.forEach(c => {
              if (!c.upgraded && (c.id.endsWith('_strike') || c.id.endsWith('_defend'))) { c.upgraded = true; n++; }
            });
            g.damageOutCombat(12);
            return `成功升级 ${n} 张基础牌！承受 12 点过载伤害。`;
          }
        },
        {
          label: '仅强化 1 张自选卡牌（无代价）',
          tone: 'safe',
          action: 'smith'
        }
      ]
    },
    {
      id: 'black_altar',
      title: '黑洞遗物祭坛',
      icon: '🕳️',
      text: '一座散发幽紫光芒的星核装置低声呢喃：“以星舰的耐久，换取银河失落的秘宝……”',
      options: [
        {
          label: '献祭 16 HP，随机获得 1 件稀有/非普通星核遗物',
          tone: 'risk',
          apply: (g) => { g.damageOutCombat(16); const r = g.grantRandomRelic(); return `失去 16 HP，获得遗物【${r ? r.name : '星币补偿'}】！`; }
        },
        {
          label: '献祭 50 星币，获得 2 瓶随机战术药剂',
          tone: 'gold',
          disabled: (g) => g.run.gold < 50,
          apply: (g) => { g.run.gold -= 50; g.grantRandomPotion(); g.grantRandomPotion(); return '花费 50 星币，补给 2 瓶战术药剂！'; }
        },
        {
          label: '转身离去',
          tone: 'safe',
          apply: () => '你拒绝了祭坛的交易。'
        }
      ]
    },
    {
      id: 'cloner',
      title: '量子镜像复制仪',
      icon: '🪞',
      text: '你在走廊发现一台完好的量子复制舱，它能将你牌库中的任意一张王牌精确克隆，或将累赘彻底分解。',
      options: [
        { label: '复制牌库中任意 1 张卡牌', tone: 'good', action: 'duplicate' },
        { label: '移除牌库中任意 1 张卡牌', tone: 'good', action: 'remove' },
        { label: '拆卸零件（获得 55 星币）', tone: 'gold', apply: (g) => { g.gainGold(55); return '拆解获得 55 星币！'; } }
      ]
    },
    {
      id: 'med_bay',
      title: '废弃星港医疗舱',
      icon: '🏥',
      text: '医疗舱的纳米修复液还剩最后一罐，你可以选择急救、扩容体质，或是将其灌装进你的药剂槽。',
      options: [
        {
          label: '浸泡纳米液（回复 40% 最大生命值）',
          tone: 'good',
          apply: (g) => { const h = Math.round(g.run.maxHp * 0.4); g.healOutCombat(h); return `回复了 ${h} HP！`; }
        },
        {
          label: '基因强化（永久 +8 最大生命值）',
          tone: 'good',
          apply: (g) => { g.gainMaxHp(8); return '永久提升 +8 最大生命值！'; }
        },
        {
          label: '提炼稀有通用卡（随机获得 1 张无色强力卡）',
          tone: 'gold',
          apply: (g) => {
            const pool = getColorlessPool();
            const cid = pool[Math.floor(Math.random() * pool.length)];
            g.addCardToDeck(cid, false);
            return `获得无色强力卡【${CARDS[cid].name}】！`;
          }
        }
      ]
    },
    {
      id: 'wallfacer_vault',
      title: '面壁者秘密缓存',
      icon: '🔐',
      text: '你在星图暗格中发现了一个标有「面壁计划」的加密保险箱，里面封存着高危高回报的战略武装。',
      options: [
        {
          label: '强行破译（随机获得 1 张本职业稀有金卡 + 80 星币，但加入 1 张「诅咒·痛楚」）',
          tone: 'risk',
          apply: (g) => {
            const rares = getClassRewardPool(g.pilot.classId).rare;
            const cid = rares[Math.floor(Math.random() * rares.length)];
            g.addCardToDeck(cid, true);
            g.gainGold(80);
            g.addCardToDeck('cu_pain', false);
            return `获得稀有金卡【${CARDS[cid].name}+】与 80 星币，但携带了「诅咒·痛楚」！`;
          }
        },
        {
          label: '安全提取表层物资（获得 1 瓶药剂 + 40 星币）',
          tone: 'safe',
          apply: (g) => { g.grantRandomPotion(); g.gainGold(40); return '获得 1 瓶随机药剂与 40 星币！'; }
        }
      ]
    },
    {
      id: 'star_forge',
      title: '超新星锻炉',
      icon: '🔥',
      text: '炽热的恒星熔炉仍在运转，可将平庸的卡牌重铸，或为武器镀上致命锋芒。',
      options: [
        {
          label: '重铸随机 2 张基础牌为强力升级卡（+）',
          tone: 'good',
          apply: (g) => {
            const basics = g.run.deck.filter(c => c.id.endsWith('_strike') || c.id.endsWith('_defend'));
            const pool = [...getClassRewardPool(g.pilot.classId).uncommon, ...getClassRewardPool(g.pilot.classId).rare];
            let names = [];
            for (let i = 0; i < Math.min(2, basics.length); i++) {
              const idx = g.run.deck.indexOf(basics[i]);
              const newId = pool[Math.floor(Math.random() * pool.length)];
              g.run.deck[idx] = { uid: g.nextUid(), id: newId, upgraded: true };
              names.push(CARDS[newId].name + '+');
            }
            return names.length ? `重铸获得：${names.join('、')}！` : '没有可重铸的基础牌，改为获得 45 星币。';
          }
        },
        {
          label: '淬炼 2 张随机卡牌升级为 +（失去 8 HP）',
          tone: 'risk',
          apply: (g) => {
            g.damageOutCombat(8);
            const a = g.upgradeRandomDeckCard();
            const b = g.upgradeRandomDeckCard();
            return `失去 8 HP，升级了 ${[a,b].filter(Boolean).map(x=>CARDS[x.id].name+'+').join('、') || '无'}！`;
          }
        }
      ]
    },
    {
      id: 'gremlin_wheel',
      title: '星际幸运轮盘',
      icon: '🎡',
      text: '一名戴着护目镜的星港机械地精推来一台霓虹闪烁的巨型轮盘：“免费转动一次！大奖星币、秘宝遗物、纳米修复，或者……一点小小的激光惊吓！”',
      options: [
        {
          label: '转动星际幸运轮盘！（随机触发 6 种命运之一）',
          tone: 'gold',
          apply: (g) => {
            const roll = Math.floor(Math.random() * 6);
            if (roll === 0) {
              g.gainGold(90);
              return '🎉 指针停在金库格！获得 90 星币！';
            }
            if (roll === 1) {
              const r = g.grantRandomRelic();
              return `✨ 指针停在秘宝格！获得星核遗物【${r ? r.name : '星币补偿'}】！`;
            }
            if (roll === 2) {
              const h = Math.round(g.run.maxHp * 0.35);
              g.healOutCombat(h);
              return `💚 指针停在修复格！回复 ${h} HP！`;
            }
            if (roll === 3) {
              const c = g.upgradeRandomDeckCard();
              return c ? `⚒️ 指针停在锻造格！强化了【${CARDS[c.id].name}+】！` : '⚒️ 指针停在锻造格，所有卡牌均已满级！';
            }
            if (roll === 4) {
              g.addCardToDeck('cu_clumsy', false);
              return '🌑 指针停在诅咒格……牌库混入了「诅咒·失重」！';
            }
            const dmg = Math.max(5, Math.round(g.run.maxHp * 0.10));
            g.damageOutCombat(dmg);
            return `💥 指针停在激光惩罚格！承受 ${dmg} 点激光伤害！`;
          }
        },
        {
          label: '礼貌谢绝，安全离开',
          tone: 'safe',
          apply: () => '你拒绝了地精的轮盘游戏，平安离去。'
        }
      ]
    },
    {
      id: 'star_cleric',
      title: '星海巡游医疗官',
      icon: '🩺',
      text: '一位身着洁白星航袍的巡游医疗官拦住了你的战机：“星塔深处危机四伏，只需一点星币，我可为你修复舰体或净化冗余模块。”',
      options: [
        {
          label: `支付 35 星币接受纳米修复（回复 ${Math.round(run.maxHp * 0.25)} HP）`,
          tone: 'good',
          disabled: (g) => g.run.gold < 35,
          apply: (g) => {
            g.run.gold -= 35;
            const h = Math.round(g.run.maxHp * 0.25);
            g.healOutCombat(h);
            return `支付 35 星币，回复了 ${h} HP！`;
          }
        },
        {
          label: '支付 65 星币净化 1 张卡牌（移除牌库中任意 1 张牌）',
          tone: 'gold',
          goldCost: 65,
          disabled: (g) => g.run.gold < 65 || g.run.deck.length <= 1,
          action: 'remove'
        },
        {
          label: '谢绝并离开',
          tone: 'safe',
          apply: () => '你向医疗官致意后继续启航。'
        }
      ]
    },
    {
      id: 'sensory_stone',
      title: '全息记忆石碑',
      icon: '💎',
      text: '舱壁矗立着一块流淌着星尘记忆的晶体石碑。将神经链路接入其中，可唤醒尘封的古代无色战术模块，但过度同步会灼伤神经。',
      options: [
        {
          label: '浅层读取记忆（免费获得 1 张随机无色强力卡）',
          tone: 'safe',
          apply: (g) => {
            const pool = getColorlessPool();
            const cid = pool[Math.floor(Math.random() * pool.length)];
            g.addCardToDeck(cid, false);
            return `唤醒记忆，获得无色卡【${CARDS[cid].name}】！`;
          }
        },
        {
          label: '深度共鸣同步（失去 5 HP，获得 2 张随机无色强力卡）',
          tone: 'good',
          apply: (g) => {
            g.damageOutCombat(5);
            const pool = getColorlessPool().slice().sort(() => Math.random() - 0.5).slice(0, 2);
            pool.forEach(cid => g.addCardToDeck(cid, false));
            return `承受 5 点神经灼伤，获得：${pool.map(cid => '【' + CARDS[cid].name + '】').join('、')}！`;
          }
        },
        {
          label: '过载全量同步（失去 10 HP，获得 3 张随机无色强力卡）',
          tone: 'risk',
          apply: (g) => {
            g.damageOutCombat(10);
            const pool = getColorlessPool().slice().sort(() => Math.random() - 0.5).slice(0, 3);
            pool.forEach(cid => g.addCardToDeck(cid, false));
            return `承受 10 点过载伤害，获得：${pool.map(cid => '【' + CARDS[cid].name + '】').join('、')}！`;
          }
        }
      ]
    },
    {
      id: 'ghost_council',
      title: '幽灵议会契约',
      icon: '👻',
      text: '数道半透明的量子幽影环绕着你的战机，齐声低语：“献出一部分生命容器，换取跨越生死的无实体相位之力……”',
      options: [
        {
          label: `接受契约（永久失去 ${ghostHpLoss} 最大生命，向牌库加入 3 张「幽灵投影」！）`,
          tone: 'risk',
          disabled: (g) => g.run.maxHp <= 20,
          apply: (g) => {
            const loss = Math.max(0, Math.min(g.run.maxHp - 20, Math.round(g.run.maxHp * 0.30)));
            g.run.maxHp = Math.max(20, g.run.maxHp - loss);
            g.run.hp = Math.min(g.run.hp, g.run.maxHp);
            for (let i = 0; i < 3; i++) g.addCardToDeck('cl_apparition', false);
            return `契约达成！最大生命值 -${loss}，牌库加入了 3 张【幽灵投影】！`;
          }
        },
        {
          label: '拒绝幽灵议会并离开',
          tone: 'safe',
          apply: () => '幽影消散在星海迷雾中，你保持了完整舰体。'
        }
      ]
    }
  ];

  if (forcedId) {
    const exact = EVENTS.find(e => e.id === forcedId);
    if (exact) return exact;
  }

  // Prefer unseen events in this run
  const seen = run.seenEvents || [];
  const avail = EVENTS.filter(e => !seen.includes(e.id));
  const pickPool = avail.length ? avail : EVENTS;
  const chosen = pickPool[Math.floor(Math.random() * pickPool.length)];
  run.seenEvents = [...seen, chosen.id];
  return chosen;
}
