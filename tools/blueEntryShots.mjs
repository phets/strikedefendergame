/**
 * Where our platoons come onto the table in BORDER (a video game; the owner, 2026-12-15: they appeared in the open
 * fields, "they should come from Rasdorf"; src/rules/frontArrive.ts sendPlatoon): the look's page served by vite
 * (closed at the end), headless on the GPU, opened on the try-out link `?mission=geisa-hold` and played at the
 * player's speed. Each shot moves the camera over its point at its game time (the battle runs on: a paused table is
 * drawn grey):
 *
 * - `wide-<t>`: Rasdorf and the road east of it to our line (the same frame at 2 s and 22 s);
 * - `field-22`: close over the place in the fields where the platoons used to appear;
 * - `column`: close over the lead of the first platoon sent during play, on its way from Rasdorf to the line.
 *
 * Every frame stays west of x -1000, well clear of the enemy's reserve park across the border. Each shot's game time
 * and our tanks on the road are in report.json.
 *
 *   node tools/blueEntryShots.mjs <out folder> [mission, geisa-hold]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2], MISSION = process.argv[3] ?? 'geisa-hold';
if (!out) throw new Error('blueEntryShots: node tools/blueEntryShots.mjs <out folder> [mission]');
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite();
const browser = await launchBrowser(AWAKE_FLAGS);
const report = { mission: MISSION, shots: [], errors: [] };
let code = 0;
try {
  const [width, height] = (process.env.VIEW ?? '1366x768').split('x').map(Number);
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', e => { report.errors.push(String(e)); console.error(`blueEntryShots: page error: ${e}`); code = 1; });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) report.errors.push(m.text().slice(0, 400)); });
  await page.goto(`${origin}look/game.html?mission=${MISSION}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30 && !!window.__strike.front(), null, { timeout: 300000 });
  const home = await page.evaluate(() => window.__strike.cameraNow());
  report.home = home;
  /** Shot `name` once the battle's clock is past `at` s, the camera `dist` m over (x, y) at the tilt `el`
   * (rad; the opening camera's when absent) and the opening camera's turn; `pick` instead finds the point among our
   * tanks on the road. */
  const shot = async (name, at, look) => {
    await page.waitForFunction(t => window.__strike.time() >= t, at, { timeout: 240000, polling: 50 });
    const front = await page.evaluate(() => window.__strike.front());
    const onRoad = front.tanks.filter(t => t.side === 'ours' && t.isOnRoad).map(t => ({ id: t.id, x: Math.round(t.x), y: Math.round(t.y) }));
    const tank = look.pick ? onRoad.find(look.pick) : null;
    if (look.pick && !tank) { console.log(`blueEntryShots: ${name}: no such tank on the road`); return; }
    const x = tank?.x ?? look.x, y = tank?.y ?? look.y;
    await page.evaluate(c => window.__strike.lookFrom(c), { at: { x, y }, az: home.az, el: look.el ?? home.el, dist: look.dist });
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(out, `${name}.png`) });
    const row = { name, time: await page.evaluate(() => window.__strike.time()), at: { x, y }, on: tank?.id ?? null, onRoad };
    report.shots.push(row);
    console.log(`blueEntryShots: ${JSON.stringify(row)}`);
  };
  const WIDE = { x: -2050, y: -3980, dist: 1700, el: 0.75 };
  await shot('wide-02', 2, WIDE);
  await shot('field-21', 21, { x: -1642, y: -3948, dist: 600, el: 0.75 });
  await shot('wide-22', 22, WIDE);
  // (The first platoon sent during play, p3 or later, once its lead is out of Rasdorf's houses.)
  await shot('column', 55, { pick: t => /^p[3-9]-0$/.test(t.id), dist: 500, el: 0.65 });
  await shot('wide-60', 60, WIDE);
} catch (e) {
  report.errors.push(String(e));
  console.error(`blueEntryShots: ${e}`);
  code = 1;
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
  await server.close();
}
process.exit(code);
