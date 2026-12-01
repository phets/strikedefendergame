// The aircraft's light, close up (a video game; Rendering's check of the aircraft's skin under the day's sky probe,
// src/render/units/aircraftSkin.ts): each packed aircraft on look/aircraft.html from the views in VIEWS, under the
// battle's light as it is now and as it was (?light=old), <out>/<id>-<view>-<new|old>.png. Served by vite, headless on
// the GPU, closed at the end.
//
//   node tools/aircraftLightShots.mjs <out folder> [ids, f16,a10,ah1,b52,c130] [views, all]   (LIGHT=new: the new only)
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { assertPackedFresh } from './packedFresh.mjs';

const [out, ids = 'f16,a10,ah1,b52,c130', only] = process.argv.slice(2);
if (!out) throw new Error('aircraftLightShots: node tools/aircraftLightShots.mjs <out folder> [ids] [views]');
mkdirSync(out, { recursive: true });
assertPackedFresh(ids.split(',').map(id => `packed/aircraft/${id}.glb`));
/** The views (aircraftShots.mjs's): the reference's chase from behind and above, a 3/4 from the front, the side, from
 * below banked; each its query, its distance for a 16 m fighter (scaled by the model's length). */
const VIEWS = {
  chase: 'az=10&el=34&dist=15&fov=36&ahead=3.2&look=-0.3&bank=-12',
  front34: 'az=215&el=12&dist=21&fov=32&ahead=0.5',
  side: 'az=90&el=3&dist=24&fov=36&ahead=0',
  under: 'az=150&el=-18&dist=22&fov=32&ahead=0.5&bank=-15',
};
/** Each model's length over the F-16's (its views' distances scaled by it). */
const SIZE = { f16: 1, a10: 1.07, ah1: 0.85, b52: 3.0, c130: 1.85, f111: 1.4, f4g: 1.17 };
const server = await createServer({ configFile: false, root: '.', base: './', publicDir: false, logLevel: 'warn', server: { port: 5412, strictPort: false, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--enable-unsafe-webgpu'] });
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  page.on('pageerror', e => console.error(`aircraftLightShots: page error: ${e}`));
  page.on('console', m => { if (m.type() === 'error') console.error(`aircraftLightShots: ${m.text()}`); });
  for (const id of ids.split(',')) {
    for (const [name, view] of Object.entries(VIEWS).filter(([n]) => !only || only.split(',').includes(n))) {
      const scaled = view.replace(/dist=([\d.]+)/, (_, d) => `dist=${(Number(d) * (SIZE[id] ?? 1)).toFixed(1)}`);
      for (const light of process.env.LIGHT ? [process.env.LIGHT] : ['new', 'old']) {
        await page.goto(`${base}/look/aircraft.html?id=${id}&${scaled}&light=${light}${process.env.EXTRA ?? ''}`, { waitUntil: 'load', timeout: 120000 });
        await page.waitForFunction(() => window.__shot?.ready, null, { timeout: 120000 });
        await page.screenshot({ path: join(out, `${id}-${name}-${light}.png`) });
        console.log(`aircraftLightShots: ${id}-${name}-${light}.png`);
      }
    }
  }
} finally {
  await browser.close();
  await server.close();
}
