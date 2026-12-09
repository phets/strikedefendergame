/**
 * The video game's tests: the moving front (src/rules/front.ts; the build plan's G1 to G3): the front mission's two
 * lines at the start, on its stretches clear of the roads, the view the picture reads, a forecast's copy equal to the
 * battle; the fight shot by shot at its pace, a call on our own tanks forecast as it lands; a stretch moved by the
 * count of tanks; the mission won with all the ground ours and lost by a player who does nothing.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import type { Balance } from '../src/rules/spec';
import { cloneBattle, type Battle } from '../src/rules/state';
import { forecastFriendly } from '../src/rules/forecast';
import { orderStrike } from '../src/rules/order';
import { outcomeOf } from '../src/rules/mission';
import { stepBattle } from '../src/rules/step';
import { roadGraph } from '../src/rules/roadGraph';
import { startMission } from '../src/rules/mission';
import { frontViewOf, LAND_STEP_M } from '../src/rules/front';
import { vehiclePlace } from '../src/rules/vehicles';
import { makeArea, type AreaFile } from '../src/area/area';
import { CHAPTERS, CHAPTER_OF, MISSIONS } from '../src/missions';
import { runFor, STEPS_PER_SECOND } from './support/battle';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const graph = roadGraph(JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')).roads);
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)));
const m = MISSIONS['front-1']!, f = m.front!;
const start = () => startMission(graph, B, m, undefined, [], area);

/** How far point `p` is along the front's axis and across it, m. */
function inStrip(p: { x: number; y: number }) {
  const dx = f.to[0] - f.from[0], dy = f.to[1] - f.from[1], length = Math.hypot(dx, dy), x = p.x - f.from[0], y = p.y - f.from[1];
  return { depth: (x * dx + y * dy) / length, across: (x * dy - y * dx) / length };
}

describe('the front mission’s two lines at the start', () => {
  it('stands every tank on its stretch, ours short of theirs, facing each other', () => {
    const { battle: s } = start(), ours = s.front!.ours, theirs = s.vehicles;
    expect(ours.length).toBe(f.stretches * f.ours.each);
    expect(theirs.length).toBe(f.stretches * f.theirs.each);
    expect(s.front!.line).toEqual(Array.from({ length: f.stretches }, () => f.ours.at));
    for (const [list, depth] of [[ours, f.ours.at], [theirs.map(v => ({ ...vehiclePlace(s, v), id: v.id, stretch: v.stretch! })), f.ours.at + f.theirs.gap]] as const) for (const t of list) {
      const at = inStrip(t), left = (t.stretch - f.stretches / 2) * f.width;
      // (Moved off a road at most a few tens of metres: still its stretch's, still its side's.)
      expect(Math.abs(at.depth - depth), t.id).toBeLessThan(f.theirs.gap / 2);
      expect(at.across, t.id).toBeGreaterThan(left - 40);
      expect(at.across, t.id).toBeLessThan(left + f.width + 40);
    }
    const heading = Math.atan2(f.to[0] - f.from[0], f.to[1] - f.from[1]);
    for (const t of ours) expect(t.heading).toBeCloseTo(heading, 9);
    for (const v of theirs) { expect(v.type).toBe(f.theirs.type); expect(vehiclePlace(s, v).heading).toBeCloseTo(heading + Math.PI, 9); }
  });

  it('keeps every tank off the columns’ road and apart from the others', () => {
    const { battle: s, balance: b } = start(), all = [...s.front!.ours, ...s.vehicles.map(v => vehiclePlace(s, v))];
    const road = s.routes[0]!.pts;
    for (const t of all) {
      expect(Math.min(...road.map(([x, y]) => Math.hypot(x - t.x, y - t.y)))).toBeGreaterThanOrEqual(f.clear);
      expect(all.filter(q => q !== t && Math.hypot(q.x - t.x, q.y - t.y) < 2 * b.column.body).length).toBe(0);
    }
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
    runFor(s, b, 30);
    runFor(other, b, 30);
    const c = cloneBattle(s);
    expect(c.front).toEqual(s.front);
    expect(c.front).not.toBe(s.front);
    expect(c.vehicles).toEqual(s.vehicles);
    expect(other.front).toEqual(s.front);
    expect(other.vehicles).toEqual(s.vehicles);
  });
});

/** The enemy's line tanks of battle `s` on stretch `k` (all of them when not given). */
const lineTanks = (s: Battle, k?: number) => s.vehicles.filter(v => v.stretch !== undefined && (k === undefined || v.stretch === k));

describe('the two lines’ fight', () => {
  it('trades shot for shot: three against three standing, each side’s first tank lost between 60 and 90 s, together', () => {
    const { battle: s, balance: b } = start();
    let ours = 0, theirs = 0;
    for (let k = 0; k < 120 * STEPS_PER_SECOND && !(ours && theirs); k++) {
      stepBattle(s, b);
      if (!ours && s.front!.ours.some(t => t.stretch === 2 && t.hp <= 0)) ours = s.time;
      if (!theirs && lineTanks(s, 2).some(v => v.hp <= 0)) theirs = s.time;
    }
    expect(ours).toBeGreaterThan(60);
    expect(ours).toBeLessThan(90);
    expect(theirs).toBe(ours);
    // A tank knocked out stays where it fell, the enemy's paid for, and every shot kept its two ends for the picture.
    expect(s.kills).toBeGreaterThan(0);
    expect(s.money).toBeGreaterThan(b.economy!.start);
    for (const q of s.unitShots) { expect(q.from).toBeDefined(); expect(q.to).toBeDefined(); }
  });

  it('takes a whole shot from a tank that drives, half from one that stands', () => {
    const { battle: s, balance: b } = start(), t = s.front!.ours.find(q => q.stretch === 2)!;
    // Stretch 2's enemy gone but one, far ahead: our three drive after their line under its fire.
    lineTanks(s, 2).slice(1).forEach(v => { v.hp = 0; });
    runFor(s, b, 20);
    const driving = s.front!.ours.filter(q => q.stretch === 2).reduce((n, q) => n + (100 - q.hp), 0);
    expect(t.isMoving).toBe(true);
    // (Six shots in 20 s at 4 s apart; standing they would cost 6 each, driving 12.)
    expect(driving % f.fire.damage).toBe(0);
    expect(driving).toBeGreaterThan(0);
    const still = start();
    runFor(still.battle, still.balance, 20);
    expect(100 - still.battle.front!.ours.find(q => q.stretch === 2)!.hp).toBe(f.fire.damage * f.fire.standing * 5);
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
    b.position.hold = s.hold = s.holds[0] = 1e9;
    lineTanks(s).forEach(v => { v.hp = 0; });
    runFor(s, b, 60);
    expect(outcomeOf(s, m)).toBeUndefined();
    for (let k = 0; k < 10 * 60 * STEPS_PER_SECOND && !outcomeOf(s, m); k++) stepBattle(s, b);
    expect(outcomeOf(s, m)).toBe('won');
    const far = Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1]) - f.won;
    for (const d of s.front!.line) expect(d).toBeCloseTo(far, 3);
  });

  it('is lost by a player who does nothing, and by the enemy’s line pushed onto our edge', () => {
    const idle = start();
    for (let k = 0; k < 30 * 60 * STEPS_PER_SECOND && !outcomeOf(idle.battle, m); k++) stepBattle(idle.battle, idle.balance);
    expect(outcomeOf(idle.battle, m)).toBe('lost');
    // Our tanks gone and no column sent: the enemy's line comes on to our edge and wears the post's hold alone.
    const { battle: s, balance: b } = start();
    s.nextColumn = Infinity;
    s.front!.ours.forEach(t => { t.hp = 0; });
    for (let k = 0; k < 10 * 60 * STEPS_PER_SECOND && !outcomeOf(s, m); k++) stepBattle(s, b);
    expect(outcomeOf(s, m)).toBe('lost');
    expect(s.sent).toBe(0);
  });
});

describe('the front mission’s place in the game', () => {
  it('is a trial chapter’s: off the game’s chapters, its tank types rows of the table', () => {
    expect(CHAPTERS.includes(CHAPTER_OF['front-1']!)).toBe(false);
    for (const type of [f.ours.type, f.theirs.type]) expect(B.types, type).toHaveProperty([type]);
    expect(frontViewOf(startMission(graph, B, MISSIONS['geisa-1']!).battle)).toBeNull();
  });
});
