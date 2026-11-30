// Another chapter's area pictured and timed (a video game; the Harz's mountain relief, chapter 3, 2026-11-30): the
// full-area page (look/stressArea.html: the area's woods, houses and far ground under the day's light) served by vite
// at `?place=<area>/<patch>`, headless on the GPU; for each of the place's views (src/render/look/patchPage.ts
// PLACE_VIEWS) its picture and its frames' GPU and CPU time (60 frames, every pass's timestamps).
//
//   node tools/reliefShots.mjs <area>/<patch> <out folder> [WxH, 1920x1080]
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const [place, out, size = '1920x1080'] = process.argv.slice(2);
if (!place || !out) throw new Error('reliefShots: node tools/reliefShots.mjs <area>/<patch> <out folder> [WxH]');
mkdirSync(out, { recursive: true });
const [W, H] = size.split('x').map(Number);
const server = await createServer({ configFile: false, root: '.', base: './', publicDir: false, logLevel: 'warn', server: { port: 0, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const report = { place, size, views: {}, errors: [] };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => { report.errors.push(String(e)); code = 1; });
  page.on('console', m => { if (m.type() === 'error') report.errors.push(m.text().slice(0, 300)); });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/look/stressArea.html?place=${place}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__look?.ready, null, { timeout: 400000, polling: 500 });
  report.shortfall = await page.evaluate(() => window.__look.shortfall);
  for (const v of await page.evaluate(() => window.__look.views ?? [])) {
    await page.evaluate(name => window.__look.setView(name), v);
    // (A few frames first: the woods' bands chosen, TRAA settled.)
    await page.evaluate(() => window.__look.frames(30));
    report.views[v] = await page.evaluate(() => window.__look.frames(60));
    await page.screenshot({ path: join(out, `${v}.png`) });
    console.log(v, JSON.stringify(report.views[v]).slice(0, 160));
  }
} catch (e) { report.errors.push(String(e)); code = 1; } finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
  await server.close();
}
process.exit(code);
