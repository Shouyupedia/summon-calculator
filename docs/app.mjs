import * as stella from './models/stella.mjs';
import * as ark from './models/ark.mjs';
import * as endfield from './models/endfield.mjs';
import { commonFields, formatChance } from './shared.mjs';
import { drawGauge, drawPlot } from './plot.mjs';

// Game icons are hot-linked from each publisher's official App Store listing.
// The local glyph is the fallback when the image cannot load (e.g. offline).
const appIcon = (path) => 'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/' + path + '/128x128bb.png';
const games = {
  stella: {
    title: '星塔旅人',
    glyph: 'star',
    model: stella,
    publisher: 'Shanghai Roaming Star Co., Ltd.',
    store: 'https://apps.apple.com/cn/app/id6738384520',
    icon: appIcon('91/75/7f/91757f0b-5cca-6460-8f0b-e12a44fc5f4f/AppIcon-0-0-1x_U007emarketing-0-8-0-85-220.png'),
  },
  ark: {
    title: '明日方舟',
    glyph: 'tower',
    model: ark,
    publisher: 'Shanghai Hypergryph Network Technology Co., Ltd.',
    store: 'https://apps.apple.com/cn/app/id1454663939',
    icon: appIcon('c7/05/61/c705618e-f3b5-ccfc-9373-80d2bdf9a48b/AppIcon-0-0-1x_U007emarketing-0-8-0-85-220.png'),
  },
  endfield: {
    title: '明日方舟：终末地',
    glyph: 'hex',
    model: endfield,
    publisher: 'Shanghai Hypergryph Talos Network Technology Co., Ltd.',
    store: 'https://apps.apple.com/cn/app/id6753859465',
    icon: appIcon('27/37/a1/2737a1b0-5428-64a6-0c4e-6fb34fc02e05/AppIcon-0-0-1x_U007emarketing-0-8-0-85-220.png'),
  },
};
// [state key, option label, short state, option description]
const scenarios = [
  ['skip', '本期吸引力一般', '下期首份优先', '只求下期角色到手'],
  ['owned', '本期限定已到手', '已有本期角色', '还可争取重复或兑换'],
  ['both', '本期常驻也想要', '两期角色都想要', '下期优先，兼顾本期'],
];
const summary = {
  stella: [
    '本期通用抽数保留给下期。限时池专券也要看共享的 160 抽进度，临近下期必得时可以停用。',
    '检查本期角色是从卡池抽出，还是从 120 抽奖励领取。只有实际抽出当期五星才会清零共享进度。',
    '普通常驻池与下期分别计数。常驻角色的限时概率提升池会与下期共享 160 抽进度。两者的通用抽数上限可能不同。',
  ],
  ark: [
    '下期是常规限定时，从零计算。下期是活动单人标准池时，可继承标准寻访的六星进度，任何一名六星都会清零该进度。',
    '本期已有新限定时，只有额外角色或契约兑换才会提供第二个目标。本期限定池的进度与契约都不会转到下期。',
    '常驻标准寻访与下期标准池共享六星进度。目标正在商店上架时，足额凭证还可以单独兑换。',
  ],
  endfield: [
    '相邻特许池要把本期累计 60 次所得的下期十张券计入。最高概率有时要求先抽一次，再根据是否出现六星决定。',
    '普通寻访获得主推与加急获得主推会留下不同的保底状态。所得情报书只计一次，本期剩余专券可逐张决定。',
    '基础池有独立的六星进度和一次 300 抽自选。基础券可用于常驻目标，通用抽数按下期首份的目标分配。',
  ],
};
const paths = {
  star: 'M12 2 14.5 9.5 22 12 14.5 14.5 12 22 9.5 14.5 2 12 9.5 9.5Z M5 4.5 6 5.5 M18 18.5 19 19.5',
  tower: 'M4 21h16 M6 21l1.4-7H9V9h2V4l1-2 1 2v5h2v5h1.6L18 21 M10.5 21v-3h3v3',
  hex: 'M12 2 21 7.1v9.8L12 22l-9-5.1V7.1Z M3.5 7.5 12 13l8.5-5.5 M12 13v9 M8 9.5l4-2.4 4 2.4',
  sliders: 'M4 6h4m4 0h8 M4 12h10m4 0h2 M4 18h2m4 0h10 M8 4v4 M14 10v4 M6 16v4',
  reset: 'M4 10a8 8 0 1 1 2 7 M4 4v6h6',
  chevron: 'm5 9 7 6 7-6',
  compass: 'M12 2a10 10 0 1 0 .01 0 M15.7 8.3l-2.4 5-5 2.4 2.4-5Z',
  math: 'M3 17 6.5 20 12 5h9 M13.5 16l5.5-5.5 M13.5 10.5l5.5 5.5',
  book: 'M3 5c3.5-1.4 6.5-.9 9 1.3C14.5 4.1 17.5 3.6 21 5v14c-3.5-1.2-6.5-.7-9 1.2C9.5 18.3 6.5 17.8 3 19Z M12 6.3v13.5',
  alert: 'M12 3 22 20H2Z M12 10v4.5 M12 17.2v.1',
};

const $ = (id) => document.getElementById(id);
function element(name, className, content) {
  const el = document.createElement(name);
  if (className) el.className = className;
  if (content !== undefined) el.textContent = content;
  return el;
}
function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const attrs = {
    viewBox: '0 0 24 24',
    class: 'icon',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 1.6,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}
document.querySelectorAll('[data-icon]').forEach((n) => n.append(icon(n.dataset.icon)));

function gameIcon(key) {
  const img = element('img', 'game-icon');
  Object.assign(img, { src: games[key].icon, alt: '', width: 64, height: 64, decoding: 'async' });
  img.referrerPolicy = 'no-referrer';
  img.addEventListener('error', () => {
    const glyph = icon(games[key].glyph);
    glyph.classList.add('game-icon', 'fallback');
    img.replaceWith(glyph);
  });
  return img;
}
// The icon credit is listed with each game's rule sources.
const iconSource = (key) => ({
  author: games[key].publisher,
  title: games[key].title,
  site: 'App Store',
  url: games[key].store,
  note: '页面中的游戏图标引自该页面的官方应用图标。',
});

const initial = (key) => ({ ...games[key].model.defaults });
const memory = Object.fromEntries(Object.keys(games).map((k) => [k, initial(k)]));
function urlGame() {
  const k = new URL(location.href).searchParams.get('game');
  return Object.hasOwn(games, k) ? k : 'stella';
}
let active = urlGame();
const state = () => memory[active];
const model = () => games[active].model;
// The budget has its own stepper; the other two common inputs sit side by side.
const ticketFields = commonFields.filter((f) => f.key !== 'budget');

// Heavy inputs (thousands of expiring tickets) take ~0.1 s, so typing and
// dragging only recompute after a short pause. Clicks render at once.
let pending = 0;
function scheduleResult(delay = 120) {
  clearTimeout(pending);
  pending = setTimeout(renderResult, delay);
}

function selectGame(key, updateHistory) {
  active = key;
  document.documentElement.dataset.game = key;
  if (updateHistory && /^https?:$/.test(location.protocol)) {
    const url = new URL(location.href);
    url.searchParams.set('game', key);
    try {
      history.pushState(null, '', url);
    } catch {
      /* A sandboxed preview can still switch tabs. */
    }
  }
  const tab = $('tab-' + key);
  for (const t of $('game-tabs').children) {
    t.setAttribute('aria-selected', String(t === tab));
    t.tabIndex = t === tab ? 0 : -1;
  }
  $('game-panel').setAttribute('aria-labelledby', tab.id);
  $('budget').value = state().budget;
  document.querySelectorAll('input[name=scenario]').forEach((n) => (n.checked = n.value === state().scenario));
  $('source-list').replaceChildren(...[...model().sources, iconSource(key)].map(sourceEntry));
  $('game-badge').replaceChildren(gameIcon(key), element('span', '', games[key].title));
  renderControls();
  clearTimeout(pending);
  renderResult();
}

for (const [key, game] of Object.entries(games)) {
  const tab = element('button', 'tab');
  tab.id = 'tab-' + key;
  tab.type = 'button';
  tab.dataset.game = key;
  tab.setAttribute('role', 'tab');
  tab.setAttribute('aria-controls', 'game-panel');
  tab.append(gameIcon(key), element('span', '', game.title));
  tab.addEventListener('click', () => {
    if (active !== key) selectGame(key, true);
  });
  tab.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const keys = Object.keys(games);
    const i = keys.indexOf(key);
    const to =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? keys.length - 1
          : (i + (e.key === 'ArrowLeft' ? -1 : 1) + keys.length) % keys.length;
    e.preventDefault();
    selectGame(keys[to], true);
    $('tab-' + keys[to]).focus();
  });
  $('game-tabs').append(tab);
}

for (const [id, label, , description] of scenarios) {
  const wrapper = element('label', 'scenario-option');
  const input = element('input');
  Object.assign(input, { name: 'scenario', type: 'radio', value: id });
  input.addEventListener('change', () => {
    state().scenario = id;
    renderControls();
    clearTimeout(pending);
    renderResult();
  });
  const text = element('span', 'scenario-text');
  text.append(element('span', 'scenario-title', label), element('small', '', description));
  wrapper.append(input, text);
  $('scenarios').append(wrapper);
}

const controlId = (key) => (key === 'budget' ? 'budget' : 'field-' + key);

function field(spec) {
  const val = state()[spec.key];
  const id = controlId(spec.key);
  const wrap = element('div', 'field' + (spec.type === 'checkbox' ? ' check' : ''));
  wrap.dataset.field = spec.key;
  const label = element('label', '', spec.label);
  label.htmlFor = id;
  const control = element(spec.type === 'select' ? 'select' : 'input');
  control.id = id;
  if (spec.type === 'select') {
    for (const opt of spec.options) {
      const option = element('option', '', opt.label);
      option.value = opt.value;
      control.append(option);
    }
    control.value = val;
    if (!control.value && spec.options.length) {
      control.value = spec.options[0].value;
      state()[spec.key] = control.value;
    }
  } else if (spec.type === 'checkbox') {
    control.type = 'checkbox';
    control.checked = Boolean(val);
  } else {
    control.type = 'number';
    control.inputMode = 'numeric';
    control.step = '1';
    control.min = spec.min ?? 0;
    control.max = spec.max ?? 2000;
    control.value = val ?? 0;
  }
  if (spec.type === 'checkbox') {
    label.prepend(control);
    wrap.append(label);
  } else wrap.append(label, control);
  if (spec.hint) {
    const hint = element('small', '', spec.hint);
    hint.id = id + '-hint';
    wrap.append(hint);
    control.setAttribute('aria-describedby', hint.id);
  }
  control.addEventListener(spec.type === 'number' ? 'input' : 'change', () => {
    state()[spec.key] =
      spec.type === 'checkbox'
        ? control.checked
        : spec.type === 'select'
          ? control.value
          : control.value === ''
            ? ''
            : Number(control.value);
    renderControls();
    if (spec.type === 'number') scheduleResult();
    else {
      clearTimeout(pending);
      renderResult();
    }
  });
  return wrap;
}

// Preserve the focused number input while a keystroke changes dependent fields.
function reconcile(container, specs) {
  const existing = new Map([...container.children].map((n) => [n.dataset.field, n]));
  const desired = new Set(specs.map((s) => s.key));
  for (const [k, n] of existing) if (!desired.has(k)) n.remove();
  specs.forEach((spec, index) => {
    let node = existing.get(spec.key);
    const signature = JSON.stringify(spec);
    if (!node || node.dataset.spec !== signature) {
      const replace = field(spec);
      replace.dataset.spec = signature;
      if (node?.isConnected) node.replaceWith(replace);
      node = replace;
    } else {
      const control = node.querySelector('input,select');
      if (control.type === 'checkbox') control.checked = Boolean(state()[spec.key]);
      else if (control !== document.activeElement) control.value = state()[spec.key] ?? 0;
    }
    if (container.children[index] !== node) container.insertBefore(node, container.children[index] || null);
  });
}
function renderControls() {
  reconcile($('ticket-fields'), ticketFields);
  reconcile($('game-fields'), model().fields(state()));
}

function sourceEntry(s) {
  const li = element('li');
  if (s.author) li.append(s.author + '. ');
  li.append('“' + s.title + '.” ', element('i', '', s.site), ', ' + (s.date ? s.date + ', ' : ''));
  const link = element('a', '', s.url.replace(/^https?:\/\//, ''));
  link.href = s.url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  li.append(link, '. Accessed 4 Dec. 2026.');
  if (s.note) li.append(' ', element('span', 'source-note', s.note));
  return li;
}
function showProof(result) {
  const entries = result.proof.map((p, index) => {
    const wrap = element('article', 'proof-step');
    const ordinal = element('span', 'step-index', String(index + 1));
    ordinal.setAttribute('aria-hidden', 'true');
    const article = element('div', 'step-body');
    article.append(element('h3', '', p.title));
    for (const line of p.paragraphs) article.append(element('p', '', line));
    if (p.formula) article.append(element('pre', 'formula', p.formula));
    wrap.append(ordinal, article);
    return wrap;
  });
  $('proof-list').replaceChildren(...entries);
  const notes = (result.notes || []).map((t) => element('p', '', t));
  $('notes').className = notes.length ? 'notes' : '';
  $('notes').replaceChildren(...notes);
}
function renderSummary() {
  const body = $('summary-body');
  body.replaceChildren();
  scenarios.forEach(([id, name], i) => {
    const tr = element('tr', id === state().scenario ? 'selected-row' : '');
    const th = element('th', '', name);
    th.scope = 'row';
    tr.append(th, element('td', '', summary[active][i]));
    body.append(tr);
  });
}
function rangeView() {
  const n = Number(state().budget) || 0;
  const max = Math.min(2000, Math.max(300, Math.ceil(n / 100) * 100));
  $('budget-range').max = max;
  $('budget-range').value = n;
  $('budget-range').style.setProperty('--range', 100 * Math.min(1, Math.max(0, n / max)) + '%');
  $('range-mid').textContent = String(max / 2);
  $('range-end').textContent = String(max);
  $('minus').disabled = n <= 0;
  $('plus').disabled = n >= 2000;
}
function markInvalid(key) {
  for (const n of document.querySelectorAll('#calculator [aria-invalid]')) n.removeAttribute('aria-invalid');
  const control = key && $(controlId(key));
  if (control) control.setAttribute('aria-invalid', 'true');
}
function errorView(message, key) {
  markInvalid(key);
  const box = $('input-error');
  box.replaceChildren(icon('alert'), element('p', '', message));
  box.hidden = false;
  $('valid-results').hidden = true;
  $('proof-list').replaceChildren();
  $('notes').replaceChildren();
  $('notes').className = '';
  $('proof-intro').textContent = '输入符合范围后，这里会展示对应推导。';
  $('dock-prob').textContent = '—';
  $('dock-title').textContent = '请检查输入';
}
function gainText(r) {
  if (r.certain && !r.stopCertain) return '升至必得';
  const pp = (r.prob - r.stopProb) * 100;
  if (!(pp > 0)) return '持平';
  return pp < 0.005 ? '不足 0.01 个百分点' : '+' + pp.toFixed(2) + ' 个百分点';
}
function renderResult() {
  rangeView();
  renderSummary();
  let r;
  try {
    r = model().calculate(state());
  } catch (e) {
    if (e instanceof RangeError) errorView(e.message, e.field);
    else {
      console.error(e);
      errorView('当前输入无法计算。请重新核对卡池进度。');
    }
    return;
  }
  markInvalid(null);
  $('input-error').hidden = true;
  $('valid-results').hidden = false;
  $('game-state').textContent = scenarios.find((s) => s[0] === state().scenario)[2];
  $('rec-title').textContent = r.adviceTitle;
  $('rec-copy').textContent = r.advice;
  const best = formatChance(r.prob, r.certain);
  $('main-prob').textContent = best;
  $('stop-prob').textContent = formatChance(r.stopProb, r.stopCertain);
  $('gain').textContent = gainText(r);
  $('guarantee').textContent = r.guarantee + ' 抽';
  $('dock-prob').textContent = best;
  $('dock-title').textContent = r.adviceTitle;
  drawGauge($('gauge'), r);
  $('proof-intro').textContent = games[active].title + ' · 以当前输入计算。每次出现不同结果后，都可以更新进度重算。';
  drawPlot($('chart'), $('chart-readout'), r);
  $('metrics').replaceChildren(
    ...r.metrics.map((m) => {
      const card = element('div', 'metric');
      card.append(element('span', '', m.label), element('strong', '', m.value));
      if (m.note) card.append(element('p', '', m.note));
      return card;
    }),
  );
  showProof(r);
}

function setBudget(n, immediate) {
  state().budget = n;
  $('budget').value = n;
  rangeView();
  if (immediate) {
    clearTimeout(pending);
    renderResult();
  } else scheduleResult();
}
$('budget').addEventListener('input', (e) => {
  state().budget = e.target.value === '' ? '' : Number(e.target.value);
  rangeView();
  scheduleResult();
});
$('budget-range').addEventListener('input', (e) => setBudget(Number(e.target.value), false));
$('minus').addEventListener('click', () => setBudget(Math.max(0, (Number(state().budget) || 0) - 1), true));
$('plus').addEventListener('click', () => setBudget(Math.min(2000, (Number(state().budget) || 0) + 1), true));
$('reset').addEventListener('click', () => {
  memory[active] = initial(active);
  selectGame(active, false);
});
addEventListener('popstate', () => selectGame(urlGame(), false));

function navState() {
  const activeHash = location.hash || '#calculator';
  document.querySelectorAll('.page-nav a').forEach((a) => {
    if (a.hash === activeHash) a.setAttribute('aria-current', 'location');
    else a.removeAttribute('aria-current');
  });
}
addEventListener('hashchange', navState);
// On narrow screens the result sits below the form; a small dock shows the
// headline number until the result itself scrolls into view.
if ('IntersectionObserver' in window) {
  new IntersectionObserver(([entry]) => $('dock').classList.toggle('away', entry.isIntersecting), {
    rootMargin: '0px 0px -30% 0px',
  }).observe($('results-column'));
}
if (matchMedia('(max-width:710px)').matches) $('extra-controls').open = false;
selectGame(active, false);
navState();
