/**
 * The video game's tests: the moving front (src/rules/front.ts; the build plan's G1 to G7): the front mission's two
 * lines at the start, the view the picture reads, a forecast's copy equal to the battle; the fight shot by shot at
 * its pace, the side hit, a call on our own tanks forecast as it lands; a stretch moved by the count of tanks; the
 * enemy's columns and our platoons joining the line; the line's reactions to its shape (a bulge exposed, a gap flowed
 * through, a flanked group falling back, a cut-off one giving up, the line straightening); the front's stars and its
 * board without a wave count; the mission won with all the ground ours and lost by a player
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
import { frontViewOf, LAND_STEP_M, turnOf } from '../src/rules/front';
import { apartOf, standOffOf } from '../src/rules/frontFrame';
import { newTally, watch } from '../src/rules/tally';
import { metStarsOf } from '../src/rules/stars';
import { hudModel } from '../src/game/hudModel';
import { liveStars } from '../src/game/starView';
import { STEP } from '../src/rules/clock';
import { vehiclePlace } from '../src/rules/vehicles';
import { makeArea, type AreaFile } from '../src/area/area';
import { CHAPTERS, CHAPTER_OF, MISSIONS } from '../src/missions';
import { runFor, STEPS_PER_SECOND } from './support/battle';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const graph = roadGraph(JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')).roads);
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)));
// (front-1's lines start the same on every stretch: one number each, not one a stretch.)
const m = MISSIONS['front-1']!, f = missionBalance(B, m).front! as NonNullable<Balance['front']> & { ours: { each: number; at: number }; theirs: { each: number } };
const start = (mission: Mission = m) => startMission(graph, B, mission, undefined, [], area);

/** How far point `p` is along the front's axis and across it, m. */
function inStrip(p: { x: number; y: number }) {
  const dx = f.to[0] - f.from[0], dy = f.to[1] - f.from[1], length = Math.hypot(dx, dy), x = p.x - f.from[0], y = p.y - f.from[1];
  return { depth: (x * dx + y * dy) / length, across: (x * dy - y * dx) / length };
}

/** The enemy's line tanks of battle `s` on stretch `k` (all of them when not given). */
const lineTanks = (s: Battle, k?: number) => s.vehicles.filter(v => v.stretch !== undefined && (k === undefined || v.stretch === k));

/** The mission with its stretches held still (the lines stay where a test lays them). */
const still: Mission = { ...m, front: { ...m.front!, move: { ...f.move, step: 0, max: 1e-9, free: 1e-9 } } };

/** Battle `s` with no arrivals: no column sent and no platoon of ours. */
function alone(s: Battle): Battle {
  s.nextColumn = Infinity;
  s.front!.nextPlatoon = Infinity;
  return s;
}

describe('the front mission’s two lines at the start', () => {
  it('stands every tank on its stretch near its line, ours short of theirs, facing each other, off the columns’ road', () => {
    const { battle: s, balance: b } = start(), ours = s.front!.ours, theirs = s.vehicles, road = s.routes[0]!.pts;
    expect(ours.length).toBe(f.stretches * f.ours.each);
    expect(theirs.length).toBe(f.stretches * f.theirs.each);
    expect(s.front!.line).toEqual(Array.from({ length: f.stretches }, () => f.ours.at));
    // (Each in a place of its own in its line's band: `spots.fwd` m toward the enemy to `spots.back` m behind.)
    for (const [list, depth, dir] of [[ours, f.ours.at, 1], [theirs.map(v => ({ ...vehiclePlace(s, v), id: v.id, stretch: v.stretch! })), f.ours.at + standOffOf(f), -1]] as const) for (const t of list) {
      const at = inStrip(t), left = (t.stretch - f.stretches / 2) * f.width, past = (at.depth - depth) * dir;
      expect(past, t.id).toBeLessThanOrEqual(f.spots.fwd + 1e-6);
      expect(past, t.id).toBeGreaterThanOrEqual(-f.spots.back - 1e-6);
      expect(at.across, t.id).toBeGreaterThan(left);
      expect(at.across, t.id).toBeLessThan(left + f.width);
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
      expect(inStrip(q.ahead!).depth).toBeCloseTo(f.ours.at + standOffOf(f), 6);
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
  it('trades shot for shot: three against three standing, the first tank lost in the second minute, together on one enemy', () => {
    const s = alone(start().battle), b = start().balance, left = () => [s.front!.ours.filter(t => t.stretch === 2 && t.hp > 0).length, lineTanks(s, 2).filter(v => v.hp > 0).length];
    runFor(s, b, 20);
    // (A stretch's tanks fire together at one enemy: one tank hurt on each side, the others whole.)
    expect(s.front!.ours.filter(t => t.stretch === 2 && t.hp < 100).length).toBe(1);
    expect(lineTanks(s, 2).filter(v => v.hp < 100).length).toBe(1);
    // (A calm opening: nobody lost in the first minute, a tank a side by the second.)
    runFor(s, b, 40);
    expect(left()).toEqual([3, 3]);
    runFor(s, b, 60);
    // (Each tank's reloads are its own, so which side loses its first tank a shot sooner changes from stretch to stretch.)
    expect(Math.min(...left())).toBe(2);
    // A tank knocked out stays where it fell, the enemy's paid for, and every shot kept its two ends for the picture.
    expect(s.front!.ours.length).toBe(f.stretches * f.ours.each);
    expect(s.kills).toBeGreaterThan(0);
    expect(s.money).toBeGreaterThan(b.economy!.start);
    for (const q of s.unitShots) { expect(q.from).toBeDefined(); expect(q.to).toBeDefined(); }
  });

  it('takes a share of a shot standing, a whole one driving', () => {
    const still = alone(start().battle), b = start().balance;
    runFor(still, b, 20);
    for (const t of still.front!.ours) { const shots = (100 - t.hp) / (f.fire.damage * f.fire.standing); expect(shots).toBeCloseTo(Math.round(shots), 6); }
    expect(still.front!.ours.some(t => (100 - t.hp) % f.fire.damage > 0)).toBe(true);
    // A tank of ours hit while it drives takes the whole shot (the enemy's whole stretch fires at the most hurt).
    const s = alone(start().battle), t = s.front!.ours.find(q => q.stretch === 2)!, far = { x: t.x - 400, y: t.y };
    t.hp = 90;
    t.path = [far.x, far.y];
    runFor(s, b, 5);
    expect(t.isMoving).toBe(true);
    const shots = (90 - t.hp) / f.fire.damage;
    expect(shots).toBeGreaterThan(0);
    expect(shots).toBeCloseTo(Math.round(shots), 6);
  });

  it('counts a hit into a tank’s side double, and fires only into its own stretch while the lines are level', () => {
    // One stretch that never moves, three facing three 30 m off (the reach cut and the stretch narrowed, so that the
    // enemy's stand-off, src/rules/frontFrame.ts standOffOf, is no further than the gap and every tank is in reach):
    // all of ours fire at one tank (the first in reach of the first to fire), and those that do not stand in front of
    // it see its side.
    const one: Mission = { ...m, front: { ...m.front!, stretches: 1, width: 100, theirs: { ...m.front!.theirs, gap: 30 }, fire: { ...f.fire, range: f.spots.back + 30 }, move: { ...f.move, step: 0, max: 1e-9 } } };
    const ahead = alone(start(one).battle), b = start(one).balance, shot = f.fire.damage * f.fire.standing;
    // (Each of ours fires half a reload after the one that faces it: once in the first 3 s, all three at the first.)
    runFor(ahead, b, 3);
    const lost = lineTanks(ahead).map(v => 100 - v.hp).sort((x, y) => y - x), sides = (lost[0]! - 3 * shot) / (shot * (B.armour!.sideShare - 1));
    expect(lost.slice(1)).toEqual([0, 0]);
    expect(sides).toBeCloseTo(Math.round(sides), 6);
    expect(Math.round(sides)).toBeGreaterThanOrEqual(1);
    // Stretch 1's enemy gone, the lines level: its tanks fire into no other stretch at a distance.
    const s = alone(start(still).battle), table = start(still).balance;
    lineTanks(s, 1).forEach(v => { v.hp = 0; });
    runFor(s, table, 6);
    expect(s.unitShots.filter(q => q.unit.startsWith('o1-')).length).toBe(0);
    expect(s.unitShots.every(q => q.unit[1] === q.target[1])).toBe(true);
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

describe('the fight left alone', () => {
  const alive = (s: Battle, but = -1) => [s.front!.ours.filter(t => t.hp > 0 && t.stretch !== but).length, lineTanks(s).filter(v => v.hp > 0).length];

  it('lasts minutes: nobody is lost in the first minute, ours still fight at two', () => {
    const { battle: s, balance: b } = start();
    runFor(s, b, 60);
    // (Ours all; his at least all: his column no longer drives through our fire to his line at its stand-off.)
    expect(alive(s)[0]).toBe(15);
    expect(alive(s)[1]).toBeGreaterThanOrEqual(15);
    runFor(s, b, 60);
    expect(alive(s)[0]).toBeGreaterThanOrEqual(4);
  });

  it('loses a stretch, not the battle, to one bad call: the other stretches fight on as if it had not happened', () => {
    const { battle: s, balance: b } = start(), idle = start().battle;
    runFor(s, b, 5);
    runFor(idle, b, 5);
    s.front!.ours.filter(t => t.stretch === 3).forEach(t => { t.hp = 0; t.hurtByOwn = true; });
    runFor(s, b, 40);
    runFor(idle, b, 40);
    // (No tank fires into another stretch at a distance: the enemy must first drive through the gap.)
    expect(alive(s, 3)[0]).toBe(alive(idle, 3)[0]);
    runFor(s, b, 45);
    expect(alive(s)[0]).toBeGreaterThanOrEqual(2);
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
    // (No enemy tank on it: a gap, flowed through at the speed of a stretch one side has to itself.)
    expect(line[3]).toBeCloseTo(f.ours.at + f.move.free * 10, 3);
    expect(frontViewOf(s)!.stretches.map(q => q.flow)).toEqual([1, -1, 0, 1, 0]);
    // The tanks keep near their line, each by its own bounds: ours round it, the enemy's round a gap beyond.
    for (const t of s.front!.ours) if (t.hp > 0) expect(Math.abs(inStrip(t).depth - line[t.stretch]!), t.id).toBeLessThan(f.theirs.gap);
    for (const v of lineTanks(s)) if (v.hp > 0) expect(Math.abs(inStrip(v.at!).depth - line[v.stretch!]! - f.theirs.gap), v.id).toBeLessThan(f.theirs.gap);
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
    expect([last, last + 1, last + 2, last + 4].map(n => waveMix(w, n).length)).toEqual([tanks, tanks + 2, tanks + 4, tanks + 8]);
    for (const t of w.growth) expect(B.types, t).toHaveProperty([t]);
    runFor(s, b, 45);
    expect(s.sent).toBe(1);
    expect(isCallOpen(s, b)).toBe(false);
  });

  it('joins an enemy column to the stretch where its side is pushed back furthest, each tank in a place of its own', () => {
    const { battle: s, balance: b } = start(still);
    s.front!.line[3] = 200;
    runFor(s, b, 75);
    const column = s.vehicles.filter(v => v.wave === 0);
    expect(s.front!.joins.e0).toBe(3);
    // (Where the column turns to, for the marks: the middle of that stretch's enemy line.)
    expect(turnOf(s, 0)).toEqual(frontViewOf(s)!.stretches[3]!.ahead);
    expect(turnOf(s, 1)).toBeNull();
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
    expect(s.front!.platoons).toBe(1 + Math.floor((a.first + 201 - a.first) / a.every));
  });
});

describe('the line reacts to its shape', () => {
  /** Stretch `k` of battle `s` laid `by` m further along the axis, its tanks of both sides with it. */
  function shift(s: Battle, k: number, by: number): void {
    const length = Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1]), ux = (f.to[0] - f.from[0]) / length, uy = (f.to[1] - f.from[1]) / length;
    s.front!.line[k]! += by;
    for (const t of [...s.front!.ours.filter(q => q.stretch === k), ...lineTanks(s, k).map(v => v.at!)]) { t.x += ux * by; t.y += uy * by; }
  }
  const hurt = (s: Battle, k: number) => s.front!.ours.filter(t => t.stretch === k).reduce((n, t) => n + 100 - t.hp, 0);

  it('exposes a bulge: a stretch ahead of its neighbours takes fire from the enemy beside it too, into its side', () => {
    const level = alone(start(still).battle), bulge = alone(start(still).battle), b = start(still).balance;
    shift(bulge, 2, f.shape.flank + 20);
    runFor(level, b, 8);
    runFor(bulge, b, 8);
    const fromBeside = (s: Battle) => s.unitShots.filter(q => /^f[13]-/.test(q.unit) && q.target.startsWith('o2-')).map(q => q.unit);
    expect(fromBeside(level)).toEqual([]);
    // (The enemy's tanks beside the bulge turn on it, from both neighbour stretches: those nearer it than any of ours
    // facing them.)
    expect([...new Set(fromBeside(bulge).map(id => id.slice(0, 2)))].sort()).toEqual(['f1', 'f3']);
    runFor(level, b, 22);
    runFor(bulge, b, 22);
    expect(hurt(bulge, 2)).toBeGreaterThan(1.5 * hurt(level, 2));
    // (The stretches beside it are spared what is fired at the bulge.)
    expect(hurt(bulge, 1)).toBeLessThan(hurt(level, 1));
  });

  it('flows through a gap as far as beside the neighbours’ enemy, who fall back with ours on two sides', () => {
    const { battle: s, balance: b } = start();
    alone(s);
    lineTanks(s, 1).forEach(v => { v.hp = 0; });
    runFor(s, b, 20);
    // (At the speed of a stretch one side has to itself, faster than any fought over.)
    expect(s.front!.line[1]).toBeCloseTo(f.ours.at + f.move.free * 20, 3);
    expect(f.move.free).toBeGreaterThan(f.move.max);
    expect(s.front!.line[2]).toBeCloseTo(f.ours.at, 0);
    runFor(s, b, 20);
    // Past the flank's measure: stretch 2's enemy, ours in front and beside, falls back; ours follow; stretch 3 stands.
    expect(s.front!.line[1]! - s.front!.line[2]!).toBeGreaterThan(f.shape.flank);
    expect(s.front!.flow[2]).toBe(1);
    expect(s.front!.line[2]).toBeGreaterThan(f.ours.at + 3);
    expect(s.front!.line[3]).toBeLessThan(f.ours.at + 1);
    // Our tanks through the gap fire into the neighbours' enemy.
    expect(s.unitShots.some(q => q.unit.startsWith('o1-') && /^f[02]-/.test(q.target))).toBe(true);
    // They never pass the neighbours' enemy: at most level with its line.
    runFor(s, b, 60);
    expect(s.front!.line[1]! - s.front!.line[2]!).toBeLessThanOrEqual(apartOf(f, s.front!, 2) + 1e-6);
  });

  it('never makes a cut-off group give up: it keeps its place and fights on (the owner, 2026-12-12)', () => {
    const { battle: s, balance: b } = start(still);
    alone(s);
    // Stretch 0 (the strip's edge closes its other side) with our line beside it level with its own.
    lineTanks(s, 1).forEach(v => { v.hp = 0; });
    shift(s, 1, f.theirs.gap);
    const kills = s.kills, group = lineTanks(s, 0);
    stepBattle(s, b);
    expect(group.every(v => v.hp > 0)).toBe(true);
    expect(s.kills).toBe(kills);
  });

  it('straightens: a stretch ahead of both neighbours waits, one behind hurries', () => {
    const { battle: s, balance: b } = start();
    alone(s);
    // Stretches 0, 2 and 4 have a tank more than the enemy; 2 stands the waiting distance ahead, 0 is behind its neighbour.
    for (const k of [0, 2, 4]) lineTanks(s, k)[0]!.hp = 0;
    shift(s, 2, f.shape.wait);
    shift(s, 1, f.shape.behind + 5);
    shift(s, 2, f.shape.behind + 5);
    stepBattle(s, b);
    expect(s.front!.flow).toEqual([1, 1, 0, 1, 1]);
    expect(s.front!.line[0]! - f.ours.at).toBeCloseTo(f.move.step * f.shape.hurry * STEP, 9);
    expect(s.front!.line[4]! - f.ours.at).toBeCloseTo(f.move.step * STEP, 9);
    // (Stretches 1 and 3: their enemy, ours in front and past them beside, falls back.)
    expect(s.front!.line[3]! - f.ours.at).toBeCloseTo(f.move.max * f.shape.back * STEP, 9);
  });
});

describe('the front’s stars and its board', () => {
  it('shows speed and clean hands beside the win, the win as ground, and never a wave count', () => {
    const { battle: s, balance: b } = start(), t = newTally(s);
    expect(m.stars.map(c => c.is)).toEqual(['within', 'cleanHands']);
    runFor(s, b, 45);
    watch(t, s, b);
    expect(metStarsOf(t, m.stars)).toEqual([true, true]);
    // One of our tanks hurt by our own call: the clean hands are gone.
    s.front!.ours[0]!.hurtByOwn = true;
    watch(t, s, b);
    expect(t.ownHurt).toBe(1);
    expect(metStarsOf(t, m.stars)).toEqual([true, false]);
    const win = liveStars(m, t, 0, 'on')[0]!;
    expect(win).toMatchObject({ id: 'win', label: 'ALL GROUND', now: `0/${f.stretches}`, state: 'open' });
    // The board: a column is on its way and the next is told, but no wave is counted and none is "beaten".
    const hud = hudModel(s, b, { picked: 0, isDrawing: false, forecastLoss: null }, { speed: 1, isPaused: false });
    expect(s.sent).toBe(1);
    expect([hud.wave, hud.beaten, hud.inPlay.length]).toEqual([0, 0, 0]);
    expect(hud.next?.mix).toEqual(m.waves.list[1]!.mix);
    // Too slow for the speed star.
    t.time = (m.stars[0] as { t: number }).t + 1;
    expect(metStarsOf(t, m.stars)[0]).toBe(false);
  });
});

describe('the front mission’s place in the game', () => {
  it('is a trial chapter’s: off the game’s chapters, its tank types rows of the table', () => {
    expect(CHAPTERS.includes(CHAPTER_OF['front-1']!)).toBe(false);
    for (const type of [f.ours.type, f.theirs.type]) expect(B.types, type).toHaveProperty([type]);
    // (A wave mission has none: SPIT, on its own area's roads.)
    const spit = roadGraph(JSON.parse(readFileSync('areas/luebeck-1985/network.json', 'utf8')).roads);
    expect(frontViewOf(startMission(spit, B, MISSIONS['luebeck-1']!).battle)).toBeNull();
  });
});
