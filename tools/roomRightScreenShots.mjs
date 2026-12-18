/**
 * The operations room's second screen on the right (north) wall pictured from its gallery (in the strike video game;
 * the ops-room main screen, `?room=ops`; the owner, 2026-12-18: the second screen hung in front of the plotting
 * board): the look's game page served by Vite, headless on the GPU, a save with 1000 funds and the starting units,
 * opened on the chapter's table with the opening off; at 1920 x 1080 and 1366 x 768, the gallery with the screen
 * rolled up (`gallery-up-<size>.png`), then UNITS pressed on the left screen's list and shot with the UNITS sheet down
 * on the right screen (`gallery-units-<size>.png`); at the first size VIPER is pressed on that sheet too, so the
 * report shows the presses on the moved screen still work (the funds and the units owned before and after). The
 * errors in report.json. Run under the heavy queue:
 *
 *   node tools/roomRightScreenShots.mjs <out folder>
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, SAVE_KEY, WEBGPU_FLAG, launchBrowser, seedSave, startVite, wonSave } from './lib/lookPage.mjs';

const out = process.argv[2];
if (!out) throw new Error('roomRightScreenShots: node tools/roomRightScreenShots.mjs <out folder>');
mkdirSync(out, { recursive: true });
const SIZES = [[1920, 1080], [1366, 768]];
const { server, origin } = await startVite({ port: 5433, hmr: false });
const browser = await launchBrowser([...AWAKE_FLAGS, WEBGPU_FLAG]);
const errors = [], report = { errors };
/** The save as the game keeps it now: its funds and the units owned. */
const saved = page => page.evaluate(k => { const g = JSON.parse(localStorage.getItem(k) ?? '{}'); return { currency: g.currency, unlocked: g.unlocked }; }, SAVE_KEY);
try {
  for (const [w, h] of SIZES) {
    const size = `${w}x${h}`, page = await browser.newPage({ viewport: { width: w, height: h } });
    page.on('pageerror', e => errors.push(`${size}: ${String(e).slice(0, 300)}`));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(`${size}: ${m.text().slice(0, 300)}`); });
    await seedSave(page, wonSave([], { currency: 1000, unlocked: ['hog', 'light'] }));
    await page.goto(`${origin}look/game.html?opening=off&room=ops`, { waitUntil: 'commit', timeout: 180000 });
    await page.waitForFunction(() => window.__table?.ready && window.__table?.view === 'table', null, { timeout: 240000 });
    await page.waitForTimeout(4000);
    await page.mouse.move(5, 5);
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(out, `gallery-up-${size}.png`) });
    const units = page.locator('.board-presses [data-do="units"]');
    if (!(await units.count())) throw new Error(`${size}: no UNITS on the left screen's list`);
    await units.first().click();
    await page.waitForTimeout(3500);
    await page.mouse.move(5, 5);
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(out, `gallery-units-${size}.png`) });
    if (w === SIZES[0][0]) {
      report.before = await saved(page);
      const viper = page.locator('.board-presses [data-do="unit:viper"]');
      if (!(await viper.count())) throw new Error('no VIPER on the UNITS sheet');
      const box = await viper.first().boundingBox();
      report.viperPress = box && { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height) };
      await viper.first().click();
      await page.waitForTimeout(1500);
      report.after = await saved(page);
    }
    await page.close();
  }
} catch (e) {
  errors.push(String(e).slice(0, 300));
  process.exitCode = 1;
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
  await server.close();
}
