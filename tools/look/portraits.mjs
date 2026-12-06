/**
 * The cards' portraits (src/render/cards/portraits.ts): look/portraits.html served by Vite, opened in the installed
 * Chrome headless on the GPU (as measure.mjs), each model drawn there (src/render/look/portraitPage.ts) and its WebP
 * written to src/render/cards/portraits/<id>.webp. Run again after a model changes; under the old repository's heavy
 * queue (a browser on the GPU):
 *   node tools/look/portraits.mjs
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launchBrowser, startVite } from '../lib/lookPage.mjs';

process.chdir(fileURLToPath(new URL('../..', import.meta.url)));
const OUT = 'src/render/cards/portraits';
const { server, origin } = await startVite({ config: true });
const browser = await launchBrowser();
try {
  const tab = await browser.newPage({ viewport: { width: 1100, height: 700 } });
  tab.on('pageerror', e => console.error(`[page] ${String(e)}`));
  tab.on('console', m => { if (m.type() === 'error' || process.env.LOOK_DEBUG) console.error(`[page] ${m.text()}`); });
  await tab.goto(`${origin}look/portraits.html`, { waitUntil: 'load', timeout: 120000 });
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
