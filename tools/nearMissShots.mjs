/**
 * The near miss pictured in the game (a video game; src/render/units/debris.ts, wreckParts.ts): the look's page served by
 * vite (closed at the end), headless on the GPU, a save with Geisa done; the mission's battle run until a column is on
 * its road, the camera brought over its lead, which is then left no hit points, so a wreck part is thrown past the
 * camera; the battle paused at moments of its flight (AT, ms of game time after) for a shot each.
 *
 *   node tools/nearMissShots.mjs <out folder> [query, rung=0] [mission, luebeck-1]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, launchBrowser, seedSave, startVite, watchErrors, wonSave } from './lib/lookPage.mjs';

const out = process.argv[2], query = process.argv[3] ?? 'rung=0', mission = process.argv[4] ?? 'luebeck-1';
if (!out) throw new Error('nearMissShots: node tools/nearMissShots.mjs <out folder> [query] [mission]');
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite();
const browser = await launchBrowser(AWAKE_FLAGS);
const save = wonSave(['geisa-hold', 'geisa-nw', 'geisa-south', 'geisa-town']);
const report = { query, shots: {}, errors: [] };
const AT = (process.env.AT ?? '700,900,1050').split(',').map(Number);
let code = 0, watch;
try {
  const [VW, VH] = (process.env.VIEW ?? '1366x768').split('x').map(Number);
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  watch = watchErrors(page, { tag: 'nearMissShots', errors: report.errors });
  await seedSave(page, save);
  await page.goto(`${origin}look/game.html?table&${query}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  await page.evaluate(m => window.__table.pick(m), mission);
  await page.waitForFunction(() => window.__table.lamp === 'lit', null, { timeout: 300000, polling: 250 });
  await page.evaluate(m => window.__table.start(m), mission);
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
  await page.waitForFunction(() => !!window.__strike.leadIn(0), null, { timeout: 420000, polling: 500 });
  await page.waitForTimeout(Number(process.env.RUN_MS ?? 30000));
  // (The camera over the lead's place now, then the lead left no hit points: its blast in the screen's middle.)
  await page.evaluate(d => { const v = window.__strike.leadIn(0); if (v) window.__strike.lookAtPoint(v.x, v.y, d); }, Number(process.env.DIST ?? 450));
  await page.mouse.move(8, VH - 8);
  await page.waitForTimeout(1200);
  const t0 = await page.evaluate(() => { window.__strike.hurtVehicles([0]); return window.__strike.time(); });
  // (Each moment by the game's clock, the battle paused on it: a shot takes longer than the flight.)
  for (const [k, at] of AT.entries()) {
    await page.waitForFunction(([t, a]) => window.__strike.time() >= t + a / 1000, [t0, at], { timeout: 30000, polling: 'raf' });
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
    await page.screenshot({ path: join(out, `at${k}-${at}ms.png`) });
    console.log(`nearMissShots: at ${at} ms (game ${(await page.evaluate(t => window.__strike.time() - t, t0)).toFixed(2)} s)`);
    await page.keyboard.press('Space');
  }
} catch (e) { console.error(`nearMissShots: ${e?.stack ?? e}`); code = 1; }
finally {
  if (watch?.failed) code = 1;
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
  await server.close();
}
process.exit(code);
