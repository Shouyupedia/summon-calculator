import { formatChance, validate } from '../shared.mjs';

const FEATURED_RATE = 0.01;
const MISS = 1 - FEATURED_RATE;
const FIVE_STAR_RATE = 0.02;
const HARD_PITY = 160;
const BANNER_REWARD = 120;

export const defaults = {
  scenario: 'skip',
  budget: 80,
  future: 0,
  currentOnly: 0,
  sharedMisses: 0,
  currentProgress: 0,
  bonusTaken: false,
  currentKind: 'permanent',
  wantExtra: false,
  offRoster: 0,
  regularRoster: 0,
  regularMisses: 0,
};

export const sources = [
  {
    author: '《星塔旅人》运营团队',
    title: '「夜月倾流，闪烁刀影里」旅人限时招募，卡池详情截图',
    site: '《星塔旅人》国服客户端，Momol 上传至 TapTap',
    date: '20 Oct. 2025',
    url: 'https://img2-tc.tapimg.com/moment/etag/Fsx7A22WjOJxvbsgHBV6xX41aoHP_20251020160622.png/_tap_ugc.jpg',
  },
  {
    author: '《星塔旅人》运营团队',
    title: '旅人常驻招募，卡池详情截图',
    site: '《星塔旅人》国服客户端，Momol 上传至 TapTap',
    date: '20 Oct. 2025',
    url: 'https://img2-tc.tapimg.com/moment/etag/FgxjR9KK8sel3uUwzrJVyzIn7lgX_20251020160627.png/_tap_ugc.jpg',
  },
  {
    author: '《星塔旅人》运营团队',
    title: '「圣夜送礼大作战」限时招募开启',
    site: 'TapTap',
    date: '21 Dec. 2025',
    url: 'https://www.taptap.cn/moment/751133570713521467',
  },
  {
    author: '《星塔旅人》运营团队',
    title: '「命定奇遇」&「心弦定音」活动说明',
    site: 'TapTap',
    date: '8 Mar. 2026',
    url: 'https://www.taptap.cn/moment/779005750734226750',
  },
  {
    author: '『ステラソラ』運営チーム',
    title: '巡遊者ピックアップガチャ【始まりとの邂逅】',
    site: 'ステラソラ 公式サイト',
    date: '19 Oct. 2026',
    url: 'https://stellasora.jp/news/4875',
  },
  {
    author: 'ステラソラ攻略班',
    title: '【ステラソラ】ガチャの天井と確定演出・排出率の仕様',
    site: 'Game8',
    date: '13 Nov. 2026',
    url: 'https://game8.jp/stellasora/733382',
  },
];

const isPermanent = (s) => s.scenario === 'both' && s.currentKind === 'permanent';

export function fields(state = {}) {
  const s = { ...defaults, ...state };
  const items = [
    {
      key: 'sharedMisses',
      label: '限时池连续未抽到当期五星的次数',
      type: 'number',
      min: 0,
      max: 159,
      hint: '查看上一次实际抽到概率提升五星后的次数。抽到其他五星或领取 120 抽奖励时，这项计数继续保留。',
    },
    {
      key: 'offRoster',
      label: '下期限时池非当期五星人数（等概率）',
      type: 'number',
      min: 0,
      max: 300,
      hint: '查看下期限时池的非当期五星名单。确认指定常驻角色在内且各人等概率时填写名单总人数，否则填 0。',
    },
  ];
  if (s.scenario === 'both') {
    items.push({
      key: 'currentKind',
      label: '本期卡池类型',
      type: 'select',
      options: [
        { value: 'permanent', label: '旅人常驻招募' },
        { value: 'featured', label: '常驻角色的限时概率提升池' },
      ],
      hint: '卡池详情中的招募类型决定保底是否与下期共享。',
    });
  }
  if (s.scenario === 'owned') {
    items.push({
      key: 'wantExtra',
      label: '还想获得一份本期角色',
      type: 'checkbox',
      hint: '仅在下期首份概率相同的方案中，优先争取本期再获得一份。',
    });
  }
  if (isPermanent(s)) {
    items.push({
      key: 'regularRoster',
      label: '常驻池等概率五星人数',
      type: 'number',
      min: 0,
      max: 300,
      hint: '想计算本期指定角色时，请先确认其在名单内，而且各五星权重相同。填 0 表示未知，下期概率仍可计算。',
    });
    if (Number(s.regularRoster) > 0) {
      items.push({
        key: 'regularMisses',
        label: '常驻池连续未出任意五星的次数',
        type: 'number',
        min: 0,
        max: 159,
        hint: '普通常驻池有自己的 160 抽计数。上一次抽到任何五星时，这项计数归零。',
      });
    }
  } else {
    items.push({
      key: 'currentProgress',
      label: '本池 120 抽领取进度',
      type: 'number',
      min: 0,
      max: 120,
      hint: '填写本次限时卡池的累计抽数。抽满 120 次或更多时填 120。',
    });
    if (Number(s.currentProgress) >= BANNER_REWARD) {
      items.push({
        key: 'bonusTaken',
        label: '本池 120 抽奖励已经领取',
        type: 'checkbox',
        hint: '未领取时，现有奖励可以立即领取，限时池的 160 抽计数会保留。',
      });
    }
  }
  return items;
}

function naturalSuccess(draws) {
  return -Math.expm1(draws * Math.log1p(-FEATURED_RATE));
}

function guaranteeAt(sharedMisses) {
  return Math.min(BANNER_REWARD, HARD_PITY - sharedMisses);
}

function nextChance(draws, sharedMisses) {
  return draws >= guaranteeAt(sharedMisses) ? 1 : naturalSuccess(draws);
}

function offBannerChance(ordinaryDraws, share) {
  const targetRate = (FIVE_STAR_RATE - FEATURED_RATE) * share;
  const combinedRate = FEATURED_RATE + targetRate;
  return (targetRate / combinedRate) * -Math.expm1(ordinaryDraws * Math.log1p(-combinedRate));
}

// If the complement is smaller than double precision, preserve strict inequality.
function belowOne(value) {
  return Math.max(0, Math.min(1 - Number.EPSILON / 2, value));
}

// Every probability in this module is exactly 1 only when the rules exclude
// all failures; belowOne() keeps other values strictly below 1.
const percent = (value) => formatChance(value, value === 1);

function bestNextWithTickets(draws, sharedMisses, tickets) {
  const baseline = nextChance(draws, sharedMisses);
  const threshold = HARD_PITY - draws;
  if (draws === 0 || baseline === 1 || sharedMisses + tickets < threshold) return baseline;

  // failure[h] is the chance of never reaching threshold before tickets run out.
  let failure = new Float64Array(threshold + 1);
  let following = new Float64Array(threshold + 1);
  failure.fill(1, 0, threshold);
  for (let remaining = 1; remaining <= tickets; remaining++) {
    const reset = FEATURED_RATE * failure[0];
    for (let h = 0; h < threshold; h++) {
      following[h] = reset + MISS * failure[h + 1];
    }
    [failure, following] = [following, failure];
  }
  return belowOne(1 - Math.pow(MISS, draws) * failure[sharedMisses]);
}

// Probability on the next banner after a fixed number of shared current draws.
function nextAfterFixedCurrent(drawsNow, nextDraws, sharedMisses) {
  if (drawsNow === 0) return nextChance(nextDraws, sharedMisses);
  if (nextDraws === 0 || nextDraws >= BANNER_REWARD) return nextDraws === 0 ? 0 : 1;
  let mass = new Float64Array(HARD_PITY);
  let next = new Float64Array(HARD_PITY);
  mass[sharedMisses] = 1;
  for (let i = 0; i < drawsNow; i++) {
    next.fill(0);
    next[0] = mass[HARD_PITY - 1];
    for (let h = 0; h < HARD_PITY - 1; h++) {
      next[0] += FEATURED_RATE * mass[h];
      next[h + 1] = MISS * mass[h];
    }
    [mass, next] = [next, mass];
  }
  let belowThreshold = 0;
  for (let h = 0; h < HARD_PITY - nextDraws; h++) belowThreshold += mass[h];
  return belowOne(1 - Math.pow(MISS, nextDraws) * belowThreshold);
}

// The other permanent five-stars reset that pool's hard pity without fulfilling the target.
function permanentTargetChance(draws, misses, size) {
  if (size === 1 && draws >= HARD_PITY - misses) return 1;
  if (draws === 0) return 0;
  let failure = new Float64Array(HARD_PITY).fill(1);
  let next = new Float64Array(HARD_PITY);
  const otherShare = 1 - 1 / size;
  for (let i = 0; i < draws; i++) {
    const other = otherShare * failure[0];
    next[HARD_PITY - 1] = other;
    for (let h = 0; h < HARD_PITY - 1; h++) {
      next[h] = (1 - FIVE_STAR_RATE) * failure[h + 1] + FIVE_STAR_RATE * other;
    }
    [failure, next] = [next, failure];
  }
  return belowOne(1 - failure[misses]);
}

function recommendation(s) {
  const { n, e, h, threshold, certain, safeCommon, wanted, permanent, bonusDistance, triesForFirst, budget } = s;
  const claim = !permanent && bonusDistance === 0 ? '本期的 120 抽奖励可以立即领取，领取后共享计数保持原值。' : '';
  if (permanent) {
    const vouchers = e > 0 ? `本期可以先用 ${e} 张常驻专用券争取目标。` : '当前没有常驻专用券。';
    const reserve =
      safeCommon > 0
        ? `通用抽最多可投入 ${safeCommon} 抽而保持下期最高概率。`
        : '现有通用抽全留给下期，才能保持下期最高概率。';
    return {
      title: safeCommon > 0 ? '优先使用常驻券，通用抽有余量' : e > 0 ? '使用常驻券，通用抽留给下期' : '通用抽留给下期',
      body: `常驻池与下期限时池各自计算保底。${vouchers}${reserve}常驻目标若可等到下期，在名单和费率相同的条件下，也可以先拿下期角色，再用剩余资源补常驻。`,
    };
  }
  if (n === 0) {
    return {
      title: '下期还缺可用抽数',
      body: `${claim}目前下期有 0 抽，共享保底也需要至少 1 次招募才能触发。${wanted && e > 0 && bonusDistance !== 0 ? `本期可以用最多 ${e} 张专用券争取一份目标。` : '本期用券不能代替下期的抽数。'}`,
    };
  }
  if (n < BANNER_REWARD && certain) {
    return {
      title: '停在当前计数，下期已可必得',
      body: `${claim}当前共享计数为 ${h}，下期已有足够抽数。此时继续抽本期，哪怕只用一张到期券，也可能抽出本期目标并清零计数。建议把 ${budget} 抽通用资源留到下期。`,
    };
  }
  if (n >= BANNER_REWARD) {
    if (wanted && bonusDistance !== 0 && triesForFirst > 0) {
      return {
        title: '留足下期 120 抽，再争取本期一份',
        body: `本期先用专用券，再按需使用至多 ${safeCommon} 抽通用资源。出到一份或领到 120 抽奖励时即可停手。下期仍有至少 120 抽。`,
      };
    }
    return {
      title: wanted && bonusDistance === 0 ? '领取本期奖励，保留下期抽数' : '保留通用抽，下期可以必得',
      body: `${claim}下期可用 ${n} 抽，即使共享计数归零，120 抽也能领取一份。既定目标下，本期可以省下全部 ${budget} 抽通用资源。`,
    };
  }
  if (h + e >= threshold) {
    return {
      title: '只用到期券，共享计数达标即停',
      body: `${claim}本期逐张使用专用券。共享计数到 ${threshold} 时停手，下期 ${n} 抽即可必得。抽到本期概率提升五星会使计数归零。如果剩余专用券已经无法达到 ${threshold}，${wanted && bonusDistance !== 0 ? '仍需本期一份时可继续用券，拿到后即可停手' : '可以停手'}。全部通用抽留给下期。`,
    };
  }
  if (wanted && e > 0 && bonusDistance !== 0) {
    return {
      title: '只用本期专用券争取一份',
      body: `现有 ${e} 张专用券即使全部未出本期目标，也达不到下期必得所需的共享计数 ${threshold}。用这些券争取本期一份时，下期首份概率保持原值。通用抽全部保留。`,
    };
  }
  return {
    title: '本期停手，通用抽留给下期',
    body: `${claim}下期可用 ${n} 抽。现有本期专用券无法把共享计数提高到 ${threshold}。本期停手可保留下期的最高概率。`,
  };
}

export function calculate(input = {}) {
  const state = { ...defaults, ...input };
  validate(state, fields(state));
  const { budget, future } = state;
  const n = budget + future;
  const e = state.currentOnly;
  const h = state.sharedMisses;
  const permanent = isPermanent(state);
  const t = permanent ? 0 : state.currentProgress;
  const wanted = state.scenario === 'both' || (state.scenario === 'owned' && state.wantExtra);
  const bonusDistance = state.bonusTaken && t === BANNER_REWARD ? Infinity : BANNER_REWARD - t;
  const guarantee = guaranteeAt(h);
  const stopProb = nextChance(n, h);
  const ordinaryDraws = Math.min(n, BANNER_REWARD, HARD_PITY - h - 1);
  const offBanner = {
    any: offBannerChance(ordinaryDraws, 1),
    specific: state.offRoster > 0 ? offBannerChance(ordinaryDraws, 1 / state.offRoster) : null,
  };
  const certain = n >= guarantee;
  const threshold = HARD_PITY - n;
  const prob = permanent ? stopProb : bestNextWithTickets(n, h, e);
  const safeCommon = Math.min(budget, Math.max(0, n - (permanent ? guarantee : BANNER_REWARD)));
  let triesForFirst = e + safeCommon;
  if (!permanent && n > 0 && n < BANNER_REWARD) {
    triesForFirst = Math.min(e, Math.max(0, threshold - h));
  }
  const plan = { n, e, h, t, threshold, certain, safeCommon, wanted, permanent, bonusDistance, triesForFirst, budget };
  const action = recommendation(plan);
  const sourceHint =
    '国服客户端卡池详情列出五星基础概率 2% 和限时池 160 抽保底。Game8 的概率表列出限时池普通抽当期五星 1%、其他五星合计 1%。普通常驻池五星基础概率也为 2%。';
  let currentProb = null;
  let fixedPlan = null;
  const metrics = [
    {
      label: '本期可用通用抽上限',
      value: safeCommon + ' 抽',
      note: '达到上限仍能保持下期最高概率。没有第二目标时，本期可用 0 抽。',
    },
    { label: '共享保底剩余', value: HARD_PITY - h + ' 抽', note: '下期另有一次 120 抽领取机会。' },
  ];
  const proof = [
    {
      title: '分开记录两项计数',
      paragraphs: [
        '设 h 为连续未实际抽到限时池当期五星的次数。实际抽到当期五星时 h 归零。其他结果使 h 加 1。h 可以带到下一期同类限时池。',
        '每个适用卡池另有一次 120 抽领取。实际抽到当期角色不会清除这项累计进度。领取赠送角色也不会清空 h。下期的领取进度从零开始。',
        `当前 h = ${h}。若在这一刻换池，连续未出目标时，下期第 ${HARD_PITY - h} 抽会触发共享保底，第 120 抽能领取一份。两者较早者为 ${guarantee} 抽。`,
      ],
      formula: `G(h) = min(120, 160 − h)\nG(${h}) = min(120, ${HARD_PITY - h}) = ${guarantee}`,
    },
    {
      title: '计算现在停手的下期概率',
      paragraphs: [
        '设 n 为下期可以投入的抽数。每次尚未触发保底的抽取，以 1% 的概率得到当期目标。连续 n 次没有该角色的概率是 0.99 的 n 次方。达到 G(h) 后，即使普通抽取全部落空，也能拿到角色。',
        `当前通用抽为 ${budget}，下期确定新增 ${future} 抽，所以 n = ${n}。按当前计数停手，下期至少获得一份目标的概率为 ${percent(stopProb)}。`,
      ],
      formula: 'S(n,h) = 1 − 0.99ⁿ，n < G(h)\nS(n,h) = 1，n ≥ G(h)',
    },
    {
      title: '追下期首份时，歪出五星的概率',
      paragraphs: [
        `本期停手，将 ${n} 抽留给下期。下期抽到或领到首份当期五星，或用完预算时就停。共享保底那一抽必出当期五星。120 抽奖励在该次招募结束后领取，所以第 120 抽若为普通抽，仍可能歪。按当前预算和共享计数，最多有 k = ${ordinaryDraws} 次普通抽机会。`,
        '令 q 为普通抽命中所选非当期五星的概率。把所有非当期五星都算作命中时，q = 1%。若只看 m 名等概率非当期五星中的指定角色，q = 1% / m。首次在第 j 抽命中，要求前 j − 1 抽既未命中所选角色，也未出当期五星。抽到其他非当期五星会增加共享计数，可以继续追。',
      ],
      formula: 'k = min(n, 120, 159 − h)\nP = q × ∑ⱼ₌₁ᵏ (1 − 0.01 − q)ʲ⁻¹ = q / (0.01 + q) × [1 − (1 − 0.01 − q)ᵏ]',
    },
    {
      title: '通用抽能在本期花多少',
      paragraphs: [
        '先考虑一张可以留给下期的券。把它留给下期，遇到普通命中时就能取得下期目标。遇到未命中时，共享计数同样增加，下期的 120 抽进度也增加。因此用通用抽垫共享保底不能提高下期首份概率。',
        permanent
          ? `普通常驻的所有结果都保留共享计数 ${h}。为保持下期最高概率，本期通用抽上限为 min(${budget}, max(0, ${n} − ${guarantee})) = ${safeCommon}。`
          : `在共享池花任意一抽，都存在最后一抽命中本期角色、共享计数归零的可能。要允许本期花通用抽，同时保住下期首份概率，须预留下期 120 抽。本期上限为 min(${budget}, max(0, ${n} − 120)) = ${safeCommon}。`,
        '当下期抽数还没达到必得门槛时，从普通常驻花一张通用券会少一次下期命中机会。在共享池里，本期券先用完才会消耗通用券。此时提前拿通用券抽本期，存在这一抽本可在下期命中、而下期其余各抽全部落空的情形。因此两种池子超出上述上限时，下期概率都会严格降低。',
      ],
      formula: permanent ? 'C = min(当前通用抽, max(0, n − G(h)))' : 'C = min(当前通用抽, max(0, n − 120))',
    },
  ];

  if (permanent) {
    const size = state.regularRoster;
    const r = size > 0 ? state.regularMisses : 0;
    const detail = [
      `本情形中的专用券只可抽普通常驻池。使用 ${e} 张专用券，再投入至多 ${safeCommon} 抽通用资源，共有 ${triesForFirst} 次本期机会。目标提前出现时就停。下期最高概率为 ${percent(prob)}。`,
      '普通常驻的 160 抽保底给出名单内的任意五星。指定角色的机会还取决于名单和权重。常驻角色自己的限时概率提升池则使用共享计数和当池 120 抽领取。',
      '如果只要求最终拿到常驻角色，且常驻名单、概率和票券效力保持相同，先抽下期再补常驻，也可保留原来给常驻的尝试次数。下期角色提前出现时，剩余的通用资源还可回到常驻池。若目标也在下期限时池的非当期五星名单中，可查看本期停手后下期歪出指定常驻五星的概率。',
    ];
    if (size > 0) {
      const target = permanentTargetChance(triesForFirst, r, size);
      currentProb = target;
      metrics.push({
        label: '本期常驻指定角色概率',
        value: percent(target),
        note: `名单内 ${size} 名五星等概率，当前最多抽 ${triesForFirst} 次。`,
      });
      detail.push(
        `按填写的 ${size} 名等权五星和常驻计数 ${r} 计算。令 F(k,r) 为再抽 k 次仍无指定角色的概率。普通抽出五星的概率 a = 0.02，在 r = 159 时 a = 1。抽到其他五星会把 r 清零。由 F(0,r) = 1 递推，所得本期指定角色概率为 ${percent(target)}。`,
      );
    } else {
      metrics.push({
        label: '本期常驻指定角色概率',
        value: '待填五星名单',
        note: '名单未知时，下期概率与通用抽上限仍可确定。',
      });
    }
    proof.push({
      title: '普通常驻池如何计算指定角色',
      paragraphs: detail,
      formula:
        'F(k,r) = (1 − a) F(k − 1,r + 1) + a (1 − 1/m) F(k − 1,0)\n在 r = 159 时仅保留第二项。目标概率 = 1 − F(k,r)',
    });
  } else {
    const ticketText =
      n === 0
        ? '下期没有抽数，任何数量的本期券都无法提前取得下期角色。'
        : n >= BANNER_REWARD
          ? `下期可用 ${n} 抽，超过或达到当池 120 抽领取门槛。当前专用券的结果不会改变下期必得。`
          : certain
            ? `当前 h = ${h} 已达到 K = ${threshold}。停手即可保住下期必得。抽出本期目标会损失这一条件。`
            : `当前 K = 160 − ${n} = ${threshold}，h = ${h}，本期有 ${e} 张专用券。根据递推和停手条件，下期最高概率为 ${percent(prob)}。`;
    proof.push({
      title: '到期券也要选择停手时间',
      paragraphs: [
        '当 1 ≤ n < 120 时，令 K = 160 − n。只要 h 达到 K，立刻换池就能保证下期角色。h 小于 K 时，立刻换池的概率始终为 1 − 0.99ⁿ。此时只使用本期券，最多能提高该概率。',
        '令 L(e,h) 为使用至多 e 张本期券，仍未到达 K 的概率。未命中使计数加 1，命中使计数清零。达到 K 就停止。在未能达到 K 的分支，下期仍可能靠普通抽取取得目标。有限张券有可能张张命中本期目标，所以小于 100% 的结果不能当作必得。',
        ticketText,
      ],
      formula:
        'L(0,h) = 1（h < K），L(e,h) = 0（h ≥ K）\nL(e,h) = 0.01 L(e − 1,0) + 0.99 L(e − 1,h + 1)\nP(下期至少一份) = 1 − 0.99ⁿ L(e,h)',
    });
    if (wanted || bonusDistance === 0) {
      const sureAfter = Math.min(HARD_PITY - h, bonusDistance);
      const target = triesForFirst >= sureAfter ? 1 : naturalSuccess(triesForFirst);
      currentProb = target;
      metrics.push({
        label: state.scenario === 'owned' ? '本期再获一份概率' : '本期获得一份概率',
        value: percent(target),
        note: '在本期结束前取得，下期首份概率保持最高。',
      });
      proof.push({
        title: state.scenario === 'owned' ? '本期重复角色如何计算' : '本期限时池的一份角色',
        paragraphs: [
          bonusDistance === Infinity
            ? '本池的 120 抽奖励已经领取，下一份需要在招募中实际抽出。'
            : `本池当前的领取进度为 ${t}/120。再抽 ${bonusDistance} 次即可领取一份。已经实际抽到过的角色不会使这项进度消失。`,
          `沿着始终未抽到本期目标的分支，按下期优先的规则，最多还有 ${triesForFirst} 次尝试。若先达到 160 的共享保底或可领的 120 抽奖励，本期必得一份。此前连续未中的概率是 0.99 的尝试次数次方。本期获得一份的概率为 ${percent(target)}。`,
        ],
        formula: 'D = min(160 − h, 本池离可领取奖励的抽数)\nP(本期一份) = 1（m ≥ D），否则为 1 − 0.99ᵐ',
      });
    }
    if (wanted && bonusDistance > 0 && Number.isFinite(bonusDistance) && bonusDistance <= e + budget) {
      const spent = Math.max(0, bonusDistance - e);
      const after = nextAfterFixedCurrent(bonusDistance, n - spent, h);
      // Compare with the recommended plan (best next chance, then best current
      // chance), not with stopping at once: expiring tickets can raise both.
      const loss = Math.max(0, prob - after);
      const gain = 1 - currentProb;
      const threshold = gain > 0 ? loss / gain : loss > 0 ? Infinity : 0;
      fixedPlan = { draws: bonusDistance, common: spent, prob: after, threshold };
      const verdict =
        gain === 0
          ? '推荐方案已经保证本期一份，补满不会再增加本期收益，只可能降低下期概率。'
          : `设下期一份的价值为 1，本期一份的价值为 w，忽略剩余资源和更多重复。推荐方案的期望价值是 ${percent(prob)} + w × ${percent(currentProb)}，补满是 ${percent(after)} + w。两者相等时 w = ${threshold.toFixed(6)}。w 达到这个值时，补满至少与推荐方案一样好。`;
      proof.push({
        title: '比较推荐方案和补满 120 抽',
        paragraphs: [
          `另一种计划是本期固定再抽 ${bonusDistance} 次，直到领到奖励再换池。它使用 ${Math.min(e, bonusDistance)} 张本期券和 ${spent} 抽通用资源，本期必得一份。对每次命中或未命中后的共享计数加权，下期首份概率为 ${percent(after)}。推荐方案的下期首份概率为 ${percent(prob)}，本期一份的概率为 ${percent(currentProb)}。`,
          verdict,
          '这里只比较两个具体方案。w 介于两者之间时，按结果中途换池的其他策略可能更好。',
        ],
        formula:
          'P(补满后的下期首份) = Σₕ P(补满后计数为 h) · S(剩余抽数,h)\nw* = [P(推荐) − P(补满)] ÷ [1 − Q(推荐)]\nQ(推荐) 为推荐方案在本期取得一份的概率',
      });
    }
  }
  metrics.push(
    {
      label: '本期停手 · 下期至少歪一次',
      value: percent(offBanner.any),
      note: '保留所有通用抽，追下期首份当期五星时至少抽到一名非当期五星的概率。抽到或领到首份即停。',
    },
    {
      label: '本期停手 · 下期歪出指定常驻五星',
      value: offBanner.specific === null ? '待确认下期名单' : percent(offBanner.specific),
      note:
        offBanner.specific === null
          ? '目标在下期非当期名单内且各人等概率时，填写名单人数即可计算。目标不在名单内时，概率为 0%。'
          : `指定角色在下期 ${state.offRoster} 名等概率非当期五星中。歪出其他角色后，剩余普通抽仍计入机会。`,
    },
  );
  const points = Array.from({ length: guarantee + 1 }, (_, x) => ({ x, y: nextChance(x, h) }));
  if (n > guarantee) points.push({ x: n, y: 1 });
  return {
    prob,
    stopProb,
    offBanner,
    certain,
    stopCertain: certain,
    guarantee,
    adviceTitle: action.title,
    advice: action.body,
    metrics,
    points,
    markerX: n,
    proof,
    maxCurrentCommon: safeCommon,
    currentProb,
    fixedPlan,
    notes: [
      sourceHint,
      permanent
        ? '普通常驻专用券填入本期专用券。现有青空礼券只能在这两个池中的下期限时池使用，应计入下期确定可用的抽数。通用抽只填两个池子都可消费的资源。本期指定角色概率按普通常驻池名单计算，下期歪出指定常驻五星的概率按下期限时池名单计算。'
        : '本期专用券仅指这期结束即失效且能逐抽使用的券。可留到下期的青空礼券计入通用抽。策略按单抽后可停手计算。',
      '本页的下期指一名五星概率提升、120 抽可领取一次且与常规旅人限时招募共享 160 抽保底的新卡池。推荐方案优先争取下期首份当期五星。',
    ],
  };
}
