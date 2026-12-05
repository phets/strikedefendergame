// The village's frame cost at the cameras the owner plays (a video game; the village look study): the look's one file
// (tools/lookGame.mjs) on a mission, headless on the GPU, vsync and the frame-rate limit off, the quality rung held
// (rung=0), running (not paused: the pause greys the grade). For each view: the camera put there, a few seconds to
// settle, then SECONDS of drawn frames from the game's own log (lookView.ts frameLog): their count, mean, median and
// 99th percentile, ms; and a shot of the view as it runs.
//
//   node tools/houseCost.mjs <look file> <out folder> <mission> <views json> [WxH 1920x1080]
//   views json: {"street-150m": {"x": 314.24, "y": -4139.5, "az": 0.8, "el": 0.62, "dist": 150}, ...}
//   SECONDS=8 SETTLE_MS=20000
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const [file, out, mission, viewsJson, size = '1920x1080'] = process.argv.slice(2);
if (!file || !out || !mission || !viewsJson) throw new Error('houseCost: node tools/houseCost.mjs <look file> <out> <mission> <views json> [WxH]');
mkdirSync(out, { recursive: true });
const [W, H] = size.split('x').map(Number), views = JSON.parse(viewsJson), SECONDS = Number(process.env.SECONDS ?? 8);
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const report = { file, mission, size, seconds: SECONDS, cost: {}, errors: [] };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => { report.errors.push(String(e)); code = 1; });
  await page.goto(`${pathToFileURL(resolve(file)).href}?rung=0&nowatch&mission=${mission}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 300000 });
  await page.waitForTimeout(Number(process.env.SETTLE_MS ?? 20000));
  if (await page.evaluate(() => window.__strike.isPaused?.() ?? false)) await page.keyboard.press('KeyP');
  await page.mouse.move(W - 4, 4);
  for (const [name, v] of Object.entries(views)) {
    await page.evaluate(c => window.__strike.lookFrom(c), { at: { x: v.x, y: v.y }, az: v.az, el: v.el, dist: v.dist });
    await page.waitForTimeout(3000);
    const r = await page.evaluate(async seconds => {
      const log = window.__frameLog = [];
      await new Promise(f => setTimeout(f, seconds * 1000));
      window.__frameLog = undefined;
      const ms = []; for (let k = 0; k + 2 < log.length; k += 3) ms.push(log[k]);
      ms.sort((a, b) => a - b);
      const n = ms.length, mean = ms.reduce((a, b) => a + b, 0) / Math.max(1, n);
      return { n, mean: +mean.toFixed(2), median: +(ms[n >> 1] ?? 0).toFixed(2), p99: +(ms[Math.floor(n * 0.99)] ?? 0).toFixed(1), draws: window.__look?.draws ?? null };
    }, SECONDS);
    report.cost[name] = r;
    await page.screenshot({ path: join(out, `${name}.png`) });
  }
} catch (e) { report.errors.push(String(e)); code = 1; }
await browser.close();
writeFileSync(join(out, 'cost.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report.cost));
process.exit(code);
