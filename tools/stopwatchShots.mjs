// The battle's stopwatch pictured and measured (a video game's HUD): the look's page served by vite (closed at the
// end), geisa-1 played headless on the GPU, then
//   stills:  the whole view at 1280x720, 1920x1080 and 2560x1080 (the watch inside its corner at each), and its corner;
//   presses: the crown, the pushers and their keys, each checked on the watch's readout (data-paused, data-speed);
//   pace:    the battle's own frame times for 20 s, vsync off, nothing waited for (Rendering's way);
//   under:   the watch over the busiest corner, at 1920x1080 and a laptop's rung, and its face up close.
//
//   node tools/stopwatchShots.mjs <out folder> [stills,presses,pace,under]
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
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
      await click('faster'); const slower = await read();
      await page.keyboard.press('KeyP'); await page.waitForTimeout(250); const keyP = await read();
      await page.keyboard.press('Space'); await page.waitForTimeout(250); const keySpace = await read();
      await page.keyboard.press('BracketRight'); await page.waitForTimeout(200); const keyFaster = await read();
      await page.keyboard.press('BracketLeft'); await page.waitForTimeout(200); const keySlower = await read();
      await click('menu'); const menuOpen = await page.evaluate(() => !!document.querySelector('.pause.open'));
      const ok = before.paused === 'false' && paused.paused === 'true' && resumed.paused === 'false' && faster.speed === '4' && slower.speed === '1' && keyP.paused === 'true' && keySpace.paused === 'false' && keyFaster.speed === '4' && keySlower.speed === '1' && menuOpen;
      console.log(`stopwatchShots: presses ${ok ? 'ok' : 'FAILED'}: crown ${paused.paused}/${resumed.paused}, pushers ×${faster.speed}/×${slower.speed}, P ${keyP.paused}, Space ${keySpace.paused}, ] ×${keyFaster.speed}, [ ×${keySlower.speed}, menu ${menuOpen}; told: ${events.join(' ')}`);
      if (!ok) failed = true;
      await page.close();
    }
    await browser.close();
  }
  // The watch over the busiest corner: the position's ring brought under it and a call drawn from the view's middle up
  // into its corner, held, then ordered, at 1920x1080 on rung 0 and at 1366x768 on a laptop's rung 5; and the watch's
  // face up close at twice the pixels.
  if (what.includes('under')) {
    const browser = await launch([]);
    for (const [w, h, rung] of [[1920, 1080, 0], [1366, 768, 5]]) {
      const page = await battle(browser, w, h, `&rung=${rung}`);
      await page.addStyleTag({ content: 'body > div[style*="11px monospace"] { display: none !important; }' });
      const b = await watchBox(page);
      // The camera moved until the position's ring passes under the watch: its middle a little below and left of the
      // watch's (a Jacobian measured by two small steps, then Newton's steps).
      const pos = JSON.parse(readFileSync('src/balance.json', 'utf8')).position, aim = { x: b.x + b.w * 0.15, y: b.y + b.h * 0.85 }, dist = 900;
      const seen = async at => { await page.evaluate(([p, d]) => window.__strike.lookAtPoint(p.x, p.y, d), [at, dist]); await page.waitForTimeout(150); return page.evaluate(() => window.__strike.positionAt(0)); };
      let at = { x: pos.x, y: pos.y };
      for (let k = 0; k < 6; k++) {
        const s0 = await seen(at), sx = await seen({ x: at.x + 40, y: at.y }), sy = await seen({ x: at.x, y: at.y + 40 });
        if (!s0 || !sx || !sy) break;
        const a = (sx.x - s0.x) / 40, c = (sx.y - s0.y) / 40, bb = (sy.x - s0.x) / 40, d = (sy.y - s0.y) / 40, det = a * d - bb * c;
        const ex = aim.x - s0.x, ey = aim.y - s0.y;
        if (Math.hypot(ex, ey) < 6 || Math.abs(det) < 1e-9) break;
        at = { x: at.x + (d * ex - bb * ey) / det, y: at.y + (-c * ex + a * ey) / det };
      }
      await seen(at);
      await page.waitForTimeout(800);
      await page.evaluate(() => window.__strike.pick(0));
      await page.mouse.move(w * 0.45, h * 0.55);
      await page.mouse.down();
      await page.mouse.move(b.x + b.w * 0.35, b.y + b.h * 0.6, { steps: 8 });
      await page.waitForTimeout(500);
      await page.screenshot({ path: join(out, `under-held-${w}x${h}.png`) });
      await page.mouse.up();
      await page.mouse.move(w * 0.3, h * 0.7);
      await page.waitForTimeout(600);
      await page.screenshot({ path: join(out, `under-ordered-${w}x${h}.png`) });
      await page.screenshot({ path: join(out, `under-corner-${w}x${h}.png`), clip: { x: Math.max(0, b.x - 120), y: 0, width: Math.min(w - Math.max(0, b.x - 120), b.w + 140), height: Math.min(h, b.y + b.h + 120) } });
      console.log(`stopwatchShots: under at ${w}x${h} rung ${rung}: the watch ${Math.round(b.w)} x ${Math.round(b.h)} px at ${Math.round(b.x)},${Math.round(b.y)}`);
      await page.close();
    }
    // The face up close: the page drawn at twice its pixels.
    const close = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
    const page = await close.newPage();
    await page.goto(base + '&rung=0', { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30 && document.querySelector('.watch')?.dataset.time, null, { timeout: 180000 });
    await page.waitForTimeout(2500);
    const b = await watchBox(page);
    await page.screenshot({ path: join(out, 'face-close.png'), clip: { x: b.x, y: b.y, width: b.w, height: b.h } });
    await close.close();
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
