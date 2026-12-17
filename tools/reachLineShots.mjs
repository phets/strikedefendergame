/**
 * The air defence's reach pictured (in the strike video game; the owner's ask of 2026-12-17: the AAA's reach a yellow
 * line and the SAM's a purple one, thrown by the projector, and the AAA's fire subtle): the look's one file on a
 * mission (geisa-hold with ?swap=sa9 by default, so an SA-9 runs with the Shilkas), headless on the GPU. Run on at x4
 * until a Shilka and an SA-9 are on the map, then the camera over each (the clock running: the pause greys the picture), wide and close; then a Shilka's fire
 * as a short frame sequence, the clock running.
 *
 *   node tools/reachLineShots.mjs <look file> <out folder> [WxH, 1366x768] [query, mission=geisa-hold&swap=sa9]
 *
 * Run it through the heavy queue. Look at every frame: geisa-hold's wide frames may show the enemy's reserve park.
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, launchBrowser, lookFileUrl } from './lib/lookPage.mjs';

const [file, out, size = '1366x768', query = 'mission=geisa-hold&swap=sa9'] = process.argv.slice(2);
if (!file || !out) throw new Error('reachLineShots: node tools/reachLineShots.mjs <look file> <out folder> [WxH] [query]');
mkdirSync(out, { recursive: true });
const [W, H] = size.split('x').map(Number);
/** The camera's distances, m: wide and close; the fire's sequence: its distance, frames and the time between, ms. */
const WIDE = 1900, CLOSE = 750, FIRE = { dist: 420, frames: 16, every: 500 };
/** The game time the shots wait for at least, s (the battle under way: the same moment on every build), and at most. */
const EARLIEST = 120, LATEST = 400;
const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG]);
const report = { shots: [], errors: [], places: {} };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => { report.errors.push(String(e)); code = 1; });
  await page.goto(lookFileUrl(file, query), { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 180000 });
  /** Each air defence type's first running unit's place (the hook's aaPlaces; an older build: the first one only). */
  const places = () => page.evaluate(() => {
    const s = window.__strike;
    if (s.aaPlaces) return Object.fromEntries(s.aaPlaces().reverse().map(p => [p.type, { x: p.x, y: p.y }]));
    const p = s.leadIn(0, true);
    return p ? { first: p } : {};
  });
  await page.evaluate(() => window.__strike.setSpeed(4));
  let found = {};
  for (let k = 0; k < 400; k++) {
    found = await places();
    const t = await page.evaluate(() => window.__strike.time());
    if (t >= LATEST || (t >= EARLIEST && ((found.zsu234 && found.sa9) || found.first))) break;
    await page.waitForTimeout(500);
  }
  await page.evaluate(() => window.__strike.setSpeed(1));
  await page.waitForTimeout(2500);
  found = await places();
  report.places = found;
  report.time = await page.evaluate(() => window.__strike.time());
  const shoot = async name => { await page.mouse.move(W - 4, 4); await page.waitForTimeout(700); await page.screenshot({ path: join(out, `${name}.png`) }); report.shots.push(name); };
  for (const [type, p] of Object.entries(found)) {
    for (const [label, d] of [['wide', WIDE], ['close', CLOSE]]) {
      await page.evaluate(([x, y, dist]) => window.__strike.lookAtPoint(x, y, dist), [p.x, p.y, d]);
      await shoot(`${type}-${label}`);
    }
  }
  const gun = found.zsu234 ?? found.first;
  if (gun) {
    for (let k = 0; k < FIRE.frames; k++) {
      // (Followed: it drives on.)
      await page.evaluate(([dist]) => { const s = window.__strike, p = s.aaPlaces?.().find(q => q.type === 'zsu234') ?? s.leadIn(0, true); if (p) s.lookAtPoint(p.x, p.y, dist); }, [FIRE.dist]);
      await page.waitForTimeout(FIRE.every);
      await page.screenshot({ path: join(out, `fire-${String(k).padStart(2, '0')}.png`) });
      report.shots.push(`fire-${k}`);
    }
  }
} catch (e) { report.errors.push(String(e)); code = 1; } finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report).slice(0, 600));
  await browser.close();
}
process.exit(code);
