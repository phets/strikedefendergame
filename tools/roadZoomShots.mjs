/**
 * A video game's units on its roads as the camera pulls back (the owner, 2026-12-20: "a tank becomes hidden under a
 * road as I zoom out"): the look's one file (tools/lookGame.mjs) on a mission started by the page's address, headless
 * on the GPU, paused, the camera over each of the first road vehicles at each distance given, the same turn and tilt;
 * each shot cropped round the vehicle (its place on the screen, `__strike.screenOf`).
 *
 *   node tools/roadZoomShots.mjs <look file> <out folder> [mission geisa-hold] [vehicles 3] [WxH 1366x768]
 *   DISTS=200,500,900,1400,2000 (m)  EL=0.75 (the camera's tilt, rad; unset: the mission's own)  QUERY=extra=page&args
 *   CROP=160 (px)  FULL=1 (also the whole frame, `full-v<k>-<dist>.png`)
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, launchBrowser, lookFileUrl } from './lib/lookPage.mjs';

const [file, out, mission = 'geisa-hold', count = '3', size = '1366x768'] = process.argv.slice(2);
if (!file || !out) throw new Error('roadZoomShots: node tools/roadZoomShots.mjs <look file> <out> [mission] [vehicles] [WxH]');
mkdirSync(out, { recursive: true });
const [W, H] = size.split('x').map(Number);
const DISTS = (process.env.DISTS ?? '200,500,900,1400,2000').split(',').map(Number);
/** The crop round the vehicle, px. */
const CROP = Number(process.env.CROP ?? 160);
const report = { mission, dists: DISTS, vehicles: [], errors: [] };
let code = 0;
const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG]);
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => { report.errors.push(String(e)); code = 1; });
  page.on('console', m => { if (m.type() === 'error') report.errors.push(`console: ${m.text().slice(0, 300)}`); });
  await page.goto(lookFileUrl(file, `rung=0&nowatch&mission=${mission}${process.env.QUERY ? `&${process.env.QUERY}` : ''}`), { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 300000 });
  await page.waitForFunction(() => window.__strike.roadVehicles().length > 0, null, { timeout: 300000, polling: 500 });
  await page.waitForTimeout(Number(process.env.SETTLE_MS ?? 8000));
  if (!(await page.evaluate(() => window.__strike.isPaused?.() ?? false))) await page.keyboard.press('KeyP');
  await page.mouse.move(W - 4, 4);
  const base = await page.evaluate(() => window.__strike.cameraNow());
  const vehicles = (await page.evaluate(() => window.__strike.roadVehicles())).slice(0, Number(count));
  report.vehicles = vehicles; report.camera = base;
  for (const [k, v] of vehicles.entries()) {
    for (const d of DISTS) {
      const el = process.env.EL ? Number(process.env.EL) : base.el;
      await page.evaluate(c => window.__strike.lookFrom(c), { at: { x: v.x, y: v.y }, az: base.az, el, dist: d });
      await page.waitForTimeout(2500);
      const q = (await page.evaluate(p => window.__strike.screenOf(p.x, p.y), v)) ?? { x: W / 2, y: H / 2 };
      const x = Math.round(Math.min(Math.max(q.x - CROP / 2, 0), W - CROP)), y = Math.round(Math.min(Math.max(q.y - CROP / 2, 0), H - CROP));
      await page.screenshot({ path: join(out, `v${k}-${d}.png`), clip: { x, y, width: CROP, height: CROP } });
      if (process.env.FULL) await page.screenshot({ path: join(out, `full-v${k}-${d}.png`) });
    }
  }
  await page.close();
} catch (e) { report.errors.push(String(e)); code = 1; }
await browser.close();
writeFileSync(join(out, 'roadZoomShots.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report));
process.exit(code);
