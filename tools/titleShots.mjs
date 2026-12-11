/**
 * The game's title on the chooser pictured and measured (a video game's first screen, src/ui/table/titleShadow.ts):
 * the look's page served by vite (closed at the end), headless on the GPU with Lübeck Bay open. Into `<out>`:
 *   arrive-NN: the cut-out's arrival on a held clock, from the lamp to its rest (`n` frames);
 *   title:     the chooser after it, the title at rest; the frame times half way through the arrival and after it (the
 *              GPU waited for, a second after a screenshot);
 *   leave-NN:  Geisa pressed, the cut-out leaving behind the light over the trip's first part, on a held clock (`m`
 *              frames, the last past it);
 *   title-off: the chooser opened with the arrival off (`?titleFocus=off`), at rest at once.
 *
 *   node tools/titleShots.mjs <out folder> [W x H] [arrival frames] [leaving frames]
 *
 * @module
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, WEBGPU_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';
import { TITLE_ARRIVE, TITLE_LEAVE } from '../src/ui/table/titleFocus.ts';

const out = process.argv[2], [W, H] = (process.argv[3] ?? '1366x768').split('x').map(Number), n = Number(process.argv[4] ?? 8), m = Number(process.argv[5] ?? 6);
if (!out) throw new Error('titleShots: node tools/titleShots.mjs <out folder> [WxH] [arrival frames] [leaving frames]');
mkdirSync(out, { recursive: true });
/** The trip's time, s: chooser.ts TRIP.s (that file is not loaded here: it pulls in the scene). */
const TRIP_S = 1.5;
const won = stars => ({ won: true, stars, bestKills: 900 });
/** Nine of Geisa's stars: Lübeck Bay open, the Harz locked. */
const OPENED = { version: 1, currency: 690, unlocked: ['hog', 'light', 'viper', 'heavy'], missions: { 'geisa-hold': won([true, true, true]), 'geisa-nw': won([true, true, true]), 'geisa-south': won([true, true, true]) } };
const { server, origin } = await startVite({ port: 5396 });
const browser = await launchBrowser([...AWAKE_FLAGS, WEBGPU_FLAG]);

/** A page on the chooser, `query` added. */
async function open(query) {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => console.error(`titleShots: page error: ${e}`));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) console.error(`titleShots: ${m.text()}`); });
  await page.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('strikedefender.progress.v1', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } }, OPENED);
  await page.goto(`${origin}look/game.html?rung=0${query}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  return page;
}
const shot = async (page, name) => { await page.screenshot({ path: join(out, `${name}.png`) }); console.log(`titleShots: ${name}`); };

try {
  const page = await open('');
  await page.waitForFunction(() => window.__table.titleFrom?.() != null, null, { timeout: 60000 });
  const fromS = await page.evaluate(() => window.__table.titleFrom());
  /** The frame times on `page` now, told as `what`: a second after the last screenshot (its read-back's frame left out). */
  const frames = async what => {
    await page.waitForTimeout(1000);
    const f = await page.evaluate(() => window.__table.frames(240));
    console.log(`titleShots: frames ${what} (${W}x${H}): ${f.cpuMs.toFixed(2)} ms mean, worst ${f.worstMs.toFixed(2)} ms (GPU waited)`);
  };
  /** Shots `name-NN` on the held clock from `t0` to `t1`, `k` evenly. */
  const held = async (name, t0, t1, k) => {
    for (let j = 0; j < k; j++) {
      await page.evaluate(t => window.__table.at(t), t0 + (j / (k - 1)) * (t1 - t0));
      await page.waitForTimeout(250);
      await shot(page, `${name}-${String(j).padStart(2, '0')}`);
    }
  };
  const arriveS = fromS + TITLE_ARRIVE.delayS;
  await held('arrive', arriveS, arriveS + TITLE_ARRIVE.s, n);
  await page.evaluate(t => window.__table.at(t), arriveS + TITLE_ARRIVE.s / 2);
  await frames('during the arrival');
  await page.evaluate(() => window.__table.at(null));
  // (Long enough for the page's first builds behind the frames to be over.)
  await page.waitForTimeout(8000);
  await shot(page, 'title');
  await frames('on the chooser');
  // (Geisa pressed on a held clock: the trip starts at it.)
  const leftS = await page.evaluate(() => window.__table.now());
  await page.evaluate(t => window.__table.at(t), leftS);
  await page.waitForTimeout(200);
  await page.click('[data-chapter="0"]', { force: true });
  await page.waitForTimeout(600);
  // (The leaving takes the trip's first part; one frame past it, the cut-out gone.)
  await held('leave', leftS, leftS + TITLE_LEAVE.share * TRIP_S * (m / (m - 1)), m);
  await page.close();
  const off = await open('&titleFocus=off');
  await off.waitForTimeout(1500);
  await shot(off, 'title-off');
  await off.close();
} finally {
  await browser.close();
  await server.close();
}
