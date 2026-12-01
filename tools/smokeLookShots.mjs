// The smoke after strikes, pictured the same way on two builds (a video game; the owner's smoke, 2026-11-30: "too big,
// dense and lasts too long", and seen turning the wrong way as the camera goes round it). The look's one file (built by
// tools/lookGame.mjs) on geisa-1, headless on the GPU: once a wave is on the map, a carpet, a bomb stick and a gun run
// struck on the column's lead (window.__strike.strikeLead, as tools/busyMinute.mjs); the game paused AT seconds after
// the first, and pictured from fixed cameras round where the lead was: a wide view, a near one over the woods, and an
// orbit of ORBIT steps round the same point (the swirls must turn with the ground, not stand still on the screen).
//
//   node tools/smokeLookShots.mjs <look file> <out folder> [label, shot] [WxH, 1600x900]
//   SMOKE_QUERY=rung=5: the page asked for a rung (a laptop's)
//   SMOKE_MISSION=luebeck-2: another mission (one past Geisa started from the sand table, its chapter's way; the
//   strikes then on its column's lead while it may still be afloat: the blasts on water)
//   SMOKE_CLOSE=250: a close, low view too, so many metres off
//   SMOKE_AT=40,75: the game times after the first strike, s, a set of pictures each (the carpet's smoke risen, then old)
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';

const [file, out, label = 'shot', size = '1600x900'] = process.argv.slice(2);
if (!file || !out) throw new Error('smokeLookShots: node tools/smokeLookShots.mjs <look file> <out folder> [label] [WxH]');
mkdirSync(out, { recursive: true });
const [W, H] = size.split("x").map(Number), AT = (process.env.SMOKE_AT ?? "40,75").split(",").map(Number), ORBIT = 4;
/** The cameras round the lead's point: turn (rad, added to the orbit's), tilt (rad), distance (m). */
const VIEWS = { wide: { az: 0.4, el: 0.62, dist: 1500 }, near: { az: 1.2, el: 0.42, dist: 600 } };
// (SMOKE_CLOSE=250: a close view too, that many metres off, low: what lies on the water, a petrol slick.)
if (process.env.SMOKE_CLOSE) VIEWS.close = { az: 1.2, el: 0.3, dist: Number(process.env.SMOKE_CLOSE) };
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'] });
const report = { label, size, shots: [], errors: [] };
let code = 0;
/** A picture of the page now, as a WebP in `out`. */
const shoot = async (page, name) => {
  await page.mouse.move(W - 4, 4);
  await page.waitForTimeout(700);
  const png = join(out, `${label}-${name}.png`);
  await page.screenshot({ path: png });
  await sharp(png).webp({ quality: 86 }).toFile(join(out, `${label}-${name}.webp`));
  report.shots.push(name);
};
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => { report.errors.push(String(e)); code = 1; });
  page.on('console', m => { if (m.type() === 'error') report.errors.push(m.text().slice(0, 300)); });
  const mission = process.env.SMOKE_MISSION ?? 'geisa-1', direct = mission.startsWith('geisa');
  if (!direct) {
    // (A save with Geisa's chapter done, so the table offers the next one.)
    const won = { won: true, stars: [true, true, true], bestKills: 10 };
    const save = { version: 1, currency: 2000, unlocked: [], missions: Object.fromEntries(['geisa-1', 'geisa-2', 'geisa-3', 'geisa-4', 'luebeck-1'].map(id => [id, won])) };
    await page.addInitScript(sv => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('strikedefender.progress.v1', JSON.stringify(sv)); sessionStorage.setItem('seeded', '1'); } }, save);
  }
  await page.goto(`${pathToFileURL(resolve(file)).href}?${direct ? `mission=${mission}` : ''}${process.env.SMOKE_QUERY ? `&${process.env.SMOKE_QUERY}` : ""}`, { waitUntil: 'load', timeout: 180000 });
  if (!direct) {
    await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
    await page.evaluate(m => window.__table.pick(m), mission);
    await page.waitForFunction(() => window.__table.lamp === 'lit', null, { timeout: 300000, polling: 250 });
    await page.evaluate(m => window.__table.start(m), mission);
  }
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 180000 });
  // (Three vehicles on the map, the column's head: today's first wave does not reach eight for minutes.)
  await page.waitForFunction(n => window.__strike.onMap() >= n, direct ? 3 : 1, { timeout: 300000, polling: 500 });
  const at = await page.evaluate(() => window.__strike.leadIn(0));
  if (!at) throw new Error('smokeLookShots: no lead on the map');
  const t0 = await page.evaluate(() => window.__strike.time());
  // (The three strikes a little apart in game time, each tried until a vehicle is there to strike.)
  // (The clock running and a lead on the map first: strikeLead refuses while no vehicle is past its first 60 m; each
  // strike tried again until the rules take it, 30 s at most.)
  if (await page.evaluate(() => window.__strike.isPaused?.() ?? false)) await page.keyboard.press('KeyP');
  await page.waitForFunction(() => window.__strike.onMap() > 0 && window.__strike.leadIn(0) !== null, null, { timeout: 300000, polling: 250 });
  for (const [kind, after] of [['buff', 0], ['pig', 2], ['hog', 4]]) {
    await page.waitForFunction(t => window.__strike.time() >= t, t0 + after, { timeout: 120000, polling: 50 });
    (report.struck ??= {})[kind] = await page.waitForFunction(k => window.__strike.strikeLead(k), kind, { timeout: 30000, polling: 500 }).then(() => true, () => false);
  }
  report.at = at;
  for (const s of AT) {
    await page.waitForFunction(t => window.__strike.time() >= t, t0 + s, { timeout: 180000, polling: 16 });
    await page.keyboard.press('KeyP');
    await page.waitForFunction(() => window.__strike.isPaused?.() ?? true, null, { timeout: 10000 });
    report[`pausedAt${s}`] = await page.evaluate(() => window.__strike.time());
    for (const [name, v] of Object.entries(VIEWS)) {
      await page.evaluate(c => window.__strike.lookFrom(c), { at, ...v });
      await shoot(page, `${s}s-${name}`);
    }
    // The orbit: the near camera turned round the same point, ORBIT steps of 30 degrees.
    for (let k = 0; k < ORBIT; k++) {
      await page.evaluate(c => window.__strike.lookFrom(c), { at, ...VIEWS.near, az: VIEWS.near.az + (k * 30 * Math.PI) / 180 });
      await shoot(page, `${s}s-orbit${k}`);
    }
    await page.keyboard.press('KeyP');
  }
} catch (e) { report.errors.push(String(e)); code = 1; } finally {
  writeFileSync(join(out, `${label}-report.json`), JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report));
  await browser.close();
}
process.exit(code);
