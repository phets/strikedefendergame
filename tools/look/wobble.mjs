/**
 * The picture's frame-to-frame unrest with the camera still (the owner: "trees drawn in lower LOD wobble" on rungs 1
 * and 2 at a few frames a second): a look page served by Vite, opened headless on the GPU (as measure.mjs), its clock
 * paused (P), `count` frames pictured one after another; each written as <out>-<k>.png, for a comparison of what moves
 * though nothing should. Run under the old repository's heavy queue:
 *   node tools/look/wobble.mjs <page, e.g. look/lookgame.html?rung=1> <out.png> [count] [width height]
 *
 * @module
 */
import { fileURLToPath } from 'node:url';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, launchBrowser, startVite } from '../lib/lookPage.mjs';

const [page = 'look/lookgame.html', out = 'wobble.png', count = '6', w = '1920', h = '1080'] = process.argv.slice(2);
process.chdir(fileURLToPath(new URL('../..', import.meta.url)));
const { server, origin } = await startVite({ config: true });
const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG]);
try {
  const tab = await browser.newPage({ viewport: { width: Number(w), height: Number(h) } });
  await tab.goto(`${origin}${page}`, { waitUntil: 'load', timeout: 120000 });
  await tab.waitForFunction(() => window.__look?.ready, null, { timeout: 300000 });
  await tab.keyboard.press('KeyP');
  // Settled: a second of frames before the first picture.
  await tab.evaluate(() => new Promise(r => setTimeout(r, 1000)));
  for (let k = 0; k < Number(count); k++) {
    await tab.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    await tab.screenshot({ path: out.replace(/\.png$/, `-${k}.png`) });
  }
  console.log(JSON.stringify({ page, count: Number(count) }));
} finally {
  await browser.close();
  await server.close();
}
