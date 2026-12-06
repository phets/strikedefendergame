/**
 * Places on a mission's ground pictured (a video game; the Harz's dams, then the houses on steep slopes, 2026-12-01): the look's one file
 * (tools/lookGame.mjs) on a mission started at once by the page's address, headless on the GPU, paused, the camera
 * put over each place given (its point, turn, tilt and distance, as window.__strike.lookFrom takes them).
 *
 *   node tools/placeShots.mjs <look file> <out folder> <label> <mission> <views json> [query, rung=0] [WxH, 1920x1080]
 *   views json: {"name": {"x": -768, "y": 6767, "az": 2.36, "el": 0.75, "dist": 450}, ...}
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, launchBrowser, lookFileUrl, watchErrors } from './lib/lookPage.mjs';

const [file, out, label, mission, viewsJson, query = 'rung=0', size = '1920x1080'] = process.argv.slice(2);
if (!file || !out || !label || !mission || !viewsJson) throw new Error('placeShots: node tools/placeShots.mjs <look file> <out folder> <label> <mission> <views json> [query] [WxH]');
mkdirSync(out, { recursive: true });
const [W, H] = size.split('x').map(Number), views = JSON.parse(viewsJson);
const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG]);
const report = { label, mission, query, shots: [], errors: [] };
let code = 0, watch;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  watch = watchErrors(page, { tag: 'placeShots', errors: report.errors, limit: 300 });
  await page.goto(lookFileUrl(file, `${query}&mission=${mission}`), { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 300000 });
  if (!(await page.evaluate(() => window.__strike.isPaused?.() ?? false))) await page.keyboard.press('KeyP');
  for (const [name, v] of Object.entries(views)) {
    await page.evaluate(c => window.__strike.lookFrom(c), { at: { x: v.x, y: v.y }, az: v.az, el: v.el, dist: v.dist });
    await page.mouse.move(W - 4, 4);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: join(out, `${label}-${name}.png`) });
    report.shots.push(name);
  }
} catch (e) { report.errors.push(String(e)); code = 1; }
await browser.close();
if (watch?.failed) code = 1;
writeFileSync(join(out, `${label}.json`), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report));
process.exit(code);
