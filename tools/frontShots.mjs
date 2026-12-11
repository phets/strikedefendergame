/**
 * The front mission pictured in the game (a video game; src/rules/front.ts, the build plan's G1 to G5): the look's
 * page served by vite (closed at the end), headless on the GPU, opened on the try-out link `?mission=front-1` and
 * left to play for about 150 s with no call: the two lines at the start; an enemy column off its road, driving to its
 * place in the line; the fight as tanks fire, are hurt and are knocked out, one of ours among them, and its wreck;
 * our first platoon on its road. Each from the opening camera and close up. Each shot's game time and the front's
 * counts and lines are in report.json. With them, each side's zones round its units
 * (src/ui/frontZones.ts); BACK=1 also calls a battery on our own line of stretch 3 after the first close shot, so
 * that stretch has fewer of ours and is pushed back.
 *
 * With `PLAY=shape` it plays the line's reactions instead (the build plan's G6 and G7), with calls a player could
 * make (the heavy battery on a stretch's enemy line, bombs on a column's lead): stretch 1's enemy knocked out and the
 * columns kept off it, so our tanks flow through the gap, stand out as a bulge under fire from beside, and stretch
 * 0's group, cut off, gives up if it still stands (about 3 minutes of battle; the end is the rules' tests').
 *
 * With `MISSION=<id>` it opens that front mission instead of front-1 (its middle stretch the one looked at); with
 * `PLAY=walk` it plays any front mission for three minutes as a player would look at it (the build plan 2's
 * try-outs): the lines at the start, our platoon and the enemy's column on their roads and leaving them, the fight
 * close up and from above, the HOG called on a column's lead now and then. With `PLAY=acts` it plays a mission in
 * acts (front-3) likewise: the pincer's arrows, the act's change and our reserve, the counter-attack column.
 * With `PLAY=crossing` it plays a crossing (front-crossing) at four times the speed: the bridge stretch shelled
 * until a stretch of ours stands across, our tanks over the bridge, the counter-attack's columns, the foothold widening.
 * With `PLAY=streets` it plays front-river's town at four times the speed: our tanks in the west quarter's streets
 * close up, the heavy battery on the houses beside one of them and the street after.
 * With `PLAY=meet` it plays a meeting (front-4) for three minutes: both columns on their roads with no line and no
 * mark, the heads closing, the line as it forms and the marks with it, both columns fanning out, the fight after.
 *
 *   node tools/frontShots.mjs <out folder> [query, e.g. rung=4]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2], query = process.argv[3] ?? '', MISSION = process.env.MISSION ?? 'front-1';
if (!out) throw new Error('frontShots: node tools/frontShots.mjs <out folder> [query]');
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite();
const browser = await launchBrowser(AWAKE_FLAGS);
const report = { query, shots: [], errors: [] };
/** A tank of ours that gave up (the white cloth over one of OUR tanks): a give-up shot centres on it when there is one. */
const OURS_GAVE_UP = t => t.side === 'ours' && t.gaveUp;
let code = 0;
try {
  const [width, height] = (process.env.VIEW ?? '1366x768').split('x').map(Number);
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', e => { report.errors.push(String(e)); console.error(`frontShots: page error: ${e}`); code = 1; });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) { report.errors.push(m.text().slice(0, 400)); console.error(`frontShots: ${m.text().slice(0, 400)}`); } });
  await page.goto(`${origin}look/game.html?mission=${MISSION}${query ? `&${query}` : ''}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30 && !!window.__strike.front(), null, { timeout: 300000 });
  const home = await page.evaluate(() => window.__strike.front());
  /** A shot named `name` once the battle's clock is past `at` s: from the opening camera, or `dist` m over the tank
   * `pick` finds among the front's tanks (the middle stretch's line when it finds none); `pick` may be a list, tried
   * in order. Its report row names the tank, its side, and the give-ups so far by side. */
  const shot = async (name, at, pick, dist = 300) => {
    await page.waitForFunction(t => window.__strike.time() >= t, at, { timeout: 240000, polling: 100 });
    const front = await page.evaluate(() => window.__strike.front());
    const tank = [pick ?? []].flat().reduce((found, by) => found ?? front.tanks.find(by), undefined) ?? null, mid = home.stretches[Math.floor(home.stretches.length / 2)] ?? { mid: home.mid };
    if (pick) await page.evaluate(([x, y, d]) => window.__strike.lookAtPoint(x, y, d), tank ? [tank.x, tank.y, dist] : [(mid.mid.x + (mid.ahead ?? mid.mid).x) / 2, mid.mid.y, dist]);
    else await page.evaluate(([x, y]) => window.__strike.lookAtPoint(x, y, 1500), [(mid.mid.x + (mid.ahead ?? mid.mid).x) / 2, mid.mid.y]);
    await page.waitForTimeout(700);
    await page.screenshot({ path: join(out, `${name}.png`) });
    const row = { name, time: await page.evaluate(() => window.__strike.time()), on: tank?.id ?? null, side: tank?.side ?? null, ours: front.ours, theirs: front.theirs, gaveUp: front.gaveUp, gaveUpBy: front.gaveUpBy, lines: front.stretches.map(q => Math.round(q.line)), flows: front.stretches.map(q => q.flow) };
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
    await playOn(180, 5, openGap, q => q.front.gaveUp > 0);
    await shot('s04-gave-up', 0, [OURS_GAVE_UP, t => t.gaveUp, t => t.id.startsWith('f0-')], 300);
    await shot('s06-overview-after', 0);
    throw Object.assign(new Error('played'), { isPlayed: true });
  }
  if (process.env.PLAY === 'crossing') {
    // (A crossing, front-crossing, at four times the speed: the heavy battery called on the bridge stretch's enemy
    // until a stretch of ours stands across; our tanks over the bridge; the foothold widening to a stretch without
    // one; the counter-attack's columns on the east roads. Every wait also ends when the clock stops: a won or lost
    // battle never hangs it.)
    await page.evaluate(() => window.__strike.setSpeed(4));
    const state = () => page.evaluate(() => ({ time: window.__strike.time(), front: window.__strike.front() }));
    const shell = k => page.evaluate(n => {
      const all = window.__strike.front().tanks.filter(t => t.side === 'theirs' && t.hp > 0 && t.stretch === n && !t.isOnRoad);
      if (!all.length) return false;
      const xs = all.map(t => t.x), y = all.reduce((sum, t) => sum + t.y, 0) / all.length;
      return window.__strike.strikeLine('heavy', { x: Math.min(...xs) - 10, y }, { x: Math.max(...xs) + 10, y });
    }, k);
    /** Plays on until `done(state)`, game time `until` or a stopped clock, calling the battery on stretch `k`'s
     * enemy every 30 s of game time (none when `k` is null). */
    const playOn = async (until, k, done) => {
      for (let next = 0, last = -1, still = 0; ;) {
        const q = await state();
        if (!q.front || done(q) || q.time >= until) return q;
        if (q.time === last) { if (++still > 60) return q; } else { still = 0; last = q.time; }
        if (k !== null && q.time >= next) { next = q.time + 30; console.log(`frontShots: the heavy battery on stretch ${k} at ${q.time.toFixed(0)} s: ${await shell(k)}`); }
        await page.waitForTimeout(150);
      }
    };
    const east = x => t => t.side === 'ours' && t.hp > 0 && t.x > x;
    await shot('c00-start', 2);
    await shot('c01-bank-close', 4, t => t.side === 'ours' && t.stretch === 1, 420);
    const across = await playOn(480, 1, q => (q.front.act ?? 0) >= 1);
    console.log(`frontShots: the act changed by ${across.time.toFixed(1)} s (act ${across.front?.act ?? 0})`);
    await shot('c02-across-close', 0, [t => east(920)(t) && t.stretch === 1, east(920)], 380);
    await shot('c03-across-wide', 0);
    // (The counter-attack: its columns off the east roads, the head of the first that has chosen its stretch.)
    const come = await playOn(across.time + 150, null, q => q.front.cues.some(c => c.from.x > 1100));
    const cue = come.front?.cues.find(c => c.from.x > 1100);
    if (cue) await page.evaluate(([x, y]) => window.__strike.lookAtPoint(x, y, 650), [(cue.from.x * 2 + cue.to.x) / 3, (cue.from.y * 2 + cue.to.y) / 3]);
    await page.waitForTimeout(700);
    await page.screenshot({ path: join(out, 'c07-counter-attack-arriving.png') });
    report.shots.push({ name: 'c07-counter-attack-arriving', time: await page.evaluate(() => window.__strike.time()), cues: (await state()).front?.cues ?? [] });
    await shot('c08-counter-attack-wide', 0);
    // (The foothold widens: a stretch without a bridge whose line has passed its far bank, front-crossing's 375 m and
    // 450 m; its tank furthest east.)
    const isWide = q => q.front.stretches[0].line > 380 || q.front.stretches[2].line > 455;
    const wide = await playOn(come.time + 200, 1, isWide);
    const side = wide.front && wide.front.stretches[0].line > 380 ? 0 : 2;
    console.log(`frontShots: widened by ${wide.time.toFixed(1)} s (stretch ${side})`);
    await shot('c10-widening-close', 0, [t => t.side === 'ours' && t.hp > 0 && t.stretch === side && !t.isOnRoad && t.x > 905, t => t.side === 'ours' && t.stretch === side], 420);
    await shot('c11-widening-wide', 0);
    await playOn(wide.time + 40, 1, () => false);
    await shot('c12-later-wide', 0);
    throw Object.assign(new Error('played'), { isPlayed: true });
  }
  if (process.env.PLAY === 'streets') {
    // (Tanks in a town's streets, at four times the speed: our line in Geisa's west quarter close up, then the heavy
    // battery on the houses round one of our tanks and the street after. Every wait ends when the clock stops.)
    await page.evaluate(() => window.__strike.setSpeed(4));
    const wait = async t => { for (let last = -1, still = 0; ;) { const now = await page.evaluate(() => window.__strike.time()); if (now >= t || (now === last && ++still > 60)) return; if (now !== last) { still = 0; last = now; } await page.waitForTimeout(150); } };
    const inTown = t => t.side === 'ours' && t.hp > 0 && !t.isOnRoad && t.stretch >= 0;
    await shot('s00-overview', 2);
    await shot('s01-street-close', 4, [t => inTown(t) && t.stretch === 0, inTown], 220);
    await wait(40);
    await shot('s02-street-close', 0, [t => inTown(t) && t.stretch === 1, inTown], 220);
    const tank = (await page.evaluate(() => window.__strike.front())).tanks.find(t => inTown(t) && t.stretch === 0);
    if (tank) console.log(`frontShots: the heavy battery on the houses by ${tank.id}: ${await page.evaluate(([x, y]) => window.__strike.strikeLine('heavy', { x: x + 40, y: y - 30 }, { x: x + 40, y: y + 30 }), [tank.x, tank.y])}`);
    await wait((await page.evaluate(() => window.__strike.time())) + 40);
    await shot('s03-after-the-battery', 0, [t => t.id === tank?.id && t.hp > 0, inTown], 220);
    await wait((await page.evaluate(() => window.__strike.time())) + 60);
    await shot('s04-later-close', 0, [t => inTown(t) && t.stretch === 0, inTown], 240);
    throw Object.assign(new Error('played'), { isPlayed: true });
  }
  if (process.env.PLAY === 'walk') {
    const onRoad = t => t.hp > 0 && t.isOnRoad, call = () => page.evaluate(() => window.__strike.front().onRoad > 0 && window.__strike.strikeLead('hog'));
    await shot('w00-overview', 2);
    await shot('w01-lines-close', 4, t => t.side === 'ours', 380);
    await shot('w02-their-line-close', 8, t => t.side === 'theirs', 260);
    await shot('w03-firing', 25, t => t.side === 'ours' && t.hp > 0, 240);
    await shot('w04-column-on-road', 55, t => t.side === 'theirs' && onRoad(t), 300);
    console.log(`frontShots: the HOG called on the column's lead ${await call()}`);
    await shot('w05-column-leaving', 70, t => t.side === 'theirs' && t.isMoving && t.hp > 0 && !t.isOnRoad, 300);
    await shot('w06-overview', 80);
    await shot('w07-platoon-on-road', 92, t => t.side === 'ours' && onRoad(t), 300);
    await shot('w08-platoon-joining', 104, t => t.side === 'ours' && t.id.startsWith('p') && t.hp > 0, 300);
    await shot('w09-overview', 120);
    console.log(`frontShots: the HOG called on the column's lead ${await call()}`);
    await shot('w10-fight-close', 140, t => t.side === 'theirs' && t.hp > 0 && !t.isOnRoad, 260);
    await shot('w11-wreck', 160, t => t.hp <= 0, 200);
    await shot('w12-overview', 180);
    throw Object.assign(new Error('played'), { isPlayed: true });
  }
  if (process.env.PLAY === 'meet') {
    // (A meeting, front-4: no line at the start; the shots before it forms centre on the heads, as the report gives them.)
    const call = () => page.evaluate(() => window.__strike.front().onRoad > 0 && window.__strike.strikeLead('hog'));
    /** A shot `dist` m over the meeting's head of `side` (`both`: over their middle), once past `at` s; the opening
     * camera's shot when the line has formed by then. */
    const headShot = async (name, at, side, dist) => {
      await page.waitForFunction(t => window.__strike.time() >= t, at, { timeout: 240000, polling: 100 });
      const front = await page.evaluate(() => window.__strike.front()), heads = front.meeting;
      const p = !heads ? null : side === 'both' ? { x: (heads.ours.x + heads.theirs.x) / 2, y: (heads.ours.y + heads.theirs.y) / 2 } : heads[side];
      if (p) await page.evaluate(([x, y, d]) => window.__strike.lookAtPoint(x, y, d), [p.x, p.y, dist]);
      await page.waitForTimeout(700);
      await page.screenshot({ path: join(out, `${name}.png`) });
      const row = { name, time: await page.evaluate(() => window.__strike.time()), on: p ? side : null, isForming: !!front.isForming, heads: heads ?? null, ours: front.ours, theirs: front.theirs, onRoad: front.onRoad, lines: front.stretches.map(q => Math.round(q.line)) };
      report.shots.push(row);
      console.log(`frontShots: ${JSON.stringify(row)}`);
    };
    await shot('m00-overview', 5);
    await headShot('m01-our-column', 10, 'ours', 320);
    await headShot('m02-their-column', 15, 'theirs', 320);
    await shot('m03-overview', 22);
    await headShot('m04-heads-closing', 32, 'both', 700);
    // (The line forms: the marks appear, both columns leave the road.)
    await page.waitForFunction(() => !window.__strike.front().isForming || window.__strike.time() >= 170, null, { timeout: 240000, polling: 50 });
    const formedAt = await page.evaluate(() => window.__strike.time());
    console.log(`frontShots: the line formed by ${formedAt.toFixed(1)} s`);
    await shot('m05-formed-overview', formedAt + 1);
    await shot('m06-fanning-out', formedAt + 6, t => t.side === 'ours' && t.isMoving && t.hp > 0, 420);
    await shot('m07-fanning-out-theirs', formedAt + 12, t => t.side === 'theirs' && t.isMoving && t.hp > 0, 420);
    await shot('m08-overview', formedAt + 22);
    await shot('m09-line-left-end', formedAt + 30, t => t.side === 'ours' && t.stretch === 0, 420);
    await shot('m10-line-right-end', formedAt + 36, t => t.side === 'ours' && t.stretch === home.stretchCount - 1, 420);
    await shot('m11-fight-close', 100, t => t.side === 'theirs' && t.hp > 0, 280);
    console.log(`frontShots: the HOG called on the column's lead ${await call()}`);
    await shot('m12-overview', 125);
    await shot('m13-ours-close', 150, t => t.side === 'ours' && t.hp > 0, 260);
    await shot('m14-overview', 180);
    throw Object.assign(new Error('played'), { isPlayed: true });
  }
  if (process.env.PLAY === 'acts') {
    // (A mission in acts, front-3: the pincer's arrows, the hold, the act's change and our reserve, the counter-attack
    // column's broad arrow and what it does; the HOG called on a column's lead now and then.)
    const call = () => page.evaluate(() => window.__strike.front().onRoad > 0 && window.__strike.strikeLead('hog'));
    /** A shot `dist` m over the middle of the first cue of kind `kind` (its lead to its end), once past `at` s. */
    const cueShot = async (name, at, kind, dist) => {
      // (Once past `at`, as soon as such a cue is there; 45 s of game time later at the latest.)
      await page.waitForFunction(([t, want]) => window.__strike.time() >= t && (window.__strike.front().cues.some(q => q.kind === want) || window.__strike.time() >= t + 45), [at, kind], { timeout: 240000, polling: 100 });
      const front = await page.evaluate(() => window.__strike.front()), cue = front.cues.find(q => q.kind === kind);
      if (cue) await page.evaluate(([x, y, d]) => window.__strike.lookAtPoint(x, y, d), [(cue.from.x + cue.to.x) / 2, (cue.from.y + cue.to.y) / 2, dist]);
      await page.waitForTimeout(700);
      await page.screenshot({ path: join(out, `${name}.png`) });
      const row = { name, time: await page.evaluate(() => window.__strike.time()), cue: cue?.kind ?? null, cues: front.cues.map(q => q.kind), act: front.act, ours: front.ours, theirs: front.theirs, gaveUp: front.gaveUp, gaveUpBy: front.gaveUpBy, lines: front.stretches.map(q => Math.round(q.line)) };
      report.shots.push(row);
      console.log(`frontShots: ${JSON.stringify(row)}`);
    };
    await shot('a00-overview', 2);
    await shot('a01-lines-close', 5, t => t.side === 'ours', 380);
    await shot('a02-pincer-overview', 30);
    await cueShot('a03-pincer-close', 34, 'pincer', 700);
    console.log(`frontShots: the HOG called on the column's lead ${await call()}`);
    await shot('a04-hold-fight', 70, t => t.side === 'theirs' && t.hp > 0, 300);
    await shot('a05-overview', 100);
    console.log(`frontShots: the HOG called on the column's lead ${await call()}`);
    await shot('a06-reserve-on-road', 127, t => t.side === 'ours' && t.isOnRoad && t.hp > 0, 320);
    await shot('a07-reserve-joining', 148, t => t.side === 'ours' && t.id.startsWith('p') && t.hp > 0, 320);
    // (The heavy battery on the enemy's line of the middle stretch, twice: our line goes forward there, a bulge.)
    const shell = () => page.evaluate(() => {
      const front = window.__strike.front(), k = Math.floor(front.stretches.length / 2), all = front.tanks.filter(t => t.side === 'theirs' && t.hp > 0 && t.stretch === k);
      if (!all.length) return false;
      const ys = all.map(t => t.y), x = all.reduce((sum, t) => sum + t.x, 0) / all.length;
      return window.__strike.strikeLine('heavy', { x, y: Math.min(...ys) - 10 }, { x, y: Math.max(...ys) + 10 });
    });
    console.log(`frontShots: the heavy battery called on the middle stretch's enemy ${await shell()}`);
    await shot('a08-overview', 160);
    console.log(`frontShots: the heavy battery called on the middle stretch's enemy ${await shell()}`);
    await cueShot('a09-counter-close', 226, 'counter', 600);
    await shot('a10-counter-overview', 0);
    await shot('a11-overview', 262);
    await shot('a12-gave-up', 268, [OURS_GAVE_UP, t => t.side === 'ours' && t.hp <= 0], 260);
    await shot('a13-overview', 275);
    throw Object.assign(new Error('played'), { isPlayed: true });
  }
  await shot('00-overview', 2);
  await shot('01-lines-close', 4, t => t.id === 'o2-1', 420);
  if (process.env.BACK) {
    const o = home.stretches[3].mid, back = await page.evaluate(([x, y]) => window.__strike.strikeLine('heavy', { x, y: y + 70 }, { x, y: y - 70 }), [o.x, o.y]);
    console.log(`frontShots: the call on our line given ${back}`);
  }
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
