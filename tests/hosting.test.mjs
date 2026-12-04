import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Script } from 'node:vm';
import { createPreview, docs } from '../scripts/serve.mjs';
import { standalone } from '../scripts/standalone.mjs';

test('Workers static assets publish docs/ directly, without a Worker script', async () => {
  const text = await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
  const config = JSON.parse(text.replace(/^\s*\/\/.*$/gm, ''));
  assert.equal(config.assets.directory, './docs');
  assert.equal(config.main, undefined);
  assert.equal(config.build, undefined);
  const ignored = (await readFile(join(docs, '.assetsignore'), 'utf8')).split('\n');
  assert.ok(ignored.includes('.nojekyll'));
});

test('every local file referenced by the page exists in docs/', async () => {
  const html = await readFile(join(docs, 'index.html'), 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="\.\/([^"#?]*)"/g)].map((m) => m[1]).filter(Boolean);
  const imports = [];
  for (const file of ['app.mjs', 'plot.mjs', 'models/stella.mjs', 'models/ark.mjs', 'models/endfield.mjs']) {
    const source = await readFile(join(docs, file), 'utf8');
    for (const m of source.matchAll(/^import .* from '(\.[^']+)';$/gm)) {
      imports.push(new URL(m[1], 'file:///x/' + file).pathname.slice(3));
    }
  }
  const present = new Set([
    ...(await readdir(docs)),
    ...(await readdir(join(docs, 'models'))).map((f) => 'models/' + f),
  ]);
  for (const ref of [...refs, ...imports]) assert.ok(present.has(ref), ref + ' is missing');
});

test('local preview serves docs/ with module MIME types and hides dotfiles', async () => {
  const server = createPreview().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    const root = await fetch(base + '/?game=endfield');
    assert.equal(root.status, 200);
    assert.equal(await root.text(), await readFile(join(docs, 'index.html'), 'utf8'));
    const model = await fetch(base + '/models/ark.mjs');
    assert.equal(model.headers.get('content-type'), 'text/javascript; charset=utf-8');
    assert.equal((await fetch(base + '/.assetsignore')).status, 404);
    assert.equal((await fetch(base + '/%2e%2e/package.json')).status, 404);
    assert.equal((await fetch(base + '/%xx')).status, 400);
    assert.equal((await fetch(base + '/', { method: 'POST' })).status, 405);
  } finally {
    server.close();
  }
});

test('offline build contains one classic script, all styles and graphics, and the same DOM ids', async () => {
  const out = await standalone(await mkdtemp(join(tmpdir(), 'summon-atlas-')));
  const html = await readFile(out, 'utf8');
  const source = await readFile(join(docs, 'index.html'), 'utf8');
  const ids = (page) => [...page.matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1]).sort();
  assert.deepEqual(ids(html.split('<script>')[0]), ids(source));
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1);
  assert.doesNotThrow(() => new Script(scripts[0][1]));
  assert.ok(!/<(?:script|link|img)\b[^>]*(?:src|href)="\.\//.test(html));
  assert.ok(!/^\s*(?:import|export) /m.test(scripts[0][1]));
  assert.ok(html.includes('data:image/svg+xml;base64,'));
});
