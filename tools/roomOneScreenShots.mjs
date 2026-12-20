/**
 * The operations room's one screen pictured from its gallery (in the strike video game; the ops-room main screen,
 * `?room=ops`; the owner, 2026-12-18: one pull-down screen does everything, the menu's list its rest, what it opens in
 * its place): the look's game page served by Vite, headless on the GPU, a save with 1000 funds and the starting units,
 * opened on the chapter's table with the opening off; at 1920 x 1080 and 1366 x 768, the gallery at rest
 * (`rest-<size>.png`: the list on the screen), then UNITS pressed on it (`units-<size>.png`: the UNITS sheet in the
 * list's place). At the first size VIPER is pressed on that sheet (the funds and units before and after), ESC brings
 * the list back, digit 1 brings a briefing onto the screen and ESC takes it off again (the panels on the screen after
 * each, by their presses' layer). The errors in report.json. Run under the heavy queue:
 *
 *   node tools/roomOneScreenShots.mjs <out folder>
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, SAVE_KEY, WEBGPU_FLAG, launchBrowser, seedSave, startVite, wonSave } from './lib/lookPage.mjs';

const out = process.argv[2];
if (!out) throw new Error('roomOneScreenShots: node tools/roomOneScreenShots.mjs <out folder>');
mkdirSync(out, { recursive: true });
const SIZES = [[1920, 1080], [1366, 768]];
const { server, origin } = await startVite({ port: 5433, hmr: false });
const browser = await launchBrowser([...AWAKE_FLAGS, WEBGPU_FLAG]);
const errors = [], report = { errors };
/** The save as the game keeps it now: its funds and the units owned. */
const saved = page => page.evaluate(k => { const g = JSON.parse(localStorage.getItem(k) ?? '{}'); return { currency: g.currency, unlocked: g.unlocked }; }, SAVE_KEY);
/** The screen's panel now (its presses' layer's class) and the words it takes. */
const panel = page => page.evaluate(() => { const l = document.querySelector('.board-presses'); return { cls: l?.className ?? null, words: [...(l?.querySelectorAll('[data-do]') ?? [])].map(e => e.dataset.do) }; });
try {
  for (const [w, h] of SIZES) {
    const size = `${w}x${h}`, page = await browser.newPage({ viewport: { width: w, height: h } });
    page.on('pageerror', e => errors.push(`${size}: ${String(e).slice(0, 300)}`));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(`${size}: ${m.text().slice(0, 300)}`); });
    await seedSave(page, wonSave([], { currency: 1000, unlocked: ['hog', 'light'] }));
    await page.goto(`${origin}look/game.html?opening=off&room=ops`, { waitUntil: 'commit', timeout: 180000 });
    await page.waitForFunction(() => window.__table?.ready && window.__table?.view === 'table', null, { timeout: 240000 });
    await page.waitForTimeout(4500);
    await page.mouse.move(5, 5);
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(out, `rest-${size}.png`) });
    if (w === SIZES[0][0]) report.rest = await panel(page);
    const units = page.locator('.board-presses [data-do="units"]');
    if (!(await units.count())) throw new Error(`${size}: no UNITS on the screen's list`);
    await units.first().click();
    await page.waitForTimeout(3500);
    await page.mouse.move(5, 5);
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(out, `units-${size}.png`) });
    if (w === SIZES[0][0]) {
      report.units = await panel(page);
      report.before = await saved(page);
      const viper = page.locator('.board-presses [data-do="unit:viper"]');
      if (!(await viper.count())) throw new Error('no VIPER on the UNITS sheet');
      await viper.first().click();
      await page.waitForTimeout(1500);
      report.after = await saved(page);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(3000);
      report.escFromUnits = await panel(page);
      await page.keyboard.press('Digit1');
      await page.waitForTimeout(4000);
      report.digit1 = await panel(page);
      await page.screenshot({ path: join(out, `brief-${size}.png`) });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(4000);
      report.escFromBrief = await panel(page);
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
