/**
 * The flood's water as the picture lays it (in the strike video game; src/render/flood/floodGrid.ts): the rules' own
 * table turned into vertices, so the picture's front is the rules' front.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { depthAt, floodGrid, NEVER, toFootprint } from '../../src/render/flood/floodGrid';
import { nearestAlong } from '../../src/render/flood/floodLayer';
import { floodAt, type FloodFile } from '../../src/rules/dam';
import { FLOODS } from '../../src/missions/floods';

/** A table of three cells in a row, the water running east: arriving at 2, 6 and 10 s. */
const ROW: FloodFile = { version: 'flood-rules-1', about: 'test', x0: 0, y0: 0, cell: 8, n: 10, wet: 0.3, cells: [[5, 3, 2, 400, 100], [5, 4, 6, 300, 100], [5, 5, 10, 200, 100]] };

describe('the flood grid', () => {
  it('has each cell round its vertices, a margin of dry ones and the water running down the arrival', () => {
    const g = floodGrid(ROW, () => 100);
    expect([g.row0, g.col0, g.across, g.up]).toEqual([4, 2, 6, 4]);
    // (The vertex at the first wet cell's north-east corner: that cell is its south-west one.)
    const v = (5 - g.row0 + 1) * g.across + (3 - g.col0 + 1);
    expect([...g.cells[0]!.slice(v * 4, v * 4 + 4)]).toEqual([100, 2, 4, 100]);
    expect(g.cells[0]![0 + 1]).toBe(NEVER);
    // The front moves east 8 m every 4 s: the water runs east at 2 m/s.
    expect(g.run[v * 2]).toBeCloseTo(2, 5);
    expect(g.run[v * 2 + 1]).toBeCloseTo(0, 5);
    expect(g.byArrival.map(c => c[2])).toEqual([2, 6, 10]);
  });

  it('cuts the bed under the dam to the breach floor, as the solver did', () => {
    const cut = { footprint: [[0, 0], [100, 0], [100, 100], [0, 100]] as [number, number][], pad: 0, floor: 50 };
    const g = floodGrid(ROW, () => 100, cut, x => x > 30);
    const v = (5 - g.row0 + 1) * g.across + (3 - g.col0 + 1);
    expect(g.cells[0]![v * 4]).toBe(50);
    expect(g.gap[v]).toBe(1);
    expect(g.gap[0]).toBe(0);
  });

  it('keeps every cell of the Ecker flood with the rules own arrival and depth', () => {
    const f = FLOODS.ecker!, g = floodGrid(f, () => 500);
    expect(g.byArrival).toHaveLength(f.cells.length);
    for (const [r, c, a, d] of f.cells.slice(0, 200)) {
      const v = (r - g.row0 + 1) * g.across + (c - g.col0 + 1), w = floodAt(f, f.x0 + (c + 0.5) * f.cell, f.y0 + (r + 0.5) * f.cell)!;
      expect(g.cells[0]![v * 4 + 1]).toBe(a);
      expect(g.cells[0]![v * 4 + 2]).toBeCloseTo(d / 100, 5);
      expect(w.arrive).toBe(a);
    }
  });
});

describe('the water at a cell', () => {
  it('is none before the rules say it comes, rises to its deepest, and is gone once dry', () => {
    expect(depthAt(10, 4, 100, 9)).toBe(0);
    expect(depthAt(10, 4, 100, 10)).toBeGreaterThan(0);
    expect(depthAt(10, 4, 100, 10 + 3.2)).toBeCloseTo(4, 5);
    expect(depthAt(10, 4, 100, 100)).toBe(0);
    expect(depthAt(NEVER, 4, 100, 50)).toBe(0);
  });
});

describe('the dam outline', () => {
  it('measures to the footprint and along the crest', () => {
    const ring: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]];
    expect(toFootprint(ring, 5, 5)).toBe(0);
    expect(toFootprint(ring, 15, 5)).toBeCloseTo(5, 5);
    expect(nearestAlong([[0, 0], [10, 0], [10, 10]], 12, 6)).toEqual({ s: 16, length: 20, off: 2 });
  });
});
