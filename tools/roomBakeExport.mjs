/**
 * The operations room's bake scene taken from the running game (in the strike video game; the ops-room main screen,
 * `?room=ops`, P6): the look's game page served by Vite, headless on the GPU, opened on the chapter's table with the
 * opening off; the room as the game laid it out (`window.__table.roomBake()`, src/ui/room/roomBakeScene.ts) written
 * for tools/bake/roomBake.py. Run under the heavy queue:
 *
 *   node tools/roomBakeExport.mjs <out json>
 *
 * @module
 */
import { writeFileSync } from 'node:fs';
import { AWAKE_FLAGS, WEBGPU_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2];
if (!out) throw new Error('roomBakeExport: node tools/roomBakeExport.mjs <out json>');
const { server, origin } = await startVite({ port: 5432, hmr: false });
const browser = await launchBrowser([...AWAKE_FLAGS, WEBGPU_FLAG]);
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(`${origin}look/game.html?opening=off&room=ops`, { waitUntil: 'commit', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready && window.__table?.view === 'table', null, { timeout: 240000 });
  const scene = await page.evaluate(() => window.__table.roomBake?.() ?? null);
  if (!scene) throw new Error('roomBakeExport: the page has no ops room');
  writeFileSync(out, JSON.stringify(scene));
  console.log(`roomBakeExport: ${scene.meshes.length} meshes, ${scene.emitters.length} bright areas -> ${out}`);
} finally {
  await browser.close();
  await server.close();
}
