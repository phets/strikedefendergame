/**
 * The front drawn by its units' zones, pictured (in the strike video game; src/ui/frontZones.ts): each front
 * try-out mission served by vite, headless on the GPU, left to play with no call: from its opening camera at about
 * 0:05 and in the fight (1:40), pulled back (the zones against the map: nothing over the sea), close on the shared
 * border; a meeting (front-4) before its line forms (each column's own zones) and after.
 *
 *   node tools/frontZoneShots.mjs <out folder> [missions, e.g. front-1,front-2]
 *
 * @module
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2], missions = (process.argv[3] ?? 'front-1,front-2,front-3,front-4').split(',');
if (!out) throw new Error('frontZoneShots: node tools/frontZoneShots.mjs <out folder> [missions]');
mkdirSync(out, { recursive: true });
const FIGHT = Number(process.env.FIGHT ?? 100);
const { server, origin } = await startVite();
const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG]);
let code = 0;
/** One mission's shots, on a page of its own (the missions play side by side). */
async function shoot(mission) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('pageerror', e => { console.error(`frontZoneShots: ${mission}: page error: ${e}`); code = 1; });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) console.error(`frontZoneShots: ${mission}: ${m.text().slice(0, 400)}`); });
  await page.goto(`${origin}look/game.html?mission=${mission}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30 && !!window.__strike.front(), null, { timeout: 300000 });
  const front = () => page.evaluate(() => window.__strike.front());
  /** A shot named `name` once the battle's clock is past `at` s, looking at `look` ([x, y, dist]) when given. */
  const shot = async (name, at, look) => {
    await page.waitForFunction(t => window.__strike.time() >= t, at, { timeout: 400000, polling: 100 });
    if (look) { await page.evaluate(q => window.__strike.lookAtPoint(q[0], q[1], q[2]), look); await page.waitForTimeout(1000); }
    await page.screenshot({ path: join(out, `${mission}-${name}.png`) });
    const q = await front();
    console.log(`frontZoneShots: ${mission} ${name} at ${(await page.evaluate(() => window.__strike.time())).toFixed(1)} s: ours ${q.ours}, theirs ${q.theirs}, on road ${q.onRoad}${q.isForming ? ', forming' : ''}`);
  };
  /** The middle between one of ours and the nearest of theirs (the shared border there), or null. */
  const borderOf = q => {
    const ours = q.tanks.filter(t => t.side === 'ours' && t.hp > 0 && !t.isOnRoad), theirs = q.tanks.filter(t => t.side === 'theirs' && t.hp > 0);
    let best = null;
    for (const a of ours) for (const b of theirs) { const d = Math.hypot(a.x - b.x, a.y - b.y); if (!best || d < best.d) best = { d, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
    return best;
  };
  await shot('opening', 5);
  if ((await front()).isForming) {
    // (A meeting: each column's own zones on its road, then the line formed.)
    await shot('columns', 40);
    const heads = (await front()).meeting;
    if (heads) await shot('columns-close', 0, [(heads.ours.x + heads.theirs.x) / 2, (heads.ours.y + heads.theirs.y) / 2, 1500]);
    await page.waitForFunction(() => !window.__strike.front().isForming || window.__strike.time() >= 200, null, { timeout: 400000, polling: 100 });
    const formed = await page.evaluate(() => window.__strike.time()), q = await front();
    await shot('formed', formed + 12, [q.mid.x, q.mid.y, 1900]);
  } else {
    await shot('fight', FIGHT);
    const q = await front(), border = borderOf(q);
    await shot('pulled-back', 0, [q.mid.x, q.mid.y, Number(process.env.FAR ?? 3600)]);
    if (border) await shot('close', 0, [border.x, border.y, 480]);
  }
  await page.close();
}
try {
  await Promise.all(missions.map(shoot));
} finally {
  await browser.close();
  await server.close();
}
process.exit(code);
