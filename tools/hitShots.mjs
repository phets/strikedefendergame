// The hit vignette's contact sheets (a video game asset; look/hitvignette.html): every shelf aircraft at 12 moments of
// each clip (the 1.2 s loop `hit`, the 1.6 s `lost`), at the battle's size (40 px tall, as on a 1366 × 768 screen) and enlarged (160 px), headless on the
// GPU; the page served by vite, closed at the end.
//
//   node tools/hitShots.mjs <out folder> [px,px...]
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const out = process.argv[2], sizes = (process.argv[3] ?? '40,160').split(',').map(Number);
if (!out) throw new Error('hitShots: node tools/hitShots.mjs <out folder> [px,px...]');
mkdirSync(out, { recursive: true });
const server = await createServer({ configFile: false, root: '.', base: './', publicDir: false, logLevel: 'warn', server: { port: 5397, strictPort: false, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--enable-unsafe-webgpu'] });
let failed = false;
try {
  for (const px of sizes) for (const clip of ['hit', 'lost']) {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    page.on('pageerror', e => { failed = true; console.error(`hitShots: page error: ${e}`); });
    page.on('console', m => { if (m.type() === 'error') console.error(`hitShots: ${m.text()}`); });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/look/hitvignette.html?px=${px}&clip=${clip}`, { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
    await page.waitForTimeout(300);
    const file = join(out, `${clip}-${px}px.png`);
    await page.screenshot({ path: file, fullPage: true });
    console.log(`hitShots: ${file}`);
    await page.close();
  }
} finally { await browser.close(); await server.close(); }
if (failed) process.exit(1);
