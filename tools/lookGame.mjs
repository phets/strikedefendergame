/**
 * The game on the look as one file (the look's entry, look/game.html and src/lookMain.ts): built on this computer as
 * dist/strikedefendergame-look.html, which the owner opens from disk in Chrome or Edge. As the engine track's preview
 * of the look (tools/look/preview.mjs, whose shim this is): every file the page loads (the patch's data, the packed
 * models and textures, the Basis transcoder, the trim sheet's description) goes inside the page, gzipped, and a small
 * script answers the page's fetches for them from there. Needs packed/ (npm run pack:assets). The first chapter's area
 * rides in the payload read at the start; every other area in a payload of its own, read only when a page plays it
 * (src/area/areaFiles.ts), so a second chapter costs Geisa's start nothing but the file's size.
 *
 *   node tools/lookGame.mjs [--mission <id> --out <file>]
 *
 * With `--mission`, also a copy that opens straight into that mission (the owner's try-out link: `--mission front-1
 * --out dist/strikedefendergame-front.html`), its address needing no `?mission=` (tools/lib/bakeMission.mjs); the
 * plain page is the same either way.
 *
 * @module
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';
import { missingHere, unloadedHere } from './packedNames.mjs';
import { bakeMission } from './lib/bakeMission.mjs';

const OUT = 'dist/look-game-build';
/** `--mission <id>` and `--out <file>`: the copy that opens into a mission. */
const arg = name => { const k = process.argv.indexOf(name); return k > 0 ? process.argv[k + 1] : undefined; };
const MISSION = arg('--mission'), MISSION_OUT = arg('--out') ?? (MISSION && `dist/strikedefendergame-${MISSION}.html`);
// The packed files the code names that this checkout lacks (packed/ is not in git: a builder's may be older than the
// game's): the build stops, naming them and the way to get them (tools/packedNames.mjs). A file left out of the page is
// fetched from disk at run time, which a page opened from disk cannot do: the owner's file would be broken quietly.
{
  const missing = missingHere();
  if (missing.length) {
    console.error(`look game: ${missing.length} packed file(s) the game names are missing here: ${missing.join(', ')}.
Run npm run pack:copy -- <a checkout that has them>, or npm run pack:assets (needs toktx).`);
    process.exit(1);
  }
}
// Every area a chapter plays has its sand table's baked picture (packed/relief/<area>.ktx2 and .json, from
// assets/relief by npm run pack:assets): the code finds them by folder, not by name, so a missing one was not caught
// above, and the table quietly fell back to the old plaster paint (the Harz's, 2026-12-01).
{
  const outer = JSON.parse(readFileSync('src/missions/outer.json', 'utf8')).chapters.map(c => JSON.parse(readFileSync(`src/missions/${c}/chapter.json`, 'utf8')).area);
  const lacking = [...new Set(outer)].flatMap(a => ['ktx2', 'json'].map(e => `packed/relief/${a}.${e}`)).filter(f => !existsSync(f));
  if (lacking.length) {
    console.error(`look game: the sand table's baked pictures are missing here: ${lacking.join(', ')}.
Run npm run pack:assets (needs toktx), or npm run pack:copy -- <a checkout that has them>.`);
    process.exit(1);
  }
}
// Every bundled asset inside the script as a data URL (images, fonts, pictograms, whatever the UI adds), as the plain
// build does: CSS, <img> and @font-face reach them without a fetch, which the shim below cannot answer. Only the big
// files stay out, in the gzipped payload the shim serves: the packed models and textures and the area's data.
// (The ground's texture strips too, 11 MB of JPEG: inlined as data: URLs, the browser decoded each one's base64 in one
// task on the page's thread when the world's build fetched it, 215 and 478 ms in two traces of the sand table's first
// seconds, 2026-12-01; from the payload the shim decodes them a megabyte a task, and the picture off the thread.)
const PAYLOAD = /[\\/](packed|areas)[\\/]|[\\/]assets[\\/]ground[\\/]/;
await build({
  configFile: false, base: './', publicDir: false, logLevel: 'warn',
  build: { outDir: OUT, emptyOutDir: true, target: 'es2022', assetsInlineLimit: file => !PAYLOAD.test(file), chunkSizeWarningLimit: 8000, rollupOptions: { input: 'look/game.html', output: { inlineDynamicImports: true } } },
});

/** Every file under `dir`. */
const walk = dir => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
// The page's own emitted files (the area's data, the models it names), and those it reaches at run time by folder.
// A file the build already emitted (the same bytes) is named once and its other key points at it.
// The area played first (the first chapter's: src/missions/outer.json, its chapter.json), whose files go in the main
// payload; each other area's files, known by their bytes, in that area's own.
const chapters = JSON.parse(readFileSync('src/missions/outer.json', 'utf8')).chapters;
const FIRST_AREA = JSON.parse(readFileSync(`src/missions/${chapters[0]}/chapter.json`, 'utf8')).area;
// The areas a chapter plays: only theirs ride in the page. An area baked ahead of its chapter (the Harz, chapter 3,
// 2026-11-30: 14 MB more in the owner's file, 90.6 to 104.5 MB, and his start the slower) stays out until its chapter
// is in outer.json.
const PLAYED = new Set(chapters.map(c => JSON.parse(readFileSync(`src/missions/${c}/chapter.json`, 'utf8')).area));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const areaOf = new Map();
for (const id of readdirSync('areas')) if (id !== FIRST_AREA) for (const p of walk(join('areas', id))) areaOf.set(sha(readFileSync(p)), id);
/** An area no chapter plays (its files left out of the page). */
const isUnplayed = id => !!id && !PLAYED.has(id);
// (A file the first area has too, the same bytes, stays in the main payload.)
for (const p of walk(join('areas', FIRST_AREA))) areaOf.delete(sha(readFileSync(p)));
/** The payloads: the main one (''), and one an area other than the first's; a file the build emitted twice (the same
 * bytes) is named once in its payload and its other key points at it. */
const payloads = new Map([['', { files: {}, alias: {}, emitted: new Map() }]]);
const add = (key, path) => {
  const bytes = readFileSync(path), group = (!key.includes('/') && areaOf.get(sha(bytes))) || '';
  if (isUnplayed(group)) return;
  if (!payloads.has(group)) payloads.set(group, { files: {}, alias: {}, emitted: new Map() });
  const g = payloads.get(group), same = g.emitted.get(bytes.length)?.find(e => readFileSync(e.path).equals(bytes));
  if (same) { g.alias[key] = same.key; return; }
  g.files[key] = gzipSync(bytes, { level: 9 }).toString('base64');
  if (!key.includes('/')) g.emitted.set(bytes.length, [...(g.emitted.get(bytes.length) ?? []), { key, path }]);
};
// (Emitted files by their hashed names alone: the page names them beside its script, wherever it is opened.)
for (const p of walk(join(OUT, 'assets'))) if (!p.endsWith('.js')) add(relative(join(OUT, 'assets'), p), p);
// (Never a packed file no code loads: a checkout packed by an older pack.ts may still hold one; tools/packedNames.mjs.)
const packedFiles = walk('packed').map(p => [relative('.', p).split(sep).join('/'), p]);
const unloaded = new Set(unloadedHere(packedFiles.map(([k]) => k).filter(k => /\.(?:glb|ktx2)$/.test(k))));
for (const [k, p] of packedFiles) if (!unloaded.has(k)) add(k, p);
for (const f of ['basis_transcoder.js', 'basis_transcoder.wasm']) add(`basis/${f}`, join('node_modules/three/examples/jsm/libs/basis', f));
add('houses/trim.json', 'assets/houses/trim.json');

// The fetch answered from the page: a URL whose path ends with a file's key gets that file.
const TYPES = { json: 'application/json', wasm: 'application/wasm', js: 'text/javascript', jpg: 'image/jpeg', png: 'image/png' };
// The files ride in an inert JSON element (not a script the browser must compile), read on the first fetch, after the
// loading screen (the olive screen, look/game.html) has painted: so the screen shows at once and the payload is decoded behind it.
// (Base64 and file names only: nothing in it can close the element.)
const payload = [...payloads].map(([group, g]) => `<script type="application/json" id="payload${group ? `-${group}` : ''}">${JSON.stringify({ files: g.files, alias: g.alias })}</script>`).join('');
/** Each area payload's keys (names only): the shim reads an area's payload when a fetch names one of them. */
const areaKeys = Object.fromEntries([...payloads].filter(([group]) => group).map(([group, g]) => [group, [...Object.keys(g.files), ...Object.keys(g.alias)]]));
const { files, alias } = payloads.get('');
const shim = `<script>(() => {
  const TYPES = ${JSON.stringify(TYPES)}, AREAS = ${JSON.stringify(areaKeys)}, cache = new Map(), real = window.fetch.bind(window), areas = new Map();
  let table = null;
  // The payload parsed once, after two frames have painted (the olive screen first); its time kept as a stage.
  const read = () => table ??= new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r)))).then(() => {
    const t0 = performance.now(), el = document.getElementById('payload'), t = JSON.parse(el.textContent);
    el.remove();
    (window.__loading ??= {}).payload = Math.round(performance.now() - t0);
    return { ...t, keys: [...Object.keys(t.files), ...Object.keys(t.alias)] };
  });
  // An area's own payload, parsed the first time one of its files is fetched (its time kept as a stage too).
  const readArea = id => { if (!areas.has(id)) { const t0 = performance.now(), el = document.getElementById('payload-' + id), t = JSON.parse(el.textContent); el.remove(); (window.__loading ??= {})['payload-' + id] = Math.round(performance.now() - t0); areas.set(id, { ...t, keys: [...Object.keys(t.files), ...Object.keys(t.alias)] }); } return areas.get(id); };
  // A file's base64 decoded a megabyte at a time, a task each, so a big file never holds the page's frames (the sand
  // table draws while a world is built behind it: src/game/worldBuild.ts).
  const decoded = s => { let at = 0; return new ReadableStream({ pull(c) {
    if (at >= s.length) { c.close(); return; }
    const part = s.slice(at, at += 1 << 20);
    c.enqueue(Uint8Array.fromBase64 ? Uint8Array.fromBase64(part) : Uint8Array.from(atob(part), ch => ch.charCodeAt(0)));
    return new Promise(r => setTimeout(r));
  } }); };
  const bytes = (t, key) => { const k = t.alias[key] ?? key; if (!cache.has(k)) cache.set(k, new Response(decoded(t.files[k]).pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); return cache.get(k); };
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.url;
    if (url.startsWith('data:') || url.startsWith('blob:')) return real(input, init);
    const main = await read(), path = decodeURI(new URL(url, location.href).pathname), named = k => path.endsWith('/' + k);
    let t = main, k = main.keys.find(named);
    if (!k) { const id = Object.keys(AREAS).find(a => AREAS[a].some(named)); if (id) { t = readArea(id); k = t.keys.find(named); } }
    // Nothing in the payload by that name: the page's own folder, unless it is the page itself (a loader handed no URL,
    // a file the build should have refused to leave out), which is said plainly rather than as a failed fetch.
    if (!k && path === decodeURI(location.pathname)) throw new Error('look game: a file the page needs is not inside it (a packed file missing at build time?)');
    if (!k) return real(input, init);
    return new Response(await bytes(t, k), { headers: { 'Content-Type': TYPES[k.split('.').pop()] ?? 'application/octet-stream' } });
  };
})();</script>`;

let html = readFileSync(join(OUT, 'look/game.html'), 'utf8');
html = html.replace(/<script type="module" crossorigin src="(\.\.\/)?(assets\/[^"]+\.js)"><\/script>/g, (_, _up, file) => `${payload}${shim}<script type="module">${readFileSync(join(OUT, file), 'utf8').replace(/<\/script/g, '<\\/script')}</script>`);
if (/src="[^"]*assets\//.test(html)) throw new Error('look game: a script was left outside the page');
writeFileSync('dist/strikedefendergame-look.html', html);
console.log(`look game: dist/strikedefendergame-look.html, ${(html.length / 1e6).toFixed(1)} MB, ${Object.keys(files).length} files inside, ${Object.keys(alias).length} named twice; other areas: ${Object.entries(areaKeys).map(([a, k]) => `${a} ${k.length} files`).join(', ') || 'none'}`);
if (MISSION) {
  writeFileSync(MISSION_OUT, bakeMission(html, MISSION));
  console.log(`look game: ${MISSION_OUT}, the same page opening into ${MISSION}`);
}
