/**
 * The video game's tests: the yards' drives (src/render/houses/drives.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { drivesOf, openHedges, toDrive } from '../../src/render/houses/drives';

// A video game's yards' drives and the hedges opened for them (src/render/houses/drives.ts): every car has its way out.

/** A road along y = 0, 8 m wide: the distance to its edge. */
const roadAt = (_x: number, y: number) => Math.abs(y) - 4;
/** hedges.bin's layout of `runs` (each its points x, y), at height 300. */
const bin = (runs: number[][][]) => new Float32Array(runs.flatMap(r => [r.length, ...r.flatMap(([x, y]) => [x!, y!, 300])]));
/** The runs of a hedges.bin. */
const runsOf = (b: Float32Array) => { const out: number[][][] = []; for (let k = 0; k < b.length;) { const n = b[k++]!, r: number[][] = []; for (let j = 0; j < n; j++, k += 3) r.push([b[k]!, b[k + 1]!]); out.push(r); } return out; };

describe('the yards\' drives and the hedges\' openings', () => {
  it('runs a house\'s drive from its wall nearest the road straight to the road\'s edge', () => {
    const [d] = drivesOf([{ ring: [-5, 10, 5, 10, 5, 20, -5, 20] }], roadAt);
    expect(d!.ay).toBeCloseTo(10, 6);
    expect(Math.abs(d!.by)).toBeLessThan(4.6);
    expect(Math.abs(d!.bx - d!.ax)).toBeLessThan(0.5);
  });

  it('opens a hedge across a drive a gate\'s width, and where a track crosses it; leaves the rest whole', () => {
    const drive = drivesOf([{ ring: [-5, 10, 5, 10, 5, 20, -5, 20] }], roadAt);
    // (A hedge along the front, y = 7, from x −30 to 30; a track crossing it at x = 20, its own distance field.)
    const track = (x: number, y: number) => Math.min(roadAt(x, y), Math.abs(x - 20) - 1.5);
    const runs = runsOf(openHedges(bin([[[-30, 7], [30, 7]]]), drive, track));
    const pts = runs.flat();
    expect(pts.every(([x, y]) => toDrive(drive[0]!, x!, y!) >= 1.8)).toBe(true);
    expect(pts.every(([x]) => Math.abs(x! - 20) > 1.5)).toBe(true);
    // (Three pieces: west of the drive, between the drive and the track, east of the track.)
    expect(runs.length).toBe(3);
    expect(Math.min(...pts.map(([x]) => x!))).toBeCloseTo(-30, 6);
  });

  it('keeps a hedge beside a road whole: only a crossing opens it, never the road edge passing near (the lead on #422)', () => {
    // (A hedge 0.8 m off the road's edge, the edge's distance read off a 2 m grid: jittering by up to a metre.)
    const jitter = (x: number, y: number) => roadAt(x, y) + Math.sin(x * 2.3) * 0.75;
    const runs = runsOf(openHedges(bin([[[-40, 4.8], [40, 4.8]]]), [], jitter));
    expect(runs.length).toBe(1);
    expect(runs[0]!.length).toBe(81);
  });

  it('leaves no stump: a stub under 4 m between two openings goes with them', () => {
    const two = drivesOf([{ ring: [-5, 10, -1.5, 10, -1.5, 20, -5, 20] }, { ring: [1.5, 10, 5, 10, 5, 20, 1.5, 20] }], roadAt);
    const runs = runsOf(openHedges(bin([[[-30, 7], [30, 7]]]), two, roadAt));
    expect(runs.length).toBe(2);
  });
});
