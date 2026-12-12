/**
 * The aircraft being hit, shaking on the shelf (in the strike video game; src/ui/shelf/hitShake.ts): geisa-hold started
 * from the case chooser, the HOG picked and its strafe drawn across the lead column under fire (the "!" on the ground),
 * held: the whole screen once, then a strip of frames 50 ms apart cropped round the HOG's bay, so a still shows the
 * shake; then the HOG left 15 % of its hit points (the forecast says lost: the hardest shake) and again.
 *
 *   node tools/hitShelfShots.mjs <out folder> [WxH, 1600x900]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { AWAKE_FLAGS, launchBrowser, seedSave, startVite, wonSave } from './lib/lookPage.mjs';

const out = process.argv[2], [VW, VH] = (process.argv[3] ?? '1600x900').split('x').map(Number), mission = 'geisa-hold';
if (!out) throw new Error('hitShelfShots: node tools/hitShelfShots.mjs <out folder> [WxH]');
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite();
const browser = await launchBrowser(AWAKE_FLAGS);
const report = { shots: [], errors: [] };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on('pageerror', e => { report.errors.push(String(e).slice(0, 300)); code = 1; });
  await seedSave(page, wonSave(['geisa-hold', 'geisa-nw', 'geisa-south', 'geisa-town']));
  await page.goto(`${origin}look/game.html?table`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready && window.__table.view === 'table' && window.__tableLaidAt !== undefined, null, { timeout: 300000, polling: 250 });
  await page.click(`[data-mission="${mission}"]`, { force: true });
  await page.waitForTimeout(1500);
  await page.click(`[data-start="${mission}"]`);
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
  await page.evaluate(() => window.__strike.setSpeed(4));
  await page.waitForFunction(() => window.__strike.leadIn(0) && window.__strike.time() > 50, null, { timeout: 420000, polling: 500 });
  await page.evaluate(() => { window.__strike.setSpeed(1); window.__strike.lookAtLead(); const c = window.__strike.cameraNow(); window.__strike.lookAtPoint(c.at.x, c.at.y, 650); });
  const wait = ms => page.waitForTimeout(ms);
  await wait(1500);
  /** The HOG's strafe drawn across the lead, held; the whole screen and a strip of `n` crops (`name`). */
  const held = async (name, n = 6) => {
    await page.evaluate(() => window.__strike.pickType('hog')); await wait(600);
    const lane = await page.evaluate(() => window.__strike.aheadOfLead());
    const a = lane?.a ?? { x: VW * 0.42, y: VH * 0.55 }, b = lane?.b ?? { x: VW * 0.58, y: VH * 0.45 };
    await page.mouse.move(a.x, a.y, { steps: 4 }); await wait(300);
    await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 20 }); await wait(900);
    await page.screenshot({ path: join(out, `${name}.png`) });
    // (The HOG's bay, the shelf's first.)
    const bay = { left: 90, top: VH - 120, width: 150, height: 100 };
    const frames = [];
    for (let k = 0; k < n; k++) { frames.push(await page.screenshot()); await wait(50); }
    const tiles = await Promise.all(frames.map(f => sharp(f).extract(bay).resize(bay.width * 2, bay.height * 2).toBuffer()));
    const W = bay.width * 2, H = bay.height * 2;
    await sharp({ create: { width: W * n + 4 * (n - 1), height: H, channels: 3, background: '#111' } })
      .composite(tiles.map((t, k) => ({ input: t, left: k * (W + 4), top: 0 })))
      .png().toFile(join(out, `${name}-strip.png`));
    await page.keyboard.press('Escape'); await page.mouse.up(); await wait(400);
    report.shots.push(name);
    console.log(`hitShelfShots: ${name}`);
  };
  await held('under-fire');
  await page.evaluate(() => window.__strike.hurt(0, 0.15)); await wait(600);
  await held('lost');
} catch (e) { console.error(`hitShelfShots: ${e?.stack ?? e}`); code = 1; }
finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
  await server.close();
}
process.exit(code);
