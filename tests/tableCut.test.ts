import { describe, expect, it } from 'vitest';
import { CUT, cutRound } from '../src/ui/table/cut';
import chapter from '../src/missions/geisa/chapter.json';
import { MISSIONS } from '../src/missions';

const GRID = { x0: -16320, y0: -15000, step: 30, nx: 1044, ny: 667 };

describe('the sand table cut', () => {
  it('holds every place of the Geisa chapter with its margin, twice as wide as deep', () => {
    const places = chapter.missions.flatMap(id => Object.values(MISSIONS[id]!.entries)) as [number, number][];
    const c = cutRound(places, GRID);
    for (const [x, y] of places) {
      expect(x).toBeGreaterThanOrEqual(c.x0 + CUT.margin - 1);
      expect(x).toBeLessThanOrEqual(c.x1 - CUT.margin + 1);
      expect(y).toBeGreaterThanOrEqual(c.y0 + CUT.margin - 1);
      expect(y).toBeLessThanOrEqual(c.y1 - CUT.margin + 1);
    }
    expect((c.x1 - c.x0) / (c.y1 - c.y0)).toBeCloseTo(CUT.aspect, 5);
  });
  it('keeps a cut near the grid edge inside the grid', () => {
    const c = cutRound([[-16300, -14990]], GRID);
    expect(c.x0).toBeGreaterThanOrEqual(GRID.x0);
    expect(c.y0).toBeGreaterThanOrEqual(GRID.y0);
    expect(c.x1 - c.x0).toBeGreaterThanOrEqual(CUT.least[0]);
  });
});
