/**
 * The operations room's UNITS sheet pictured from its gallery (in the strike video game; the ops-room main screen,
 * `?room=ops`, P9): the look's game page served by Vite, headless on the GPU, a save with 1000 funds and the starting
 * units, opened on the chapter's table with the opening off; UNITS pressed on the left screen's list (the sheet down on
 * the middle screen), shot at 1920 x 1080; then VIPER pressed on the sheet, shot again. The funds and the units owned
 * before and after, and the errors, in report.json. Run under the heavy queue:
 *
 *   node tools/roomUnitsShots.mjs <out folder>
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, SAVE_KEY, WEBGPU_FLAG, launchBrowser, seedSave, startVite, wonSave } from './lib/lookPage.mjs';

const out = process.argv[2];
if (!out) throw new Error('roomUnitsShots: node tools/roomUnitsShots.mjs <out folder>');
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite({ port: 5432, hmr: false });
const browser = await launchBrowser([...AWAKE_FLAGS, WEBGPU_FLAG]);
const errors = [], report = { errors };
/** The save as the game keeps it now: its funds and the units owned. */
const saved = page => page.evaluate(k => { const g = JSON.parse(localStorage.getItem(k) ?? '{}'); return { currency: g.currency, unlocked: g.unlocked }; }, SAVE_KEY);
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  await seedSave(page, wonSave([], { currency: 1000, unlocked: ['hog', 'light'] }));
  await page.goto(`${origin}look/game.html?opening=off&room=ops`, { waitUntil: 'commit', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready && window.__table?.view === 'table', null, { timeout: 240000 });
  await page.waitForTimeout(4000);
  const units = page.locator('.board-presses [data-do="units"]');
  if (!(await units.count())) throw new Error('no UNITS on the left screen\'s list');
  await units.first().click();
  await page.waitForTimeout(3500);
  await page.mouse.move(5, 5);
  await page.waitForTimeout(500);
  report.before = await saved(page);
  await page.screenshot({ path: join(out, 'units-before-1920x1080.png') });
  const viper = page.locator('.board-presses [data-do="unit:viper"]');
  if (!(await viper.count())) throw new Error('no VIPER on the UNITS sheet');
  await viper.first().click();
  await page.waitForTimeout(1500);
  await page.mouse.move(5, 5);
  await page.waitForTimeout(500);
  report.after = await saved(page);
  await page.screenshot({ path: join(out, 'units-after-1920x1080.png') });
  await page.close();
} catch (e) {
  errors.push(String(e).slice(0, 300));
  process.exitCode = 1;
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
  await server.close();
}
