/**
 * The video game's tests: the ground vehicles' drawn heading (src/game/drawnHeading.ts; the owner, 2026-12-15: the
 * tanks snapped to each new leg's heading at a bend). The hull eased round a 90° bend with no snap, turning before the
 * corner and done after it; a stopped vehicle keeps its heading; the turn rate capped by the battle's clock (paused,
 * nothing turns); a jump of the clock sets it.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { placeAlong, routeOf } from '../src/rules/road';
import { chordHalf, chordHeading, createDrawnHeadings, DRAWN_TURN } from '../src/game/drawnHeading';

const BODY = 5.7, SPEED = 12, DT = 1 / 60;
/** North 200 m, then east 200 m: one 90° bend at 200 m along. */
const BEND = routeOf([[0, 0], [0, 200], [200, 200]]);
const turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** A T-72 driven round BEND at SPEED, a frame every DT: its drawn heading at each frame, with its along. */
function drive(from: number, to: number) {
  const headings = createDrawnHeadings(), out: { along: number; heading: number }[] = [];
  for (let t = 0, along = from; along <= to; t += DT, along += SPEED * DT) {
    const own = placeAlong(BEND, along).heading;
    out.push({ along, heading: headings.of('v1', 't72', chordHeading(BEND, along, chordHalf(BODY), own), t) });
  }
  return out;
}

describe('the drawn heading round a bend', () => {
  const run = drive(150, 250);

  it('never snaps: each frame turns at most the tracked rate', () => {
    for (let k = 1; k < run.length; k++) expect(Math.abs(turn(run[k - 1]!.heading, run[k]!.heading))).toBeLessThanOrEqual(DRAWN_TURN.tracked * DT + 1e-9);
  });

  it('goes from north to east, starting before the corner and done after it', () => {
    expect(run[0]!.heading).toBeCloseTo(0, 6);
    expect(run[run.length - 1]!.heading).toBeCloseTo(Math.PI / 2, 6);
    const starts = run.find(p => Math.abs(p.heading) > 0.01)!.along, ends = run.find(p => Math.abs(p.heading - Math.PI / 2) < 0.01)!.along;
    expect(starts).toBeLessThan(200);
    expect(ends).toBeGreaterThan(200);
    // (Halfway round about at the corner itself.)
    const half = run.find(p => p.heading >= Math.PI / 4)!.along;
    expect(Math.abs(half - 200)).toBeLessThan(4);
  });

  it('turns gradually: at least half a second for the 90°', () => {
    const turning = run.filter(p => p.heading > 0.01 && p.heading < Math.PI / 2 - 0.01).length * DT;
    expect(turning).toBeGreaterThan(0.5);
  });
});

describe('the drawn heading at rest and on a jump of its target', () => {
  it('a stopped vehicle keeps its heading', () => {
    const headings = createDrawnHeadings(), along = 197, target = chordHeading(BEND, along, chordHalf(BODY), 0);
    let h = 0;
    for (let t = 0; t < 5; t += DT) h = headings.of('v1', 't72', target, t);
    for (let t = 5; t < 10; t += DT) expect(headings.of('v1', 't72', target, t)).toBe(h);
  });

  it('an about-turn at the capped rate, tracked slower than wheeled', () => {
    const headings = createDrawnHeadings();
    headings.of('tank', 't72', 0, 0);
    headings.of('car', 'uaz', 0, 0);
    let tank = 0, car = 0;
    for (let k = 1; k <= 30; k++) { tank = headings.of('tank', 't72', Math.PI - 0.01, k * DT); car = headings.of('car', 'uaz', Math.PI - 0.01, k * DT); }
    expect(tank).toBeCloseTo(DRAWN_TURN.tracked * 0.5, 6);
    expect(car).toBeCloseTo(DRAWN_TURN.wheeled * 0.5, 6);
  });

  it('paused (the clock still), nothing turns; a jump of the clock sets it', () => {
    const headings = createDrawnHeadings();
    headings.of('v1', 't72', 0, 10);
    expect(headings.of('v1', 't72', 1.5, 10)).toBe(0);
    expect(headings.of('v1', 't72', 1.5, 10)).toBe(0);
    expect(headings.of('v1', 't72', 1.5, 10 + DRAWN_TURN.jumpS + 1)).toBe(1.5);
    expect(headings.of('v1', 't72', 0.5, 2)).toBe(0.5);
  });
});
