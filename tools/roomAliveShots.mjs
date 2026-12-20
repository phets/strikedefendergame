/**
 * The ops room alive checked (in the strike video game; `?room=ops&live=1`, src/ui/room/roomAlive.ts), headless on the
 * GPU against a running dev server (tools/roomLive.mjs): the gallery's shot at 1920 x 1080, close crops of the
 * projector's beam and the see-through map's lamps at a few held times (the dust's drift, the lamps' pulse), the shot
 * at a faltering of the tube (its time from src/ui/room/aliveTimes.ts), the frame time (`?timing`), the readout's line,
 * and a short clip of the room running (webm). Run under the heavy queue:
 *
 *   node --experimental-strip-types tools/roomAliveShots.mjs <out folder> [origin, default http://localhost:5199/]
 *
 * @module
 */
import { mkdirSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, WEBGPU_FLAG, launchBrowser } from './lib/lookPage.mjs';
import { flickerAt } from '../src/ui/room/aliveTimes.ts';

const out = process.argv[2], origin = process.argv[3] ?? 'http://localhost:5199/';
if (!out) throw new Error('roomAliveShots: node --experimental-strip-types tools/roomAliveShots.mjs <out folder> [origin]');
mkdirSync(out, { recursive: true });
const VIEW = { width: 1920, height: 1080 };
/** The close crops: the beam over the screen, the map's lamps, the clock, the recon TV, the table's phone panel. */
const CROP = { beam: { x: 0, y: 0, width: 960, height: 640 }, lamps: { x: 1040, y: 260, width: 300, height: 300 }, clock: { x: 300, y: 0, width: 200, height: 110 },
  tv: { x: 560, y: 440, width: 200, height: 200 }, panel: { x: 1100, y: 700, width: 400, height: 380 } };
const browser = await launchBrowser([...AWAKE_FLAGS, WEBGPU_FLAG]);
const errors = [], report = { errors };

/** The time the tube's light is at its lowest in its first faltering, s. */
function flickerTime() {
  let t = 0;
  while (t < 2000 && flickerAt(t) === 1) t += 0.005;
  if (t >= 2000) return null;
  let low = t;
  for (let u = t; u < t + 1; u += 0.002) if (flickerAt(u) < flickerAt(low)) low = u;
  return low;
}

/** The gallery at rest, live, in `context`, ready and settled. */
async function open(context) {
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
  page.on('console', m => { if (m.text().startsWith('ops room alive')) (report.alive ??= []).push(m.text()); if (m.type() === 'warning') (report.warnings ??= []).push(m.text().slice(0, 400)); if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  await page.goto(`${origin}look/game.html?opening=off&room=ops&live=1&timing`, { waitUntil: 'commit', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready && window.__table?.view === 'table', null, { timeout: 240000 });
  await page.waitForTimeout(4000);
  return page;
}

/** The page held at time `t`, s, then shot (whole, and the crops). */
async function heldShots(page, t, name) {
  await page.evaluate(s => window.__table.at(s), t);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, `alive-${name}.png`) });
  for (const [crop, clip] of Object.entries(CROP)) await page.screenshot({ path: join(out, `alive-${name}-${crop}.png`), clip });
}

try {
  const context = await browser.newContext({ viewport: VIEW, recordVideo: { dir: out, size: { width: 1280, height: 720 } } });
  const page = await open(context);
  report.times = await page.evaluate(() => window.__table.frames(240));
  await page.keyboard.press('Backquote'); await page.waitForTimeout(1500);
  report.readout = await page.evaluate(() => document.querySelector('.ops-live-readout')?.textContent ?? null);
  await page.keyboard.press('Backquote');
  // (The room running on its own a while: the clip's matter.)
  await page.waitForTimeout(8000);
  // (105.05: the TV's roll into its next picture, aliveTimes.ts TV.)
  for (const t of [100, 101.2, 102.4, 105.05]) await heldShots(page, t, `t${t}`);
  const dip = flickerTime();
  report.flickerS = dip;
  if (dip !== null) { await heldShots(page, dip, 'flicker'); await heldShots(page, dip + 2, 'flicker-after'); }
  await page.evaluate(() => window.__table.at(null));
  const video = page.video();
  await context.close();
  if (video) { const p = await video.path(); renameSync(p, join(out, 'alive-clip.webm')); }
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
}
console.log(JSON.stringify(report, null, 1), readdirSync(out).length);
