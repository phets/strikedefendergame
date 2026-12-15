/**
 * The video game's tests: the rivers drawn on past the patch (src/render/ground/farRivers.ts) and the far ground left
 * out over the patch's own rivers (farGround.ts farKeepAt), on Geisa's big table: the Ulster, which stopped short of
 * the table's south edge (the owner, 2026-12-15), runs on from the edge where the patch's own water ends, along the
 * area's river line, south-west past the village; the far ground's paint, which hid the water inside the table's outer
 * 260 m, is left out round the courses, drawn as before away from them; the water's level never rises downstream unless
 * the ground would bury it, meets the patch's own water at the edge, and the far ground is sunk under it; and the far
 * ground's drawn surface (farSurface) is its triangles', not the bilinear heights.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { farKeepAt, farSurface } from '../src/render/ground/farGround';
import { farRivers, floorOf, setFarLevels, type WaterLine } from '../src/render/ground/farRivers';
import type { PatchFile } from '../src/render/ground/patchGround';

const DIR = 'areas/pointalpha-1985';
const patch = JSON.parse(readFileSync(`${DIR}/patch-geisa-wide/patch.json`, 'utf8')) as PatchFile;
const lines = (JSON.parse(readFileSync(`${DIR}/water.json`, 'utf8')) as { lines: WaterLine[] }).lines;
/** How far (x, y) lies from the nearest point of `pts` (x, y pairs), m. */
const gap = (pts: readonly number[], x: number, y: number) => { let best = Infinity; for (let k = 0; k < pts.length; k += 2) best = Math.min(best, Math.hypot(pts[k]! - x, pts[k + 1]! - y)); return best; };

describe('the rivers past the patch', () => {
  const runs = farRivers(lines, patch, 6500), b = patch.box;
  const ulster = runs.find(r => gap(r.pts, 513, -5456) < 6)!;

  it("runs the Ulster on from the table's south edge, where its own water ends, south-west along the area's line", () => {
    expect(ulster).toBeDefined();
    expect(ulster.half).toBe(5);
    // (Downstream, as the map's line runs: north to its last point just inside the edge, under the patch's last row of
    // water.)
    const end = ulster.pts.length - 1;
    expect(ulster.pts[end]!).toBeGreaterThan(b.y0 - 1);
    expect(ulster.pts[end]!).toBeLessThan(b.y0 + 4);
    expect(ulster.pts[1]!).toBeLessThan(b.y0 - 4000);
    for (const [x, y] of [[439.6, -5508.2], [261.3, -5980.2]] as const) expect(gap(ulster.pts, x, y)).toBeLessThan(3);
    // (A point every 4 m at most.)
    for (let k = 2; k < ulster.pts.length; k += 2) expect(Math.hypot(ulster.pts[k]! - ulster.pts[k - 2]!, ulster.pts[k + 1]! - ulster.pts[k - 1]!)).toBeLessThanOrEqual(4.01);
  });

  it('draws nothing inside the table past its edge, and only rivers, not streams', () => {
    for (const r of runs) for (let k = 0; k < r.pts.length; k += 2) {
      const out = Math.max(b.x0 - r.pts[k]!, r.pts[k]! - (b.x0 + b.w), b.y0 - r.pts[k + 1]!, r.pts[k + 1]! - (b.y0 + b.h));
      expect(out).toBeGreaterThan(-4);
    }
    expect(farRivers(lines.map(l => ({ ...l, kind: 'stream' })), patch, 6500)).toEqual([]);
  });

  it("leaves the far ground's paint out over the table's rivers (the south bridge, the reach east of it) and draws it elsewhere", () => {
    for (const [x, y] of [[614, -5392], [811.3, -5311.6], [904.3, -5223.1]] as const) expect(farKeepAt(patch, x, y)).toBe(0);
    expect(farKeepAt(patch, 1400, -5350)).toBe(1);
    expect(farKeepAt(patch, 430, -5600)).toBe(1);
    expect(farKeepAt({ ...patch, rivers: undefined }, 614, -5392)).toBe(1);
  });

  it("sets the water's level: under the ground, falling downstream, onto the patch's own water at the edge; the far ground sunk under it", () => {
    // (A tilted far ground, falling 1 m in 100 to the north, with a 3 m bump across the river 300 m out: a stand-in.)
    const ground = (x: number, y: number) => 300 - y / 100 + (Math.hypot(x - 300, y + 5900) < 40 ? 3 : 0);
    setFarLevels([ulster], patch, ground);
    const n = ulster.levels.length, own = patch.rivers!.list[0]!.pts;
    for (let k = 1; k < n - 30; k++) expect(ulster.levels[k]!).toBeLessThanOrEqual(ulster.levels[k - 1]! + 1e-9);
    for (let k = 0; k < n; k++) expect(ulster.levels[k]!).toBeLessThanOrEqual(ground(ulster.pts[2 * k]!, ulster.pts[2 * k + 1]!) + 1e-9);
    // (Its last point, inside the edge, at the patch's own course's level there.)
    let near = 0;
    for (let k = 3; k < own.length; k += 3) if (Math.hypot(own[k]! - ulster.pts[2 * n - 2]!, own[k + 1]! - ulster.pts[2 * n - 1]!) < Math.hypot(own[near]! - ulster.pts[2 * n - 2]!, own[near + 1]! - ulster.pts[2 * n - 1]!)) near = k;
    expect(ulster.levels[n - 1]!).toBeCloseTo(own[near + 2]!, 5);
    const floor = floorOf([ulster]), k = Math.floor(n / 2), [x, y] = [ulster.pts[2 * k]!, ulster.pts[2 * k + 1]!];
    expect(floor(x + 30, y)).toBeLessThan(ulster.levels[k]! + 0.5);
    expect(floor(x + 500, y)).toBe(Infinity);
  });

  it("reads the far ground's triangles", () => {
    // (A 2 × 2 grid of 30 m cells off the patch, its heights a saddle: the surface is the triangles', not bilinear.)
    const grid = { x0: 10000, y0: 10000, step: 30, nx: 3, ny: 3, heights: new Float32Array([0, 0, 0, 0, 3, 0, 0, 0, 0]), classes: new Uint8Array(9) };
    const at = farSurface(grid, { ...patch, box: { x0: -100, y0: -100, w: 10, h: 10 } }, () => 0);
    // (Bilinear would give 0.75 on the cell's diagonal and 1.33 two thirds along it.)
    expect(at(10030, 10030)).toBeCloseTo(3);
    expect(at(10015, 10015)).toBeCloseTo(0);
    expect(at(10020, 10020)).toBeCloseTo(1);
  });
});
