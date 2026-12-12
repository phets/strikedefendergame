/**
 * The battle's symbology pictured in the owner's three situations (in the strike video game; the owner, 2026-12-12: no
 * symbol over the table that is not in the world, our aiming symbols in green): the look's page served by vite (closed
 * at the end), headless on the GPU, Geisa won, geisa-hold started from the case chooser as a player does. Shots:
 *
 * - `wide`: the play camera, the battle under way;
 * - `aim`: the HOG's strafe drawn across the lead column, held (the lane, its rings and dots, the cursor);
 * - `flight`: the strafe let go (its call in the air, the HOG away), the pointer over the map (its cursor not ready);
 * - `away`: the LIGHT's call on the lead too (two calls on their way, their units away on the shelf);
 * - `kills`: the moment a vehicle is knocked out (the money earned);
 * - `position`: our position close (its ring and flag); `edge`: the camera moved off it (the arrows at the edge).
 *
 * Each with a 2x crop round where it happens (`*-crop.png`).
 *
 *   node tools/diegeticShots.mjs <out folder> [WxH, 1600x900]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { AWAKE_FLAGS, launchBrowser, seedSave, startVite, wonSave } from './lib/lookPage.mjs';

const out = process.argv[2], [VW, VH] = (process.argv[3] ?? '1600x900').split('x').map(Number), mission = process.env.MISSION ?? 'geisa-hold';
if (!out) throw new Error('diegeticShots: node tools/diegeticShots.mjs <out folder> [WxH]');
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite();
const browser = await launchBrowser(AWAKE_FLAGS);
const report = { shots: [], errors: [] };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on('pageerror', e => { report.errors.push(String(e).slice(0, 300)); code = 1; });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) report.errors.push(m.text().slice(0, 300)); });
  await seedSave(page, wonSave(['geisa-hold', 'geisa-nw', 'geisa-south', 'geisa-town']));
  await page.goto(`${origin}look/game.html?table`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  await page.waitForFunction(() => window.__table.view === 'table', null, { timeout: 180000 });
  await page.waitForFunction(() => window.__tableLaidAt !== undefined, null, { timeout: 300000, polling: 250 });
  await page.click(`[data-mission="${mission}"]`, { force: true });
  await page.waitForTimeout(1500);
  await page.click(`[data-start="${mission}"]`);
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
  await page.evaluate(() => window.__strike.setSpeed(4));
  await page.waitForFunction(() => !!window.__strike.leadIn(0), null, { timeout: 420000, polling: 500 });
  await page.waitForFunction(() => window.__strike.leadIn(0) && window.__strike.time() > 50, null, { timeout: 420000, polling: 500 });
  await page.evaluate(() => { window.__strike.setSpeed(1); window.__strike.setMoney(1250); });
  const wait = ms => page.waitForTimeout(ms);
  /** A shot `name`, with a 2x crop round screen point `at` (the screen's middle when not given). */
  const shot = async (name, at = { x: VW / 2, y: VH / 2 }) => {
    const file = join(out, `${name}.png`), w = Math.round(VW / 3), h = Math.round(VH / 3);
    await page.screenshot({ path: file });
    const left = Math.round(Math.min(VW - w, Math.max(0, at.x - w / 2))), top = Math.round(Math.min(VH - h, Math.max(0, at.y - h / 2)));
    await sharp(file).extract({ left, top, width: w, height: h }).resize(w * 2, h * 2, { kernel: 'lanczos3' }).toFile(join(out, `${name}-crop.png`));
    report.shots.push(name);
    console.log(`diegeticShots: ${name}`);
  };
  await wait(1500);
  await shot('wide');
  // (Over the lead column, a little back, the HOG picked.)
  await page.evaluate(() => { window.__strike.lookAtLead(); const c = window.__strike.cameraNow(); window.__strike.lookAtPoint(c.at.x, c.at.y, 650); });
  await wait(1500);
  await page.evaluate(() => window.__strike.pickType('hog'));
  await wait(600);
  const lane = await page.evaluate(() => window.__strike.aheadOfLead());
  const a = lane?.a ?? { x: VW * 0.42, y: VH * 0.55 }, b = lane?.b ?? { x: VW * 0.58, y: VH * 0.45 }, mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  await page.mouse.move(a.x, a.y, { steps: 4 }); await wait(400);
  await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 20 }); await wait(900);
  await shot('aim', mid);
  await page.mouse.up(); await wait(1200);
  await page.mouse.move(mid.x + 120, mid.y + 60, { steps: 6 }); await wait(800);
  await shot('flight', { x: mid.x + 60, y: mid.y + 30 });
  // (The LIGHT's call on the lead too: both on their way.)
  await page.evaluate(() => window.__strike.strikeLead('light'));
  await wait(1500);
  await page.mouse.move(mid.x - 160, mid.y + 120, { steps: 6 }); await wait(500);
  await shot('away', mid);
  // (The first kill after now: shot at once, the money's sum rising from the wreck.)
  const kills = await page.evaluate(() => window.__strike.kills());
  await page.waitForFunction(k => window.__strike.kills() > k, kills, { timeout: 120000, polling: 50 }).catch(() => console.log('diegeticShots: no kill in 120 s'));
  await wait(350);
  await shot('kills', mid);
  await wait(1200);
  await shot('kills-later', mid);
  // (Our position close, its ring and flag; off to the side of it, the arrows at the screen's edge.)
  await page.evaluate(() => window.__strike.lookAtPosition(420)); await wait(1500);
  await shot('position');
  await page.evaluate(() => { const c = window.__strike.cameraNow(); window.__strike.lookAtPoint(c.at.x + 900, c.at.y + 300, 520); }); await wait(1500);
  await shot('edge');
} catch (e) { console.error(`diegeticShots: ${e?.stack ?? e}`); code = 1; }
finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
  await server.close();
}
process.exit(code);
