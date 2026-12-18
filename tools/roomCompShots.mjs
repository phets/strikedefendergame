/**
 * The operations room's composition variants pictured (in the strike video game; the ops-room main screen,
 * `?room=ops&comp=a|b|c`, src/ui/room/roomComps.ts): the look's game page served by Vite, headless on the GPU, a save
 * with 1000 funds, the chapter's table with the opening off. For each variant: the MISSION shot at rest, UNITS pressed
 * on the left screen's list (the UNITS shot once the camera has eased there), BACK, OPTIONS pressed (the MENU shot);
 * each at 1920 x 1080, then one contact sheet of the three. The errors in report.json. Run under the heavy queue:
 *
 *   node tools/roomCompShots.mjs <out folder> [a,b,c]
 *
 * @module
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, WEBGPU_FLAG, launchBrowser, seedSave, startVite, wonSave } from './lib/lookPage.mjs';

const out = process.argv[2], comps = (process.argv[3] ?? 'a,b,c').split(',');
if (!out) throw new Error('roomCompShots: node tools/roomCompShots.mjs <out folder> [a,b,c]');
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite({ port: 5433, hmr: false });
const browser = await launchBrowser([...AWAKE_FLAGS, WEBGPU_FLAG]);
const report = {};
/** What each variant is, for its contact sheet. */
const TITLE = { a: 'A - the far corner, standing (eye 1.6 m)', b: 'B - seated at the table (eye 1.25 m)', c: 'C - one far wall, the comms hub between the screens (eye 1.7 m)' };

/** Presses word `id` on a screen; false if it is not there. */
async function press(page, id) {
  const w = page.locator(`.board-presses [data-do="${id}"]`);
  if (!(await w.count())) return false;
  await w.first().click();
  return true;
}

/** A shot once the camera has settled, the pointer out of the way. */
async function still(page, file, waitMs) {
  await page.mouse.move(2, 2);
  await page.waitForTimeout(waitMs);
  await page.screenshot({ path: file });
}

try {
  for (const comp of comps) {
    const errors = [];
    report[comp] = { errors };
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)); });
    try {
      await seedSave(page, wonSave([], { currency: 1000, unlocked: ['hog', 'light'] }));
      await page.goto(`${origin}look/game.html?opening=off&room=ops&comp=${comp}`, { waitUntil: 'commit', timeout: 180000 });
      await page.waitForFunction(() => window.__table?.ready && window.__table?.view === 'table', null, { timeout: 240000 });
      await still(page, join(out, `${comp}-mission-1920x1080.png`), 4000);
      if (!(await press(page, 'units'))) throw new Error('no UNITS on the left screen');
      await still(page, join(out, `${comp}-units-1920x1080.png`), 3500);
      if (!(await press(page, 'back'))) errors.push('no BACK on the UNITS sheet');
      await page.waitForTimeout(2500);
      if (!(await press(page, 'options'))) throw new Error('no OPTIONS on the left screen');
      await still(page, join(out, `${comp}-menu-1920x1080.png`), 3500);
      if (!(await press(page, 'back'))) errors.push('no BACK on OPTIONS');
      await still(page, join(out, `${comp}-mission-again-1920x1080.png`), 2500);
    } catch (e) {
      errors.push(String(e).slice(0, 300));
      process.exitCode = 1;
    }
    await page.close();
    // The contact sheet: the three shots and the variant's name.
    const img = s => { try { return `data:image/png;base64,${readFileSync(join(out, `${comp}-${s}-1920x1080.png`)).toString('base64')}`; } catch { return ''; } };
    const sheet = await browser.newPage({ viewport: { width: 1920, height: 1130 } });
    const cell = (s, label) => `<figure><img src="${img(s)}"><figcaption>${label}</figcaption></figure>`;
    await sheet.setContent(`<style>body{margin:0;background:#111;color:#ddd;font:20px sans-serif;display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:6px}
      figure{margin:0}img{width:100%;display:block}figcaption{padding:4px 2px}h1{font-size:28px;margin:auto 16px}</style>
      ${cell('mission', 'MISSION (at rest, START dives from here)')}${cell('units', 'UNITS / UPGRADES (the right screen)')}${cell('menu', 'MENU / OPTIONS (the left screen)')}<h1>${TITLE[comp]}</h1>`);
    await sheet.waitForTimeout(500);
    await sheet.screenshot({ path: join(out, `${comp}-contact-sheet.png`), fullPage: true });
    await sheet.close();
  }
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
  await server.close();
}
