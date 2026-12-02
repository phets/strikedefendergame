// The woods' scorch pictured (a video game; src/render/trees/scorch.ts): the look's one file (tools/lookGame.mjs) on a
// mission started at once by the page's address, headless on the GPU; a place in the woods found near the camera's
// middle (window.__look.isWoods), shots from close and from higher before, then bursts landed there as the battle's
// record keeps them (window.__strike.landBurst), and shots again at each time in AT (s after the bursts). MEASURE=1:
// the frames' times standing before and after (MEASURE_MS each).
//
//   node tools/scorchShots.mjs <look file> <out folder> [mission, harz-1] [query, rung=0]
//   PLACE=x,y: the place, not found; BURSTS=n (5), RADIUS=m (20).
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const [file, out, mission = 'harz-1', query = 'rung=0'] = process.argv.slice(2);
if (!file || !out) throw new Error('scorchShots: node tools/scorchShots.mjs <look file> <out folder> [mission] [query]');
mkdirSync(out, { recursive: true });
const AT = (process.env.AT ?? '3,25').split(',').map(Number), N = Number(process.env.BURSTS ?? 5), RADIUS = Number(process.env.RADIUS ?? 20);
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const report = { mission, query, place: null, frames: {}, shots: [], errors: [] };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', e => { report.errors.push(String(e)); code = 1; });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) { report.errors.push(m.text().slice(0, 400)); code = 1; } });
  await page.goto(`${pathToFileURL(resolve(file)).href}?${query}&mission=${mission}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 420000 });
  const paces = ms => page.evaluate(t => new Promise(done => { const g = []; let last = performance.now(); const t0 = last; const tick = () => { const n = performance.now(); g.push(n - last); last = n; if (n - t0 < t) requestAnimationFrame(tick); else { g.sort((a, b) => a - b); done({ frames: g.length, median: +g[Math.floor(g.length / 2)].toFixed(1), over: g.filter(v => v > 16.6).length, worst: +g[g.length - 1].toFixed(1) }); } }; requestAnimationFrame(tick); }), ms);
  // The place: deep in the woods (every point 60 m round it woods too), the nearest such to the camera's middle.
  const [px, py] = (process.env.PLACE ?? '').split(',').map(Number);
  report.place = process.env.PLACE ? { x: px, y: py } : await page.evaluate(() => {
    const c = window.__strike.cameraNow().at, deep = (x, y) => [[0, 0], [60, 0], [-60, 0], [0, 60], [0, -60], [42, 42], [-42, -42], [42, -42], [-42, 42]].every(([dx, dy]) => window.__look.isWoods(x + dx, y + dy));
    for (let r = 0; r < 3000; r += 40) for (let a = 0; a < 2 * Math.PI; a += 40 / Math.max(r, 40)) { const x = c.x + r * Math.cos(a), y = c.y + r * Math.sin(a); if (deep(x, y)) return { x: Math.round(x), y: Math.round(y) }; }
    return null;
  });
  if (!report.place) throw new Error('scorchShots: no woods found near the camera');
  const p = report.place, views = { close: { el: 0.55, dist: 160, az: 0.6 }, high: { el: 1.05, dist: 420, az: 0.6 } };
  const shoot = async label => {
    for (const [name, v] of Object.entries(views)) {
      await page.evaluate(c => window.__strike.lookFrom(c), { at: p, ...v });
      await page.mouse.move(1916, 4);
      await page.waitForTimeout(1500);
      await page.screenshot({ path: join(out, `${name}-${label}.png`) });
      report.shots.push(`${name}-${label}`);
    }
  };
  await shoot('before');
  if (process.env.MEASURE) { await page.evaluate(c => window.__strike.lookFrom(c), { at: p, ...views.close }); report.frames.before = await paces(Number(process.env.MEASURE_MS ?? 8000)); }
  // The bursts: one at the place, the rest round it, seeded.
  const t0 = Date.now();
  await page.evaluate(([q, n, r]) => { for (let k = 0; k < n; k++) { const a = k * 2.399, d = k ? 25 + 12 * k : 0; window.__strike.landBurst(q.x + d * Math.cos(a), q.y + d * Math.sin(a), r * (0.8 + 0.1 * (k % 3))); } }, [p, N, RADIUS]);
  if (process.env.MEASURE) { await page.evaluate(c => window.__strike.lookFrom(c), { at: p, ...views.close }); report.frames.after = await paces(Number(process.env.MEASURE_MS ?? 8000)); }
  for (const t of AT) {
    const wait = t * 1000 - (Date.now() - t0) - 3000;
    if (wait > 0) await page.waitForTimeout(wait);
    await shoot(`after-${t}s`);
  }
} catch (e) { report.errors.push(String(e)); code = 1; }
await browser.close();
writeFileSync(join(out, 'scorch.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report));
process.exit(code);
