/**
 * The BTR-80's smoke screen pictured (a video game; src/render/units/smoke.ts SCREEN, the rules' src/rules/smoke.ts):
 * the look's one file on geisa-hold with ?swap=btr80 (each wave's first T-72 a BTR-80), headless on the GPU; strikes on
 * the column's lead until a screen is fired, then the camera over it, paused, at its build-up and its full bank.
 *
 *   node tools/screenShots.mjs <look file> <out folder> [WxH, 1600x900]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, launchBrowser, lookFileUrl } from './lib/lookPage.mjs';

const [file, out, size = '1600x900'] = process.argv.slice(2);
if (!file || !out) throw new Error('screenShots: node tools/screenShots.mjs <look file> <out folder> [WxH]');
mkdirSync(out, { recursive: true });
const [W, H] = size.split('x').map(Number);
const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG]);
const report = { shots: [], errors: [] };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => { report.errors.push(String(e)); code = 1; });
  await page.goto(lookFileUrl(file, `mission=geisa-hold&swap=btr80`), { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 180000 });
  await page.waitForFunction(() => window.__strike.onMap() > 0 && window.__strike.leadIn(0) !== null, null, { timeout: 300000, polling: 250 });
  // (A gun run on the lead every few seconds until a hit lands near a BTR-80 and it fires its smoke.)
  for (let k = 0; k < 12 && !(await page.evaluate(() => Array.isArray(window.__look?.screens))); k++) {
    await page.evaluate(() => window.__strike.strikeLead('hog'));
    await page.waitForTimeout(5000);
  }
  await page.waitForFunction(() => Array.isArray(window.__look?.screens), null, { timeout: 60000, polling: 100 });
  const [, x, y, t] = await page.evaluate(() => window.__look.screens);
  report.screen = { x, y, t };
  const shoot = async name => { await page.mouse.move(W - 4, 4); await page.waitForTimeout(600); await page.screenshot({ path: join(out, `${name}.png`) }); report.shots.push(name); };
  for (const [name, after] of [['build', 2], ['bank', 10]]) {
    await page.waitForFunction(at => window.__strike.time() >= at, t + after, { timeout: 60000, polling: 16 });
    await page.keyboard.press('KeyP');
    for (const d of [250, 700]) { await page.evaluate(([a, b, c]) => window.__strike.lookAtPoint(a, b, c), [x, y, d]); await shoot(`${name}-${d}`); }
    await page.keyboard.press('KeyP');
  }
} catch (e) { report.errors.push(String(e)); code = 1; } finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report).slice(0, 400));
  await browser.close();
}
process.exit(code);
