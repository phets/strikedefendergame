/**
 * The chapter table's mission signs pictured (a video game's chapter screen, src/ui/table/tableFlags.ts): over the
 * table, a sign clicked (its panel open, the others sunk), a goal row under the pointer (its words shown), and a locked
 * mission zoomed (its strip refusing). The look's page served by vite (closed at the end), headless on the GPU with a
 * seeded save.
 *
 *   node tools/signShots.mjs <out folder> [W x H]
 *
 * @module
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, WEBGPU_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2];
const [W, H] = (process.argv[3] ?? '1366x768').split('x').map(Number);
if (!out) throw new Error('signShots: node tools/signShots.mjs <out folder> [WxH]');
mkdirSync(out, { recursive: true });
const won = stars => ({ won: true, stars, bestKills: 900 });
/** 7 stars, NIGHTFALL open (the lead's worst case), and a save where NIGHTFALL is still locked (FARM not won). */
const OPEN = { version: 1, currency: 690, unlocked: ['hog', 'light', 'viper', 'heavy'], missions: { 'geisa-hold': won([true, true, true]), 'geisa-nw': won([true, true, false]), 'geisa-south': won([true, false, true]) } };
const LOCKED = { version: 1, currency: 690, unlocked: ['hog', 'light', 'viper', 'heavy'], missions: { 'geisa-hold': won([true, true, true]), 'geisa-nw': won([true, true, false]) } };
const { server, origin } = await startVite({ port: 5393 });
const browser = await launchBrowser([...AWAKE_FLAGS, WEBGPU_FLAG]);

/** A page on the chapter screen with `save`. */
async function open(save) {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => console.error(`signShots: page error: ${e}`));
  await page.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('strikedefender.progress.v1', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } }, save);
  await page.goto(`${origin}look/game.html?table`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  await page.waitForTimeout(2500);
  return page;
}
const shot = async (page, name) => { await page.screenshot({ path: join(out, `${name}-${W}.png`) }); console.log(`signShots: ${name}`); };

try {
  const page = await open(OPEN);
  await shot(page, 'signs-overview');
  await page.click('[data-mission="geisa-town"]', { force: true });
  await page.waitForTimeout(3800);
  await shot(page, 'signs-zoomed');
  // A goal row under the pointer: its words on the panel.
  const goal = await page.$('[data-goal="1"][data-mission="geisa-town"]');
  const box = goal ? await goal.boundingBox() : null;
  if (box) { await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.waitForTimeout(400); await shot(page, 'signs-hover'); }
  // Back out with the wheel: over the whole table again, the signs risen.
  await page.mouse.move(W / 2, H / 2);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(2200);
  await shot(page, 'signs-back');
  await page.close();
  const locked = await open(LOCKED);
  await locked.click('[data-mission="geisa-town"]', { force: true });
  await locked.waitForTimeout(3800);
  await shot(locked, 'signs-locked');
  await locked.close();
} finally {
  await browser.close();
  await server.close();
}
