/**
 * The loading splash pictured and measured (a video game's first screen, src/ui/table/splash.ts): the look's page
 * served by vite (closed at the end), headless on the GPU. Into `<out>`, at `W x H`:
 *   image:      the page's splash picture, shown before the game's first frame;
 *   live:       the live table's first frames held in the splash state (`?splash=hold`), and `live-diff` (the difference
 *               from the picture, ten times) with its measure told: the mean difference and the share of pixels off by
 *               more than 16 of 255;
 *   swap-N:     the picture fading over the live table once the game is ready;
 *   hand-N:     the hand-off: the logo fading, the camera easing to the chooser, the dossiers sliding in, the title
 *               arriving.
 *
 *   node tools/splashShots.mjs <out folder> [W x H]
 *
 * @module
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { AWAKE_FLAGS, WEBGPU_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2], [W, H] = (process.argv[3] ?? '1366x768').split('x').map(Number);
if (!out) throw new Error('splashShots: node tools/splashShots.mjs <out folder> [WxH]');
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite({ port: 5398 });
const browser = await launchBrowser([...AWAKE_FLAGS, WEBGPU_FLAG]);
const tag = `${W}x${H}`;

/** A fresh page at the size, the look's page opened with `query`, not waited for. */
async function open(query) {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  page.on('pageerror', e => console.error(`splashShots: page error: ${e}`));
  await page.goto(`${origin}look/game.html${query}`, { waitUntil: 'load', timeout: 180000 });
  return page;
}
const shot = (page, name) => page.screenshot({ path: join(out, `${name}-${tag}.png`) }).then(png => { console.log(`splashShots: ${name}-${tag}`); return png; });

try {
  // The picture alone: the page's first paint, before the game's.
  const page = await open('');
  const image = await shot(page, 'image');
  // The swap and the hand-off, as the page plays them.
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  for (let k = 0; k < 3; k++) { await page.waitForTimeout(200); await shot(page, `swap-${k}`); }
  await page.waitForFunction(() => !document.getElementById('splash'), null, { timeout: 10000 });
  for (let k = 0; k < 6; k++) { await shot(page, `hand-${k}`); await page.waitForTimeout(450); }
  await page.waitForTimeout(2500);
  await shot(page, 'hand-end');
  await page.close();
  // The live table held in the splash state: its first frames against the picture.
  const held = await open('?splash=hold');
  await held.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  const live = await shot(held, 'live');
  await held.close();
  const raw = png => sharp(png).removeAlpha().raw().toBuffer();
  const [a, b] = await Promise.all([raw(image), raw(live)]);
  const diff = Buffer.alloc(a.length);
  let sum = 0, off = 0;
  for (let i = 0; i < a.length; i += 3) {
    const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
    sum += d; if (d > 16) off++;
    diff[i] = diff[i + 1] = diff[i + 2] = Math.min(255, d * 10);
  }
  await sharp(diff, { raw: { width: W, height: H, channels: 3 } }).png().toFile(join(out, `live-diff-${tag}.png`));
  console.log(`splashShots: live against the picture (${tag}): mean ${(sum / (a.length / 3)).toFixed(2)} of 255, ${((100 * off) / (a.length / 3)).toFixed(2)} % of pixels off by more than 16`);
} finally {
  await browser.close();
  await server.close();
}
