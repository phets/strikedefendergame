/**
 * A front mission's line under a gun's call (a video game; src/game/aimView.ts lineUnitsNear): the look's page served
 * by vite, headless on the GPU; front-1 played to `at` s, paused, the HOG picked and the pointer moved over the enemy's
 * line, then a strafe drawn across it; a shot of each, to check every enemy vehicle near the pointer has its bullseye.
 *
 *   node tools/aimLineShot.mjs <out folder> [at, s, default 70]
 *
 * @module
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2], at = Number(process.argv[3] ?? 70);
if (!out) throw new Error('aimLineShot: node tools/aimLineShot.mjs <out folder> [at]');
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite();
const browser = await launchBrowser(AWAKE_FLAGS);
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('pageerror', e => errors.push(String(e).slice(0, 200)));
  await page.goto(`${origin}look/game.html?mission=front-1`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(t => (window.__strike?.time?.() ?? 0) >= t && !!window.__strike.front(), at, { timeout: 420000, polling: 250 });
  await page.keyboard.press('Space');
  await page.evaluate(() => { window.__strike.setMoney(9999); window.__strike.pickType('hog'); });
  await page.waitForTimeout(600);
  // (The enemy's line on the screen: the middle of its vehicles standing in it.)
  const line = await page.evaluate(() => {
    const pts = window.__strike.lineOnScreen();
    return pts.length ? { x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length, n: pts.length } : null;
  });
  console.log('aimLineShot: enemy line on screen', JSON.stringify(line));
  const p = line ?? { x: 800, y: 450 };
  await page.mouse.move(p.x, p.y, { steps: 6 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(out, 'hover.png') });
  await page.mouse.move(p.x - 90, p.y + 20, { steps: 4 });
  await page.mouse.down();
  await page.mouse.move(p.x + 90, p.y - 20, { steps: 20 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(out, 'drawn.png') });
  await page.mouse.up();
} finally {
  console.log('aimLineShot: page errors', errors.length, errors.slice(0, 3).join(' / '));
  await browser.close();
  await server.close();
}
