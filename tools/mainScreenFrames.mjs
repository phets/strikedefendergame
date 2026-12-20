/**
 * The main screen's frames timed (in the strike video game; the ops room as the main screen, src/ui/room/mainRoom.ts;
 * the owner's budget: every frame on his RTX 5080 under 16.6 ms): the look's one file opened from disk headless on the
 * GPU with no query (or `query`), at the screen's refresh as the owner sees it. Every gap between two of the page's
 * frames is logged from the page's start (an init script's requestAnimationFrame), tagged with what the page showed
 * (the opening, the room, the dive, the battle); then:
 *   - **the room at rest**, three windows of `__table.frames(240)` (tableHook.ts: the mean of a frame's CPU work, its
 *     worst, and the GPU's mean where timestamps are on), 5 s apart;
 *   - **the dive and the battle's start**: a mission picked and started, the gaps through its first 6 s of battle.
 * report.json: each phase's frames, mean and worst gap, the gaps over 20 ms with their times and phases.
 *
 *   node tools/mainScreenFrames.mjs <out folder> [WxH, 1920x1080] [query]   (PREBUILT=1: dist/'s file as it is;
 *   PROFILE=1: the opening's CPU profile, opening.cpuprofile)
 *
 * @module
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, launchBrowser } from './lib/lookPage.mjs';

const out = process.argv[2], [W, H] = (process.argv[3] ?? '1920x1080').split('x').map(Number), query = process.argv[4] ?? '';
if (!out) throw new Error('mainScreenFrames: node tools/mainScreenFrames.mjs <out folder> [WxH] [query]');
mkdirSync(out, { recursive: true });
if (process.env.PREBUILT !== '1') execFileSync('node', ['tools/lookGame.mjs'], { stdio: ['ignore', 'ignore', 'inherit'] });
const file = resolve('dist/strikedefendergame-look.html');
if (!existsSync(file)) throw new Error(`mainScreenFrames: no ${file}`);
const MISSION = 'geisa-hold', SLOW_MS = 20;

const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG]);
const report = { query, size: `${W}x${H}`, errors: [] };
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => report.errors.push(String(e).slice(0, 300)));
  await page.addInitScript(() => {
    const log = (window.__gaps = []);
    let last = 0;
    const phase = () => (window.__strike ? 'battle' : window.__table?.view ?? 'boot');
    const tick = now => { if (last) log.push([+(now - last).toFixed(2), Math.round(now), phase()]); last = now; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  // (PROFILE=1: the page's CPU sampled from its start to the room open, saved as opening.cpuprofile.)
  const prof = process.env.PROFILE === '1' ? await page.context().newCDPSession(page) : null;
  if (prof) { await prof.send('Profiler.enable'); await prof.send('Profiler.setSamplingInterval', { interval: 1000 }); await prof.send('Profiler.start'); }
  await page.goto(`${pathToFileURL(file).href}${query ? `?${query}` : ''}`, { waitUntil: 'commit', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready && window.__table?.view === 'table', null, { timeout: 240000 });
  report.openAtMs = await page.evaluate(() => Math.round(performance.now()));
  if (prof) { const { profile } = await prof.send('Profiler.stop'); writeFileSync(join(out, 'opening.cpuprofile'), JSON.stringify(profile)); report.originMs = await page.evaluate(() => performance.timeOrigin); }
  report.shownAtMs = await page.evaluate(() => Math.round(window.__tableShownAt ?? 0));
  await page.waitForTimeout(8000);
  report.rest = [];
  for (let k = 0; k < 3; k++) { report.rest.push(await page.evaluate(() => window.__table.frames(240))); await page.waitForTimeout(5000); }
  report.restEndMs = await page.evaluate(() => Math.round(performance.now()));
  await page.click(`[data-mission="${MISSION}"]`, { force: true });
  await page.waitForTimeout(4000);
  report.startAtMs = await page.evaluate(() => Math.round(performance.now()));
  await page.evaluate(() => { window.__frameLog = []; });
  await page.click(`[data-start="${MISSION}"]`, { force: true });
  await page.waitForFunction(() => window.__strike?.time?.() > 6, null, { timeout: 180000 });
  // (The battle view's own log, as smoke:owner reads it: each frame's ms since the last and the battle's time.)
  const log = await page.evaluate(() => window.__frameLog ?? []), view = [];
  for (let k = 0; k + 2 < log.length; k += 3) view.push({ ms: +log[k].toFixed(2), atS: +log[k + 1].toFixed(2) });
  const early = view.filter(f => f.atS < 2), later = view.filter(f => f.atS >= 2);
  const of = l => ({ frames: l.length, meanMs: l.length ? +(l.reduce((a, f) => a + f.ms, 0) / l.length).toFixed(2) : 0, worst: l.reduce((a, f) => (f.ms > a.ms ? f : a), { ms: 0, atS: 0 }), over16_6: l.filter(f => f.ms > 16.6).map(f => f) });
  report.battleView = { first2s: of(early), from2sTo6s: of(later) };
  const gaps = await page.evaluate(() => window.__gaps);
  const sum = list => { const ms = list.map(g => g[0]); return { frames: ms.length, meanMs: ms.length ? +(ms.reduce((a, b) => a + b, 0) / ms.length).toFixed(2) : 0, worstMs: Math.max(0, ...ms), over20: ms.filter(m => m > SLOW_MS).length }; };
  const shown = report.shownAtMs, open = report.openAtMs;
  report.phases = {
    loading: sum(gaps.filter(g => g[1] < shown)),
    opening: sum(gaps.filter(g => g[1] >= shown && g[1] < open)),
    roomFirst8s: sum(gaps.filter(g => g[1] >= open && g[1] < open + 8000)),
    roomRest: sum(gaps.filter(g => g[1] >= open + 8000 && g[1] < report.restEndMs)),
    picked: sum(gaps.filter(g => g[1] >= report.restEndMs && g[1] < report.startAtMs)),
    diveAndBattle: sum(gaps.filter(g => g[1] >= report.startAtMs)),
  };
  report.slow = gaps.filter(g => g[0] > SLOW_MS && g[1] >= shown).map(([ms, at, ph]) => ({ ms, atS: +(at / 1000).toFixed(2), phase: ph }));
  console.log(JSON.stringify({ phases: report.phases, rest: report.rest, battleView: report.battleView }, null, 1));
} catch (e) { report.errors.push(String(e?.stack ?? e).slice(0, 600)); }
finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
}
process.exit(report.errors.length ? 1 : 0);
