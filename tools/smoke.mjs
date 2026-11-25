// The check's headless smoke (docs/HOUSE-RULES.md): the built page (dist/) served on a local port, opened in a
// headless Chromium on the GPU; it passes when the game starts, its clock runs, P pauses it, and the page logs no
// error. Later steps add: a strike ordered and a kill seen.
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';

const ROOT = 'dist';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.bin': 'application/octet-stream', '.css': 'text/css', '.glb': 'model/gltf-binary' };
const server = createServer(async (req, res) => {
  const path = normalize(join(ROOT, decodeURIComponent((req.url ?? '/').split('?')[0]).replace(/\/$/, '/index.html')));
  if (!path.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  let body;
  try { body = await readFile(path); } catch { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;
// The installed Chrome in its new headless mode, on the GPU, muted, never throttled (as phets/merge's tools/dev/browser.mjs).
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({
  headless: true, ...(CHROME ? { executablePath: CHROME } : {}),
  args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'],
});
const errors = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 60000 });
  const t1 = await page.evaluate(() => window.__strike.time());
  await wait(1500);
  const t2 = await page.evaluate(() => window.__strike.time());
  await page.keyboard.press('KeyP');
  const t3 = await page.evaluate(() => window.__strike.time());
  await wait(800);
  const t4 = await page.evaluate(() => window.__strike.time());
  const backend = await page.evaluate(() => window.__strike.backend());
  // The core: a strike led onto the column knocks vehicles out. Unpaused at x4; once the column is well on the road,
  // a drag laid where its lead will be when the bombs land.
  await page.keyboard.press('KeyP');
  await page.keyboard.press('BracketRight');
  await page.keyboard.press('BracketRight');
  await page.waitForFunction(() => window.__strike.time() > 25, null, { timeout: 60000 });
  const line = await page.evaluate(() => window.__strike.aheadOfLead(20));
  if (line) {
    await page.mouse.move(line.a.x, line.a.y);
    await page.mouse.down();
    await page.mouse.move(line.b.x, line.b.y, { steps: 6 });
    await page.mouse.up();
  }
  const isOrdered = await page.evaluate(() => !window.__strike.isReady());
  await page.waitForFunction(() => window.__strike.kills() > 0, null, { timeout: 30000 }).catch(() => {});
  const kills = await page.evaluate(() => window.__strike.kills());
  // A picture that is all one colour compresses to almost nothing: the ground must be drawn, not only the sky.
  const shot = await page.screenshot(process.argv[2] ? { path: process.argv[2] } : {});
  const fails = [];
  if (!(t2 - t1 > 0.8)) fails.push(`the clock did not run: ${t1} -> ${t2}`);
  if (t4 !== t3) fails.push(`P did not pause: ${t3} -> ${t4}`);
  if (shot.length < 60000) fails.push(`the picture is nearly blank (${shot.length} bytes of PNG)`);
  if (!line || !isOrdered) fails.push('the strike could not be ordered by a drag');
  if (kills < 1) fails.push('the strike knocked nothing out');
  if (errors.length) fails.push(`page errors: ${errors.join(' | ').slice(0, 800)}`);
  console.log(`smoke: backend ${backend}, picture ${Math.round(shot.length / 1024)} KB, clock ${t1.toFixed(2)} -> ${t2.toFixed(2)}, paused at ${t3.toFixed(2)}, ordered ${isOrdered}, knocked out ${kills}`);
  if (fails.length) { console.error(`smoke FAILED:\n  ${fails.join('\n  ')}`); process.exitCode = 1; }
  else console.log('smoke: ok');
} finally {
  await browser.close();
  server.close();
}
