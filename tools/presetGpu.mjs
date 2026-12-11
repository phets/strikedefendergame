/**
 * The graphics settings' costs and the presets' frame times measured (in the strike video game; the presets' retuning,
 * 2026-12-07): the game served by vite (`?gputime`, with GPUTIME=1, is a development switch), one page a mission, played fast with
 * strikes on the lead column, paused; then at that one tick, from the mission's camera, each variant put in live as the
 * graphics panel does (`__strike.setGraphics`, which waits for its pipelines) and read over SAMPLES frames:
 *   - `pace`: the frames' own interval, uncapped (the larger of CPU and GPU), median, p90 and worst;
 *   - `gpu`: the renderer's timestamps summed, with `GPUTIME=1` (passTimes.ts; they miss most of the world pass's shading).
 * Paused, nothing moves, so the shadow cache (shadowWatch.ts) would keep the sun's maps and hide their cost; in play the
 * units move every frame and the maps are drawn every frame. So the maps are marked changed every frame, as in play
 * (`HELD=1` in the environment: not, the paused game's own frames). `PLAY=1`: the readings taken with the game running
 * at x1 instead (the world moves between readings; a check of the presets in play).
 * A variant is whole settings: the full look (preset 0) with its changes, or a preset as it stands in quality.ts. The
 * list is read twice, the second time backwards, with the full look between every few, after a first reading thrown
 * away (the scene settles after the strikes: g5/README.md).
 *
 *   node tools/presetGpu.mjs <out prefix> <mission> <variant> [variant ...]
 *   variant: full | p<k> (preset k) | <name>:<setting>=<0|1|number>,... from the full look, e.g. noShadows:shadows=0
 *
 * Missions: `geisa-hold` (the battle camera, the opening's) and `harz-2` (the DAM wave: the lead column's camera). In the
 * environment: `SIZE=WxH` (default 1920x1080), `DPR` (default 1), `SDG_EXTRA_FLAGS` Chrome flags of the machine's own
 * (lookPage.mjs), the page pinned at preset 0 (`?rung=0`, so a kept choice never leaks in) and its GPU memory counted
 * (each reading's `gpuMb`, the run's `peakGpuMb`, the adapter's name), `GPUTIME=1` the renderer's timestamps on (the
 * `gpu` column; off by default since they cost frame time themselves: the DAM wave at 1080p paced 4.5 ms against 3.9
 * at preset 5, 9.4 against 7.6 at 0, the C3 report), `ROUNDS` (default 2), `SHOTS=1` a shot of each
 * variant running (the pause's grey off; `<prefix>-<size>-<variant>.png`), a second of play between each, after the
 * readings.
 *
 * @module
 */
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, UNCAPPED_FLAGS, WEBGPU_FLAG, launchBrowser, trackGpuBytes } from './lib/lookPage.mjs';

const [prefix, mission, ...variantArgs] = process.argv.slice(2);
if (!prefix || !mission || !variantArgs.length) throw new Error('presetGpu: node tools/presetGpu.mjs <out prefix> <mission> <variant> [variant ...]');
const DPR = Number(process.env.DPR ?? 1), [W, H] = (process.env.SIZE ?? '1920x1080').split('x').map(Number);
const ROUNDS = Number(process.env.ROUNDS ?? 2), SAMPLES = 90, FULL_EVERY = 4;
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** The missions: how many strikes, stopped at `untilS` of the game's time (before its end), and the camera. */
const MISSIONS = { 'geisa-hold': { strikes: 30, untilS: 200, camera: 'start' }, 'harz-2': { strikes: 30, untilS: 300, camera: 'lead' } };
const m = MISSIONS[mission];
if (!m) throw new Error(`presetGpu: no mission ${mission}`);
const TYPES = ['pig', 'buff', 'hog', 'viper', 'heavy', 'light'];

/** A variant's name, and its changes from the full look or its preset. */
const variantOf = arg => {
  if (/^p\d+$/.test(arg)) return { name: arg, preset: Number(arg.slice(1)), change: {} };
  const [name, list = ''] = arg.split(':');
  const change = Object.fromEntries(list.split(',').filter(Boolean).map(kv => { const [k, v] = kv.split('='); return [k, v === '1' ? true : v === '0' ? false : Number(v)]; }));
  return { name, preset: 0, change };
};
const variants = variantArgs.map(variantOf), full = variantOf('full');
/** The order read: each round's list with the full look before it and after every FULL_EVERY, the second round
 * backwards. */
const order = [];
for (let r = 0; r < ROUNDS; r++) {
  const list = r % 2 ? [...variants].reverse() : variants;
  list.forEach((v, k) => { if (k % FULL_EVERY === 0 && v.name !== 'full') order.push(full); order.push(v); });
}
order.push(full);
const stats = a => { const s = [...a].sort((p, q) => p - q); return s.length ? { median: +s[Math.floor(s.length / 2)].toFixed(2), p90: +s[Math.floor(s.length * 0.9)].toFixed(2), worst: +s[s.length - 1].toFixed(2) } : null; };

const server = await createServer({ root: ROOT, logLevel: 'warn', server: { port: 0, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await launchBrowser([...AWAKE_FLAGS, ...UNCAPPED_FLAGS, COVERED_AWAKE_FLAG, WEBGPU_FLAG, '--enable-dawn-features=allow_unsafe_apis']);
const report = { mission, size: `${W}x${H}@${DPR}`, samples: SAMPLES, readings: [], errors: [] };
const t0 = Date.now();
try {
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
  const page = await context.newPage();
  await trackGpuBytes(page);
  page.on('pageerror', e => report.errors.push(String(e).slice(0, 300)));
  page.on('console', msg => { if (msg.type() === 'error') report.errors.push(`console: ${msg.text().slice(0, 300)}`); });
  await page.goto(`${base}/look/game.html?mission=${mission}${process.env.GPUTIME === '1' ? '&gputime' : ''}&testSpeed=8&rung=0`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
  const start = await page.evaluate(() => window.__strike.cameraNow());
  // (Played fast, a strike on the lead column every 3 s of the game's time, until enough have gone in or the time.)
  await page.keyboard.press(']');
  report.struck = await page.evaluate(async ([n, untilS, types]) => {
    let done = 0, next = 0, k = 0;
    while (done < n && window.__strike.time() < untilS) {
      await new Promise(r => setTimeout(r, 100));
      const t = window.__strike.time();
      if (t < next) continue;
      next = t + 3;
      window.__strike.setMoney(99999);
      if (window.__strike.strikeLead(types[k++ % types.length])) done++;
    }
    return done;
  }, [m.strikes, m.untilS, TYPES]);
  await page.waitForTimeout(3000);
  if (!(await page.evaluate(() => window.__strike.isPaused()))) await page.keyboard.press('KeyP');
  report.time = await page.evaluate(() => +window.__strike.time().toFixed(1));
  report.adapter = await page.evaluate(() => globalThis.__gpu?.adapter ?? null);
  if (m.camera === 'lead') await page.evaluate(() => window.__strike.lookAtLead());
  else await page.evaluate(s => window.__strike.lookFrom(s), start);
  // The presets as quality.ts has them (the page's own copy of the module).
  const presets = await page.evaluate(async () => (await import('/src/render/core/quality.ts')).RUNGS.map(r => { const o = { ...r }; delete o.name; return o; }));
  report.presets = presets;
  // (In play the units move every frame, so the sun's shadow maps are drawn every frame; paused, the shadow cache keeps
  // them (G4). Unless HELD=1, they are marked changed every frame, as in play.)
  report.moving = !process.env.HELD;
  if (report.moving) await page.evaluate(async () => { const { markShadowsChanged } = await import('/src/render/core/shadowWatch.ts'); const each = () => { markShadowsChanged(); requestAnimationFrame(each); }; each(); });
  const put = v => page.evaluate(r => window.__strike.setGraphics(r), { ...presets[v.preset], ...v.change });
  const read = () => page.evaluate(async ([n, withGpu]) => {
    const s = window.__strike, frame = () => new Promise(r => requestAnimationFrame(r));
    const gpu = []; let last = -1;
    const until = performance.now() + 20000;
    while (withGpu && gpu.length < n && performance.now() < until) { await frame(); const f = s.frames(), g = s.gpuMs(); if (f !== last && typeof g === 'number') { gpu.push(g); last = f; } }
    const pace = []; let t = performance.now();
    while (pace.length < n) { await frame(); const now = performance.now(); pace.push(now - t); t = now; }
    return { gpu, pace, stats: s.frameStats(), mb: Math.round((globalThis.__gpu?.bytes ?? 0) / 1e6), rung: window.__look?.rung ?? null };
  }, [SAMPLES, process.env.GPUTIME === '1']);
  if (process.env.PLAY) { await page.keyboard.press('['); await page.keyboard.press('KeyP'); report.play = true; }
  // (The first reading thrown away: the scene settling after the strikes.)
  await put(full); await page.waitForTimeout(4000); await read();
  for (const v of order) {
    await put(v);
    await page.waitForTimeout(1500);
    const r = await read();
    const row = { name: v.name, pace: stats(r.pace), gpu: stats(r.gpu), draws: r.stats?.draws, triangles: r.stats?.triangles, gpuMb: r.mb, rung: r.rung, at: Math.round((Date.now() - t0) / 1000) };
    if (process.env.PLAY) row.gameS = await page.evaluate(() => +window.__strike.time().toFixed(1));
    report.readings.push(row);
    console.log(JSON.stringify(row));
  }
  for (const v of process.env.SHOTS && !process.env.PLAY ? [full, ...variants.filter(x => x.name !== 'full')] : []) {
    await put(v);
    await page.keyboard.press('KeyP');
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `${prefix}-${W}x${H}@${DPR}-${v.name}.png` });
    await page.keyboard.press('KeyP');
    await page.waitForTimeout(300);
  }
  report.peakGpuMb = await page.evaluate(() => Math.round((globalThis.__gpu?.peak ?? 0) / 1e6));
  await context.close();
} finally {
  await browser.close();
  await server.close();
}
writeFileSync(`${prefix}-${W}x${H}@${DPR}.json`, JSON.stringify(report, null, 1));
console.log(JSON.stringify(report.errors));
