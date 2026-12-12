/**
 * The video game's tests: the front's counter-attack column (src/rules/frontArrive.ts; the build plan 2's A4), on
 * front-1's five stretches held still: it chooses the shoulder of our bulge and its cue is the marks' `counter` (its
 * aim at the bulge's corner); standing in the shoulder's line it keeps the group there from falling back; with no
 * bulge it keeps looking, then joins as any column.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import type { Balance } from '../src/rules/spec';
import { roadGraph } from '../src/rules/roadGraph';
import { startMission, type Mission } from '../src/rules/mission';
import { columnCuesOf } from '../src/rules/frontArrive';
import { pointOf } from '../src/rules/frontFrame';
import type { ColumnCue } from '../src/ui/columnCues';
import { makeArea, type AreaFile } from '../src/area/area';
import { MISSIONS } from '../src/missions';
import { stepBattle } from '../src/rules/step';
import { runFor } from './support/battle';

const B = balance as unknown as Balance, DIR = 'areas/pointalpha-1985';
const graph = roadGraph(JSON.parse(readFileSync(`${DIR}/network.json`, 'utf8')).roads);
const area = makeArea(JSON.parse(readFileSync(`${DIR}/ground.json`, 'utf8')) as AreaFile, gunzipSync(readFileSync(`${DIR}/ground.bin`)));
const m = MISSIONS['front-1']!, plan = m.front!, FLANK = B.frontRules!.shape.flank;

/** front-1 with our line at `at` on each stretch, held still, its tanks' shots doing nothing, no platoon of ours, and one counter-attack column that
 * chooses as soon as it is on the map. */
function withCounter(at: number[]): Mission {
  return { ...m, waves: { ...m.waves, first: 1, list: [{ entry: 'east', mix: ['t72', 't72', 't72'], counter: true }, { entry: 'east', mix: ['t72'], before: 1e6 }] },
    front: { ...plan, ours: { ...plan.ours, at, arrive: { ...plan.ours.arrive!, first: 1e9 } }, move: { ...B.frontRules!.move, step: 0, max: 1e-9, free: 1e-9 }, fire: { ...B.frontRules!.fire, damage: 0 }, join: { choose: 1e5, leave: B.frontRules!.join.leave } } };
}
const start = (at: number[]) => startMission(graph, B, withCounter(at), undefined, [], area);
/** A bulge on stretch 2, our line furthest behind on stretch 3. */
const BULGE = [100, 110, 180, 90, 100];

describe('the front’s counter-attack column', () => {
  it('chooses the shoulder of our bulge, and its cue is its aim at the bulge’s corner', () => {
    const { battle: s, balance: b } = start(BULGE);
    runFor(s, b, 3);
    expect(s.front!.joins.e0).toBe(3);
    expect(s.front!.counters).toEqual({ e0: 2 });
    const cues: ColumnCue[] = columnCuesOf(s), [cue] = cues, f = b.front!;
    expect(cues.length).toBe(1);
    expect([cue!.kind, cue!.stretch]).toEqual(['counter', 3]);
    // (Stretch 2 runs from 100 m left of the axis to 100 m right of it; stretch 3 is on its right.)
    const near = pointOf(f, 90, 100);
    expect(cue!.to.x).toBeCloseTo(near.x, 3);
    expect(cue!.to.y).toBeCloseTo(near.y, 3);
  });

  it('joins as any column when no stretch of ours stands a flank past its neighbour', () => {
    const { battle: s, balance: b } = start([100, 100, 100 + FLANK - 1, 100, 100]);
    // (It keeps looking for a bulge while it drives: no stretch chosen, no cue; then it joins the line.)
    runFor(s, b, 3);
    expect(s.front!.joins.e0).toBeUndefined();
    expect(columnCuesOf(s)).toEqual([]);
    runFor(s, b, 150);
    expect(s.front!.counters).toBeUndefined();
    expect(s.vehicles.filter(v => v.wave === 0 && v.at).length).toBe(3);
  });

  it('keeps the shoulder’s group from falling back while it stands in its line, ours on two sides or not', () => {
    // (No count moves a stretch, `step` 0: only the falling back would. The shoulder, stretch 3, has ours on it and
    // the bulge a flank past it beside it: without the column its group falls back.)
    const mission = withCounter(BULGE), { battle: s, balance: b } = startMission(graph, B, { ...mission, front: { ...mission.front!, move: { ...B.frontRules!.move, step: 0, free: 1e-9 } } }, undefined, [], area);
    runFor(s, b, 150);
    expect(s.vehicles.filter(v => v.wave === 0 && v.stretch === 3 && v.hp > 0).length).toBeGreaterThan(0);
    stepBattle(s, b);
    expect(s.front!.flow[3]).toBe(0);
    for (const v of s.vehicles) if (v.wave === 0) v.hp = 0;
    stepBattle(s, b);
    expect(s.front!.flow[3]).toBe(1);
  });
});
