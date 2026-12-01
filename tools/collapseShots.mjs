// The collapse prototype pictured and measured (a video game; src/render/destruction/collapse.ts, destruction-prototypes.md
// A): the look's one file (tools/lookGame.mjs) on Geisa, headless on the GPU, `?collapse=N`, paused.
// - pictures: the first house from close and from the battle's height, held at each time in COLLAPSE_AT (s);
// - measures: for each N, the frames' intervals (the frame rate unlimited) and the collapses' own update time over the
//   fall and the dust, every house dropping at once, against the same page standing.
//
//   node tools/collapseShots.mjs <look file> <out folder> [counts, 1,5,20] [variant, (each in turn)]
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const [file, out, counts = '1,5,20', variant = ''] = process.argv.slice(2);
if (!file || !out) throw new Error('collapseShots: node tools/collapseShots.mjs <look file> <out folder> [counts] [variant]');
mkdirSync(out, { recursive: true });
const AT = (process.env.COLLAPSE_AT ?? '0,0.8,1.6,3,5,8,12,20').split(',').map(Number), W = 1920, H = 1080;
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const report = { variant: variant || 'each', runs: [], errors: [] };
const stats = a => { const s = [...a].sort((p, q) => p - q); return { median: +s[Math.floor(s.length / 2)].toFixed(2), p90: +s[Math.floor(s.length * 0.9)].toFixed(2), worst: +s[s.length - 1].toFixed(2) }; };
let code = 0;
try {
  for (const n of counts.split(',').map(Number)) {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    page.on('pageerror', e => { report.errors.push(`${n}: ${e}`); code = 1; });
    page.on('console', m => { if (m.type() === 'error') report.errors.push(`${n} console: ${m.text().slice(0, 200)}`); });
    await page.goto(`${pathToFileURL(resolve(file)).href}?rung=0&mission=geisa-1&collapse=${n}${variant ? `&collapseVariant=${variant}` : ''}`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(n => (window.__strike?.frames() ?? 0) > 10 && (n === 0 || window.__collapse), n, { timeout: 300000 });
    if (!(await page.evaluate(() => window.__strike.isPaused?.() ?? false))) await page.keyboard.press('KeyP');
    const places = n ? await page.evaluate(() => window.__collapse.places) : [[900, -4376, 0]];
    const [x, y] = places[0];
    // (One camera for every count: over Geisa's middle, from the battle's height.)
    await page.evaluate(c => window.__strike.lookFrom(c), { at: { x: 900, y: -4376 }, az: 0.6, el: 0.75, dist: 700 });
    await page.mouse.move(W - 4, 4);
    await page.waitForTimeout(2000);
    const sample = async ms => page.evaluate(async ms => { const got = [], upd = []; let t = performance.now(); const end = t + ms; while (performance.now() < end) { await new Promise(r => requestAnimationFrame(r)); const now = performance.now(); got.push(now - t); upd.push(window.__collapse?.updateMs ?? 0); t = now; } return { got, upd }; }, ms);
    const still = await sample(3000);
    await page.evaluate(() => window.__collapse?.go());
    const falling = await sample(12000);
    report.runs.push({ n, triangles: undefined, standing: { frame: stats(still.got) }, collapsing: { frame: stats(falling.got), update: stats(falling.upd) } });
    if (n && n === Number(counts.split(',').find(c => Number(c) > 0))) {
      for (const [name, v] of Object.entries(JSON.parse(process.env.COLLAPSE_VIEWS ?? '{"close":{"el":0.32,"dist":70},"battle":{"el":0.85,"dist":450}}'))) {
        await page.evaluate(c => window.__strike.lookFrom(c), { at: { x, y }, az: 0.6, ...v });
        report.place = places[0];
        for (const t of AT) {
          await page.evaluate(s => window.__collapse.at(s), t);
          await page.waitForTimeout(900);
          await page.screenshot({ path: join(out, `${variant || 'each'}-${name}-${t}s.png`) });
        }
      }
    }
    await page.close();
  }
} catch (e) { report.errors.push(String(e)); code = 1; }
await browser.close();
writeFileSync(join(out, `measure-${variant || 'each'}.json`), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report));
process.exit(code);
