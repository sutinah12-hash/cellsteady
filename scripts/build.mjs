import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const read = name => readFile(new URL(name, root), 'utf8');
async function bundle(entry) {
  const result = await build({
    absWorkingDir: fileURLToPath(root), entryPoints: [entry], bundle: true, write: false,
    platform: 'browser', format: 'iife', minify: true, target: 'es2022', charset: 'utf8',
    loader: { '.csv': 'text' }, legalComments: 'none',
  });
  return result.outputFiles[0].text.trim().replace(/<\/script/gi, '<\\/script');
}
const [page, style, app, worker, license, zipLicense] = await Promise.all([
  read('src/page.html'), read('src/style.css'), bundle('src/app.mjs'), bundle('src/worker.mjs'),
  read('LICENSE'), read('node_modules/fflate/LICENSE'),
]);
const credits = '<!-- CellSteady\n' + license.trim() + '\n\nfflate\n' + zipLicense.trim() + '\n-->';
const html = page.replace('/* STYLE */', () => style.trim()).replace('/* WORKER */', () => worker)
  .replace('/* APP */', () => app).replace('</head>', () => credits + '\n</head>');
await mkdir(new URL('docs/', root), { recursive: true });
await writeFile(new URL('docs/index.html', root), html);
console.log('docs/index.html · ' + Buffer.byteLength(html).toLocaleString('en') + ' bytes');
