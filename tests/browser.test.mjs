// End-to-end checks of docs/app.mjs in a real headless Chromium, driven over
// the DevTools protocol with Node's built-in WebSocket (no dependencies).
// Set CHROME_BIN to choose a browser; the test is skipped when none is found.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createPreview } from '../scripts/serve.mjs';
import { standalone } from '../scripts/standalone.mjs';

async function findChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ];
  const cache = join(homedir(), '.cache', 'ms-playwright');
  for (const dir of existsSync(cache) ? await readdir(cache) : []) {
    if (dir.startsWith('chromium-')) candidates.push(join(cache, dir, 'chrome-linux64', 'chrome'));
  }
  return candidates.find((p) => p && existsSync(p));
}
const chrome = await findChrome();

async function launch() {
  const profile = await mkdtemp(join(tmpdir(), 'summon-atlas-chrome-'));
  const child = spawn(
    chrome,
    [
      '--headless',
      '--disable-gpu',
      '--no-first-run',
      '--remote-debugging-port=0',
      '--user-data-dir=' + profile,
      '--window-size=1280,1600',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  let port;
  for (let i = 0; i < 100 && !port; i++) {
    await new Promise((r) => setTimeout(r, 100));
    port = await readFile(join(profile, 'DevToolsActivePort'), 'utf8').then(
      (t) => t.split('\n')[0],
      () => null,
    );
  }
  if (!port) throw new Error('Chromium did not start');
  return {
    port,
    async close() {
      child.kill();
      await new Promise((r) => child.once('exit', r));
      // Helper processes may still be flushing the profile for a moment.
      await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }).catch(() => {});
    },
  };
}

async function openPage(port, url) {
  const target = await (
    await fetch('http://127.0.0.1:' + port + '/json/new?' + encodeURI(url), { method: 'PUT' })
  ).json();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  let id = 0;
  const waiting = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    waiting.get(message.id)?.(message);
    waiting.delete(message.id);
  };
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      waiting.set(++id, resolve);
      socket.send(JSON.stringify({ id, method, params }));
    });
  async function evaluate(expression) {
    const { result } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || 'evaluation failed');
    return result.result.value;
  }
  // Poll until a page expression is truthy, then return its value.
  async function until(expression, timeout = 5000) {
    const end = Date.now() + timeout;
    for (;;) {
      const value = await evaluate(expression).catch(() => null);
      if (value) return value;
      if (Date.now() > end) throw new Error('Timed out waiting for: ' + expression);
      await new Promise((r) => setTimeout(r, 50));
    }
  }
  return { evaluate, until, close: () => socket.close() };
}

const text = (id) => `document.getElementById(${JSON.stringify(id)})?.textContent`;
const type = (id, value) => `(() => { const n = document.getElementById(${JSON.stringify(id)});
  n.focus(); n.value = ${JSON.stringify(String(value))}; n.dispatchEvent(new Event('input', {bubbles: true})); })()`;
const choose = (id, value) => `(() => { const n = document.getElementById(${JSON.stringify(id)});
  n.value = ${JSON.stringify(String(value))}; n.dispatchEvent(new Event('change', {bubbles: true})); })()`;

test(
  'the page computes, validates, switches games and works offline',
  { skip: !chrome && 'no Chromium found' },
  async () => {
    const server = createPreview().listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    const browser = await launch();
    try {
      const page = await openPage(browser.port, 'http://127.0.0.1:' + server.address().port + '/?game=endfield');
      // The worked example from the derivation: 60 universal + 5 next-only.
      assert.equal(await page.until(`${text('main-prob')} === '36.98%' && ${text('main-prob')}`), '36.98%');
      assert.equal(await page.evaluate(text('stop-prob')), '25.96%');
      assert.equal(await page.evaluate(text('gain')), '+11.02 个百分点');
      assert.ok(await page.evaluate(`document.querySelector('#chart svg.plot') !== null`));

      // An out-of-range value marks its own field and hides the results.
      await page.evaluate(type('field-future', 2001));
      await page.until(`!document.getElementById('input-error').hidden`);
      assert.match(await page.evaluate(text('input-error')), /下期确定抽数.*0 至 2000/);
      assert.equal(await page.evaluate(`document.getElementById('field-future').getAttribute('aria-invalid')`), 'true');
      assert.ok(await page.evaluate(`document.getElementById('valid-results').hidden`));
      await page.evaluate(type('field-future', 5));
      await page.until(`document.getElementById('input-error').hidden`);
      assert.equal(await page.evaluate(`document.getElementById('field-future').hasAttribute('aria-invalid')`), false);

      // Typing is debounced: several keystrokes lead to the final value's result.
      for (const v of [1, 12, 120]) await page.evaluate(type('budget', v));
      await page.until(`${text('main-prob')} === '100%'`);
      assert.equal(await page.evaluate(text('stop-prob')), '100%');

      // Switching games updates the URL, fields and accent theme.
      await page.evaluate(`document.getElementById('tab-ark').click()`);
      await page.until(`location.search === '?game=ark' && document.getElementById('field-nextPool')`);
      assert.equal(await page.evaluate(`document.documentElement.dataset.game`), 'ark');
      await page.evaluate(`document.querySelector('input[name=scenario][value=both]').click()`);
      const pools = await page.until(
        `[...(document.getElementById('field-currentPool')?.options || [])].map(o => o.value).join()`,
      );
      assert.equal(pools, 'double,single');
      // A dual-banner target shows its expected remaining draws, and a
      // recorded first selection overrides the single-banner inference.
      await page.until(`${text('metrics')}.includes('119.67')`);
      await page.evaluate(type('field-currentCount', 151));
      await page.until(`${text('metrics')}.includes('103.23')`);
      await page.evaluate(choose('field-firstSelection', 'pending'));
      await page.until(`${text('metrics')}.includes('34.59')`);

      // Every tab shows its own official App Store icon and falls back to the
      // local glyph when the image cannot load.
      const icons = await page.evaluate(
        `[...document.querySelectorAll('#game-tabs img.game-icon')].map(i => i.getAttribute('src'))`,
      );
      assert.equal(icons.length, 3);
      assert.equal(new Set(icons).size, 3);
      assert.ok(icons.every((src) => src.startsWith('https://is1-ssl.mzstatic.com/')));
      assert.equal(await page.evaluate(`document.querySelector('#game-badge img').getAttribute('src')`), icons[1]);
      await page.evaluate(`document.querySelector('#tab-stella img.game-icon').dispatchEvent(new Event('error'))`);
      assert.ok(await page.evaluate(`document.querySelector('#tab-stella svg.game-icon.fallback') !== null`));

      // Each game keeps its own inputs.
      await page.evaluate(`document.getElementById('tab-endfield').click()`);
      await page.until(`document.getElementById('budget').value === '120'`);
      await page.evaluate(type('budget', 1));
      await page.evaluate(type('field-future', 0));
      await page.evaluate(type('field-pity', 79));
      await page.until(`${text('metrics')}.includes('50.00%')`);
      page.close();

      const offline = await standalone(await mkdtemp(join(tmpdir(), 'summon-atlas-')));
      const file = await openPage(browser.port, pathToFileURL(offline).href + '?game=stella');
      assert.match(await file.until(`/%$/.test(${text('main-prob')}) && ${text('main-prob')}`), /%$/);
      assert.equal(await file.evaluate(`document.querySelectorAll('#game-tabs .tab').length`), 3);
      await file.evaluate(type('budget', 1));
      await file.until(`${text('metrics')}.includes('1.00%')`);
      file.close();
    } finally {
      server.closeAllConnections();
      server.close();
      await browser.close();
    }
  },
);
