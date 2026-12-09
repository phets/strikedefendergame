/**
 * The front mission pictured in the game (a video game; src/rules/front.ts, the build plan's G1 to G5): the look's
 * page served by vite (closed at the end), headless on the GPU, opened on the try-out link `?mission=front-1` and
 * left to play for about 150 s with no call: the two lines at the start; an enemy column off its road, driving to its
 * place in the line; the fight as tanks fire, are hurt and are knocked out, one of ours among them, and its wreck;
 * our first platoon on its road. Each from the opening camera and close up. Each shot's game time and the front's
 * counts and lines are in report.json. The marks of the held ground join these shots with their slice (U2).
 *
 * With `PLAY=shape` it plays the line's reactions instead (the build plan's G6 and G7), with calls a player could
 * make (the heavy battery on a stretch's enemy line, bombs on a column's lead): stretch 1's enemy knocked out and the
 * columns kept off it, so our tanks flow through the gap, stand out as a bulge under fire from beside, and stretch
 * 0's group, cut off, gives up; then on at the fast speed, the stretch furthest back helped, to the mission's end.
 *
 *   node tools/frontShots.mjs <out folder> [query, e.g. rung=4]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2], query = process.argv[3] ?? '';
if (!out) throw new Error('frontShots: node tools/frontShots.mjs <out folder> [query]');
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite();
const browser = await launchBrowser(AWAKE_FLAGS);
const report = { query, shots: [], errors: [] };
let code = 0;
try {
  const [width, height] = (process.env.VIEW ?? '1366x768').split('x').map(Number);
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', e => { report.errors.push(String(e)); console.error(`frontShots: page error: ${e}`); code = 1; });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) { report.errors.push(m.text().slice(0, 400)); console.error(`frontShots: ${m.text().slice(0, 400)}`); } });
  await page.goto(`${origin}look/game.html?mission=front-1${query ? `&${query}` : ''}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30 && !!window.__strike.front(), null, { timeout: 300000 });
  const home = await page.evaluate(() => window.__strike.front());
  /** A shot named `name` once the battle's clock is past `at` s: from the opening camera, or `dist` m over the tank
   * `pick` finds among the front's tanks (the middle stretch's line when it finds none). */
  const shot = async (name, at, pick, dist = 300) => {
    await page.waitForFunction(t => window.__strike.time() >= t, at, { timeout: 240000, polling: 100 });
    const front = await page.evaluate(() => window.__strike.front());
    const tank = pick ? front.tanks.find(pick) : null, mid = home.stretches[2];
    if (pick) await page.evaluate(([x, y, d]) => window.__strike.lookAtPoint(x, y, d), tank ? [tank.x, tank.y, dist] : [(mid.mid.x + mid.ahead.x) / 2, mid.mid.y, dist]);
    else await page.evaluate(([x, y]) => window.__strike.lookAtPoint(x, y, 1500), [(mid.mid.x + mid.ahead.x) / 2, mid.mid.y]);
    await page.waitForTimeout(700);
    await page.screenshot({ path: join(out, `${name}.png`) });
    const row = { name, time: await page.evaluate(() => window.__strike.time()), on: tank?.id ?? null, ours: front.ours, theirs: front.theirs, gaveUp: front.gaveUp, lines: front.stretches.map(q => Math.round(q.line)), flows: front.stretches.map(q => q.flow) };
    report.shots.push(row);
    console.log(`frontShots: ${JSON.stringify(row)}`);
  };
  if (process.env.PLAY === 'shape') {
    const state = () => page.evaluate(() => ({ time: window.__strike.time(), hold: window.__strike.hold(), front: window.__strike.front() }));
    /** The heavy battery called along stretch `k`'s enemy line, where its tanks stand now. */
    const shell = k => page.evaluate(n => {
      const all = window.__strike.front().tanks.filter(t => t.side === 'theirs' && t.hp > 0 && t.stretch === n);
      if (!all.length) return false;
      const ys = all.map(t => t.y), x = all.reduce((sum, t) => sum + t.x, 0) / all.length;
      return window.__strike.strikeLine('heavy', { x, y: Math.min(...ys) - 10 }, { x, y: Math.max(...ys) + 10 });
    }, k);
    /** Plays on until `done(state)` or game time `until`, calling as `help(state)` says every `every` s of game time. */
    const playOn = async (until, every, help, done) => {
      for (let next = 0; ;) {
        const q = await state();
        if (!q.front || done(q) || q.time >= until) return q;
        if (q.time >= next) { next = q.time + every; await help(q); }
        await page.waitForTimeout(150);
      }
    };
    const enemyOn = (q, k) => q.front.tanks.filter(t => t.side === 'theirs' && t.hp > 0 && t.stretch === k).length;
    /** The gap kept open: stretch 1's enemy shelled, a column on its road bombed. */
    const openGap = async q => { if (enemyOn(q, 1)) await shell(1); if (q.front.onRoad) await page.evaluate(() => window.__strike.strikeLead('buff')); };
    await shot('s00-overview', 2);
    await playOn(60, 5, openGap, q => !enemyOn(q, 1) && q.time > 8);
    await shot('s01-gap-open', 0, t => t.id === 'o1-1', 420);
    await playOn(200, 5, openGap, q => q.front.stretches[1].line - q.front.stretches[2].line >= 70);
    await shot('s02-bulge-under-fire', 0, t => t.id === 'o1-2' || t.id === 'o1-1', 330);
    await shot('s03-overview-bulge', 0);
    await playOn(260, 5, openGap, q => q.front.gaveUp > 0);
    await shot('s04-gave-up', 0, t => t.id.startsWith('f0-'), 300);
    await page.waitForTimeout(4000);
    await shot('s05-gave-up-later', 0, t => t.id.startsWith('f0-'), 300);
    await shot('s06-overview-after', 0);
    await page.keyboard.press('BracketRight');
    const far = home.stretches.length;
    const weakest = q => q.front.stretches.map((s, k) => ({ k, line: s.line, n: enemyOn(q, k) })).filter(s => s.n).sort((a, b) => a.line - b.line)[0];
    let mid = false;
    const end = await playOn(900, 12, async q => { const w = weakest(q); if (w) await shell(w.k); if (q.front.onRoad) await page.evaluate(() => window.__strike.strikeLead('buff')); if (!mid && q.time > 240) { mid = true; await shot('s07-overview-mid', 0); } }, q => q.hold <= 0);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: join(out, 's08-end.png') });
    report.end = { time: end.time, hold: end.hold, lines: end.front?.stretches.map(s => Math.round(s.line)) ?? null, gaveUp: end.front?.gaveUp ?? null, stretches: far };
    console.log(`frontShots: end ${JSON.stringify(report.end)}`);
    throw Object.assign(new Error('played'), { isPlayed: true });
  }
  await shot('00-overview', 2);
  await shot('01-lines-close', 4, t => t.id === 'o2-1', 420);
  await shot('02-firing-close', 20, t => t.id === 'o2-1', 260);
  await shot('03-column-joining', 72, t => t.side === 'theirs' && t.isMoving && t.hp > 0, 260);
  await shot('04-overview', 80);
  await shot('05-ours-knocked-out', 90, t => t.side === 'ours' && t.hp <= 0, 220);
  await shot('06-overview', 100);
  await shot('07-our-wreck', 110, t => t.side === 'ours' && t.hp <= 0, 160);
  await shot('08-platoon-on-road', 132, t => t.side === 'ours' && t.isOnRoad, 260);
  await shot('09-overview', 150);
} catch (e) {
  if (!e.isPlayed) throw e;
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
  await server.close();
}
process.exit(code);
