// The game on the look as one file (the look's entry, look/game.html and src/lookMain.ts): built on this computer as
// dist/strikedefendergame-look.html, which the owner opens from disk in Chrome or Edge. As the engine track's preview
// of the look (tools/look/preview.mjs, whose shim this is): every file the page loads (the patch's data, the packed
// models and textures, the Basis transcoder, the trim sheet's description) goes inside the page, gzipped, and a small
// script answers the page's fetches for them from there. Needs packed/ (npm run pack:assets).
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';

const OUT = 'dist/look-game-build';
await build({
  configFile: false, base: './', publicDir: false, logLevel: 'warn',
  build: { outDir: OUT, emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 8000, rollupOptions: { input: 'look/game.html' } },
});

/** Every file under `dir`. */
const walk = dir => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
// The page's own emitted files (the area's data, the models it names), and those it reaches at run time by folder.
// A file the build already emitted (the same bytes) is named once and its other key points at it.
const files = {}, alias = {}, emitted = new Map();
const add = (key, path) => {
  const bytes = readFileSync(path), same = emitted.get(bytes.length)?.find(e => readFileSync(e.path).equals(bytes));
  if (same) { alias[key] = same.key; return; }
  files[key] = gzipSync(bytes, { level: 9 }).toString('base64');
  if (!key.includes('/')) emitted.set(bytes.length, [...(emitted.get(bytes.length) ?? []), { key, path }]);
};
// (Emitted files by their hashed names alone: the page names them beside its script, wherever it is opened.)
for (const p of walk(join(OUT, 'assets'))) if (!p.endsWith('.js')) add(relative(join(OUT, 'assets'), p), p);
for (const p of walk('packed')) add(relative('.', p).replaceAll('\\', '/'), p);
for (const f of ['basis_transcoder.js', 'basis_transcoder.wasm']) add(`basis/${f}`, join('node_modules/three/examples/jsm/libs/basis', f));
add('houses/trim.json', 'assets/houses/trim.json');

// The fetch answered from the page: a URL whose path ends with a file's key gets that file.
const TYPES = { json: 'application/json', wasm: 'application/wasm', js: 'text/javascript', jpg: 'image/jpeg', png: 'image/png' };
// (Each file in a script block of its own that is never run, `text/plain`, after the loading screen: the browser only
// reads the text, and a file is decoded when the page fetches it. One big object literal in a script, as before, had
// to be parsed as code before anything was painted: the owner waited over 30 s at a blank page on his laptop.)
const shim = `<script>(() => {
  const ALIAS = ${JSON.stringify(alias)}, TYPES = ${JSON.stringify(TYPES)}, cache = new Map(), real = window.fetch.bind(window);
  let keys = null;
  const blocks = () => keys ??= new Map([...document.querySelectorAll('script[data-k]')].map(e => [e.dataset.k, e]));
  const bytes = key => { const k = ALIAS[key] ?? key; if (!cache.has(k)) cache.set(k, new Response(new Blob([Uint8Array.from(atob(blocks().get(k).textContent), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); return cache.get(k); };
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.url;
    if (url.startsWith('data:') || url.startsWith('blob:')) return real(input, init);
    const path = decodeURI(new URL(url, location.href).pathname), k = [...blocks().keys(), ...Object.keys(ALIAS)].find(k => path.endsWith('/' + k));
    if (!k) return real(input, init);
    return new Response(await bytes(k), { headers: { 'Content-Type': TYPES[k.split('.').pop()] ?? 'application/octet-stream' } });
  };
})();</script>`;
const payload = Object.entries(files).map(([k, v]) => `<script type="text/plain" data-k="${k}">${v}</script>`).join('\n');

let html = readFileSync(join(OUT, 'look/game.html'), 'utf8');
// The game's script moved to the body's end (it runs after the page is read either way: a module), the shim to the
// head, the payload after the loading screen.
let game = '';
html = html.replace(/<script type="module" crossorigin src="(\.\.\/)?(assets\/[^"]+\.js)"><\/script>/g, (_, _up, file) => { game += `<script type="module">${readFileSync(join(OUT, file), 'utf8').replace(/<\/script/g, '<\\/script')}</script>`; return shim; });
if (/src="[^"]*assets\//.test(html)) throw new Error('look game: a script was left outside the page');
// (A function, not a string: in a replacement string `$&` and `$'` would be read as patterns, and the game's code has them.)
html = html.replace('</body>', () => `${payload}\n${game}\n</body>`);
writeFileSync('dist/strikedefendergame-look.html', html);
console.log(`look game: dist/strikedefendergame-look.html, ${(html.length / 1e6).toFixed(1)} MB, ${Object.keys(files).length} files inside, ${Object.keys(alias).length} named twice`);

