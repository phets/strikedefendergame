/**
 * The mission objectives on the battle map pictured (in the strike video game; src/ui/objectiveInk.ts, the owner's pick
 * of 2026-12-20, round 2 at the regular line). The look's page served by vite, headless on the GPU, opened on a Geisa
 * mission (`?mission=`, a save with Geisa done), its battle run some seconds at x4, then paused; from the opening
 * camera and closer:
 *
 * - `live`: as the rules have it (nothing done; a hold not pressed);
 * - `threat`: the holding stretches of the first objective's watch pushed back 80 m (window.__strike.pushLineBack: the
 *   front's own state, so the rules read it threatened), only on a mission whose objective watches any;
 * - `done`: every objective staged done (window.__strike.stageObjectives: the tag's verb, the tick, the red arrows
 *   gone);
 * - `live-b`: `live` 1.5 s later (the arrows' chevrons slid on);
 * - `train-<k>`, `train-<k>-b`: arrow k's chevron train from 300 m over its way's middle, 1.5 s apart;
 * - `pens`: arrow 0's train where it starts, by our line, from 450 m with the LIGHT's aim hovered beside it (one pen for all three);
 * - `close-<k>`: objective k's middle (its tag in the light look) from 650 m (play distance), as the rules have it.
 *
 * The frame's pace and GPU time with the objectives drawn and without (staged off) at the opening camera go in
 * report.json, with each objective's state at each shot.
 *
 *   node tools/objectiveShots.mjs <out folder> <geisa-hold|geisa-nw|geisa-south|geisa-town>
 *
 * Writes `<out>/<mission>-<shot>.png`.
 *
 * @module
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, launchBrowser, seedSave, startVite, wonSave } from './lib/lookPage.mjs';

const [out, mission] = process.argv.slice(2);
const GEISA = ['geisa-hold', 'geisa-nw', 'geisa-south', 'geisa-town'];
/** Each mission's file (src/missions/geisa/). */
const FILES = { 'geisa-hold': 'm1', 'geisa-nw': 'm2', 'geisa-south': 'm3', 'geisa-town': 'm4' };
if (!out || !GEISA.includes(mission ?? '')) throw new Error('objectiveShots: node tools/objectiveShots.mjs <out folder> <geisa-hold|geisa-nw|geisa-south|geisa-town>');
mkdirSync(out, { recursive: true });
const [VW, VH] = (process.env.VIEW ?? '1366x768').split('x').map(Number);
/** How long the battle runs at x4 before the shots, ms. */
const RUN_MS = 6000;
const { server, origin } = await startVite({ hmr: false });
const browser = await launchBrowser(AWAKE_FLAGS);
const report = { mission, shots: {}, pace: {}, errors: [] };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on('pageerror', e => { report.errors.push(String(e)); console.error(`objectiveShots: page error: ${e}`); code = 1; });
  await seedSave(page, wonSave(GEISA));
  await page.goto(`${origin}look/game.html?rung=4&testSpeed=4&mission=${mission}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 240000 });
  if (await page.evaluate(() => window.__strike.isPaused())) await page.keyboard.press('Space');
  await page.waitForTimeout(RUN_MS);
  await page.keyboard.press('Space');
  const opening = await page.evaluate(() => window.__strike.cameraNow());
  /** The frames' pace and GPU time over `ms`. */
  const pace = ms => page.evaluate(async t => {
    const g = [], gpu = [];
    let last = performance.now();
    const t0 = last;
    await new Promise(done => { const tick = () => { const n = performance.now(); g.push(n - last); last = n; const ms2 = window.__strike.gpuMs(); if (ms2 !== null) gpu.push(ms2); if (n - t0 < t) requestAnimationFrame(tick); else done(); }; requestAnimationFrame(tick); });
    g.sort((a, b) => a - b); gpu.sort((a, b) => a - b);
    const mean = a => (a.length ? +(a.reduce((p, q) => p + q, 0) / a.length).toFixed(2) : null);
    return { frameMean: mean(g), frameP99: +g[Math.floor(g.length * 0.99)].toFixed(1), gpuMean: mean(gpu), gpuP99: gpu.length ? +gpu[Math.floor(gpu.length * 0.99)].toFixed(2) : null, passes: window.__strike.gpuPasses() };
  }, ms);
  const shot = async name => {
    await page.mouse.move(VW - 4, VH - 4);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(out, `${mission}-${name}.png`) });
    report.shots[name] = await page.evaluate(() => window.__strike.objectives());
    console.log(`objectiveShots: ${name} ${JSON.stringify(report.shots[name])}`);
  };
  await shot('live');
  // (The chevrons slide: the same view 1.5 s on.)
  await shot('live-b');
  report.pace.with = await pace(3000);
  await page.evaluate(() => window.__strike.stageObjectives(false));
  report.pace.without = await pace(3000);
  await page.evaluate(() => window.__strike.stageObjectives(null));
  console.log(`objectiveShots: pace ${JSON.stringify({ with: report.pace.with.gpuMean, without: report.pace.without.gpuMean })}`);
  const objectives = await page.evaluate(() => window.__strike.objectives());
  // (The threat: the first objective that holds a watch, its first three stretches pushed back.)
  const watch = await page.evaluate(() => window.__strike.front()?.stretches?.length ?? 0);
  const threat = { 'geisa-hold': [0, 1, 2], 'geisa-south': [3, 4] }[mission];
  if (threat && watch) {
    await page.evaluate(([k, m]) => window.__strike.pushLineBack(k, m), [threat, 80]);
    await shot('threat');
  }
  await page.evaluate(n => window.__strike.stageObjectives(Array.from({ length: n }, () => true)), objectives.length);
  await shot('done');
  await page.evaluate(() => window.__strike.stageObjectives(null));
  for (let k = 0; k < objectives.length; k++) {
    const [x, y] = objectives[k].mid;
    await page.evaluate(([px, py]) => window.__strike.lookAtPoint(px, py, 650), [x, y]);
    await shot(`close-${k}`);
  }
  // (Each arrow's train close up, as the owner looked at it: from 300 m over its way's middle, and a second on.)
  const arrows = JSON.parse(readFileSync(`src/missions/geisa/${FILES[mission]}.json`, 'utf8')).objectives?.arrows ?? [];
  for (let k = 0; k < arrows.length; k++) {
    const path = arrows[k].path, [x, y] = path[Math.floor(path.length / 2)];
    await page.evaluate(([px, py]) => window.__strike.lookAtPoint(px, py, 300), [x, y]);
    await shot(`train-${k}`);
    await shot(`train-${k}-b`);
  }
  // (The pen compared: arrow 0's train near our line (the tanks' zone lines) with the LIGHT's aim hovered beside it.)
  if (arrows.length) {
    const [x, y] = arrows[0].path[0];
    await page.evaluate(([px, py]) => window.__strike.lookAtPoint(px, py, 450), [x, y]);
    await page.evaluate(() => { window.__strike.stageFleet(['light', 'hog']); window.__strike.pickType('light'); });
    await page.waitForTimeout(400);
    await page.mouse.move(VW * 0.6, VH * 0.4, { steps: 6 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(out, `${mission}-pens.png`) });
  }
  await page.evaluate(c => window.__strike.lookFrom(c), opening);
} catch (e) {
  report.errors.push(String(e));
  console.error(`objectiveShots: ${e}`);
  code = 1;
} finally {
  writeFileSync(join(out, `${mission}-report.json`), JSON.stringify(report, null, 1));
  await browser.close();
  await server.close();
}
process.exit(code);
