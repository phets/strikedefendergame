// The busiest minute's frame times on this machine (a video game; the owner, 2026-11-27: "A frame on my 5080 machine
// should ALWAYS be below 16.6ms"): the built game as the owner plays it (the look's build, dist/strikedefendergame-look.html: node tools/lookGame.mjs) on geisa-1, headless on the GPU,
// vsync and the frame-rate limit off, nothing waiting for the GPU. For a minute: A-10 runs, B-52 carpets and F-111
// sticks struck on the column's lead (window.__strike.strikeLead), the camera kept on it; every frame's time from
// lookView.ts's own frame timing (from one drawn frame to the next, as the quality ladder sees them). Prints the median, p95 and worst, the rung the game ran at, and the slowest frames' game times.
//
//   node tools/busyMinute.mjs [WxH] [seconds]        BUSY_MAX_P95=16.6 fails (exit 1) when the p95 is over it
//   BUSY_TRACE=<file.json>: a Chrome trace of the minute and its frames over 16.6 ms, for finding their causes
//   BUSY_PROFILE=<file.cpuprofile>: a sampling CPU profile of the minute (its frames over 16.6 ms alongside)
//   BUSY_ALLOC=<file.json>: a sampling heap profile of the minute (what allocates, for the collector's pauses)
//   BUSY_SHOTS=<prefix>: screenshots at BUSY_SHOT_AT seconds (default 9,16,24: several hits at once), <prefix>-<s>s.png
//   (a shots run: its frame times are disturbed by the shots)
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { closeSync, openSync, writeFileSync, writeSync } from 'node:fs';
import { chromium } from 'playwright';

const [W, H] = (process.argv[2] ?? '1920x1080').split('x').map(Number), SECONDS = Number(process.argv[3] ?? 60);
// (BUSY_DEV=1: the source served by vite instead, unminified, for the profile's names.)
const dev = process.env.BUSY_DEV ? await (await import('vite')).createServer({ server: { port: 0 }, logLevel: 'error' }) : null;
if (dev) await dev.listen();
const url = dev ? `${dev.resolvedUrls.local[0]}look/game.html?mission=geisa-1` : `${pathToFileURL(resolve(process.env.BUSY_FILE ?? 'dist/strikedefendergame-look.html')).href}?mission=geisa-1`;
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({
  headless: true, ...(CHROME ? { executablePath: CHROME } : {}),
  args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling', '--disable-gpu-vsync', '--disable-frame-rate-limit'],
});
/** The strikes of the minute: which type, first at (s), then every (s). */
const PLAN = [['hog', 1, 10], ['buff', 3, 20], ['pig', 6, 15]];
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(url, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 180000 });
  // (Until a wave is on the map: BUSY_WAVE vehicles, 8 by default.)
  await page.waitForFunction(n => window.__strike.onMap() >= n, Number(process.env.BUSY_WAVE ?? 8), { timeout: 300000, polling: 500 });
  const trace = process.env.BUSY_TRACE, events = [];
  const cdp = trace ? await page.context().newCDPSession(page) : null;
  if (cdp) {
    cdp.on('Tracing.dataCollected', d => events.push(...d.value));
    await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'v8', 'v8.execute', 'disabled-by-default-v8.gc', 'blink.user_timing', 'gpu', 'toplevel', 'disabled-by-default-devtools.timeline.frame'] } });
  }
  const prof = process.env.BUSY_PROFILE, pcdp = prof ? await page.context().newCDPSession(page) : null;
  const alloc = process.env.BUSY_ALLOC, acdp = alloc ? await page.context().newCDPSession(page) : null;
  if (acdp) { await acdp.send('HeapProfiler.enable'); await acdp.send('HeapProfiler.startSampling', { samplingInterval: 16384, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: !process.env.BUSY_OLD }); }
  if (pcdp) { await pcdp.send('Profiler.enable'); await pcdp.send('Profiler.setSamplingInterval', { interval: 250 }); await pcdp.send('Profiler.start'); }
  const shots = process.env.BUSY_SHOTS, shotAt = (process.env.BUSY_SHOT_AT ?? '9,16,24').split(',').map(Number);
  const shooting = shots ? (async () => {
    const start = Date.now();
    for (const at of shotAt) {
      await new Promise(f => setTimeout(f, Math.max(0, start + at * 1000 - Date.now())));
      await page.screenshot({ path: `${shots}-${at}s.png` });
    }
  })() : null;
  const r = await page.evaluate(async ({ plan, seconds }) => {
    console.timeStamp('busy-sync');
    const syncAt = performance.now();
    const s = window.__strike, t0 = performance.now(), next = plan.map(p => p[1]), log = window.__frameLog = [];
    let follow = 0, struck = 0;
    const cpu = [], draws = [];
    while (performance.now() - t0 < seconds * 1000) {
      await new Promise(f => setTimeout(f, 50));
      const el = (performance.now() - t0) / 1000;
      // (A strike that finds no vehicle on the map is tried again until one comes.)
      plan.forEach((p, k) => { if (el >= next[k] && s.strikeLead(p[0])) { struck++; next[k] += p[2]; } });
      if (el >= follow) { s.lookAtLead(); follow += 2; }
      // (The layers' JavaScript of the last frame and its draws, sampled.)
      cpu.push(window.__look?.cpuMs ?? 0); draws.push(window.__look?.draws ?? 0);
    }
    window.__frameLog = undefined;
    // (The drawn frames, as the game times them: lookView.ts's frameLog.)
    const order = []; for (let k = 0; k + 2 < log.length; k += 3) order.push([log[k], +log[k + 1].toFixed(2), log[k + 2]]);
    order.sort((a, b) => a[0] - b[0]);
    const n = order.length;
    return { frames: n, median: +order[n >> 1][0].toFixed(1), p95: +order[Math.floor(n * 0.95)][0].toFixed(1), p99: +order[Math.floor(n * 0.99)][0].toFixed(1), worst: +order[n - 1][0].toFixed(1), slowest: order.slice(-6).map(([v, t]) => ({ ms: +v.toFixed(1), at: t })), kills: s.kills(), struck, onMap: s.onMap(), syncAt, slow: order.filter(o => o[0] > 16.6).map(([v, t, d]) => ({ ms: +v.toFixed(1), at: t, done: +d.toFixed(1) })), rung: window.__look?.rung ?? null, layersMs: +cpu.sort((a, b) => a - b)[cpu.length >> 1].toFixed(1), draws: draws.sort((a, b) => a - b)[draws.length >> 1] };
  }, { plan: PLAN, seconds: SECONDS });
  await shooting;
  if (cdp) {
    const done = new Promise(f => cdp.once('Tracing.tracingComplete', f));
    await cdp.send('Tracing.end');
    await done;
    // (Written in pieces: a minute's trace is longer than one string may be.)
    const fd = openSync(trace, 'w');
    writeSync(fd, `{"syncAt":${r.syncAt},"slow":${JSON.stringify(r.slow)},"traceEvents":[`);
    for (let k = 0; k < events.length; k += 20000) writeSync(fd, (k ? ',' : '') + events.slice(k, k + 20000).map(e => JSON.stringify(e)).join(','));
    writeSync(fd, ']}');
    closeSync(fd);
  }
  if (acdp) { const { profile } = await acdp.send('HeapProfiler.stopSampling'); writeFileSync(alloc, JSON.stringify(profile)); }
  if (pcdp) { const { profile } = await pcdp.send('Profiler.stop'); writeFileSync(prof, JSON.stringify({ ...profile, busy: { syncAt: r.syncAt, slow: r.slow } })); }
  const { slow, syncAt: _sync, ...shown } = r;
  void _sync;
  console.log(JSON.stringify({ size: `${W}x${H}`, ...shown, over: slow.length, errors: errors.slice(0, 3) }));
  const most = Number(process.env.BUSY_MAX_P95 ?? NaN);
  if (!Number.isNaN(most) && r.p95 > most) { console.error(`busyMinute: p95 ${r.p95} ms over ${most} ms`); code = 1; }
} finally { await browser.close(); await dev?.close(); }
process.exit(code);
