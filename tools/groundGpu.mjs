/**
 * The ground's GPU cost measured, and its look shot (in the strike video game; G5 of the graphics plan, 2026-12-06):
 * the game served by vite (`?gputime` is a development switch), one page a mission, played fast with strikes on the
 * lead column, paused; then at that one tick, for each camera and each graphics variant (set live, as the graphics
 * panel does: `__strike.setGraphics`), a shot and three times over SAMPLES frames (medians):
 *   - `serial`: a frame from its start to the GPU done with it (`__strike.waitGpu`), nothing overlapped: CPU + GPU;
 *   - `pace`: the frames' own interval, uncapped (the larger of CPU and GPU);
 *   - each render pass's GPU timestamps (passTimes.ts; they miss most of the world pass's shading, see g5/README.md).
 *
 *   node tools/groundGpu.mjs <out prefix> <dpr> <variant> [variant ...]
 *   variant: <name>[:<setting>=<0|1|number>,...], e.g. full:bakedFar=0 far:bakedFar=1 plain:liteGround=1
 *
 * Then, for the look gate, a shot of each variant running (the pause's grey off; `<prefix>-...-run-<variant>.png`): the
 * world moves a second between them, the ground does not.
 *
 * Cameras: geisa-hold after the strikes, `battle` (the opening's), `town300` (300 m from the position), `band` (550 m
 * from the position, lower, so the near ground's band crosses the picture), `bandLow` (520 m, low, the band across the
 * middle over open fields: its worst); harz-2 after the strikes, `dam` (the lead
 * column's). 1920x1080 at the given device pixel ratio. In the environment: `MISSION=<id>` that mission only, `SIZE=WxH`
 * another size (a stress size is a diagnostic, never play), `NOSHOTS=1` no running shots.
 *
 * @module
 */
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, UNCAPPED_FLAGS, WEBGPU_FLAG, launchBrowser } from './lib/lookPage.mjs';

const [prefix, dprArg = '1', ...variantArgs] = process.argv.slice(2);
if (!prefix || !variantArgs.length) throw new Error('groundGpu: node tools/groundGpu.mjs <out prefix> <dpr> <variant> [variant ...]');
const DPR = Number(dprArg), [W, H] = (process.env.SIZE ?? '1920x1080').split('x').map(Number), SAMPLES = 90;
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** The missions: how many strikes, stopped at `untilS` of the game's time (before its end), and their cameras
 * ('start': the opening's; 'lead': the lead column's; a number: that distance from the position, m, and its tilt). */
const MISSIONS = {
  'geisa-hold': { strikes: 30, untilS: 200, cameras: { battle: 'start', town300: { dist: 300 }, band: { dist: 550, el: 0.42 }, bandLow: { dist: 520, el: 0.2 } } },
  'harz-2': { strikes: 30, untilS: 300, cameras: { dam: 'lead' } },
};
const TYPES = ['pig', 'buff', 'hog', 'viper', 'heavy', 'light'];

/** A variant's name and its settings. */
const variantOf = arg => {
  const [name, list = ''] = arg.split(':');
  const rung = Object.fromEntries(list.split(',').filter(Boolean).map(kv => { const [k, v] = kv.split('='); return [k, v === '1' ? true : v === '0' ? false : Number(v)]; }));
  return { name, rung };
};
const variants = variantArgs.map(variantOf);
const median = a => { const s = [...a].sort((p, q) => p - q); return s.length ? +s[Math.floor(s.length / 2)].toFixed(2) : null; };

const server = await createServer({ root: ROOT, logLevel: 'warn', server: { port: 0, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await launchBrowser([...AWAKE_FLAGS, ...UNCAPPED_FLAGS, COVERED_AWAKE_FLAG, WEBGPU_FLAG, '--enable-dawn-features=allow_unsafe_apis']);
const report = { size: `${W}x${H}@${DPR}`, samples: SAMPLES, views: {}, errors: [] };
try {
  for (const [mission, m] of Object.entries(MISSIONS).filter(([id]) => !process.env.MISSION || id === process.env.MISSION)) {
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
    const page = await context.newPage();
    page.on('pageerror', e => report.errors.push(`${mission}: ${String(e).slice(0, 300)}`));
    page.on('console', msg => { if (msg.type() === 'error') report.errors.push(`${mission} console: ${msg.text().slice(0, 300)}`); });
    await page.goto(`${base}/look/game.html?mission=${mission}&gputime&testSpeed=8`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
    const start = await page.evaluate(() => window.__strike.cameraNow());
    // (Played fast, a strike on the lead column every 3 s of the game's time, until enough have gone in or the time.)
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
    const time = await page.evaluate(() => +window.__strike.time().toFixed(1));
    for (const [view, c] of Object.entries(m.cameras)) {
      report.views[view] = { mission, struck, time };
      if (c === 'lead') await page.evaluate(() => window.__strike.lookAtLead());
      else if (c === 'start') await page.evaluate(s => window.__strike.lookFrom(s), start);
      else await page.evaluate(([cam, s]) => { window.__strike.lookAtPosition(cam.dist); const now = window.__strike.cameraNow(); window.__strike.lookFrom({ ...now, az: s.az, ...(cam.el ? { el: cam.el } : {}) }); }, [c, start]);
      for (const variant of variants) {
        await page.evaluate(r => window.__strike.setGraphics(r), variant.rung);
        await page.waitForTimeout(2500);
        const row = await page.evaluate(async n => {
          const s = window.__strike, frame = () => new Promise(r => requestAnimationFrame(r));
          const passes = []; let last = -1;
          const until = performance.now() + 30000;
          while (passes.length < n && performance.now() < until) {
            await frame();
            const f = s.frames(), g = s.gpuMs(), p = s.gpuPasses();
            if (f !== last && typeof g === 'number' && Object.keys(p).length) { passes.push({ gpu: g, ...p }); last = f; }
          }
          const pace = []; let t = performance.now();
          while (pace.length < n) { await frame(); const now = performance.now(); pace.push(now - t); t = now; }
          const serial = [];
          await s.waitGpu();
          t = performance.now();
          while (serial.length < n) { await frame(); await s.waitGpu(); const now = performance.now(); serial.push(now - t); t = now; }
          return { passes, pace, serial };
        }, SAMPLES);
        const keys = [...new Set(row.passes.flatMap(p => Object.keys(p)))];
        const out = { serial: median(row.serial), pace: median(row.pace), ...Object.fromEntries(keys.map(k => [k, median(row.passes.map(p => p[k] ?? 0))])) };
        report.views[view][variant.name] = out;
        await page.screenshot({ path: `${prefix}-${W}x${H}@${DPR}-${view}-${variant.name}.png` });
        console.log(view, variant.name, JSON.stringify(out));
      }
      for (const variant of process.env.NOSHOTS ? [] : variants) {
        await page.evaluate(r => window.__strike.setGraphics(r), variant.rung);
        await page.keyboard.press('KeyP');
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `${prefix}-${W}x${H}@${DPR}-${view}-run-${variant.name}.png` });
        await page.keyboard.press('KeyP');
        await page.waitForTimeout(300);
      }
    }
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}
writeFileSync(`${prefix}-${W}x${H}@${DPR}.json`, JSON.stringify(report, null, 1));
console.log(JSON.stringify(report.errors));
