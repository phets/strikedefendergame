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
});
