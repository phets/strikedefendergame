/**
 * A held aim's frame times (in the strike video game; the owner's playtest of 2026-12-15: geisa-hold dropped to 24 fps
 * late in the mission while he aimed with the B-52): the built game (dist/strikedefendergame-look.html:
 * `node tools/lookGame.mjs`) on a mission, headless on the GPU, vsync and the frame-rate limit off. The battle is run
 * on at x4 with strikes on the column's lead (window.__strike.strikeLead) until each checkpoint's game time; there the
 * clock goes back to x1, the camera to the lead at play zoom, the aiming unit is picked, and the pointer is held over
 * the lead and moved a few pixels a frame (a hand's tremor) for `--seconds` s while every drawn frame is timed
 * (lookView.ts's frame log).
 *
 * This is play, not a stress scene: the mission's own battle, one unit aimed. Prints, a checkpoint: the median, p95,
 * p99 and worst frame, ms, the frames over 16.6 ms, the vehicles on the map; and the GPU's mean, ms, sampled from the
 * renderer's timestamps in the same span (`--gpu`: a run of its own with the stats on, which cost frame time).
 *
 *   node tools/aimProfile.mjs [--mission geisa-hold] [--unit buff] [--at 30,420] [--seconds 10] [--size 1920x1080]
 *                             [--dist 2000] [--gpu] [--file dist/strikedefendergame-look.html] [--out <json>]
 *                             [--shot <prefix>]
 *
 * Run it through the heavy queue. `--shot <prefix>`: a picture of the aim at the end of each checkpoint's span
 * (`<prefix>-<at>s.png`; after the timing, so it disturbs nothing). Keep it close on the aim: geisa-hold's wider
 * frames may show the enemy's reserve park.
 *
 * @module
 */
import { existsSync, writeFileSync } from 'node:fs';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, UNCAPPED_FLAGS, launchBrowser, lookFileUrl } from './lib/lookPage.mjs';

/** The graphics settings' key in localStorage: `GRAPHICS_KEY` in src/render/core/graphicsSettings.ts. */
const GRAPHICS_KEY = 'strike.graphics.v1';
const arg = (name, otherwise) => { const k = process.argv.indexOf(`--${name}`); return k > 0 ? process.argv[k + 1] : otherwise; };
const has = name => process.argv.includes(`--${name}`);
const MISSION = arg('mission', 'geisa-hold'), UNIT = arg('unit', 'buff'), SECONDS = Number(arg('seconds', 10)), DIST = Number(arg('dist', 2000));
const AT = arg('at', '30,420').split(',').map(Number), [W, H] = arg('size', '1920x1080').split('x').map(Number);
const FILE = arg('file', 'dist/strikedefendergame-look.html'), OUT = arg('out'), GPU = has('gpu'), SHOT = arg('shot');
if (!existsSync(FILE)) throw new Error(`aimProfile: no ${FILE}: build it first, node tools/lookGame.mjs`);
/** The strikes that keep the battle going while it is run on: which type, every (s of the page's time). */
const PLAN = [['hog', 6], ['pig', 9], ['heavy', 7], ['light', 5]];

const browser = await launchBrowser([...AWAKE_FLAGS, ...UNCAPPED_FLAGS, COVERED_AWAKE_FLAG]);
const report = { mission: MISSION, unit: UNIT, size: `${W}x${H}`, gpu: GPU, checkpoints: [], errors: [] };
try {
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  if (GPU) await context.addInitScript(key => localStorage.setItem(key, JSON.stringify({ stats: true })), GRAPHICS_KEY);
  const page = await context.newPage();
  page.on('pageerror', e => report.errors.push(String(e)));
  await page.goto(lookFileUrl(FILE, `mission=${MISSION}`), { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 180000 });
  // (The aiming unit bought first: the tray holds six, the mission's own units among them, and a purchase past a full
  // tray fails without a word, so bought last it was never there and another unit was aimed. The laptop, 2026-12-17.)
  const bought = await page.evaluate(unit => { const s = window.__strike; s.setMoney(1e6); const isBought = s.buyNow(unit); for (const t of ['hog', 'pig', 'heavy', 'light']) if (t !== unit) s.buyNow(t); return isBought || s.pickType(unit); }, UNIT);
  if (!bought) throw new Error(`aimProfile: the aiming unit ${UNIT} could not be bought (the tray full?)`);
  for (const at of AT) {
    // (Run on at x4 to the checkpoint, the column's lead struck now and then so the battle goes as one played.)
    const ended = await page.evaluate(async ({ at, plan, unit }) => {
      const s = window.__strike, next = plan.map(() => 0);
      // (A battery picked while it is run on: no aircraft's aim is previewed under the resting pointer.)
      s.pickType('light');
      s.setSpeed(4);
      while (s.time() < at) {
        await new Promise(f => setTimeout(f, 200));
        if (s.isPaused()) return true;
        const now = performance.now() / 1000;
        plan.forEach((p, k) => { if (now >= next[k] && s.strikeLead(p[0])) next[k] = now + p[1]; });
      }
      s.setSpeed(1);
      s.setMoney(1e6);
      return !s.pickType(unit);
    }, { at, plan: PLAN, unit: UNIT });
    if (ended) { report.checkpoints.push({ at, skipped: 'the battle ended or the unit is missing' }); continue; }
    // (Wait out the aiming unit's readiness: the aim is drawn only by a ready unit.)
    const isPicked = await page.evaluate(unit => { const s = window.__strike; for (let k = 0; k < 16; k++) s.stageCooldown(k, 99, 'ready', 1); return s.pickType(unit); }, UNIT);
    if (!isPicked) { report.checkpoints.push({ at, skipped: `${UNIT} not in the tray` }); continue; }
    const target = await page.evaluate(dist => {
      const s = window.__strike, lead = s.roadVehicles()[0] ?? null;
      const p = s.leadIn(0) ?? lead;
      if (!p) return null;
      s.lookAtPoint(p.x, p.y, dist);
      return p;
    }, DIST);
    await page.waitForTimeout(500);
    const px = target && await page.evaluate(({ x, y }) => window.__strike.screenOf(x, y), target);
    const at0 = px ?? { x: W / 2, y: H / 2 };
    await page.mouse.move(at0.x, at0.y);
    await page.evaluate(() => { window.__frameLog = []; window.__gpuLog = []; });
    const t0 = Date.now();
    for (let n = 0; Date.now() - t0 < SECONDS * 1000; n++) {
      // (A hand's tremor round the aim: a few pixels, never still for long.)
      await page.mouse.move(at0.x + 6 * Math.sin(n * 0.7), at0.y + 4 * Math.cos(n * 1.1));
      if (GPU) await page.evaluate(() => { const g = window.__strike.frameStats()?.gpuMs; if (typeof g === 'number' && g > 0) window.__gpuLog.push(g); });
      await page.waitForTimeout(8);
    }
    const r = await page.evaluate(() => {
      const log = window.__frameLog, gpu = window.__gpuLog, s = window.__strike;
      window.__frameLog = undefined;
      const ms = []; for (let k = 0; k + 2 < log.length; k += 3) ms.push(log[k]);
      const sorted = [...ms].sort((a, b) => a - b), at = q => +sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))].toFixed(2);
      const c = s.census();
      return { time: +s.time().toFixed(1), frames: ms.length, median: at(0.5), p95: at(0.95), p99: at(0.99), worst: at(1), over16: ms.filter(v => v > 16.6).length,
        gpuMean: gpu.length ? +(gpu.reduce((p, q) => p + q, 0) / gpu.length).toFixed(2) : null, vehicles: c.vehicles, wrecks: c.wrecks, bursts: c.bursts, aimed: s.forecastLoss() };
    });
    if (SHOT) await page.screenshot({ path: `${SHOT}-${at}s.png` });
    report.checkpoints.push({ at, unit: UNIT, target, ...r });
    console.log(JSON.stringify({ at, unit: UNIT, ...r }));
  }
} finally { await browser.close(); }
if (OUT) writeFileSync(OUT, JSON.stringify(report, null, 1));
if (report.errors.length) { console.error(report.errors.slice(0, 3).join('\n')); process.exit(1); }
