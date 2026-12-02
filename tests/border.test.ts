/**
 * The inner German border of 1985 in each area (a video game's area data, tools/bake/border.ts; the lead, 2026-12-02,
 * for Rendering's border props): the crossings' arithmetic, and the areas as shipped: each has its line inside its
 * grid and every road that crossed it, cut but for Lübeck's Schlutup checkpoint, open on both its carriageways.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BORDER_VERSION, clipLines, crossingsOf, type BorderFile } from '../tools/bake/border';

describe('the 1985 border', () => {
  it('finds where each road crosses the line, the one by a checkpoint open (and its other carriageway), the rest cut', () => {
    const line = [[[0, -100], [0, 100]]];
    const roads = [
      { id: 'a', kind: 'major', pts: [[-50, 10], [50, 10]] }, { id: 'a2', kind: 'major', pts: [[-50, 30], [50, 30]] },
      { id: 'b', kind: 'minor', pts: [[-50, -80], [50, -80]] }, { id: 't', kind: 'track', pts: [[-50, 12], [50, 12]] }, { id: 'c', kind: 'minor', pts: [[10, 0], [50, 0]] },
    ];
    const out = crossingsOf(roads, line, [{ name: 'GÜSt', at: [5, 5] }]);
    expect(out.map(q => [q.road, q.at, q.open])).toEqual([['a', [0, 10], true], ['a2', [0, 30], true], ['b', [0, -80], false], ['t', [0, 12], false]]);
    expect(out.filter(q => q.open).map(q => q.name)).toEqual(['GÜSt', 'GÜSt']);
  });

  it('cuts a line to the box, running it on to the edge at each end', () => {
    expect(clipLines([[[-20, 0], [-5, 0], [5, 0], [20, 0], [40, 0]]], -10, -10, 10, 10)).toEqual([[[-10, 0], [-5, 0], [5, 0], [10, 0]]]);
    expect(clipLines([[[50, 0], [60, 0]]], -10, -10, 10, 10)).toEqual([]);
  });

  for (const area of ['pointalpha-1985', 'harz-1985', 'luebeck-1985']) {
    it(`${area} as shipped: its line inside the grid, its crossings on it`, () => {
      const b = JSON.parse(readFileSync(`areas/${area}/border.json`, 'utf8')) as BorderFile;
      const g = (JSON.parse(readFileSync(`areas/${area}/ground.json`, 'utf8')) as { grid: { x0: number; y0: number; step: number; nx: number; ny: number } }).grid;
      expect(b.version).toBe(BORDER_VERSION);
      const pts = b.lines.flat(), km = b.lines.reduce((n, l) => n + l.slice(1).reduce((m, p, i) => m + Math.hypot(p[0] - l[i]![0], p[1] - l[i]![1]), 0), 0) / 1000;
      expect(km).toBeGreaterThan(10);
      // (Cut to the grid with a margin.)
      const far = 501;
      for (const [x, y] of pts) { expect(x).toBeGreaterThan(g.x0 - far); expect(x).toBeLessThan(g.x0 + g.nx * g.step + far); expect(y).toBeGreaterThan(g.y0 - far); expect(y).toBeLessThan(g.y0 + g.ny * g.step + far); }
      expect(b.crossings.length).toBeGreaterThan(0);
      const open = b.crossings.filter(q => q.open);
      expect(open.map(q => q.name)).toEqual(area === 'luebeck-1985' ? ['Lübeck-Schlutup / Selmsdorf', 'Lübeck-Schlutup / Selmsdorf'] : []);
    });
  }
});
