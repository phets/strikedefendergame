/**
 * The video game's tests: the front's counter-attack column (src/rules/frontArrive.ts, src/rules/front.ts cutBulges;
 * the build plan 2's A4), on front-1's five stretches held still: it chooses the shoulder of our bulge and its cue is
 * the marks' `counter` (its aim and the base it would cut); once it stands in the shoulder's line our tanks on the
 * bulge give up; knocked out on its way it cuts nothing; with no bulge it keeps looking, then joins as any column.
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
import { frontReportOf } from '../src/game/frontReport';
import { pointOf } from '../src/rules/frontFrame';
import type { ColumnCue } from '../src/ui/columnCues';
import { makeArea, type AreaFile } from '../src/area/area';
import { MISSIONS } from '../src/missions';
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
  it('chooses the shoulder of our bulge, and its cue is the aim and the base it would cut', () => {
    const { battle: s, balance: b } = start(BULGE);
    runFor(s, b, 3);
    expect(s.front!.joins.e0).toBe(3);
    expect(s.front!.counters).toEqual({ e0: 2 });
    const cues: ColumnCue[] = columnCuesOf(s), [cue] = cues, f = b.front!;
    expect(cues.length).toBe(1);
    expect([cue!.kind, cue!.stretch]).toEqual(['counter', 3]);
    // (Stretch 2 runs from 100 m left of the axis to 100 m right of it; stretch 3 is on its right.)
    const near = pointOf(f, 90, 100), far = pointOf(f, 110, -100);
    for (const [got, want] of [[cue!.to, near], [cue!.cut![1], near], [cue!.cut![0], far]] as const) { expect(got.x).toBeCloseTo(want.x, 3); expect(got.y).toBeCloseTo(want.y, 3); }
  });

  it('cuts the bulge off once it stands in the shoulder’s line: our tanks on it give up, no others', () => {
    const { battle: s, balance: b } = start(BULGE);
    runFor(s, b, 150);
    expect(s.vehicles.filter(v => v.wave === 0 && v.at && v.stretch === 3).length).toBeGreaterThan(0);
    const ours = s.front!.ours;
    expect(ours.filter(t => t.stretch === 2).every(t => t.hp <= 0)).toBe(true);
    expect(ours.filter(t => t.stretch !== 2).every(t => t.hp > 0)).toBe(true);
    expect(s.front!.gaveUp.filter(g => g.ours).map(g => g.id).sort()).toEqual(ours.filter(t => t.stretch === 2).map(t => t.id).sort());
    expect(s.front!.counters).toEqual({});
    expect(columnCuesOf(s)).toEqual([]);
  });

  it('is reported to the shot tools with the give-ups by side, each given-up tank marked', () => {
    const { battle: s, balance: b } = start(BULGE);
    runFor(s, b, 150);
    const report = frontReportOf(s)!, cut = s.front!.ours.filter(t => t.stretch === 2).map(t => t.id).sort();
    expect(report.gaveUpBy).toEqual({ ours: cut.length, theirs: 0 });
    expect(report.gaveUp).toBe(cut.length);
    expect(report.tanks.filter(t => t.gaveUp).map(t => [t.id, t.side])).toEqual(cut.map(id => [id, 'ours']));
    // (An enemy vehicle that gave up counts on its own side.)
    const v = s.vehicles.find(q => q.at && q.hp > 0)!;
    s.front!.gaveUp.push({ id: v.id, x: v.at!.x, y: v.at!.y, t: s.time });
    const after = frontReportOf(s)!;
    expect(after.gaveUpBy).toEqual({ ours: cut.length, theirs: 1 });
    expect(after.tanks.find(t => t.id === v.id)).toMatchObject({ side: 'theirs', gaveUp: true });
  });

  it('cuts nothing when it is knocked out on its way', () => {
    const { battle: s, balance: b } = start(BULGE);
    runFor(s, b, 3);
    for (const v of s.vehicles) if (v.wave === 0) v.hp = 0;
    runFor(s, b, 150);
    expect(s.front!.ours.every(t => t.hp > 0)).toBe(true);
    expect(s.front!.gaveUp).toEqual([]);
    expect(s.front!.counters).toEqual({});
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
    expect(s.front!.gaveUp).toEqual([]);
  });
});
