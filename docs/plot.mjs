import { formatChance } from './shared.mjs';

const ns = 'http://www.w3.org/2000/svg';
function svgNode(type, attrs = {}, content) {
  const n = document.createElementNS(ns, type);
  for (const [name, value] of Object.entries(attrs)) n.setAttribute(name, value);
  if (content !== undefined) n.textContent = content;
  return n;
}

// Ring gauge: the full arc is the best next-banner chance, the inner part the
// chance after stopping now, so the visible accent segment is the gain.
export function drawGauge(el, result) {
  const arc = (p) => (100 * Math.min(1, Math.max(0, p))).toFixed(3) + ' 100';
  const svg = svgNode('svg', { viewBox: '0 0 120 120', class: 'gauge-svg' });
  const ring = (cls, p) =>
    svg.appendChild(
      svgNode('circle', {
        cx: 60,
        cy: 60,
        r: 50,
        pathLength: 100,
        class: cls,
        transform: 'rotate(-90 60 60)',
        'stroke-dasharray': p === undefined ? '' : arc(p),
      }),
    );
  ring('gauge-track');
  ring('gauge-best', result.certain ? 1 : result.prob);
  ring('gauge-stop', result.stopCertain ? 1 : result.stopProb);
  el.replaceChildren(svg);
}

export function drawPlot(el, readout, result) {
  const { markerX, guarantee } = result;
  const points = result.points.filter((p) => p.x <= guarantee);
  const end = Math.max(1, guarantee);
  // Match the drawing width to the container so labels stay legible on phones.
  const width = Math.round(Math.max(360, Math.min(680, el.clientWidth || 680)));
  const height = width < 520 ? 220 : 236;
  const left = 46,
    right = 18,
    top = 26,
    bottom = 30;
  const base = height - bottom;
  const x = (v) => left + ((width - left - right) * v) / end;
  const y = (v) => base - (base - top) * v;
  const r3 = (v) => Number(v.toFixed(3));
  const path = points.map((p, i) => (i ? 'L' : 'M') + r3(x(p.x)) + ',' + r3(y(p.y))).join(' ');
  const svg = svgNode('svg', {
    viewBox: '0 0 ' + width + ' ' + height,
    class: 'plot',
    role: 'img',
    tabindex: '0',
    'aria-label':
      '下期累计获得概率曲线。现在停手时，' +
      markerX +
      ' 抽对应 ' +
      formatChance(result.stopProb, result.stopCertain) +
      '。可用左右方向键查看其他抽数。',
  });
  const add = (name, attrs, content) => svg.appendChild(svgNode(name, attrs, content));

  const defs = add('defs');
  const gradient = svgNode('linearGradient', { id: 'curve-fill', x1: 0, x2: 0, y1: 0, y2: 1 });
  gradient.append(
    svgNode('stop', { offset: '0', class: 'fill-top' }),
    svgNode('stop', { offset: '1', class: 'fill-bottom' }),
  );
  defs.append(gradient);

  for (const value of [0, 0.25, 0.5, 0.75, 1]) {
    add('line', { x1: left, x2: width - right, y1: y(value), y2: y(value), class: value === 0 ? 'baseline' : 'grid' });
    add('text', { x: left - 9, y: y(value) + 4, 'text-anchor': 'end', class: 'axis' }, value * 100 + '%');
  }
  const desired = end / 5;
  const step = [1, 2, 5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 100].find((n) => n >= desired) || 100;
  const ticks = [];
  for (let n = 0; n < end; n += step) if (n === 0 || end - n > step * 0.4) ticks.push(n);
  ticks.push(end);
  for (const n of ticks) add('text', { x: x(n), y: base + 21, 'text-anchor': 'middle', class: 'axis' }, n);

  add('path', { d: path + ' L' + x(end) + ',' + base + ' L' + left + ',' + base + ' Z', class: 'area' });
  add('path', { d: path, class: 'curve' });
  const last = points.at(-1);
  if (last && last.y === 1) {
    add('circle', { cx: x(last.x), cy: y(1), r: 3.4, class: 'end-dot' });
    add(
      'text',
      { x: x(last.x) - 7, y: y(1) - 9, 'text-anchor': 'end', class: 'end-label' },
      '第 ' + last.x + ' 抽必得',
    );
  }

  const guide = add('line', { class: 'guide' });
  const dot = add('circle', { r: 5.5, class: 'marker' });
  const bubble = add('g', { class: 'bubble' });
  const bubbleBox = bubble.appendChild(svgNode('rect', { rx: 6, height: 22 }));
  const bubbleText = bubble.appendChild(svgNode('text', { 'text-anchor': 'middle' }));

  const marker = Math.min(end, markerX);
  const values = new Map(points.map((p) => [p.x, p.y]));
  let shown = marker;
  function show(n, reference) {
    const p = values.get(n);
    if (p === undefined) return;
    shown = n;
    const label = formatChance(p, n >= guarantee);
    guide.setAttribute('x1', x(n));
    guide.setAttribute('x2', x(n));
    guide.setAttribute('y1', base);
    guide.setAttribute('y2', y(p));
    dot.setAttribute('cx', x(n));
    dot.setAttribute('cy', y(p));
    dot.classList.toggle('reference', reference);
    const text = n + ' 抽 · ' + label;
    const w = 14 + text.length * 7.2;
    const bx = Math.min(width - right - w, Math.max(left, x(n) - w / 2));
    const by = Math.max(2, y(p) - 34);
    bubbleBox.setAttribute('x', bx);
    bubbleBox.setAttribute('y', by);
    bubbleBox.setAttribute('width', w);
    bubbleText.setAttribute('x', bx + w / 2);
    bubbleText.setAttribute('y', by + 15);
    bubbleText.textContent = text;
    readout.textContent = (reference ? '当前预算 ' + markerX : '查看 ' + n) + ' 抽 · ' + label;
  }
  show(marker, true);
  svg.addEventListener('pointermove', (event) => {
    const ctm = svg.getScreenCTM();
    if (!ctm) return;
    const pt = new DOMPoint(event.clientX, event.clientY).matrixTransform(ctm.inverse());
    show(Math.min(end, Math.max(0, Math.round((end * (pt.x - left)) / (width - left - right)))), false);
  });
  svg.addEventListener('pointerleave', () => show(marker, true));
  svg.addEventListener('blur', () => show(marker, true));
  svg.addEventListener('keydown', (event) => {
    const moves = { ArrowLeft: -1, ArrowRight: 1, PageDown: -10, PageUp: 10 };
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      show(event.key === 'Home' ? 0 : end, false);
    } else if (moves[event.key]) {
      event.preventDefault();
      show(Math.min(end, Math.max(0, shown + moves[event.key])), false);
    }
  });
  el.replaceChildren(svg);
}
