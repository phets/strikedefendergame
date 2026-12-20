/**
 * The game's main screen walked with no flags (in the strike video game; the ops room as the main screen, the owner's
 * word of 2026-12-20, src/ui/room/mainRoom.ts): the look's one file (dist/strikedefendergame-look.html, built by
 * tools/lookGame.mjs) opened from disk headless on the GPU with no query, as the owner opens it, a save with 1000
 * funds and the starting units. Shot on the way:
 *   1. `opening-*.png`: the opening into the room, one frame about every 2 s until the room is open;
 *   2. `rest.png`: the room at rest, its menu's list on the screen, the map on the table;
 *   3. `menu-<id>.png`: each of the list's controls pressed (RESUME, UNITS, UPGRADES where the save has them, CHAPTERS,
 *      OPTIONS, CONTROLS), its sheet down, then ESC back to the list;
 *   4. `graphics.png`: OPTIONS, GRAPHICS (the graphics sheet), TRAA and REFLECTIONS pressed off and on again;
 *   5. `picked.png`: a mission picked on the table (its briefing on the screen);
 *   6. `battle.png`: into its battle; then left to be lost at the top speed, `result.png`, and its MAP pressed:
 *      `back.png`, the room again.
 * The steps, the errors and the times in report.json; exit 1 on any error. Run under the heavy queue:
 *
 *   node tools/mainScreenShots.mjs <out folder> [WxH, 1366x768] [query, e.g. rung=5]   (PREBUILT=1: dist/'s file as it is)
 *
 * @module
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, launchBrowser, seedSave, wonSave } from './lib/lookPage.mjs';
import { isBrowserNoise } from './browserNoise.mjs';

const out = process.argv[2], [W, H] = (process.argv[3] ?? '1366x768').split('x').map(Number), query = process.argv[4] ?? '';
if (!out) throw new Error('mainScreenShots: node tools/mainScreenShots.mjs <out folder> [WxH] [query]');
mkdirSync(out, { recursive: true });
if (process.env.PREBUILT !== '1') execFileSync('node', ['tools/lookGame.mjs'], { stdio: ['ignore', 'ignore', 'inherit'] });
const file = resolve('dist/strikedefendergame-look.html');
if (!existsSync(file)) throw new Error(`mainScreenShots: no ${file}`);
/** The mission picked and played. */
const MISSION = 'geisa-hold';
/** The menu's controls pressed in turn on the room's list. */
const MENU = ['resume', 'units', 'upgrades', 'chapters', 'options', 'controls'];

const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG]);
const errors = [], steps = [], report = { query, size: `${W}x${H}`, steps, errors };
const t0 = Date.now(), at = () => +((Date.now() - t0) / 1000).toFixed(1);
const step = s => { steps.push(`${at()} s ${s}`); console.log(`mainScreenShots: ${at()} s ${s}`); };
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => errors.push(`page error: ${String(e).slice(0, 300)}`));
  page.on('console', m => { if (m.type() === 'error' && !isBrowserNoise(m.text())) errors.push(`console: ${m.text().slice(0, 300)}`); });
  await seedSave(page, wonSave([], { currency: 1000, unlocked: ['hog', 'light'] }));
  const shot = async name => { await page.mouse.move(3, 3); await page.waitForTimeout(400); await page.screenshot({ path: join(out, `${name}.png`) }); step(`shot ${name}`); };
  await page.goto(`${pathToFileURL(file).href}${query ? `?${query}` : ''}`, { waitUntil: 'commit', timeout: 180000 });
  // 1. The opening into the room: a frame about every 2 s from the opening's first state until the room is open.
  for (let k = 0; Date.now() - t0 < 240000; k++) {
    const s = await page.evaluate(() => ({ view: window.__table?.view ?? null, o: !!window.__table?.opening })).catch(() => null);
    if (s?.view === 'table') break;
    if (s && (s.o || s.view)) await page.screenshot({ path: join(out, `opening-${String(k).padStart(2, '0')}.png`), timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(2000);
  }
  await page.waitForFunction(() => window.__table?.ready && window.__table?.view === 'table', null, { timeout: 240000 });
  step('the room open');
  const isOps = await page.evaluate(() => !!document.querySelector('.board-presses [data-do="units"]'));
  if (!isOps) errors.push('no UNITS on the screen\'s list: the main screen is not the ops room');
  // 2. The room at rest.
  await page.waitForTimeout(5000);
  await shot('rest');
  // 3. The menu's controls, each pressed, its sheet shot, ESC back to the list.
  for (const id of MENU) {
    const c = page.locator(`.board-presses [data-do="${id}"]`);
    if (!(await c.count())) { (id === 'upgrades' ? steps : errors).push(`no ${id.toUpperCase()} on the list`); continue; }
    await c.first().click({ force: true });
    await page.waitForTimeout(3500);
    await shot(`menu-${id}`);
    if (id !== 'resume') { await page.keyboard.press('Escape'); await page.waitForTimeout(3000); }
    const back = await page.locator('.board-presses [data-do="chapters"]').count();
    if (!back) errors.push(`after ${id.toUpperCase()} and ESC the list is not back`);
  }
  // 4. The graphics sheet (OPTIONS, GRAPHICS: no G key on the map, escMenu.ts): TRAA pressed off and on again, a preset
  // pressed, then ESC back to the list.
  await page.locator('.board-presses [data-do="options"]').first().click({ force: true });
  await page.waitForTimeout(3000);
  const gfx = page.locator('.board-presses [data-do="graphics"]');
  if (!(await gfx.count())) errors.push('no GRAPHICS on the OPTIONS sheet');
  else {
    await gfx.first().click({ force: true });
    await page.waitForTimeout(3500);
    await shot('graphics');
    for (const id of ['traa', 'traa', 'reflections', 'reflections']) {
      const c = page.locator(`.board-presses [data-do="${id}"]`);
      if (!(await c.count())) { errors.push(`no ${id.toUpperCase()} on the GRAPHICS sheet`); break; }
      await c.first().click({ force: true });
      await page.waitForTimeout(1200);
    }
    await shot('graphics-after');
    step('TRAA and REFLECTIONS pressed off and on again');
    await page.keyboard.press('Escape'); await page.waitForTimeout(2500);
  }
  await page.keyboard.press('Escape'); await page.waitForTimeout(3000);
  if (!(await page.locator('.board-presses [data-do="chapters"]').count())) errors.push('after GRAPHICS and ESC ESC the list is not back');
  // 5. A mission picked on the table.
  await page.click(`[data-mission="${MISSION}"]`, { force: true });
  await page.waitForTimeout(3500);
  await shot('picked');
  // 6. Into the battle, lost at the top speed, the result's MAP: back in the room.
  await page.click(`[data-start="${MISSION}"]`, { force: true });
  await page.waitForFunction(() => window.__strike?.time?.() > 1.5, null, { timeout: 180000 });
  await page.waitForTimeout(1500);
  await shot('battle');
  for (let k = 0; k < 4; k++) await page.keyboard.press(']');
  await page.waitForSelector('[data-smoke="result"]', { timeout: 300000 });
  await page.waitForTimeout(3000);
  await shot('result');
  await page.click('[data-smoke="result"] [data-do="map"]', { force: true });
  await page.waitForFunction(() => !window.__strike && window.__table?.view === 'table', null, { timeout: 120000 });
  await page.waitForTimeout(6000);
  await shot('back');
  if (!(await page.locator('.board-presses [data-do="units"]').count())) errors.push('back from the battle, no UNITS on the list: not the ops room');
} catch (e) {
  errors.push(String(e?.stack ?? e).slice(0, 600));
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
}
console.log(`mainScreenShots: ${errors.length} errors${errors.length ? `\n  ${errors.join('\n  ')}` : ''}`);
process.exit(errors.length ? 1 : 0);
