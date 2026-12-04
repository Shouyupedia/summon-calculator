import test from 'node:test';
import assert from 'node:assert/strict';
import { arkCurve, calculate, fields } from '../docs/models/ark.mjs';

const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 2e-12, 'Expected ' + expected + ', received ' + actual);

// Independent derivation: partition paths by their first six-star, then start
// a new waiting time at pity zero. The production recurrence advances one pull.
function byFirstSix(pool, budget, startingPity) {
  if (pool === 'limited' && budget >= 300) return 1;
  const memo = new Map();
  function solve(used, h) {
    if (h === 0 && memo.has(used)) return memo.get(used);
    let waiting = 1;
    let success = 0;
    for (let i = 1; i <= Math.min(budget - used, 99 - h); i++) {
      const six = Math.max(1, h + i - 49) / 50;
      const share = pool === 'limited' ? 0.35 : used + i > 150 ? 1 : 0.5;
      success += waiting * six * (share + (1 - share) * solve(used + i, 0));
      waiting *= 1 - six;
    }
    if (h === 0) memo.set(used, success);
    return success;
  }
  return solve(0, startingPity);
}

test('full probability curves agree with independent first-six renewal calculations', () => {
  for (const pool of ['limited', 'single']) {
    for (const h of pool === 'single' ? [0, 49, 80, 98] : [0]) {
      const curve = arkCurve(pool, h);
      for (const n of [0, 1, 2, 49, 50, 51, 80, 119, 120, 149, 150, 151, 200, curve.length - 2, curve.length - 1]) {
        close(curve[n].y, byFirstSix(pool, n, h));
        const value = calculate({ currentPool: 'limited', nextPool: pool, nextPity: h, budget: n });
        close(value.stopProb, curve[n].y);
        assert.equal(value.stopCertain, n >= curve.length - 1);
      }
      assert.ok(curve.every((point, i) => i === 0 || point.y + 3e-15 >= curve[i - 1].y));
    }
  }
});

test('fresh pools match the reference values, thresholds and the 24-gift example', () => {
  const expected = {
    limited: [54.88, 70.84, 71.25, 272, 300],
    single: [70.34, 84.87, 85.22, 166, 249],
  };
  for (const [pool, [p80, p119, p120, q95, hard]] of Object.entries(expected)) {
    const curve = arkCurve(pool);
    assert.deepEqual(
      [80, 119, 120].map((n) => Number((100 * curve[n].y).toFixed(2))),
      [p80, p119, p120],
    );
    assert.equal(curve.find((p) => p.y >= 0.95).x, q95);
    assert.equal(calculate({ nextPool: pool, budget: hard - 1 }).certain, false);
    assert.equal(calculate({ nextPool: pool, budget: hard }).certain, true);
    assert.equal(calculate({ nextPool: pool, budget: 0 }).guarantee, hard);
  }
  const limited = calculate({ budget: 276, future: 24 });
  assert.equal(limited.certain, true);
  assert.equal(limited.metrics[0].value, '276 抽');
  assert.equal(limited.metrics[1].value, '0 抽');
  assert.equal(calculate({ budget: 275, future: 24 }).certain, false);
  const near = calculate({ nextPool: 'single', budget: 248 });
  assert.ok(Math.abs(near.stopMissProbability / 1.8480852119037778e-24 - 1) < 1e-12);
  assert.equal(near.stopCertain, false);
  assert.ok(near.proof.some((step) => step.paragraphs.some((p) => p.includes('10^(-22)%'))));
});

test('using or declining an expiring ticket uses the inherited six-star state', () => {
  const state = { nextPool: 'single', currentPool: 'double', budget: 1, currentOnly: 1 };
  const at49 = calculate({ ...state, currentPity: 49 });
  close(at49.stopProb, 0.01);
  close(at49.prob, 0.02 * 0.01 + 0.98 * 0.02);
  assert.match(at49.adviceTitle, /先用/);
  const at98 = calculate({ ...state, currentPity: 98 });
  close(at98.stopProb, 0.5);
  close(at98.prob, 0.5);
  assert.match(at98.adviceTitle, /留给下期/);

  function brute(remaining, h) {
    const stop = byFirstSix('single', 3, h);
    if (remaining === 0) return stop;
    const six = Math.max(1, h - 48) / 50;
    const draw = six * brute(remaining - 1, 0) + (h === 98 ? 0 : (1 - six) * brute(remaining - 1, h + 1));
    return Math.max(draw, stop);
  }
  for (const h of [0, 46, 49, 60, 90, 98]) {
    const answer = calculate({ ...state, currentPity: h, currentOnly: 5, budget: 3 });
    close(answer.prob, brute(5, h));
    assert.ok(answer.prob + 2e-15 >= answer.stopProb);
  }
  const independent = calculate({ ...state, currentPool: 'limited', nextPity: 49, currentPity: 98 });
  close(independent.prob, 0.01);
  close(independent.stopProb, 0.01);
});

test('when the next-pool success probability ties, the current target breaks ties', () => {
  const shared = calculate({
    scenario: 'both',
    currentPool: 'double',
    currentOnly: 1,
    currentPity: 0,
    budget: 1,
    nextPool: 'single',
  });
  close(shared.prob, 0.01);
  assert.equal(shared.metrics[2].value, '0.50%');
  assert.match(shared.adviceTitle, /先用/);
  const noSurplus = calculate({ scenario: 'both', currentPool: 'double', budget: 299 });
  assert.equal(noSurplus.metrics[2].value, '0%');
  const surplus = calculate({ scenario: 'both', currentPool: 'double', budget: 300, future: 24 });
  assert.equal(surplus.metrics[1].value, '24 抽');
  assert.equal(surplus.metrics[2].value, ((1 - 0.995 ** 24) * 100).toFixed(2) + '%');
});

test('strict and equal first actions agree with enumeration of all short-run outcomes', () => {
  const possibilities = new Map();
  function enumerate(h, coupons) {
    const key = h + ',' + coupons;
    if (possibilities.has(key)) return possibilities.get(key);
    const sixFaces = Math.max(1, h - 48);
    let successes = 0;
    for (let face = 0; face < 100; face++) {
      if (face < sixFaces) successes++;
    }
    const stop = successes * 50 ** coupons;
    let spend = 0;
    if (coupons > 0) {
      for (let face = 0; face < 50; face++) {
        const nextH = face < sixFaces ? 0 : h + 1;
        spend += enumerate(nextH, coupons - 1).best;
      }
    }
    const value = { best: Math.max(spend, stop), order: Math.sign(spend - stop) };
    possibilities.set(key, value);
    return value;
  }
  const signs = new Set();
  for (const coupons of [1, 2]) {
    for (let h = 0; h <= 98; h++) {
      const actual = enumerate(h, coupons);
      signs.add(actual.order);
      for (const scenario of ['skip', 'both']) {
        const output = calculate({ scenario, nextPool: 'single', budget: 1, currentOnly: coupons, currentPity: h });
        assert.equal(
          output.adviceTitle.startsWith('先用'),
          actual.order > 0 || (actual.order === 0 && scenario === 'both'),
        );
        close(output.prob, actual.best / (100 * 50 ** coupons));
      }
    }
  }
  assert.deepEqual([...signs].sort(), [-1, 0, 1]);
});

test('current limited duplicate can come from natural draws, one-time grant or contract exchange', () => {
  const state = { scenario: 'owned', currentReward: 'copy', currentCount: 298, contracts: 10, budget: 301 };
  assert.equal(calculate(state).metrics[2].value, '0.70%');
  assert.equal(calculate({ ...state, budget: 302 }).metrics[2].value, '100%');
  const grant = calculate({ ...state, currentCount: 301, bonusClaimed: false, budget: 0 });
  assert.equal(grant.metrics[2].value, '100%');
  assert.match(grant.adviceTitle, /领取/);
  assert.equal(calculate({ ...state, currentCount: 301, budget: 300 }).metrics[2].value, '0%');
  const byContract = calculate({ ...state, currentCount: 555, contracts: 299, budget: 270, currentOnly: 1 });
  assert.equal(byContract.certain, false);
  assert.equal(byContract.metrics[2].value, '100%');
  assert.doesNotMatch(byContract.adviceTitle, /两期/);
  const exchange = { scenario: 'owned', currentReward: 'contract200', contracts: 198, budget: 301 };
  assert.equal(calculate(exchange).metrics[2].value, '0%');
  assert.equal(calculate({ ...exchange, budget: 302 }).metrics[2].value, '100%');
});

test('double-banner selection preserves its unknown allocation, second selection and shop access', () => {
  const state = { scenario: 'both', currentPool: 'double', currentCount: 150, currentPity: 98, budget: 301 };
  assert.equal(calculate(state).metrics[2].value, '0% 至 100%');
  assert.equal(calculate({ ...state, currentCount: 300 }).metrics[2].value, '100%');
  assert.equal(calculate({ ...state, currentCount: 151, currentPity: 0 }).metrics[2].value, '0.50%');
  const shop = calculate({ ...state, shopReady: true, budget: 0 });
  assert.equal(shop.metrics[2].value, '100%');
  assert.match(shop.adviceTitle, /兑换/);
  const single = calculate({ ...state, currentPool: 'single' });
  assert.equal(single.metrics[2].value, '100%');
  assert.throws(() => calculate({ ...state, currentCount: 310, currentPity: 4 }), RangeError);
  assert.throws(
    () => calculate({ scenario: 'owned', currentReward: 'copy', currentCount: 5, contracts: 6 }),
    RangeError,
  );
  assert.throws(() => calculate({ budget: -1 }), RangeError);
  assert.equal(
    fields({ scenario: 'both', shopReady: true }).some((f) => f.key === 'currentCount'),
    false,
  );
});

test('expected draws for one specified dual-banner operator are independent of resource planning', () => {
  const banner = { scenario: 'both', currentPool: 'double', budget: 0 };
  const fresh = calculate(banner).expectedDraws;
  // Reference means from enumerating the wait to each successive six-star,
  // weighting the draw on which the specified operator first appears.
  close(fresh.lower, 103.49331783953437);
  close(fresh.even, 119.66757358002695);
  close(fresh.upper, 135.84182932051952);
  close(calculate({ ...banner, currentPity: 98 }).expectedDraws.even, 90.64242243172796);
  const withTickets = calculate({ ...banner, budget: 5, currentOnly: 3, future: 2, nextPool: 'single' });
  assert.deepEqual(withTickets.expectedDraws, fresh);
  for (const other of [{ shopReady: true }, { currentPool: 'single' }, { scenario: 'skip' }]) {
    assert.equal(calculate({ ...banner, ...other }).expectedDraws, null);
  }
});

test('dual-banner expected draws count each selection strictly after its threshold', () => {
  const banner = { scenario: 'both', currentPool: 'double', currentPity: 98 };
  const freshSixWait = 34.59455493520983;
  // A six on pull 150 or 300 still has its ordinary 25% target chance.
  // Under the favorable first selection, the next six after a miss is the target in both cases.
  for (const currentCount of [149, 299]) {
    close(calculate({ ...banner, currentCount }).expectedDraws.lower, 1 + 0.75 * freshSixWait);
  }
  // A six on pull 151 used the first selection. A six on 150 followed by a miss did not.
  const selected = calculate({ ...banner, currentCount: 151, currentPity: 0 }).expectedDraws;
  for (const mean of Object.values(selected)) close(mean, 103.22970706361909);
  close(calculate({ ...banner, currentCount: 151, currentPity: 1 }).expectedDraws.even, 80.0967004769966);
  const nextIsFirstSelection = calculate({ ...banner, currentCount: 150 }).expectedDraws;
  close(nextIsFirstSelection.lower, 1);
  close(nextIsFirstSelection.even, 1 + 0.5 * selected.even);
  close(nextIsFirstSelection.upper, 1 + selected.even);
  assert.deepEqual(calculate({ ...banner, currentCount: 300 }).expectedDraws, { lower: 1, even: 1, upper: 1 });
});

test('a six-star on another standard banner changes pity without spending the local selection', () => {
  const banner = {
    scenario: 'both',
    currentPool: 'double',
    currentCount: 151,
    currentPity: 0,
    currentOnly: 1,
    budget: 0,
  };
  for (const nextPool of ['limited', 'single']) {
    const pending = calculate({ ...banner, nextPool, firstSelection: 'pending' });
    const used = calculate({ ...banner, nextPool, firstSelection: 'used' });
    close(pending.currentRange.even, 0.01);
    close(used.currentRange.even, 0.005);
    close(pending.expectedDraws.lower, 34.59455493520983);
    close(used.expectedDraws.even, 103.22970706361909);
  }
  const after300 = { ...banner, currentCount: 410, currentPity: 98 };
  assert.deepEqual(calculate({ ...after300, firstSelection: 'used' }).expectedDraws, { lower: 1, even: 1, upper: 1 });
  const bothPending = calculate({ ...after300, firstSelection: 'pending' });
  close(bothPending.expectedDraws.lower, 1);
  close(bothPending.expectedDraws.upper, 1 + 34.59455493520983);
  assert.ok(bothPending.notes.some((note) => note.includes('结算顺序')));
});

// Independent decision tree: tickets are used first, then universal draws,
// and after every pull the player may stop. Pity is shared with the next
// single-operator banner. Here universal draws on the current banner are allowed.
test('spending universal draws on the current banner never beats the computed optimum', () => {
  const six = (h) => Math.max(1, h - 48) / 50;
  function nextChance(n, h0) {
    const memo = new Map();
    function f(t, h) {
      if (t === n) return 0;
      const key = t + ',' + h;
      if (memo.has(key)) return memo.get(key);
      const q = six(h),
        share = t >= 150 ? 1 : 0.5;
      const v = q * (share + (1 - share) * f(t + 1, 0)) + (h < 98 ? (1 - q) * f(t + 1, h + 1) : 0);
      memo.set(key, v);
      return v;
    }
    return f(0, h0);
  }
  function oracle(budget, tickets, h0) {
    const memo = new Map();
    function best(u, e, h) {
      const key = [u, e, h].join();
      if (memo.has(key)) return memo.get(key);
      let v = nextChance(u, h);
      if (u + e > 0) {
        const [nu, ne] = e > 0 ? [u, e - 1] : [u - 1, e];
        const q = six(h);
        v = Math.max(v, q * best(nu, ne, 0) + (h < 98 ? (1 - q) * best(nu, ne, h + 1) : 0));
      }
      memo.set(key, v);
      return v;
    }
    return best(budget, tickets, h0);
  }
  for (const budget of [0, 1, 3, 8])
    for (const tickets of [0, 1, 4])
      for (const h of [0, 47, 49, 60, 95, 98]) {
        const r = calculate({
          nextPool: 'single',
          currentPool: 'double',
          budget,
          currentOnly: tickets,
          currentPity: h,
        });
        close(r.prob, oracle(budget, tickets, h));
      }
});

// Exact rational lexicographic optimum: first the next banner, then the current
// target. Covers the 150-draw selection on both standard banner types and the
// even-split reference for the unannounced first selection of the dual banner.
test('the current goal is the lexicographic optimum under each selection share', () => {
  const R = (n, d = 1n) => ({ n, d });
  const add = (a, b) => R(a.n * b.d + b.n * a.d, a.d * b.d);
  const mul = (a, b) => R(a.n * b.n, a.d * b.d);
  const sub = (a, b) => add(a, R(-b.n, b.d));
  const cmp = (a, b) => Math.sign(Number(a.n * b.d - b.n * a.d));
  const ratio = (r) => Number((r.n * 10n ** 18n) / r.d) / 1e18;
  const one = R(1n),
    zero = R(0n),
    half = R(1n, 2n);
  const six = (h) => R(BigInt(Math.max(1, h - 48)), 50n);
  function nextChance(n, h0) {
    const memo = new Map();
    function f(t, h) {
      if (t === n) return zero;
      const key = t + ',' + h;
      if (memo.has(key)) return memo.get(key);
      const q = six(h),
        s = t >= 150 ? one : half;
      let v = mul(q, add(s, mul(sub(one, s), f(t + 1, 0))));
      if (h < 98) v = add(v, mul(sub(one, q), f(t + 1, h + 1)));
      memo.set(key, v);
      return v;
    }
    return f(0, h0);
  }
  // Share of a current six-star that is the target, given draws so far t and
  // pity h before this draw, on a banner where the target is still missing.
  function share(pool, t, h, firstSelection) {
    if (pool === 'single') return t >= 150 ? one : half;
    if (t >= 300) return one;
    if (t >= 150 && t - h <= 150) return firstSelection;
    return R(1n, 4n);
  }
  function oracle(pool, n, tickets, h0, count, firstSelection) {
    const memo = new Map();
    function best(e, h, t) {
      const key = [e, h, t].join();
      if (memo.has(key)) return memo.get(key);
      let v = [nextChance(n, h), zero];
      if (e > 0) {
        const q = six(h),
          s = share(pool, t, h, firstSelection);
        const hit = best(e - 1, 0, t + 1);
        const miss = h < 98 ? best(e - 1, h + 1, t + 1) : [zero, zero];
        const next = add(mul(q, hit[0]), mul(sub(one, q), miss[0]));
        const cur = add(mul(q, add(s, mul(sub(one, s), hit[1]))), mul(sub(one, q), miss[1]));
        const c = cmp(next, v[0]);
        if (c > 0 || (c === 0 && cmp(cur, v[1]) > 0)) v = [next, cur];
      }
      memo.set(key, v);
      return v;
    }
    return best(tickets, h0, count).map(ratio);
  }
  for (const pool of ['single', 'double']) {
    for (const n of [1, 3])
      for (const tickets of [1, 3])
        for (const h of [0, 49, 97, 98])
          for (const count of [0, 148, 150]) {
            const r = calculate({
              scenario: 'both',
              nextPool: 'single',
              currentPool: pool,
              budget: n,
              currentOnly: tickets,
              currentPity: h,
              currentCount: count,
            });
            const shares = { lower: zero, even: half, upper: one };
            for (const [key, firstSelection] of Object.entries(shares)) {
              const [next, current] = oracle(pool, n, tickets, h, count, firstSelection);
              close(r.prob, next);
              close(r.currentRange[key], current);
            }
          }
  }
});

test('kernel banners are no longer offered and the 276 example cites the announcement', () => {
  for (const scenario of ['skip', 'both']) {
    const pools = fields({ scenario })
      .find((f) => f.key === 'currentPool')
      .options.map((o) => o.value);
    assert.ok(!pools.includes('kernel'));
  }
  assert.throws(() => calculate({ currentPool: 'kernel' }), RangeError);
  const r = calculate({ budget: 276, future: 24 });
  assert.ok(r.proof.some((step) => step.paragraphs.some((p) => p.includes('将雪投火') && p.includes('276'))));
});
