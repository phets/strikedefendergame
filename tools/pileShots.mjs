/**
 * The settled piles drawn together, checked in a real battle (in the strike video game; src/render/destruction/
 * settledBatch.ts): the game served by vite, headless on the GPU, the mission played fast with real strikes on the lead
 * column (the rules bring the houses down), and at each moment of SHOTS the battle paused and pictured from the lead's
 * camera twice, the piles together (`__strike.setPileBatch(true)`) and each on its own (false, as before), and the two
 * compared: the pixels that differ by more than DIFF of 255, and the mean difference. The moments: `falling` (from the
 * fourth strike on, the first to bring a house down, its houses mid-collapse, from the column's lead), then with the
 * strikes done `embers` (the latest settled pile, `__strike.pileSpots`, its house's charred faces glowing) and
 * `settled` (the first pile, from further). The fallen houses, the frame's draws and the collapses' draws each way
 * (`__strike.drawCensus`, by kind) printed with each; at the end the batch's worst frame of copying.
 *
 * `SWITCH=lod` in the environment: the same battle, each moment pictured with the piles' far detail on
 * (`__strike.setPileLod(true)`, the prototype) and off (every cell in full, as before), from play zoom, mid, close and
 * low; then a zoom over one pile across the switch distance, frame by frame each way (`zoom-<k>-on|off.png`), the
 * cells drawn far in each.
 *
 *   node tools/pileShots.mjs <out folder> [query, rung=5] [mission, geisa-town]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { createServer } from 'vite';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, UNCAPPED_FLAGS, WEBGPU_FLAG, launchBrowser } from './lib/lookPage.mjs';

const [out, query = 'rung=5', mission = 'geisa-town'] = process.argv.slice(2);
if (!out) throw new Error('pileShots: node tools/pileShots.mjs <out folder> [query] [mission]');
mkdirSync(out, { recursive: true });
const W = 1920, H = 1080, DIFF = 8, STRIKES = 30, UNTIL_S = 200, SWITCH = process.env.SWITCH ?? 'batch';
if (!['batch', 'lod'].includes(SWITCH)) throw new Error(`pileShots: SWITCH ${SWITCH}: batch or lod`);
const TYPES = ['pig', 'buff', 'hog', 'viper', 'heavy', 'light'];
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const server = await createServer({ root: ROOT, logLevel: 'warn', server: { port: 0, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await launchBrowser([...AWAKE_FLAGS, ...UNCAPPED_FLAGS, COVERED_AWAKE_FLAG, WEBGPU_FLAG]);
const report = { query, mission, shots: {}, errors: [] };

/** The two pictures `a` and `b` compared: pixels differing by more than DIFF in any channel, and the mean difference. */
async function compare(a, b) {
  const [x, y] = await Promise.all([a, b].map(f => sharp(f).raw().toBuffer()));
  let over = 0, sum = 0;
  for (let k = 0; k < x.length; k += 3) {
    const d = Math.max(Math.abs(x[k] - y[k]), Math.abs(x[k + 1] - y[k + 1]), Math.abs(x[k + 2] - y[k + 2]));
    if (d > DIFF) over++;
    sum += Math.abs(x[k] - y[k]) + Math.abs(x[k + 1] - y[k + 1]) + Math.abs(x[k + 2] - y[k + 2]);
  }
  return { over, mean: +(sum / x.length).toFixed(4) };
}

try {
  const context = await browser.newContext({ viewport: { width: W, height: H } });
  const page = await context.newPage();
  page.on('pageerror', e => report.errors.push(String(e).slice(0, 300)));
  page.on('console', m => { if (m.type() === 'error') report.errors.push(m.text().slice(0, 300)); });
  await page.goto(`${base}/look/game.html?mission=${mission}&testSpeed=8&${query}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
  const paused = async on => { if ((await page.evaluate(() => window.__strike.isPaused())) !== on) await page.keyboard.press('KeyP'); };
  /** The moment `name` pictured both ways, compared: from `dist` m, at settled pile `pile` (`__strike.pileSpots`'s
   * index; -1 the latest; none: the column's lead). */
  const shoot = async (name, dist, pile, turn = 0, el = null) => {
    await paused(true);
    const at = await page.evaluate(([d, k, t, e]) => {
      window.__strike.lookAtLead();
      const spots = window.__strike.pileSpots(), p = k == null ? null : spots.at(k), c = window.__strike.cameraNow();
      window.__strike.lookFrom({ ...c, ...(p ? { at: { x: p.x, y: -p.z } } : {}), az: c.az + t, dist: d ?? c.dist, ...(e == null ? {} : { el: e }) });
      return p ? { x: Math.round(p.x), y: Math.round(-p.z), piles: spots.length } : null;
    }, [dist, pile, turn, el]);
    const files = {}, draws = {};
    for (const [tag, on] of [['together', true], ['apart', false], ['again', true]]) {
      await page.evaluate(([v, w]) => (w === 'lod' ? window.__strike.setPileLod(v) : window.__strike.setPileBatch(v)), [on, SWITCH]);
      await page.waitForTimeout(1500);
      files[tag] = join(out, `${name}-${tag}.png`);
      await page.screenshot({ path: files[tag] });
      // (The collapses' draws in this frame, by kind: the same houses both ways.)
      if (SWITCH === 'lod') draws[`${tag}Lod`] = await page.evaluate(() => window.__strike.pileLodStats());
      draws[tag] = await page.evaluate(async () => Object.fromEntries(Object.entries(await window.__strike.drawCensus(8)).filter(([k]) => k.includes('collapses')).map(([k, v]) => [k, v.main])));
    }
    const row = { at, time: await page.evaluate(() => +window.__strike.time().toFixed(1)), fallen: await page.evaluate(() => window.__strike.fallen().length), stats: await page.evaluate(() => window.__strike.frameStats()),
      apart: await compare(files.together, files.apart), again: await compare(files.together, files.again), draws };
    report.shots[name] = row;
    console.log(`pileShots: ${name} ${JSON.stringify(row)}`);
  };
  await page.keyboard.press(']');
  let done = 0, next = 0, k = 0;
  while (done < STRIKES && (await page.evaluate(() => window.__strike.time())) < UNTIL_S) {
    await page.waitForTimeout(100);
    const t = await page.evaluate(() => window.__strike.time());
    if (t < next) continue;
    next = t + 3;
    const hit = await page.evaluate(type => { window.__strike.setMoney(99999); return window.__strike.strikeLead(type); }, TYPES[k++ % TYPES.length]);
    if (hit) done++;
    // (Once some houses are down, a strike's houses caught mid-collapse.)
    if (hit && done >= 4 && !report.shots.falling) {
      const was = await page.evaluate(() => window.__strike.fallen().length);
      const fell = await page.waitForFunction(n => window.__strike.fallen().length > n, was, { timeout: 20000 }).then(() => true, () => false);
      if (fell) {
        await page.waitForTimeout(600);
        await shoot('falling', 250);
        await paused(false);
      }
    }
  }
  report.struck = done;
  // (The latest pile while its house's embers glow, from near; then the first pile from further: both settled in the batch.)
  await page.waitForTimeout(8000);
  await shoot('embers', 70, -1);
  // (The same, the camera turned a little: whether the piles apart change which of two slabs in one plane shows.)
  await shoot('embersTurned', 70, -1, 0.06);
  await shoot('settled', 120, 0);
  if (SWITCH === 'lod') {
    // (More places: play zoom, mid, close, the switch line in view, low over the ground.)
    await shoot('play', 320, -1);
    await shoot('mid', 190, -1, 1.2);
    await shoot('close', 40, -1, 0.5);
    await shoot('closeEdge', 90, -1, 2.4, 0.35);
    await shoot('low', 60, 0, 3, 0.12);
    // (A zoom over the first pile across the switch distance, each frame both ways.)
    report.zoom = [];
    for (let k = 0; k < 8; k++) {
      const dist = 110 + k * 14;
      await page.evaluate(d => { const p = window.__strike.pileSpots()[0], c = window.__strike.cameraNow(); window.__strike.lookFrom({ ...c, at: { x: p.x, y: -p.z }, dist: d }); }, dist);
      const row = { dist };
      for (const [tag, on] of [['on', true], ['off', false]]) {
        await page.evaluate(v => window.__strike.setPileLod(v), on);
        await page.waitForTimeout(800);
        await page.screenshot({ path: join(out, `zoom-${k}-${tag}.png`) });
        row[tag] = await page.evaluate(() => window.__strike.pileLodStats());
      }
      row.diff = await compare(join(out, `zoom-${k}-on.png`), join(out, `zoom-${k}-off.png`));
      report.zoom.push(row);
      console.log(`pileShots: zoom ${JSON.stringify(row)}`);
    }
    await page.evaluate(() => window.__strike.setPileLod(true));
  }
  // (The batch's copying: the longest a frame's took, ms, over the battle; BUDGET keeps it short.)
  report.copying = await page.evaluate(() => window.__strike.pileBatchMs());
  // (Each batched pile's slot against its own paint: none should differ.)
  report.probe = await page.evaluate(() => window.__strike.pileProbe());
  console.log(`pileShots: probe ${report.probe.length} differ ${JSON.stringify(report.probe.slice(0, 12))}`);
  console.log(`pileShots: copying ${JSON.stringify(report.copying)}`);
  await context.close();
} finally {
  await browser.close();
  await server.close();
}
writeFileSync(join(out, 'pileShots.json'), JSON.stringify(report, null, 1));
console.log(`pileShots: errors ${JSON.stringify(report.errors)}`);
