/**
 * C3's CPU cut measured (in the strike video game; the owner's "C3 CPU cut first", 2026-12-07): one battle played fast
 * with 30 calls on the lead column, then run at x1, and at each preset asked the cut switched on and off in turn
 * (`__strike.setCpuCut`, src/render/core/cpuCut.ts), three times each, each reading:
 *   - `pace`: the frames' own interval, uncapped (median and p90 of SAMPLES);
 *   - a sampled CPU profile over PROFILE_MS, ms a frame: the main thread busy, and inside the battle's draw
 *     (lookView's `draw`), the unit shelf's (`drawShelf`), three's matrix walk (`updateMatrixWorld`) and the empty
 *     meshes' walk (rendererInternals.ts, its own time).
 * The battle moves on between readings, so the on and off readings interleave and the medians of each are compared.
 *
 *   node tools/cpuCut.mjs <out .json> [mission, harz-2] [preset ...]   (default presets: 5 0)
 *
 * The unit shelf is held drawing every frame (`__strike.holdShelfDrawing`: a busy wave's case, every run alike; it
 * otherwise draws only when something on it changes). In the environment: `SIZE=WxH` (default 1920x1080), `DPR`
 * (default 1), `SDG_EXTRA_FLAGS` (lookPage.mjs), `SHELF=natural` the shelf as the battle draws it, `SHADOWS=1` the sun's
 * shadow maps marked changed every frame (as presetGpu.mjs), `GPUTIME=1` the renderer's timestamps on (as
 * presetGpu.mjs's `?gputime`). Run it through the heavy queue.
 *
 * @module
 */
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, UNCAPPED_FLAGS, WEBGPU_FLAG, launchBrowser } from './lib/lookPage.mjs';

const [out, mission = 'harz-2', ...presetArgs] = process.argv.slice(2);
if (!out) throw new Error('cpuCut: node tools/cpuCut.mjs <out .json> [mission] [preset ...]');
const presets = (presetArgs.length ? presetArgs : ['5', '0']).map(Number);
const DPR = Number(process.env.DPR ?? 1), [W, H] = (process.env.SIZE ?? '1920x1080').split('x').map(Number), SAMPLES = 120, PROFILE_MS = 3000;
const ORDER = [true, false, true, false, true, false];
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = ['pig', 'buff', 'hog', 'viper', 'heavy', 'light'];
/** The functions whose time, with all they call, is read from the profile; and the one whose own time is. */
const INSIDE = { draw: /render\/look\/lookView\.ts$/, drawShelf: /ui\/shelf\/shelf\.ts$/, updateMatrixWorld: /three|deps/ };
const median = a => { const s = [...a].sort((p, q) => p - q); return +s[Math.floor(s.length / 2)].toFixed(2); };

/** The profile's ms a frame: busy, inside each of INSIDE (counted once a sample), and the walk's own. */
function profileOf(profile, frames) {
  const node = new Map(profile.nodes.map(n => [n.id, n])), parent = new Map(), own = new Map();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  profile.samples.forEach((id, k) => own.set(id, (own.get(id) ?? 0) + (profile.timeDeltas[k] ?? 0)));
  const sums = { busy: 0, walk: 0, ...Object.fromEntries(Object.keys(INSIDE).map(k => [k, 0])) };
  for (const [id, us] of own) {
    const call = node.get(id).callFrame;
    if (call.functionName === '(idle)') continue;
    sums.busy += us;
    if (/rendererInternals\.ts/.test(call.url) && /_projectObject|named|gathered/.test(call.functionName)) sums.walk += us;
    const seen = new Set();
    for (let at = id; at !== undefined; at = parent.get(at)) {
      const c = node.get(at).callFrame;
      for (const [name, file] of Object.entries(INSIDE)) if (c.functionName === name && file.test(c.url.replace(/\?.*$/, '')) && !seen.has(name)) { seen.add(name); sums[name] += us; }
    }
  }
  return Object.fromEntries(Object.entries(sums).map(([k, us]) => [k, +(us / 1000 / frames).toFixed(2)]));
}

const server = await createServer({ root: ROOT, logLevel: 'warn', server: { port: 0, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await launchBrowser([...AWAKE_FLAGS, ...UNCAPPED_FLAGS, COVERED_AWAKE_FLAG, WEBGPU_FLAG]);
const report = { mission, size: `${W}x${H}@${DPR}`, samples: SAMPLES, profileMs: PROFILE_MS, presets: {}, errors: [] };
try {
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
  const page = await context.newPage();
  page.on('pageerror', e => report.errors.push(String(e).slice(0, 300)));
  page.on('console', msg => { if (msg.type() === 'error') console.error(`console: ${msg.text().slice(0, 300)}`); });
  await page.goto(`${base}/look/game.html?mission=${mission}&testSpeed=8&rung=${presets[0]}${process.env.GPUTIME ? '&gputime' : ''}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
  await page.keyboard.press(']');
  report.struck = await page.evaluate(async types => {
    let done = 0, next = 0, k = 0;
    while (done < 30 && window.__strike.time() < 300) {
      await new Promise(r => setTimeout(r, 100));
      const t = window.__strike.time();
      if (t < next) continue;
      next = t + 3;
      window.__strike.setMoney(99999);
      if (window.__strike.strikeLead(types[k++ % types.length])) done++;
    }
    return done;
  }, TYPES);
  await page.keyboard.press('[');
  await page.evaluate(() => window.__strike.lookAtLead());
  // (The shelf held drawing every frame, a busy wave's case, unless SHELF=natural: it otherwise draws only when something
  // on it changes, and a run's shelf cost hung on the battle's moment. The sun's shadow maps marked changed every frame,
  // as presetGpu.mjs does, when SHADOWS=1.)
  report.shelf = process.env.SHELF === 'natural' ? 'natural' : 'every frame';
  if (report.shelf !== 'natural') await page.evaluate(() => window.__strike.holdShelfDrawing(true));
  report.shadowsEveryFrame = !!process.env.SHADOWS;
  if (report.shadowsEveryFrame) await page.evaluate(async () => { const { markShadowsChanged } = await import('/src/render/core/shadowWatch.ts'); const each = () => { markShadowsChanged(); requestAnimationFrame(each); }; each(); });
  report.adapter = await page.evaluate(async () => { const a = await navigator.gpu?.requestAdapter(); return a ? [a.info?.vendor, a.info?.architecture].filter(Boolean).join(' ') : null; });
  const presetsOf = await page.evaluate(async () => (await import('/src/render/core/quality.ts')).RUNGS.map(r => { const o = { ...r }; delete o.name; return o; }));
  for (const k of presets) {
    await page.evaluate(r => window.__strike.setGraphics(r), presetsOf[k]);
    await page.waitForTimeout(4000);
    const rows = [];
    for (const on of ORDER) {
      await page.evaluate(v => window.__strike.setCpuCut(v), on);
      await page.waitForTimeout(1000);
      const pace = await page.evaluate(async n => {
        const frame = () => new Promise(r => requestAnimationFrame(r)), list = [];
        let t = performance.now();
        while (list.length < n) { await frame(); const now = performance.now(); list.push(now - t); t = now; }
        return list;
      }, SAMPLES);
      const cdp = await context.newCDPSession(page);
      await cdp.send('Profiler.enable');
      await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
      const f0 = await page.evaluate(() => window.__strike.frames());
      await cdp.send('Profiler.start');
      await page.waitForTimeout(PROFILE_MS);
      const { profile } = await cdp.send('Profiler.stop');
      const frames = (await page.evaluate(() => window.__strike.frames())) - f0;
      await cdp.detach();
      const sorted = [...pace].sort((p, q) => p - q);
      const row = { on, gameS: await page.evaluate(() => +window.__strike.time().toFixed(1)), pace: median(pace), p90: +sorted[Math.floor(sorted.length * 0.9)].toFixed(2), ...profileOf(profile, frames) };
      rows.push(row);
      console.log(`preset ${k}`, JSON.stringify(row));
    }
    const sum = on => Object.fromEntries(['pace', 'p90', 'busy', 'draw', 'drawShelf', 'updateMatrixWorld', 'walk'].map(key => [key, median(rows.filter(r => r.on === on).map(r => r[key]))]));
    report.presets[k] = { rows, cut: sum(true), before: sum(false) };
    console.log(`preset ${k} cut`, JSON.stringify(report.presets[k].cut), 'before', JSON.stringify(report.presets[k].before));
  }
  await page.evaluate(() => window.__strike.setCpuCut(true));
  await context.close();
} finally {
  await browser.close();
  await server.close();
}
writeFileSync(out, JSON.stringify(report, null, 1));
console.log(JSON.stringify(report.errors));
