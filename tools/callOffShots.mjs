/**
 * BORDER's attack called off, pictured in the game (a video game; src/rules/frontCallOff.ts): the look's page served
 * by vite (closed at the end), headless on the GPU and muted, opened on `?mission=geisa-hold` and played at four times
 * the speed, the push broken by the test hook (`breakPush`: its vehicles knocked out as they come on, and his line's
 * tanks on a stretch that gives) until the attack is called off, then left alone. Shots over the roads from the east
 * before the call-off, at it, while the turned columns drive off (and one close up), and the result. The turned
 * vehicles on the roads, the clock and the outcome are in report.json.
 *
 *   node tools/callOffShots.mjs <out folder>
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2];
if (!out) throw new Error('callOffShots: node tools/callOffShots.mjs <out folder>');
mkdirSync(out, { recursive: true });
/** The camera over the strip and the roads east of it (the area's m). */
const WIDE = { at: { x: 700, y: -3800 }, dist: 2300 };
const { server, origin } = await startVite();
const browser = await launchBrowser(AWAKE_FLAGS);
const report = { shots: [], log: [], errors: [] };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('pageerror', e => { report.errors.push(String(e)); console.error(`callOffShots: page error: ${e}`); code = 1; });
  await page.goto(`${origin}look/game.html?mission=geisa-hold`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30 && !!window.__strike.front(), null, { timeout: 300000 });
  const state = () => page.evaluate(() => ({ t: window.__strike.time(), calledOffAt: window.__strike.calledOffAt(), turned: window.__strike.turnedVehicles().length, onRoads: window.__strike.roadVehicles().length, paused: window.__strike.isPaused(), kills: window.__strike.kills() }));
  /** A shot named `name` from camera `c` (the clock held while it is taken). */
  const shot = async (name, c = WIDE) => {
    await page.evaluate(() => window.__strike.setSpeed(0.0001));
    await page.evaluate(q => { const now = window.__strike.cameraNow(); window.__strike.lookFrom({ ...now, ...q, at: { ...q.at } }); }, c);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(out, `${name}.png`) });
    const row = { name, ...(await state()), camera: c };
    report.shots.push(row);
    console.log(`callOffShots: ${JSON.stringify(row)}`);
    await page.evaluate(() => window.__strike.setSpeed(4));
  };
  await page.evaluate(() => window.__strike.setSpeed(4));
  // The push broken as a player would: every few tenths of a second until the attack is called off.
  let shotBefore = false;
  for (;;) {
    await page.evaluate(() => window.__strike.breakPush());
    const s = await state();
    if (s.calledOffAt !== null || s.paused || s.t > 900) break;
    if (!shotBefore && s.t > 180) { shotBefore = true; await shot('1-before'); }
    await page.waitForTimeout(150);
  }
  const at = (await state()).calledOffAt;
  report.log.push({ calledOffAt: at });
  if (at === null) throw new Error('the attack was never called off');
  await shot('2-called-off');
  /** Plays on to game time `t` (or the outcome). */
  const until = t => page.waitForFunction(q => window.__strike.time() >= q || window.__strike.isPaused(), t, { timeout: 600000, polling: 100 });
  await until(at + 12);
  const near = await page.evaluate(() => window.__strike.turnedVehicles()[0] ?? null);
  if (near) await shot('3-turned-close', { at: near, dist: 500 });
  await until(at + 30);
  await shot('4-driving-off');
  await until(at + 60);
  await shot('5-roads-emptying');
  for (let k = 0; k < 600 && !(await state()).paused; k++) await page.waitForTimeout(200);
  report.log.push({ end: await state() });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: join(out, '6-result.png') });
} catch (e) {
  report.errors.push(String(e?.stack ?? e));
  console.error(`callOffShots: ${e?.stack ?? e}`);
  code = 1;
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
  await server.close();
}
process.exit(code);
