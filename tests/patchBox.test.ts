/**
 * A table may be a rectangle (a video game's detailed terrain patch; the owner's big Geisa table of 2026-12-10, 4.1 by
 * 2.5 km): how a file gives a box and a grid's counts, and the bake's grids on a rectangle.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { boxFile, countsFile, gridCounts, isInBox, patchBox } from '../src/area/patchBox';
import { limitsOnPatch } from '../src/game/cameraBox';
import { createScorchField, stamp } from '../src/render/trees/scorch';
import { footprintDistance, lineDistance } from '../tools/bake/edges';
import { splitFields } from '../tools/bake/fields';

describe("a table's box", () => {
  it("reads a square's side as a width and a height, and writes a square by its side again", () => {
    expect(patchBox({ x0: -100, y0: -5376, size: 2000 })).toEqual({ x0: -100, y0: -5376, w: 2000, h: 2000 });
    expect(boxFile({ x0: -100, y0: -5376, w: 2000, h: 2000 })).toEqual({ x0: -100, y0: -5376, size: 2000 });
    expect(gridCounts({ n: 501 })).toEqual({ nx: 501, ny: 501 });
    expect(countsFile(501, 501)).toEqual({ n: 501 });
  });

  it('keeps a rectangle a rectangle', () => {
    const box = { x0: -3000, y0: -5420, w: 4900, h: 2544 };
    expect(patchBox(boxFile(box))).toEqual(box);
    expect(gridCounts(countsFile(2451, 1273))).toEqual({ nx: 2451, ny: 1273 });
    expect(isInBox(box, 1899, -2877)).toBe(true);
    expect(isInBox(box, 1900, -4000)).toBe(false);
    expect(isInBox(box, 0, -2876)).toBe(false);
  });

  it("holds the camera inside a rectangle's own width and height", () => {
    const l = limitsOnPatch({ distMin: 150, distMax: 2000 }, { x0: 0, y0: 0, w: 4000, h: 2000 }, 150);
    expect(l.box).toEqual({ x0: 150, y0: 150, x1: 3850, y1: 1850 });
  });
});

describe("the bake's grids on a rectangle", () => {
  const lines = [{ pts: [10, 4, 0, 70, 30, 0], width: 6, kind: 1 }], rings = [[20, 20, 30, 20, 30, 28, 20, 28]];

  it('gives each cell of a rectangle the distance the square gives it', () => {
    const square = { n: 40, step: 2, x0: 0, y0: 0 }, wide = { n: 40, ny: 25, step: 2, x0: 0, y0: 0 };
    const a = lineDistance(lines, square, 25), b = lineDistance(lines, wide, 25);
    expect(b.dist.length).toBe(40 * 25);
    expect([...b.dist]).toEqual([...a.dist.slice(0, 40 * 25)]);
    expect([...footprintDistance(rings, wide, 12.7)]).toEqual([...footprintDistance(rings, square, 12.7).slice(0, 40 * 25)]);
  });

  it('cuts fields over all of a rectangle and nowhere past it', () => {
    const n = 300, ny = 120, ids = new Uint8Array(n * ny).fill(1), f = splitFields(ids, n, 2, 1, undefined, 1985, ny);
    expect(f.fieldOf.length).toBe(n * ny);
    expect(f.fieldOf.every(v => v >= 1 && v <= f.fields.length)).toBe(true);
    expect(new Set(f.fieldOf).size).toBe(f.fields.length);
    // (Every cell on the box's edge is a field's edge.)
    expect(f.edge[(ny - 1) * n + 150]).toBe(0);
    expect(f.edge[60 * n + n - 1]).toBe(0);
  });

  it('lays the scorch over a rectangle by its own rows', () => {
    const f = createScorchField({ x0: 0, y0: 0, w: 800, h: 400 });
    expect(f.n).toBe(2 * f.ny);
    expect(f.data.length).toBe(f.n * f.ny);
    stamp(f, { x: 790, y: 390, radius: 10 });
    expect(f.data[f.data.length - 1]).toBeGreaterThan(0);
  });
});
