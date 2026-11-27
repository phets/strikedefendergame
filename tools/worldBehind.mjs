// A place's world built behind the sand table (a video game; the one-page plan, part B): the table's page served by
// vite, headless on the GPU, vsync and the frame-rate limit off; while src/render/look/lookWorld.ts builds geisa's world
// on the page's renderer, every frame's time of the page (requestAnimationFrame to the next) is kept. Prints the build's
// time, its stages, and the page's frames over the build: median, p99, worst, those over 16.6 ms.
//
//   node tools/worldBehind.mjs [area] [patch]        WORLD_MAX_WORST=33 fails (exit 1) on a frame longer
//   WORLD_PROFILE=<file.cpuprofile>: a sampling CPU profile of the build
import { existsSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const [area = 'pointalpha-1985', patch = 'patch-geisa'] = process.argv.slice(2);
const server = await createServer({ server: { port: 0 }, logLevel: 'error' });
await server.listen();
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`${server.resolvedUrls.local[0]}look/game.html`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  await page.waitForTimeout(2000);
  const prof = process.env.WORLD_PROFILE, cdp = prof ? await page.context().newCDPSession(page) : null;
  if (cdp) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); }
  const r = await page.evaluate(async ({ area, patch }) => {
    const { pageGpu } = await import('/src/game/gpu.ts'), { prepareLookWorld } = await import('/src/render/look/lookWorld.ts');
    const gpu = await pageGpu(), ms = [], t0 = performance.now();
    let last = performance.now(), done = false;
    const world = prepareLookWorld(gpu, { area, patch }, new AbortController().signal);
    world.ready.then(() => { done = true; }, e => { done = true; ms.error = String(e); });
    while (!done && performance.now() - t0 < 120000) { await new Promise(f => requestAnimationFrame(f)); const n = performance.now(); ms.push(n - last); last = n; }
    const buildS = (performance.now() - t0) / 1000, sorted = [...ms].sort((a, b) => a - b), n = sorted.length;
    const stages = window.__look?.stages ?? null;
    world.dispose();
    return { buildS: +buildS.toFixed(1), frames: n, median: +sorted[n >> 1].toFixed(1), p99: +sorted[Math.floor(n * 0.99)].toFixed(1), worst: +sorted[n - 1].toFixed(1), over: ms.filter(v => v > 16.6).length, over33: ms.filter(v => v > 33).length, longest: [...ms.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => ({ at: +(ms.slice(0, k).reduce((a, b) => a + b, 0) / 1000).toFixed(1), ms: +v.toFixed(0) })), stages, error: ms.error ?? null };
  }, { area, patch });
  if (cdp) { const { profile } = await cdp.send('Profiler.stop'); writeFileSync(prof, JSON.stringify(profile)); }
  console.log(JSON.stringify({ ...r, errors: errors.slice(0, 3) }));
  const most = Number(process.env.WORLD_MAX_WORST ?? NaN);
  if (!Number.isNaN(most) && r.worst > most) code = 1;
} finally { await browser.close(); await server.close(); }
process.exit(code);
