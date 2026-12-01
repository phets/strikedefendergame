// An aircraft model's pictures (a video game; 3D Models' check of a model against its reference): close up on
// look/aircraft.html as packed, under the game's light, from the views in VIEWS, then in the battle itself: the type's card flying a pass on the first column's lead (window.__strike
// strikeLead), the camera over it, a frame every FRAME_MS, and the shelf with the type picked. Served by vite, headless
// on the GPU, closed at the end.
//
//   node tools/aircraftShots.mjs <out folder> [model id, f16] [card template, viper] [mission, geisa-1]
//   (FILE=f16_2048: the close views of another packing of it; CLOSE_ONLY=1: the close views alone; BG: a backdrop's URL;
//   VIEW_<name>: that view's query instead, as for a cockpit further forward)
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { assertPackedFresh } from './packedFresh.mjs';

const [out, id = 'f16', template = 'viper', mission = 'geisa-1'] = process.argv.slice(2);
if (!out) throw new Error('aircraftShots: node tools/aircraftShots.mjs <out folder> [model id] [card template] [mission]');
mkdirSync(out, { recursive: true });
assertPackedFresh([`packed/aircraft/${id}.glb`]);
/** The close views: the reference's chase from behind and above, a 3/4 from the front, the side; each its query. */
const VIEWS = {
  chase: 'az=10&el=34&dist=15&fov=36&ahead=3.2&look=-0.3&bank=-12',
  front34: 'az=215&el=12&dist=21&fov=32&ahead=0.5',
  side: 'az=90&el=3&dist=24&fov=36&ahead=0',
  under: 'az=150&el=-18&dist=22&fov=32&ahead=0.5&bank=-15',
  rear34: 'az=38&el=22&dist=19&fov=34&ahead=-0.5&look=0.2',
  cockpit: 'az=118&el=14&dist=5.2&fov=30&ahead=2.6&look=0.75',
  cockpitRear: 'az=20&el=22&dist=6&fov=30&ahead=2.4&look=0.9',
  nozzle: 'az=24&el=8&dist=14&fov=16&ahead=-7.0&look=0',
};
const FRAME_MS = 400, FRAMES = 30;
const server = await createServer({ configFile: false, root: '.', base: './', publicDir: false, logLevel: 'warn', server: { port: 5411, strictPort: false, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--enable-unsafe-webgpu'] });
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  page.on('pageerror', e => console.error(`aircraftShots: page error: ${e}`));
  const bg = process.env.BG ? `&bg=${encodeURIComponent(process.env.BG)}` : '', file = process.env.FILE ? `&file=${process.env.FILE}` : '', tag = process.env.FILE ?? id;
  for (const [name, view] of process.env.BATTLE_ONLY ? [] : Object.entries(VIEWS)) {
    {                                                                 // (the canopy as the file has it: glass since 2026-11-30)
      await page.goto(`${base}/look/aircraft.html?id=${id}&${process.env[`VIEW_${name}`] ?? view}${bg}${file}`, { waitUntil: 'load', timeout: 120000 });
      await page.waitForFunction(() => window.__shot?.ready, null, { timeout: 120000 });
      await page.screenshot({ path: join(out, `${tag}-${name}.png`) });
      console.log(`aircraftShots: ${tag}-${name}.png`);
    }
  }
  if (process.env.CLOSE_ONLY) process.exit(0);
  // the battle: the type's pass on the lead, a frame every FRAME_MS; then the shelf with the type picked
  await page.goto(`${base}/look/game.html?mission=${mission}&cash=20000`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 60, null, { timeout: 180000 });
  await page.waitForTimeout(1500);
  // (the pass needs a column on the map: the game run, sped up, until the first one is in)
  if (await page.evaluate(() => window.__strike.isPaused())) await page.keyboard.press('KeyP');
  await page.keyboard.press('BracketRight'); await page.keyboard.press('BracketRight');
  await page.waitForFunction(() => window.__strike.onMap() > 0, null, { timeout: 180000 });
  // (and its lead 60 m along its road: the order tried every half second until the rules take it)
  let struck = false;
  for (let k = 0; k < 240 && !struck; k++) { struck = await page.evaluate(t => window.__strike.strikeLead(t), template); if (!struck) await page.waitForTimeout(500); }
  await page.keyboard.press('BracketLeft'); await page.keyboard.press('BracketLeft');
  console.log(`aircraftShots: ${template} on the lead: ${struck}`);
  await page.evaluate(() => window.__strike.lookAtLead());
  if (await page.evaluate(() => window.__strike.isPaused())) await page.keyboard.press('KeyP');
  for (let k = 0; k < FRAMES; k++) {
    await page.waitForTimeout(FRAME_MS);
    await page.screenshot({ path: join(out, `${id}-battle-${String(k).padStart(2, '0')}.png`) });
  }
  await page.keyboard.press('KeyP');
  await page.evaluate(t => window.__strike.pickType(t), template);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(out, `${id}-shelf.png`) });
  console.log('aircraftShots: battle and shelf done');
} finally { await browser.close(); await server.close(); }
