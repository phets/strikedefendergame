// Temporary probe (not committed): the table's frames while the world builds behind it, and a CPU profile of the build.
import { existsSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
const file = process.env.PROBE_FILE, out = process.env.PROBE_OUT, [w, h] = (process.argv[2] ?? '1920x1080').split('x').map(Number);
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({ headless: true, executablePath: existsSync(CHROME) ? CHROME : undefined,
  args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'] });
const page = await browser.newPage({ viewport: { width: w, height: h } });
await page.addInitScript(() => {
  const o = window.__probe = { t0: performance.now(), gaps: [], chapterAt: 0, worldAt: 0 };
  let last = performance.now();
  const tick = now => {
    if (!o.chapterAt && document.querySelector('[data-smoke="chapter"]')) { o.chapterAt = now; last = now; }
    if (o.chapterAt) { o.gaps.push([Math.round(now - o.chapterAt), +(now - last).toFixed(1)]); if (!o.worldAt && document.body.dataset.worldMs) o.worldAt = now; }
    last = now; requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const cdp = await page.context().newCDPSession(page);
const prof = !process.env.PROBE_NOPROF; if (prof) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: Number(process.env.PROBE_US ?? 500) }); await cdp.send('Profiler.start'); }
const t0 = Date.now();
await page.goto(pathToFileURL(file).href, { waitUntil: 'load', timeout: 180000 });
const loadMs = Date.now() - t0;
await page.waitForFunction(() => document.body.dataset.worldMs, null, { timeout: 240000 });
const { profile } = prof ? await cdp.send('Profiler.stop') : { profile: {} };
await page.waitForTimeout(10000);
const r = await page.evaluate(() => ({ ...window.__probe, worldMs: +document.body.dataset.worldMs, look: { stages: window.__look?.stages, warm: Object.fromEntries(Object.entries(window.__look ?? {}).filter(([k]) => k.startsWith('warm') || k === 'uploaded')) } }));
writeFileSync(out + '.cpuprofile', JSON.stringify(profile));
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0; };
const during = r.gaps.filter(g => g[0] <= r.worldAt - r.chapterAt).map(g => g[1]), after = r.gaps.filter(g => g[0] > r.worldAt - r.chapterAt).map(g => g[1]);
const res = { look: r.look, loadMs, chapterAtMs: Math.round(r.chapterAt), worldMs: r.worldMs, during: { frames: during.length, median: q(during, 0.5), p95: q(during, 0.95), worst: Math.max(...during) }, after: { frames: after.length, median: q(after, 0.5), p95: q(after, 0.95), worst: Math.max(...after) },
  slowest: r.gaps.filter(g => g[1] > 25).slice(0, 40) };
writeFileSync(out + '.json', JSON.stringify(res));
console.log(JSON.stringify({ ...res, slowest: res.slowest.length }));
await browser.close();
