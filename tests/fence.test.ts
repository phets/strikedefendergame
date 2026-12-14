/**
 * The video game's tests: the border fence broken where a vehicle drives through it (src/rules/fence.ts; the owner,
 * 2026-12-14). On BORDER (geisa-hold, the Point Alpha table with the area's border) left alone: each crossing of the
 * border's line is kept where and when it happened, on the line, the same every run; and the record stops and slows
 * nobody (the battle steps the same with the border's lines taken away from the fence's watch). The picture's side
 * (src/render/props/fenceFall.ts): the panels the way passes through, as wide as the vehicle, fall the way it drove,
 * and lie flat.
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
import { startMission } from '../src/rules/mission';
import { stepBattle } from '../src/rules/step';
import { makeArea, type AreaFile, type Road } from '../src/area/area';
import { MISSIONS } from '../src/missions';
import { FALL, fallsOf, tipOf } from '../src/render/props/fenceFall';
import type { PropPlace } from '../src/render/props/propPlacement';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const roads = (JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')) as { roads: Road[] }).roads;
const border = (JSON.parse(readFileSync(`${DIR}/border.json`, 'utf8')) as { lines: [number, number][][] }).lines;
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)), roads, [], {}, [], {}, border);
const m = MISSIONS['geisa-hold']!;

/** geisa-hold left alone for `seconds`; `isWatched` false: the fence's watch given no lines. */
function run(seconds: number, isWatched = true): { s: Battle } {
  const { battle: s, balance: b } = startMission(roadGraph(roads), B, m, undefined, [], area);
  if (!isWatched) delete b.front!.fence;
  for (let k = 0; k < seconds * 50; k++) stepBattle(s, b);
  return { s };
}

/** How far (x, y) is from the border's nearest line, m. */
function offBorder(x: number, y: number): number {
  let least = Infinity;
  for (const l of border) for (let k = 1; k < l.length; k++) {
    const [px, py] = l[k - 1]!, [qx, qy] = l[k]!, dx = qx - px, dy = qy - py, t = Math.max(0, Math.min(1, ((x - px) * dx + (y - py) * dy) / (dx * dx + dy * dy)));
    least = Math.min(least, Math.hypot(px + dx * t - x, py + dy * t - y));
  }
  return least;
}

describe('the border fence', () => {
  it('keeps each crossing on the border’s line, when it happened, the same every run, and stops nobody', () => {
    const { s } = run(500), again = run(500).s, unwatched = run(500, false).s;
    const breaks = s.fenceBreaks ?? [];
    expect(breaks.length).toBeGreaterThan(0);
    for (const q of breaks) {
      expect(offBorder(q.x, q.y)).toBeLessThan(1e-6);
      expect(q.t).toBeGreaterThan(0);
      expect(q.t).toBeLessThanOrEqual(s.time);
    }
    expect(breaks.map(q => q.t)).toEqual([...breaks.map(q => q.t)].sort((a, b) => a - b));
    expect(again.fenceBreaks).toEqual(breaks);
    // (A record only: every vehicle where it would be without it.)
    expect(unwatched.fenceBreaks).toBeUndefined();
    expect(JSON.stringify({ ...unwatched, cfg: undefined, routes: undefined })).toBe(JSON.stringify({ ...s, fenceBreaks: undefined, cfg: undefined, routes: undefined }));
  });

  it('lays flat the panels a crossing went through, as wide as the vehicle, the way it drove', () => {
    // A straight fence along x (+X its run: `turn` 0), a panel every 3 m; a vehicle 7 m wide crossing it northward.
    const fence: PropPlace[] = Array.from({ length: 20 }, (_, k) => ({ kit: 'border', piece: 'border_fence', x: k * 3 - 30, y: 4, turn: 0 }));
    const falls = fallsOf(fence, [{ x: 0, y: 0, t: 10, heading: 0, width: 7 }], new Map());
    // (Panels from -6 to 6 m: those whose run comes within 3.5 m of its way.)
    expect([...falls.keys()].sort((a, b) => a - b)).toEqual([8, 9, 10, 11]);
    const fall = falls.get(10)!;
    // (North is the kit's back: turn 0 puts its front, +Z, toward the south.)
    expect(fall.way).toBe(-1);
    expect(fall.t).toBeCloseTo(10 + 4 / 8, 6);
    expect(tipOf(fall, fall.t - 1)).toBe(0);
    expect(Math.abs(tipOf(fall, fall.t + FALL.s / 2))).toBeLessThan(FALL.flat / 2);
    expect(tipOf(fall, fall.t + 60)).toBeCloseTo(-FALL.flat, 9);
    // (The fence 50 m on from the border's line, as on the Geisa table: still the panels the way meets, then.)
    const far = fallsOf(fence.map(p => ({ ...p, y: 50 })), [{ x: 0, y: 0, t: 10, heading: 0, width: 7 }], new Map());
    expect([...far.keys()].sort((a, b) => a - b)).toEqual([8, 9, 10, 11]);
    expect(far.get(9)!.t).toBeCloseTo(10 + 50 / 8, 6);
    // (None where the way meets no fence within reach.)
    expect(fallsOf(fence, [{ x: 0, y: 0, t: 10, heading: Math.PI / 2, width: 7 }], new Map()).size).toBe(0);
  });
});
