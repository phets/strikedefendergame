/**
 * The processor's work a frame measured (in the strike video game; C2 of the graphics plan, 2026-12-06): the game
 * served by vite (unminified, so the profile names three's functions), one page a mission, played fast with strikes
 * on the lead column, paused; then at that one tick, in each camera:
 * still matrices held and let move (`__strike.setStillMatrices`, as before C2), alternating, each twice (the scene
 * settles after the strikes), each read as:
 *   - `pace`: the frames' own interval, uncapped (median of SAMPLES);
 *   - `objects` / `autoMatrix`: the scene's objects, and those whose matrix three composes again every walk;
 *   - a sampled CPU profile over PROFILE_MS: ms a frame inside `updateMatrixWorld` (the scene's matrix walk, every
 *     render call), inside the renderer's `render`, and the busiest functions by their own time;
 * then the same with the clock running at x1 (`play`), where the shadows draw again every frame. `draws`: the
 * renderer's draw calls in a frame.
 *
 *   node tools/matrixCpu.mjs <out prefix> <dpr>
 *
 * Cameras: geisa-1 after the strikes, `battle` (the opening's); harz-2 after the strikes, `dam` (the lead column's,
 * the DAM late wave). 1920x1080 at the given device pixel ratio. `MISSION=<id>` in the environment: that mission only.
 * Writes `<prefix>-1920x1080@<dpr>.json`.
 *
 * @module
 */
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, UNCAPPED_FLAGS, WEBGPU_FLAG, launchBrowser } from './lib/lookPage.mjs';

const [prefix, dprArg = '1'] = process.argv.slice(2);
if (!prefix) throw new Error('matrixCpu: node tools/matrixCpu.mjs <out prefix> <dpr>');
const DPR = Number(dprArg), W = 1920, H = 1080, SAMPLES = 90, PROFILE_MS = 3000;
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MISSIONS = {
  'geisa-1': { strikes: 30, untilS: 200, camera: ['battle', 'start'] },
  'harz-2': { strikes: 30, untilS: 300, camera: ['dam', 'lead'] },
};
const TYPES = ['pig', 'buff', 'hog', 'viper', 'heavy', 'light'];
/** The functions whose time is counted with everything they call (by name, the first on the stack). */
const INCLUSIVE = ['updateMatrixWorld', 'render', '_renderScene', '_projectObject', 'update'];
/** Still matrices on (the change) and off (as before), alternating: the scene settles after the strikes. */
const ORDER = [true, false, true, false];
const median = a => { const s = [...a].sort((p, q) => p - q); return s.length ? +s[Math.floor(s.length / 2)].toFixed(2) : null; };

/** A sampled profile's ms a frame: inside each of INCLUSIVE (outermost call only) and the top functions' own time. */
function profileOf(profile, frames) {
  const byId = new Map(profile.nodes.map(n => [n.id, n])), parent = new Map();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const inclusive = Object.fromEntries(INCLUSIVE.map(k => [k, 0])), self = new Map();
  let total = 0;
  profile.samples.forEach((id, k) => {
    const dt = (profile.timeDeltas[k] ?? 0) / 1000;
    total += dt;
    const leaf = byId.get(id), key = `${leaf.callFrame.functionName || '(anon)'} ${leaf.callFrame.url.split('/').pop()}:${leaf.callFrame.lineNumber}`;
    self.set(key, (self.get(key) ?? 0) + dt);
    const seen = new Set();
    for (let n = id; n !== undefined; n = parent.get(n)) { const name = byId.get(n).callFrame.functionName; if (name in inclusive && !seen.has(name)) { seen.add(name); inclusive[name] += dt; } }
  });
  const perFrame = ms => +(ms / Math.max(1, frames)).toFixed(3);
  return {
    frames, totalMs: +total.toFixed(0),
    inclusive: Object.fromEntries(Object.entries(inclusive).map(([k, v]) => [k, perFrame(v)])),
    top: [...self.entries()].sort((p, q) => q[1] - p[1]).slice(0, 25).map(([k, v]) => [k, perFrame(v)]),
  };
}

const server = await createServer({ root: ROOT, logLevel: 'warn', server: { port: 0, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await launchBrowser([...AWAKE_FLAGS, ...UNCAPPED_FLAGS, COVERED_AWAKE_FLAG, WEBGPU_FLAG]);
const report = { size: `${W}x${H}@${DPR}`, samples: SAMPLES, profileMs: PROFILE_MS, views: {}, errors: [] };
try {
  for (const [mission, m] of Object.entries(MISSIONS).filter(([id]) => !process.env.MISSION || id === process.env.MISSION)) {
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
    const page = await context.newPage();
    page.on('pageerror', e => report.errors.push(`${mission}: ${String(e).slice(0, 300)}`));
    page.on('console', msg => { if (msg.type() === 'error') report.errors.push(`${mission} console: ${msg.text().slice(0, 300)}`); });
    await page.goto(`${base}/look/game.html?mission=${mission}&testSpeed=8`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
    const start = await page.evaluate(() => window.__strike.cameraNow());
    await page.keyboard.press(']');
    const struck = await page.evaluate(async ([n, untilS, types]) => {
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
    const [view, camera] = m.camera;
    if (camera === 'lead') await page.evaluate(() => window.__strike.lookAtLead());
    else await page.evaluate(s => window.__strike.lookFrom(s), start);
    await page.waitForTimeout(2500);
    const paceOf = () => page.evaluate(async n => {
      const frame = () => new Promise(r => requestAnimationFrame(r)), pace = [];
      let t = performance.now();
      while (pace.length < n) { await frame(); const now = performance.now(); pace.push(now - t); t = now; }
      return pace;
    }, SAMPLES);
    const profiled = async () => {
      const cdp = await context.newCDPSession(page);
      await cdp.send('Profiler.enable');
      await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
      const f0 = await page.evaluate(() => window.__strike.frames());
      await cdp.send('Profiler.start');
      await page.waitForTimeout(PROFILE_MS);
      const { profile } = await cdp.send('Profiler.stop');
      const f1 = await page.evaluate(() => window.__strike.frames());
      await cdp.detach();
      return profileOf(profile, f1 - f0);
    };
    const row = { mission, struck, time: await page.evaluate(() => +window.__strike.time().toFixed(1)), draws: await page.evaluate(() => window.__strike.frameStats()?.draws ?? null) };
    // (Paused at one tick: still matrices on, off, on, off; then the clock at x1, the same.)
    const read = async (on, isPlay) => {
      await page.evaluate(v => window.__strike.setStillMatrices(v), on);
      await page.waitForTimeout(1500);
      const pace = median(await paceOf()), census = await page.evaluate(() => window.__strike.matrixCensus()), profile = await profiled();
      return { on, pace, ...census, updateMatrixWorld: profile.inclusive.updateMatrixWorld, render: profile.inclusive.render, profile };
    };
    row.paused = [];
    for (const on of ORDER) row.paused.push(await read(on, false));
    await page.screenshot({ path: `${prefix}-${W}x${H}@${DPR}-${view}.png` });
    await page.keyboard.press('BracketLeft');
    await page.keyboard.press('KeyP');
    row.play = [];
    for (const on of ORDER) row.play.push(await read(on, true));
    await page.keyboard.press('KeyP');
    await page.evaluate(() => window.__strike.setStillMatrices(true));
    const brief = list => list.map(r => `${r.on ? 'held' : 'moving'} pace ${r.pace} umw ${r.updateMatrixWorld} render ${r.render} objects ${r.objects} auto ${r.autoMatrix}`);
    console.log(view, JSON.stringify({ mission, struck: row.struck, time: row.time, draws: row.draws, paused: brief(row.paused), play: brief(row.play) }, null, 1));
    report.views[view] = row;
    console.log(view, JSON.stringify({ ...row, paused: row.paused.inclusive, play: row.play.inclusive }));
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}
writeFileSync(`${prefix}-${W}x${H}@${DPR}.json`, JSON.stringify(report, null, 1));
console.log(JSON.stringify(report.errors));
