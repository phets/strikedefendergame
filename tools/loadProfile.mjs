/**
 * The game's load profiled (in the strike video game; the owner, 2026-12-20: "We definitely need to do this, even
 * before it becomes a desktop app", the load's work moved off the page's thread): the page opened headless on the GPU,
 * vsync on as the owner sees it, from its first byte until the start is done (`window.__table.ready`, the game ready:
 * src/game/startup.ts gameReady). It keeps
 *   - every gap between two of the page's frames and every long task (PerformanceObserver), tagged with the page's
 *     phase;
 *   - a sampled CPU profile of the page's thread (1 ms), each sample charged to the game's own module nearest the top of
 *     its stack and to the library or native work at its top (three's node building, the glTF loader, the garbage
 *     collector...);
 *   - a trace of every thread's tasks (the page's, its workers', the GPU process's), so the work already off the page's
 *     thread shows too;
 *   - the files fetched (resource timing) and the world's build stages (`window.__look.stages`);
 *   - the tail, from the world ready to the game ready: the page thread's and the GPU process's busy time each half
 *     second, and how much of it the page only waited (tailOf).
 * Writes `<out>/report.json` and `<out>/report.md` (the breakdown); the raw trace and profile only with `KEEP=1`.
 *
 *   node tools/loadProfile.mjs <out folder> [WxH, 1920x1080] [query]
 *   LOAD_MODE=file (default: the look's one file, built by tools/lookGame.mjs unless PREBUILT=1) or dev (vite's dev
 *   server: every module its own address, so the profile names the game's files; its times run slower)
 *
 * @module
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';
import { chargeSamples, longTasks, tailOf, threadBusy, writeBreakdown } from './lib/loadBreakdown.mjs';

const out = process.argv[2], [W, H] = (process.argv[3] ?? '1920x1080').split('x').map(Number), query = process.argv[4] ?? '';
if (!out) throw new Error('loadProfile: node tools/loadProfile.mjs <out folder> [WxH] [query]');
mkdirSync(out, { recursive: true });
const MODE = process.env.LOAD_MODE ?? 'file';
let server = null, address;
if (MODE === 'dev') {
  const v = await startVite({ config: true });
  server = v.server;
  address = `${v.origin}look/game.html${query ? `?${query}` : ''}`;
} else {
  if (process.env.PREBUILT !== '1') execFileSync('node', ['tools/lookGame.mjs'], { stdio: ['ignore', 'ignore', 'inherit'] });
  const file = resolve('dist/strikedefendergame-look.html');
  if (!existsSync(file)) throw new Error(`loadProfile: no ${file}`);
  address = `${pathToFileURL(file).href}${query ? `?${query}` : ''}`;
}

/** The trace's buffer, KB: Chrome's default filled some 4 s before the game was ready and the rest was lost, so the
 * tail (tailOf) read idle threads where the page was busy. */
const TRACE_BUFFER_KB = 2_000_000;
/** The trace's categories: every thread's top-level tasks, V8's compiles and collections, the page's timeline. */
const CATEGORIES = ['toplevel', 'v8', 'v8.execute', 'devtools.timeline', 'blink.user_timing', 'disabled-by-default-devtools.timeline'];

const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG]);
const report = { mode: MODE, query, size: `${W}x${H}`, errors: [] };
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => report.errors.push(String(e).slice(0, 300)));
  await page.addInitScript(() => {
    const gaps = (window.__gaps = []), tasks = (window.__longTasks = []), seen = (window.__seenAt = {});
    let last = 0;
    // (When each of the start's marks is first seen, on the page's clock: the table screen, the world's stages.)
    // (The world laid into the table and the game ready seen too, for the tail: tailOf.)
    const mark = (k, now) => { if (seen[k] === undefined) seen[k] = Math.round(now); };
    const look = now => {
      if (window.__table && seen.table === undefined) seen.table = Math.round(now);
      for (const k of Object.keys(window.__look?.stages ?? {})) mark(k, now);
      if (window.__tableLaidAt !== undefined) mark('laid', now);
      if (window.__table?.ready) mark('gameReady', now);
    };
    const phase = () => (window.__strike ? 'battle' : window.__table ? (window.__table.ready ? 'ready' : 'loading') : 'boot');
    const tick = now => { look(now); if (last) gaps.push([+(now - last).toFixed(1), Math.round(now), phase()]); last = now; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    new PerformanceObserver(l => { for (const e of l.getEntries()) tasks.push([Math.round(e.startTime), Math.round(e.duration), phase()]); }).observe({ type: 'longtask', buffered: true });
  });
  const cdp = await page.context().newCDPSession(page);
  const chunks = [];
  cdp.on('Tracing.dataCollected', d => { for (const e of d.value) chunks.push(e); });
  const traced = new Promise(f => cdp.once('Tracing.tracingComplete', f));
  await cdp.send('Tracing.start', { traceConfig: { includedCategories: CATEGORIES, recordMode: 'recordUntilFull', traceBufferSizeInKb: TRACE_BUFFER_KB }, transferMode: 'ReportEvents' });
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
  await cdp.send('Profiler.start');
  const t0 = Date.now();
  await page.goto(address, { waitUntil: 'commit', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 300000, polling: 250 });
  report.wallMs = Date.now() - t0;
  const { profile } = await cdp.send('Profiler.stop');
  await cdp.send('Tracing.end');
  await traced;
  const page_ = await page.evaluate(() => ({
    readyAtMs: Math.round(performance.now()),
    gaps: window.__gaps, longTasks: window.__longTasks,
    stages: window.__look?.stages ?? null, seenAt: window.__seenAt, tableJoined: window.__look?.tableJoined ?? null, treesAhead: window.__look?.treesAhead ?? null,
    resources: performance.getEntriesByType('resource').map(r => ({ name: r.name.replace(/^.*\/(packed|areas|assets|src|node_modules)\//, '$1/').slice(0, 120), start: Math.round(r.startTime), ms: Math.round(r.duration), bytes: r.encodedBodySize || r.transferSize || 0 })),
    timeOrigin: performance.timeOrigin,
  }));
  Object.assign(report, page_);
  // (The raw profile and trace written first, so a failed sum can be done again from them: tools/lib/loadBreakdown.mjs.)
  writeFileSync(join(out, 'load.cpuprofile'), JSON.stringify(profile));
  writeFileSync(join(out, 'trace.json'), JSON.stringify({ traceEvents: chunks }));
  writeFileSync(join(out, 'page.json'), JSON.stringify(report));
  report.charged = chargeSamples(profile);
  report.threads = threadBusy(chunks);
  report.traceLong = longTasks(chunks);
  report.tail = tailOf(chunks, report);
  if (process.env.KEEP !== '1') for (const f of ['load.cpuprofile', 'trace.json', 'page.json']) rmSync(join(out, f));
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  writeFileSync(join(out, 'report.md'), writeBreakdown(report));
  console.log(`loadProfile: ready at ${report.readyAtMs} ms (${MODE}); ${join(out, 'report.md')}`);
} finally {
  await browser.close();
  await server?.close();
}
