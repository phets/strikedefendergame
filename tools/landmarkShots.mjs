/**
 * A landmark's fall pictured (a video game; src/render/destruction/landmarkFall.ts): the look's one file
 * (tools/lookGame.mjs) on a mission started at once by the page's address, headless on the GPU, paused, the camera
 * put over each place given (its point, turn, tilt and distance, as window.__strike.lookFrom takes them), the landmark
 * LANDMARK (window.__landmarks's names: church, summit:<structure>) felled and held at each time given (FALL_AT, s).
 *
 *   node tools/landmarkShots.mjs <look file> <out folder> <label> <mission> <views json> [query, rung=0] [WxH, 1920x1080]
 *   views json: {"name": {"x": -768, "y": 6767, "az": 2.36, "el": 0.75, "dist": 450}, ...}
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, launchBrowser, lookFileUrl, watchErrors } from './lib/lookPage.mjs';

const [file, out, label, mission, viewsJson, query = 'rung=0', size = '1920x1080'] = process.argv.slice(2);
const AT = (process.env.FALL_AT ?? '0,0.8,1.6,3.5,8,20').split(',').map(Number), LANDMARK = process.env.LANDMARK ?? 'church';
if (!file || !out || !label || !mission || !viewsJson) throw new Error('landmarkShots: node tools/landmarkShots.mjs <look file> <out folder> <label> <mission> <views json> [query] [WxH]');
mkdirSync(out, { recursive: true });
const [W, H] = size.split('x').map(Number), views = JSON.parse(viewsJson);
const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG]);
const report = { label, mission, query, shots: [], errors: [] };
let code = 0, watch;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  watch = watchErrors(page, { tag: 'landmarkShots', errors: report.errors, limit: 300 });
  await page.goto(lookFileUrl(file, `${query}&mission=${mission}`), { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 300000 });
  // (SETTLE_MS: a wait for the world to be laid in around the place before the shots; the patch is built in steps.)
  await page.waitForTimeout(Number(process.env.SETTLE_MS ?? 0));
  if (!(await page.evaluate(() => window.__strike.isPaused?.() ?? false))) await page.keyboard.press('KeyP');
  for (const [name, v] of Object.entries(views)) {
    await page.evaluate(c => window.__strike.lookFrom(c), { at: { x: v.x, y: v.y }, az: v.az, el: v.el, dist: v.dist });
    await page.mouse.move(W - 4, 4);
    for (const t of AT) {
      // (LANDMARK=none: the place as it stands, nothing felled.)
      if (LANDMARK !== 'none') await page.evaluate(([n, s]) => { window.__landmarks.fall(n); window.__landmarks.at(s); }, [LANDMARK, t]);
      await page.waitForTimeout(1500);
      await page.screenshot({ path: join(out, `${label}-${name}-${t}s.png`) });
      report.shots.push(`${name}-${t}s`);
    }
  }
} catch (e) { report.errors.push(String(e)); code = 1; }
await browser.close();
if (watch?.failed) code = 1;
writeFileSync(join(out, `${label}.json`), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report));
process.exit(code);
