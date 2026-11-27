// The game on the look as one file (the look's entry, look/game.html and src/lookMain.ts): built on this computer as
// dist/strikedefendergame-look.html, which the owner opens from disk in Chrome or Edge. As the engine track's preview
// of the look (tools/look/preview.mjs, whose shim this is): every file the page loads (the patch's data, the packed
// models and textures, the Basis transcoder, the trim sheet's description) goes inside the page, gzipped, and a small
// script answers the page's fetches for them from there. Needs packed/ (npm run pack:assets).
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';

const OUT = 'dist/look-game-build';
// The packed files the code names that this checkout lacks (packed/ is not in git: a builder's may be older than the
// game's): said at once, with the way to get them. The page draws a missing vehicle as a box and leaves out a missing
// house piece (src/render/units/lookUnits.ts, src/render/houses/village.ts), so the build goes on.
{
  const src = dir => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? src(p) : p.endsWith('.ts') ? [p] : []; });
  const named = new Set(src('src').flatMap(p => [...readFileSync(p, 'utf8').matchAll(/packed\/[\w/.-]+\.(?:glb|ktx2)/g)].map(m => m[0])));
  const missing = [...named].filter(f => !existsSync(f)).sort();
  if (missing.length) console.warn(`look game: ${missing.length} packed file(s) the game names are missing here, drawn as boxes or left out: ${missing.join(', ')}. Run npm run pack:assets (needs toktx) or npm run pack:copy -- <a checkout that has them>.`);
}
// Every bundled asset inside the script as a data URL (images, fonts, pictograms, whatever the UI adds), as the plain
// build does: CSS, <img> and @font-face reach them without a fetch, which the shim below cannot answer. Only the big
// files stay out, in the gzipped payload the shim serves: the packed models and textures and the area's data.
const PAYLOAD = /[\\/](packed|areas)[\\/]/;
await build({
  configFile: false, base: './', publicDir: false, logLevel: 'warn',
  build: { outDir: OUT, emptyOutDir: true, target: 'es2022', assetsInlineLimit: file => !PAYLOAD.test(file), chunkSizeWarningLimit: 8000, rollupOptions: { input: 'look/game.html' } },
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
// The files ride in an inert JSON element (not a script the browser must compile), read on the first fetch, after the
// loading screen (look/game.html) has painted: so the screen shows at once and the payload is decoded behind it.
// (Base64 and file names only: nothing in it can close the element.)
const payload = `<script type="application/json" id="payload">${JSON.stringify({ files, alias })}</script>`;
const shim = `<script>(() => {
  const TYPES = ${JSON.stringify(TYPES)}, cache = new Map(), real = window.fetch.bind(window);
  let table = null;
  // The payload parsed once, after two frames have painted (the loading screen first); its time kept as a stage.
  const read = () => table ??= new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r)))).then(() => {
    const t0 = performance.now(), el = document.getElementById('payload'), t = JSON.parse(el.textContent);
    el.remove();
    (window.__loading ??= {}).payload = Math.round(performance.now() - t0);
    return { ...t, keys: [...Object.keys(t.files), ...Object.keys(t.alias)] };
  });
  const bytes = (t, key) => { const k = t.alias[key] ?? key; if (!cache.has(k)) cache.set(k, new Response(new Blob([Uint8Array.from(atob(t.files[k]), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); return cache.get(k); };
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.url;
    if (url.startsWith('data:') || url.startsWith('blob:')) return real(input, init);
    const t = await read(), path = decodeURI(new URL(url, location.href).pathname), k = t.keys.find(k => path.endsWith('/' + k));
    if (!k) return real(input, init);
    return new Response(await bytes(t, k), { headers: { 'Content-Type': TYPES[k.split('.').pop()] ?? 'application/octet-stream' } });
  };
})();</script>`;

let html = readFileSync(join(OUT, 'look/game.html'), 'utf8');
html = html.replace(/<script type="module" crossorigin src="(\.\.\/)?(assets\/[^"]+\.js)"><\/script>/g, (_, _up, file) => `${payload}${shim}<script type="module">${readFileSync(join(OUT, file), 'utf8').replace(/<\/script/g, '<\\/script')}</script>`);
if (/src="[^"]*assets\//.test(html)) throw new Error('look game: a script was left outside the page');
writeFileSync('dist/strikedefendergame-look.html', html);
console.log(`look game: dist/strikedefendergame-look.html, ${(html.length / 1e6).toFixed(1)} MB, ${Object.keys(files).length} files inside, ${Object.keys(alias).length} named twice`);

