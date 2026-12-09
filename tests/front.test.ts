/**
 * The video game's tests: the moving front (src/rules/front.ts; the build plan's G1 to G5): the front mission's two
 * lines at the start, the view the picture reads, a forecast's copy equal to the battle; the fight shot by shot at
 * its pace, the side hit, a call on our own tanks forecast as it lands; a stretch moved by the count of tanks; the
 * enemy's columns and our platoons joining the line; the mission won with all the ground ours and lost by a player
 * who does nothing.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import type { Balance } from '../src/rules/spec';
import { cloneBattle, waveMix, type Battle } from '../src/rules/state';
import { forecastFriendly } from '../src/rules/forecast';
import { orderStrike } from '../src/rules/order';
import { isCallOpen } from '../src/rules/earlyCall';
import { roadGraph } from '../src/rules/roadGraph';
import { missionBalance, outcomeOf, startMission, type Mission } from '../src/rules/mission';
import { stepBattle } from '../src/rules/step';
import { frontViewOf, LAND_STEP_M } from '../src/rules/front';
import { vehiclePlace } from '../src/rules/vehicles';
import { makeArea, type AreaFile } from '../src/area/area';
import { CHAPTERS, CHAPTER_OF, MISSIONS } from '../src/missions';
import { runFor, STEPS_PER_SECOND } from './support/battle';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const graph = roadGraph(JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')).roads);
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)));
const m = MISSIONS['front-1']!, f = missionBalance(B, m).front!;
const start = (mission: Mission = m) => startMission(graph, B, mission, undefined, [], area);

/** How far point `p` is along the front's axis and across it, m. */
function inStrip(p: { x: number; y: number }) {
  const dx = f.to[0] - f.from[0], dy = f.to[1] - f.from[1], length = Math.hypot(dx, dy), x = p.x - f.from[0], y = p.y - f.from[1];
  return { depth: (x * dx + y * dy) / length, across: (x * dy - y * dx) / length };
}

/** The enemy's line tanks of battle `s` on stretch `k` (all of them when not given). */
const lineTanks = (s: Battle, k?: number) => s.vehicles.filter(v => v.stretch !== undefined && (k === undefined || v.stretch === k));

/** Battle `s` with no arrivals: no column sent and no platoon of ours. */
function alone(s: Battle): Battle {
  s.nextColumn = Infinity;
  s.front!.nextPlatoon = Infinity;
  return s;
}

describe('the front mission’s two lines at the start', () => {
  it('stands every tank on its stretch, ours short of theirs, facing each other, off the columns’ road', () => {
    const { battle: s, balance: b } = start(), ours = s.front!.ours, theirs = s.vehicles, road = s.routes[0]!.pts;
    expect(ours.length).toBe(f.stretches * f.ours.each);
    expect(theirs.length).toBe(f.stretches * f.theirs.each);
    expect(s.front!.line).toEqual(Array.from({ length: f.stretches }, () => f.ours.at));
    for (const [list, depth] of [[ours, f.ours.at], [theirs.map(v => ({ ...vehiclePlace(s, v), id: v.id, stretch: v.stretch! })), f.ours.at + f.theirs.gap]] as const) for (const t of list) {
      const at = inStrip(t), left = (t.stretch - f.stretches / 2) * f.width;
      expect(at.depth, t.id).toBeCloseTo(depth, 6);
      expect(at.across, t.id).toBeGreaterThan(left - 30);
      expect(at.across, t.id).toBeLessThan(left + f.width + 30);
      expect(Math.min(...road.map(([x, y]) => Math.hypot(x - t.x, y - t.y))), t.id).toBeGreaterThanOrEqual(f.clear);
      expect(list.filter(q => q !== t && Math.hypot(q.x - t.x, q.y - t.y) < 2 * b.column.body).length).toBe(0);
    }
    const heading = Math.atan2(f.to[0] - f.from[0], f.to[1] - f.from[1]);
    for (const t of ours) expect(t.heading).toBeCloseTo(heading, 9);
    for (const v of theirs) { expect(v.type).toBe(f.theirs.type); expect(vehiclePlace(s, v).heading).toBeCloseTo(heading + Math.PI, 9); }
  });

  it('gives the picture the held ground and each stretch’s line', () => {
    const { battle: s, balance: b } = start(), view = frontViewOf(s)!;
    expect(view.stretches.length).toBe(f.stretches);
    expect(view.held.length).toBe(2 * f.stretches + 2);
    view.stretches.forEach((q, k) => {
      expect(Math.hypot(q.b.x - q.a.x, q.b.y - q.a.y)).toBeCloseTo(f.width, 6);
      expect(inStrip(q.mid).depth).toBeCloseTo(f.ours.at, 6);
      expect(inStrip(q.ahead).depth).toBeCloseTo(f.ours.at + f.theirs.gap, 6);
      if (k) expect(q.a).toEqual(view.stretches[k - 1]!.b);
    });
    // Each stretch's land, read once from the area: one class every LAND_STEP_M from our edge to the far edge.
    expect(b.front!.land!.length).toBe(f.stretches);
    for (const row of b.front!.land!) expect(row.length).toBe(Math.floor(Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1]) / LAND_STEP_M) + 1);
  });

  it('is copied whole for a forecast, and is the same battle every time', () => {
    const { battle: s, balance: b } = start(), other = start().battle;
    runFor(s, b, 150);
    runFor(other, b, 150);
    const c = cloneBattle(s);
    expect(c.front).toEqual(s.front);
    expect(c.front).not.toBe(s.front);
    expect(c.vehicles).toEqual(s.vehicles);
    expect(other.front).toEqual(s.front);
    expect(other.vehicles).toEqual(s.vehicles);
  });
});

describe('the two lines’ fight', () => {
  it('trades shot for shot: three against three standing, a tank lost a side about every minute, together on one enemy', () => {
    const s = alone(start().battle), b = start().balance, left = () => [s.front!.ours.filter(t => t.stretch === 2 && t.hp > 0).length, lineTanks(s, 2).filter(v => v.hp > 0).length];
    runFor(s, b, 20);
    // (A stretch's tanks fire together at one enemy: one tank hurt on each side, the others whole.)
    expect(s.front!.ours.filter(t => t.stretch === 2 && t.hp < 100).length).toBe(1);
    expect(lineTanks(s, 2).filter(v => v.hp < 100).length).toBe(1);
    runFor(s, b, 40);
    expect(left()).toEqual([2, 2]);
    runFor(s, b, 60);
    expect(left()).toEqual([1, 1]);
    // A tank knocked out stays where it fell, the enemy's paid for, and every shot kept its two ends for the picture.
    expect(s.front!.ours.length).toBe(f.stretches * f.ours.each);
    expect(s.kills).toBeGreaterThan(0);
    expect(s.money).toBeGreaterThan(b.economy!.start);
    for (const q of s.unitShots) { expect(q.from).toBeDefined(); expect(q.to).toBeDefined(); }
  });

  it('takes half a shot standing, a whole one driving', () => {
    const still = alone(start().battle), b = start().balance;
    runFor(still, b, 20);
    for (const t of still.front!.ours) expect((100 - t.hp) % (f.fire.damage * f.fire.standing)).toBe(0);
    expect(still.front!.ours.some(t => (100 - t.hp) % f.fire.damage > 0)).toBe(true);
    // Stretch 2's enemy gone but one: our three drive after their line under its fire.
    const s = alone(start().battle);
    lineTanks(s, 2).slice(1).forEach(v => { v.hp = 0; });
    runFor(s, b, 12);
    const lost = s.front!.ours.filter(t => t.stretch === 2).map(t => 100 - t.hp);
    expect(s.front!.ours.find(t => t.stretch === 2)!.isMoving).toBe(true);
    expect(Math.max(...lost)).toBeGreaterThan(0);
    for (const n of lost) expect(n % f.fire.damage).toBe(0);
  });

  it('counts a hit into a tank’s side double, and fires only into its own stretch or the next', () => {
    // One stretch that never moves, three facing three 30 m off: one of ours has their first tank straight ahead, the
    // other two see its side.
    const one: Mission = { ...m, front: { ...m.front!, stretches: 1, theirs: { ...m.front!.theirs, gap: 30 }, move: { ...f.move, step: 0, max: 1e-9 } } };
    const ahead = alone(start(one).battle), b = start(one).balance, shot = f.fire.damage * f.fire.standing;
    // (Each of ours fires half a reload after the one that faces it: once in the first 3 s, all three at the first.)
    runFor(ahead, b, 3);
    expect(lineTanks(ahead).map(v => 100 - v.hp)).toEqual([shot + 2 * shot * B.armour!.sideShare, 0, 0]);
    // Stretch 0's enemy gone: its tanks fire into stretch 1, never into stretch 2 or beyond.
    const s = alone(start().battle), table = start().balance;
    lineTanks(s, 0).forEach(v => { v.hp = 0; });
    lineTanks(s, 1).forEach(v => { v.hp = 0; });
    runFor(s, table, 6);
    expect(s.unitShots.filter(q => q.unit.startsWith('o0-')).length).toBe(0);
    expect(s.unitShots.filter(q => q.unit.startsWith('o1-')).every(q => q.target.startsWith('f2-'))).toBe(true);
    expect(s.unitShots.some(q => q.unit.startsWith('o1-'))).toBe(true);
  });

  it('forecasts a call on our own tanks as it lands, and marks the tank as hurt by our own', () => {
    const { battle: s, balance: b } = start(), a = s.fleet.find(q => q.id === 'light')!, t = s.front!.ours[0]!, at = { x: t.x, y: t.y }, end = { x: t.x + 40, y: t.y };
    const told = forecastFriendly(s, b, a, a.weapon, at, end);
    expect(told.length).toBeGreaterThan(0);
    const twin = cloneBattle(s);
    expect(orderStrike(s, a, a.weapon, at, end)).toBeTruthy();
    while (s.strikes.length) { stepBattle(s, b); stepBattle(twin, b); }
    for (const hit of told) {
      const n = s.front!.ours.findIndex(q => q.id === hit.id);
      expect(twin.front!.ours[n]!.hp - s.front!.ours[n]!.hp).toBeCloseTo(hit.loss, 6);
      expect(s.front!.ours[n]!.hurtByOwn).toBe(true);
    }
    // A call far from the line asks nothing of the forecast.
    expect(forecastFriendly(s, b, a, a.weapon, { x: 603, y: -5218 }, { x: 603, y: -5178 })).toEqual([]);
  });
});

describe('a stretch moved by the count of tanks', () => {
  it('goes forward with more of ours, back with fewer, stands when equal, and shows its flow', () => {
    const { battle: s, balance: b } = start();
    lineTanks(s, 0)[0]!.hp = 0;
    s.front!.ours.find(t => t.stretch === 1)!.hp = 0;
    lineTanks(s, 3).forEach(v => { v.hp = 0; });
    runFor(s, b, 10);
    const line = s.front!.line;
    expect(line[0]).toBeCloseTo(f.ours.at + f.move.step * 10, 3);
    expect(line[1]).toBeCloseTo(f.ours.at - f.move.step * 10, 3);
    expect(line[2]).toBe(f.ours.at);
    // (No enemy tank on it: a gap, taken at the most.)
    expect(line[3]).toBeCloseTo(f.ours.at + f.move.max * 10, 3);
    expect(frontViewOf(s)!.stretches.map(q => q.flow)).toEqual([1, -1, 0, 1, 0]);
    // The tanks follow their line abreast: ours on it, the enemy's a gap beyond.
    for (const t of s.front!.ours) if (t.hp > 0) expect(inStrip(t).depth, t.id).toBeCloseTo(line[t.stretch]!, 0);
    for (const v of lineTanks(s)) if (v.hp > 0) expect(inStrip(v.at!).depth, v.id).toBeCloseTo(line[v.stretch!]! + f.theirs.gap, 0);
  });

  it('is won when all the ground is ours, not before', () => {
    const { battle: s, balance: b } = start();
    alone(s);
    lineTanks(s).forEach(v => { v.hp = 0; });
    runFor(s, b, 60);
    expect(outcomeOf(s, m)).toBeUndefined();
    for (let k = 0; k < 15 * 60 * STEPS_PER_SECOND && !outcomeOf(s, m); k++) stepBattle(s, b);
    expect(outcomeOf(s, m)).toBe('won');
    const far = Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1]) - f.won;
    for (const d of s.front!.line) expect(d).toBeCloseTo(far, 3);
  });

  it('is lost by a player who does nothing, and by the enemy’s line pushed onto our edge', () => {
    const idle = start();
    for (let k = 0; k < 30 * 60 * STEPS_PER_SECOND && !outcomeOf(idle.battle, m); k++) stepBattle(idle.battle, idle.balance);
    expect(outcomeOf(idle.battle, m)).toBe('lost');
    // Our tanks gone and nothing arriving: the enemy's line comes on to our edge and wears the post's hold alone.
    const { battle: s, balance: b } = start();
    alone(s);
    s.front!.ours.forEach(t => { t.hp = 0; });
    for (let k = 0; k < 15 * 60 * STEPS_PER_SECOND && !outcomeOf(s, m); k++) stepBattle(s, b);
    expect(outcomeOf(s, m)).toBe('lost');
    expect(s.sent).toBe(0);
  });
});

describe('the arrivals', () => {
  it('sends the enemy’s columns without end, growing slowly, with no early call', () => {
    const { battle: s, balance: b } = start(), w = b.waves!, last = m.waves.list.length - 1, tanks = m.waves.list[last]!.mix.length;
    expect(w.last).toBeUndefined();
    expect([last, last + 1, last + 2, last + 4].map(n => waveMix(w, n).length)).toEqual([tanks, tanks, tanks + 1, tanks + 2]);
    for (const t of w.growth) expect(B.types, t).toHaveProperty([t]);
    runFor(s, b, 45);
    expect(s.sent).toBe(1);
    expect(isCallOpen(s, b)).toBe(false);
  });

  it('joins an enemy column to the stretch where its side is pushed back furthest, each tank in a place of its own', () => {
    const { battle: s, balance: b } = start();
    s.front!.line[3] = 200;
    runFor(s, b, 75);
    const column = s.vehicles.filter(v => v.wave === 0);
    expect(s.front!.joins.e0).toBe(3);
    expect(column.length).toBe(m.waves.list[0]!.mix.length);
    for (const v of column) { expect(v.stretch).toBe(3); expect(v.at).toBeDefined(); }
    const places = lineTanks(s, 3).map(v => `${v.across} ${v.behind}`);
    expect(new Set(places).size).toBe(places.length);
  });

  it('brings our platoons by road on the mission’s schedule, to the stretch where we are pushed back furthest', () => {
    const { battle: s, balance: b } = start(), a = f.ours.arrive!;
    s.nextColumn = Infinity;
    // (Both lines gone, so the stretches stand level: of equals, the one with the fewest of ours, then the lower.)
    [...s.front!.ours, ...lineTanks(s)].forEach(t => { t.hp = 0; });
    runFor(s, b, a.first - 1);
    expect(s.front!.ours.length).toBe(f.stretches * f.ours.each);
    runFor(s, b, 2);
    const platoon = s.front!.ours.filter(t => t.id.startsWith('p0-'));
    expect(platoon.length).toBe(a.tanks);
    expect(platoon.every(t => t.stretch === -1 && t.along !== undefined)).toBe(true);
    runFor(s, b, 200);
    expect(s.front!.joins.p0).toBe(0);
    for (const t of platoon) { expect(t.stretch).toBe(0); expect(t.along).toBeUndefined(); }
    expect(new Set(platoon.map(t => t.across)).size).toBe(a.tanks);
    // In its line, the platoon counts: the stretch goes forward.
    expect(s.front!.line[0]).toBeGreaterThan(f.ours.at);
    expect(s.front!.platoons).toBe(2);
  });
});

describe('the front mission’s place in the game', () => {
  it('is a trial chapter’s: off the game’s chapters, its tank types rows of the table', () => {
    expect(CHAPTERS.includes(CHAPTER_OF['front-1']!)).toBe(false);
    for (const type of [f.ours.type, f.theirs.type]) expect(B.types, type).toHaveProperty([type]);
    expect(frontViewOf(startMission(graph, B, MISSIONS['geisa-1']!).battle)).toBeNull();
  });
});
