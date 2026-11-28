// The battle's picture fitted to the window whatever the moment of a resize (a video game; the owner of 2026-11-28: the
// browser put to fullscreen during the table's dive, the battle came "squashed horizontally but not the watch's
// hotspots"): the look's page served by vite (closed at the end), headless on the GPU, a save with Geisa done; the
// window resized in the room, again in the middle of the dive (each time to another shape: a stale camera aspect shows only then), and again in the middle of the dive after the result's
// "again". After each battle's first frames the canvas's drawing buffer must have the window's shape (ASPECT_OFF) and the
// battle camera's aspect the window's: else the picture is stretched and the page's hit areas sit off what is drawn.
//
//   node tools/resizeCheck.mjs <out folder> [query, rung=4]
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

/** The largest share the canvas's or the camera's shape may be off the window's. */
const ASPECT_OFF = 0.01;
const out = process.argv[2], query = process.argv[3] ?? 'rung=4';
if (!out) throw new Error('resizeCheck: node tools/resizeCheck.mjs <out folder> [query]');
mkdirSync(out, { recursive: true });
const server = await createServer({ configFile: false, root: '.', base: './', publicDir: false, logLevel: 'warn', server: { port: 0, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const won = { won: true, stars: [true, true, true], bestKills: 10 };
const save = { version: 1, currency: 2000, unlocked: [], missions: Object.fromEntries(['geisa-1', 'geisa-2', 'geisa-3', 'geisa-4'].map(id => [id, won])) };
const fails = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => fails.push(`page error: ${e}`));
  await page.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('strikedefender.progress.v1', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } }, save);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/look/game.html?${query}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  /** The battle's first frames after a dive resized to `size` `afterMs` into it: its canvas and camera against the window. */
  const judge = async (name, size) => {
    await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
    await page.waitForTimeout(1500);
    const got = await page.evaluate(() => { const c = document.querySelector('canvas'); return { win: [innerWidth, innerHeight], buffer: [c.width, c.height], css: [c.clientWidth, c.clientHeight], fit: window.__look?.fit ?? null }; });
    await page.screenshot({ path: join(out, `${name}.png`) });
    const want = size.width / size.height, buffer = got.buffer[0] / got.buffer[1], camera = got.fit?.aspect ?? 0;
    console.log(`resizeCheck: ${name}: window ${got.win.join('x')}, canvas ${got.buffer.join('x')} (shape ${buffer.toFixed(3)} for ${want.toFixed(3)}), camera ${camera.toFixed(3)}`);
    if (Math.abs(buffer / want - 1) > ASPECT_OFF) fails.push(`${name}: the canvas is ${got.buffer.join('x')}, not the window's shape (${got.win.join('x')})`);
    if (Math.abs(camera / want - 1) > ASPECT_OFF) fails.push(`${name}: the battle camera's aspect is ${camera.toFixed(3)}, not the window's ${want.toFixed(3)}`);
  };
  /** The dive started (`go`), the window resized to `size` `afterMs` into it. */
  const diveResized = async (go, size, afterMs) => { await go(); await page.waitForTimeout(afterMs); await page.setViewportSize(size); };
  await page.evaluate(m => window.__table.pick(m), 'luebeck-1');
  await page.waitForFunction(() => window.__table.lamp === 'lit', null, { timeout: 300000, polling: 250 });
  // In the room, then in the middle of the dive.
  await page.setViewportSize({ width: 1600, height: 720 });
  await page.waitForTimeout(500);
  const full = { width: 1440, height: 1080 };
  await diveResized(() => page.evaluate(m => window.__table.start(m), 'luebeck-1'), full, 700);
  await judge('dive', full);
  // The result's "again", resized in the middle of its dive.
  for (let k = 0; k < 4; k++) await page.keyboard.press(']');
  await page.waitForSelector('[data-smoke="result"]', { timeout: 400000 });
  await page.waitForTimeout(1500);
  const small = { width: 1920, height: 800 };
  await diveResized(() => page.click('[data-smoke="result"] [data-do="again"]'), small, 2500);
  await judge('again', small);
} finally {
  await browser.close();
  await server.close();
}
for (const f of fails) console.error(`resizeCheck: ${f}`);
process.exit(fails.length ? 1 : 0);
