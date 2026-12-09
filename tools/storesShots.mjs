/**
 * The aircraft as the battle draws them, their stores full, part-dropped and spent (in the strike video game; 3D
 * Models' check of src/render/units/mergedStores.ts): look/storesCheck.html for each type, state and view, served by
 * vite, headless on the GPU, closed at the end. Shot on two checkouts (before and after a change), the pairs compare.
 *
 *   node tools/storesShots.mjs <out folder>
 *
 * Writes <out>/<type>-<state>-<view>.png. Run it through the heavy queue.
 *
 * @module
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WEBGPU_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const [out] = process.argv.slice(2);
if (!out) throw new Error('storesShots: node tools/storesShots.mjs <out folder>');
mkdirSync(out, { recursive: true });
/** Each type: its stores' weapon and its rounds full, part-dropped (none for a stick that drops at once) and spent. */
const TYPES = {
  buff: { weapon: 'm117', states: { full: 1, empty: 0 } },
  pig: { weapon: 'mk82se', states: { full: 3, part: 2, empty: 0 } },
  viper: { weapon: 'agm65', states: { full: 6, part: 3, empty: 0 } },
  hog: { weapon: 'agm65', states: { full: 2, part: 1, empty: 0 } },
};
const VIEWS = ['below', 'above'];
const { server, origin } = await startVite();
const browser = await launchBrowser([WEBGPU_FLAG]);
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  page.on('pageerror', e => { console.error(`storesShots: page error: ${e}`); code = 1; });
  page.on('console', m => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) { console.error(`storesShots: console: ${m.text().slice(0, 300)}`); code = 1; } });
  for (const [type, t] of Object.entries(TYPES)) for (const [state, rounds] of Object.entries(t.states)) for (const view of VIEWS) {
    await page.goto(`${origin}look/storesCheck.html?id=${type}&weapon=${t.weapon}&rounds=${rounds}&full=${t.states.full}&view=${view}`, { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(out, `${type}-${state}-${view}.png`) });
  }
} catch (e) { console.error(`storesShots: ${String(e)}`); code = 1; }
await browser.close();
await server.close();
console.log(`storesShots: ${out}`);
process.exit(code);
