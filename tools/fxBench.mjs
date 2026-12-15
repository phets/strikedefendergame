/**
 * The explosion bench's driver (the video game's VFX lab: src/dev/fxlab/bench.ts, dev only), headless on the
 * GPU, the page served by vite and closed at the end.
 *
 *   node tools/fxBench.mjs bake <out folder>                    the flipbook sheets (look/fxbake.html) as PNGs (assets/fx)
 *   node tools/fxBench.mjs sheet <name> <out folder> [ref.png]  frames at FX_FRAMES s, a contact sheet, a side-by-side
 *   node tools/fxBench.mjs perf <name> <out folder> [n] [every] [seconds] [rung]   frame times with n effects at once
 *   node tools/fxBench.mjs seq <name> <out folder> [from] [n]  n consecutive frames (a 60th of a second each, one drawn
 *                                                                 frame each, the game's frame loop held between them,
 *                                                                 so TRAA sees play's frames) from `from` s, a contact sheet
 *   node tools/fxBench.mjs compare <out.png> <refs folder> <label>=<sheet folder> ...   the references over rows of
 *                                                                 sheet frames (each folder's <name>-<age>s.png crops;
 *                                                                 no references row when the folder holds none)
 *
 * <name> labels the files (the bench plays the game's own effect). 1366 × 768, the owner's laptop size; FX_DIST (m)
 * and FX_OFF (x,y m from the camera's spot) set the camera and the spot; FX_KIND the strike (bench.ts STRIKES: heavy,
 * bomb, light, gun); FX_RUNG the picture's rung for a sheet (0, the full look, by default); FX_MISSION the
 * mission played on (geisa-hold by default); FX_EL the camera's tilt, rad (1.5: from straight above); FX_GPUTIME set:
 * the GPU's timestamps on (`?gputime`); FX_QUERY more of the page's query (`notraa`, say). A picture written to a .jpg is a JPEG (the strips committed under docs/shots).
 *
 * @module
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { WEBGPU_FLAG, launchBrowser } from './lib/lookPage.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [cmd, a1, a2, a3, a4, a5, a6] = process.argv.slice(2);
const FRAMES = (process.env.FX_FRAMES ?? '0.1,0.25,0.5,1,2,4,8').split(',').map(Number);
const W = 1366, H = 768;
/** The crop round the effect on the contact sheet, px. */
const CROP = { w: 600, h: 420 };

process.chdir(ROOT);
const server = await createServer({ root: ROOT, logLevel: 'warn', server: { port: 0, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const perfArgs = ['--disable-gpu-vsync', '--disable-frame-rate-limit', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'];
const browser = await launchBrowser([WEBGPU_FLAG, ...(cmd === 'perf' ? perfArgs : [])]);
let failed = false;

/** A page of the game with the bench `name` on, ready, its camera on the spot. */
async function benchPage(name, rung = 0) {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  // (seq: the page's frame callbacks held while `__gate` is set, run one frame a `__step()`.)
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window), held = [];
    window.__gate = false;
    window.requestAnimationFrame = cb => (window.__gate ? (held.push(cb), -1) : raf(cb));
    window.__step = () => { const run = held.splice(0); const t = performance.now(); for (const cb of run) cb(t); return run.length; };
  });
  page.on('pageerror', e => { failed = true; console.error(`fxBench: page error: ${e}`); });
  page.on('console', m => { if (m.type() === 'error') console.error(`fxBench: ${m.text()}`); });
  await page.goto(`${base}/look/game.html?mission=${process.env.FX_MISSION ?? 'geisa-hold'}&fxbench=${name}&fxkind=${process.env.FX_KIND ?? 'heavy'}&rung=${rung}${process.env.FX_GPUTIME ? '&gputime' : ''}${process.env.FX_QUERY ? `&${process.env.FX_QUERY}` : ''}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 20 && !!window.__fx, null, { timeout: 180000 });
  const spot = process.env.FX_SPOT;
  if (spot) { const [x, y] = spot.split(',').map(Number); await page.evaluate(([x, y]) => window.__fx.spot(x, y), [x, y]); }
  const off = process.env.FX_OFF;
  if (off) { const [dx, dy] = off.split(',').map(Number); await page.evaluate(([dx, dy]) => { const s = window.__fx.state(); window.__fx.spot(s.spot.x + dx, s.spot.y + dy); }, [dx, dy]); }
  const dist = process.env.FX_DIST;
  if (dist) await page.evaluate(d => window.__fx.camera({ dist: d }), Number(dist));
  const el = process.env.FX_EL;
  if (el) await page.evaluate(e => window.__fx.camera({ el: e }), Number(el));
  // (The HUD's pieces hidden: the look of the world only.)
  await page.addStyleTag({ content: 'body > *:not(canvas):not(#app):not(main) { visibility: hidden !important }' }).catch(() => {});
  await page.waitForTimeout(1500);
  return page;
}

/** Waits `n` drawn frames. */
const frames = (page, n) => page.evaluate(n => new Promise(f => { const s = window.__strike.frames(); const k = () => (window.__strike.frames() >= s + n ? f() : requestAnimationFrame(k)); k(); }), n);

/** A picture of PNG files laid out in a grid with labels (drawn by the browser), saved to `file`. */
async function compose(cells, cols, cellW, cellH, file, title) {
  const page = await browser.newPage({ viewport: { width: cols * (cellW + 8) + 8, height: 100 } });
  const html = `<body style="margin:0;background:#1b1a17;color:#eee;font:14px system-ui;padding:4px">
    <div style="padding:4px 4px 8px;font-weight:600">${title}</div>
    <div style="display:grid;grid-template-columns:repeat(${cols},${cellW}px);gap:8px;padding:0 4px 4px">
    ${cells.map(c => `<div><img src="data:image/png;base64,${readFileSync(c.file).toString('base64')}" style="width:${cellW}px;height:${cellH}px;object-fit:cover;display:block"><div style="padding:3px 0">${c.label}</div></div>`).join('')}
    </div></body>`;
  await page.setContent(html, { waitUntil: 'load' });
  await page.screenshot({ path: file, fullPage: true, ...(file.endsWith('.jpg') ? { type: 'jpeg', quality: 85 } : {}) });
  await page.close();
}

try {
  if (cmd === 'bake') {
    const out = a1; mkdirSync(out, { recursive: true });
    const page = await browser.newPage();
    await page.goto(`${base}/look/fxbake.html`, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.__sheets, null, { timeout: 120000 });
    const sheets = await page.evaluate(() => window.__sheets);
    for (const [k, v] of Object.entries(sheets)) { writeFileSync(join(out, `${k}.png`), Buffer.from(v.split(',')[1], 'base64')); console.log(`fxBench: ${join(out, `${k}.png`)}`); }
  } else if (cmd === 'sheet') {
    const name = a1, out = a2, ref = a3; mkdirSync(out, { recursive: true });
    const page = await benchPage(name, Number(process.env.FX_RUNG ?? 0));
    const centre = await page.evaluate(() => { const s = window.__fx.state(); return window.__strike.screenOf(s.spot.x, s.spot.y); });
    const cx = Math.round(Math.min(W - CROP.w / 2, Math.max(CROP.w / 2, centre?.x ?? W / 2))), cy = Math.round(Math.min(H - CROP.h / 2, Math.max(CROP.h / 2, (centre?.y ?? H / 2) - 90)));
    const clip = { x: cx - CROP.w / 2, y: cy - CROP.h / 2, width: CROP.w, height: CROP.h };
    // A frame before the effect (the clean ground).
    await page.evaluate(() => window.__fx.at(0)); await frames(page, 4);
    const cells = [];
    for (const age of FRAMES) {
      await page.evaluate(a => window.__fx.at(a), age);
      await page.waitForFunction(a => window.__fx.state().age >= a - 1e-6, age, { timeout: 60000 });
      await frames(page, 3);
      const full = join(out, `${name}-full-${String(age).replace('.', '_')}s.png`), crop = join(out, `${name}-${String(age).replace('.', '_')}s.png`);
      await page.screenshot({ path: full });
      await page.screenshot({ path: crop, clip });
      cells.push({ file: crop, label: `${age} s` });
      console.log(`fxBench: ${crop}`);
    }
    await compose(cells, 4, CROP.w * 0.75, CROP.h * 0.75, join(out, `${name}-contact.png`), `Treatment ${name}: one effect over its life (crop of 1366×768, the game's camera and grade)`);
    if (ref) {
      const pick = cells.filter(c => /\b(0\.25|1|2) s/.test(c.label));
      await compose([{ file: ref, label: 'reference' }, ...pick], 4, 420, 300, join(out, `${name}-vs-ref.png`), `Treatment ${name} beside the reference`);
    }
    console.log(`fxBench: ${join(out, `${name}-contact.png`)}`);
    await page.close();
  } else if (cmd === 'seq') {
    const name = a1, out = a2, from = Number(a3 ?? 1), n = Number(a4 ?? 30); mkdirSync(out, { recursive: true });
    const page = await benchPage(name, Number(process.env.FX_RUNG ?? 0));
    const centre = await page.evaluate(() => { const s = window.__fx.state(); return window.__strike.screenOf(s.spot.x, s.spot.y); });
    const cx = Math.round(Math.min(W - CROP.w / 2, Math.max(CROP.w / 2, centre?.x ?? W / 2))), cy = Math.round(Math.min(H - CROP.h / 2, Math.max(CROP.h / 2, (centre?.y ?? H / 2) - 90)));
    const clip = { x: cx - CROP.w / 2, y: cy - CROP.h / 2, width: CROP.w, height: CROP.h };
    await page.evaluate(() => window.__fx.at(0)); await frames(page, 4);
    await page.evaluate(a => window.__fx.at(a), from);
    await page.waitForFunction(a => window.__fx.state().age >= a - 1e-6, from, { timeout: 60000 });
    // (Held: from here every drawn frame is a 60th of a second of play, and nothing is drawn between the shots.)
    await page.evaluate(() => { window.__gate = true; });
    await page.waitForTimeout(200);
    await page.evaluate(t => window.__fx.at(t), from + n / 60 + 1);
    const cells = [];
    for (let k = 0; k < n; k++) {
      const f0 = await page.evaluate(() => window.__strike.frames());
      await page.evaluate(() => window.__step());
      await page.waitForFunction(f => window.__strike.frames() > f, f0, { timeout: 30000, polling: 5 });
      await page.waitForTimeout(60);
      const age = await page.evaluate(() => window.__fx.state().age);
      const file = join(out, `${name}-f${String(k).padStart(2, '0')}.png`);
      await page.screenshot({ path: file, clip });
      cells.push({ file, label: `${k}: ${age.toFixed(3)} s` });
    }
    await compose(cells, 6, CROP.w * 0.5, CROP.h * 0.5, join(out, `${name}-seq.png`), `Treatment ${name}: ${n} consecutive frames at 60 fps from ${from} s`);
    console.log(`fxBench: ${join(out, `${name}-seq.png`)}`);
    await page.close();
  } else if (cmd === 'perf') {
    const name = a1, out = a2, n = Number(a3 ?? 20), every = Number(a4 ?? 4), seconds = Number(a5 ?? 20), rung = Number(a6 ?? 0);
    mkdirSync(out, { recursive: true });
    const page = await benchPage(name, rung);
    const measure = async () => page.evaluate(async seconds => {
      const log = window.__frameLog = [], gpu = [], cpu = [];
      const t0 = performance.now();
      while (performance.now() - t0 < seconds * 1000) { await new Promise(f => setTimeout(f, 50)); const g = window.__fx.gpuMs(); if (g) gpu.push(g); cpu.push(window.__look?.cpuMs ?? 0); }
      window.__frameLog = undefined;
      const ms = []; for (let k = 0; k + 2 < log.length; k += 3) ms.push(log[k]);
      ms.sort((a, b) => a - b); gpu.sort((a, b) => a - b); cpu.sort((a, b) => a - b);
      const q = (a, p) => +(a[Math.min(a.length - 1, Math.floor(a.length * p))] ?? 0).toFixed(2);
      return { frames: ms.length, median: q(ms, 0.5), p95: q(ms, 0.95), p99: q(ms, 0.99), worst: q(ms, 1), over16: ms.filter(v => v > 16.6).length, gpuMedian: q(gpu, 0.5), gpuP95: q(gpu, 0.95), cpuMedian: q(cpu, 0.5), cpuP95: q(cpu, 0.95), rung: window.__look?.rung };
    }, seconds);
    // The empty view first (the effect's cost is the difference), then n effects at once, again every `every` s.
    await page.evaluate(() => window.__fx.clear());
    await page.waitForTimeout(1000);
    const idle = await measure();
    await page.evaluate(([n, e]) => window.__fx.busy(n, e), [n, every]);
    await page.waitForTimeout(every * 1000 * 2);
    const busy = await measure();
    await page.screenshot({ path: join(out, `${name}-busy-r${rung}.png`) });
    const r = { name, rung, n, every, idle, busy };
    writeFileSync(join(out, `${name}-perf-r${rung}.json`), JSON.stringify(r, null, 1));
    console.log(JSON.stringify(r));
    await page.close();
  } else if (cmd === 'compare') {
    const out = a1, refs = a2, rows = process.argv.slice(5).map(r => r.split('='));
    const img = f => `data:image/${f.endsWith('.webp') ? 'webp' : 'png'};base64,${readFileSync(f).toString('base64')}`;
    const refFiles = readdirSync(refs).filter(f => /\.(png|webp|jpg)$/.test(f)).sort().map(f => join(refs, f));
    const cellW = 300, cellH = 210;
    const rowHtml = ([label, dir]) => {
      const files = readdirSync(dir).filter(f => /-\d+(_\d+)?s\.png$/.test(f) && !f.includes('-full-')).sort((p, q) => Number(p.match(/-(\d+(_\d+)?)s\.png$/)[1].replace('_', '.')) - Number(q.match(/-(\d+(_\d+)?)s\.png$/)[1].replace('_', '.')));
      return `<div class="row"><div class="lab">${label}</div>${files.map(f => `<div><img src="${img(join(dir, f))}" style="width:${cellW}px;height:${cellH}px;object-fit:cover"><div class="t">${f.match(/-(\d+(_\d+)?)s\.png$/)[1].replace('_', '.')} s</div></div>`).join('')}</div>`;
    };
    const html = `<body style="margin:0;background:#1b1a17;color:#eee;font:14px system-ui;padding:8px">
      <style>.row{display:flex;gap:6px;margin-bottom:6px;align-items:flex-start}.lab{width:150px;padding-top:80px;font-weight:600}.t{padding:2px 0 0;color:#bbb}</style>
      ${refFiles.length ? `<div class="row"><div class="lab">references</div>${refFiles.map(f => `<img src="${img(f)}" style="height:230px">`).join('')}</div>` : ''}
      ${rows.map(rowHtml).join('')}</body>`;
    const page = await browser.newPage({ viewport: { width: 150 + 7 * (cellW + 6) + 24, height: 100 } });
    await page.setContent(html, { waitUntil: 'load' });
    await page.screenshot({ path: out, fullPage: true, ...(out.endsWith('.jpg') ? { type: 'jpeg', quality: 85 } : {}) });
    console.log(`fxBench: ${out}`);
  } else throw new Error('fxBench: bake | sheet | seq | perf | compare');
} finally { await browser.close(); await server.close(); }
if (failed) process.exit(1);
