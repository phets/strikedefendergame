/**
 * ULSTER's river pictured in the game (in the strike video game; the owner, 2026-12-20, after playing mission 2: "blue
 * units reach the center of Geisa and cross the river"): the look's page served by vite (closed at the end), headless
 * on the GPU, `?mission=geisa-nw` played at four times the speed by a stand-in that knocks out the enemy's vehicles
 * still on their roads every 10 s of game time and calls the HOG on a column's lead when it can, so our line pushes
 * to its banks and our platoons are sent to the far stretches. Shots, once the clock passes each time (or the battle
 * ends): over the tank of ours nearest the river on stretches 1-3, the Ulster south of Geisa's houses (where the owner saw one of ours in the water) and Geisa's west edge
 * (where our platoons now leave the L1026), close and wide, and the whole front. report.json lists each shot's time,
 * the lines, and every tank of either side standing in the river's water away from a bridge (none is the rule:
 * tests/ulsterRiver.test.ts).
 *
 *   node tools/ulsterRiverShots.mjs <out folder> [query]
 *
 * @module
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2], query = process.argv[3] ?? '';
if (!out) throw new Error('ulsterRiverShots: node tools/ulsterRiverShots.mjs <out folder> [query]');
mkdirSync(out, { recursive: true });

const AREA = 'areas/pointalpha-1985';
const rivers = JSON.parse(readFileSync(`${AREA}/water.json`, 'utf8')).lines.filter(l => l.kind === 'river');
const bridges = JSON.parse(readFileSync(`${AREA}/network.json`, 'utf8')).roads.filter(r => r.bridge).map(r => r.pts);
/** Whether (x, y) is in a river's water, more than 30 m from every bridge. */
function isInWater(x, y) {
  if (bridges.some(pts => pts.some(p => Math.hypot(p[0] - x, p[1] - y) < 30))) return false;
  for (const r of rivers) for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1], b = r.pts[i], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    if (Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y) < r.width / 2) return true;
  }
  return false;
}

/** The places shot, each `[name, x, y, dist]`. */
const VIEWS = [['south-of-geisa-close', 860, -3960, 650], ['south-of-geisa-wide', 760, -3900, 1300], ['west-edge', 300, -3880, 700]];

const { server, origin } = await startVite();
const browser = await launchBrowser(AWAKE_FLAGS);
const report = { query, shots: [], wet: [], errors: [] };
let code = 0;
try {
  const [width, height] = (process.env.VIEW ?? '1366x768').split('x').map(Number);
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', e => { report.errors.push(String(e)); console.error(`ulsterRiverShots: page error: ${e}`); code = 1; });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) report.errors.push(m.text().slice(0, 400)); });
  await page.goto(`${origin}look/game.html?mission=geisa-nw${query ? `&${query}` : ''}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30 && !!window.__strike.front(), null, { timeout: 300000 });
  await page.evaluate(() => window.__strike.setSpeed(4));
  const state = () => page.evaluate(() => ({ time: window.__strike.time(), front: window.__strike.front() }));
  /** Every tank in the water now, noted once by id. */
  const seen = new Set();
  const noteWet = q => { for (const t of q.front?.tanks ?? []) if (t.hp > 0 && isInWater(t.x, t.y) && !seen.has(t.id)) { seen.add(t.id); report.wet.push({ id: t.id, side: t.side, time: q.time, x: Math.round(t.x), y: Math.round(t.y) }); } };
  /** Plays on to game time `until` (or a stopped clock): every 10 s the vehicles on their roads knocked out, the HOG on a column's lead. */
  const playTo = async until => {
    for (let next = 0, last = -1, still = 0; ;) {
      const q = await state();
      if (!q.front || q.time >= until) return q;
      noteWet(q);
      if (q.time === last) { if (++still > 60) return q; } else { still = 0; last = q.time; }
      if (q.time >= next) { next = q.time + 10; await page.evaluate(() => { window.__strike.hurtVehicles(new Array(12).fill(0)); if (window.__strike.front().onRoad > 0) window.__strike.strikeLead('hog'); }); }
      await page.waitForTimeout(100);
    }
  };
  /** The views shot, named with `tag`. */
  const shoot = async tag => {
    await page.evaluate(() => window.__strike.setSpeed(0));
    for (const [name, x, y, dist] of VIEWS) {
      await page.evaluate(([px, py, d]) => window.__strike.lookAtPoint(px, py, d), [x, y, dist]);
      await page.waitForTimeout(900);
      await page.screenshot({ path: join(out, `${tag}-${name}.png`) });
    }
    // (And over the tank of ours on stretches 1-3 nearest the river's east, its bank.)
    const near = (await state()).front?.tanks.filter(t => t.side === 'ours' && t.hp > 0 && !t.isOnRoad && t.stretch >= 1 && t.stretch <= 3).sort((a, b) => b.x - a.x)[0];
    if (near) {
      await page.evaluate(([px, py]) => window.__strike.lookAtPoint(px, py, 420), [near.x + 60, near.y]);
      await page.waitForTimeout(900);
      await page.screenshot({ path: join(out, `${tag}-bank.png`) });
    }
    const q = await state();
    report.shots.push({ tag, time: q.time, lines: q.front?.stretches.map(s => Math.round(s.line)) ?? [], ours: q.front?.ours, theirs: q.front?.theirs });
    console.log(`ulsterRiverShots: ${JSON.stringify(report.shots.at(-1))}`);
    await page.evaluate(() => window.__strike.setSpeed(4));
  };
  await playTo(300);
  await shoot('a');
  await playTo(370);
  await shoot('b');
} catch (e) {
  report.errors.push(String(e?.stack ?? e));
  console.error(e);
  code = 1;
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
  console.log(`ulsterRiverShots: in the water: ${JSON.stringify(report.wet)}`);
  await browser.close();
  await server.close();
}
process.exit(code);
