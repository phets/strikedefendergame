/**
 * The hit vignette's contact sheets (a video game asset; look/hitvignette.html): every shelf aircraft at 12 moments of
 * each clip (the 1.2 s loop `hit`, the 1.6 s `lost`), at the battle's size (40 px tall, as on a 1366 × 768 screen) and enlarged (160 px), headless on the
 * GPU; the page served by vite, closed at the end.
 *
 *   node tools/hitShots.mjs <out folder> [px,px...] [background image: a battle screenshot, over which the frames sit]
 *
 * @module
 */
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launchBrowser, startVite, watchErrors, WEBGPU_FLAG } from './lib/lookPage.mjs';

const out = process.argv[2], sizes = (process.argv[3] ?? '40,160').split(',').map(Number), bg = process.argv[4];
if (!out) throw new Error('hitShots: node tools/hitShots.mjs <out folder> [px,px...]');
mkdirSync(out, { recursive: true });
/** The background picture served by vite from anywhere on the disk (its /@fs/ path), as the page's ?bg=. */
const bgParam = bg ? `&bg=${encodeURIComponent(`/@fs/${resolve(bg).split('\\').join('/')}`)}` : '';
const { server, origin } = await startVite({ port: 5397 });
const browser = await launchBrowser([WEBGPU_FLAG]);
let failed = false;
try {
  const runs = sizes.flatMap(px => [['hit', px, 1], ['lost', px, 1], ...(px <= 60 ? [['hit', px, 0]] : [])]);
  for (const [clip, px, halo] of runs) {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    const watch = watchErrors(page, { tag: 'hitShots' });
    await page.goto(`${origin}look/hitvignette.html?px=${px}&clip=${clip}&halo=${halo}${bgParam}`, { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
    await page.waitForTimeout(300);
    const file = join(out, `${clip}-${px}px${halo ? '' : '-nohalo'}.png`);
    await page.screenshot({ path: file, fullPage: true });
    console.log(`hitShots: ${file}`);
    await page.close();
    if (watch.failed) failed = true;
  }
} finally { await browser.close(); await server.close(); }
if (failed) process.exit(1);
