// A burning petrol slick pictured (a video game; src/render/units/petrolSlick.ts): the look's one file (tools/lookGame.mjs)
// on luebeck-2, started from the sand table, headless on the GPU, `?slick=always`; once the column's head is on the
// water (game time AT_WATER s), its first three vehicles knocked out at once (window.__strike.hurtVehicles), and the game
// paused AT seconds after, pictured from a close low camera and a battle one round where the first of them was.
//
//   node tools/slickShots.mjs <look file> <out folder> [label, shot] [WxH, 1600x900]
//   SLICK_AT=3,9: the times after the kills, s; SLICK_WATER=45: the game time the column's head is on the water, s
//   SLICK_MISSION=geisa-1: another mission (Geisa's started at once, by the page's address; the wrecks then on land)
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';

const [file, out, label = 'shot', size = '1600x900'] = process.argv.slice(2);
if (!file || !out) throw new Error('slickShots: node tools/slickShots.mjs <look file> <out folder> [label] [WxH]');
mkdirSync(out, { recursive: true });
const [W, H] = size.split('x').map(Number), AT = (process.env.SLICK_AT ?? '3,9').split(',').map(Number), AT_WATER = Number(process.env.SLICK_WATER ?? 45);
/** The cameras round the first wreck: turn (rad), tilt (rad), distance (m). */
const VIEWS = { close: { az: 1.2, el: 0.3, dist: 160 }, battle: { az: 0.4, el: 0.62, dist: 700 } };
const MISSION = process.env.SLICK_MISSION ?? 'luebeck-2', direct = MISSION.startsWith('geisa');
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'] });
const report = { label, size, shots: [], errors: [] };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => { report.errors.push(String(e)); code = 1; });
  // (A save with Geisa's chapter and Lübeck's first done, so the table offers luebeck-2.)
  const won = { won: true, stars: [true, true, true], bestKills: 10 };
  const save = { version: 1, currency: 2000, unlocked: [], missions: Object.fromEntries(['geisa-1', 'geisa-2', 'geisa-3', 'geisa-4', 'luebeck-1'].map(id => [id, won])) };
  await page.addInitScript(sv => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('strikedefender.progress.v1', JSON.stringify(sv)); sessionStorage.setItem('seeded', '1'); } }, save);
  await page.goto(`${pathToFileURL(resolve(file)).href}?slick=always${direct ? `&mission=${MISSION}` : ''}`, { waitUntil: 'load', timeout: 180000 });
  if (!direct) {
    await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
    await page.evaluate(m => window.__table.pick(m), MISSION);
    await page.waitForFunction(() => window.__table.lamp === 'lit', null, { timeout: 300000, polling: 250 });
    await page.evaluate(m => window.__table.start(m), MISSION);
  }
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 180000 });
  if (await page.evaluate(() => window.__strike.isPaused?.() ?? false)) await page.keyboard.press('KeyP');
  await page.waitForFunction(t => window.__strike.time() >= t && window.__strike.onMap() >= 3, AT_WATER, { timeout: 300000, polling: 100 });
  const places = await page.evaluate(() => window.__strike.hurtVehicles([0, 0, 0]));
  const t0 = await page.evaluate(() => window.__strike.time());
  report.places = places;
  const at = places[0];
  for (const s of AT) {
    await page.waitForFunction(t => window.__strike.time() >= t, t0 + s, { timeout: 120000, polling: 16 });
    await page.keyboard.press('KeyP');
    await page.waitForFunction(() => window.__strike.isPaused?.() ?? true, null, { timeout: 10000 });
    report[`pausedAt${s}`] = await page.evaluate(() => window.__strike.time());
    for (const [name, v] of Object.entries(VIEWS)) {
      await page.evaluate(c => window.__strike.lookFrom(c), { at, ...v });
      await page.mouse.move(W - 4, 4);
      await page.waitForTimeout(700);
      const png = join(out, `${label}-${s}s-${name}.png`);
      await page.screenshot({ path: png });
      await sharp(png).webp({ quality: 86 }).toFile(join(out, `${label}-${s}s-${name}.webp`));
      report.shots.push(`${s}s-${name}`);
    }
    await page.keyboard.press('KeyP');
  }
} catch (e) { report.errors.push(String(e)); code = 1; } finally {
  writeFileSync(join(out, `${label}-report.json`), JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report));
  await browser.close();
}
process.exit(code);
