/**
 * The tanks' wrecks pictured (3D Models' wreck check; src/render/units/lookUnits.ts WRECK, the damage masks): the look
 * page with `?wrecks=1` (src/dev/look/lookGame.ts: three M1s and three T-72s, each trio hurt, burning and burnt out),
 * served by Vite, headless on the GPU, one picture per view. Run under the heavy queue:
 *   node tools/wreckShots.mjs <out folder> [views, e.g. wrecks,wrecksOurs,wrecksTheirs]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';

const [out = 'wreck-shots', only = 'wrecks,wrecksOurs,wrecksTheirs'] = process.argv.slice(2);
const outDir = join(process.cwd(), out);
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
mkdirSync(outDir, { recursive: true });
const { server, origin } = await startVite({ config: true });
const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG]);
const errors = [];
try {
  const tab = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  tab.on('pageerror', e => errors.push(String(e)));
  await tab.goto(`${origin}look/lookgame.html?wrecks=1&only=${only}`, { waitUntil: 'load', timeout: 120000 });
  await tab.waitForFunction(() => window.__look?.ready, null, { timeout: 300000 });
  for (const v of only.split(',')) {
    await tab.evaluate(name => window.__look.setView(name), v);
    // (A few seconds on: the burning wreck's fire grown, the burnt-out one's long over.)
    await tab.evaluate(() => window.__look.frames(240));
    await tab.screenshot({ path: join(outDir, `${v}.png`) });
  }
} finally {
  writeFileSync(join(outDir, 'wreckShots.json'), JSON.stringify({ only, errors }, null, 1));
  await browser.close();
  await server.close();
}
