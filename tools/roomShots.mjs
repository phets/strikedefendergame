/**
 * The operations room pictured from its gallery (in the strike video game; the ops-room main screen, `?room=ops`): the
 * look's game page served by Vite, headless on the GPU, opened on the chapter's table with the opening off, its fixed
 * gallery shot taken at 1920 x 1080 and 1366 x 768: at rest (the middle screen rolled up), then with UPGRADES pressed on
 * the left screen's list (the HOG's upgrade sheet down on the middle screen); the frame time measured there (`?timing`:
 * the GPU's own time too). Errors and times in report.json. Run under the heavy queue:
 *
 *   node tools/roomShots.mjs <out folder> [prefix] [extra query]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, WEBGPU_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2], prefix = process.argv[3] ?? 'gallery', extra = process.argv[4] ? `&${process.argv[4]}` : '';
if (!out) throw new Error('roomShots: node tools/roomShots.mjs <out folder> [prefix]');
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite({ port: 5431, hmr: false });
const browser = await launchBrowser([...AWAKE_FLAGS, WEBGPU_FLAG]);
const errors = [], times = {};
try {
  for (const [w, h] of [[1920, 1080], [1366, 768]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)); });
    await page.goto(`${origin}look/game.html?opening=off&room=ops&timing${extra}`, { waitUntil: 'commit', timeout: 180000 });
    await page.waitForFunction(() => window.__table?.ready && window.__table?.view === 'table', null, { timeout: 240000 });
    // (A few seconds for the textures' upload, the projector's settle and the list's screen down.)
    await page.waitForTimeout(4000);
    await page.screenshot({ path: join(out, `${prefix}-rolled-${w}x${h}.png`) });
    times[`rolled-${w}x${h}`] = await page.evaluate(() => window.__table.frames(120));
    // UPGRADES pressed on the left screen's list: the HOG's sheet down on the middle screen.
    const upgrades = page.locator('.board-presses [data-do="upgrades"]');
    if (await upgrades.count()) {
      await upgrades.first().click();
      await page.waitForTimeout(3500);
      await page.mouse.move(5, 5);
      await page.waitForTimeout(500);
      await page.screenshot({ path: join(out, `${prefix}-hog-${w}x${h}.png`) });
      times[`hog-${w}x${h}`] = await page.evaluate(() => window.__table.frames(120));
    } else errors.push(`no UPGRADES on the list at ${w}x${h}`);
    await page.close();
  }
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify({ errors, times }, null, 1));
  await browser.close();
  await server.close();
}
