/**
 * A busy battle's frame on this machine, and the scene walks in it (in the strike video game; the walks' cut,
 * 2026-12-09): the game served by vite (unminified, so the profile names three's functions), a mission played fast with
 * 30 calls on the lead column, then at x1 on the lead column's camera at a preset:
 *   - the walks a frame (`__strike.walkCensus`: the world's render calls, the objects three's matrix and cull walks
 *     visit, by container);
 *   - the frames' own pace, uncapped, over PACE_S s: median, p95, and the frames over 13 and over 16.6 ms;
 *   - a sampled CPU profile of PROFILE_S s: ms a frame inside the walks and the marks' upload (with all they call), and
 *     the busiest functions by their own time;
 *   - a battle frame, paused (`<prefix>-<round>.png`).
 * Run it through the heavy queue.
 *
 *   node tools/walkProfile.mjs <out prefix> [preset, 5] [mission, geisa-town] [rounds, 2]
 *
 * In the environment: `SIZE=WxH` (default 1366x768), `DPR` (default 1), `SDG_EXTRA_FLAGS` the machine's own Chrome
 * flags (lookPage.mjs). Writes `<prefix>.json` and prints each round and the rounds' medians.
 *
 * @module
 */
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, UNCAPPED_FLAGS, WEBGPU_FLAG, launchBrowser } from './lib/lookPage.mjs';

const [prefix, preset = '5', mission = 'geisa-town', roundsArg = '2'] = process.argv.slice(2);
if (!prefix) throw new Error('walkProfile: node tools/walkProfile.mjs <out prefix> [preset] [mission] [rounds]');
const DPR = Number(process.env.DPR ?? 1), [W, H] = (process.env.SIZE ?? '1366x768').split('x').map(Number), PACE_S = 20, PROFILE_S = 5;
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = ['pig', 'buff', 'hog', 'viper', 'heavy', 'light'];
/** The functions whose time is counted with everything they call (by name, the outermost call). */
const INCLUSIVE = ['updateMatrixWorld', '_projectObject', 'markUpload', 'uploadMarks', 'binShapes', 'render'];
const median = a => { const s = [...a].sort((p, q) => p - q); return s.length ? +s[Math.floor(s.length / 2)].toFixed(2) : null; };

/** A sampled profile's ms a frame: inside each of INCLUSIVE and the top functions' own time. */
function profileOf(profile, frames) {
  const byId = new Map(profile.nodes.map(n => [n.id, n])), parent = new Map();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const inclusive = Object.fromEntries(INCLUSIVE.map(k => [k, 0])), self = new Map();
  profile.samples.forEach((id, k) => {
    const dt = (profile.timeDeltas[k] ?? 0) / 1000, leaf = byId.get(id), call = leaf.callFrame;
    if (call.functionName === '(idle)') return;
    const key = `${call.functionName || '(anon)'} ${call.url.split('/').pop().replace(/\?.*$/, '')}:${call.lineNumber}`;
    self.set(key, (self.get(key) ?? 0) + dt);
    const seen = new Set();
    for (let n = id; n !== undefined; n = parent.get(n)) { const name = byId.get(n).callFrame.functionName; if (name in inclusive && !seen.has(name)) { seen.add(name); inclusive[name] += dt; } }
  });
  const perFrame = ms => +(ms / Math.max(1, frames)).toFixed(3);
  return {
    frames,
    inclusive: Object.fromEntries(Object.entries(inclusive).map(([k, v]) => [k, perFrame(v)])),
    top: [...self.entries()].sort((p, q) => q[1] - p[1]).slice(0, 30).map(([k, v]) => [k, perFrame(v)]),
  };
}

const server = await createServer({ root: ROOT, logLevel: 'warn', server: { port: 0, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await launchBrowser([...AWAKE_FLAGS, ...UNCAPPED_FLAGS, COVERED_AWAKE_FLAG, WEBGPU_FLAG]);
const report = { mission, preset, size: `${W}x${H}@${DPR}`, rounds: [], errors: [] };
try {
  for (let round = 0; round < Number(roundsArg); round++) {
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
    const page = await context.newPage();
    page.on('pageerror', e => report.errors.push(`${round}: ${String(e).slice(0, 300)}`));
    page.on('console', msg => { if (msg.type() === 'error') report.errors.push(`${round} console: ${msg.text().slice(0, 300)}`); });
    await page.goto(`${base}/look/game.html?mission=${mission}&testSpeed=8&rung=${preset}`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 }).catch(e => { console.log('no frames:', JSON.stringify(report.errors.slice(0, 8))); throw e; });
    await page.keyboard.press(']');
    const struck = await page.evaluate(async types => {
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
    await page.waitForTimeout(3000);
    await page.evaluate(() => window.__strike.lookAtLead());
    await page.waitForTimeout(2000);
    const row = { round, struck, time: await page.evaluate(() => +window.__strike.time().toFixed(1)) };
    row.walks = await page.evaluate(() => window.__strike.walkCensus(8));
    row.draws = await page.evaluate(() => window.__strike.frameStats()?.draws ?? null);
    row.pace = await page.evaluate(seconds => new Promise(done => {
      const g = []; let last = performance.now(); const t0 = last;
      const tick = () => {
        const now = performance.now(); g.push(now - last); last = now;
        if (now - t0 < seconds * 1000) { requestAnimationFrame(tick); return; }
        g.sort((p, q) => p - q);
        done({ frames: g.length, median: +g[g.length >> 1].toFixed(2), p95: +g[Math.floor(g.length * 0.95)].toFixed(2), over13: g.filter(v => v > 13).length, over16: g.filter(v => v > 16.6).length, over13Share: +(g.filter(v => v > 13).length / g.length * 100).toFixed(1), over16Share: +(g.filter(v => v > 16.6).length / g.length * 100).toFixed(1) });
      };
      requestAnimationFrame(tick);
    }), PACE_S);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
    const f0 = await page.evaluate(() => window.__strike.frames());
    await cdp.send('Profiler.start');
    await page.waitForTimeout(PROFILE_S * 1000);
    const { profile } = await cdp.send('Profiler.stop');
    const f1 = await page.evaluate(() => window.__strike.frames());
    await cdp.detach();
    row.profile = profileOf(profile, f1 - f0);
    await page.keyboard.press('KeyP');
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${prefix}-${round}.png` });
    console.log(JSON.stringify({ round, struck, time: row.time, draws: row.draws, pace: row.pace, walks: { renders: row.walks?.renders, matrixVisits: row.walks?.matrixVisits, cullVisits: row.walks?.cullVisits, objects: row.walks?.objects, autoMatrix: row.walks?.autoMatrix }, inclusive: row.profile.inclusive }));
    report.rounds.push(row);
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}
const r = report.rounds;
report.medians = {
  median: median(r.map(x => x.pace.median)), p95: median(r.map(x => x.pace.p95)), over13Share: median(r.map(x => x.pace.over13Share)), over16Share: median(r.map(x => x.pace.over16Share)),
  inclusive: Object.fromEntries(INCLUSIVE.map(k => [k, median(r.map(x => x.profile.inclusive[k]))])),
};
writeFileSync(`${prefix}.json`, JSON.stringify(report, null, 1));
console.log('medians', JSON.stringify(report.medians), 'errors', JSON.stringify(report.errors));
