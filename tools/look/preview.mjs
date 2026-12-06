/**
 * The owner's preview of the look (look/preview.html, src/render/look/preview.ts): built on this computer as one HTML
 * file the owner opens from disk in Chrome or Edge, dist/look-preview.html, and with `--publish` published as the
 * GitHub pre-release `preview-look` (as tools/preview.mjs does the game's).
 *
 * A page opened from disk cannot fetch the files beside it, so every file the page loads (the patch's data, the packed
 * models and textures, the Basis transcoder, the trim sheet's description) goes inside the page, gzipped, and a small
 * script answers the page's fetches for them from there.
 *
 * @module
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';

const OUT = 'dist/look-build';
await build({
  configFile: false, base: './', publicDir: false, logLevel: 'warn',
  build: { outDir: OUT, emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 8000, rollupOptions: { input: 'look/preview.html' } },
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
const shim = `<script>(() => {
  const FILES = ${JSON.stringify(files)}, ALIAS = ${JSON.stringify(alias)}, TYPES = ${JSON.stringify(TYPES)}, keys = [...Object.keys(FILES), ...Object.keys(ALIAS)], cache = new Map(), real = window.fetch.bind(window);
  const bytes = key => { const k = ALIAS[key] ?? key; if (!cache.has(k)) cache.set(k, new Response(new Blob([Uint8Array.from(atob(FILES[k]), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); return cache.get(k); };
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.url;
    if (url.startsWith('data:') || url.startsWith('blob:')) return real(input, init);
    const path = decodeURI(new URL(url, location.href).pathname), k = keys.find(k => path.endsWith('/' + k));
    if (!k) return real(input, init);
    return new Response(await bytes(k), { headers: { 'Content-Type': TYPES[k.split('.').pop()] ?? 'application/octet-stream' } });
  };
})();</script>`;

let html = readFileSync(join(OUT, 'look/preview.html'), 'utf8');
html = html.replace(/<script type="module" crossorigin src="(\.\.\/)?(assets\/[^"]+\.js)"><\/script>/g, (_, _up, file) => `${shim}<script type="module">${readFileSync(join(OUT, file), 'utf8').replace(/<\/script/g, '<\\/script')}</script>`);
if (/src="[^"]*assets\//.test(html)) throw new Error('look preview: a script was left outside the page');
writeFileSync('dist/look-preview.html', html);
console.log(`look preview: dist/look-preview.html, ${(html.length / 1e6).toFixed(1)} MB, ${Object.keys(files).length} files inside, ${Object.keys(alias).length} named twice`);

if (process.argv.includes('--publish')) {
  const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8' }).trim();
  if (run('git', ['status', '--porcelain'])) throw new Error('look preview: commit first; the preview is built from a commit');
  const sha = run('git', ['rev-parse', 'HEAD']), branch = run('git', ['branch', '--show-current']);
  if (!run('git', ['ls-remote', 'origin', `refs/heads/${branch}`]).startsWith(sha)) throw new Error('look preview: push the branch first');
  try { run('gh', ['release', 'delete', 'preview-look', '--yes', '--cleanup-tag']); } catch { /* none yet */ }
  run('gh', ['release', 'create', 'preview-look', 'dist/look-preview.html', '--prerelease', '--target', sha, '--title', 'Preview of the look', '--notes', `The look trial's patch round Geisa, flown with the game's camera, from ${branch} ${sha.slice(0, 7)}. Download look-preview.html and open it in Chrome or Edge (WebGPU required).`]);
  console.log(`look preview: ${run('gh', ['release', 'view', 'preview-look', '--json', 'url', '-q', '.url'])}`);
}
