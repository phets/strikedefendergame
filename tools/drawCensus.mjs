/**
 * Where a frame's draws go (in the strike video game; C2 of the graphics plan, 2026-12-07): the same battles as
 * tools/matrixCpu.mjs (geisa-1's battle camera, harz-2's DAM late wave, strikes on the lead column, paused), then the
 * renderer's draws counted, paused and in play at x1 (and in play with the empty instanced meshes drawn, as before C2's
 * second step), by the scene's containers above each (`__strike.drawCensus`), world pass and shadow passes.
 *
 *   node tools/drawCensus.mjs <out prefix> <dpr>
 *
 * The walks too (`__strike.walkCensus`): the objects the cull's and the matrix walks visit, by the same containers.
 *
 * `MISSION=<id>`: that mission only (geisa-4: GEISA NIGHTFALL). `QUERY=a=1&b=2`: added to the page's address (a
 * preset held, `rung=5`; a part left out, `collapseOff=walks`). Writes `<prefix>-1920x1080@<dpr>.json`.
 *
 * @module
 */
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, UNCAPPED_FLAGS, WEBGPU_FLAG, launchBrowser } from './lib/lookPage.mjs';

const [prefix, dprArg = '1'] = process.argv.slice(2);
if (!prefix) throw new Error('drawCensus: node tools/drawCensus.mjs <out prefix> <dpr>');
const DPR = Number(dprArg), W = 1920, H = 1080;
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MISSIONS = {
  'geisa-1': { strikes: 30, untilS: 200, camera: ['battle', 'start'] },
  'harz-2': { strikes: 30, untilS: 300, camera: ['dam', 'lead'] },
  'geisa-4': { strikes: 30, untilS: 200, camera: ['battle', 'start'] },
};
const TYPES = ['pig', 'buff', 'hog', 'viper', 'heavy', 'light'];
const server = await createServer({ root: ROOT, logLevel: 'warn', server: { port: 0, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await launchBrowser([...AWAKE_FLAGS, ...UNCAPPED_FLAGS, COVERED_AWAKE_FLAG, WEBGPU_FLAG]);
const report = { size: `${W}x${H}@${DPR}`, views: {}, errors: [] };
try {
  for (const [mission, m] of Object.entries(MISSIONS).filter(([id]) => !process.env.MISSION || id === process.env.MISSION)) {
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
    const page = await context.newPage();
    page.on('pageerror', e => report.errors.push(`${mission}: ${String(e).slice(0, 300)}`));
    page.on('console', msg => { if (msg.type() === 'error') report.errors.push(`${mission} console: ${msg.text().slice(0, 300)}`); });
    await page.goto(`${base}/look/game.html?mission=${mission}&testSpeed=8${process.env.QUERY ? `&${process.env.QUERY}` : ''}`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
    const start = await page.evaluate(() => window.__strike.cameraNow());
    await page.keyboard.press(']');
    const struck = await page.evaluate(async ([n, untilS, types]) => {
      let done = 0, next = 0, k = 0;
      while (done < n && window.__strike.time() < untilS) {
        await new Promise(r => setTimeout(r, 100));
        const t = window.__strike.time();
        if (t < next) continue;
        next = t + 3;
        window.__strike.setMoney(99999);
        if (window.__strike.strikeLead(types[k++ % types.length])) done++;
      }
      return done;
    }, [m.strikes, m.untilS, TYPES]);
    await page.waitForTimeout(3000);
    if (!(await page.evaluate(() => window.__strike.isPaused()))) await page.keyboard.press('KeyP');
    const [view, camera] = m.camera;
    if (camera === 'lead') await page.evaluate(() => window.__strike.lookAtLead());
    else await page.evaluate(s => window.__strike.lookFrom(s), start);
    await page.waitForTimeout(2500);
    const census = await page.evaluate(() => window.__strike.drawCensus(8));
    const total = Object.values(census).reduce((t, c) => ({ main: t.main + c.main, shadow: t.shadow + c.shadow }), { main: 0, shadow: 0 });
    const walks = await page.evaluate(() => window.__strike.walkCensus?.() ?? null);
    const row = { mission, struck, walks, time: await page.evaluate(() => +window.__strike.time().toFixed(1)), stats: await page.evaluate(() => window.__strike.frameStats()), total, census };
    await page.keyboard.press('BracketLeft');
    await page.keyboard.press('KeyP');
    await page.waitForTimeout(1500);
    row.play = await page.evaluate(() => window.__strike.drawCensus(8));
    // (The same with the empty instanced meshes drawn, as before C2's second step: rendererInternals.ts.)
    await page.evaluate(() => window.__strike.setSkipEmpty(false));
    row.playDrawn = await page.evaluate(() => window.__strike.drawCensus(8));
    await page.evaluate(() => window.__strike.setSkipEmpty(true));
    await page.keyboard.press('KeyP');
    await page.screenshot({ path: `${prefix}-${W}x${H}@${DPR}-${view}.png` });
    report.views[view] = row;
    console.log(view, JSON.stringify({ mission, struck, time: row.time, total, top: Object.entries(census).slice(0, 30) }, null, 1));
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}
writeFileSync(`${prefix}-${W}x${H}@${DPR}.json`, JSON.stringify(report, null, 1));
console.log(JSON.stringify(report.errors));
