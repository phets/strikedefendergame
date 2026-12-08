/**
 * The endless table pictured and measured (a video game's chapter screen, src/ui/table/room.ts): the look's page served
 * by vite (closed at the end), headless on the GPU with a seeded save. Each step's still into `<out>`:
 *   table:  over the table (Geisa), a mission zoomed (the shelf's and the signs' shadows), the view down the row of
 *           seats, a locked seat, a new game's table; the frame times over the table and down the row (the GPU
 *           waited for each frame).
 *
 *   node tools/endlessShots.mjs <out folder> [table] [W x H] [rung]
 *
 * @module
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, WEBGPU_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2], what = (process.argv[3] ?? 'table').split(','), [W, H] = (process.argv[4] ?? '1366x768').split('x').map(Number);
const rung = Number(process.argv[5] ?? 0);
if (!out) throw new Error('endlessShots: node tools/endlessShots.mjs <out folder> [table] [WxH] [rung]');
mkdirSync(out, { recursive: true });
const won = stars => ({ won: true, stars, bestKills: 900 });
/** 7 stars of Geisa's 12, 690 to spend, the viper and the heavy battery bought (the lead's worst case). */
const SEEDED = { version: 1, currency: 690, unlocked: ['hog', 'light', 'viper', 'heavy'], missions: { 'geisa-1': won([true, true, true]), 'geisa-2': won([true, true, false]), 'geisa-3': won([true, false, true]) } };
const { server, origin } = await startVite({ port: 5394 });
const browser = await launchBrowser([...AWAKE_FLAGS, WEBGPU_FLAG]);

/** A page on the chapter screen with `save` (null: a new game). */
async function open(save) {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => console.error(`endlessShots: page error: ${e}`));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) console.error(`endlessShots: ${m.text()}`); });
  await page.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { if (s) localStorage.setItem('strikedefender.progress.v1', JSON.stringify(s)); else localStorage.clear(); sessionStorage.setItem('seeded', '1'); } }, save);
  await page.goto(`${origin}look/game.html?rung=${rung}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  await page.waitForTimeout(2500);
  return page;
}
const shot = async (page, name) => { await page.screenshot({ path: join(out, `${name}.png`) }); console.log(`endlessShots: ${name}`); };
/** The frame times of `n` frames now, each one's GPU work waited for. */
const frames = async (page, where, n = 120) => {
  const m = await page.evaluate(k => window.__table.frames(k), n);
  console.log(`endlessShots: frames ${where} (rung ${rung}, ${W}x${H}): ${m.cpuMs.toFixed(2)} ms mean, worst ${m.worstMs.toFixed(2)} ms (GPU waited)`);
};

try {
  if (what.includes('table')) {
    const page = await open(SEEDED);
    await shot(page, 'table-overview');
    await frames(page, 'over the table');
    await page.click('[data-mission="geisa-4"]', { force: true });
    await page.waitForTimeout(3800);
    await shot(page, 'table-mission');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(2200);
    await page.evaluate(() => window.__table.room());
    await page.waitForTimeout(6000);
    await shot(page, 'table-row');
    await frames(page, 'down the row');
    await page.evaluate(() => window.__table.seat(2));
    await page.waitForTimeout(3500);
    await shot(page, 'table-locked');
    await page.close();
    const fresh = await open(null);
    await shot(fresh, 'table-new-game');
    await fresh.close();
  }
} finally {
  await browser.close();
  await server.close();
}
