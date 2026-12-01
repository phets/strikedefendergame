// The enemy's nests pictured (a video game; src/render/units/paraDrop.ts: a BMP-2's squad taking a building, the
// owner's choice of 2026-11-30: the kit, no figures). The look's one file on geisa-1 with ?bmp2 (each wave's first
// T-72 a BMP-2), headless on the GPU: once the first nest is taken, the camera over its door, paused, pictures as the
// squad's dust runs to it and once its kit is up, near and far.
//
//   node tools/nestShots.mjs <look file> <out folder> [label, shot] [WxH, 1600x900]
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const [file, out, label = 'shot', size = '1600x900'] = process.argv.slice(2);
if (!file || !out) throw new Error('nestShots: node tools/nestShots.mjs <look file> <out folder> [label] [WxH]');
mkdirSync(out, { recursive: true });
const [W, H] = size.split('x').map(Number);
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'] });
const report = { label, shots: [], errors: [] };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => { report.errors.push(String(e)); code = 1; });
  await page.goto(`${pathToFileURL(resolve(file)).href}?mission=geisa-1&bmp2&testSpeed=4`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 180000 });
  // (The first nest taken: its door, when.)
  await page.waitForFunction(() => window.__look?.para?.nests > 0, null, { timeout: 400000, polling: 50 });
  // (A second on, the squad's dust half way to the door.)
  const taken = await page.evaluate(() => window.__look.para.taken);
  await page.waitForFunction(t => window.__strike.time() >= t, taken + 1.1, { timeout: 60000, polling: 16 });
  await page.keyboard.press('KeyP');
  const first = await page.evaluate(() => window.__look.para);
  report.first = first;
  const shoot = async name => { await page.mouse.move(W - 4, 4); await page.waitForTimeout(600); await page.screenshot({ path: join(out, `${label}-${name}.png`) }); report.shots.push(name); };
  const at = async dist => { await page.evaluate(([x, y, d]) => window.__strike.lookAtPoint(x, y, d), [first.door[0], first.door[1], dist]); };
  await at(90); await shoot('run-near');
  await at(300); await shoot('run-far');
  // (On, paused again once the dust has settled and the kit stands.)
  await page.keyboard.press('KeyP');
  await page.waitForFunction(t => window.__strike.time() >= t, first.taken + 6, { timeout: 60000, polling: 50 });
  await page.keyboard.press('KeyP');
  await at(90); await shoot('kit-near');
  await at(300); await shoot('kit-far');
  report.after = await page.evaluate(() => window.__look.para);
} catch (e) { report.errors.push(String(e)); code = 1; } finally {
  writeFileSync(join(out, `${label}-report.json`), JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report).slice(0, 600));
  await browser.close();
}
process.exit(code);
