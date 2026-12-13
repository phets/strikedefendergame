/**
 * The units' cooldowns on the battle's shelf (in the strike video game; the owner's take C, grease pencil on an acetate
 * flap over each cut-out): geisa-south opened, paused, the fleet staged as the HOG, the LIGHT and the COBRA (and, for the
 * models' check, every unit type), each set through the rules' own state (window.__strike.stageCooldown: charges left,
 * the charge gap's or the cooldown's share run) to four states, the shelf pictured at play size (1366 x 768):
 *   1 all charges full; 2 one charge spent and the 1 s gap half run (HOG; COBRA two spent), the LIGHT just fired
 *   (its cooldown 15 % run); 3 all spent, the cooldown 60 % run; 4 the cooldown just ended, every charge back (a strip of
 *   frames through the moment).
 * Each state: the whole frame, a 1:1 crop of the shelf (no scaling) and a 3x crop of the first three bays (plain pixel
 * scaling of the 1:1 frame: detail only). Then every unit type in the shelf's bays (the pips must clear each model), and
 * the frame time over the geisa-south spot, the game running, cooldowns running.
 *
 *   node tools/cooldownFlapShots.mjs <out folder> [WxH, 1366x768]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, UNCAPPED_FLAGS, WEBGPU_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2], [VW, VH] = (process.argv[3] ?? '1366x768').split('x').map(Number);
if (!out) throw new Error('cooldownFlapShots: node tools/cooldownFlapShots.mjs <out folder> [WxH]');
mkdirSync(out, { recursive: true });
/** The shelf's place at the bottom left (shelf.ts SHELF_PLACE: 15 % of the height, about 8.2 times as wide), px, and the
 * first three bays' for the 3x crop. */
const shelfH = Math.round(VH * 0.15), SHELF = { left: 0, top: VH - shelfH - 14, width: Math.min(VW, Math.round(shelfH * 8.35)), height: shelfH + 14 };
const BAYS = { left: Math.round(shelfH * 0.6), top: SHELF.top, width: Math.round(shelfH * 2.5), height: SHELF.height };
/** The staged fleet: the HOG (1 charge since 2026-12-13; 2 or 3 with its +1 RUN nodes), the LIGHT (1), the COBRA (4). */
const FLEET = ['hog', 'light', 'cobra'];
/** Each state: per unit [charges left, phase, share run]; null charges = full. */
const STATES = {
  1: [[null, 'ready', 1], [null, 'ready', 1], [null, 'ready', 1]],
  2: [[1, 'gap', 0.5], [0, 'cooldown', 0.15], [2, 'gap', 0.5]],
  3: [[0, 'cooldown', 0.6], [0, 'cooldown', 0.6], [0, 'cooldown', 0.6]],
};
const { server, origin } = await startVite();
const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG, WEBGPU_FLAG, ...UNCAPPED_FLAGS]);
const report = { shots: [], errors: [], fleet: [], frames: {} };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on('pageerror', e => { report.errors.push(String(e).slice(0, 300)); code = 1; });
  page.on('console', m => { if (m.type() === 'error') console.log(`page: ${m.text().slice(0, 300)}`); });
  await page.goto(`${origin}look/game.html?mission=geisa-south`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 240000 });
  await page.addStyleTag({ content: 'body > div[style*="11px monospace"] { display: none !important; }' });
  await page.waitForTimeout(2500);
  if (!(await page.evaluate(() => window.__strike.isPaused()))) await page.keyboard.press('Space');
  await page.mouse.move(VW / 2, 200);
  const wait = ms => page.waitForTimeout(ms);
  const fleet = templates => page.evaluate(t => window.__strike.stageFleet(t), templates);
  /** Stage the fleet's first units to `rows` ([charges or null for full, phase, share]). */
  const stage = (rows, from = 0) => page.evaluate(([r, k0]) => r.forEach(([n, ph, d], k) => window.__strike.stageCooldown(k0 + k, n ?? 99, ph, d)), [rows, from]);
  /** The whole frame, the shelf 1:1 and the first bays 3x, as `name`. */
  const shoot = async name => {
    const shot = await page.screenshot();
    writeFileSync(join(out, `${name}-frame.png`), shot);
    await sharp(shot).extract(SHELF).png().toFile(join(out, `${name}-shelf.png`));
    await sharp(shot).extract(BAYS).resize(BAYS.width * 3, BAYS.height * 3, { kernel: 'nearest' }).png().toFile(join(out, `${name}-bays3x.png`));
    report.shots.push(name);
    console.log(`cooldownFlapShots: ${name}`);
  };
  report.fleet = await fleet(FLEET);
  await wait(1500);
  // (Nothing picked: every unit at rest in its cut-out.)
  await page.evaluate(() => window.__strike.pick(9));
  await wait(4000);
  for (const s of [1, 2, 3]) { await stage(STATES[s]); await wait(1500); await shoot(`state${s}`); }
  // 4: from state 3, every charge back at once: the moment and after it.
  await stage(STATES[3]); await wait(1500);
  await stage([[null, 'ready', 1], [null, 'ready', 1], [null, 'ready', 1]]);
  // (Each frame of the moment as soon as the last is in: a screenshot takes a while; the ms each was taken at, kept.)
  const strip = [], t0 = Date.now();
  report.endFramesMs = [];
  for (const at of [0, 120, 240, 400, 650, 1100]) {
    const d = at - (Date.now() - t0);
    if (d > 0) await wait(d);
    report.endFramesMs.push(Date.now() - t0);
    strip.push(await page.screenshot({ clip: { x: SHELF.left, y: SHELF.top, width: SHELF.width, height: SHELF.height } }));
  }
  await shoot('state4');
  const W = SHELF.width, H = SHELF.height;
  await sharp({ create: { width: W, height: (H + 4) * strip.length, channels: 3, background: '#111' } })
    .composite(strip.map((b, k) => ({ input: b, left: 0, top: k * (H + 4) }))).png().toFile(join(out, 'state4-strip.png'));
  // Every unit type in the bays (each model with its pips: cooldown 60 % run, its charges spent), then all full.
  if (process.env.MODELS !== '0') {
    for (const [name, set] of [['modelsA', ['hog', 'light', 'cobra', 'viper', 'pig', 'buff']], ['modelsB', ['weasel', 'heavy']]]) {
      report.fleet = await fleet(set);
      const k0 = 0;
      await wait(1500);
      // (The cards made again: the pick back on nothing.)
      await page.evaluate(() => window.__strike.pick(9));
      // (A gun's desk model not yet made ready loads in the battle: its time.)
      await wait(10000);
      const rows = set.map(() => [0, 'cooldown', 0.6]);
      await stage(rows, k0); await wait(1500); await shoot(`${name}-cool`);
      await stage(set.map(() => [null, 'ready', 1]), k0); await wait(1500); await shoot(`${name}-full`);
      await stage(set.map((_, j) => [j % 2, j % 2 ? 'gap' : 'cooldown', 0.3]), k0); await wait(1500); await shoot(`${name}-mixed`);
    }
  }
  // The frame time over the spot, the game running (uncapped), cooldowns running.
  if (process.env.FRAMES !== '0') {
    const frames = () => page.evaluate(async () => { const f = () => new Promise(r => requestAnimationFrame(r)); for (let k = 0; k < 30; k++) await f(); const d = []; let t = performance.now(); for (let k = 0; k < 600; k++) { await f(); const n = performance.now(); d.push(n - t); t = n; } d.sort((a, b) => a - b); return { mean: +(d.reduce((a, b) => a + b, 0) / d.length).toFixed(2), p50: +d[d.length >> 1].toFixed(2), p95: +d[Math.floor(d.length * 0.95)].toFixed(2), max: +d[d.length - 1].toFixed(2) }; });
    await stage(STATES[1]);
    await page.keyboard.press('Space'); await wait(1000);
    report.frames.ready = await frames();
    await stage(STATES[3]);
    report.frames.cooling = await frames();
    report.shelfDraws = await page.evaluate(() => window.__shelf?.draws?.() ?? null);
  }
} catch (e) { console.error(`cooldownFlapShots: ${e?.stack ?? e}`); code = 1; }
finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
  await server.close();
}
process.exit(code);
