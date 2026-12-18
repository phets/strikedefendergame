/**
 * The operations room's turned map table pictured (in the strike video game; `?room=ops`, src/ui/table/mapTurn.ts, the
 * owner's of 2026-12-18: the table a quarter turn clockwise, its map with it): the look's game page served by Vite,
 * headless on the GPU, a new game opened on the chapter's table with the opening off, at 1920 x 1080: the gallery at
 * rest (`rest.png`), the table from straight above, the room's north up (`top-room-north.png`: the turn seen) and the
 * map's north up (`top-map-north.png`: its four missions read as written); then, on a fresh page, mission <id> picked,
 * its world laid in, and the dive with the table's time held, a frame every 100 ms (`dive/`), `dive-start.png`,
 * `dive-middle.png` and `dive-landing.png` its first, middle and last (no battle frame after the hand-over). The errors
 * and the cameras in report.json. Run under the heavy queue:
 *
 *   node tools/opsTableTurnShots.mjs <out folder> [mission, geisa-hold]
 *
 * @module
 */
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, WEBGPU_FLAG, launchBrowser, seedSave, startVite, wonSave } from './lib/lookPage.mjs';

const out = process.argv[2], id = process.argv[3] ?? 'geisa-hold';
if (!out) throw new Error('opsTableTurnShots: node tools/opsTableTurnShots.mjs <out folder> [mission]');
mkdirSync(join(out, 'dive'), { recursive: true });
/** The map's middle and level in the room (zargesLayout(0, -0.42) on the table at 0.9 m: the open lid's map), m. */
const MAP = { x: 0, y: 0.9 + 1.0725, z: -0.42 };
/** The straight-down camera's height over the map, m, and its field, deg. */
const ABOVE = { up: 4.2, fov: 42 };
const { server, origin } = await startVite({ port: 5437, hmr: false });
const browser = await launchBrowser([...AWAKE_FLAGS, WEBGPU_FLAG]);
const errors = [], report = { errors };
/** A page of the ops room's table, the opening off, a new game; ready on the table. */
const opened = async () => {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  await seedSave(page, wonSave([], { currency: 1000, unlocked: ['hog', 'light'] }));
  await page.goto(`${origin}look/game.html?opening=off&room=ops`, { waitUntil: 'commit', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready && window.__table?.view === 'table', null, { timeout: 240000 });
  await page.waitForTimeout(4500);
  await page.mouse.move(5, 5);
  await page.waitForTimeout(500);
  return page;
};
try {
  const page = await opened();
  await page.screenshot({ path: join(out, 'rest.png') });
  // (Straight down: a hair to the south (the room's north up) or to the west (the map's north, the room's east, up).)
  for (const [name, dx, dz] of [['top-room-north', 0, 0.002], ['top-map-north', -0.002, 0]]) {
    await page.evaluate(([p, l, f]) => window.__table.lookFrom(p, l, f), [[MAP.x + dx, MAP.y + ABOVE.up, MAP.z + dz], [MAP.x, MAP.y, MAP.z], ABOVE.fov]);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(out, `${name}.png`) });
  }
  await page.close();
  // The dive from the gallery, on a fresh page (the camera at rest where the game puts it).
  const dive = await opened();
  await dive.evaluate(m => window.__table.pick(m), id);
  await dive.waitForFunction(() => window.__table.lamp === 'lit', null, { timeout: 300000, polling: 500 });
  await dive.waitForFunction(() => !window.__table.model || window.__table.model().shown, null, { timeout: 120000, polling: 200 });
  await dive.waitForTimeout(2000);
  await dive.mouse.move(5, 5);
  const t = await dive.evaluate(() => { const t = 1000; window.__table.at(t); return t; });
  await dive.evaluate(() => window.__table.frames(2));
  void dive.evaluate(m => { window.__table.start(m); return true; }, id).catch(() => {});
  report.steps = [];
  for (let k = 0; k <= 18; k++) {
    await dive.evaluate(at => window.__table.at(at), t + k * 0.1);
    await dive.evaluate(() => window.__table.frames(4));
    const name = `dive-${String(k).padStart(2, '0')}.png`;
    await dive.screenshot({ path: join(out, 'dive', name) });
    report.steps.push({ at: +(k * 0.1).toFixed(1), name, camera: await dive.evaluate(() => window.__table.camera()) });
  }
  copyFileSync(join(out, 'dive', 'dive-00.png'), join(out, 'dive-start.png'));
  copyFileSync(join(out, 'dive', 'dive-09.png'), join(out, 'dive-middle.png'));
  copyFileSync(join(out, 'dive', 'dive-18.png'), join(out, 'dive-landing.png'));
} catch (e) {
  errors.push(String(e).slice(0, 300));
  process.exitCode = 1;
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
  await server.close();
}
process.exit(process.exitCode ?? 0);
