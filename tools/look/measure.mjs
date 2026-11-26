// The look trial's pictures and frame times (the engine track's scope): a look page served by Vite, opened in the
// installed Chrome headless on the GPU (as tools/smoke.mjs), its report read (`window.__look`), its frames timed and a
// screenshot taken. Run under the old repository's heavy queue (a browser on the GPU):
//   node tools/look/measure.mjs <page, e.g. look/step0.html> <out.png> [width height]
// For a page that will not get ready: LOOK_DEBUG=1 prints its console and failed requests, LOOK_EVAL=<expression> prints
// what it evaluates to on the loaded page, LOOK_TIMEOUT=<ms> bounds the wait (300000).
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

// The arguments after the script (run as `node measure.mjs ...`, or imported by `node -e`, where they start one sooner).
const args = process.argv.slice(process.argv[1]?.endsWith('measure.mjs') ? 2 : 1);
const [page = 'look/step0.html', out = 'look.png', w = '2560', h = '1440'] = args;
// Vite serves the repository this script lives in, wherever it is run from.
process.chdir(fileURLToPath(new URL('../..', import.meta.url)));
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const server = await createServer({ server: { port: 0, strictPort: false }, logLevel: 'error' });
await server.listen();
const url = `${server.resolvedUrls.local[0]}${page}`;
const browser = await chromium.launch({
  headless: true, ...(CHROME ? { executablePath: CHROME } : {}),
  args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling', '--enable-unsafe-webgpu-timestamp-queries'],
});
const errors = [];
try {
  const tab = await browser.newPage({ viewport: { width: Number(w), height: Number(h) } });
  tab.on('pageerror', e => errors.push(String(e)));
  tab.on('console', m => { if (m.type() === 'error') errors.push(m.text()); if (process.env.LOOK_DEBUG) console.error(`[page] ${m.type()} ${m.text()}`); });
  if (process.env.LOOK_DEBUG) tab.on('requestfailed', r => console.error(`[page] failed ${r.url()}`));
  if (process.env.LOOK_DEBUG) tab.on('response', r => { if (r.status() >= 400) console.error(`[page] ${r.status()} ${r.url()}`); });
  await tab.goto(url, { waitUntil: 'load', timeout: 120000 });
  if (process.env.LOOK_EVAL) console.error('[eval]', JSON.stringify(await tab.evaluate(process.env.LOOK_EVAL)));
  await tab.waitForFunction(() => window.__look?.ready, null, { timeout: Number(process.env.LOOK_TIMEOUT ?? 300000) });
  const report = await tab.evaluate(() => ({ adapter: window.__look.adapter, shortfall: window.__look.shortfall, trees: window.__look.trees, views: window.__look.views }));
  const isFailed = report.shortfall?.some(s => s.startsWith('failed'));
  // A page with views: each one pictured and timed (its picture `<out>-<view>.png`); else the one picture.
  const shots = {};
  for (const view of report.views ?? [null]) {
    if (view) await tab.evaluate(v => window.__look.setView(v), view);
    const warm = isFailed ? null : await tab.evaluate(() => window.__look.frames(60));
    const timed = warm ? await tab.evaluate(() => window.__look.frames(180)) : null;
    await tab.screenshot({ path: view ? out.replace(/\.png$/, `-${view}.png`) : out });
    shots[view ?? 'one'] = timed;
  }
  // The frames over 50 ms after the first (lookView.ts), the worst first.
  const slow = await tab.evaluate(() => (window.__look.slow ?? []).slice().sort((a, b) => b.ms - a.ms).slice(0, 8));
  console.log(JSON.stringify({ page, size: `${w}x${h}`, ...report, frames: shots, slow, errors: errors.slice(0, 5) }));
} finally {
  await browser.close();
  await server.close();
}
