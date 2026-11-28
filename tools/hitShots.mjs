// The hit vignette's contact sheets (a video game asset; look/hitvignette.html): every shelf aircraft at 12 moments of
// each clip (the 1.2 s loop `hit`, the 1.6 s `lost`), at the battle's size (40 px tall, as on a 1366 × 768 screen) and enlarged (160 px), headless on the
// GPU; the page served by vite, closed at the end.
//
//   node tools/hitShots.mjs <out folder> [px,px...] [background image: a battle screenshot, over which the frames sit]
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const out = process.argv[2], sizes = (process.argv[3] ?? '40,160').split(',').map(Number), bg = process.argv[4];
if (!out) throw new Error('hitShots: node tools/hitShots.mjs <out folder> [px,px...]');
mkdirSync(out, { recursive: true });
/** The background picture served by vite from anywhere on the disk (its /@fs/ path), as the page's ?bg=. */
const bgParam = bg ? `&bg=${encodeURIComponent(`/@fs/${resolve(bg).split('\\').join('/')}`)}` : '';
const server = await createServer({ configFile: false, root: '.', base: './', publicDir: false, logLevel: 'warn', server: { port: 5397, strictPort: false, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--enable-unsafe-webgpu'] });
let failed = false;
try {
  const runs = sizes.flatMap(px => [['hit', px, 1], ['lost', px, 1], ...(px <= 60 ? [['hit', px, 0]] : [])]);
  for (const [clip, px, halo] of runs) {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    page.on('pageerror', e => { failed = true; console.error(`hitShots: page error: ${e}`); });
    page.on('console', m => { if (m.type() === 'error') console.error(`hitShots: ${m.text()}`); });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/look/hitvignette.html?px=${px}&clip=${clip}&halo=${halo}${bgParam}`, { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
    await page.waitForTimeout(300);
    const file = join(out, `${clip}-${px}px${halo ? '' : '-nohalo'}.png`);
    await page.screenshot({ path: file, fullPage: true });
    console.log(`hitShots: ${file}`);
    await page.close();
  }
} finally { await browser.close(); await server.close(); }
if (failed) process.exit(1);
