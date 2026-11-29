// The owner's path, in the check (a video game): the look's one file (dist/strikedefendergame-look.html, built by
// tools/lookGame.mjs) opened from disk with no query, as the owner opens it, and played through one mission:
//   1. the chapter screen must be seen: nothing over it (read from the picture, since a cover that lets clicks through,
//      as the loading screen does, hides nothing from the page's hit tests);
//   2. its start cap must start the first mission, whose clock must run; the window resized behind the table and again
//      in the dive (and in the first "again"'s dive), the stopwatch must be drawn where its hit areas are, in pixels;
//   3. the mission, left to itself at the top speed, is lost, and the result screen must be seen;
//   4. its "again" must go back to the table, which dives again into the same mission, whose clock must run: TRIPS
//      times, the page's JS heap and GPU textures no bigger after the last trip than after the first.
// All on one page (the one-page plan, src/game/stage.ts): any navigation after the first load fails it, as does the
// loading screen seen after the table has drawn, or a table frame late while a world builds behind it (a frame of
// the page's taking more than LATE_MS: the owner's 16.6 ms budget missed by a whole frame at 60 Hz).
// Any page error, console error or failed request on the way fails it (a file the one-file build left outside, a
// pictogram missing). The screens are found by their `data-smoke` hooks (src/ui/outer/outerScreens.ts), never by
// their look. Needs packed/ (npm run pack:assets); where it is missing it says so and passes, since a clone without
// the packed assets cannot build the look. The pictures of the three screens go to dist/smoke-owner-*.png.
import { existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { isBrowserNoise } from './browserNoise.mjs';
import { chromium } from 'playwright';
import { watchDrawnBox } from './watchPixels.mjs';

if (!existsSync('packed')) {
  console.log('smoke:owner SKIPPED: no packed/ here (npm run pack:assets), so the look file cannot be built');
  process.exit(0);
}
const started = Date.now();
// (Built once by tools/offBattle.mjs for its three runs: SMOKE_OWNER_PREBUILT=1 uses the file already in dist/.)
if (process.env.SMOKE_OWNER_PREBUILT !== '1') execFileSync('node', ['tools/lookGame.mjs'], { stdio: ['ignore', 'ignore', 'inherit'] });
const file = resolve('dist/strikedefendergame-look.html');
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({
  headless: true, ...(CHROME ? { executablePath: CHROME } : {}),
  args: ['--js-flags=--expose-gc', '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'],
});
const errors = [], steps = [];
/** The frames off the battle, for tools/offBattle.mjs (written to SMOKE_OWNER_FIGURES when it is set). */
let offBattle = null;
/** The battle's first seconds, by its own clock, and the longest frame allowed in them, ms (Rendering's figures). */
const EARLY_S = 2, EARLY_MS = 100;
/** The longest gap between two of the page's frames allowed from the table's first frame to a battle's first, ms (a
 * frame over the 16.6 ms budget shows as a 33 ms gap at 60 Hz), and the trips to the battle and back after the first. */
const LATE_MS = 25, TRIPS = 3;
/** Whether a late frame off the battle fails the check, or is only reported: reported for now (the lead, 2026-11-27:
 * the table's loading stalls are fixed in their own PR, which sets this back to true; the other gates stay strict). */
const IS_LATE_GATED = false;
/** How much the page's JS heap and its GPU textures may grow from the first trip to the last (a leak grows each). */
const GROWTH = 1.15;

/** In `page`, from the sand table's first frame (as the owner sees it: its first draws held the page a second and more
 * while the check still looked away, 2026-11-27): each gap between the page's frames while no battle draws (the
 * table's, the dive's, a world's build behind them), and whether the loading screen was seen after it. Set before the
 * page loads; it keeps nothing until the table is there. */
const watchPage = page => page.addInitScript(() => {
  const w = window, o = { late: [], gaps: [], sawLoading: false };
  w.__smokeOwner = o;
  let last = performance.now(), isOn = false;
  const tick = now => {
    if (!isOn) { isOn = !!document.querySelector('[data-smoke="chapter"]'); last = now; requestAnimationFrame(tick); return; }
    const l = document.getElementById('loading');
    if (l && l.getClientRects().length && getComputedStyle(l).visibility !== 'hidden' && Number(getComputedStyle(l).opacity) > 0) o.sawLoading = true;
    if (!w.__strike) { o.gaps.push(now - last); if (now - last > 25) { o.late.push(Math.round(now - last)); o.where = o.where ?? []; o.where.push(`${Math.round(now - last)} ms on ${document.querySelector('[data-smoke]:not([style*="none"])')?.getAttribute('data-smoke') ?? '?'} table ${w.__table?.view ?? '-'} world ${w.__table?.model?.().shown ?? '-'}`); } }
    last = now;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});

/** The battle on the page now running: its first frames drawn, its clock moving; the mission it plays. */
/** The stopwatch, once the HUD has come in, drawn where its hit areas are (tools/watchPixels.mjs; the clock paused for
 * the two pictures, then run again): a failure or a step noted, `when` saying after what. */
async function watchOnItsHits(page, when, errors, steps) {
  await page.waitForFunction(() => document.querySelector('.watch')?.dataset.paused !== undefined, null, { timeout: 30000 });
  // (Once the HUD has come in: the watch at rest in its corner.)
  await page.waitForTimeout(2500);
  await page.keyboard.press('KeyP');
  const box = await watchDrawnBox(page);
  await page.keyboard.press('KeyP');
  if (!box.isOn) errors.push(`the stopwatch is not drawn where its hit areas are, ${when}: drawn ${JSON.stringify(box.drawn)}, hits ${JSON.stringify(box.hits)}`);
  steps.push(`the stopwatch drawn within ${Math.round(box.gap)} px of its hit areas ${when}`);
}

async function running(page) {
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 180000 });
  const t1 = await page.evaluate(() => window.__strike.time());
  await page.waitForTimeout(1500);
  const t2 = await page.evaluate(() => window.__strike.time()), mission = await page.evaluate(() => document.body.dataset.mission ?? null);
  if (!(t2 > t1)) errors.push(`the battle's clock does not run (${t1} -> ${t2})`);
  if (!mission) errors.push('the start cap did not start a mission');
  return { mission, t1, t2 };
}

/** The page's JS heap after a collection, bytes, and its GPU textures. */
const memoryOf = page => page.evaluate(() => { window.gc?.(); return { heap: performance.memory?.usedJSHeapSize ?? 0, textures: window.__pageGpu?.memory().textures ?? 0 }; });

/** How many distinct colours (in 16 levels a channel) the picture of `selector`'s box holds: a drawn screen holds
 * hundreds, a flat cover over it a handful. */
async function coloursOf(page, selector) {
  const box = await (await page.$(selector)).boundingBox();
  const png = (await page.screenshot({ clip: box })).toString('base64');
  return page.evaluate(async b64 => {
    const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d');
    g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, bmp.width, bmp.height).data, seen = new Set();
    for (let k = 0; k < d.length; k += 16) seen.add(((d[k] >> 4) << 8) | ((d[k + 1] >> 4) << 4) | (d[k + 2] >> 4));
    return seen.size;
  }, png);
}

/** Screen `name` (its `data-smoke` hook) seen: there, and drawn (its picture full of colour), its picture kept. */
async function seen(page, name) {
  const selector = `[data-smoke="${name}"]`;
  await page.waitForSelector(selector, { timeout: 180000 });
  await page.waitForTimeout(1500);
  const n = await coloursOf(page, selector);
  if (n < 60) errors.push(`the ${name} screen is not seen: its picture holds ${n} colours (covered or blank)`);
  await page.screenshot({ path: `dist/smoke-owner-${name}.png` });
  steps.push(`${name} seen (${n} colours)`);
}

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => errors.push(`page error: ${e.message || String(e)}`));
  page.on('console', m => { if (m.type() === 'error' && !isBrowserNoise(m.text())) errors.push(`console: ${m.text() || '(no text)'} ${m.location()?.url ?? ''}`.trim()); });
  page.on('requestfailed', r => errors.push(`failed request: ${r.url().slice(0, 160)} (${r.failure()?.errorText ?? '?'})`));
  await watchPage(page);
  // (SMOKE_QUERY=rung=6: the page asked for one rung, a laptop's.)
  // (The checks' fast clock, ?testSpeed=8, src/game/app.ts: the battles left to be lost end at ×8, as before the player's
  // speeds became ×1 and ×4.)
  await page.goto(`${pathToFileURL(file).href}?testSpeed=8${process.env.SMOKE_QUERY ? `&${process.env.SMOKE_QUERY}` : ''}`, { waitUntil: 'load', timeout: 180000 });
  page.on('framenavigated', f => { if (f === page.mainFrame()) errors.push(`the page loaded again (${f.url().slice(0, 160)}): every screen after the first is on the same page`); });
  const prof = process.env.SMOKE_PROFILE ? await page.context().newCDPSession(page) : null;
  // (SMOKE_PROFILE_START=1: only the battle's start profiled, from the Start press to the early frames' check, finer.)
  const startOnly = !!process.env.SMOKE_PROFILE_START;
  if (prof) { await prof.send('Profiler.enable'); await prof.send('Profiler.setSamplingInterval', { interval: startOnly ? 250 : 2000 }); if (!startOnly) await prof.send('Profiler.start'); }
  await seen(page, 'chapter');
  // The first mission's world, built behind the table (src/game/worldBuild.ts): the start waits for it, never a loading
  // screen; its time reported.
  await page.waitForFunction(() => document.body.dataset.world, null, { timeout: 180000 });
  steps.push(`world ${await page.evaluate(() => document.body.dataset.world)} built behind the table in ${await page.evaluate(() => document.body.dataset.worldMs)} ms`);
  // The world laid into the table (the Start lamp lit only then: the dive flies into it), timed from the table's first
  // frame.
  await page.waitForFunction(() => window.__tableLaidAt !== undefined, null, { timeout: 240000 });
  steps.push(`world laid into the table ${((await page.evaluate(() => window.__tableLaidAt - window.__tableShownAt)) / 1000).toFixed(1)} s after its first frame`);
  // The window resized behind the table (the owner maximises it after opening the file), then again in the middle of
  // the dive (he switched to fullscreen then): the battle must take each new size, its stopwatch drawn where its hit
  // areas are, found in the picture's own pixels (src/ui/stopwatch.ts; tools/watchPixels.mjs). Each to another shape:
  // a stale camera aspect shows only then (Rendering's timings, tools/resizeCheck.mjs).
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(500);
  if (prof && startOnly) await prof.send('Profiler.start');
  const pressedAt = await page.evaluate(() => performance.now());
  await page.click('[data-smoke="start"]');
  await page.waitForTimeout(700);
  await page.setViewportSize({ width: 1600, height: 720 });
  const { mission, t1, t2 } = await running(page);
  await watchOnItsHits(page, 'after resizes behind the table and in the dive', errors, steps);
  await page.screenshot({ path: 'dist/smoke-owner-battle.png' });
  steps.push(`${mission} running (${t1.toFixed(2)} -> ${t2.toFixed(2)} s)`);
  // The battle's start is smooth: no frame over EARLY_MS in its first EARLY_S of battle time (Rendering's threshold,
  // read from the look's own log of slow frames, window.__look.slow: {ms, at} for each frame over 50 ms). Only the
  // start is gated: a strike's frames reach about 100 ms on this machine and would make a whole-run gate flake.
  await page.waitForFunction(s => window.__strike.time() > s, EARLY_S, { timeout: 60000 });
  const early = await page.evaluate(s => (window.__look?.slow ?? []).filter(f => f.at < s), EARLY_S);
  const worst = early.reduce((a, f) => (f.ms > a.ms ? f : a), { ms: 0, at: 0 });
  if (worst.ms > EARLY_MS) errors.push(`the battle's start froze: a ${Math.round(worst.ms)} ms frame at ${worst.at.toFixed(2)} s (at most ${EARLY_MS} ms in the first ${EARLY_S} s)`);
  steps.push(`worst early frame ${Math.round(worst.ms)} ms`);
  // (?logBuilds in SMOKE_QUERY: the node materials built from the Start press on, next to the profile.)
  if (prof && startOnly) { const builds = await page.evaluate(t => (window.__look?.builds ?? []).filter(b => b.at >= t), pressedAt); (await import('node:fs')).writeFileSync(`${process.env.SMOKE_PROFILE}.builds.json`, JSON.stringify({ pressedAt, battleAt: await page.evaluate(() => performance.now() - window.__strike.time() * 1000), builds }, null, 1)); }
  if (prof && startOnly) { const { profile } = await prof.send('Profiler.stop'); (await import('node:fs')).writeFileSync(process.env.SMOKE_PROFILE, JSON.stringify(profile)); steps.push(`the start profiled: ${process.env.SMOKE_PROFILE}`); }
  // Left to itself at the top speed, the mission is lost: the result screen.
  for (let k = 0; k < 4; k++) await page.keyboard.press(']');
  await seen(page, 'result');
  // Back to the table and into the mission again, TRIPS times: the same page, nothing left behind.
  let first = null;
  // (Each "again": from its click to the next battle running, s: the table, the world laid in again, the dive.)
  const tripsTook = [];
  for (let k = 0; k < TRIPS; k++) {
    const tripAt = Date.now();
    await page.click('[data-smoke="result"] [data-do="again"]');
    await page.waitForFunction(() => !window.__strike, null, { timeout: 30000 });
    // (The first "again" resized in the middle of its dive, back to the first shape.)
    if (k === 0) { await page.waitForTimeout(2500); await page.setViewportSize({ width: 1280, height: 720 }); }
    const again = await running(page);
    if (k === 0) await watchOnItsHits(page, 'after a resize in the dive of "again"', errors, steps);
    tripsTook.push(((Date.now() - tripAt) / 1000).toFixed(1));
    if (again.mission !== mission) errors.push(`"again" played ${again.mission}, not ${mission}`);
    const m = await memoryOf(page);
    first ??= m;
    if (k === TRIPS - 1) {
      steps.push(`"again" to the battle running: ${tripsTook.join(', ')} s`);
      if (m.heap > first.heap * GROWTH) errors.push(`the page's heap grew over the trips: ${(first.heap / 1e6).toFixed(0)} -> ${(m.heap / 1e6).toFixed(0)} MB`);
      if (m.textures > first.textures * GROWTH) errors.push(`the GPU's textures grew over the trips: ${first.textures} -> ${m.textures}`);
      steps.push(`${TRIPS} trips back and in (heap ${(first.heap / 1e6).toFixed(0)} -> ${(m.heap / 1e6).toFixed(0)} MB, textures ${first.textures} -> ${m.textures})`);
    }
    for (let j = 0; j < 4; j++) await page.keyboard.press(']');
    await page.waitForSelector('[data-smoke="result"]', { timeout: 180000 });
  }
  if (prof && !startOnly) { const { profile } = await prof.send('Profiler.stop'); (await import('node:fs')).writeFileSync(process.env.SMOKE_PROFILE, JSON.stringify(profile)); }
  const watched = await page.evaluate(() => window.__smokeOwner);
  if (watched.sawLoading) errors.push('the loading screen was seen after the table had drawn');
  const late = Math.max(0, ...watched.late);
  const lateIs = `a frame came late while no battle drew: ${late} ms between two (${watched.late.length} over ${LATE_MS} ms)`;
  if (late > LATE_MS) { if (IS_LATE_GATED) errors.push(lateIs); else steps.push(`REPORTED, not gated: ${lateIs}`); }
  // The table's p99 gap (the target is 16.6 ms, as for the battle; only the hard limit above fails the check here, on a
  // machine the other sessions share).
  const gaps = [...watched.gaps].sort((a, b) => a - b), p99 = gaps.length ? gaps[Math.floor(0.99 * (gaps.length - 1))] : 0;
  if (process.env.SMOKE_WHERE) console.log('smoke:owner late frames', JSON.stringify((await page.evaluate(() => window.__smokeOwner.where ?? [])).sort((x, y) => parseInt(y) - parseInt(x)).slice(0, 12)));
  steps.push(`off the battle: ${gaps.length} frames, p99 ${p99.toFixed(1)} ms (target 16.6), latest ${late} ms`);
  offBattle = { frames: gaps.length, p99: +p99.toFixed(1), latest: late, over25: watched.late.length };
} catch (e) {
  errors.push(`stopped: ${(e && (e.message || String(e))).split('\n')[0] || '(no message)'}`);
} finally {
  await browser.close();
}
const took = `${Math.round((Date.now() - started) / 1000)} s with the look's build`;
if (process.env.SMOKE_OWNER_FIGURES) writeFileSync(process.env.SMOKE_OWNER_FIGURES, JSON.stringify({ ok: !errors.length, errors, offBattle }));
if (errors.length) {
  console.error(`smoke:owner FAILED (${took}; got as far as: ${steps.join(', ') || 'nothing'}):\n  ${errors.join('\n  ')}`);
  process.exit(1);
}
console.log(`smoke:owner ok: ${steps.join(', ')}; ${took}`);
