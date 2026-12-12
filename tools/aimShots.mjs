/**
 * The aiming symbology pictured at play distance (in the strike video game; the owner, 2026-12-12: "I want to try the
 * aiming symbology to be black ... drawn on a little acetate cutout"): the look's page served by vite (closed at the
 * end), headless on the GPU, Geisa won, geisa-south started from the case chooser as a player does, the camera over its
 * lead column. Shots, each with a 2x crop round the aim (`*-crop.png`):
 *
 * - `hog-aim`: the HOG's strafe drawn across the lead column, held (the lane, its rings and dots, the cursor);
 * - `gun-aim`: the LIGHT battery's (the M102's) aim on the lead column, the pointer over it (its preview and cursor's
 *   ring, before a press);
 * - over the dark woods south of the lead (the art director's spots of 2026-12-12: A deep in them, B a block of them,
 *   C their edge against the field), `<spot>-hover` (the LIGHT battery's aim before a press), `<spot>-gun` (pressed and
 *   held) and `<spot>-hog` (the HOG's strafe held), each whole, with a 1:1 crop round the aim (`-crop1x`) and a 3x one
 *   (`-crop3x`, nearest: the film's cut px by px).
 *
 *   node tools/aimShots.mjs <out folder> [query, as `&aim=black`] [WxH, 1366x768: the woods' spots are placed for it]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { AWAKE_FLAGS, launchBrowser, seedSave, startVite, wonSave } from './lib/lookPage.mjs';

const out = process.argv[2], query = process.argv[3] ?? '', [VW, VH] = (process.argv[4] ?? '1366x768').split('x').map(Number), mission = process.env.MISSION ?? 'geisa-south';
if (!out) throw new Error('aimShots: node tools/aimShots.mjs <out folder> [query] [WxH]');
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite({ hmr: false });
const browser = await launchBrowser(AWAKE_FLAGS);
const report = { shots: [], errors: [], frames: null };
/** The woods' spots: the camera's ground point (m, looked at from 650 m), the LIGHT battery's aim and the HOG's strafe
 * (screen px at 1366x768). */
const WOODS = [
  { name: 'A-deep-woods', cam: { x: 96.97, y: -3448.53 }, gun: { x: 960, y: 540 }, hog: { a: { x: 770, y: 590 }, b: { x: 1150, y: 500 } } },
  { name: 'B-woods-block', cam: { x: 596.97, y: -4448.53 }, gun: { x: 760, y: 440 }, hog: { a: { x: 610, y: 475 }, b: { x: 900, y: 410 } } },
  { name: 'C-wood-edge', cam: { x: 96.97, y: -3448.53 }, gun: { x: 880, y: 395 }, hog: { a: { x: 860, y: 325 }, b: { x: 1000, y: 520 } } },
];
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on('pageerror', e => { report.errors.push(String(e).slice(0, 300)); code = 1; });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) report.errors.push(m.text().slice(0, 300)); });
  await seedSave(page, wonSave(['geisa-hold', 'geisa-nw', 'geisa-south', 'geisa-town']));
  await page.goto(`${origin}look/game.html?table${query}`, { waitUntil: 'load', timeout: 180000 });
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
    console.log(`aimShots: ${name}`);
  };
  await wait(1500);
  // (Over the lead column, a little back, at play distance.)
  await page.evaluate(() => { window.__strike.lookAtLead(); const c = window.__strike.cameraNow(); window.__strike.lookAtPoint(c.at.x, c.at.y, 650); });
  await wait(1500);
  const lane = await page.evaluate(() => window.__strike.aheadOfLead());
  const a = lane?.a ?? { x: VW * 0.42, y: VH * 0.55 }, b = lane?.b ?? { x: VW * 0.58, y: VH * 0.45 }, mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  // (The LIGHT battery's aim first: picked, the pointer over the lead column, held.)
  await page.evaluate(() => window.__strike.pickType('light'));
  await wait(600);
  await page.mouse.move(mid.x, mid.y, { steps: 6 }); await wait(900);
  await shot('gun-aim', mid);
  await page.mouse.move(VW - 4, 4, { steps: 4 }); await wait(300);
  // (The HOG's strafe drawn across the lead column, held.)
  await page.evaluate(() => window.__strike.pickType('hog'));
  await wait(600);
  await page.mouse.move(a.x, a.y, { steps: 4 }); await wait(400);
  await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 20 }); await wait(900);
  // (The frame times with the aim held: the marks' pass with its cutouts.)
  report.frames = await page.evaluate(() => new Promise(done => {
    const gaps = []; let last = performance.now();
    const tick = now => { gaps.push(now - last); last = now; if (gaps.length < 120) requestAnimationFrame(tick); else { gaps.shift(); done({ meanMs: gaps.reduce((x, y) => x + y, 0) / gaps.length, worstMs: Math.max(...gaps), stats: window.__strike.frameStats() }); } };
    requestAnimationFrame(tick);
  }));
  console.log(`aimShots: frames ${JSON.stringify(report.frames)}`);
  await shot('hog-aim', mid);
  // (Let go off the map, Escape first: the drag dropped, no call made, so none lies over the woods' shots.)
  await page.keyboard.press('Escape'); await wait(200);
  await page.mouse.move(VW - 4, 4, { steps: 4 }); await page.mouse.up(); await wait(800);
  /** A woods shot `name`: whole, a 1:1 crop (520x300) and a 3x one (232x134, nearest) round `at`. */
  const woodsShot = async (name, at) => {
    const file = join(out, `${name}.png`);
    await page.screenshot({ path: file });
    const crop = (w, h) => ({ left: Math.round(Math.min(VW - w, Math.max(0, at.x - w / 2))), top: Math.round(Math.min(VH - h, Math.max(0, at.y - h / 2))), width: w, height: h });
    await sharp(file).extract(crop(520, 300)).toFile(join(out, `${name}-crop1x.png`));
    await sharp(file).extract(crop(232, 134)).resize(696, 402, { kernel: 'nearest' }).toFile(join(out, `${name}-crop3x.png`));
    report.shots.push(name);
    console.log(`aimShots: ${name}`);
  };
  for (const sp of WOODS) {
    await page.mouse.move(VW - 4, 4);
    await page.evaluate(([x, y]) => window.__strike.lookAtPoint(x, y, 650), [sp.cam.x, sp.cam.y]);
    await wait(1800);
    await page.evaluate(() => window.__strike.pickType('light'));
    await wait(500);
    await page.mouse.move(sp.gun.x, sp.gun.y, { steps: 6 }); await wait(1000);
    await woodsShot(`${sp.name}-hover`, sp.gun);
    await page.mouse.down(); await page.mouse.move(sp.gun.x + 2, sp.gun.y + 1, { steps: 2 }); await wait(1000);
    await woodsShot(`${sp.name}-gun`, sp.gun);
    // (Let go off the map, Escape first: no call made.)
    await page.keyboard.press('Escape'); await wait(200);
    await page.mouse.move(VW - 4, 4, { steps: 4 }); await page.mouse.up(); await wait(800);
    await page.evaluate(() => window.__strike.pickType('hog'));
    await wait(500);
    await page.mouse.move(sp.hog.a.x, sp.hog.a.y, { steps: 4 }); await wait(400);
    await page.mouse.down(); await page.mouse.move(sp.hog.b.x, sp.hog.b.y, { steps: 20 }); await wait(1000);
    await woodsShot(`${sp.name}-hog`, { x: (sp.hog.a.x + sp.hog.b.x) / 2, y: (sp.hog.a.y + sp.hog.b.y) / 2 });
    await page.keyboard.press('Escape'); await wait(200);
    await page.mouse.move(VW - 4, 4, { steps: 4 }); await page.mouse.up(); await wait(800);
  }
} catch (e) { console.error(`aimShots: ${e?.stack ?? e}`); code = 1; }
finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
  await server.close();
}
process.exit(code);
