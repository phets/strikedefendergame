/**
 * The game's title on the chooser pictured and measured (a video game's first screen, src/ui/table/titleShadow.ts):
 * the look's page served by vite (closed at the end), headless on the GPU with Lübeck Bay open. Into `<out>`:
 *   pull-NN:   the title's focus pull on a held clock, from out of focus to sharp (`n` frames);
 *   title:     the chooser after the pull, the title sharp; and the frame times half way through the pull and after
 *              it (the GPU waited for);
 *   title-off: the chooser opened with the pull off (`?titleFocus=off`), sharp at once.
 *
 *   node tools/titleShots.mjs <out folder> [W x H] [frames]
 *
 * @module
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, WEBGPU_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';
import { TITLE_PULL } from '../src/ui/table/titleFocus.ts';

const out = process.argv[2], [W, H] = (process.argv[3] ?? '1366x768').split('x').map(Number), n = Number(process.argv[4] ?? 6);
if (!out) throw new Error('titleShots: node tools/titleShots.mjs <out folder> [WxH] [frames]');
mkdirSync(out, { recursive: true });
const won = stars => ({ won: true, stars, bestKills: 900 });
/** Nine of Geisa's stars: Lübeck Bay open, the Harz locked. */
const OPENED = { version: 1, currency: 690, unlocked: ['hog', 'light', 'viper', 'heavy'], missions: { 'geisa-1': won([true, true, true]), 'geisa-2': won([true, true, true]), 'geisa-3': won([true, true, true]) } };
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
  // (The pull's frames on a held clock: from its start to its end, evenly.)
  const spanS = TITLE_PULL.delayS + TITLE_PULL.s;
  for (let k = 0; k < n; k++) {
    await page.evaluate(t => window.__table.at(t), fromS + TITLE_PULL.delayS * (k ? 1 : 0) + (k / (n - 1)) * (spanS - TITLE_PULL.delayS));
    await page.waitForTimeout(250);
    await shot(page, `pull-${String(k).padStart(2, '0')}`);
  }
  // (The frames half way through the pull, on the held clock: the shadow's three blurs mixed; after a second, the
  // screenshot's read-back settled.)
  await page.evaluate(t => window.__table.at(t), fromS + TITLE_PULL.delayS + TITLE_PULL.s / 2);
  await page.waitForTimeout(1000);
  const mid = await page.evaluate(() => window.__table.frames(240));
  console.log(`titleShots: frames during the pull (${W}x${H}): ${mid.cpuMs.toFixed(2)} ms mean, worst ${mid.worstMs.toFixed(2)} ms (GPU waited)`);
  await page.evaluate(() => window.__table.at(null));
  await page.waitForTimeout(4000);
  await shot(page, 'title');
  await page.waitForTimeout(1000);
  const m = await page.evaluate(() => window.__table.frames(240));
  console.log(`titleShots: frames on the chooser (${W}x${H}): ${m.cpuMs.toFixed(2)} ms mean, worst ${m.worstMs.toFixed(2)} ms (GPU waited)`);
  await page.close();
  const off = await open('&titleFocus=off');
  await off.waitForTimeout(1500);
  await shot(off, 'title-off');
  await off.close();
} finally {
  await browser.close();
  await server.close();
}
