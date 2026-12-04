import test from 'node:test';
import assert from 'node:assert/strict';
import { formatChance, validate, InputError } from '../docs/shared.mjs';
import * as stella from '../docs/models/stella.mjs';
import * as ark from '../docs/models/ark.mjs';
import * as endfield from '../docs/models/endfield.mjs';

test('only a rule-backed guarantee prints 100%', () => {
  assert.equal(formatChance(1, true), '100%');
  assert.equal(formatChance(1), '>99.99%');
  assert.equal(formatChance(0.99995), '>99.99%');
  assert.equal(formatChance(0.99994), '99.99%');
  assert.equal(formatChance(0.3697841), '36.98%');
  assert.equal(formatChance(0.00004), '<0.01%');
  assert.equal(formatChance(0), '0%');
  assert.throws(() => formatChance(NaN), RangeError);
  assert.throws(() => formatChance(1.2), RangeError);
});

test('validation names the field it rejects', () => {
  const error = (() => {
    try {
      validate({ scenario: 'skip', budget: 0, currentOnly: 0, future: 2001 }, []);
    } catch (e) {
      return e;
    }
  })();
  assert.ok(error instanceof InputError && error instanceof RangeError);
  assert.equal(error.field, 'future');
});

// Random states built from each model's own fields(): every in-range state
// computes, and pushing any active number one step outside its range fails.
test('fields() and calculate() agree on every model', () => {
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pick = (spec) => {
    if (spec.type === 'select') return spec.options[Math.floor(random() * spec.options.length)].value;
    if (spec.type === 'checkbox') return random() < 0.5;
    // Keep the budgets small so the fuzz stays fast; edges are tested elsewhere.
    const max = ['budget', 'currentOnly', 'future'].includes(spec.key) ? Math.min(spec.max, 40) : spec.max;
    return spec.min + Math.floor(random() * (max - spec.min + 1));
  };
  for (const model of [stella, ark, endfield]) {
    for (let trial = 0; trial < 60; trial++) {
      const state = { ...model.defaults, scenario: ['skip', 'owned', 'both'][trial % 3] };
      // Fields depend on earlier answers. Choose each select and checkbox once,
      // then keep re-drawing numbers until every visible one is in range.
      const chosen = new Set();
      for (let pass = 0; pass < 8; pass++) {
        for (const spec of [
          { key: 'budget', type: 'number', min: 0, max: 40 },
          { key: 'currentOnly', type: 'number', min: 0, max: 40 },
          { key: 'future', type: 'number', min: 0, max: 40 },
          ...model.fields(state),
        ]) {
          const v = state[spec.key];
          const settled =
            spec.type === 'number'
              ? Number.isInteger(v) && v >= spec.min && v <= spec.max && pass > 0
              : chosen.has(spec.key);
          if (!settled) state[spec.key] = pick(spec);
          chosen.add(spec.key);
        }
      }
      if (model === ark && state.contracts > state.currentCount) state.contracts = state.currentCount;
      let result;
      try {
        result = model.calculate(state);
      } catch (e) {
        assert.fail('rejected an in-range state: ' + JSON.stringify(state) + ' — ' + e.message);
      }
      assert.ok(result.prob >= 0 && result.prob <= 1 && result.prob + 1e-12 >= result.stopProb);
      for (const spec of model.fields(state).filter((f) => f.type === 'number')) {
        for (const bad of [spec.min - 1, spec.max + 1, spec.min + 0.5]) {
          assert.throws(() => model.calculate({ ...state, [spec.key]: bad }), RangeError, spec.key + ' = ' + bad);
        }
      }
    }
  }
});
