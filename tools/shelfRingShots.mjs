/**
 * The unit shelf with a ring mid-fill (in the strike video game; the rings' own pass, src/ui/shelf/shelfDraw.ts): a HOG
 * called on the column's lead as it comes in, the game paused RING_S later with its ring filling, the shelf pictured
 * close up. Where the shelf counts its draws, the picture left by the rings' own pass is set beside the whole shelf
 * drawn again at the same moment (the measures' hold) and their pixels compared: they must be the same.
 *
 *   node tools/shelfRingShots.mjs <prefix>    writes <prefix>-ring.png (and <prefix>-ring-full.png, <prefix>.json)
 *
 * In the environment: `ROOT` the checkout served (default this one: a main checkout for the picture before),
 * `SHELF_MISSION` (default geisa-south), `VITE_SHELF_TIMER` the foam shelf's timer look (line, band, dial). Run it
 * through the heavy queue.
 *
 * @module
 */
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { createServer } from 'vite';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, WEBGPU_FLAG, launchBrowser } from './lib/lookPage.mjs';

const prefix = process.argv[2];
if (!prefix) throw new Error('shelfRingShots: node tools/shelfRingShots.mjs <prefix>');
const ROOT = process.env.ROOT ?? resolve(dirname(fileURLToPath(import.meta.url)), '..');
const W = 1920, H = 1080, RING_S = 6, SHELF_H = Math.round(H * 0.2), CLIP = { x: 0, y: H - SHELF_H, width: Math.round(SHELF_H * 6.2), height: SHELF_H };

/** The shelf's own body in the close-up, px (the world behind it, still drifting while paused, left out). */
const BODY = { left: 8, top: 128, width: 1190, height: 72 };

/** The pixels of the shelf's body in `a` and `b` that differ, and the largest difference of a channel. */
async function diffOf(a, b) {
  const [p, q] = await Promise.all([a, b].map(f => sharp(f).extract(BODY).removeAlpha().raw().toBuffer()));
  let pixels = 0, most = 0;
  for (let k = 0; k < p.length; k += 3) {
    const d = Math.max(Math.abs(p[k] - q[k]), Math.abs(p[k + 1] - q[k + 1]), Math.abs(p[k + 2] - q[k + 2]));
    if (d > 0) pixels++;
    most = Math.max(most, d);
  }
  return { pixels, most };
}

const server = await createServer({ root: ROOT, logLevel: 'warn', server: { port: 0, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG, WEBGPU_FLAG]);
const report = { root: ROOT, errors: [] };
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => report.errors.push(String(e).slice(0, 300)));
  await page.goto(`${base}/look/game.html?mission=${process.env.SHELF_MISSION ?? 'geisa-south'}&testSpeed=8&rung=0`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
  await page.addStyleTag({ content: 'body > div[style*="11px monospace"] { display: none !important; }' });
  // (Fast to just before the column's lead comes in, then at x1, the call made on the first frame it may be.)
  await page.keyboard.press(']');
  await page.waitForFunction(() => window.__strike.time() > 45, null, { timeout: 300000 });
  await page.keyboard.press('[');
  report.calledAt = await page.evaluate(async () => {
    const frame = () => new Promise(r => requestAnimationFrame(r));
    for (let k = 0; k < 6000; k++) { await frame(); window.__strike.setMoney(99999); if (window.__strike.strikeLead('hog')) return window.__strike.time(); }
    return null;
  });
  // (Paused RING_S later, on a frame the rings' own pass drew last where the shelf counts its draws.)
  await page.evaluate(async at => {
    const frame = () => new Promise(r => requestAnimationFrame(r));
    while (window.__strike.time() < at || (window.__shelf.draws && window.__shelf.draws().last !== 'rings')) await frame();
  }, report.calledAt + RING_S);
  await page.keyboard.press('Space');
  report.pausedAt = await page.evaluate(() => window.__strike.time());
  await page.mouse.move(960, 300);
  await page.waitForTimeout(1500);
  report.moments = await page.evaluate(() => window.__shelf.moments().filter(s => s.id));
  report.drawsPaused = await page.evaluate(() => window.__shelf.draws?.() ?? null);
  await page.screenshot({ path: `${prefix}-ring.png`, clip: CLIP });
  console.log(`shelfRingShots: ${prefix}-ring.png at ${report.pausedAt}`);
  if (report.drawsPaused) {
    await page.evaluate(() => window.__strike.holdShelfDrawing(true));
    await page.waitForTimeout(800);
    await page.evaluate(() => window.__strike.holdShelfDrawing(false));
    await page.waitForTimeout(300);
    report.drawsHeld = await page.evaluate(() => window.__shelf.draws());
    await page.screenshot({ path: `${prefix}-ring-full.png`, clip: CLIP });
    report.ringsAgainstFull = await diffOf(`${prefix}-ring.png`, `${prefix}-ring-full.png`);
    console.log(`shelfRingShots: rings' pass against the whole shelf: ${JSON.stringify(report.ringsAgainstFull)}`);
  }
} finally {
  await browser.close();
  await server.close();
}
writeFileSync(`${prefix}.json`, JSON.stringify(report, null, 1));
console.log(JSON.stringify(report.errors));
