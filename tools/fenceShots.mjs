/**
 * The border fence broken where a vehicle drives through it, pictured in the game (a video game; src/rules/fence.ts,
 * src/render/props/fenceFall.ts): the look's page served by vite (closed at the end), headless on the GPU, opened on
 * `?mission=<MISSION>` (geisa-nw by default) and left to play at four times the speed with no call; the fence, close
 * up, where the first crossing the rules keep in the same battle meets it (`AT=x,y,t`, m and s; geisa-nw's by default):
 * standing a few seconds before it, falling, broken just after, and still down later. The clock is held still for each shot.
 * Each shot's game time and the crossing are in report.json.
 *
 *   node tools/fenceShots.mjs <out folder>
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2], MISSION = process.env.MISSION ?? 'geisa-nw', DIST = Number(process.env.DIST ?? 55);
if (!out) throw new Error('fenceShots: node tools/fenceShots.mjs <out folder>');
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite();
const browser = await launchBrowser(AWAKE_FLAGS);
const report = { mission: MISSION, shots: [], errors: [] };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  page.on('pageerror', e => { report.errors.push(String(e)); console.error(`fenceShots: page error: ${e}`); code = 1; });
  await page.goto(`${origin}look/game.html?mission=${MISSION}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30 && !!window.__strike.front(), null, { timeout: 300000 });
  // (Where the first crossing will be, from the rules' own run of the same battle: AT=x,y,t, else the default's.)
  const [x, y, t] = (process.env.AT ?? '-838,-3958,70').split(',').map(Number);
  await page.evaluate(() => window.__strike.setSpeed(4));
  /** A shot named `name` once the battle's clock is past `at` s, `dist` m over the crossing. */
  const shot = async (name, at) => {
    await page.waitForFunction(q => window.__strike.time() >= q, at, { timeout: 300000, polling: 50 });
    await page.evaluate(() => window.__strike.setSpeed(0.0001));
    await page.evaluate(([px, py, d]) => { const c = window.__strike.cameraNow(); window.__strike.lookFrom({ ...c, at: { x: px, y: py }, dist: d, el: 0.55, az: 0.6 }); }, [x, y, DIST]);
    await page.waitForTimeout(900);
    await page.screenshot({ path: join(out, `${name}.png`) });
    const row = { name, time: await page.evaluate(() => window.__strike.time()), at: [x, y] };
    report.shots.push(row);
    console.log(`fenceShots: ${JSON.stringify(row)}`);
    await page.evaluate(() => window.__strike.setSpeed(4));
  };
  await shot('1-before', t - 8);
  await shot('2-falling', t + 0.4);
  await shot('3-after', t + 6);
  await shot('4-later', t + 40);
} catch (e) {
  report.errors.push(String(e));
  console.error(`fenceShots: ${e}`);
  code = 1;
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
  await server.close();
}
process.exit(code);
