// The owner's path, in the check (a video game): the look's one file (dist/strikedefendergame-look.html, built by
// tools/lookGame.mjs) opened from disk with no query, as the owner opens it, and played through one mission:
//   1. the chapter screen must be seen: nothing over it (read from the picture, since a cover that lets clicks through,
//      as the loading screen does, hides nothing from the page's hit tests);
//   2. its start cap must start the first mission, whose clock must run;
//   3. the mission, left to itself at the top speed, is lost, and the result screen must be seen.
// Any page error, console error or failed request on the way fails it (a file the one-file build left outside, a
// pictogram missing). The screens are found by their `data-smoke` hooks (src/ui/outer/outerScreens.ts), never by
// their look. Needs packed/ (npm run pack:assets); where it is missing it says so and passes, since a clone without
// the packed assets cannot build the look. The pictures of the three screens go to dist/smoke-owner-*.png.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

if (!existsSync('packed')) {
  console.log('smoke:owner SKIPPED: no packed/ here (npm run pack:assets), so the look file cannot be built');
  process.exit(0);
}
const started = Date.now();
execFileSync('node', ['tools/lookGame.mjs'], { stdio: ['ignore', 'ignore', 'inherit'] });
const file = resolve('dist/strikedefendergame-look.html');
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({
  headless: true, ...(CHROME ? { executablePath: CHROME } : {}),
  args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'],
});
const errors = [], steps = [];
/** The battle's first seconds, by its own clock, and the longest frame allowed in them, ms (Rendering's figures). */
const EARLY_S = 2, EARLY_MS = 100;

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
  page.on('console', m => { if (m.type() === 'error') errors.push(`console: ${m.text() || '(no text)'} ${m.location()?.url ?? ''}`.trim()); });
  page.on('requestfailed', r => errors.push(`failed request: ${r.url().slice(0, 160)} (${r.failure()?.errorText ?? '?'})`));
  await page.goto(pathToFileURL(file).href, { waitUntil: 'load', timeout: 180000 });
  await seen(page, 'chapter');
  await page.click('[data-smoke="start"]');
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 180000 });
  const t1 = await page.evaluate(() => window.__strike.time());
  await page.waitForTimeout(1500);
  const t2 = await page.evaluate(() => window.__strike.time()), mission = new URL(page.url()).searchParams.get('mission');
  if (!(t2 > t1)) errors.push(`the battle's clock does not run (${t1} -> ${t2})`);
  if (!mission) errors.push(`the start cap did not start a mission (${page.url()})`);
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
  // Left to itself at the top speed, the mission is lost: the result screen.
  for (let k = 0; k < 4; k++) await page.keyboard.press(']');
  await seen(page, 'result');
} catch (e) {
  errors.push(`stopped: ${(e && (e.message || String(e))).split('\n')[0] || '(no message)'}`);
} finally {
  await browser.close();
}
const took = `${Math.round((Date.now() - started) / 1000)} s with the look's build`;
if (errors.length) {
  console.error(`smoke:owner FAILED (${took}; got as far as: ${steps.join(', ') || 'nothing'}):\n  ${errors.join('\n  ')}`);
  process.exit(1);
}
console.log(`smoke:owner ok: ${steps.join(', ')}; ${took}`);
