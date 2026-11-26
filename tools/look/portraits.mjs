// The cards' portraits (src/render/cards/portraits.ts): look/portraits.html served by Vite, opened in the installed
// Chrome headless on the GPU (as measure.mjs), each model drawn there (src/render/look/portraitPage.ts) and its WebP
// written to src/render/cards/portraits/<id>.webp. Run again after a model changes; under the old repository's heavy
// queue (a browser on the GPU):
//   node tools/look/portraits.mjs
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

process.chdir(fileURLToPath(new URL('../..', import.meta.url)));
const OUT = 'src/render/cards/portraits';
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const server = await createServer({ server: { port: 0, strictPort: false }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({
  headless: true, ...(CHROME ? { executablePath: CHROME } : {}),
  args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'],
});
try {
  const tab = await browser.newPage({ viewport: { width: 1100, height: 700 } });
  tab.on('pageerror', e => console.error(`[page] ${String(e)}`));
  tab.on('console', m => { if (m.type() === 'error' || process.env.LOOK_DEBUG) console.error(`[page] ${m.text()}`); });
  await tab.goto(`${server.resolvedUrls.local[0]}look/portraits.html`, { waitUntil: 'load', timeout: 120000 });
  const shots = await tab.evaluate(() => window.__portraits);
  mkdirSync(OUT, { recursive: true });
  for (const [id, url] of Object.entries(shots)) {
    const bytes = Buffer.from(url.replace(/^data:image\/webp;base64,/, ''), 'base64');
    writeFileSync(`${OUT}/${id}.webp`, bytes);
    console.log(`${OUT}/${id}.webp ${(bytes.length / 1024).toFixed(1)} kB`);
  }
} finally {
  await browser.close();
  await server.close();
}
