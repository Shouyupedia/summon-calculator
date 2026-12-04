// Local preview: serve docs/ as plain static files, the same layout that
// GitHub Pages and Workers static assets publish.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const docs = fileURLToPath(new URL('../docs/', import.meta.url));
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

async function resolve(pathname) {
  let path;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    return { status: 400 };
  }
  if (path.endsWith('/')) path += 'index.html';
  const file = normalize(join(docs, path));
  if (!file.startsWith(docs) || file.split(sep).some((part) => part.startsWith('.') && part.length > 1)) {
    return { status: 404 };
  }
  const type = mime[extname(file)];
  const info = await stat(file).catch(() => null);
  if (!type || !info?.isFile()) return { status: 404 };
  return { status: 200, type, file };
}

export function createPreview({ prefix = '' } = {}) {
  return createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    if (prefix && url.pathname === prefix) {
      res.writeHead(308, { Location: prefix + '/' + url.search }).end();
      return;
    }
    let pathname = url.pathname;
    if (prefix) {
      if (!pathname.startsWith(prefix + '/')) {
        res.writeHead(404).end();
        return;
      }
      pathname = pathname.slice(prefix.length);
    }
    const found = await resolve(pathname);
    if (found.status !== 200) {
      res.writeHead(found.status, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
      return;
    }
    const body = await readFile(found.file);
    res.writeHead(200, { 'Content-Type': found.type, 'Content-Length': body.length, 'Cache-Control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : body);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || process.argv[2] || 4173);
  const prefix = process.env.PAGES_PREFIX || '';
  createPreview({ prefix }).listen(port, '127.0.0.1', () =>
    console.log('Preview: http://127.0.0.1:' + port + prefix + '/'),
  );
}
