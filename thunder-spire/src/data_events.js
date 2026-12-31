// 12 Authentic Slay the Spire-flavored Sci-Fi Events with Act Gating & Balanced Risk/Reward

function generateRandomEvent(run, forcedId = null, randFn = Math.random, forcedAllyId = null) {
  const baseRand = typeof randFn === 'function' ? randFn : Math.random;
  const shuffleWith = (arr, rFn) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rFn() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const otherPilots = PILOTS.filter(p => p.id !== run.pilotId);
  const ally = (forcedAllyId !== null && forcedAllyId !== undefined)
    ? (otherPilots.find(p => p.id === forcedAllyId) || otherPilots[0])
    : otherPilots[Math.floor(baseRand() * otherPilots.length)];
  const podHpLoss = Math.max(12, Math.round(run.maxHp * 0.22));
  const idolHpLoss = Math.max(14, Math.round(run.maxHp * 0.22));
  const altarHpLoss = Math.max(18, Math.round(run.maxHp * 0.24));
  const ghostHpLoss = Math.max(0, Math.min(run.maxHp - 20, Math.round(run.maxHp * 0.45)));
  const copilotHeal = Math.max(10, Math.round(run.maxHp * 0.22));
  const medBayHeal = Math.max(14, Math.round(run.maxHp * 0.28));

  const EVENTS = [
    {
      id: 'copilot_meet',
      minAct: 1,
      allyId: ally.id,
      title: `星海偶遇：${ally.name}驰援`,
      portrait: ally.portrait,
      text: `跃迁航道中，${ally.zodiac}驾驶员「${ally.name}」向你发来加密通讯：“前方的尖塔火力密集，需要我的战术支援吗？”`,
      options: [
        {
          label: `接受 ${ally.name} 的王牌秘技（获得「${CARDS[ally.sigCard].name}」）`,
          tone: 'good',
          apply: (g) => { g.addCardToDeck(ally.sigCard, false); return `获得跨流派王牌【${CARDS[ally.sigCard].name}】！`; }
        },
        {
          label: `协同整备（回复 ${copilotHeal} HP）`,
          tone: 'safe',
          apply: (g) => { g.healOutCombat(copilotHeal); return `协同修复完成，回复 ${copilotHeal} HP！`; }
        },
        {
          label: `交换星币情报（获得 50 星币）`,
          tone: 'gold',
          apply: (g) => { g.gainGold(50); return '获得 50 星币！'; }
        }
      ]
    },
    {
      id: 'golden_idol',
      minAct: 1,
      title: '星海黄金星核',
      icon: '🗿',
      text: '废弃的古代星舰核心室中央悬浮着一枚价值连城的黄金星核，周围布满激光触发器。',
      options: [
        {
          label: `强行夺取（获得 115 星币，但承受 ${idolHpLoss} 点激光伤害）`,
          tone: 'risk',
          apply: (g) => { g.gainGold(115); g.damageOutCombat(idolHpLoss); return `夺得 115 星币，装甲受损失去 ${idolHpLoss} HP！`; }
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
      minAct: 1,
      title: '远古军工进化舱',
      icon: '⚒️',
      text: '舱内闪烁着高维量子光束：“检测到过时基础武器，可执行脉冲批量强化或精准单卡超频……均会伴随一定过载损伤。”',
      options: [
        {
          label: `过载脉冲强化随机 3 张「打击/防御」（随机最多 3 张升级+，失去 ${podHpLoss} HP）`,
          tone: 'risk',
          disabled: (g) => !g.run.deck.some(c => !c.upgraded && (c.id.endsWith('_strike') || c.id.endsWith('_defend'))),
          apply: (g) => {
            const rFn = g.rng || baseRand;
            const cands = shuffleWith(
              g.run.deck.filter(c => !c.upgraded && (c.id.endsWith('_strike') || c.id.endsWith('_defend'))),
              rFn
            ).slice(0, 3);
            cands.forEach(c => { c.upgraded = true; });
            g.damageOutCombat(podHpLoss);
            const names = cands.map(c => CARDS[c.id].name + '+').join('、');
            return `过载强化了 ${cands.length} 张基础牌（${names}），承受 ${podHpLoss} 点过载伤害！`;
          }
        },
        {
          label: '精准强化 1 张自选卡牌（升级+，失去 6 HP）',
          tone: 'good',
          hpCost: 6,
          disabled: (g) => !g.run.deck.some(c => !c.upgraded && CARDS[c.id] && CARDS[c.id].up),
          action: 'smith'
        },
        {
          label: '谨慎离开进化舱（无事发生）',
          tone: 'safe',
          apply: () => '你关闭了进化舱光束，保持舰体完好离去。'
        }
      ]
    },
    {
      id: 'black_altar',
      minAct: 1,
      title: '黑洞遗物祭坛',
      icon: '🕳️',
      text: '一座散发幽紫光芒的星核装置低声呢喃：“以星舰的耐久，换取银河失落的秘宝……”',
      options: [
        {
          label: `献祭 ${altarHpLoss} HP，随机获得 1 件非普通或稀有星核遗物`,
          tone: 'risk',
          apply: (g) => { g.damageOutCombat(altarHpLoss); const r = g.grantRandomRelic(['uncommon', 'rare']); return `失去 ${altarHpLoss} HP，获得遗物【${r ? r.name : '星币补偿'}】！`; }
        },
        {
          label: (g) => {
            const hasSozu = g.run.relics.some(r => r.id === 'boss_sozu');
            const potFull = g.run.potions.every(p => p !== null);
            if (hasSozu) return '献祭 75 星币，获得 2 瓶随机战术药剂（已持禁药封锁器，无法获取药水）';
            if (potFull) return '献祭 75 星币，获得 2 瓶随机战术药剂（药剂槽已满，请先丢弃顶栏药剂）';
            return '献祭 75 星币，获得 2 瓶随机战术药剂';
          },
          tone: 'gold',
          disabled: (g) => g.run.gold < 75 || g.run.relics.some(r => r.id === 'boss_sozu') || g.run.potions.every(p => p !== null),
          apply: (g) => {
            if (g.run.relics.some(r => r.id === 'boss_sozu')) return '受禁药封锁器限制，无法获取药剂（未扣除星币）。';
            if (g.run.potions.every(p => p !== null)) return '药剂槽已满，无法装填药剂（未扣除星币）。';
            g.run.gold -= 75;
            const p1 = g.grantRandomPotion();
            const p2 = g.grantRandomPotion();
            const got = [p1, p2].filter(Boolean);
            return `花费 75 星币，补给 ${got.length} 瓶战术药剂（${got.map(p => p.name).join('、')}）！`;
          }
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
      minAct: 2,
      title: '量子镜像复制仪',
      icon: '🪞',
      text: '你在走廊发现一台完好的量子复制舱，它能将你牌库中的任意一张王牌精确克隆，或将累赘彻底分解。',
      options: [
        { label: '复制牌库中任意 1 张卡牌（承受 8 HP 量子过载）', tone: 'risk', hpCost: 8, action: 'duplicate' },
        { label: '移除牌库中任意 1 张卡牌（无代价）', tone: 'good', disabled: (g) => g.run.deck.length <= 1, action: 'remove' },
        { label: '拆卸零件（获得 45 星币）', tone: 'gold', apply: (g) => { g.gainGold(45); return '拆解获得 45 星币！'; } }
      ]
    },
    {
      id: 'med_bay',
      minAct: 1,
      title: '废弃星港医疗舱',
      icon: '🏥',
      text: '医疗舱的纳米修复液还剩最后一罐，你可以选择急救、扩容体质，或是逆向提取一枚无色战术模块。',
      options: [
        {
          label: `浸泡纳米液（回复 ${medBayHeal} HP，即 28% 最大生命值）`,
          tone: 'good',
          apply: (g) => { g.healOutCombat(medBayHeal); return `回复了 ${medBayHeal} HP！`; }
        },
        {
          label: '基因强化（永久 +6 最大生命值）',
          tone: 'good',
          apply: (g) => { g.gainMaxHp(6); return '永久提升 +6 最大生命值！'; }
        },
        {
          label: '逆向提炼通用卡（失去 6 HP，随机获得 1 张无色强力卡）',
          tone: 'risk',
          apply: (g) => {
            const rFn = g.rng || baseRand;
            g.damageOutCombat(6);
            const pool = getColorlessPool();
            const cid = pool[Math.floor(rFn() * pool.length)];
            g.addCardToDeck(cid, false);
            return `承受 6 HP 排异损伤，获得无色卡【${CARDS[cid].name}】！`;
          }
        }
      ]
    },
    {
      id: 'wallfacer_vault',
      minAct: 2,
      title: '面壁者秘密缓存',
      icon: '🔐',
      text: '你在星图暗格中发现了一个标有「面壁计划」的加密保险箱，里面封存着高危高回报的战略武装。',
      options: [
        {
          label: '强行破译（随机获得 1 张本职业稀有金卡 + 75 星币，但加入 1 张「诅咒·痛楚」）',
          tone: 'risk',
          apply: (g) => {
            const rFn = g.rng || baseRand;
            const rares = getClassRewardPool(g.pilot.classId).rare;
            const cid = rares[Math.floor(rFn() * rares.length)];
            g.addCardToDeck(cid, false);
            g.gainGold(75);
            g.addCardToDeck('cu_pain', false);
            return `获得稀有金卡【${CARDS[cid].name}】与 75 星币，但携带了「诅咒·痛楚」！`;
          }
        },
        {
          label: '安全提取表层物资（获得 1 瓶药剂 + 25 星币）',
          tone: 'safe',
          apply: (g) => { g.grantRandomPotion(); g.gainGold(25); return '获得 1 瓶随机药剂与 25 星币！'; }
        }
      ]
    },
    {
      id: 'star_forge',
      minAct: 1,
      title: '超新星锻炉',
      icon: '🔥',
      text: '炽热的恒星熔炉仍在运转，可将平庸的基础牌重铸蜕变，或冒着热浪为武器淬炼锋芒。',
      options: [
        {
          label: '恒星重铸（失去 10 HP，随机将 2 张基础牌蜕变为本职业非普通/稀有卡）',
          tone: 'risk',
          apply: (g) => {
            const rFn = g.rng || baseRand;
            const basics = g.run.deck.filter(c => c.id.endsWith('_strike') || c.id.endsWith('_defend'));
            if (!basics.length) {
              g.gainGold(45);
              return '没有可重铸的基础牌，从炉渣中回收了 45 星币！';
            }
            g.damageOutCombat(10);
            const pool = [...getClassRewardPool(g.pilot.classId).uncommon, ...getClassRewardPool(g.pilot.classId).rare];
            const picks = shuffleWith(basics, rFn).slice(0, 2);
            const names = [];
            for (const b of picks) {
              g.removeCardFromDeck(b.uid);
              const newId = pool[Math.floor(rFn() * pool.length)];
              const added = g.addCardToDeck(newId, false);
              names.push(CARDS[newId].name + (added && added.upgraded ? '+' : ''));
            }
            return `承受 10 点灼伤，重铸获得：${names.join('、')}！`;
          }
        },
        {
          label: '淬炼 2 张随机卡牌升级为 +（失去 12 HP）',
          tone: 'risk',
          disabled: (g) => !g.run.deck.some(c => !c.upgraded && CARDS[c.id] && CARDS[c.id].up),
          apply: (g) => {
            g.damageOutCombat(12);
            const a = g.upgradeRandomDeckCard();
            const b = g.upgradeRandomDeckCard();
            return `失去 12 HP，升级了 ${[a, b].filter(Boolean).map(x => CARDS[x.id].name + '+').join('、') || '无'}！`;
          }
        },
        {
          label: '远离熔炉（无事发生）',
          tone: 'safe',
          apply: () => '你绕过了高温熔炉区。'
        }
      ]
    },
    {
      id: 'gremlin_wheel',
      minAct: 1,
      title: '星际幸运轮盘',
      icon: '🎡',
      text: '一名戴着护目镜的星港机械地精推来一台霓虹闪烁的巨型轮盘：“免费转动一次！大奖星币、秘宝遗物、纳米修复，或者……一点小小的激光惊吓！”',
      options: [
        {
          label: '转动星际幸运轮盘！（随机触发 6 种命运之一）',
          tone: 'gold',
          apply: (g) => {
            const rFn = g.rng || baseRand;
            const roll = Math.floor(rFn() * 6);
            if (roll === 0) {
              g.gainGold(75);
              return '🎉 指针停在金库格！获得 75 星币！';
            }
            if (roll === 1) {
              const r = g.grantRandomRelic();
              return `✨ 指针停在秘宝格！获得星核遗物【${r ? r.name : '星币补偿'}】！`;
            }
            if (roll === 2) {
              const h = Math.round(g.run.maxHp * 0.30);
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
            const dmg = Math.max(6, Math.round(g.run.maxHp * 0.12));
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
      minAct: 1,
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
      minAct: 2,
      title: '全息记忆石碑',
      icon: '💎',
      text: '舱壁矗立着一块流淌着星尘记忆的晶体石碑。将神经链路接入其中，可唤醒尘封的古代无色战术模块，但过度同步会剧烈灼伤神经。',
      options: [
        {
          label: '浅层读取记忆（免费获得 1 张随机无色强力卡）',
          tone: 'safe',
          apply: (g) => {
            const rFn = g.rng || baseRand;
            const pool = getColorlessPool();
            const cid = pool[Math.floor(rFn() * pool.length)];
            g.addCardToDeck(cid, false);
            return `唤醒记忆，获得无色卡【${CARDS[cid].name}】！`;
          }
        },
        {
          label: '深度共鸣同步（失去 8 HP，获得 2 张随机无色强力卡）',
          tone: 'good',
          apply: (g) => {
            const rFn = g.rng || baseRand;
            g.damageOutCombat(8);
            const pool = shuffleWith(getColorlessPool(), rFn).slice(0, 2);
            pool.forEach(cid => g.addCardToDeck(cid, false));
            return `承受 8 点神经灼伤，获得：${pool.map(cid => '【' + CARDS[cid].name + '】').join('、')}！`;
          }
        },
        {
          label: '过载全量同步（失去 16 HP，获得 3 张随机无色强力卡）',
          tone: 'risk',
          apply: (g) => {
            const rFn = g.rng || baseRand;
            g.damageOutCombat(16);
            const pool = shuffleWith(getColorlessPool(), rFn).slice(0, 3);
            pool.forEach(cid => g.addCardToDeck(cid, false));
            return `承受 16 点过载伤害，获得：${pool.map(cid => '【' + CARDS[cid].name + '】').join('、')}！`;
          }
        }
      ]
    },
    {
      id: 'ghost_council',
      minAct: 2,
      title: '幽灵议会契约',
      icon: '👻',
      text: '数道半透明的量子幽影环绕着你的战机，齐声低语：“献出近半的生命容器，换取跨越生死的无实体相位之力……”',
      options: [
        {
          label: `接受契约（永久失去 ${ghostHpLoss} 最大生命，向牌库加入 3 张「幽灵投影」！）`,
          tone: 'risk',
          disabled: (g) => g.run.maxHp <= 20,
          apply: (g) => {
            const loss = Math.max(0, Math.min(g.run.maxHp - 20, Math.round(g.run.maxHp * 0.45)));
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

  // Filter by Act eligibility (Act 1 focuses on core early-game events; Act 2+ unlocks high-tier events)
  const curAct = run.act || 1;
  const actEligible = EVENTS.filter(e => curAct >= (e.minAct || 1));
  const seen = run.seenEvents || [];
  const avail = actEligible.filter(e => !seen.includes(e.id));
  const pickPool = avail.length ? avail : actEligible;
  const chosen = pickPool[Math.floor(baseRand() * pickPool.length)];
  run.seenEvents = [...seen, chosen.id];
  return chosen;
}
