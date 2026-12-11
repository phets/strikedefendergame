/**
 * The unit shelf's cut-outs in the foam (in the strike video game; src/ui/shelf/cutOut.ts, the owner's "olive rail,
 * foam, DYMO" of 2026-12-11): the path round a cut-out's edge, the projector's timer along it, a model laid to fit, and
 * a DYMO strip cut to its text (src/ui/shelf/dymo.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { CUT, edgePath, fitScale, timerLight, writeTimer } from '../src/ui/shelf/cutOut';
import { tapeShare } from '../src/ui/shelf/dymo';

const LINE = { ticks: 0, track: 0, soft: 0.01 };

describe("a cut-out's edge", () => {
  const path = edgePath(CUT.halfW, CUT.halfD, CUT.r, 8);
  it('starts and ends at the back edge’s middle, its share running 0 to 1 and never back', () => {
    expect(path[0]).toMatchObject({ x: 0, z: -CUT.halfD, s: 0 });
    expect(path.at(-1)).toMatchObject({ x: 0, z: -CUT.halfD, s: 1 });
    for (let k = 1; k < path.length; k++) expect(path[k]!.s).toBeGreaterThanOrEqual(path[k - 1]!.s);
  });
  it('runs clockwise seen from above: right first, then the front, then left', () => {
    const at = (s: number) => path.find(p => p.s >= s)!;
    expect(at(0.1).x).toBeGreaterThan(0);
    expect(at(0.5).z).toBeGreaterThan(0);
    expect(at(0.8).x).toBeLessThan(0);
  });
  it('is as long as a rounded box’s outline', () => {
    const run = path.slice(1).reduce((sum, p, k) => sum + Math.hypot(p.x - path[k]!.x, p.z - path[k]!.z), 0);
    const exact = 4 * (CUT.halfW + CUT.halfD) - 8 * CUT.r + 2 * Math.PI * CUT.r;
    expect(run).toBeCloseTo(exact, 3);
  });
  it('has outward normals of unit length', () => {
    for (const p of path) expect(Math.hypot(p.nx, p.nz)).toBeCloseTo(1, 6);
    expect(path[0]!.nz).toBe(-1);
  });
});

describe("the projector's timer round the cut-out", () => {
  it('lights nothing with no timer running', () => {
    for (const s of [0, 0.3, 0.99]) expect(timerLight(s, 0, LINE)).toBe(0);
  });
  it('lights the edge up to its fill from the back edge’s middle, the rest dark', () => {
    expect(timerLight(0.1, 0.4, LINE)).toBe(1);
    expect(timerLight(0.39, 0.4, LINE)).toBe(1);
    expect(timerLight(0.6, 0.4, LINE)).toBe(0);
  });
  it('fills more of the edge as the time runs (never less)', () => {
    const lit = (fill: number) => { const out = new Uint8Array(256); writeTimer(out, fill, LINE); return out.reduce((a, b) => a + b, 0); };
    let was = -1;
    for (const fill of [0.05, 0.2, 0.5, 0.8, 1]) { const now = lit(fill); expect(now).toBeGreaterThan(was); was = now; }
    expect(lit(1)).toBe(256 * 255);
  });
  it('shows the part still to come faint when its look has a track', () => {
    expect(timerLight(0.9, 0.3, { ticks: 0, track: 0.15, soft: 0.01 })).toBeCloseTo(0.15);
  });
  it('breaks into dashes when its look has ticks', () => {
    const look = { ticks: 24, track: 0, soft: 0.01 }, step = 1 / 24;
    expect(timerLight(step * 0.3, 1, look)).toBe(1);
    expect(timerLight(step * 0.85, 1, look)).toBe(0);
  });
});

describe('a model laid in its cut-out', () => {
  it('fits a long model by its length and a wide one by its span, never grown', () => {
    const long = fitScale(0.2, 0.4), wide = fitScale(0.4, 0.3);
    expect(0.4 * long).toBeLessThanOrEqual(2 * CUT.halfW);
    expect(0.4 * wide).toBeLessThanOrEqual(2 * CUT.halfD);
    expect(fitScale(0.05, 0.05)).toBe(1);
  });
});

describe('a DYMO strip', () => {
  it('is cut to its text: longer for more letters, never under its least, never over the card', () => {
    expect(tapeShare(3, 181)).toBeLessThan(tapeShare(8, 181));
    expect(tapeShare(0, 181)).toBeGreaterThan(0.2);
    expect(tapeShare(40, 181)).toBe(1);
  });
});
