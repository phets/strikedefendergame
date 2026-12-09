/**
 * The loading splash's pictures baked (a video game's first screen, src/ui/table/splash.ts): the live table held in
 * its splash state (`?splash=hold`: the camera over the logo, the dossiers off, the title behind the light), pictured
 * headless on the GPU at each size the page offers, 16:9, and written as WebP into assets/splash/
 * (`splash-<width>.webp`: WebP, as it decodes fastest, for the first paint); the pictures' edge colour told, the page's colour under them (look/game.html,
 * index.html `#splash`). Run again whenever the table's look, the lamp or the logo changes; commit the pictures with
 * `Binary-change:` lines.
 *
 *   node tools/bakeSplash.mjs [out folder, default assets/splash]
 *
 * @module
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { AWAKE_FLAGS, WEBGPU_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';

/** The sizes baked (width; 16:9), and the encoder's quality. */
const WIDTHS = [1280, 1920, 2560], QUALITY = 88;
const out = process.argv[2] ?? 'assets/splash';
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite({ port: 5397 });
const browser = await launchBrowser([...AWAKE_FLAGS, WEBGPU_FLAG]);

/** The live splash pictured at `width` (PNG bytes). */
async function picture(width) {
  const page = await browser.newPage({ viewport: { width, height: Math.round((width * 9) / 16) }, deviceScaleFactor: 1 });
  page.on('pageerror', e => console.error(`bakeSplash: page error: ${e}`));
  await page.goto(`${origin}look/game.html?splash=hold`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  // (The far tables built behind the first frames, so nothing more changes the frame.)
  await page.waitForTimeout(6000);
  const png = await page.screenshot({ type: 'png' });
  await page.close();
  return png;
}

try {
  for (const width of WIDTHS) {
    const png = await picture(width), img = sharp(png);
    await img.clone().webp({ quality: QUALITY, effort: 6 }).toFile(join(out, `splash-${width}.webp`));
    // (The edge's colour: the mean of the picture's outer rows and columns, the page's colour under it.)
    const { data, info } = await img.clone().removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const sum = [0, 0, 0]; let n = 0;
    for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
      if (x > 2 && y > 2 && x < info.width - 3 && y < info.height - 3) continue;
      const i = (y * info.width + x) * 3; sum[0] += data[i]; sum[1] += data[i + 1]; sum[2] += data[i + 2]; n++;
    }
    const hex = `#${sum.map(v => Math.round(v / n).toString(16).padStart(2, '0')).join('')}`;
    console.log(`bakeSplash: ${width} baked, edge ${hex}`);
  }
} finally {
  await browser.close();
  await server.close();
}
