/**
 * The briefings' worker checked against the page's own painting (in the strike video game; src/ui/board/briefOffThread.ts):
 *   1. the table opened with `?briefWorker=off` (the briefings painted on the page's thread, as before), until ready;
 *      then a worker paints the same slides again and every mark and map it hands back is compared, pixel by pixel,
 *      with the page's own (`__brief.compareWorker()`): none missing, none of another size or origin, and no pixel apart;
 *   2. the table opened as the player opens it: its briefings painted in the workers (the console's word), none on the
 *      page (no fallback's warning).
 * Headless on the GPU. Exits 1 on any difference.
 *
 *   node tools/briefWorkerCheck.mjs [out.json]   LOAD_MODE=dev (default: vite's dev server) or file (the built look page)
 *
 * @module
 */
import { existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';

const MODE = process.env.LOAD_MODE ?? 'dev';
let server = null, base;
if (MODE === 'dev') { const v = await startVite({ config: true }); server = v.server; base = `${v.origin}look/game.html`; }
else {
  const file = resolve('dist/strikedefendergame-look.html');
  if (!existsSync(file)) throw new Error(`briefWorkerCheck: no ${file} (node tools/lookGame.mjs)`);
  base = pathToFileURL(file).href;
}
const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG]);
const result = { mode: MODE };
let failed = false;
try {
  // (1: the page's own painting, then the worker's against it.)
  {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    const said = [];
    page.on('console', m => said.push(m.text()));
    page.on('pageerror', e => { failed = true; console.error(`page error: ${e}`); });
    await page.goto(`${base}?briefWorker=off`, { waitUntil: 'commit', timeout: 180000 });
    await page.waitForFunction(() => window.__table?.ready, null, { timeout: 300000, polling: 250 });
    if (said.some(t => t.startsWith('briefings painted in'))) { failed = true; console.error('?briefWorker=off still painted in a worker'); }
    result.compare = await page.evaluate(() => window.__brief.compareWorker());
    const c = result.compare;
    console.log(`compared ${c.marks} marks and ${c.maps} maps (${c.pixels} px): ${c.differ} px differ, at most ${c.most}; missing ${c.missing.length}, other size ${c.otherSize.length}; the worker ${Math.round(c.workerMs)} ms`);
    if (!c.marks || !c.maps || c.differ || c.missing.length || c.otherSize.length) { failed = true; console.error(JSON.stringify({ missing: c.missing.slice(0, 12), otherSize: c.otherSize.slice(0, 12), worst: c.worst }, null, 1)); }
    await page.close();
  }
  // (2: the player's page: painted in the workers.)
  {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    const said = [];
    page.on('console', m => said.push(m.text()));
    page.on('pageerror', e => { failed = true; console.error(`page error: ${e}`); });
    await page.goto(base, { waitUntil: 'commit', timeout: 180000 });
    await page.waitForFunction(() => window.__table?.ready, null, { timeout: 300000, polling: 250 });
    result.worker = said.filter(t => t.startsWith('briefings painted') || t.startsWith('the briefings are painted on the page'));
    console.log(result.worker.join('\n') || 'no word of the briefings');
    if (!result.worker.some(t => t.startsWith('briefings painted in')) || result.worker.some(t => t.startsWith('the briefings are painted on the page'))) { failed = true; console.error('the player\'s page did not paint its briefings in the workers'); }
    await page.close();
  }
} finally {
  await browser.close();
  await server?.close();
}
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(result, null, 1));
console.log(failed ? 'briefWorkerCheck: FAILED' : 'briefWorkerCheck: the worker\'s briefings are the page\'s, pixel for pixel');
process.exit(failed ? 1 : 0);
