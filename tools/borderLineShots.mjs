/**
 * The border's dashed line pictured in the game (a video game; the owner, 2026-12-21: the line should run along the
 * fence and the patrol road, tools/bake/border.ts): the look's page served by vite (closed at the end), headless on
 * the GPU, opened on `?mission=<MISSION>` (geisa-hold by default), held still a few seconds in, then
 *   close: the line through the woods north of Point Alpha, the camera low, looking north along the fence;
 *   wide:  the whole border across the table from high above.
 * Each shot's camera is in report.json.
 *
 *   node tools/borderLineShots.mjs <out folder>
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2], MISSION = process.env.MISSION ?? 'geisa-hold';
if (!out) throw new Error('borderLineShots: node tools/borderLineShots.mjs <out folder>');
mkdirSync(out, { recursive: true });
/** The shots: where the camera looks (m, the area's frame), how far it stands, its elevation and azimuth, rad. */
const SHOTS = JSON.parse(process.env.SHOTS ?? JSON.stringify([
  { name: 'close', at: { x: -700, y: -3700 }, dist: 1700, el: 0.45, az: 0 },
  { name: 'wide', at: { x: -1000, y: -3900 }, dist: 6500, el: 1.2, az: 0 },
]));
const { server, origin } = await startVite();
const browser = await launchBrowser(AWAKE_FLAGS);
const report = { mission: MISSION, shots: [], errors: [] };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('pageerror', e => { report.errors.push(String(e)); console.error(`borderLineShots: page error: ${e}`); code = 1; });
  await page.goto(`${origin}look/game.html?mission=${MISSION}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30 && !!window.__strike.front(), null, { timeout: 300000 });
  await page.waitForFunction(() => window.__strike.time() >= 3, null, { timeout: 300000, polling: 50 });
  await page.evaluate(() => window.__strike.setSpeed(0.0001));
  for (const s of SHOTS) {
    await page.evaluate(v => { const c = window.__strike.cameraNow(); window.__strike.lookFrom({ ...c, at: v.at, dist: v.dist, el: v.el, az: v.az }); }, s);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: join(out, `${s.name}.png`) });
    report.shots.push(s);
    console.log(`borderLineShots: ${JSON.stringify(s)}`);
  }
} catch (e) {
  report.errors.push(String(e));
  console.error(`borderLineShots: ${e}`);
  code = 1;
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
  await server.close();
}
process.exit(code);
