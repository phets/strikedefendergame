/**
 * The operations room pictured from its gallery (in the strike video game; the ops-room main screen, `?room=ops`): the
 * look's game page served by Vite, headless on the GPU, opened on the chapter's table with the opening off, its fixed
 * gallery shot taken at 1920 x 1080 and 1366 x 768. Errors in report.json. Run under the heavy queue:
 *
 *   node tools/roomShots.mjs <out folder> [prefix]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, WEBGPU_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2], prefix = process.argv[3] ?? 'gallery';
if (!out) throw new Error('roomShots: node tools/roomShots.mjs <out folder> [prefix]');
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite({ port: 5431, hmr: false });
const browser = await launchBrowser([...AWAKE_FLAGS, WEBGPU_FLAG]);
const errors = [];
try {
  for (const [w, h] of [[1920, 1080], [1366, 768]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)); });
    await page.goto(`${origin}look/game.html?opening=off&room=ops`, { waitUntil: 'commit', timeout: 180000 });
    await page.waitForFunction(() => window.__table?.ready && window.__table?.view === 'table', null, { timeout: 240000 });
    // (A few seconds for the textures' upload and the projector's settle.)
    await page.waitForTimeout(4000);
    await page.screenshot({ path: join(out, `${prefix}-${w}x${h}.png`) });
    await page.close();
  }
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify({ errors }, null, 1));
  await browser.close();
  await server.close();
}
