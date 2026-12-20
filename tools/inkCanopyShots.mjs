/**
 * The projector's ink on treetops and roofs pictured (in the strike video game; the owner, 2026-12-14: the ink must
 * "fall on treetops and roofs at full strength, like a real projector, instead of fading out under them";
 * src/render/marks/markNode.ts). Served by vite, headless on the GPU, at 1600 x 900; a mission a run, played to 50 s
 * at x4 and paused, the play camera's heading:
 *
 * - `geisa-south`: each stretch of our line from 450 m (`line-s<k>`), the woods' spot (tools/aimShots.mjs WOODS) with
 *   the LIGHT's aim hovered over the closed wood beside it (IN_WOOD_PX) from 650 and 260 m (`aim-woods-<cam>`) and the HOG's strafe drawn
 *   from the field into the wood (`hog-woods`), across the south bridge's deck from 160 m (`deck-hog`) and across the
 *   roofs of the twelve houses nearest our line's second stretch from 300 m (`roofs-hog`) and across the biggest
 *   building of the 300 nearest it (a church or a big barn) from 220 m (`tall-roof-hog`, and `tall-roof-bare` without it);
 * - `geisa-hold`: the south bridge's deck (src/render/bridges) under the front's ink from 700, 250 and 90 m, from
 *   tools/riverShots.mjs's heading (`south-bridge-<cam>`), and the HOG's strafe across it from 160 m
 *   (`south-bridge-hog`);
 * - `geisa-nw`: the bridge to take (ULSTER's north bridge over the Ulster, now its objective's outline, src/ui/objectiveInk.ts) from 700 and
 *   350 m and low from 420 m (`bridge-<cam>`);
 * - `geisa-town`: each stretch of our line through the town from 400 m (`town-s<k>`) and the HOG's strafe drawn across
 *   the line's middle (`town-hog`) and across the roofs of the twelve houses nearest it from 300 m (`town-roofs`, and
 *   `town-roofs-bare` without it).
 *
 *   node tools/inkCanopyShots.mjs <out folder> <mission>
 *
 * Writes `<out>/<mission>-<shot>.png`.
 *
 * @module
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, launchBrowser, seedSave, startVite, wonSave } from './lib/lookPage.mjs';

const [out, mission] = process.argv.slice(2);
if (!out || !['geisa-hold', 'geisa-south', 'geisa-nw', 'geisa-town'].includes(mission ?? '')) throw new Error('inkCanopyShots: node tools/inkCanopyShots.mjs <out folder> <geisa-hold|geisa-south|geisa-nw|geisa-town>');
const VW = 1600, VH = 900;
/** The woods' spot on geisa-south (tools/aimShots.mjs WOODS's camera point). */
const WOODS = { x: 96.97, y: -3448.53 };
/** A screen point (px at VW x VH) inside the closed wood, seen from 450 m over WOODS at the play camera's heading
 * (the LIGHT's aim laid on its canopy). */
const IN_WOOD_PX = { x: 1150, y: 650 };
/** The south bridge over the Ulster (tools/riverShots.mjs `south`), in BORDER's front. */
const SOUTH_BRIDGE = { x: 614, y: -5392 };
/** The heading the south bridge is seen from (tools/riverShots.mjs's), rad from north. */
const BRIDGE_AZ = -0.9;
/** ULSTER's bridge to take: its crossing's middle (src/missions/geisa/m2.json `front.crossings[0]`). */
const BRIDGE = { x: 867, y: -3812 };
/** The HOG's strafe's half length, m. */
const HOG_HALF_M = 70;
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite({ hmr: false });
const browser = await launchBrowser(AWAKE_FLAGS);
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on('pageerror', e => { console.error(`inkCanopyShots: ${String(e).slice(0, 300)}`); code = 1; });
  await seedSave(page, wonSave(['geisa-hold', 'geisa-nw', 'geisa-south', 'geisa-town']));
  await page.goto(`${origin}look/game.html?table`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  await page.waitForFunction(() => window.__table.view === 'table', null, { timeout: 180000 });
  await page.waitForFunction(() => window.__tableLaidAt !== undefined, null, { timeout: 300000, polling: 250 });
  await page.click(`[data-mission="${mission}"]`, { force: true });
  await page.waitForTimeout(1500);
  await page.click(`[data-start="${mission}"]`);
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
  await page.evaluate(() => window.__strike.setSpeed(4));
  await page.waitForFunction(() => window.__strike.time() > 50, null, { timeout: 420000, polling: 500 });
  await page.evaluate(() => { window.__strike.setSpeed(0); window.__strike.setMoney(1250); window.__strike.stageFleet(['light', 'heavy', 'hog']); });
  const wait = ms => page.waitForTimeout(ms);
  const away = () => page.mouse.move(VW - 4, 4, { steps: 4 });
  const playCam = await page.evaluate(() => window.__strike.cameraNow());
  const look = async (at, dist, el, az) => {
    await away();
    await page.evaluate(([x, y, d, e, a, c]) => window.__strike.lookFrom({ at: { x, y }, az: a ?? c.az, el: e ?? c.el, dist: d }), [at.x, at.y, dist, el ?? null, az ?? null, playCam]);
    await wait(1500);
  };
  /** The ground under screen point `at` (px): Newton steps on screenOf from the camera's middle. */
  const groundUnder = at => page.evaluate(([sx, sy]) => {
    let { x, y } = window.__strike.cameraNow().at;
    for (let k = 0; k < 30; k++) {
      const s = window.__strike.screenOf(x, y), sx1 = window.__strike.screenOf(x + 1, y), sy1 = window.__strike.screenOf(x, y + 1);
      if (!s || !sx1 || !sy1) break;
      const a = sx1.x - s.x, b = sy1.x - s.x, c = sx1.y - s.y, d = sy1.y - s.y, det = a * d - b * c, ex = sx - s.x, ey = sy - s.y;
      if (Math.hypot(ex, ey) < 0.05 || Math.abs(det) < 1e-9) break;
      x += (d * ex - b * ey) / det; y += (a * ey - c * ex) / det;
    }
    return { x, y };
  }, [at.x, at.y]);
  const screenOf = at => page.evaluate(([x, y]) => window.__strike.screenOf(x, y), [at.x, at.y]);
  const shot = async name => { await page.screenshot({ path: join(out, `${mission}-${name}.png`) }); console.log(`inkCanopyShots: ${mission}-${name}`); };
  /** The HOG's strafe drawn across `at`, west to east, shot while held, then dropped. */
  const hog = async (at, name) => {
    await page.evaluate(() => window.__strike.pickType('hog')); await wait(400);
    const a = await screenOf({ x: at.x - HOG_HALF_M, y: at.y }), b = await screenOf({ x: at.x + HOG_HALF_M, y: at.y });
    await page.mouse.move(a.x, a.y, { steps: 4 }); await wait(400);
    await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 20 }); await wait(1100);
    await shot(name);
    await page.keyboard.press('Escape'); await wait(200);
    await away(); await page.mouse.up(); await wait(600);
  };
  const stretches = (await page.evaluate(() => window.__strike.front()))?.stretches ?? [];
  if (mission === 'geisa-south') {
    for (const [k, s] of stretches.entries()) { await look(s.mid, 450); await shot(`line-s${k}`); }
    await look(WOODS, 450);
    const IN_WOOD = await groundUnder(IN_WOOD_PX);
    for (const [cam, dist] of [['mid', 650], ['close', 260]]) {
      await look(IN_WOOD, dist);
      const at = await screenOf(IN_WOOD);
      await page.evaluate(() => window.__strike.pickType('light')); await wait(400);
      await page.mouse.move(at.x, at.y, { steps: 6 }); await wait(1100);
      await shot(`aim-woods-${cam}`);
      await away();
    }
    await look(WOODS, 450);
    await hog(WOODS, 'hog-woods');
    // (The HOG's strafe across the south bridge's deck, and across the roofs of the twelve houses nearest our line's
    // second stretch.)
    await look(SOUTH_BRIDGE, 160, 0.45, BRIDGE_AZ); await hog(SOUTH_BRIDGE, 'deck-hog');
    const near = stretches[1]?.mid, houses = near ? await page.evaluate(([x, y]) => window.__strike.buildingsNear(x, y, 12), [near.x, near.y]) : [];
    if (houses.length) {
      const roofs = { x: houses.reduce((t, h) => t + h.x, 0) / houses.length, y: houses.reduce((t, h) => t + h.y, 0) / houses.length };
      await look(roofs, 300); await hog(roofs, 'roofs-hog');
    }
    // (A tall roof: the biggest of the 300 buildings nearest our line's second stretch, a church or a big barn, its
    // strafe from 220 m.)
    const many = near ? await page.evaluate(([x, y]) => window.__strike.buildingsNear(x, y, 300), [near.x, near.y]) : [];
    const big = many.reduce((m, h) => (!m || h.reach > m.reach ? h : m), null);
    if (big) {
      await look(big, 220); await shot('tall-roof-bare');
      // (The lone crown west of it, by the smoke: where it stands, for finding its tree.)
      console.log(`inkCanopyShots: crown by the smoke at ${JSON.stringify(await groundUnder({ x: 388, y: 281 }))}`);
      await hog(big, 'tall-roof-hog');
    }
  } else if (mission === 'geisa-hold') {
    for (const [cam, dist, el] of [['play', 700, 0.8], ['mid', 250, 0.55], ['close', 90, 0.32]]) { await look(SOUTH_BRIDGE, dist, el, BRIDGE_AZ); await shot(`south-bridge-${cam}`); }
    // (The HOG's strafe across the deck, the ink on a model standing over the land.)
    await look(SOUTH_BRIDGE, 160, 0.45, BRIDGE_AZ); await hog(SOUTH_BRIDGE, 'south-bridge-hog');
  } else if (mission === 'geisa-nw') {
    for (const [cam, dist, el] of [['far', 700], ['mid', 350], ['low', 420, 0.3]]) { await look(BRIDGE, dist, el); await shot(`bridge-${cam}`); }
  } else {
    for (const [k, s] of stretches.entries()) { await look(s.mid, 400); await shot(`town-s${k}`); }
    const middle = stretches[Math.floor(stretches.length / 2)]?.mid;
    if (middle) { await look(middle, 400); await hog(middle, 'town-hog'); }
    // (Across the roofs: the strafe over the middle of the twelve houses nearest the line's middle, from 300 m.)
    const houses = middle ? await page.evaluate(([x, y]) => window.__strike.buildingsNear(x, y, 12), [middle.x, middle.y]) : [];
    if (houses.length) {
      const roofs = { x: houses.reduce((t, h) => t + h.x, 0) / houses.length, y: houses.reduce((t, h) => t + h.y, 0) / houses.length };
      await look(roofs, 300); await shot('town-roofs-bare'); await hog(roofs, 'town-roofs');
    }
  }
} catch (e) { console.error(`inkCanopyShots: ${e?.stack ?? e}`); code = 1; }
finally {
  await browser.close();
  await server.close();
}
process.exit(code);
