/**
 * The video game's tests: the front's meeting (src/rules/frontMeet.ts; the build plan 2's A5), on front-4 (CROSSROADS
 * on the moving front) and the real ground: no line, no held ground and nothing worn or won until our platoons and
 * the enemy's column meet on the road; the line then forms where they met, across every stretch, and both columns fan
 * out, fast enough that every stretch has its share of both sides within half a minute; before it forms, both columns
 * are on the map from the first seconds (each starts along its road) and each has its cue toward the meeting ground;
 * where it forms follows what happened to the enemy's column before; left alone the mission is lost.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import type { Balance } from '../src/rules/spec';
import type { Battle } from '../src/rules/state';
import { roadGraph } from '../src/rules/roadGraph';
import { outcomeOf, startMission } from '../src/rules/mission';
import { loadMission } from '../src/rules/dataFiles';
import { frontInside, frontViewOf, isFrontWon } from '../src/rules/front';
import { columnCuesOf } from '../src/rules/frontArrive';
import { acrossOf, depthOf, frameOf, leftOf, pointOf } from '../src/rules/frontFrame';
import { closingCuesOf } from '../src/rules/frontMeet';
import { placeAlong } from '../src/rules/road';
import { makeArea, type AreaFile } from '../src/area/area';
import { CHAPTER_OF, CHAPTERS, MISSIONS } from '../src/missions';
import { runFor } from './support/battle';
import file from '../src/missions/front/m4.json';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const graph = roadGraph(JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')).roads);
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)));
const m = MISSIONS['front-4']!;
const start = () => startMission(graph, B, m, undefined, [], area);

/** Runs `s` until its line has formed (300 s at most); whether it has. */
function untilFormed(s: Battle, b: Balance): boolean {
  for (let k = 0; k < 300 && s.front!.isForming; k++) runFor(s, b, 1);
  return !s.front!.isForming;
}

describe('the front’s meeting', () => {
  it('has no line, no held ground and nothing worn or won until the two sides meet', () => {
    const { battle: s, balance: b } = start();
    expect(s.front!.isForming).toBe(true);
    expect(s.front!.ours).toEqual([]);
    expect(s.vehicles).toEqual([]);
    expect(frontViewOf(s)).toEqual({ held: [], stretches: [] });
    runFor(s, b, 30);
    // (Both sides drive on their roads: none in a line, none fired, the hold whole, no column's cue.)
    expect(s.front!.ours.length).toBeGreaterThan(0);
    expect(s.front!.ours.every(t => t.stretch < 0 && t.along !== undefined)).toBe(true);
    expect(s.vehicles.some(v => v.along >= 0)).toBe(true);
    expect(s.vehicles.every(v => !v.at && v.stretch === undefined)).toBe(true);
    expect(s.unitShots).toEqual([]);
    expect([s.hold, frontInside(s), isFrontWon(s), outcomeOf(s, m)]).toEqual([b.position.hold, 0, false, undefined]);
    expect(columnCuesOf(s)).toEqual([]);
    // (The picture reads an empty front, and the two heads nearest each other.)
    const view = frontViewOf(s)!, lead = s.front!.ours[0]!;
    expect([view.held, view.stretches]).toEqual([[], []]);
    expect(view.meeting!.ours).toEqual({ x: lead.x, y: lead.y });
    expect(Math.hypot(view.meeting!.ours.x - view.meeting!.theirs.x, view.meeting!.ours.y - view.meeting!.theirs.y)).toBeGreaterThan(b.front!.fire.range);
  });

  it('has both columns on the map from the first seconds, each already along its road', () => {
    const { battle: s, balance: b } = start(), f = b.front!;
    runFor(s, b, m.waves.first + 1);
    // (The enemy's first column and our platoons start `ahead` m along their roads; a later column starts at its entry.)
    expect(s.vehicles[0]!.along).toBeCloseTo(m.waves.ahead! + b.column.speed * 1, 0);
    expect(s.front!.ours[0]!.along).toBeCloseTo(f.ours.arrive!.ahead! + b.column.speed * 1, 0);
    expect(frontViewOf(s)!.meeting).toBeDefined();
    runFor(s, b, 72);
    expect(s.vehicles.some(v => v.wave === 1)).toBe(true);
    expect(Math.max(...s.vehicles.filter(v => v.wave === 1).map(v => v.along))).toBeLessThan(m.waves.ahead! / 2);
  });

  it('gives each closing column its cue, from its head to where its line would stand; none once the line has formed', () => {
    const { battle: s, balance: b } = start(), f = b.front!, q = frameOf(f);
    expect([closingCuesOf(s, 'ours'), closingCuesOf(s, 'theirs')]).toEqual([[], []]);
    runFor(s, b, 10);
    const heads = frontViewOf(s)!.meeting!, [ours] = closingCuesOf(s, 'ours'), [theirs] = closingCuesOf(s, 'theirs');
    expect([ours!.kind, ours!.from, theirs!.kind, theirs!.from]).toEqual(['join', heads.ours, 'join', heads.theirs]);
    // (Ours ends half a gap short of the heads' middle, the enemy's a gap beyond it, both on the stretch by the road;
    // each column drives toward its arrow's end.)
    const mid = (depthOf(f, q, heads.ours.x, heads.ours.y) + depthOf(f, q, heads.theirs.x, heads.theirs.y)) / 2;
    expect(depthOf(f, q, ours!.to.x, ours!.to.y)).toBeCloseTo(mid - f.theirs.gap / 2, 6);
    expect(depthOf(f, q, theirs!.to.x, theirs!.to.y)).toBeCloseTo(mid + f.theirs.gap / 2, 6);
    expect([ours!.stretch, theirs!.stretch]).toEqual([f.stretches - 1, f.stretches - 1]);
    expect(Math.cos(ours!.heading)).toBeLessThan(0);
    expect(Math.cos(theirs!.heading)).toBeGreaterThan(0);
    // (The line then forms within 40 m of where the arrows said, a head start before.)
    expect(untilFormed(s, b)).toBe(true);
    expect(Math.abs(s.front!.line[0]! - (mid - f.theirs.gap / 2))).toBeLessThan(40);
    expect([closingCuesOf(s, 'ours'), closingCuesOf(s, 'theirs')]).toEqual([[], []]);
  });

  it('fans both columns out fast: every stretch has one of each side in its place 40 s after the line forms', () => {
    /** How many stretches have a running tank of each side near its line (within 60 m of it along the strip, on the
     * stretch), 40 s after the line of mission `of` forms (each drives its own way round the woods and the houses). */
    const manned = (of: typeof m): number => {
      const { battle: s, balance: b } = startMission(graph, B, of, undefined, [], area), f = b.front!;
      untilFormed(s, b);
      runFor(s, b, 40);
      const front = s.front!, q = frameOf(f), isAt = (x: number, y: number, depth: number, k: number) => { const across = acrossOf(f, q, x, y) - leftOf(f, k); return Math.abs(depthOf(f, q, x, y) - depth) < 60 && across > 0 && across < f.width; };
      return front.line.filter((line, k) => front.ours.some(t => t.hp > 0 && t.stretch === k && isAt(t.x, t.y, line, k))
        && s.vehicles.some(v => v.hp > 0 && v.stretch === k && !!v.at && isAt(v.at.x, v.at.y, line + f.theirs.gap, k))).length;
    };
    expect(m.front!.move!.fan).toEqual({ speed: 28, for: 30 });
    expect(manned(m)).toBe(m.front!.stretches);
    // (Without the fan-out's own speed, at a joining tank's, the far stretches still stand empty then.)
    const slow = structuredClone(m);
    delete slow.front!.move!.fan;
    expect(manned(slow)).toBeLessThan(m.front!.stretches);
  });

  it('forms the line further forward when the enemy’s first column was knocked out on its way; the same every run', () => {
    const plain = start(), again = start(), struck = start();
    expect(untilFormed(plain.battle, plain.balance) && untilFormed(again.battle, again.balance)).toBe(true);
    expect(again.battle.front!.line).toEqual(plain.battle.front!.line);
    expect(again.battle.time).toBe(plain.battle.time);
    runFor(struck.battle, struck.balance, 30);
    for (const v of struck.battle.vehicles) v.hp = 0;
    expect(untilFormed(struck.battle, struck.balance)).toBe(true);
    expect(struck.battle.time).toBeGreaterThan(plain.battle.time);
    expect(struck.battle.front!.line[0]!).toBeGreaterThan(plain.battle.front!.line[0]! + 100);
  });

  it('keeps our platoons at their road’s end when no enemy comes, and forms no line', () => {
    const { battle: s, balance: b } = start();
    s.nextColumn = Infinity;
    runFor(s, b, 400);
    const road = b.front!.road!, end = placeAlong(road, road.length), lead = s.front!.ours[0]!;
    expect(s.front!.isForming).toBe(true);
    expect([lead.x, lead.y, lead.isMoving]).toEqual([end.x, end.y, false]);
  });

  it('is a trial mission beside the original CROSSROADS, lost when left alone', () => {
    expect(CHAPTER_OF['front-4']!.id).toBe('front');
    expect(CHAPTERS.some(c => c.missions.includes('front-4'))).toBe(false);
    expect(MISSIONS['geisa-2']!.front).toBeUndefined();
    const { battle: s, balance: b } = start();
    for (let k = 0; k < 900 && !outcomeOf(s, m); k++) runFor(s, b, 1);
    expect(outcomeOf(s, m)).toBe('lost');
  });

  it('is refused as data with a line at the start or without our platoons', () => {
    const bad = structuredClone(file) as { front: { ours: { each: number; arrive?: unknown } } };
    bad.front.ours.each = 2;
    delete bad.front.ours.arrive;
    expect(() => loadMission(bad, 'm4')).toThrow(/front\.ours\.each: 0 in a meeting[\s\S]*front\.ours\.arrive: a meeting needs our platoons/);
  });
});
