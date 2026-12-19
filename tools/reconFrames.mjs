/**
 * The ops room's recon TV's raw frames (in the strike video game; src/ui/room/roomTv.ts): the battle's ground round
 * Geisa and Point Alpha (geisa-hold) shot from high above, near straight down and a little oblique, headless on the
 * GPU against a running dev server (tools/roomLive.mjs), paused, one PNG a view. tools/reconAtlas.py then makes them
 * the black-and-white reconnaissance prints (assets/room/recon/). Run under the heavy queue:
 *
 *   node tools/reconFrames.mjs <out folder> [origin, default http://localhost:5199/]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, WEBGPU_FLAG, launchBrowser } from './lib/lookPage.mjs';

const out = process.argv[2], origin = process.argv[3] ?? 'http://localhost:5199/';
if (!out) throw new Error('reconFrames: node tools/reconFrames.mjs <out folder> [origin]');
mkdirSync(out, { recursive: true });
/** The views from the mission's opening camera's point: its offset (m, east and north), turn, tilt (rad from the ground)
 * and distance (m). */
const VIEWS = [
  { dx: 0, dy: 0, az: 0, el: 1.5, dist: 900 },
  { dx: 600, dy: 300, az: 0.4, el: 1.45, dist: 700 },
  { dx: -700, dy: 500, az: 1.2, el: 1.5, dist: 1100 },
  { dx: 300, dy: -600, az: 2.2, el: 1.2, dist: 800 },
  { dx: -400, dy: -300, az: 3.1, el: 1.5, dist: 600 },
  { dx: 1000, dy: -200, az: 4.0, el: 1.35, dist: 1000 },
  { dx: -1100, dy: -800, az: 5.0, el: 1.5, dist: 1300 },
  { dx: 200, dy: 900, az: 5.8, el: 1.25, dist: 750 },
];
const browser = await launchBrowser([...AWAKE_FLAGS, WEBGPU_FLAG]);
const report = { errors: [], views: [] };
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 960 } });
  page.on('pageerror', e => report.errors.push(String(e).slice(0, 300)));
  await page.goto(`${origin}look/game.html?mission=geisa-hold`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 300000 });
  await page.waitForTimeout(6000);
  if (!(await page.evaluate(() => window.__strike.isPaused?.() ?? false))) await page.keyboard.press('KeyP');
  const start = await page.evaluate(() => window.__strike.cameraNow());
  report.start = start;
  for (const [k, v] of VIEWS.entries()) {
    await page.evaluate(c => window.__strike.lookFrom(c), { at: { x: start.at.x + v.dx, y: start.at.y + v.dy }, az: v.az, el: v.el, dist: v.dist });
    await page.mouse.move(1276, 4);
    // (The ground's patch built round the new place first.)
    await page.waitForTimeout(5000);
    await page.screenshot({ path: join(out, `recon-raw-${k}.png`) });
    report.views.push(v);
  }
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
}
console.log(JSON.stringify(report, null, 1));
