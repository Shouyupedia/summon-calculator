import { formatChance, validate } from '../shared.mjs';

const P = 0.008;
// fields() runs before validation, so its display conditions tolerate any input.
const asInt = (v, max) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)));

export const defaults = {
  budget: 60,
  future: 5,
  currentOnly: 0,
  scenario: 'skip',
  currentPool: 'charter',
  nextPool: 'charter',
  offRoster: 0,
  currentCount: 0,
  pity: 0,
  currentGuarantee: 'auto',
  bookIncluded: false,
  rerunCount: 0,
  bankedUrgent: 0,
  basicPity: 0,
  basicCount: 0,
  basicSelector: true,
};

export const sources = [
  {
    author: '《明日方舟：终末地》项目组',
    title: '「锻砧、行囊与蜜糖」特许寻访说明',
    site: '明日方舟：终末地',
    date: '24 Nov. 2026',
    url: 'https://endfield.hypergryph.com/news/8535',
  },
  {
    author: '《明日方舟：终末地》项目组',
    title: '「公测前瞻」研发通讯',
    site: '明日方舟：终末地',
    date: '17 Jan. 2026',
    url: 'https://endfield.hypergryph.com/news/8564',
  },
  {
    author: '《明日方舟：终末地》项目组',
    title: '「雪凇幽梦」版本研发通讯',
    site: '明日方舟：终末地',
    date: '22 Aug. 2026',
    url: 'https://endfield.hypergryph.com/news/4776',
  },
  {
    author: 'Gryphline',
    title: '확률 상세 안내',
    site: '명일방주: 엔드필드',
    date: '22 Jan. 2026',
    url: 'https://endfield.gryphline.com/ko-kr/news/2664',
  },
];

const poolOptions = [
  { value: 'charter', label: '特许寻访' },
  { value: 'rerun', label: '重构寻访' },
];

export function fields(input = {}) {
  const s = { ...defaults, ...input };
  const basic = s.scenario === 'both';
  const list = [];
  if (!basic) list.push({ key: 'currentPool', label: '本期寻访', type: 'select', options: poolOptions });
  list.push({ key: 'nextPool', label: '下期目标所在寻访', type: 'select', options: poolOptions });
  list.push({
    key: 'pity',
    label: '下期所属类型连续未出六星次数',
    type: 'number',
    min: 0,
    max: 79,
    hint: '同类寻访共用此数。加急十连不改变此数。',
  });
  if (!basic) {
    list.push({
      key: 'currentCount',
      label: '本期累计普通寻访',
      type: 'number',
      min: 0,
      max: 2000,
      hint: s.currentPool === 'rerun' ? '同名重构各期累计，排除加急十连。' : '本期普通寻访计数，排除加急十连。',
    });
    if (s.currentPool === s.nextPool && asInt(s.currentCount, 2000) < 120) {
      list.push({
        key: 'currentGuarantee',
        label: '本期主推的 120 次保证',
        type: 'select',
        options: [
          { value: 'auto', label: '按所选情形判断' },
          { value: 'active', label: '仍有效（也适用于只在加急中抽到）' },
          { value: 'spent', label: '本期普通寻访中已抽到主推' },
        ],
        hint: '自动设置下，第二种情形按普通寻访抽中主推计算。',
      });
    }
    if (s.currentPool === 'charter' && s.nextPool === 'charter' && s.currentCount >= 60) {
      list.push({
        key: 'bookIncluded',
        label: '下期确定抽数已包含本期情报书的 10 张券',
        type: 'checkbox',
        hint: '未勾选时，计算另外加 10 张。',
      });
    }
  } else {
    list.push({ key: 'basicPity', label: '基础池连续未出六星次数', type: 'number', min: 0, max: 79 });
    list.push({ key: 'basicSelector', label: '基础池 300 次自选仍可使用', type: 'checkbox' });
    if (s.basicSelector === true)
      list.push({
        key: 'basicCount',
        label: '基础池累计寻访',
        type: 'number',
        min: 0,
        max: 300,
        hint: '输入 300 表示现在就能自选。',
      });
  }
  if (s.nextPool === 'rerun') {
    list.push({
      key: 'rerunCount',
      label: '下期同名重构的历史普通寻访',
      type: 'number',
      min: 0,
      max: 119,
      hint: '计算首份角色，按这次 120 次保证仍有效处理。新开的同名系列填 0。',
    });
    const issued = Math.min(3, Math.floor(asInt(s.rerunCount, 119) / 30));
    if (issued > 0)
      list.push({
        key: 'bankedUrgent',
        label: '下期同名重构尚未使用的加急十连组数',
        type: 'number',
        min: 0,
        max: issued,
      });
  }
  list.push({
    key: 'offRoster',
    label: '下期非主推六星总人数',
    type: 'number',
    min: 0,
    max: 300,
    hint: '若指定常驻角色在下期名单中，填入所有等概率非主推六星的人数。填 0 只算歪出任一非主推的概率。',
  });
  return list;
}

// h is the number of consecutive regular draws without a six-star before a draw.
export function sixRate(h) {
  return h === 79 ? 1 : P + 0.05 * Math.max(0, h - 64);
}

const rates = Array.from({ length: 80 }, (_, h) => sixRate(h));
const basicFailures = [new Float64Array(80).fill(1)];

// Each basic six-star is one of five equally probable operators.
function basicFailureRow(n) {
  while (basicFailures.length <= n) {
    const prev = basicFailures.at(-1);
    const row = new Float64Array(80);
    for (let h = 0; h < 80; h++) {
      const q = rates[h];
      row[h] = q * 0.8 * prev[0] + (h < 79 ? (1 - q) * prev[h + 1] : 0);
    }
    basicFailures.push(row);
  }
  return basicFailures[n];
}

const urgentMilestones = { charter: [30], rerun: [30, 60, 90] };

function urgentCount(next, previous, banked, paid) {
  return banked + urgentMilestones[next].filter((n) => previous < n && n <= previous + paid).length;
}

// Each ordinary or urgent result has an integer weight over 1000. A future
// banner has at most 119 unguaranteed regular and 30 independent urgent pulls.
const UNIT = 1000n;
const FUTURE_STEPS = 150;
const FUTURE_SCALE = UNIT ** BigInt(FUTURE_STEPS);
const DISPLAY_SCALE = 10n ** 17n;
// A six-star splits evenly between the featured and other operators, so each
// half must itself be a whole number of thousandths. A future rate such as
// 0.75% would break the exact comparison; fail loudly instead of rounding.
const offWeights = rates.map((q) => {
  const half = (q * Number(UNIT)) / 2;
  if (Math.abs(half - Math.round(half)) > 1e-9) {
    throw new Error('六星概率 ' + q + ' 的一半不是千分之一的整数倍，无法精确比较。');
  }
  return BigInt(Math.round(half));
});
const sixWeights = offWeights.map((w) => 2n * w);
const missWeights = sixWeights.map((w) => UNIT - w);
// Urgent ten-pulls use the base rate and never touch pity: each pull gives the
// featured operator with probability P / 2.
const URGENT_MISS = UNIT - offWeights[0];
const ordinaryFailures = [Array(80).fill(1n)];
let cachedTarget;

function displayProbability(numerator, denominator) {
  if (numerator === 0n) return 0;
  if (numerator === denominator) return 1;
  return Number((numerator * DISPLAY_SCALE + denominator / 2n) / denominator) / Number(DISPLAY_SCALE);
}

function exactFailures(n) {
  while (ordinaryFailures.length <= n) {
    const prev = ordinaryFailures.at(-1);
    const row = new Array(80);
    for (let h = 0; h < 80; h++) {
      row[h] = offWeights[h] * prev[0] + (h < 79 ? missWeights[h] * prev[h + 1] : 0n);
    }
    ordinaryFailures.push(row);
  }
  return ordinaryFailures[n];
}

function targetTable(next, previous, banked) {
  if (cachedTarget?.next === next && cachedTarget.previous === previous && cachedTarget.banked === banked)
    return cachedTarget;
  const guaranteedAt = 120 - previous;
  const certainty = Array(80).fill(FUTURE_SCALE);
  const exact = [];
  const numeric = [];
  function exactRow(n) {
    if (n >= guaranteedAt) return certainty;
    if (!exact[n]) {
      const free = 10 * urgentCount(next, previous, banked, n);
      const scale = URGENT_MISS ** BigInt(free) * UNIT ** BigInt(FUTURE_STEPS - n - free);
      exact[n] = exactFailures(n).map((fail) => FUTURE_SCALE - fail * scale);
    }
    return exact[n];
  }
  function row(n) {
    const index = Math.min(guaranteedAt, n);
    if (!numeric[index])
      numeric[index] = Float64Array.from(exactRow(index), (x) => displayProbability(x, FUTURE_SCALE));
    return numeric[index];
  }
  function offBannerChance(n, startPity, share) {
    const urgentOff = (P / 2) * share;
    const batchHit = 1 - (1 - urgentOff) ** 10;
    const batchContinues = (1 - P / 2 - urgentOff) ** 10;
    const withBatch = (later) => batchHit + batchContinues * later;

    // A forced featured draw ends the chase, as does exhausting the budget.
    const last = Math.min(n, guaranteedAt - 1);
    const chance = new Float64Array(rates.length);
    for (let draw = last; draw > 0; draw--) {
      if (urgentMilestones[next].includes(previous + draw)) {
        for (let h = 0; h < rates.length; h++) chance[h] = withBatch(chance[h]);
      }
      const afterOff = share + (1 - share) * chance[0];
      // Ascending pity keeps chance[h + 1] at the following draw's value.
      for (let h = 0; h < rates.length; h++) {
        const q = rates[h];
        chance[h] = (q / 2) * afterOff + (h < 79 ? (1 - q) * chance[h + 1] : 0);
      }
    }
    let result = chance[startPity];
    for (let group = 0; group < banked; group++) result = withBatch(result);
    return result;
  }
  cachedTarget = { next, previous, banked, guaranteedAt, exactRow, row, offBannerChance };
  return cachedTarget;
}

// A different future target is absent from the current pool. A permit that
// expires now can always replace a universal permit for this same attempt.
function policy(context, target) {
  const { budget, future, exclusive, count, h, active, shared, paired, earnedBook } = context;
  const need = target.guaranteedAt;
  const now = budget + future + earnedBook;
  const stop = target.row(now)[h];
  const canEarn = paired && count < 60;
  const gap = canEarn ? 60 - count : 0;
  const bookCost = Math.max(0, gap - exclusive);
  const bookReachable = canEarn && bookCost <= budget;
  const stopCertain = now >= need;
  const bookCertain = bookReachable && budget - bookCost + future + 10 >= need;
  const safeWithoutBook = stopCertain ? Math.min(budget, now - need) : -1;
  const safeWithBook = bookCertain ? Math.min(budget, budget + future + 10 - need) : -1;
  const safe = Math.max(0, safeWithoutBook, safeWithBook);
  const base = {
    stop,
    now,
    stopCertain,
    certain: stopCertain || bookCertain,
    valueCertain: stopCertain,
    safe,
    bookCost,
    gap,
    bookReachable,
    bookCertain,
    go: false,
    value: stop,
    continuation: null,
    continuationCertain: false,
  };
  if (stopCertain || !shared) return base;
  if (bookCertain)
    return { ...base, go: true, value: 1, valueCertain: true, continuation: 1, continuationCertain: true };

  // After the one possible book, a universal draw on this pool can be moved
  // to the next pool with a weakly higher success probability. Current-only
  // regular permits still deserve a stop/continue choice even after draw 60.
  const last = Math.min(exclusive + budget, Math.max(exclusive, bookReachable ? gap : 0));
  if (last === 0) return base;
  // Regular draws available next time after k more draws on this banner.
  function nextDrawsAfter(k) {
    const newBook = canEarn && k >= gap ? 10 : 0;
    return now - Math.max(0, k - exclusive) + newBook;
  }

  // Backward induction over k = last … 0. Two value tables are kept because
  // the current banner's 120-draw guarantee changes the transition:
  //   whenSpent[m]  — the guarantee is spent (or never applied), pity m;
  //   whenActive[m] — the guarantee still forces a featured six later.
  // At step k every entry is an integer numerator over FUTURE_SCALE × 1000^(last − k),
  // so "draw" and "stop" are compared exactly.
  let draws = nextDrawsAfter(last);
  let stopRow = target.exactRow(draws);
  let laterSpent = stopRow;
  let laterActive = laterSpent;
  let scale = 1n;
  let drawNumerator = 0n;
  let stopNumerator = 0n;
  const continueWhenSpent = new Uint8Array(80);
  const continueWhenActive = new Uint8Array(80);
  for (let k = last - 1; k >= 0; k--) {
    scale *= UNIT;
    const n = nextDrawsAfter(k);
    stopRow = n === draws ? stopRow.map((x) => x * UNIT) : target.exactRow(n).map((x) => x * scale);
    draws = n;
    const whenSpent = new Array(80);
    // The forced draw matters only if it can still happen within this plan.
    const guaranteeMatters = active && count + k < 120 && count + last >= 120;
    const whenActive = guaranteeMatters ? new Array(80) : whenSpent;
    const forcedNow = count + k === 119;
    for (let m = 0; m < 80; m++) {
      const stopValue = stopRow[m];
      // Any six-star resets pity; the featured one also spends the guarantee.
      const drawSpent = sixWeights[m] * laterSpent[0] + (m < 79 ? missWeights[m] * laterSpent[m + 1] : 0n);
      whenSpent[m] = drawSpent > stopValue ? drawSpent : stopValue;
      let drawActive = drawSpent;
      if (guaranteeMatters) {
        drawActive = forcedNow
          ? UNIT * laterSpent[0]
          : offWeights[m] * (laterSpent[0] + laterActive[0]) + (m < 79 ? missWeights[m] * laterActive[m + 1] : 0n);
        whenActive[m] = drawActive > stopValue ? drawActive : stopValue;
      }
      if (k === 1) {
        continueWhenSpent[m] = Number(drawSpent > stopValue);
        continueWhenActive[m] = Number(drawActive > stopValue);
      }
      if (k === 0 && m === h) {
        drawNumerator = active ? drawActive : drawSpent;
        stopNumerator = stopValue;
      }
    }
    laterSpent = whenSpent;
    laterActive = whenActive;
  }
  const denominator = FUTURE_SCALE * scale;
  const goChance = displayProbability(drawNumerator, denominator);
  const go = drawNumerator > stopNumerator;
  const tie = drawNumerator === stopNumerator;
  const after = [];
  if (go) {
    const action = (yes) => (yes ? '继续一抽' : '停手');
    if (active && count === 119) after.push('本次必出本期主推，随后' + action(continueWhenSpent[0]) + '。');
    else {
      if (h < 79) after.push('未出六星后' + action((active ? continueWhenActive : continueWhenSpent)[h + 1]) + '。');
      if (!active || continueWhenActive[0] === continueWhenSpent[0])
        after.push('抽到任意六星后' + action(continueWhenSpent[0]) + '。');
      else
        after.push(
          '抽到本期主推后' + action(continueWhenSpent[0]) + '，抽到其他六星后' + action(continueWhenActive[0]) + '。',
        );
    }
  }
  const drawCertain = drawNumerator === denominator;
  return {
    ...base,
    continuation: goChance,
    continuationCertain: drawCertain,
    go,
    tie,
    value: go ? goChance : stop,
    valueCertain: go ? drawCertain : stopCertain,
    after: after.join(''),
  };
}

function settings(input) {
  const s = { ...defaults, ...input };
  validate(s, fields(s));
  // Inputs that fields() did not show are ignored below.
  const basic = s.scenario === 'both';
  const current = basic ? 'basic' : s.currentPool;
  const next = s.nextPool;
  const count = basic ? 0 : s.currentCount;
  const paired = current === 'charter' && next === 'charter';
  const bookOwned = paired && count >= 60;
  const future = s.future;
  // If the user confirms that an earned book is included, the total input
  // must include at least its ten permits. Display this adjustment explicitly.
  const countBookInside = bookOwned && s.bookIncluded;
  const previous = next === 'rerun' ? s.rerunCount : 0;
  const maxBanked = Math.min(3, Math.floor(previous / 30));
  const guaranteeChoice = current === next && count < 120 ? s.currentGuarantee : 'auto';
  return {
    named: s,
    basic,
    current,
    next,
    count,
    paired,
    shared: current === next,
    budget: s.budget,
    h: s.pity,
    exclusive: current === 'rerun' ? 0 : s.currentOnly,
    previous,
    banked: maxBanked > 0 ? s.bankedUrgent : 0,
    future: countBookInside ? Math.max(10, future) : future,
    adjustedFuture: countBookInside && future < 10,
    earnedBook: bookOwned && !countBookInside ? 10 : 0,
    bookOwned,
    countBookInside,
    active: count < 120 && (guaranteeChoice === 'active' || (guaranteeChoice !== 'spent' && s.scenario !== 'owned')),
  };
}

// The 300-draw selector is the only rule that guarantees the basic target.
function basicChance(c, cost) {
  const paid = c.exclusive + cost;
  if (c.named.basicSelector && c.named.basicCount + paid >= 300) return { p: 1, certain: true };
  return { p: Math.min(1, 1 - basicFailureRow(paid)[c.named.basicPity]), certain: false };
}
const showBasic = ({ p, certain }) => formatChance(p, certain);

function makeAdvice(c, m) {
  if (c.basic) {
    if (m.stopCertain)
      return {
        title: '先使用基础券，再分配余额',
        body:
          '基础池与下期各自计数。现有预算可保证下期首份，本期最多可另用 ' +
          m.safe +
          ' 抽通用资源。常驻目标长期开放时，也可以等下期主推到手，再用实际剩余抽数。',
      };
    return {
      title: '基础券留在基础池，通用抽数给下期',
      body:
        '基础寻访不会推进下期保底。现有 ' +
        c.exclusive +
        ' 张基础券可以用于心仪的常驻角色。全部通用资源留到下期时，下期首份概率为 ' +
        formatChance(m.stop, m.stopCertain) +
        '。',
    };
  }
  if (m.stopCertain)
    return {
      title: '停手就能保证下期首份',
      body:
        '两期只以首份为目标时，可把通用资源留下。' +
        (m.safe
          ? '如果还重视本期角色，本期最多可另花 ' + m.safe + ' 抽通用资源，并保留下期的必得机会。'
          : '在这组预算下，本期没有可提前花费且仍保证下期首份的通用抽数。') +
        (m.bookReachable && m.safe > Math.max(0, m.now - (120 - c.previous))
          ? '该上限要求本期达到 60 次并实际使用下期的 10 张券。'
          : ''),
    };
  if (m.bookCertain)
    return {
      title: '补到本期 60 次，下期可以必得',
      body:
        '本期距离情报书还差 ' +
        m.gap +
        ' 次普通寻访。先用本期专用券后，最多补 ' +
        m.bookCost +
        ' 抽通用资源。下期使用情报书时能够达到 120 次。',
    };
  if (m.go)
    return {
      title: c.exclusive > 0 ? '本期先用一张专用券' : '本期先用一抽通用资源',
      body:
        '现在停手，下期成功率为 ' +
        formatChance(m.stop, m.stopCertain) +
        '。本期先抽一次，再按抽取结果调整，最高为 ' +
        formatChance(m.value, m.valueCertain) +
        '。' +
        m.after,
    };
  if (m.tie) {
    return {
      title: c.exclusive ? '两种抽法的下期概率相同' : '下期概率持平，可保留通用抽数',
      body:
        '立即停手与本期先抽一次、再按结果决定，都能使下期成功率达到 ' +
        formatChance(m.stop, m.stopCertain) +
        '。' +
        (c.exclusive
          ? '本期专用券还有 ' + c.exclusive + ' 张，这次也可以使用一张。'
          : '停手可保留在其他池使用的选择。'),
    };
  }
  return {
    title: '本期停手，通用抽数留给下期',
    body:
      '立即停手可使下期首份概率达到 ' +
      formatChance(m.stop, m.stopCertain) +
      '。' +
      (m.continuation !== null
        ? '如果本期先抽一次，即使随后每次都采用较好的选择，下期概率也只有 ' +
          formatChance(m.continuation, m.continuationCertain) +
          '。'
        : c.shared
          ? '现有本期专用券和通用预算没有能提高下期成功率的本期抽法。'
          : '两种寻访的六星进度分别计算。' +
            (c.exclusive ? '本期 ' + c.exclusive + ' 张专用券可以使用，下期成功率保持相同。' : '')),
  };
}

export function calculate(input = {}) {
  const c = settings(input);
  const table = targetTable(c.next, c.previous, c.banked);
  const m = policy(c, table);
  const { title, body } = makeAdvice(c, m);
  const gate = table.guaranteedAt;
  const roster = c.named.offRoster;
  const offBanner = {
    any: table.offBannerChance(m.now, c.h, 1),
    specific: roster ? table.offBannerChance(m.now, c.h, 1 / roster) : null,
  };
  const points = Array.from({ length: gate + 1 }, (_, x) => ({ x, y: table.row(x)[c.h] }));
  const name = c.next === 'charter' ? '特许寻访' : '重构寻访';
  const metrics = [
    {
      label: '现在停手，下期普通寻访',
      value: m.now + ' 次',
      note:
        c.current === 'rerun'
          ? '通用抽数加下期确定抽数。国服重构第 60 次普通寻访只送一组同名重构可用的加急十连。'
          : '通用资源、确定收入与适用的已得情报书合计。',
    },
    {
      label: '下一名六星最多还需',
      value: 80 - c.h + ' 次',
      note: '普通寻访中的六星有一半机会为当期主推，第 120 次的首份保证另算。',
    },
    {
      label: '本期停手 · 下期至少歪一次',
      value: formatChance(offBanner.any),
      note: '追下期首份主推时至少抽到一名非主推六星的概率。首份主推所在的加急十连按整组计算。',
    },
    {
      label: '本期停手 · 下期歪出指定常驻六星',
      value: offBanner.specific === null ? '待填非主推人数' : formatChance(offBanner.specific),
      note: roster
        ? '下期共有 ' + roster + ' 名等概率非主推六星，指定角色占其中一名。'
        : '若目标在下期名单中，请填非主推六星总人数。名单外的角色概率为 0。',
    },
  ];
  if (c.basic)
    metrics.push({
      label: '基础池能获得心仪角色的概率',
      value: showBasic(basicChance(c, m.safe)),
      note: '按 ' + c.exclusive + ' 张基础券和 ' + m.safe + ' 抽通用余量计算。',
    });
  else if (c.paired)
    metrics.push({
      label: '本期情报书',
      value: c.bookOwned ? '已经取得' : '还差 ' + m.gap + ' 次',
      note: c.bookOwned ? '本次结果只计一份十张券。' : '情报书给紧接的下一期特许寻访十张普通券。',
    });
  else
    metrics.push({
      label: '本期与下期六星计数',
      value: c.shared ? '同类共享' : '分别累计',
      note: '重构的 120 次主推保证只跟随同名重构。',
    });

  const stepRate = rates[c.h];
  const curveFormula =
    'S(0,h) = 1\nS(n+1,h) = (1−qₕ) S(n,h+1) + ½qₕ S(n,0)，h < 79\nS(n+1,79) = ½ S(n,0)\nP(n,h) = 1 − S(n,h) × 0.996^(10a)\n当 n ≥ ' +
    gate +
    '，P(n,h) = 1';
  const proof = [
    {
      title: '六星概率怎样随累计次数变化',
      paragraphs: [
        'h 表示普通寻访连续没有获得六星的次数。h 在 0 至 64 时，下一次六星概率为 0.8%。从 h = 65 开始，后续每次提高 5 个百分点。h = 79 时下一次必出六星。抽到任意六星后，该类型的 h 回到 0。',
        '当前 h = ' +
          c.h +
          '，如果下一次没有触发主推的首份保证，六星概率为 ' +
          formatChance(stepRate, stepRate === 1) +
          '，指定主推概率为 ' +
          formatChance(stepRate / 2) +
          '。寻访类型相同时，前后两池共享 h。',
      ],
      formula: 'qₕ = 0.008 + 0.05 × max(0, h−64)，0 ≤ h < 79\nq₇₉ = 1',
    },
    {
      title: '从任意起点计算下期首份概率',
      paragraphs: [
        'S(n,h) 表示暂不使用 120 次保证和加急奖励时，从 h 开始，n 次普通寻访都没有抽到目标的概率。没有六星时 h 增加 1，抽中其他六星时 h 回到 0。出现目标的分支从未中概率中消失。h = 79 时，第一项系数为零。',
        'a 是可使用的加急十连组数。每组十次单独采用基础主推概率 0.4%，因此整组未中概率是 0.996 的十次方。特许在普通寻访累计 30 次时给一组。重构在同名系列累计 30、60、90 次时各给一组，只计算仍未使用或接下来会获得的组数。',
        '下期是' +
          name +
          '。现在停手后可投入 ' +
          m.now +
          ' 次普通寻访，计入所有适用加急后，首份概率为 ' +
          formatChance(m.stop, m.stopCertain) +
          '。',
      ],
      formula: curveFormula,
    },
    {
      title: '追下期主推时，歪出非主推六星的概率',
      paragraphs: [
        '现在停手，下期先用已持有的加急十连。普通寻访达到加急档位且还未出主推时，立即使用新的一组。取得首份主推或用完可用寻访即停。同一组加急同时出主推和所求非主推时，整组一起结算，计为歪出。',
        'w 表示所求角色占本池非主推六星的比例。任一非主推取 w = 1。指定常驻角色在名单内时，设本池共有 m 名等概率非主推六星，取 w = 1/m。目标未列入本池时，歪出它的概率为 0。',
        'R 是从当前状态起至少歪中一次的概率，R′ 是普通寻访后的后续概率。歪中所求角色时指标就已达成，仍可继续追主推。抽到其他非主推六星会清零 h，未出六星让 h 增加 1。第 120 次普通寻访强制出主推，该抽的 R 为 0。普通预算和加急都用尽时 R 也为 0。加急十连沿用当前 h，整组既没出主推也没歪中所求角色时才需计入后续概率。',
      ],
      formula: '普通寻访 Rₕ = ½qₕ[w + (1−w)R′₀] + (1−qₕ)R′ₕ₊₁\n加急十连 B(R) = 1−(1−0.004w)¹⁰ + (1−0.004−0.004w)¹⁰ R',
    },
  ];
  if (c.basic) {
    const b = c.named.basicCount;
    proof.push({
      title: '常驻角色和下期角色分别计算',
      paragraphs: [
        '基础池有五名等概率六星。指定常驻角色在每次六星中占五分之一。沿用上面的普通寻访递推时，需要把未中目标的六星系数从二分之一改成五分之四。基础池首次累计 300 次可从五名中自选一名。',
        (c.named.basicSelector
          ? '当前基础池进度为 ' + b + '，一次自选仍可使用，距可领取还差 ' + (300 - b) + ' 次。'
          : '这次计算按一次自选已经使用处理。') +
          ' 现有基础券和可保留下期必得的通用余量合计 ' +
          (c.exclusive + m.safe) +
          ' 次，对应基础池目标概率为 ' +
          showBasic(basicChance(c, m.safe)) +
          '。',
        '常驻干员也在下期非主推名单时，填入下期非主推六星总人数，即可查看现在停手后追主推时歪出该干员的概率。基础池指标单独计算，主概率与曲线始终针对下期指定主推。',
      ],
      formula: '下期至少预留的通用抽数 = max(0, ' + gate + ' − 下期已确定的普通券数)',
    });
  } else {
    proof.push({
      title: '比较当前一抽和立即停手',
      paragraphs: [
        'B 是当前通用抽数，F 是只能在下期动用的确定抽数，E 是当前可用的本期普通专券。本期再抽 k 次，通用抽数减少 max(0,k−E)。' +
          (c.paired
            ? '相邻两期都是特许。本期累计满 60 次后，L(k) 计入情报书换来的十张下期普通券，已包含在 F 中时取 0。'
            : '本次下期普通寻访预算为剩余通用抽数加 F。'),
        'V 表示之后每一次都选较好动作时的下期成功率。停手取下期概率 P，继续取下一抽各个结果的概率加权平均。计算从最后一次能影响下期的本期寻访向前逐次比较，所以动作可以随结果变化。比较动作所用的单抽分支概率都能表示成以 1000 为分母的分数。程序先用整数比较两个动作，再将百分比四舍五入显示。',
        '两期共享六星计数时，一般寻访以 1−qₕ 的概率令 h 增加 1，以 qₕ 的概率令 h 归零。如果本期普通寻访还没出主推，本期第 120 次会保证出主推并清零 h。加急得到主推会保留这一保证。两期类型不同时，本期六星不会改变下期 h。',
        '本期没有待领情报书、也没有本期专券时，同一张通用券留到下期至少同样好。假定两种抽法使用相同的六星和主推判定，本期的六星只能清零进度，下期的六星同时有机会给目标。下期普通寻访还会推进下期的加急和 120 次保证。本期第 120 次强制清零，也不会把下期的六星提前。',
        '本次立即停手为 ' +
          formatChance(m.stop, m.stopCertain) +
          '，按结果调整的最高值为 ' +
          formatChance(m.value, m.valueCertain) +
          '。' +
          (m.continuation !== null
            ? '本期先抽一次再采用最优后续动作的概率为 ' + formatChance(m.continuation, m.continuationCertain) + '。'
            : '当前状态可以用必得条件或寻访类型的独立性判定。'),
      ],
      formula:
        'N(k) = B − max(0,k−E) + F' +
        (c.paired ? ' + L(k)' : '') +
        '\nV = max{ P(N(k),h), 各种本期抽取结果的后续 V 加权平均 }',
    });
    proof.push({
      title: '三种情形分别如何使用这项结果',
      paragraphs: [
        '本期主推价值较低时，下期首份概率决定动作。如果本期 60 次奖励已拿到，剩余本期普通专券仍可能改变共享六星进度。模型允许一张一张用，也允许随时停止。',
        '本期已经获得首份时，从普通寻访抽中主推会清零六星计数，并用掉本池 120 次首份保证。如果在第 50 至 59 次普通寻访刚抽中主推，补到 60 至多花十抽。下一期确为相邻特许并能使用十张券时，下期首份概率至少持平。加急十连得到的主推不清零共享计数。',
        '本期目标是常驻干员时，应按基础寻访的概率、省下的通用预算和一次自选机会分别计算。每累计 240 次特许寻访获得的是本期主推的信物。',
      ],
    });
    if (c.paired)
      proof.push({
        title: '两池从零开始的 60 加 5 抽算例',
        paragraphs: [
          '设本期可以支配 60 抽通用资源，下期另有 5 张普通券。两期主推不同，本期从零开始。全部留给下期时，65 次普通寻访都在第 66 次提升概率之前。再用独立的加急十连，首份概率为 1−0.996⁷⁵，约 25.96%。',
          '如果本期一定抽满 60 次，下期有 15 张普通券，成功率约 33.97%。允许逐抽调整时，第 6 至 50 次本期普通寻访中只要出现六星就停手，其余情况抽到 60 次即停。这个策略的下期成功率约 36.98%。第 50 次出六星时，停手与继续补到 60 在此目标下并列。',
          '式中的 t 为本期普通寻访次数，h 为六星进度，P(n,h) 是下期在 n 次普通寻访及适用加急下的首份概率。V(t,h) 是继续以最优方式分配时的下期概率。t 最大为 60，所以本期普通寻访的六星概率一直是 0.008。这个算例属于固定预算，其停手范围不会自动套用到其他输入。',
        ],
        formula: 'V(60,h) = P(15,h)\nV(t,h) = max{P(65−t,h), 0.008 V(t+1,0) + 0.992 V(t+1,h+1)}',
      });
  }
  const notes = ['下期目标假定尚未进入本期名单。这里优先计算下期首份，不给武器配额、潜能和随机返券另行定价。'];
  if (c.basic) notes.push('本期专用券在本情形指基础寻访凭证。已能用于下期的其他券，都计入下期确定抽数。');
  if (c.current === 'rerun' && Number(c.named.currentOnly) > 0)
    notes.push('重构寻访只接受通用特许凭证或嵌晶玉。填入的本期普通专券按 0 张计算，加急十连另按同名系列处理。');
  if (c.next === 'rerun') notes.push('下期重构的 120 次保证按同名普通寻访累计。特许情报书只适用于下一期特许。');
  if (c.adjustedFuture) notes.push('勾选了包含已得情报书，因此下期确定抽数按至少 10 张处理。');
  const basicTarget = c.basic ? basicChance(c, m.safe) : null;
  return {
    currentProb: basicTarget && basicTarget.p,
    offBanner,
    prob: m.value,
    stopProb: m.stop,
    certain: m.certain,
    stopCertain: m.stopCertain,
    guarantee: gate,
    adviceTitle: title,
    advice: body,
    metrics,
    points,
    markerX: m.now,
    proof,
    notes,
  };
}
