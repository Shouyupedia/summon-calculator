import assert from 'node:assert/strict';
import test from 'node:test';
import { calculate, defaults, fields } from '../docs/models/stella.mjs';

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 2e-12, `${actual} ≠ ${expected}`);
const state = (overrides) => ({ ...defaults, scenario: 'skip', budget: 0, future: 0, currentOnly: 0, ...overrides });
const run = (overrides) => calculate(state(overrides));

test('新池 120 奖励与 160 共享保底取先到者', () => {
  for (const [h, guaranteedAt] of [
    [0, 120],
    [40, 120],
    [41, 119],
    [120, 40],
    [159, 1],
  ]) {
    const before = run({ sharedMisses: h, budget: guaranteedAt - 1 });
    const at = run({ sharedMisses: h, budget: guaranteedAt });
    assert.equal(at.guarantee, guaranteedAt);
    assert.equal(at.certain, true);
    assert.equal(at.prob, 1);
    assert.equal(before.stopCertain, false);
    close(before.stopProb, 1 - 0.99 ** (guaranteedAt - 1));
    assert.equal(before.points[0].y, 0);
    assert.equal(before.points[guaranteedAt].y, 1);
  }
});

test('追下期首份时，歪到其他五星后仍能继续歪到指定旅人', () => {
  const two = run({ budget: 2, offRoster: 4 }).offBanner;
  close(two.any, 0.01 + 0.98 * 0.01);
  close(two.specific, 0.0025 + 0.9875 * 0.0025);
  assert.equal(run({ budget: 2 }).offBanner.specific, null);
  assert.deepEqual(run({ budget: 1, sharedMisses: 159, offRoster: 4 }).offBanner, { any: 0, specific: 0 });

  // With 39 inherited misses, draw 120 can give an off-banner and the claim.
  // With 40 inherited misses, that same draw must be the featured five-star.
  const claim = run({ budget: 200, sharedMisses: 39, offRoster: 1 }).offBanner;
  const forced = run({ budget: 200, sharedMisses: 40, offRoster: 1 }).offBanner;
  close(claim.any - forced.any, 0.98 ** 119 * 0.01);
  close(claim.specific, claim.any);
});

test('过期券按结果停手；也存在应放弃到期券的状态', () => {
  const improves = run({ budget: 1, currentOnly: 1, sharedMisses: 158 });
  close(improves.stopProb, 0.01);
  close(improves.prob, 0.99 + 0.01 * 0.01);
  assert.equal(improves.certain, false);
  const stop = run({ budget: 1, currentOnly: 10, sharedMisses: 159 });
  assert.equal(stop.prob, 1);
  assert.equal(stop.stopCertain, true);
  assert.match(stop.adviceTitle, /停在/);
  const noneNext = run({ currentOnly: 2000, sharedMisses: 159 });
  assert.equal(noneNext.prob, 0);
  assert.equal(noneNext.stopProb, 0);
  const near = run({ future: 119, currentOnly: 2000, sharedMisses: 40 });
  assert.equal(near.certain, false);
  assert.ok(near.prob < 1 && near.prob > 0.999999);
});

test('已经出货、已经领取、尚待领取分别处理', () => {
  const natural = run({ scenario: 'owned', wantExtra: true, budget: 121, currentProgress: 119 });
  assert.equal(natural.currentProb, 1);
  assert.equal(natural.maxCurrentCommon, 1);
  assert.equal(natural.prob, 1);
  const pending = run({ scenario: 'owned', wantExtra: true, sharedMisses: 120, budget: 40, currentProgress: 120 });
  assert.equal(pending.currentProb, 1);
  assert.equal(pending.guarantee, 40);
  assert.equal(pending.maxCurrentCommon, 0);
  assert.equal(pending.prob, 1);
  const claimed = run({
    scenario: 'owned',
    wantExtra: true,
    sharedMisses: 120,
    budget: 40,
    currentProgress: 120,
    bonusTaken: true,
  });
  assert.equal(claimed.currentProb, 0);
  assert.equal(claimed.prob, 1);
  assert.equal(run({ scenario: 'owned', budget: 160 }).currentProb, null);
});

test('选择普通常驻或常驻角色的限时池会改变通用预算', () => {
  const common = { scenario: 'both', budget: 70, future: 30, sharedMisses: 120, currentOnly: 1 };
  const permanent = run({ ...common, currentKind: 'permanent' });
  const featured = run({ ...common, currentKind: 'featured' });
  assert.equal(permanent.maxCurrentCommon, 60);
  assert.equal(featured.maxCurrentCommon, 0);
  assert.equal(permanent.prob, 1);
  assert.equal(featured.prob, 1);
  assert.equal(featured.currentProb, 0);
  assert.equal(permanent.currentProb, null);
  assert.ok(fields({ ...common, currentKind: 'permanent' }).some((f) => f.key === 'regularRoster'));
  assert.ok(fields({ ...common, currentKind: 'featured' }).some((f) => f.key === 'currentProgress'));
});

test('常驻 160 抽给任一五星，前一个非目标五星使计数归零', () => {
  const shared = { scenario: 'both', currentKind: 'permanent', regularMisses: 159, regularRoster: 5 };
  close(run({ ...shared, currentOnly: 1 }).currentProb, 1 / 5);
  close(run({ ...shared, currentOnly: 2 }).currentProb, 1 / 5 + ((4 / 5) * 0.02) / 5);
  close(run({ ...shared, currentOnly: 3, regularMisses: 0 }).currentProb, 1 - (1 - 0.02 / 5) ** 3);
  assert.equal(run({ ...shared, currentOnly: 1, regularRoster: 1 }).currentProb, 1);
  const cannotBuyNow = run({ ...shared, budget: 3, future: 200, currentOnly: 1 });
  assert.equal(cannotBuyNow.maxCurrentCommon, 3);
  assert.equal(cannotBuyNow.markerX, 203);
});

test('固定补到 120 以后按实际共享状态重新计算下期概率', () => {
  const shared = { scenario: 'owned', wantExtra: true, currentProgress: 119, sharedMisses: 159, budget: 1 };
  const free = run({ ...shared, currentOnly: 1 });
  close(free.fixedPlan.prob, 0.01);
  assert.equal(free.stopProb, 1);
  assert.equal(free.fixedPlan.common, 0);
  const paid = run(shared);
  assert.equal(paid.fixedPlan.prob, 0);
  assert.equal(paid.fixedPlan.common, 1);
  const random = run({ ...shared, currentOnly: 1, sharedMisses: 119, budget: 40 });
  close(random.fixedPlan.prob, 0.99 + 0.01 * (1 - 0.99 ** 40));
});

// Enumerate the choice after every current outcome with rational arithmetic.
// Both objectives use denominator 100^(unspent common + next-only + current-only).
function exhaustive(input) {
  const s = state(input);
  const memo = new Map();
  const powers = Array.from({ length: s.budget + s.future + s.currentOnly + 1 }, (_, i) => 100n ** BigInt(i));
  function best(u, e, h, d, obtained) {
    if (d === 0) obtained = true;
    if (obtained) d = 0;
    const key = [u, e, h, d, obtained].join('|');
    if (memo.has(key)) return memo.get(key);
    const n = u + s.future;
    const unit = powers[n + e];
    const missed = n >= 120 || h + n >= 160 ? 0n : 99n ** BigInt(n) * powers[e];
    let answer = [unit - missed, obtained ? unit : 0n];
    if (u + e > 0) {
      const [newU, newE] = e > 0 ? [u, e - 1] : [u - 1, e];
      const newD = Math.max(0, d - 1);
      const hit = best(newU, newE, 0, newD, true);
      const miss = h === 159 ? hit : best(newU, newE, h + 1, newD, obtained);
      const attempt = [hit[0] + 99n * miss[0], hit[1] + 99n * miss[1]];
      if (attempt[0] > answer[0] || (attempt[0] === answer[0] && attempt[1] > answer[1])) answer = attempt;
    }
    memo.set(key, answer);
    return answer;
  }
  const reward = s.bonusTaken && s.currentProgress === 120 ? Infinity : 120 - s.currentProgress;
  const pair = best(s.budget, s.currentOnly, s.sharedMisses, reward, false);
  const denominator = Number(powers[s.budget + s.future + s.currentOnly]);
  return pair.map((count) => Number(count) / denominator);
}

test('穷举每一抽后的停抽选择，用整数分数核验两项目标的最优值', () => {
  for (const h of [0, 40, 41, 118, 120, 155, 157, 158, 159]) {
    for (const future of [0, 1, 38, 39, 116, 118, 120]) {
      for (const [budget, currentOnly] of [
        [0, 0],
        [0, 3],
        [1, 4],
        [2, 0],
        [2, 2],
      ]) {
        for (const currentProgress of [0, 118, 119, 120]) {
          const input = {
            scenario: 'owned',
            wantExtra: true,
            budget,
            future,
            currentOnly,
            sharedMisses: h,
            currentProgress,
          };
          const [futureBest, currentBest] = exhaustive(input);
          const result = run(input);
          close(result.prob, futureBest);
          close(result.currentProb, currentBest);
        }
      }
    }
  }
});

// Forward propagation over the permanent pool: each mass still lacks the
// target. A five-star is the target with probability 1/m; other five-stars
// reset the counter. Draw 160 after 159 misses always gives a five-star.
test('普通常驻指定角色概率与正向逐抽转移一致', () => {
  function forward(draws, misses, size) {
    let mass = new Float64Array(160);
    mass[misses] = 1;
    let success = 0;
    for (let i = 0; i < draws; i++) {
      const next = new Float64Array(160);
      for (let r = 0; r < 160; r++) {
        if (!mass[r]) continue;
        const five = r === 159 ? 1 : 0.02;
        success += (mass[r] * five) / size;
        next[0] += mass[r] * five * (1 - 1 / size);
        if (r < 159) next[r + 1] += mass[r] * (1 - five);
      }
      mass = next;
    }
    return success;
  }
  for (const size of [1, 2, 7])
    for (const misses of [0, 100, 158, 159])
      for (const tickets of [0, 1, 2, 60, 200]) {
        const r = run({
          scenario: 'both',
          currentKind: 'permanent',
          regularRoster: size,
          regularMisses: misses,
          currentOnly: tickets,
          budget: 0,
        });
        close(r.currentProb, forward(tickets, misses, size));
      }
});

test('补满 120 抽与推荐方案的取舍门槛', () => {
  const r = run({
    scenario: 'owned',
    wantExtra: true,
    currentProgress: 119,
    sharedMisses: 119,
    budget: 40,
    currentOnly: 1,
  });
  const { prob: after, threshold } = r.fixedPlan;
  close(after + threshold * 1, r.prob + threshold * r.currentProb);
  assert.ok(r.proof.some((step) => step.title === '比较推荐方案和补满 120 抽'));
});

test('输入超出范围时报错，而不是改用其他数值', () => {
  assert.throws(() => run({ budget: 2001 }), RangeError);
  assert.throws(() => run({ sharedMisses: 160 }), RangeError);
  assert.throws(() => run({ budget: 1.5 }), RangeError);
  assert.throws(() => run({ budget: '' }), RangeError);
  assert.throws(() => run({ scenario: 'both', currentKind: 'other' }), RangeError);
  // Inputs hidden by fields() are ignored.
  assert.doesNotThrow(() => run({ scenario: 'skip', regularRoster: -5 }));
});
