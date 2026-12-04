// Build dist/calculator.html: one offline page with every script, style and
// graphic inlined, so it works when opened straight from disk.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (filename) => readFile(join(root, 'docs', filename), 'utf8');
const svgData = (svg) => 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');

// All imports are first-party, single-line and listed below in dependency
// order. Shared helpers live in the outer scope; each model keeps its local
// names inside its own function scope, exactly as separate ES modules would.
function localModule(source) {
  return source.replace(/^import .*?;\r?\n/gm, '').replace(/^export (?=(?:const|function|class) )/gm, '');
}
export async function standalone(dir = join(root, 'dist')) {
  const [html, css, mark, geometry, shared, plot, start, ...models] = await Promise.all(
    [
      'index.html',
      'style.css',
      'mark.svg',
      'geometry.svg',
      'shared.mjs',
      'plot.mjs',
      'app.mjs',
      'models/stella.mjs',
      'models/ark.mjs',
      'models/endfield.mjs',
    ].map(read),
  );
  const names = ['stella', 'ark', 'endfield'];
  const code = [
    localModule(shared),
    localModule(plot),
    ...models.map(
      (m, i) =>
        'const ' +
        names[i] +
        ' = (() => {\n' +
        localModule(m) +
        '\nreturn {defaults, sources, fields, calculate};\n})();',
    ),
    localModule(start),
  ].join('\n');
  const page = html
    .replaceAll('./mark.svg', () => svgData(mark))
    .replace('./geometry.svg', () => svgData(geometry))
    .replace('<link rel="stylesheet" href="./style.css">', () => '<style>\n' + css + '</style>')
    .replace('  <script type="module" src="./app.mjs"></script>\n', '')
    .replace('<a class="brand" href="./"', '<a class="brand" href="#calculator"')
    .replace(
      '</body>',
      () =>
        '<script>\n(() => {\n"use strict";\n' +
        code.replace(/<\/script/gi, '<\\/script') +
        '\n})();\n</script>\n</body>',
    );
  await mkdir(dir, { recursive: true });
  const output = join(dir, 'calculator.html');
  await writeFile(output, page, 'utf8');
  return output;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(await standalone());
}
