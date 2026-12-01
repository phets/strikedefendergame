// The woods pictured at a rung (a video game; the owner's laptop drew its stand-in trees upside down, 2026-12-01): the
// look's one file (tools/lookGame.mjs) on a mission started at once by the page's address, headless on the GPU, held at
// `?rung=` (by default 5, the stand-ins only), pictured from the play camera's own place and from nearer and lower.
//
//   node tools/treeShots.mjs <look file> <out folder> [label, shot] [query, rung=5] [mission, geisa-1] [WxH, 1600x900]
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';

const [file, out, label = 'shot', query = 'rung=5', mission = 'geisa-1', size = '1600x900'] = process.argv.slice(2);
if (!file || !out) throw new Error('treeShots: node tools/treeShots.mjs <look file> <out folder> [label] [query] [mission] [WxH]');
mkdirSync(out, { recursive: true });
const [W, H] = size.split('x').map(Number);
/** The cameras: the play camera as it starts, then nearer and lower over the same point (distance share, tilt). */
const VIEWS = { play: null, near: { share: 0.45, el: 0.42 }, low: { share: 0.25, el: 0.22 }, close: { share: 0.1, el: 0.12 } };
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const EXTRA = (process.env.TREE_FLAGS ?? '').split(' ').filter(Boolean);
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: [...EXTRA, '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'] });
const report = { label, query, mission, size, shots: [], errors: [] };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => { report.errors.push(String(e)); code = 1; });
  await page.goto(`${pathToFileURL(resolve(file)).href}?${query}&mission=${mission}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 300000 });
  if (!(await page.evaluate(() => window.__strike.isPaused?.() ?? false))) await page.keyboard.press('KeyP');
  const start = await page.evaluate(() => window.__strike.cameraNow());
  report.camera = start;
  report.standIns = await page.evaluate(() => window.__strike.standInsUpright?.());
  report.backend = await page.evaluate(() => window.__strike.backend?.());
  report.adapter = await page.evaluate(async () => { const a = await navigator.gpu?.requestAdapter(); return a ? { ...a.info?.toJSON?.() ?? { vendor: a.info?.vendor, architecture: a.info?.architecture, description: a.info?.description } } : null; });
  for (const [name, v] of Object.entries(VIEWS)) {
    await page.evaluate(c => window.__strike.lookFrom(c), v ? { ...start, el: v.el, dist: start.dist * v.share } : start);
    await page.mouse.move(W - 4, 4);
    await page.waitForTimeout(1200);
    const png = join(out, `${label}-${name}.png`);
    await page.screenshot({ path: png });
    await sharp(png).webp({ quality: 86 }).toFile(join(out, `${label}-${name}.webp`));
    report.shots.push(name);
  }
} catch (e) { report.errors.push(String(e)); code = 1; }
await browser.close();
writeFileSync(join(out, `${label}.json`), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report));
process.exit(code);
