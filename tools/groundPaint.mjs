/**
 * Whether the battle's ground is painted from its first frame (in the strike video game; the laptop's diagnosis of
 * 2026-12-17: through the try-out link about 2 runs in 3 drew the ground as haze only for the battle's first 6 to 7 s,
 * its pipelines still being made): the built game (dist/strikedefendergame-look.html, `node tools/lookGame.mjs`) opened
 * cold `--runs` times, each in a browser of its own (a fresh profile: no shader cache of the last run's), headless on
 * the GPU, and sampled at 0.5, 1, 2, 4 and 7 s after the battle's first frame: the draws the frame passed over because
 * their pipeline was not made yet (window.__look.unready, lookView.ts) and the ground's paint (the spread of the
 * picture's brightness over the ground's part of the screen: haze alone is flat).
 *
 *   node tools/groundPaint.mjs [--path link|table] [--mission geisa-hold] [--runs 8] [--query rung=2] [--size 1280x720]
 *                              [--file dist/strikedefendergame-look.html] [--shots <folder>] [--out <json>]
 *
 * `--path table`: normal play (the chapter screen, the mission picked, START, the dive) instead of the link. Run it
 * through the heavy queue. Prints a line a run: the load's time to the battle's first frame, s, and each sample's
 * skipped draws and paint; exits 1 when any sample passed over a draw. `--shots`: the samples' pictures (geisa-hold's may
 * show the enemy's reserve park: for the checker's eyes, not the owner's).
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, launchBrowser, lookFileUrl } from './lib/lookPage.mjs';

const arg = (name, otherwise) => { const k = process.argv.indexOf(`--${name}`); return k > 0 ? process.argv[k + 1] : otherwise; };
const PATH = arg('path', 'link'), MISSION = arg('mission', 'geisa-hold'), RUNS = Number(arg('runs', 8)), QUERY = arg('query', '');
const [W, H] = arg('size', '1280x720').split('x').map(Number), FILE = arg('file', 'dist/strikedefendergame-look.html');
const SHOTS = arg('shots'), OUT = arg('out');
/** `--presses 1,2,5`: after the samples, each preset put in as the graphics panel does (window.__strike.setGraphics),
 * its first frames checked as the start's are; `s` a press of SHADOWS ONCE (the settings in use, its switch turned). */
const PRESSES = (arg('presses') ?? '').split(',').filter(Boolean).map(p => (p === 's' ? p : Number(p)));
const RUNGS = PRESSES.length ? (await import('../src/render/core/quality.ts')).RUNGS : [];
/** The change a press puts in: preset `k`'s settings, or SHADOWS ONCE turned (`s`) from `once`, its state now (off at the
 * start: a fresh profile starts with the full look). */
const changeOf = (k, once) => (k === 's' ? { staticShadows: !once } : { ...RUNGS[k] });
/** `--pauseS 3`: the presses made in a pause, as a player makes them (the graphics are on the ESC menu's OPTIONS, which
 * holds the clock): P pressed, this long waited (the menu opened), the presses, P again, PLAY_S of play after. */
const PAUSE_S = arg('pauseS') === undefined ? null : Number(arg('pauseS')), PLAY_S = 4;
/** When the ground is sampled, s after the battle's first frame. */
const AT_S = [0.5, 1, 2, 4, 7];
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

/** The ground's paint in a PNG of the screen, worked out in the page: the spread (standard deviation) of the brightness,
 * 0 to 255, and the mean saturation, 0 to 1, over the screen's middle below the horizon (no HUD there). */
async function paintOf(page, png) {
  return page.evaluate(async b64 => {
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d');
    g.drawImage(bmp, 0, 0);
    const x0 = Math.round(bmp.width * 0.25), y0 = Math.round(bmp.height * 0.45), w = Math.round(bmp.width * 0.5), h = Math.round(bmp.height * 0.35);
    const d = g.getImageData(x0, y0, w, h).data;
    let n = 0, sum = 0, sum2 = 0, sat = 0;
    for (let k = 0; k < d.length; k += 16) {
      const r = d[k], gr = d[k + 1], bl = d[k + 2], l = 0.2126 * r + 0.7152 * gr + 0.0722 * bl, mx = Math.max(r, gr, bl), mn = Math.min(r, gr, bl);
      n++; sum += l; sum2 += l * l; sat += mx ? (mx - mn) / mx : 0;
    }
    const mean = sum / n;
    return { spread: +Math.sqrt(Math.max(0, sum2 / n - mean * mean)).toFixed(1), sat: +(sat / n).toFixed(3) };
  }, png.toString('base64'));
}

/** One cold run: the load's time to the first battle frame and the samples. */
async function oneRun(k) {
  const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG]);
  const run = { run: k, loadS: null, warmS: null, firstSubmitMs: null, toShownMs: null, samples: [], errors: [] };
  try {
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on('pageerror', e => run.errors.push(String(e)));
    const t0 = Date.now();
    const q = [QUERY, PATH === 'link' ? `mission=${MISSION}` : 'table'].filter(Boolean).join('&');
    await page.goto(lookFileUrl(FILE, q), { waitUntil: 'load', timeout: 180000 });
    if (PATH === 'table') {
      // Normal play: the chapter screen, the mission picked, START (the table's hook, src/ui/table/tableHook.ts).
      await page.waitForFunction(() => window.__table?.ready, null, { timeout: 300000, polling: 500 });
      await page.evaluate(m => window.__table.pick(m), MISSION);
      await page.waitForFunction(() => window.__table.lamp === 'lit', null, { timeout: 400000, polling: 500 });
      await page.evaluate(m => window.__table.start(m), MISSION);
    }
    await page.waitForFunction(() => window.__look?.stages?.firstFrame !== undefined, null, { timeout: 400000, polling: 20 });
    const first = Date.now();
    run.loadS = +((first - t0) / 1000).toFixed(1);
    const st = await page.evaluate(() => window.__look.stages);
    run.warmS = st.warm !== undefined ? +(st.warm / 1000).toFixed(1) : null;
    run.firstSubmitMs = st.firstSubmit ?? null;
    // (From the battle's first draw to its first frame shown: the hold while its frame was not whole, and the frame's own.)
    run.toShownMs = st.firstFrame - st.firstDraw;
    for (const at of AT_S) {
      const wait = first + at * 1000 - Date.now();
      if (wait > 0) await page.waitForTimeout(wait);
      const png = await page.screenshot();
      const unready = await page.evaluate(() => window.__look.unready ?? []);
      const last = unready.length ? unready[unready.length - 1] : null;
      const sample = { at, ...(await paintOf(page, png)), skippedSoFar: unready.length, lastSkip: last };
      if (SHOTS) writeFileSync(join(SHOTS, `${PATH}-${k}-${at}s.png`), png);
      run.samples.push(sample);
    }
    run.unready = await page.evaluate(() => (window.__look.unready ?? []).slice(0, 12));
    // The presses: each preset in, then its first 2 s sampled; a frame shown that passed over a draw since the press
    // counts against it.
    run.presses = [];
    let once = false;
    if (PAUSE_S !== null && PRESSES.length) {
      await page.keyboard.press('KeyP');
      run.pausedAt = await page.evaluate(() => (window.__strike.isPaused() ? window.__strike.time() : null));
      await page.waitForTimeout(PAUSE_S * 1000);
    }
    for (const k of PRESSES) {
      const before = await page.evaluate(() => (window.__look.unready ?? []).length);
      const t = Date.now(), change = changeOf(k, once);
      once = change.staticShadows;
      await page.evaluate(r => window.__strike.setGraphics(r), change);
      const inMs = Date.now() - t;
      await page.waitForTimeout(2000);
      const png = await page.screenshot();
      if (SHOTS) writeFileSync(join(SHOTS, `${PATH}-${run.run}-press-${k}.png`), png);
      const after = await page.evaluate(() => window.__look.unready ?? []);
      run.presses.push({ rung: k, inMs, ...(await paintOf(page, png)), skipped: after.length - before, last: after.slice(before).slice(-1)[0] ?? null, readyLive: await page.evaluate(() => window.__look.readyLive ?? null) });
    }
    if (PAUSE_S !== null && PRESSES.length) {
      await page.keyboard.press('KeyP');
      await page.waitForTimeout(PLAY_S * 1000);
      run.isRunning = !(await page.evaluate(() => window.__strike.isPaused()));
    }
    run.held = await page.evaluate(() => window.__look.stages.held ?? 0);
    // (The battle's frames over 50 ms since its first (window.__look.slow): a hitch shows there.)
    run.slow = await page.evaluate(() => (window.__look.slow ?? []).slice(0, 40));
    // (Those in play: the paused frames all show the battle's time it was paused at.)
    run.slowInPlay = run.pausedAt === undefined ? run.slow : run.slow.filter(f => Math.abs(f.at - run.pausedAt) > 0.02);
    run.stages = await page.evaluate(() => window.__look.stages);
    run.ready = await page.evaluate(() => window.__look.ready ?? null);
  } finally { await browser.close(); }
  return run;
}

const runs = [];
let bad = 0;
for (let k = 0; k < RUNS; k++) {
  const r = await oneRun(k);
  runs.push(r);
  const skipped = r.samples.some(s => s.skippedSoFar > 0) || r.presses?.some(p => p.skipped > 0);
  if (skipped) bad++;
  console.log(`groundPaint: ${PATH} run ${k}: load ${r.loadS} s (warm ${r.warmS} s, first submit ${r.firstSubmitMs} ms, check ${JSON.stringify(r.ready)}, held ${r.held} frames, first draw to shown ${r.toShownMs} ms, slow frames ${r.slow.length}${r.slow.length ? ` worst ${Math.max(...r.slow.map(f => f.ms))} ms` : ''}, in play ${r.slowInPlay.length}${r.slowInPlay.length ? ` worst ${Math.max(...r.slowInPlay.map(f => f.ms))} ms` : ''}) ${r.samples.map(s => `${s.at}s spread ${s.spread} sat ${s.sat} skipped ${s.skippedSoFar}${s.lastSkip ? ` last@${s.lastSkip.at}ms ${s.lastSkip.top.join(' ')}` : ''}`).join(' | ')}${r.presses?.length ? ` presses ${JSON.stringify(r.presses)}` : ''}${r.errors.length ? ` errors ${r.errors.length}` : ''}`);
}
console.log(`groundPaint: ${PATH} ${MISSION} ${QUERY}: ${RUNS - bad} of ${RUNS} runs drew every draw from the first frame`);
if (OUT) writeFileSync(OUT, JSON.stringify(runs, null, 1));
process.exitCode = bad ? 1 : 0;
