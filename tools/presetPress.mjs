/**
 * The picture's freeze when a preset is pressed in the graphics panel, measured (in the strike video game; the preset
 * press fix, 2026-12-07): the game served by vite at the full look (`?rung=0`), played a few seconds and paused, then
 * a press put in as the panel does (`__strike.setGraphics`, which builds the preset's shaders first) while the page's
 * own frames are timed:
 *   - `freeze`: the longest gap between two of the page's frames from the press until a second after the preset is in;
 *   - `inMs`: how long the press took to be in the picture;
 *   - `during`: the page's frame intervals while the press was coming in (median and p90, ms; null when it was in at once).
 * Each press on a page of its own: its start put in, the press (its first time on that page), back to its start, and
 * the press again (its shaders built). Each page's load is timed (`loads`, s).
 *
 *   node tools/presetPress.mjs <out .json> [mission, harz-2]
 *
 * In the environment: `SIZE=WxH` (default 1920x1080), `DPR` (default 1), `SDG_EXTRA_FLAGS` (lookPage.mjs),
 * `WAIT` the ms waited between the steps (default 1000), `PRESSES` the presses as `from>to` pairs, comma-separated (default 0>1,1>2,0>2,2>0,0>5,5>0).
 *
 * @module
 */
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, UNCAPPED_FLAGS, WEBGPU_FLAG, launchBrowser } from './lib/lookPage.mjs';

const [out, mission = 'harz-2'] = process.argv.slice(2);
if (!out) throw new Error('presetPress: node tools/presetPress.mjs <out .json> [mission]');
const DPR = Number(process.env.DPR ?? 1), [W, H] = (process.env.SIZE ?? '1920x1080').split('x').map(Number);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** The wait between a press being in and the next step, ms. */
const WAIT = Number(process.env.WAIT ?? 1000);
const PRESSES = (process.env.PRESSES ?? '0>1,1>2,0>2,2>0,0>5,5>0').split(',').map(p => p.split('>').map(Number));

const server = await createServer({ root: ROOT, logLevel: 'warn', server: { port: 0, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await launchBrowser([...AWAKE_FLAGS, ...UNCAPPED_FLAGS, COVERED_AWAKE_FLAG, WEBGPU_FLAG]);
const report = { mission, size: `${W}x${H}@${DPR}`, adapter: null, loads: [], presses: [], errors: [] };
try {
  for (const [from, to] of PRESSES) {
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
    const page = await context.newPage();
    page.on('pageerror', e => report.errors.push(String(e).slice(0, 300)));
    page.on('console', msg => { if (msg.type() === 'error') report.errors.push(`console: ${msg.text().slice(0, 300)}`); });
    const t0 = Date.now();
    await page.goto(`${base}/look/game.html?mission=${mission}&rung=0`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 900000 });
    report.loads.push(+((Date.now() - t0) / 1000).toFixed(1));
    report.adapter ??= await page.evaluate(async () => { const a = await navigator.gpu?.requestAdapter(); return a ? `${a.info.vendor} ${a.info.architecture}` : null; });
    await page.waitForTimeout(5000);
    if (!(await page.evaluate(() => window.__strike.isPaused()))) await page.keyboard.press('KeyP');
    const presets = await page.evaluate(async () => (await import('/src/render/core/quality.ts')).RUNGS.map(r => ({ ...r })));
    const put = k => page.evaluate(async r => {
      const frame = () => new Promise(done => requestAnimationFrame(done));
      let last = performance.now(), worst = 0, running = true, isIn = false;
      const gaps = [];
      const tick = () => { const now = performance.now(); worst = Math.max(worst, now - last); if (!isIn) gaps.push(now - last); last = now; if (running) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      const t = performance.now();
      await window.__strike.setGraphics(r);
      const inMs = performance.now() - t;
      isIn = true;
      const sorted = gaps.sort((p, q) => p - q), during = sorted.length > 5 ? { median: Math.round(sorted[Math.floor(sorted.length / 2)]), p90: Math.round(sorted[Math.floor(sorted.length * 0.9)]) } : null;
      const until = performance.now() + 1000;
      while (performance.now() < until) await frame();
      running = false;
      return { freeze: Math.round(worst), inMs: Math.round(inMs), during };
    }, presets[k]);
    const row = { press: `${from}>${to}` };
    row.start = await put(from);
    await page.waitForTimeout(WAIT);
    row.first = await put(to);
    await page.waitForTimeout(WAIT);
    row.back = await put(from);
    await page.waitForTimeout(WAIT);
    row.again = await put(to);
    report.presses.push(row);
    console.log(JSON.stringify(row));
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}
writeFileSync(out, JSON.stringify(report, null, 1));
console.log(`loads ${report.loads.join(' ')} s, adapter ${report.adapter}, errors ${report.errors.length}`);
