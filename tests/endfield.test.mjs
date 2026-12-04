import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, sixRate, fields } from '../docs/models/endfield.mjs';

const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-10, actual + ' differs from ' + expected);
const compute = (state) => calculate({ scenario: 'skip', budget: 0, future: 0, currentOnly: 0, ...state });

// Independent forward propagation: each mass is still missing the target.
// This is the reverse time direction of the application's probability table.
function forward(n, inherited = 0, previous = 0, rerun = false, banked = 0) {
  if (n + previous >= 120) return 1;
  let mass = new Float64Array(80);
  mass[inherited] = 1;
  for (let i = 0; i < n; i++) {
    const next = new Float64Array(80);
    for (let h = 0; h < 80; h++) {
      const attempt = h + 1;
      const p = attempt === 80 ? 1 : attempt <= 65 ? 0.008 : 0.008 + (attempt - 65) / 20;
      if (h < 79) next[h + 1] += (1 - p) * mass[h];
      next[0] += (p * mass[h]) / 2;
    }
    mass = next;
  }
  const reached = (rerun ? [30, 60, 90] : [30]).filter((i) => i > previous && i <= n + previous).length;
  return 1 - mass.reduce((a, b) => a + b) * 0.996 ** (10 * (reached + banked));
}

test('六星概率的四个转折点', () => {
  [64, 65, 78, 79].forEach((h, i) => close(sixRate(h), [0.008, 0.058, 0.708, 1][i]));
});

test('普通寻访歪六星重置六星进度，120 次主推保证仍有效', () => {
  const off = compute({ budget: 2, pity: 79, offRoster: 5 }).offBanner;
  close(off.any, 0.5);
  close(off.specific, 0.1 + 0.4 * (0.004 / 5));
  const forced = compute({ budget: 10, nextPool: 'rerun', rerunCount: 119, pity: 79, offRoster: 5 });
  assert.deepEqual(forced.offBanner, { any: 0, specific: 0 });
  assert.equal(compute({ budget: 1 }).offBanner.specific, null);
});

test('加急十连整组结算，取得主推即停用后续加急', () => {
  const batchHit = (chance) => 1 - (1 - chance) ** 10;
  const fromBank = compute({ nextPool: 'rerun', rerunCount: 119, bankedUrgent: 2, offRoster: 5 }).offBanner;
  for (const [actual, chance] of [
    [fromBank.any, 0.004],
    [fromBank.specific, 0.004 / 5],
  ]) {
    close(actual, batchHit(chance) * (1 + (1 - 0.004 - chance) ** 10));
  }
  // A six on regular draw 30 unlocks the urgent batch. Only a non-featured
  // six different from the specified operator leaves the specific goal open.
  const earned = compute({ nextPool: 'rerun', rerunCount: 29, pity: 79, budget: 1, offRoster: 5 });
  close(earned.offBanner.any, 0.5);
  close(earned.offBanner.specific, 0.1 + 0.4 * batchHit(0.004 / 5));
});

test('概率曲线包含普通保底和独立加急，逐点与正向递推吻合', () => {
  for (const h of [0, 65, 79]) {
    const r = compute({ pity: h });
    for (const item of r.points) close(item.y, forward(item.x, h));
    close(r.points[120].y, 1);
    assert.ok(r.points.every((p, i) => !i || p.y >= r.points[i - 1].y));
  }
  const r = compute({});
  close(r.points[80].y, 0.5758592521561978);
  close(r.points[119].y, 0.6724327607976444);
});

function evaluatePrintedStrategy(adaptive) {
  let mass = new Float64Array(80);
  mass[0] = 1;
  let success = 0;
  for (let t = 0; t <= 60; t++) {
    const live = new Float64Array(80);
    for (let h = 0; h <= t; h++) {
      if (!mass[h]) continue;
      if (t === 60) success += mass[h] * forward(15, h);
      else if (adaptive && h === 0 && t >= 6 && t <= 50) success += mass[h] * forward(65 - t, h);
      else {
        live[h + 1] += mass[h] * 0.992;
        live[0] += mass[h] * 0.008;
      }
    }
    mass = live;
  }
  return success;
}

test('审计 60 张通用券加 5 张下期券及公开的停手范围', () => {
  const r = compute({ budget: 60, future: 5 });
  close(r.stopProb, 1 - 0.996 ** 75);
  close(evaluatePrintedStrategy(false), 0.33966118105483517);
  close(evaluatePrintedStrategy(true), 0.36978418377219907);
  close(r.prob, evaluatePrintedStrategy(true));
  const boundary = compute({ budget: 10, future: 5, currentCount: 50 });
  close(boundary.prob, boundary.stopProb);
  assert.match(boundary.advice, /先抽一次/);
});

test('下期才获得的 60 张券不能代替本期通用预算', () => {
  const r = compute({ budget: 5, future: 60 });
  close(r.stopProb, forward(65));
  close(r.prob, r.stopProb);
  assert.equal(r.markerX, 65);
});

test('59 次领情报书需要看共享六星进度，111 张时可确保下期角色', () => {
  close(compute({ currentCount: 59, budget: 10 }).prob, 1 - 0.996 ** 19);
  const high = compute({ currentCount: 59, pity: 70, budget: 10 });
  close(high.prob, forward(10, 70));
  assert.ok(high.advice.includes('39.09%'));
  const guaranteed = compute({ currentCount: 59, pity: 70, budget: 111 });
  assert.equal(guaranteed.prob, 1);
  assert.equal(guaranteed.certain, true);
  assert.equal(guaranteed.stopCertain, false);
  assert.equal(compute({ currentCount: 59, currentOnly: 1, future: 110 }).certain, true);
});

test('已领书后仍可选择是否使用本期限期普通券，120 次保证影响这项选择', () => {
  const helpful = compute({ currentCount: 60, pity: 55, budget: 5, currentOnly: 6 });
  assert.ok(helpful.prob > helpful.stopProb);
  assert.match(helpful.adviceTitle, /专用券/);
  const harmful = compute({ currentCount: 64, pity: 70, currentOnly: 5 });
  close(harmful.prob, harmful.stopProb);
  const input = { scenario: 'owned', currentCount: 119, pity: 60, budget: 3, currentOnly: 15 };
  const natural = compute({ ...input, currentGuarantee: 'spent' });
  const urgent = compute({ ...input, currentGuarantee: 'active' });
  assert.ok(natural.prob > urgent.prob);
  close(urgent.prob, urgent.stopProb);
});

// This small independent oracle permits spending every remaining universal
// ticket even after the book. It explores only states reached from a test case.
function exhaustiveCharter(state) {
  const { budget, currentOnly, future, currentCount, pity, active } = state;
  const cache = new Map();
  function visit(k, h, guarantee) {
    const key = [k, h, guarantee].join(',');
    if (cache.has(key)) return cache.get(key);
    const next = budget + future - Math.max(0, k - currentOnly) + (currentCount + k >= 60 ? 10 : 0);
    let value = forward(next, h);
    if (k < budget + currentOnly) {
      if (guarantee && currentCount + k === 119) value = Math.max(value, visit(k + 1, 0, false));
      else {
        const q = h === 79 ? 1 : 0.008 + Math.max(0, h - 64) * 0.05;
        const continues =
          (q * (visit(k + 1, 0, false) + visit(k + 1, 0, guarantee))) / 2 +
          (h < 79 ? (1 - q) * visit(k + 1, h + 1, guarantee) : 0);
        value = Math.max(value, continues);
      }
    }
    cache.set(key, value);
    return value;
  }
  return visit(0, pity, active);
}

test('本期可花光通用券的独立决策树与提前结束算法相同', () => {
  for (const [currentCount, pity, currentOnly, budget, future, active] of [
    [54, 0, 2, 6, 7, true],
    [57, 69, 1, 7, 0, false],
    [59, 70, 3, 8, 5, true],
    [61, 58, 4, 5, 2, true],
    [116, 60, 5, 3, 6, true],
    [119, 61, 6, 4, 0, false],
  ]) {
    const state = { currentCount, pity, currentOnly, budget, future, active };
    close(compute({ ...state, currentGuarantee: active ? 'active' : 'spent' }).prob, exhaustiveCharter(state));
  }
});

test('情报书不可重复计数，缺少本期券时也不可提前获得', () => {
  const a = compute({ currentCount: 60, budget: 6, future: 4 });
  const b = compute({ currentCount: 60, budget: 6, future: 14, bookIncluded: true });
  assert.equal(a.markerX, 20);
  assert.equal(b.markerX, 20);
  close(a.prob, b.prob);
  const no = compute({ currentCount: 59, future: 111 });
  assert.equal(no.certain, false);
  close(no.prob, forward(111));
});

test('重构继承同名里程和未用加急，特许情报书不能加入重构', () => {
  const r = compute({ nextPool: 'rerun', currentCount: 60, rerunCount: 59, bankedUrgent: 1, budget: 20, pity: 48 });
  assert.equal(r.guarantee, 61);
  assert.equal(r.markerX, 20);
  close(r.stopProb, forward(20, 48, 59, true, 1));
  close(r.points[0].y, 1 - 0.996 ** 10);
  const end = compute({ nextPool: 'rerun', rerunCount: 119, budget: 1, currentCount: 12 });
  assert.equal(end.stopCertain, true);
  assert.equal(end.guarantee, 1);
  assert.equal(compute({ currentPool: 'rerun', nextPool: 'rerun', currentOnly: 999 }).prob, 0);
});

test('国服重构第 60 次只送同名加急十连，重构转特许时没有情报书', () => {
  const earned = compute({ nextPool: 'rerun', rerunCount: 59, pity: 64, budget: 1, offRoster: 5 });
  assert.equal(earned.markerX, 1);
  close(earned.stopProb, 1 - 0.996 ** 11);
  for (const [actual, share] of [
    [earned.offBanner.any, 1],
    [earned.offBanner.specific, 1 / 5],
  ]) {
    const p = 0.004 * share;
    close(actual, p + (1 - 0.004 - p) * (1 - (1 - p) ** 10));
  }

  for (const currentCount of [59, 60]) {
    const next = compute({ currentPool: 'rerun', nextPool: 'charter', currentCount, budget: 1, future: 110 });
    assert.equal(next.markerX, 111);
    assert.equal(next.certain, false);
    close(next.prob, forward(111));
  }
});

test('基础券和领取自选不占用下期预算', () => {
  const r = compute({ scenario: 'both', currentOnly: 2, basicCount: 298, basicPity: 79, future: 110, budget: 9 });
  assert.equal(r.markerX, 119);
  close(r.prob, forward(119));
  assert.equal(r.metrics.at(-1).value, '100%');
  const hit = compute({ scenario: 'both', currentOnly: 1, basicSelector: false, basicPity: 79 });
  assert.equal(hit.metrics.at(-1).value, '20.00%');
});

test('大额输入、零预算、同名加急组数与字段边界', () => {
  const r = compute({ budget: 2000, future: 2000, currentOnly: 2000, currentCount: 59 });
  assert.equal(r.stopCertain, true);
  assert.equal(r.markerX, 4000);
  assert.equal(compute({}).prob, 0);
  assert.deepEqual(fields({ nextPool: 'rerun', rerunCount: 58 }).find((f) => f.key === 'bankedUrgent').max, 1);
  for (const s of ['skip', 'owned', 'both'])
    for (const n of ['charter', 'rerun']) {
      const obj = compute({ scenario: s, nextPool: n, budget: 80 });
      assert.ok(obj.prob >= obj.stopProb);
      assert.ok(obj.proof.length >= 3 && obj.points.every((p) => p.y >= 0 && p.y <= 1));
    }
});

// Forward propagation for the basic pool: five equally likely six-stars and a
// one-time selector after 300 basic draws in total.
test('基础池指定常驻角色概率与正向逐抽转移一致', () => {
  function forward(draws, pity, count, selector) {
    if (selector && count + draws >= 300) return 1;
    let mass = new Float64Array(80);
    mass[pity] = 1;
    let success = 0;
    for (let i = 0; i < draws; i++) {
      const next = new Float64Array(80);
      for (let h = 0; h < 80; h++) {
        const q = sixRate(h);
        success += (mass[h] * q) / 5;
        next[0] += (mass[h] * q * 4) / 5;
        if (h < 79) next[h + 1] += mass[h] * (1 - q);
      }
      mass = next;
    }
    return success;
  }
  for (const [tickets, pity, count, selector] of [
    [0, 0, 0, true],
    [1, 79, 0, false],
    [30, 60, 10, true],
    [150, 0, 0, false],
    [200, 20, 100, true],
    [10, 70, 295, true],
  ]) {
    const r = compute({
      scenario: 'both',
      currentOnly: tickets,
      basicPity: pity,
      basicCount: count,
      basicSelector: selector,
    });
    close(r.currentProb, forward(tickets, pity, count, selector));
  }
});

test('所有六星概率的一半都是千分之一的整数倍，可以精确比较', () => {
  for (let h = 0; h < 80; h++) {
    const half = sixRate(h) * 500;
    assert.ok(Math.abs(half - Math.round(half)) < 1e-9, 'h = ' + h);
  }
});

test('输入超出范围时报错，而不是改用其他数值', () => {
  assert.throws(() => compute({ pity: 80 }), RangeError);
  assert.throws(() => compute({ budget: -1 }), RangeError);
  assert.throws(() => compute({ nextPool: 'rerun', rerunCount: 30, bankedUrgent: 2 }), RangeError);
  assert.throws(() => compute({ scenario: 'both', basicSelector: 'yes' }), RangeError);
  const extreme = compute({ scenario: 'both', currentOnly: 2000, budget: 2000, future: 2000, basicSelector: false });
  assert.equal(extreme.metrics.at(-1).value, '>99.99%');
});
