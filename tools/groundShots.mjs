/**
 * The ground's look gate shot (in the strike video game; G5 of the graphics plan, 2026-12-06): the game served by
 * vite, a mission at its normal speed, and for each camera the ground drawn in full and then full near and baked far
 * (switched live, as the graphics panel does: `__strike.setGraphics`), one shot each, a second apart while it runs
 * (the pause's grey off). The world moves that second; the ground does not.
 *
 *   node tools/groundShots.mjs <out prefix> <dpr> [WxH, 1920x1080]
 *
 * Cameras: geisa-hold, `battle` (the opening's), `town300` (300 m from the position), `band` (550 m, the near ground's
 * band across the picture), `bandLow` (520 m and low, the band across the middle over open fields: its worst);
 * harz-2, `dam` (the lead column's, once one is on the map).
 *
 * @module
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, WEBGPU_FLAG, launchBrowser } from './lib/lookPage.mjs';

const [prefix, dprArg = '1', size = '1920x1080'] = process.argv.slice(2);
if (!prefix) throw new Error('groundShots: node tools/groundShots.mjs <out prefix> <dpr> [WxH]');
const DPR = Number(dprArg), [W, H] = size.split('x').map(Number);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MISSIONS = {
  'geisa-hold': { battle: 'start', town300: { dist: 300 }, band: { dist: 550, el: 0.42 }, bandLow: { dist: 520, el: 0.2 } },
  'harz-2': { dam: 'lead' },
};
const VARIANTS = { full: { bakedFar: false }, far: { bakedFar: true } };

const server = await createServer({ root: ROOT, logLevel: 'warn', server: { port: 0, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG, WEBGPU_FLAG]);
const errors = [];
try {
  for (const [mission, cameras] of Object.entries(MISSIONS)) {
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(`${mission}: ${String(e).slice(0, 300)}`));
    page.on('console', m => { if (m.type() === 'error') errors.push(`${mission} console: ${m.text().slice(0, 300)}`); });
    await page.goto(`${base}/look/game.html?mission=${mission}`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
    const start = await page.evaluate(() => window.__strike.cameraNow());
    for (const [view, c] of Object.entries(cameras)) {
      if (c === 'lead') await page.waitForFunction(() => { window.__strike.lookAtLead(); return window.__strike.onMap() > 0; }, null, { timeout: 120000, polling: 1000 });
      else if (c === 'start') await page.evaluate(s => window.__strike.lookFrom(s), start);
      else await page.evaluate(([cam, s]) => { window.__strike.lookAtPosition(cam.dist); const now = window.__strike.cameraNow(); window.__strike.lookFrom({ ...now, az: s.az, ...(cam.el ? { el: cam.el } : {}) }); }, [c, start]);
      const held = await page.evaluate(() => window.__strike.cameraNow());
      for (const [name, rung] of Object.entries(VARIANTS)) {
        await page.evaluate(r => window.__strike.setGraphics(r), rung);
        await page.evaluate(cam => window.__strike.lookFrom(cam), held);
        await page.waitForTimeout(1200);
        await page.screenshot({ path: `${prefix}-${W}x${H}@${DPR}-${view}-${name}.png` });
      }
    }
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}
console.log(JSON.stringify(errors));
