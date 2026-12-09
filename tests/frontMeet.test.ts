/**
 * The video game's tests: the front's meeting (src/rules/frontMeet.ts; the build plan 2's A5), on front-4 (CROSSROADS
 * on the moving front) and the real ground: no line, no held ground and nothing worn or won until our platoons and
 * the enemy's column meet on the road; the line then forms where they met, across every stretch, and both columns fan
 * out; where it forms follows what happened to the enemy's column before; left alone the mission is lost.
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
import { depthOf, frameOf } from '../src/rules/frontFrame';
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
    runFor(s, b, 40);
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

  it('forms the line where the heads come within a tank’s reach, across every stretch, and both columns fan out', () => {
    const { battle: s, balance: b } = start(), f = b.front!, q = frameOf(f);
    let apart = Infinity, mid = 0;
    for (let k = 0; k < 300 * 50 && s.front!.isForming; k++) {
      const heads = frontViewOf(s)!.meeting;
      if (heads) { apart = Math.hypot(heads.ours.x - heads.theirs.x, heads.ours.y - heads.theirs.y); mid = (depthOf(f, q, heads.ours.x, heads.ours.y) + depthOf(f, q, heads.theirs.x, heads.theirs.y)) / 2; }
      runFor(s, b, 1 / 50);
    }
    const front = s.front!;
    expect(front.isForming).toBeUndefined();
    // (The step before, the heads were still just out of reach; the line stands half a gap short of their middle.)
    expect(apart).toBeGreaterThan(f.fire.range);
    expect(apart).toBeLessThan(f.fire.range + 1);
    expect(new Set(front.line).size).toBe(1);
    expect(front.line[0]! + f.theirs.gap / 2).toBeCloseTo(mid, 0);
    // (Every tank on the map has its stretch and place; each stretch has both sides' tanks.)
    const ours = front.ours.filter(t => t.along === undefined), theirs = s.vehicles.filter(v => v.at);
    expect(front.ours.filter(t => t.along !== undefined && t.along >= 0)).toEqual([]);
    for (let k = 0; k < f.stretches; k++) {
      expect(ours.filter(t => t.stretch === k).length).toBe(ours.length / f.stretches);
      expect(theirs.filter(v => v.stretch === k).length).toBe(theirs.length / f.stretches);
    }
    const view = frontViewOf(s)!;
    expect(view.meeting).toBeUndefined();
    expect([view.stretches.length, view.held.length]).toEqual([f.stretches, 2 * f.stretches + 2]);
  });

  it('forms the line further forward when the enemy’s first column was knocked out on its way; the same every run', () => {
    const plain = start(), again = start(), struck = start();
    expect(untilFormed(plain.battle, plain.balance) && untilFormed(again.battle, again.balance)).toBe(true);
    expect(again.battle.front!.line).toEqual(plain.battle.front!.line);
    expect(again.battle.time).toBe(plain.battle.time);
    runFor(struck.battle, struck.balance, 40);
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
