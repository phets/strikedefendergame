/**
 * The moving front's two lines on GATE's ground, pictured (3D Models' M1 check): the look page with `?line=1`
 * (src/dev/look/lookGame.ts: five M1s of ours facing five T-72s, one of each side hurt, one knocked out), served by
 * Vite, headless on the GPU, its clock paused, one picture per view. Run under the heavy queue:
 *   node tools/lineShots.mjs <out folder> [extra query, e.g. linemove=2] [views, e.g. lineNear,line424]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';

const [out = 'line-shots', query = '', only = 'lineMap,lineNear,lineLow,lineSlope,lineFoe,lineSide,line424,line1000'] = process.argv.slice(2);
const outDir = join(process.cwd(), out);
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
mkdirSync(outDir, { recursive: true });
const { server, origin } = await startVite({ config: true });
const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG]);
const errors = [], notes = [];
try {
  const tab = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  tab.on('pageerror', e => errors.push(String(e)));
  tab.on('console', m => { if (m.text().startsWith('line:')) notes.push(m.text()); });
  await tab.goto(`${origin}look/lookgame.html?line=1&only=${only}${query ? `&${query}` : ''}`, { waitUntil: 'load', timeout: 120000 });
  await tab.waitForFunction(() => window.__look?.ready, null, { timeout: 300000 });
  for (const v of only.split(',')) {
    await tab.evaluate(name => window.__look.setView(name), v);
    // (Moving lines run on a little, so their tracks have run; still ones settle.)
    await tab.evaluate(() => window.__look.frames(90));
    await tab.screenshot({ path: join(outDir, `${v}.png`) });
  }
} finally {
  writeFileSync(join(outDir, 'lineShots.json'), JSON.stringify({ query, only, notes, errors }, null, 1));
  await browser.close();
  await server.close();
}
