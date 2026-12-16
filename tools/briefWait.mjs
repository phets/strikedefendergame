/**
 * How long a mission's briefing takes to come up (in the strike video game, a 1985 tower defence on a painted sand
 * table; the owner's note of 2026-12-15: "on the first mission played in a session there is a 3-4 second pause before
 * the briefing slide appears"): the look's one file (dist/strikedefendergame-look.html, built by tools/lookGame.mjs)
 * opened from disk headless on the GPU as the owner opens it, then
 *   1. the first briefing of the page: a press on Point Alpha's area `CLICK_AFTER_MS` after the case is open (0: at
 *      once, as a player who knows the game does), timed to the slide's first frame on the glass (`onGlass`: the
 *      hand's push begun) and to the slide lying still, taking presses (`live`);
 *   2. its START, the battle lost at the top speed, the result's MAP back to the table, and the same press again: the
 *      second briefing of the session, timed the same.
 * Each with the table's own figures (its first frame, the world laid in, from the page's start) and the briefings'
 * paint steps done between the press and the slide (each a `board-warm` measure: their count and total), written to
 * `<out>/brief-wait.json`, and a picture of the wall 1.6 s after each press and once its slide lies still.
 *
 *   node tools/briefWait.mjs <out folder> [CLICK_AFTER_MS=0]      (BRIEF_WAIT_PREBUILT=1: dist/'s file as it is)
 *
 * @module
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, launchBrowser } from './lib/lookPage.mjs';

const out = process.argv[2];
if (!out) throw new Error('briefWait: node tools/briefWait.mjs <out folder>');
mkdirSync(out, { recursive: true });
const CLICK_AFTER_MS = Number(process.env.CLICK_AFTER_MS ?? 0), MISSION = 'geisa-hold';
if (process.env.BRIEF_WAIT_PREBUILT !== '1') execFileSync('node', ['tools/lookGame.mjs'], { stdio: ['ignore', 'ignore', 'inherit'] });
const file = resolve('dist/strikedefendergame-look.html');
if (!existsSync(file)) throw new Error(`briefWait: no ${file}`);
const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG]);
const errors = [], result = { clickAfterMs: CLICK_AFTER_MS };

/** Mission MISSION's briefing pulled down by a press on its area, timed from the press, s. */
async function timedBrief(page, tag) {
  await page.evaluate(() => {
    const w = (window.__briefWait = { t0: performance.now(), onGlass: null, live: null, worstFrameMs: 0 });
    // (The wall's last sheet, the title's, still counts as pushed on: the briefing's own push is the first after the glass was bare.)
    let last = w.t0, wasBare = false;
    const poll = () => {
      const now = performance.now(), b = window.__board;
      w.worstFrameMs = Math.max(w.worstFrameMs, now - last); last = now;
      const push = b?.sheetAt().push ?? 0;
      if (b?.kind() === 'brief' && push <= 0) wasBare = true;
      if (w.onGlass === null && wasBare && push > 0) w.onGlass = now - w.t0;
      if (w.live === null && window.__brief?.isLive()) w.live = now - w.t0;
      if (w.live === null) requestAnimationFrame(poll);
    };
    requestAnimationFrame(poll);
  });
  await page.click(`.table-screen [data-mission="${MISSION}"]`, { force: true });
  // (The wall 1.6 s after the press, as a player sees it: the slide on it, or the bare light still.)
  await page.waitForTimeout(1600);
  await page.screenshot({ path: join(out, `brief-${tag}-1.6s.png`) });
  try { await page.waitForFunction(() => window.__briefWait.live !== null, null, { timeout: 30000 }); } catch (e) {
    await page.screenshot({ path: join(out, `brief-${tag}-stuck.png`) });
    throw new Error(`${tag}: no briefing 30 s after the press (${JSON.stringify(await page.evaluate(() => ({ view: window.__table?.view, shown: window.__brief?.shown(), kind: window.__board?.kind(), hatched: document.querySelector('[data-mission]')?.outerHTML.slice(0, 200) })))})`);
  }
  const r = await page.evaluate(() => {
    const w = window.__briefWait, steps = performance.getEntriesByName('board-warm').filter(e => e.startTime >= w.t0 && e.startTime <= w.t0 + w.live);
    return { onGlassS: +(w.onGlass / 1000).toFixed(2), liveS: +(w.live / 1000).toFixed(2), worstFrameMs: Math.round(w.worstFrameMs), paintSteps: steps.length, paintMs: Math.round(steps.reduce((a, e) => a + e.duration, 0)) };
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, `brief-${tag}.png`) });
  return r;
}

try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  page.on('pageerror', e => errors.push(`page error: ${String(e).slice(0, 300)}`));
  await page.goto(`${pathToFileURL(file).href}?testSpeed=120`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready && window.__table?.view === 'table' && window.__brief, null, { timeout: 240000 });
  result.caseOpenS = +((await page.evaluate(() => performance.now())) / 1000).toFixed(2);
  if (CLICK_AFTER_MS) await page.waitForTimeout(CLICK_AFTER_MS);
  result.first = await timedBrief(page, 'first');
  result.tableShownS = await page.evaluate(() => +((window.__tableShownAt ?? 0) / 1000).toFixed(2));
  await page.waitForFunction(() => window.__tableLaidAt !== undefined, null, { timeout: 240000 });
  result.tableLaidS = await page.evaluate(() => +((window.__tableLaidAt ?? 0) / 1000).toFixed(2));
  // The mission played and lost, back to the table by the result's MAP.
  await page.click(`[data-start="${MISSION}"]`);
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 180000 });
  for (let k = 0; k < 4; k++) await page.keyboard.press(']');
  await page.waitForSelector('[data-smoke="result"] [data-do="map"]', { timeout: 240000 });
  await page.click('[data-smoke="result"] [data-do="map"]');
  await page.waitForFunction(() => !window.__strike && window.__table?.view === 'table' && !window.__brief?.shown() && (window.__board?.kind() ?? null) === null, null, { timeout: 120000 });
  const backAt = await page.evaluate(() => performance.now());
  // (The camera's rise back up to the open case done first: a press during it does nothing.)
  await page.waitForTimeout(4000);
  if (CLICK_AFTER_MS) await page.waitForTimeout(CLICK_AFTER_MS);
  result.second = await timedBrief(page, 'second');
  result.backAtS = +(backAt / 1000).toFixed(2);
} catch (e) {
  errors.push(String(e).slice(0, 400));
} finally {
  writeFileSync(join(out, 'brief-wait.json'), JSON.stringify({ ...result, errors }, null, 1));
  console.log(`briefWait: ${JSON.stringify({ ...result, errors })}`);
  await browser.close();
}
