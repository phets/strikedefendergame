// A rung's GPU time measured (a video game; FXAA on the lowest rung, 2026-12-01): the look page served by vite (the
// GPU's timestamps are a development switch, `?gputime`), a mission started at once, held at a rung, the game paused,
// from the play camera and from nearer and lower; each view's GPU time per frame over SAMPLES frames (median, p90),
// for each query given.
//
//   node tools/rungGpu.mjs <out json> [WxH, 1920x1080] [mission, geisa-1] <query> [query ...]
//   e.g. node tools/rungGpu.mjs dist/fxaa.json 1920x1080 geisa-1 rung=5 rung=5&probe=X
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const [out, size = '1920x1080', mission = 'geisa-1', ...queries] = process.argv.slice(2);
if (!out || !queries.length) throw new Error('rungGpu: node tools/rungGpu.mjs <out json> [WxH] [mission] <query> [query ...]');
const [W, H] = size.split('x').map(Number), SAMPLES = 240;
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** The cameras: the play camera as it starts, then nearer and lower over the same point (distance share, tilt). */
const VIEWS = { play: null, near: { share: 0.45, el: 0.42 }, low: { share: 0.25, el: 0.22 } };
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const server = await createServer({ root: ROOT, logLevel: 'warn', server: { port: 0, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling', '--enable-unsafe-webgpu', '--enable-dawn-features=allow_unsafe_apis', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const report = { size, mission, samples: SAMPLES, runs: [] };
const stats = a => { const s = [...a].sort((p, q) => p - q); return { median: +s[Math.floor(s.length / 2)].toFixed(3), p90: +s[Math.floor(s.length * 0.9)].toFixed(3) }; };
try {
  for (const query of queries) {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    const run = { query, views: {}, errors: [] };
    page.on('pageerror', e => run.errors.push(String(e)));
    await page.goto(`${base}/look/game.html?${query}&mission=${mission}&gputime`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
    if (!(await page.evaluate(() => window.__strike.isPaused?.() ?? false))) await page.keyboard.press('KeyP');
    const start = await page.evaluate(() => window.__strike.cameraNow());
    for (const [name, v] of Object.entries(VIEWS)) {
      await page.evaluate(c => window.__strike.lookFrom(c), v ? { ...start, el: v.el, dist: start.dist * v.share } : start);
      await page.waitForTimeout(2500);
      const ms = await page.evaluate(async n => { const got = []; let last = -1; while (got.length < n) { await new Promise(r => requestAnimationFrame(r)); const f = window.__strike.frames(), g = window.__strike.gpuMs(); if (f !== last && typeof g === 'number') { got.push(g); last = f; } } return got; }, SAMPLES);
      // (And the frames' own intervals, the frame rate unlimited: the whole frame, GPU and all, as the ladder reads it.)
      const gaps = await page.evaluate(async n => { const got = []; let t = performance.now(); while (got.length < n) { await new Promise(r => requestAnimationFrame(r)); const now = performance.now(); got.push(now - t); t = now; } return got; }, SAMPLES);
      run.views[name] = { gpu: stats(ms), frame: stats(gaps), frames: await page.evaluate(() => window.__strike.frames()) };
    }
    report.runs.push(run);
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
writeFileSync(out, JSON.stringify(report, null, 1));
console.log(JSON.stringify(report));
