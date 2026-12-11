/**
 * The profiling scene's frame times on this machine (in the strike video game; the owner, 2026-12-10: "A dedicated
 * mission with lots and lots of units and action should be set up for profiling"): the built game
 * (dist/strikedefendergame-look.html: `node tools/lookGame.mjs`) opened on `profile-1` (src/missions/profile/m1.json),
 * headless on the GPU, vsync and the frame-rate limit off. The scene plays itself (src/game/profileDirector.ts: its
 * calls and its camera by the game's time), so nothing is pressed here; every run is the same battle from the same
 * places.
 *
 * A STRESS SCENE, NEVER PLAY: about three times the vehicles of the busiest mission a player has, every kind of call
 * at once. Its frame times say whether a change made the picture cheaper or dearer; they are never a player's frame
 * time and are never quoted as one (docs/roles/rendering.md, "The profiling scene").
 *
 *   node tools/profileMission.mjs [--size 1920x1080] [--runs 1] [--seconds 60] [--settle 10] [--preset N]
 *                                 [--out dist/profile/profile-1] [--no-gpu] [--file dist/strikedefendergame-look.html]
 *                                 [--mission <id>]
 *
 * Each run is one page load: the scene settles for `--settle` s of the game's time, then every drawn frame is timed
 * for `--seconds` s of it (the view's own timing, from one drawn frame to the next: lookView.ts's frame log), and a
 * picture is taken at the end of the span (the busiest moment of it; after the timing, so it disturbs nothing). Then,
 * unless `--no-gpu`, one more load times the GPU alone over the same span: the renderer's timestamps, turned on as a
 * player's stats overlay turns them on. They cost frame time themselves (the rendering card: 3.9 against 4.5 ms),
 * which is why the frame times come from the loads without them.
 *
 * Prints, a run: the median, p95, p99 and worst frame, ms, the frames over 16.6 ms, the vehicles and the draw calls;
 * then the GPU's mean, ms. Writes `<out>-<size>.json` (everything, with each run's slowest frames and their game
 * times) and `<out>-<size>-run<k>.png`. `--preset N` holds the graphics preset N (`?rung=N`; the page's own choice
 * otherwise: the full look where this browser profile keeps none). Exit 1 on a page error.
 *
 * @module
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, UNCAPPED_FLAGS, launchBrowser, lookFileUrl, watchErrors } from './lib/lookPage.mjs';

/** The graphics settings' key in localStorage: `GRAPHICS_KEY` in src/render/core/graphicsSettings.ts. */
const GRAPHICS_KEY = 'strike.graphics.v1';
const arg = (name, otherwise) => { const k = process.argv.indexOf(`--${name}`); return k > 0 ? process.argv[k + 1] : otherwise; };
const has = name => process.argv.includes(`--${name}`);
/** `--mission <id>`: another mission's view timed the same way (its own start, nothing pressed); profile-1 otherwise. */
const MISSION = arg('mission', 'profile-1');
const SIZE = arg('size', '1920x1080'), [W, H] = SIZE.split('x').map(Number);
const RUNS = Number(arg('runs', 1)), SECONDS = Number(arg('seconds', 60)), SETTLE = Number(arg('settle', 10));
const PRESET = arg('preset'), OUT = arg('out', 'dist/profile/profile-1'), FILE = arg('file', 'dist/strikedefendergame-look.html');
if (!(W > 0 && H > 0 && RUNS > 0 && SECONDS > 0 && SETTLE >= 0)) throw new Error('profileMission: --size WxH --runs N --seconds S --settle S');
if (!existsSync(FILE)) throw new Error(`profileMission: no ${FILE}: build it first, node tools/lookGame.mjs`);
mkdirSync(dirname(OUT), { recursive: true });

const HEADER = `PROFILING SCENE ${MISSION}: a stress scene, never play. Do not quote these frame times as a player's.`;
const query = `mission=${MISSION}${PRESET === undefined ? '' : `&rung=${PRESET}`}`;
const round = (v, digits = 2) => +v.toFixed(digits);
/** The value `share` of the way through the sorted list `sorted`. */
const at = (sorted, share) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];

/** One load of the scene on a page of `browser`: settled, then watched for the span. `gpu`: the GPU's timestamps on
 * (the stats overlay's switch), its times sampled a frame instead of the frame log. `shot`: the picture's file. */
async function load(browser, { gpu = false, shot = null } = {}) {
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const page = await context.newPage(), errors = [];
  const watch = watchErrors(page, { tag: 'profileMission', errors });
  if (gpu) await page.addInitScript(key => localStorage.setItem(key, JSON.stringify({ stats: true })), GRAPHICS_KEY);
  try {
    await page.goto(lookFileUrl(FILE, query), { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 180000 });
    await page.waitForFunction(t => window.__strike.time() >= t, SETTLE, { timeout: 120000, polling: 100 });
    const r = await page.evaluate(async ({ seconds, isGpu }) => {
      const s = window.__strike, from = s.time(), log = isGpu ? null : (window.__frameLog = []);
      const draws = [], vehicles = [], gpuMs = [], frame = () => new Promise(f => requestAnimationFrame(f));
      let census = s.census(), busiest = census, sampleAt = 0, last = -1;
      while (s.time() - from < seconds) {
        await frame();
        // (The GPU's time of each drawn frame, once: the timestamps come a frame or two late, read as they come.)
        if (isGpu && s.frames() !== last) { last = s.frames(); const g = s.frameStats()?.gpuMs; if (typeof g === 'number' && g > 0) gpuMs.push(g); }
        if (performance.now() < sampleAt) continue;
        sampleAt = performance.now() + 250;
        census = s.census();
        if (census.vehicles >= busiest.vehicles) busiest = census;
        draws.push(s.frameStats()?.draws ?? 0); vehicles.push(census.vehicles);
      }
      window.__frameLog = undefined;
      const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
      return { log, draws, vehicles, gpuMs, from, to: s.time(), busiest, end: census, adapter: adapter?.info ? [adapter.info.vendor, adapter.info.architecture, adapter.info.device, adapter.info.description].filter(Boolean).join(' ') : null, rung: window.__look?.rung ?? null, dpr: devicePixelRatio };
    }, { seconds: SECONDS, isGpu: gpu });
    if (shot) await page.screenshot({ path: shot });
    return { ...r, errors, failed: watch.failed };
  } finally { await context.close(); }
}

/** A frame-time run's figures from its load `r`. */
function figuresOf(r) {
  const frames = [];
  for (let k = 0; k + 2 < r.log.length; k += 3) frames.push([r.log[k], r.log[k + 1]]);
  const ms = frames.map(f => f[0]).sort((a, b) => a - b), sorted = list => [...list].sort((a, b) => a - b);
  return {
    frames: ms.length, medianMs: round(at(ms, 0.5)), p95Ms: round(at(ms, 0.95)), p99Ms: round(at(ms, 0.99)), maxMs: round(ms[ms.length - 1]),
    meanMs: round(ms.reduce((a, b) => a + b, 0) / ms.length), over16: ms.filter(v => v > 16.6).length,
    slowest: [...frames].sort((a, b) => b[0] - a[0]).slice(0, 5).map(([v, t]) => ({ ms: round(v, 1), at: round(t, 1) })),
    vehicles: { median: at(sorted(r.vehicles), 0.5), most: Math.max(...r.vehicles) }, draws: { median: at(sorted(r.draws), 0.5), most: Math.max(...r.draws) },
    busiest: r.busiest, atEnd: r.end, gameSpan: [round(r.from, 1), round(r.to, 1)], errors: r.errors,
  };
}

const report = { header: HEADER, mission: MISSION, size: `${W}x${H}`, dpr: 1, preset: PRESET ?? 'the page\'s own (the full look unless this browser profile keeps another)', settleS: SETTLE, seconds: SECONDS, uncapped: true, headless: true, adapter: null, runs: [], gpu: null };
let failed = false;
console.log(HEADER);
const browser = await launchBrowser([...AWAKE_FLAGS, ...UNCAPPED_FLAGS, COVERED_AWAKE_FLAG]);
try {
  for (let k = 1; k <= RUNS; k++) {
    const r = await load(browser, { shot: `${OUT}-${SIZE}-run${k}.png` }), f = figuresOf(r);
    report.adapter ??= r.adapter;
    report.runs.push(f);
    failed ||= r.failed;
    console.log(`run ${k} (${SIZE}, uncapped, game time ${f.gameSpan[0]}-${f.gameSpan[1]} s, ${f.frames} frames): median ${f.medianMs} ms, p95 ${f.p95Ms}, p99 ${f.p99Ms}, max ${f.maxMs}; over 16.6 ms: ${f.over16}; vehicles ${f.vehicles.median} (most ${f.vehicles.most}, ${f.busiest.wrecks} knocked out, ${f.busiest.onRoads} on roads, ${f.busiest.aircraft} aircraft); draw calls ${f.draws.median} (most ${f.draws.most})`);
  }
  if (!has('no-gpu')) {
    const r = await load(browser, { gpu: true });
    failed ||= r.failed;
    report.gpu = r.gpuMs.length ? { meanMs: round(r.gpuMs.reduce((a, b) => a + b, 0) / r.gpuMs.length), medianMs: round(at([...r.gpuMs].sort((a, b) => a - b), 0.5)), maxMs: round(Math.max(...r.gpuMs)), frames: r.gpuMs.length, note: 'a load of its own with the renderer\'s timestamps on, which cost frame time themselves' } : null;
    console.log(report.gpu ? `GPU (its own load, timestamps on): mean ${report.gpu.meanMs} ms, median ${report.gpu.medianMs}, max ${report.gpu.maxMs} over ${report.gpu.frames} frames` : 'GPU: no timestamps came (the adapter gives none)');
  }
} finally { await browser.close(); }
console.log(`adapter: ${report.adapter}`);
writeFileSync(`${OUT}-${SIZE}.json`, JSON.stringify(report, null, 1));
console.log(`written: ${OUT}-${SIZE}.json`);
process.exit(failed ? 1 : 0);
