// Helpers shared by the three game models and the page.

// The three budget inputs exist for every game. Each model validates them
// together with the fields returned by its own fields() function.
export const commonFields = [
  { key: 'budget', type: 'number', min: 0, max: 2000, label: '目前可分配的通用抽数' },
  { key: 'currentOnly', type: 'number', min: 0, max: 2000, label: '本期专用抽数', hint: '只能用于本期的券。' },
  {
    key: 'future',
    type: 'number',
    min: 0,
    max: 2000,
    label: '下期确定抽数',
    hint: '只供下期的券或确定收入。每份资源只填一次。',
  },
];

export const scenarioKeys = ['skip', 'owned', 'both'];

// A RangeError that also names the offending field, so the page can mark it.
export class InputError extends RangeError {
  constructor(message, field) {
    super(message);
    this.name = 'InputError';
    this.field = field;
  }
}

// fields() is the single description of which inputs are active and their
// ranges. Inactive inputs are ignored; active ones must be exact.
export function validate(state, specs) {
  if (!scenarioKeys.includes(state.scenario)) {
    throw new InputError('请选择有效的抽卡情形。', 'scenario');
  }
  for (const f of [...commonFields, ...specs]) {
    const v = state[f.key];
    if (f.type === 'number') {
      if (!Number.isSafeInteger(v) || v < f.min || v > f.max) {
        throw new InputError('“' + f.label + '”需要填写 ' + f.min + ' 至 ' + f.max + ' 的整数。', f.key);
      }
    } else if (f.type === 'select') {
      if (!f.options.some((o) => o.value === v)) {
        throw new InputError('请为“' + f.label + '”选择列表中的一项。', f.key);
      }
    } else if (f.type === 'checkbox' && typeof v !== 'boolean') {
      throw new InputError('“' + f.label + '”只能勾选或不勾选。', f.key);
    }
  }
}

// Only the rules can declare a guarantee. A probability that merely rounds to
// one is shown as ">99.99%", and an exact zero means the goal is impossible.
export function formatChance(p, certain = false) {
  if (certain) return '100%';
  if (!(p >= 0 && p <= 1)) throw new RangeError('概率应在 0 至 1 之间：' + p);
  if (p === 0) return '0%';
  if (p < 0.00005) return '<0.01%';
  if (p >= 0.99995) return '>99.99%';
  return (p * 100).toFixed(2) + '%';
}
