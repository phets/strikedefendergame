// The woods' scorch pictured (a video game; src/render/trees/scorch.ts): the look's one file (tools/lookGame.mjs) on a
// mission started at once by the page's address, headless on the GPU; a place in the woods found near the camera's
// middle (window.__look.isWoods), shots from close and from higher before, then bursts landed there as the battle's
// record keeps them (window.__strike.landBurst), and shots again at each time in AT (s after the bursts). MEASURE=1:
// the frames' times standing before and after (MEASURE_MS each).
//
//   node tools/scorchShots.mjs <look file> <out folder> [mission, harz-1] [query, rung=0]
//   PLACE=x,y: the place, not found; BURSTS=n (5), RADIUS=m (20).
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const [file, out, mission = 'harz-1', query = 'rung=0'] = process.argv.slice(2);
if (!file || !out) throw new Error('scorchShots: node tools/scorchShots.mjs <look file> <out folder> [mission] [query]');
mkdirSync(out, { recursive: true });
const AT = (process.env.AT ?? '3,25').split(',').map(Number), N = Number(process.env.BURSTS ?? 5), RADIUS = Number(process.env.RADIUS ?? 20);
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const report = { mission, query, place: null, frames: {}, shots: [], errors: [] };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', e => { report.errors.push(String(e)); code = 1; });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) { report.errors.push(m.text().slice(0, 400)); code = 1; } });
  await page.goto(`${pathToFileURL(resolve(file)).href}?${query}&mission=${mission}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 420000 });
  const paces = ms => page.evaluate(t => new Promise(done => { const g = []; let last = performance.now(); const t0 = last; const at = []; const tick = () => { const n = performance.now(); g.push(n - last); at.push([+(n - last).toFixed(1), Math.round(n - t0)]); last = n; if (n - t0 < t) requestAnimationFrame(tick); else { const late = at.filter(q => q[0] > 16.6).slice(0, 12); g.sort((a, b) => a - b); done({ frames: g.length, median: +g[Math.floor(g.length / 2)].toFixed(1), over: g.filter(v => v > 16.6).length, worst: +g[g.length - 1].toFixed(1), late }); } }; requestAnimationFrame(tick); }), ms);
  // The place: deep in the woods (every point 60 m round it woods too), the nearest such to the camera's middle.
  const [px, py] = (process.env.PLACE ?? '').split(',').map(Number);
  report.place = process.env.PLACE ? { x: px, y: py } : await page.evaluate(() => {
    const c = window.__strike.cameraNow().at, deep = (x, y) => [[0, 0], [60, 0], [-60, 0], [0, 60], [0, -60], [42, 42], [-42, -42], [42, -42], [-42, 42]].every(([dx, dy]) => window.__look.isWoods(x + dx, y + dy));
    for (let r = 0; r < 3000; r += 40) for (let a = 0; a < 2 * Math.PI; a += 40 / Math.max(r, 40)) { const x = c.x + r * Math.cos(a), y = c.y + r * Math.sin(a); if (deep(x, y)) return { x: Math.round(x), y: Math.round(y) }; }
    return null;
  });
  if (!report.place) throw new Error('scorchShots: no woods found near the camera');
  const p = report.place, views = { close: { el: 0.55, dist: Number(process.env.CLOSE_DIST ?? 160), az: 0.6 }, high: { el: Number(process.env.HIGH_EL ?? 1.05), dist: Number(process.env.HIGH_DIST ?? 420), az: 0.6 } };
  const shoot = async label => {
    for (const [name, v] of Object.entries(views)) {
      await page.evaluate(c => window.__strike.lookFrom(c), { at: p, ...v });
      await page.mouse.move(1916, 4);
      await page.waitForTimeout(1500);
      await page.screenshot({ path: join(out, `${name}-${label}.png`) });
      report.shots.push(`${name}-${label}`);
    }
  };
  await shoot('before');
  if (process.env.MEASURE) { await page.evaluate(c => window.__strike.lookFrom(c), { at: p, ...views.close }); report.frames.before = await paces(Number(process.env.MEASURE_MS ?? 8000)); }
  // The bursts: one at the place, the rest round it, seeded.
  // (TRACE=1: a Chrome trace of the 2 s from the bursts, for the long frames' causes.)
  if (process.env.TRACE) await browser.startTracing(page, { path: join(out, 'trace.json'), categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'v8.execute', 'disabled-by-default-v8.cpu_profiler', 'gpu', 'disabled-by-default-devtools.timeline.frame'] });
  const t0 = Date.now();
  await page.evaluate(([q, n, r]) => { for (let k = 0; k < n; k++) { const a = k * 2.399, d = k ? 25 + 12 * k : 0; window.__strike.landBurst(q.x + d * Math.cos(a), q.y + d * Math.sin(a), r * (0.8 + 0.1 * (k % 3))); } }, [p, N, RADIUS]);
  if (process.env.TRACE) { await page.waitForTimeout(Number(process.env.TRACE_MS ?? 2000)); await browser.stopTracing(); }
  // (PROBE=1: each frame for 3 s from the bursts: its interval, the layers' JavaScript, the submit, the GPU's time (with
  // ?gputime) and the draws.)
  if (process.env.PROBE_MS) await page.evaluate(ms => { window.__probeMs = ms; }, Number(process.env.PROBE_MS));
  if (process.env.PROBE) report.probe = await page.evaluate(() => new Promise(done => { const out = []; let last = performance.now(); const t0 = last; const tick = () => { const n = performance.now(), L = window.__look; out.push([Math.round(n - t0), +(n - last).toFixed(1), L.cpuMs, L.submitMs, window.__strike.gpuMs?.() ?? null, L.draws]); last = n; if (n - t0 < Number(window.__probeMs ?? 3000)) requestAnimationFrame(tick); else done(out); }; requestAnimationFrame(tick); }));
  if (process.env.MEASURE) { await page.evaluate(c => window.__strike.lookFrom(c), { at: p, ...views.close }); report.frames.after = await paces(Number(process.env.MEASURE_MS ?? 8000)); }
  // (PAUSE_AT=s,s,...: instead of AT, the game paused at each of those game times after the bursts and shot, then let go:
  // the same moments of the blasts in every build.)
  // (The pause key pressed until the game says so: a press now and then went unheard during a blast's busiest frames.)
  const setPaused = async on => { for (let k = 0; k < 10 && (await page.evaluate(() => window.__strike.isPaused())) !== on; k++) { await page.keyboard.press('KeyP'); await page.waitForTimeout(150); } };
  const pauseAt = (process.env.PAUSE_AT ?? '').split(',').filter(Boolean).map(Number);
  if (pauseAt.length) {
    const g0 = await page.evaluate(() => window.__strike.time());
    for (const t of pauseAt) {
      await page.waitForFunction(at => window.__strike.time() >= at, g0 + t, { polling: 'raf', timeout: 60000 });
      await setPaused(true);
      await shoot(`at-${t}s`);
      await setPaused(false);
    }
  }
  for (const t of pauseAt.length ? [] : AT) {
    const wait = t * 1000 - (Date.now() - t0) - 3000;
    if (wait > 0) await page.waitForTimeout(wait);
    await shoot(`after-${t}s`);
  }
} catch (e) { report.errors.push(String(e)); code = 1; }
await browser.close();
writeFileSync(join(out, 'scorch.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report));
process.exit(code);
