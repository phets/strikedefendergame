/**
 * The front mission pictured in the game (a video game; src/rules/front.ts, the build plan's G1): the look's page
 * served by vite (closed at the end), headless on the GPU, opened on the try-out link `?mission=front-1`; the battle
 * run until its first column is on the road, paused, and shot: the whole front from the opening camera, then closer
 * over the two lines. The marks of the held ground join these shots with their slice (U2).
 *
 *   node tools/frontShots.mjs <out folder> [query, e.g. rung=4]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2], query = process.argv[3] ?? '';
if (!out) throw new Error('frontShots: node tools/frontShots.mjs <out folder> [query]');
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite();
const browser = await launchBrowser(AWAKE_FLAGS);
const report = { query, front: null, errors: [] };
let code = 0;
try {
  const [width, height] = (process.env.VIEW ?? '1366x768').split('x').map(Number);
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', e => { report.errors.push(String(e)); console.error(`frontShots: page error: ${e}`); code = 1; });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) { report.errors.push(m.text().slice(0, 400)); console.error(`frontShots: ${m.text().slice(0, 400)}`); } });
  await page.goto(`${origin}look/game.html?mission=front-1${query ? `&${query}` : ''}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
  // The first column on its road (the mission's waves still drive it), then the clock stopped for the shots.
  await page.waitForFunction(() => window.__strike.onMap() > window.__strike.front().theirs, null, { timeout: 180000, polling: 500 });
  await page.keyboard.press('Space');
  report.front = await page.evaluate(() => window.__strike.front());
  console.log(`frontShots: ${JSON.stringify(report.front)}`);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(out, 'front.png') });
  const mid = report.front.mid;
  await page.evaluate(([x, y]) => window.__strike.lookAtPoint(x, y, 520), [mid.x, mid.y]);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: join(out, 'lines.png') });
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
  await server.close();
}
process.exit(code);
