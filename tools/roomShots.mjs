// MOCK (mock/map-room only; a video game's chapter screen): the map room pictured. Vite serves the look's page, headless
// Chrome on the GPU opens it with `?room` and a seeded save, then the clock is held and stepped so the motion is even:
//   on Geisa's table; pull out to the room; Lübeck Bay unlocks (lamp, paint, board); zoom to it.
//   node tools/roomShots.mjs <out folder> [WxH] [fps]
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const out = process.argv[2], [W, H] = (process.argv[3] ?? '1280x720').split('x').map(Number), fps = Number(process.argv[4] ?? 12);
if (!out) throw new Error('roomShots: node tools/roomShots.mjs <out folder> [WxH] [fps]');
mkdirSync(join(out, 'frames'), { recursive: true });
const SEEDED = { version: 1, currency: 690, unlocked: ['hog', 'light', 'viper', 'heavy'], missions: { 'geisa-1': { won: true, stars: [true, true, true], bestKills: 900 }, 'geisa-2': { won: true, stars: [true, true, false], bestKills: 1200 }, 'geisa-3': { won: true, stars: [true, false, true], bestKills: 1500 } } };
const server = await createServer({ configFile: false, root: '.', base: './', publicDir: false, logLevel: 'warn', server: { port: 5394, strictPort: false, host: '127.0.0.1' } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}/look/game.html`;
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--enable-unsafe-webgpu', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => console.error(`roomShots: page error: ${e}`));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) console.error(`roomShots: ${m.text()}`); });
  await page.addInitScript(s => { localStorage.setItem('strikedefender.progress.v1', JSON.stringify(s)); }, SEEDED);
  await page.goto(`${base}?room`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  console.log(`roomShots: built in ${await page.evaluate(() => window.__table.builtMs)} ms`);
  await page.waitForTimeout(1500);
  const t0 = 10;
  let k = 0, t = t0;
  const step = async (seconds, still) => {
    for (let n = Math.round(seconds * fps); n > 0; n--) {
      t += 1 / fps;
      await page.evaluate(async sec => { window.__table.at(sec); await window.__table.frames(1); }, t);
      await page.screenshot({ path: join(out, 'frames', `room-${String(++k).padStart(3, '0')}.png`) });
    }
    if (still) { await page.screenshot({ path: join(out, `${still}-${W}.png`) }); console.log(`roomShots: ${still}`); }
  };
  await page.evaluate(sec => window.__table.at(sec), t);
  await page.evaluate(() => window.__table.room(0, 0.01));
  await step(0.6, 'room-table');
  await page.evaluate(() => window.__table.room('room', 2.4));
  await step(3.0, 'room-locked');
  await page.evaluate(() => window.__table.unlock(1));
  await step(3.0, 'room-open');
  await page.evaluate(() => window.__table.room(1, 2.2));
  await step(2.8, 'room-luebeck');
  console.log(`roomShots: ${k} frames`);
} finally {
  await browser.close();
  await server.close();
}
