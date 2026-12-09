/**
 * The bullseye's steel plate pictured in the game (a video game; src/ui/bullseyePlate.ts): the look's page served by
 * vite (closed at the end), headless on the GPU, at 1366 × 768; the mission's battle opened (?mission=) and paused, the marks' sample of the plate (src/ui/marksSample.ts, ?marksSample=plate: a row for each kind
 * of bullseye, in hand, a front hit, a side hit, a pass along a line) laid round the position (inside the marks' ground, so every mark lies on it), shot
 * from the battle's distance and close (plate-battle.png, plate-close.png). The sibling of tools/pickShots.mjs, which
 * pictures the bullseyes in play.
 *
 *   node tools/plateShots.mjs <out folder> [query, rung=4] [mission, geisa-1]
 *
 * @module
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, launchBrowser, seedSave, startVite, wonSave } from './lib/lookPage.mjs';

const out = process.argv[2], query = process.argv[3] ?? 'rung=4', mission = process.argv[4] ?? 'geisa-1';
if (!out) throw new Error('plateShots: node tools/plateShots.mjs <out folder> [query] [mission]');
mkdirSync(out, { recursive: true });
const [VW, VH] = [1366, 768];
const { server, origin } = await startVite();
const browser = await launchBrowser(AWAKE_FLAGS);
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on('pageerror', e => { console.error(`plateShots: page error: ${e}`); code = 1; });
  await seedSave(page, wonSave(['geisa-1', 'geisa-2', 'geisa-3', 'geisa-4']));
  await page.goto(`${origin}look/game.html?marksSample=plate&mission=${mission}&${query}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 240000 });
  if (!(await page.evaluate(() => window.__strike.isPaused()))) await page.keyboard.press('Space');
  await page.mouse.move(VW - 30, VH - 30);
  for (const [name, dist] of [['plate-battle', 600], ['plate-close', 260]]) {
    await page.evaluate(d => window.__strike.lookAtPosition(d), dist);
    await page.waitForTimeout(900);
    await page.screenshot({ path: join(out, `${name}.png`) });
    console.log(`plateShots: ${name}`);
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(code);
