// The battle's stopwatch pictured and measured (a video game's HUD): the look's page served by vite (closed at the
// end), geisa-1 played headless on the GPU, then
//   stills:  the whole view at 1280x720, 1920x1080 and 2560x1080 (the watch inside its corner at each), and its corner;
//   presses: the crown, the pushers and their keys, each checked on the watch's readout (data-paused, data-speed);
//   pace:    the battle's own frame times for 20 s, vsync off, nothing waited for (Rendering's way).
//
//   node tools/stopwatchShots.mjs <out folder> [stills,presses,pace]
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const out = process.argv[2], what = (process.argv[3] ?? 'stills,presses,pace').split(',');
if (!out) throw new Error('stopwatchShots: node tools/stopwatchShots.mjs <out folder> [stills,presses,pace]');
mkdirSync(out, { recursive: true });
const server = await createServer({ configFile: false, root: '.', base: './', publicDir: false, logLevel: 'warn', server: { port: 5398, strictPort: false, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}/look/game.html?mission=geisa-1`;
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const launch = extra => chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--enable-unsafe-webgpu', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', ...extra] });
let failed = false;
/** The battle at `w` × `h`, played until the watch is drawn. */
async function battle(browser, w, h, extra = '') {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('pageerror', e => { failed = true; console.error(`stopwatchShots: page error: ${e}`); });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) console.error(`stopwatchShots: ${m.text()}`); });
  await page.goto(base + extra, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30 && document.querySelector('.watch')?.dataset.time, null, { timeout: 180000 });
  // The HUD's plates are fetched pictures (src/ui/kit.ts): pictured only once the style in use has its own (a capture
  // before them showed bare text where the plates go).
  await page.waitForFunction(() => !!document.getElementById(`kit-plates-${document.documentElement.dataset.style}`) || document.documentElement.dataset.style === 'kit' && !!document.getElementById('kit-plates'), null, { timeout: 60000 });
  await page.waitForTimeout(500);
  return page;
}
const watchBox = page => page.evaluate(() => { const r = document.querySelector('.watch > div').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
try {
  if (what.includes('stills') || what.includes('presses')) {
    const browser = await launch([]);
    if (what.includes('stills')) for (const [w, h] of [[1280, 720], [1920, 1080], [2560, 1080]]) {
      const page = await battle(browser, w, h);
      await page.waitForTimeout(4000);
      await page.screenshot({ path: join(out, `stopwatch-${w}x${h}.png`) });
      const b = await watchBox(page), inside = b.x >= 0 && b.y >= 0 && b.x + b.w <= w && b.y + b.h <= h;
      console.log(`stopwatchShots: ${w}x${h}: the watch ${Math.round(b.w)} x ${Math.round(b.h)} px at ${Math.round(b.x)},${Math.round(b.y)}; inside the view: ${inside}`);
      if (!inside) failed = true;
      if (w === 1280) await page.screenshot({ path: join(out, 'stopwatch-corner.png'), clip: { x: Math.max(0, b.x - 20), y: 0, width: Math.min(w - Math.max(0, b.x - 20), b.w + 40), height: Math.min(h, b.y + b.h + 30) } });
      await page.close();
    }
    if (what.includes('presses')) {
      const page = await battle(browser, 1280, 720), read = () => page.evaluate(() => ({ ...document.querySelector('.watch').dataset }));
      const click = async part => { const r = await page.evaluate(q => { const b = document.querySelector(`[data-watch="${q}"]`).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, part); await page.mouse.click(r.x, r.y); await page.waitForTimeout(250); };
      const events = [];
      await page.exposeFunction('noteWatch', d => events.push(d.part));
      await page.evaluate(() => addEventListener('strike:watch', e => window.noteWatch(e.detail)));
      const before = await read();
      await click('crown'); const paused = await read();
      await page.screenshot({ path: join(out, 'stopwatch-paused-corner.png'), clip: { x: 980, y: 0, width: 300, height: 300 } });
      await click('crown'); const resumed = await read();
      await click('faster'); const faster = await read();
      await click('slower'); const slower = await read();
      await page.keyboard.press('KeyP'); await page.waitForTimeout(250); const keyP = await read();
      await page.keyboard.press('Space'); await page.waitForTimeout(250); const keySpace = await read();
      await page.keyboard.press('BracketRight'); await page.waitForTimeout(200); const keyFaster = await read();
      await page.keyboard.press('BracketLeft'); await page.waitForTimeout(200); const keySlower = await read();
      await click('menu'); const menuOpen = await page.evaluate(() => !!document.querySelector('.pause.open'));
      const ok = before.paused === 'false' && paused.paused === 'true' && resumed.paused === 'false' && faster.speed === '2' && slower.speed === '1' && keyP.paused === 'true' && keySpace.paused === 'false' && keyFaster.speed === '2' && keySlower.speed === '1' && menuOpen;
      console.log(`stopwatchShots: presses ${ok ? 'ok' : 'FAILED'}: crown ${paused.paused}/${resumed.paused}, pushers ×${faster.speed}/×${slower.speed}, P ${keyP.paused}, Space ${keySpace.paused}, ] ×${keyFaster.speed}, [ ×${keySlower.speed}, menu ${menuOpen}; told: ${events.join(' ')}`);
      if (!ok) failed = true;
      await page.close();
    }
    await browser.close();
  }
  if (what.includes('pace')) {
    const browser = await launch(['--disable-gpu-vsync', '--disable-frame-rate-limit']);
    for (const off of [false, true]) {
    const page = await battle(browser, 1920, 1080, off ? '&nowatch' : '');
    await page.waitForTimeout(3000);
    const times = await page.evaluate(() => new Promise(done => { const t = []; let last = performance.now(); const end = last + 20000; const tick = () => { const n = performance.now(); t.push(n - last); last = n; if (n < end) requestAnimationFrame(tick); else done(t); }; requestAnimationFrame(tick); }));
    const s = [...times].sort((a, b) => a - b), q = p => s[Math.min(s.length - 1, Math.floor(p * s.length))];
    console.log(`stopwatchShots: pace at 1920x1080 ${off ? 'without' : 'with'} the watch: ${s.length} frames, median ${q(0.5).toFixed(2)} ms, p95 ${q(0.95).toFixed(2)}, worst ${s[s.length - 1].toFixed(2)}, over 16.6: ${s.filter(x => x > 16.6).length}`);
    await page.close();
    }
    await browser.close();
  }
} finally {
  await server.close();
}
process.exit(failed ? 1 : 0);
