// The marks in the 3D world pictured (a video game; src/render/marks): the look's page served by vite (closed at the
// end), headless on the GPU, a save with Geisa done; Lübeck 1's battle, its position's mark pictured from the battle's
// own camera, then from near and far (2× crops round its centre), tilted low over the ground (the hills, woods and roofs
// in front), paused, turned away (the chip at the screen's edge) and panned under the watch (no mark on its dial: it
// fails else); the frames' times read over two seconds of each.
//
// (UNCAPPED=1: the frames not held to the screen's refresh, their times the work's own.)
//
//   node tools/worldMarks.mjs <out folder> [query, rung=4] [mission, luebeck-1]
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { createServer } from 'vite';

/** The watch's case at 1280 × 720 (src/ui/stopwatch.ts's corner: its middle and radius, the rim and case included),
 * and the most phosphor-green pixels allowed on it (none of the style's phosphor is the watch's own). */
const WATCH = { x: 1168, y: 170, r: 78 }, WATCH_GREEN = 20;
const out = process.argv[2], query = process.argv[3] ?? 'rung=4', mission = process.argv[4] ?? 'luebeck-1';
if (!out) throw new Error('worldMarks: node tools/worldMarks.mjs <out folder> [query]');
mkdirSync(out, { recursive: true });
const server = await createServer({ configFile: false, root: '.', base: './', publicDir: false, logLevel: 'warn', server: { port: 0, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', ...(process.env.UNCAPPED ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])] });
const won = { won: true, stars: [true, true, true], bestKills: 10 };
const save = { version: 1, currency: 2000, unlocked: [], missions: Object.fromEntries(['geisa-1', 'geisa-2', 'geisa-3', 'geisa-4'].map(id => [id, won])) };
const report = { query, shots: {}, errors: [] };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => { report.errors.push(String(e)); console.error(`worldMarks: page error: ${e}`); code = 1; });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) { report.errors.push(m.text().slice(0, 400)); console.error(`worldMarks: ${m.text().slice(0, 400)}`); } });
  await page.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('strikedefender.progress.v1', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } }, save);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/look/game.html?${query}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  await page.evaluate(m => window.__table.pick(m), mission);
  await page.waitForFunction(() => window.__table.lamp === 'lit', null, { timeout: 300000, polling: 250 });
  await page.evaluate(m => window.__table.start(m), mission);
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
  await page.keyboard.press('Space');
  await page.waitForTimeout(2500);
  /** The frames' gaps over `ms`: their mean, 99th centile and worst. */
  const paces = ms => page.evaluate(t => new Promise(done => { const g = []; let last = performance.now(); const t0 = last; const tick = () => { const n = performance.now(); g.push(n - last); last = n; if (n - t0 < t) requestAnimationFrame(tick); else { g.sort((a, b) => a - b); done({ mean: +(g.reduce((a, b) => a + b, 0) / g.length).toFixed(1), p99: +g[Math.floor(g.length * 0.99)].toFixed(1), worst: +g[g.length - 1].toFixed(1) }); } }; requestAnimationFrame(tick); }), ms);
  const shot = async name => { await page.waitForTimeout(800); await page.screenshot({ path: join(out, `${name}.png`) }); report.shots[name] = await paces(2000); console.log(`worldMarks: ${name} ${JSON.stringify(report.shots[name])}`); };
  const drag = async (button, x0, y0, x1, y1) => { await page.mouse.move(x0, y0); await page.mouse.down({ button }); await page.mouse.move(x1, y1, { steps: 20 }); await page.mouse.up({ button }); };
  /** A 2× crop round the position's centre on the screen, `name`-crop.png. */
  const crop = async name => {
    const c = await page.evaluate(() => window.__strike.positionAt(0));
    if (!c) return;
    const left = Math.max(0, Math.min(1280 - 320, Math.round(c.x - 160))), top = Math.max(0, Math.min(720 - 240, Math.round(c.y - 150)));
    await sharp(join(out, `${name}.png`)).extract({ left, top, width: 320, height: 240 }).resize(640, 480, { kernel: 'nearest' }).toFile(join(out, `${name}-crop.png`));
  };
  await shot('paused');
  await page.keyboard.press('Space');
  await shot('start');
  await page.evaluate(() => window.__strike.lookAtPosition(450));
  await shot('near'); await crop('near');
  await page.evaluate(() => window.__strike.lookAtPosition(3200));
  await shot('far'); await crop('far');
  await page.evaluate(() => window.__strike.lookAtPosition(900));
  await drag('right', 640, 600, 640, 260);
  await shot('low'); await crop('low');
  await drag('right', 300, 360, 1200, 360);
  await shot('turned');
  // The position under the watch (the middle button's drag pans it there): no mark may be drawn on the watch's dial
  // (WATCH, at 1280 × 720): its phosphor-green pixels there counted, at most WATCH_GREEN.
  await page.evaluate(() => window.__strike.lookAtPosition(1100));
  await page.waitForTimeout(600);
  const at = await page.evaluate(() => window.__strike.positionAt(0));
  if (at) { await page.mouse.move(at.x, at.y); await page.mouse.down({ button: 'middle' }); await page.mouse.move(1165, 175, { steps: 20 }); await page.mouse.up({ button: 'middle' }); }
  // (The page's SVG overlay hidden for this picture: what is judged is the canvas's.)
  await page.evaluate(() => { const o = document.querySelector('.overlay'); if (o) o.style.visibility = 'hidden'; });
  await shot('watch');
  await page.evaluate(() => { const o = document.querySelector('.overlay'); if (o) o.style.visibility = ''; });
  await sharp(join(out, 'watch.png')).extract({ left: 960, top: 0, width: 320, height: 320 }).resize(640, 640, { kernel: 'nearest' }).toFile(join(out, 'watch-crop.png'));
  const { data, info } = await sharp(join(out, 'watch.png')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let green = 0;
  for (let y = WATCH.y - WATCH.r; y <= WATCH.y + WATCH.r; y++) for (let x = WATCH.x - WATCH.r; x <= WATCH.x + WATCH.r; x++) {
    if ((x - WATCH.x) ** 2 + (y - WATCH.y) ** 2 > WATCH.r ** 2) continue;
    const k = (y * info.width + x) * 3;
    if (data[k + 1] > 190 && data[k] < 140 && data[k + 1] - data[k + 2] > 50) green++;
  }
  report.watchGreen = green;
  console.log(`worldMarks: the watch's case holds ${green} phosphor-green pixels (at most ${WATCH_GREEN})`);
  if (green > WATCH_GREEN) { report.errors.push(`marks drawn over the watch (${green} green pixels on its dial)`); code = 1; }
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
  await server.close();
}
process.exit(code);
