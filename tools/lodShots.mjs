// The far levels measured on the screen (a video game's LOD plan; src/render/farForced.ts): the look's one file
// (tools/lookGame.mjs) on a mission started at once by the page's address, headless on the GPU, paused, the camera over
// one place at each distance given, once per variant of the page's `far` option (none: every class near; then each
// class, and all, at its far level), each shot at the same place and time. lodSheet.py compares them.
//
//   node tools/lodShots.mjs <look file> <out folder> <mission> <x> <y> [az 0.8] [el 0.75] [WxH 1920x1080]
//   PAUSE=0 (running, the game's grade)  DISTS=150,200,... (m)  VARIANTS=near,near2,houses,landmarks,props,all (near2: near again, the noise between two pages)
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const [file, out, mission, xs, ys, az = '0.8', el = '0.75', size = '1920x1080'] = process.argv.slice(2);
if (!file || !out || !mission || !xs || !ys) throw new Error('lodShots: node tools/lodShots.mjs <look file> <out> <mission> <x> <y> [az] [el] [WxH]');
mkdirSync(out, { recursive: true });
const [W, H] = size.split('x').map(Number);
const DISTS = (process.env.DISTS ?? '150,200,250,300,400,500,650,800,1000,1300,1600,2000').split(',').map(Number);
const VARIANTS = (process.env.VARIANTS ?? 'near,near2,houses,landmarks,props,all').split(',');
const FAR = { near: '', houses: 'houses', landmarks: 'landmarks', props: 'props', all: 'houses,landmarks,props' };
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const report = { mission, at: { x: +xs, y: +ys, az: +az, el: +el }, dists: DISTS, variants: VARIANTS, errors: [] };
let code = 0;
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'] });
try {
  for (const v of VARIANTS) {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    page.on('pageerror', e => { report.errors.push(`${v}: ${String(e)}`); code = 1; });
    page.on('console', m => { if (m.type() === 'error') report.errors.push(`${v} console: ${m.text().slice(0, 300)}`); });
    await page.goto(`${pathToFileURL(resolve(file)).href}?rung=0&nowatch&far=${FAR[v] ?? v}&mission=${mission}`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 300000 });
    await page.waitForTimeout(Number(process.env.SETTLE_MS ?? 20000));
    // (PAUSE=0: the shots running, under the game's own grade; the pause greys it.)
    const paused = await page.evaluate(() => window.__strike.isPaused?.() ?? false);
    if ((process.env.PAUSE ?? '1') !== '0' ? !paused : paused) await page.keyboard.press('KeyP');
    await page.mouse.move(W - 4, 4);
    for (const d of DISTS) {
      await page.evaluate(c => window.__strike.lookFrom(c), { at: { x: +xs, y: +ys }, az: +az, el: +el, dist: d });
      await page.waitForTimeout(2500);
      await page.screenshot({ path: join(out, `${v}-${d}.png`) });
    }
    await page.close();
  }
} catch (e) { report.errors.push(String(e)); code = 1; }
await browser.close();
writeFileSync(join(out, 'lodShots.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report));
process.exit(code);
