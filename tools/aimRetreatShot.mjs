/**
 * The aim over a column turned back at BORDER's call-off (a video game; src/game/columns.ts, src/game/velocities.ts):
 * the look's page served by vite, headless on the GPU and muted, `?mission=geisa-hold` at four times the speed, the
 * push broken by the test hook until the attack is called off; a few seconds on, the HOG picked, the camera over a
 * turned vehicle, the clock paused and a strafe drawn along its way ahead, then cancelled: its ghost should lie on
 * that way, back down its road, not up it.
 *
 *   node tools/aimRetreatShot.mjs <out folder>
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2];
if (!out) throw new Error('aimRetreatShot: node tools/aimRetreatShot.mjs <out folder>');
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite();
const browser = await launchBrowser(AWAKE_FLAGS);
const report = { log: [], errors: [] };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('pageerror', e => { report.errors.push(String(e)); code = 1; });
  await page.goto(`${origin}look/game.html?mission=geisa-hold`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30 && !!window.__strike.front(), null, { timeout: 300000 });
  await page.evaluate(() => window.__strike.setSpeed(4));
  for (;;) {
    await page.evaluate(() => window.__strike.breakPush());
    const s = await page.evaluate(() => ({ t: window.__strike.time(), at: window.__strike.calledOffAt(), paused: window.__strike.isPaused() }));
    if (s.at !== null || s.paused || s.t > 900) break;
    await page.waitForTimeout(150);
  }
  const at = await page.evaluate(() => window.__strike.calledOffAt());
  report.log.push({ calledOffAt: at });
  if (at === null) throw new Error('the attack was never called off');
  await page.waitForFunction(q => window.__strike.time() >= q, at + 6, { timeout: 120000, polling: 100 });
  await page.evaluate(() => window.__strike.setSpeed(1));
  // Their ways seen over two seconds of the game: where each drives.
  const before = await page.evaluate(() => window.__strike.turnedVehicles());
  const t0 = await page.evaluate(() => window.__strike.time());
  await page.waitForFunction(q => window.__strike.time() >= q, t0 + 2, { timeout: 60000, polling: 50 });
  const t1 = await page.evaluate(() => window.__strike.time()), after = await page.evaluate(() => window.__strike.turnedVehicles());
  await page.keyboard.press('Space');
  await page.evaluate(() => { window.__strike.setMoney(9999); window.__strike.pickType('hog'); });
  // Six of them, spread over the list.
  const picks = [0, 1, 2, 3, 4, 5].map(i => Math.floor((i * after.length) / 6)).filter((k, i, all) => all.indexOf(k) === i && after[k]);
  for (const [n, k] of picks.entries()) {
    const near = after[k], was = before.reduce((b, p) => (Math.hypot(p.x - near.x, p.y - near.y) < Math.hypot(b.x - near.x, b.y - near.y) ? p : b), before[0]);
    const dir = { x: (near.x - was.x) / (t1 - t0), y: (near.y - was.y) / (t1 - t0) }, speed = Math.hypot(dir.x, dir.y), u = { x: dir.x / (speed || 1), y: dir.y / (speed || 1) };
    await page.evaluate(q => { const now = window.__strike.cameraNow(); window.__strike.lookFrom({ ...now, at: { x: q.x, y: q.y }, dist: 600 }); }, near);
    await page.waitForTimeout(1200);
    // A strafe laid along its way, from 40 m behind it to 250 m on.
    const a = await page.evaluate(q => window.__strike.screenOf(q.x, q.y), { x: near.x - u.x * 40, y: near.y - u.y * 40 });
    const b = await page.evaluate(q => window.__strike.screenOf(q.x, q.y), { x: near.x + u.x * 250, y: near.y + u.y * 250 });
    const me = await page.evaluate(q => window.__strike.screenOf(q.x, q.y), near);
    report.log.push({ n, near, measured: dir, speed, screen: { me, a, b } });
    if (!a || !b) continue;
    // (A strafe drawn along its way, held, then cancelled by Escape: no call given.)
    await page.mouse.move(a.x, a.y, { steps: 4 });
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 20 });
    await page.waitForTimeout(800);
    report.log.push({ n, marks: await page.evaluate(() => window.__strike.markKinds()) });
    await page.screenshot({ path: join(out, `aim-${n}.png`) });
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await page.waitForTimeout(300);
  }
} catch (e) {
  report.errors.push(String(e?.stack ?? e));
  console.error(`aimRetreatShot: ${e?.stack ?? e}`);
  code = 1;
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
  await server.close();
}
process.exit(code);
