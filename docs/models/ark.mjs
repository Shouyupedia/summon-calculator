import { InputError, formatChance, validate } from '../shared.mjs';

// Probability mass is kept as failure probability until the final display.
// This preserves the distinction between a mathematical guarantee and rounding.
export const defaults = {
  scenario: 'skip',
  budget: 80,
  future: 0,
  currentOnly: 0,
  nextPool: 'limited',
  currentPool: 'double',
  currentPity: 0,
  nextPity: 0,
  currentCount: 0,
  currentReward: 'none',
  contracts: 0,
  bonusClaimed: true,
  shopReady: false,
};

export const sources = [
  {
    author: '《明日方舟》运营组',
    title: '部分寻访规则调整说明',
    site: '明日方舟',
    date: '23 Mar. 2023',
    url: 'https://ak.hypergryph.com/news/2023033352',
  },
  {
    author: '《明日方舟》运营组',
    title: 'SideStory「挽歌燃烧殆尽」限时活动即将开启',
    site: '明日方舟',
    date: '1 Mar. 2025',
    url: 'https://ak.hypergryph.com/news/3064',
  },
  {
    author: '《明日方舟》运营组',
    title: '「将雪投火」限时寻访即将开启',
    site: '明日方舟',
    date: '24 Oct. 2026',
    url: 'https://ak.hypergryph.com/news/4916.html',
  },
  {
    author: '《明日方舟》运营组',
    title: '2026感谢庆典即将开启',
    site: '明日方舟',
    date: '24 Oct. 2026',
    url: 'https://ak.hypergryph.com/news/0787.html',
  },
  { author: '', title: '寻访期望', site: 'PRTS', date: '23 Oct. 2026', url: 'https://prts.wiki/w/寻访期望' },
  { author: '', title: '寻访规则', site: 'PRTS', date: '1 Oct. 2026', url: 'https://prts.wiki/w/寻访规则' },
  {
    author: '',
    title: '采购中心：凭证交易所',
    site: 'PRTS',
    date: '22 Nov. 2026',
    url: 'https://prts.wiki/w/凭证交易所',
  },
];

const names = {
  limited: '常规限定池的当期新限定',
  single: '限时标准池的单名主推',
  double: '常驻标准寻访的一名主推',
};
const standard = (pool) => pool === 'single' || pool === 'double';
const sixUnits = (h) => Math.min(50, 1 + Math.max(0, h - 49));
const six = (h) => sixUnits(h) / 50;
const size = 99;
const integerSix = Array.from({ length: size }, (_, h) => BigInt(sixUnits(h)));
const head = { limited: 300, single: 249 };
const choices = (keys) => keys.map((key) => ({ value: key, label: names[key] }));
const numberField = (key, label, max, hint, min = 0) => ({ key, type: 'number', label, min, max, hint });
const selectField = (key, label, options, hint) => ({ key, type: 'select', label, options, hint });

function inputs(raw) {
  const s = { ...defaults, ...raw };
  if (s.scenario === 'owned') s.currentPool = 'limited';
  if (s.scenario === 'both' && s.currentPool === 'limited') s.currentPool = 'double';
  return s;
}
function shared(s) {
  return s.nextPool === 'single' && standard(s.currentPool);
}
function currentGoal(s) {
  if (s.scenario === 'both') {
    return s.currentPool !== 'single' && s.shopReady ? 'shop' : 'first';
  }
  return s.scenario === 'owned' ? s.currentReward : 'none';
}

export function fields(raw) {
  const s = inputs(raw);
  const goal = currentGoal(s);
  const fieldList = [
    selectField(
      'nextPool',
      '下期目标池',
      choices(['limited', 'single']),
      '常规限定指春节、庆典和夏季的新限定。单名主推指带有定向选调的活动标准寻访。',
    ),
  ];
  if (s.scenario !== 'owned') {
    const types = s.scenario === 'both' ? ['double', 'single'] : ['double', 'single', 'limited'];
    fieldList.push(
      selectField(
        'currentPool',
        '本期池型',
        choices(types),
        '常驻标准寻访与活动单人标准寻访共享六星进度，限定寻访单独计数。',
      ),
    );
  } else {
    fieldList.push(
      selectField(
        'currentReward',
        '本期还要争取什么',
        [
          { value: 'none', label: '只要已经拿到的一份' },
          { value: 'copy', label: '再拿一份当期新限定' },
          { value: 'contract200', label: '完成一次 200 契约兑换' },
          { value: 'contract300', label: '完成一次 300 契约兑换' },
        ],
        '兑换选项计算获得指定兑换资格的概率。请先确认当期交换所的名单与余额。',
      ),
    );
  }
  if (s.scenario === 'both' && s.currentPool !== 'single') {
    fieldList.push({
      key: 'shopReady',
      label: '目标正在凭证商店上架，已有足额凭证并愿意兑换',
      type: 'checkbox',
      hint: '请按兑换后仍可用于下期的抽数填写预算，同一笔凭证只能计入一种用途。',
    });
  }
  if (goal === 'first' || goal === 'copy') {
    const max = goal === 'copy' ? 2000 : s.currentPool === 'single' ? 248 : 398;
    fieldList.push(
      numberField(
        'currentCount',
        '本池累计寻访次数',
        max,
        goal === 'first'
          ? '输入本池开始以来的总次数。这里假设本池主推目标还没有到手。'
          : '请计入获得首份时用掉的抽数。累计满 300 抽时可以额外领取一次当期新限定。',
        goal === 'copy' ? 1 : 0,
      ),
    );
    if (goal === 'copy' && s.currentCount >= 300) {
      fieldList.push({
        key: 'bonusClaimed',
        label: '本期满 300 抽的额外限定已经领取',
        type: 'checkbox',
        hint: '还有待领取奖励时，请取消勾选。奖励本身不消耗契约。',
      });
    }
  }
  if (goal === 'copy' || goal.startsWith('contract')) {
    fieldList.push(
      numberField(
        'contracts',
        '本期未花的寻访数据契约',
        2000,
        '每次本池寻访增加一张契约。输入当前能在本期交换所使用的余额。',
      ),
    );
  }
  if (shared(s) || goal === 'first' || goal === 'copy') {
    const max = goal === 'copy' && s.currentCount < 300 ? Math.max(0, Math.min(98, s.currentCount - 1)) : 98;
    const trigger = s.currentPool === 'single' ? 150 : 300;
    const min = goal === 'first' ? Math.max(0, s.currentCount - trigger) : 0;
    fieldList.push(
      numberField(
        'currentPity',
        '本期连续未出六星次数',
        max,
        shared(s)
          ? '计入可继承的标准寻访记录。任何六星都会使这项记录回到零。'
          : '填本池最近一名六星之后的抽数，包括适用于本池的历史进度。',
        min,
      ),
    );
  }
  if (s.nextPool === 'single' && !shared(s)) {
    fieldList.push(
      numberField(
        'nextPity',
        '下期标准池可继承的六星进度',
        98,
        '限定寻访单独计数。这里填最近一次标准寻访留下的六星进度。',
      ),
    );
  }
  return fieldList;
}

function verify(s) {
  validate(s, fields(s));
  if (currentGoal(s) === 'copy' && s.contracts > s.currentCount) {
    throw new InputError('本期每次寻访产出一张契约，未花契约不能多于本池累计抽数。', 'contracts');
  }
}

function futureShare(pool, completed) {
  return pool === 'limited' ? 0.35 : completed >= 150 ? 1 : 0.5;
}

// All 99 starting pity states for one specified future budget. The backward
// product retains tiny nonzero tails after the 150-pull selection activates.
function futureMiss(pool, n) {
  const finish = head[pool];
  if (n >= finish) return new Float64Array(size);
  let later = new Float64Array(size).fill(1);
  let now = new Float64Array(size);
  for (let t = n - 1; t >= 0; t--) {
    const s = futureShare(pool, t);
    for (let h = 0; h < size; h++) {
      const p = six(h);
      now[h] = (h < 98 ? (1 - p) * later[h + 1] : 0) + p * (1 - s) * later[0];
    }
    [now, later] = [later, now];
  }
  return later;
}

// This vector is only needed when two banners share standard pity. Every
// entry has denominator 100^n. The extra zero entry bounds the h=98 branch.
function singleMissNumerators(n) {
  let later = Array(size + 1).fill(1n);
  let now = Array(size + 1).fill(0n);
  later[size] = 0n;
  for (let t = n - 1; t >= 0; t--) {
    const reset = t < 150 ? later[0] : 0n;
    for (let h = 0; h < size; h++) {
      const q = integerSix[h];
      now[h] = 2n * (50n - q) * later[h + 1] + q * reset;
    }
    [now, later] = [later, now];
  }
  return later;
}

// Convert the selected rational result for display, rounding to the nearest
// binary64. Exact comparisons do not pass through this conversion.
function probabilityNumber(numerator, denominator) {
  if (numerator === 0n) return 0;
  let exponent = numerator.toString(2).length - denominator.toString(2).length;
  if (numerator << BigInt(-exponent) < denominator) exponent--;
  const shift = Math.min(1074, 52 - exponent);
  const scaled = numerator << BigInt(shift);
  let quotient = scaled / denominator;
  const twiceRemainder = 2n * (scaled % denominator);
  if (twiceRemainder > denominator || (twiceRemainder === denominator && quotient % 2n === 1n)) quotient++;
  return Number(quotient) * 2 ** -shift;
}

export function arkCurve(pool, h0 = 0) {
  const points = [{ x: 0, y: 0 }];
  let alive = new Float64Array(size);
  let later = new Float64Array(size);
  alive[h0] = 1;
  for (let t = 0; t < head[pool]; t++) {
    later.fill(0);
    const s = futureShare(pool, t);
    for (let h = 0; h < size; h++) {
      const p = six(h);
      if (h < 98) later[h + 1] += alive[h] * (1 - p);
      later[0] += alive[h] * p * (1 - s);
    }
    const miss = later.reduce((a, b) => a + b, 0);
    points.push({ x: t + 1, y: t + 1 === head[pool] ? 1 : Math.min(1, Math.max(0, 1 - miss)) });
    [alive, later] = [later, alive];
  }
  return points;
}

function goalSpec(s) {
  const goal = currentGoal(s);
  if (goal === 'none') return { goal, distance: Infinity, title: '本期角色' };
  if (goal === 'shop') return { goal, distance: 0, title: '本期商店干员' };
  if (goal.startsWith('contract')) {
    const price = goal === 'contract200' ? 200 : 300;
    return { goal, title: '本期指定兑换', distance: Math.max(0, price - s.contracts), price };
  }
  if (goal === 'copy') {
    const bonusLeft = s.currentCount < 300 ? 300 - s.currentCount : s.bonusClaimed ? Infinity : 0;
    const exchangeLeft = Math.max(0, 300 - s.contracts);
    return { goal, title: '本期再获一份限定', distance: Math.min(bonusLeft, exchangeLeft) };
  }
  const trigger = s.currentPool === 'single' ? 150 : 300;
  const distance = s.currentCount >= trigger ? 99 - s.currentPity : trigger - s.currentCount + 99;
  return { goal, title: '本期指定主推', distance };
}

// Conditional on the user's current target still missing. At the second dual
// selection the first selection must have gone to the other operator in every
// surviving path. The two first-selection endpoint models bracket its unknown
// allocation, without silently promoting symmetry to an official percentage.
function currentShare(s, spec, used, h, firstSelectionShare) {
  if (spec.goal === 'copy') return 0.35;
  if (spec.goal !== 'first') return 0;
  const t = s.currentCount + used;
  if (s.currentPool === 'single') return t >= 150 ? 1 : 0.5;
  if (t >= 300) return 1;
  if (t >= 150 && t - h <= 150) return firstSelectionShare;
  return 0.25;
}

function currentAtCap(s, spec, count, firstSelectionShare) {
  if (spec.goal === 'none') return 0;
  if (count >= spec.distance) return 1;
  if (spec.goal.startsWith('contract') || count === 0) return 0;
  let alive = new Float64Array(size);
  let later = new Float64Array(size);
  alive[s.currentPity] = 1;
  for (let t = 0; t < count; t++) {
    later.fill(0);
    for (let h = 0; h < size; h++) {
      if (alive[h] === 0) continue;
      const q = six(h);
      const r = currentShare(s, spec, t, h, firstSelectionShare);
      if (h < 98) later[h + 1] += alive[h] * (1 - q);
      later[0] += alive[h] * q * (1 - r);
    }
    [alive, later] = [later, alive];
  }
  return Math.min(1, Math.max(0, 1 - alive.reduce((a, b) => a + b, 0)));
}

function currentGuaranteed(s, spec, count, firstSelectionShare) {
  if (count >= spec.distance) return true;
  if (spec.goal !== 'first' || s.currentPool === 'single' || firstSelectionShare !== 1) return false;
  if (s.currentCount - s.currentPity > 150) return false;
  const firstDistance = s.currentCount >= 150 ? 99 - s.currentPity : 150 - s.currentCount + 99;
  return count >= firstDistance;
}

function tinyFailure(miss) {
  if (!(miss > 0 && miss < 0.00005)) return '';
  const [mantissa, exponent] = (miss * 100).toExponential(3).split('e');
  return '未取得目标的概率约为 ' + mantissa + ' × 10^(' + Number(exponent) + ')%。';
}

// The announcement does not say how the 150-draw selection on a two-operator
// banner is split. Evaluate the current goal at both endpoints (the honest
// bounds) and at an even split, shown only as a labelled reference value.
const SELECTION_SHARES = [0, 0.5, 1];

// Expiring tickets on a shared standard pity: choose whether to use the next
// ticket, then choose again after a six-star or a lower rarity. Backward
// induction over the number of tickets already used. For each pity h:
//   failure[h]     exact numerator of the next-banner failure probability over
//                  100^n × 50^(tickets left), taking the better of stop and draw;
//   goal[i].p[h]   chance of the current goal under that same policy, assuming
//                  first-selection share SELECTION_SHARES[i];
//   goal[i].sure[h] whether the rules guarantee that goal.
// Exact ties in the next-banner chance go to drawing, which can only add
// chances for the current goal.
function freePolicy(s, spec, n) {
  const stopFailure = singleMissNumerators(n);
  let failure = stopFailure.slice();
  let nextFailure = Array(size + 1).fill(0n);
  const table = () => SELECTION_SHARES.map(() => ({ p: new Float64Array(size), sure: new Uint8Array(size) }));
  let goal = table();
  let nextGoal = table();
  const wants = spec.goal !== 'none';
  if (wants && s.currentOnly >= spec.distance) {
    for (const g of goal) {
      g.p.fill(1);
      g.sure.fill(1);
    }
  }
  let firstAction = false;
  for (let used = s.currentOnly - 1; used >= 0; used--) {
    for (let h = 0; h < size; h++) {
      const p = six(h);
      const q = integerSix[h];
      const stop = stopFailure[h] * 50n;
      stopFailure[h] = stop;
      const draw = q * failure[0] + (50n - q) * failure[h + 1];
      const drawing = draw < stop || (draw === stop && wants && used < spec.distance);
      nextFailure[h] = drawing ? draw : stop;
      SELECTION_SHARES.forEach((share, i) => {
        const later = goal[i];
        const out = nextGoal[i];
        if (wants && (used >= spec.distance || (drawing && used + 1 >= spec.distance))) {
          out.p[h] = 1;
          out.sure[h] = 1;
        } else if (!drawing || !wants) {
          out.p[h] = 0;
          out.sure[h] = 0;
        } else {
          const r = currentShare(s, spec, used, h, share);
          out.p[h] = p * (r + (1 - r) * later.p[0]) + (h < 98 ? (1 - p) * later.p[h + 1] : 0);
          out.sure[h] = (p === 1 || later.sure[h + 1]) && (r === 1 || later.sure[0]) ? 1 : 0;
        }
      });
      if (used === 0 && h === s.currentPity) firstAction = drawing;
    }
    [failure, nextFailure] = [nextFailure, failure];
    [goal, nextGoal] = [nextGoal, goal];
  }
  const h = s.currentPity;
  const denominator = 100n ** BigInt(n) * 50n ** BigInt(s.currentOnly);
  return {
    miss: probabilityNumber(failure[h], denominator),
    stopMiss: probabilityNumber(stopFailure[h], denominator),
    current: goal.map((g) => ({ p: g.p[h], sure: Boolean(g.sure[h]) })),
    firstAction,
  };
}

export function calculate(raw = {}) {
  const s = inputs(raw);
  verify(s);
  const spec = goalSpec(s);
  const isShared = shared(s);
  const h = s.nextPool === 'limited' ? 0 : isShared ? s.currentPity : s.nextPity;
  const n = s.budget + s.future;
  const guarantee = head[s.nextPool];
  const sure = n >= guarantee;
  const reserve = Math.max(0, guarantee - s.future);
  const surplus = Math.max(0, s.budget - reserve);
  const points = arkCurve(s.nextPool, h);
  const wants = spec.goal !== 'none';
  const adaptive = isShared && !sure && s.currentOnly > 0;
  const maxCurrent = s.currentOnly + (sure ? surplus : 0);
  let current = SELECTION_SHARES.map(() => ({ p: 0, sure: false }));
  let firstAction = false;
  let miss, stopMiss;
  if (adaptive) {
    ({ miss, stopMiss, current, firstAction } = freePolicy(s, spec, n));
  } else {
    miss = stopMiss = futureMiss(s.nextPool, n)[h];
    if (wants) {
      current = SELECTION_SHARES.map((share) => ({
        p: currentAtCap(s, spec, maxCurrent, share),
        sure: currentGuaranteed(s, spec, maxCurrent, share),
      }));
    }
  }
  const [lower, even, upper] = current;
  const stopProb = Math.min(1, Math.max(0, 1 - stopMiss));
  const prob = Math.min(1, Math.max(0, 1 - miss));
  if (n > guarantee) points.push({ x: n, y: 1 });
  const reached = wants && spec.distance === 0;
  const currentSure = wants && lower.sure;
  const loLabel = formatChance(lower.p, lower.sure);
  const hiLabel = formatChance(upper.p, upper.sure);
  const bounded = loLabel !== hiLabel;
  const chance = bounded ? loLabel + ' 至 ' + hiLabel : loLabel;
  const evenLabel = formatChance(even.p, even.sure);
  const p95 = points.find((p) => p.y >= 0.95).x;
  const goalPaid = wants ? Math.max(0, Math.min(surplus, spec.distance - s.currentOnly)) : 0;
  let title = '把通用抽数留给下期';
  let advice;
  if (reached) {
    const pendingBonus = spec.goal === 'copy' && s.currentCount >= 300 && !s.bonusClaimed;
    title = pendingBonus ? '领取本期额外限定' : '用现有凭证兑换本期目标';
    advice = pendingBonus
      ? '本期累计奖励仍可领取。领取这份限定不消耗抽数和契约。'
      : spec.goal === 'shop'
        ? '目标目前可以在凭证交易所换到。兑换不消耗抽数。'
        : '当前寻访数据契约已经达到兑换条件。兑换本身不消耗抽数。';
    if (adaptive)
      advice += firstAction ? '为争取下期首份，本期可先用一张专用券，再按结果重新计算。' : '当前六星进度适合留到下期。';
  } else if (adaptive) {
    title = firstAction ? '先用一张本期专用券' : '把现有六星进度留给下期';
    advice = firstAction
      ? '本期与下期共用标准寻访的六星进度。先用一张专用券，再根据结果更新六星进度和剩余券数。通用资源全部留到下期。'
      : '当前六星进度使停手成为最优选择。专用券若使本期出现六星，下期就要重新累计。通用资源全部留到下期。';
  } else if (wants && currentSure) {
    title = sure ? '两期目标都能保证' : '用本期专用券拿到本期目标';
    advice = sure
      ? '先用本期可用的专用券。本期最多需要再花 ' +
        goalPaid +
        ' 抽通用资源。达到本期目标即可停手，给下期保留 ' +
        reserve +
        ' 抽通用资源。'
      : '本期目标只需用专用券就能取得。全部通用抽数仍可留给下期，下期距离必得还差 ' + (guarantee - n) + ' 抽。';
  } else if (wants && maxCurrent > 0 && (!spec.goal.startsWith('contract') || currentSure)) {
    title = surplus > 0 ? '用预算余量争取本期目标' : '只用本期专用券';
    advice = '本期可先用 ' + s.currentOnly + ' 张专用券，再用至多 ' + surplus + ' 抽通用资源。抽中本期目标就停手。';
  } else {
    if (wants && spec.goal.startsWith('contract')) {
      advice =
        '指定兑换还差 ' +
        spec.distance +
        ' 张契约。给下期预留预算后，本期最多可增加 ' +
        maxCurrent +
        ' 张，尚未达到兑换数量。';
    } else if (sure) {
      advice =
        '下期只需自备 ' +
        reserve +
        ' 抽。' +
        (wants ? '本期没有可用余量。' : '其余 ' + surplus + ' 抽可保留给其他角色。本期专用券可以用于本池。');
    } else {
      advice =
        '下期还能投入 ' +
        n +
        ' 抽，离必得还差 ' +
        (guarantee - n) +
        ' 抽。通用资源全部保留时，下期首份概率最高。' +
        (s.currentOnly && !isShared ? '本期专用券可另外使用。' : '');
    }
  }

  const metrics = [
    { label: '下期必得所需自备', value: reserve + ' 抽', note: '扣除 ' + s.future + ' 次下期确定可用的寻访' },
    {
      label: '本期通用抽数上限',
      value: surplus + ' 抽',
      note: sure ? '保住下期必得后可用的余量' : '优先最大化下期首份概率',
    },
    wants
      ? {
          label: spec.title + '的机会',
          value: chance,
          note: spec.goal.startsWith('contract')
            ? '只计算达到兑换数量'
            : bounded
              ? '首次选调的分配未公布。若两人各半，约为 ' + evenLabel + '。'
              : '按本期目标停手规则计算',
        }
      : { label: '下期达到 95% 所需', value: p95 + ' 抽', note: '从现在停手时的继承进度起算' },
  ];

  const priority =
    s.scenario === 'skip'
      ? '第一种情形只以取得下期角色为目标。本期角色不会改变目标完成情况。'
      : s.scenario === 'owned'
        ? '第二种情形已经取得本期限定首份。只有再拿一份或兑换特定干员仍有价值时，本期才有第二个目标。'
        : '第三种情形把本期常驻主推列为第二目标。两种安排给出相同的下期首份概率时，优先采用本期获得该干员概率较高的安排。';
  const proof = [
    {
      title: '每抽的六星概率',
      formula: 'q(h) = min{1, 0.02 × [1 + max(0, h − 49)]}',
      paragraphs: [
        'h 是当前连续未出六星的次数。第 1 至 50 抽的六星概率为 2%。连续 50 抽未出六星，第 51 抽的概率升为 4%。之后每抽再加 2 个百分点，第 99 抽必出六星。任何六星都会使 h 回到 0。',
        '常驻标准寻访与活动单人标准寻访共享 h。每一期常规限定寻访从 0 开始。本次若现在停手，下期的 h 为 ' + h + '。',
      ],
    },
    {
      title: '指定干员的累计概率',
      formula: 'u₀(h₀) = 1\nuₜ₊₁(h+1) += uₜ(h)(1−q)\nuₜ₊₁(0) += uₜ(h)q(1−r)\nP(至少一份) = 1 − Σₕ uₙ(h)',
      paragraphs: [
        'uₜ(h) 表示 t 抽后目标仍未出现、六星进度为 h 的概率。r 是本次出现六星后，六星恰好为目标的条件概率。抽中目标的分支完成任务。没有六星的分支将 h 加 1，其他六星的分支回到 h = 0。',
        s.nextPool === 'limited'
          ? '本池是春节、庆典或夏季的当期新限定。两名主推各占六星的 35%。累计第 300 次可额外领一份当期新限定，因此从第 300 次起失败概率为零。'
          : '单名主推通常占六星的 50%。如果连续 150 次仍未获得目标，第 151 次起遇到的下一名六星必为该主推。第 150 抽仍有可能出现其他六星，因此全新目标池的最坏情况是 150 + 99 = 249 抽。',
        '以当前可用的 ' +
          s.budget +
          ' 抽通用资源和 ' +
          s.future +
          ' 抽下期确定寻访代入，停手后下期获得目标的概率为 ' +
          formatChance(stopProb, sure) +
          '。' +
          tinyFailure(stopMiss),
      ],
    },
    {
      title: '把通用抽数留给哪一期',
      formula: '自备抽数 = max(0, H − F)\n本期通用余量 = max(0, B − 自备抽数)',
      paragraphs: [
        priority,
        'H 是新池拿到目标首份的理论上限，B 是通用抽数，F 是下期确定可用的正常寻访次数。本次 H = ' +
          guarantee +
          '，B = ' +
          s.budget +
          '，F = ' +
          s.future +
          '。下期需要自备 ' +
          reserve +
          ' 抽。',
        '当两期独立时，今天花一抽通用资源，只会减少下期的一次寻访。两期同属标准寻访时，可以把本期最后一抽挪到下期。相同的六星结果仍会重置进度，但此时六星有机会是下期目标，而且这一抽还计入下期的定向选调。逐抽比较，保留通用抽数可以达到最高的下期首份概率。',
        '本期目标也有价值时，在达到同样的下期概率的方案中，优先争取本期目标。',
        '赠送的寻访也是在该限定寻访中进行的寻访。公告按“累计寻访 300 次”计数，没有把赠送寻访排除在外。以 2026 感谢庆典的「将雪投火」为例，公告列出一张只能在该池进行一次十连的登录赠券，以及 11 月 1 日至 15 日每天一次的免费寻访，共 14 次。全部领用时 F = 24，自备上限为 300 − 24 = 276 抽。实际可领的赠抽应计入下期确定抽数，且只计一次。',
      ],
    },
  ];
  if (adaptive) {
    proof.push({
      title: '专用券的逐抽停手选择',
      formula: 'L₀(h) = 1 − P下(N,h)\nLₖ(h) = min{L₀(h), q(h)Lₖ₋₁(0) + [1−q(h)]Lₖ₋₁(h+1)}',
      paragraphs: [
        'N 是保留全部通用资源时下期的抽数。Lₖ(h) 是还剩 k 张本期专用券时，下期首份的最低失败概率。第一项选择现在停手，第二项使用一张专用券，然后根据这一抽是否出现六星重新选择。',
        '六星的概率可以写为整数除以 50。下期普通六星有一半是指定主推。两种选择的失败概率因此可以化为分母同为 100ᴺ × 50ᵏ 的分数。计算器比较分子对应的整数，只有分子完全相等才算并列。',
        '本次 k = ' +
          s.currentOnly +
          '，h = ' +
          h +
          '。现在停手的成功率是 ' +
          formatChance(stopProb) +
          '，逐抽选择最高可达 ' +
          formatChance(prob) +
          '。' +
          tinyFailure(miss) +
          '下期成功率相同时，仍想争取本期角色的方案可以多用一张专用券。',
      ],
    });
  }
  if (wants) {
    let detail;
    if (spec.goal === 'shop') {
      detail =
        '两名主推中，只有当期上架的干员可以在凭证交易所兑换。本次选择表示目标在售，凭证也足够。兑换后的通用抽数为 ' +
        s.budget +
        '，本期得到目标的概率为 100%。';
    } else if (spec.goal === 'copy') {
      detail =
        '本期额外一份可以来自自然抽中、首次满 300 抽的额外领取，或以 300 张本期契约兑换。当前已有 ' +
        s.currentCount +
        ' 次寻访、' +
        s.contracts +
        ' 张未花契约，再抽至多 ' +
        spec.distance +
        ' 次就能拿到额外一份。';
    } else if (spec.goal.startsWith('contract')) {
      detail =
        '本次选择的是兑换资格。每次寻访给一张契约。当前持有 ' +
        s.contracts +
        ' 张，指定价格为 ' +
        spec.price +
        ' 张，还差 ' +
        spec.distance +
        ' 张。目标在池中自然出现的概率并入另一项收益时，还需要知道该干员的单独权重。';
    } else if (s.currentPool === 'single') {
      detail =
        '本期是带定向选调的标准单人池。本池已进行 ' +
        s.currentCount +
        ' 次寻访，目标仍未出现。以本期的六星进度和选调进度代入同一递推即可计算本期首份。';
    } else {
      detail =
        '本期是常驻标准寻访，两名六星主推。一名指定主推通常占六星的 25%。累计 150 次后的下一名六星选调两名主推之一，累计 300 次后的下一名六星选调另一人。公告没有写明首次选调分给指定一人的概率。当这项分配会影响答案时，本页分别以 0 和 1 代入，给出有依据的上下界。' +
        (bounded
          ? '若假设两人各半，本期目标的概率约为 ' + evenLabel + '。这个数只是参考，不是公告给出的规则。'
          : '当前输入下，这项分配不影响答案。');
    }
    proof.push({
      title: '本期目标与下期预算',
      paragraphs: [
        detail,
        '在先争取下期首份的条件下，本期达到所选目标的概率为 ' +
          chance +
          '。这个数只计算本期内取得的角色或兑换资格。下期是否可能抽到这名常驻干员，要看下期干员名单。',
      ],
      formula:
        spec.goal === 'shop'
          ? '本期目标所需抽数 = 0'
          : spec.goal.startsWith('contract')
            ? 'P(取得兑换资格) = 1，当现有契约 + 本期抽数 ≥ 兑换价格\n其余情况下 P = 0'
            : '本期成功分支 = 以前尚未达成的概率 × q(h) × r本',
    });
  }
  const notes = [
    '三种情形都假设两期目标不同，且下期目标本期无法取得。预算按确定能使用的抽数计算。',
    '常规限定的 300 抽指当期新限定。联动寻访、往期限定和特殊寻访的兑换价格与计数以各自公告为准。',
  ];
  if (adaptive) notes.push('共用六星进度时，专用券按能逐抽使用计算。如果一种券固定执行十连，十连中途无法选择停手。');
  // currentRange: the current goal's chance under the lower-bound, even-split
  // and upper-bound first-selection shares (null when there is no current goal).
  const currentRange = wants ? { lower: lower.p, even: even.p, upper: upper.p, certain: lower.sure } : null;
  return {
    prob,
    stopProb,
    missProbability: miss,
    stopMissProbability: stopMiss,
    currentRange,
    certain: sure,
    stopCertain: sure,
    guarantee,
    adviceTitle: title,
    advice,
    metrics,
    points,
    markerX: n,
    proof,
    notes,
  };
}
