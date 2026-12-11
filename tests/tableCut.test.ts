/**
 * The video game's tests: the sand table's cut (src/ui/table/cut.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { CUT, cutRound } from '../src/ui/table/cut';
import chapter from '../src/missions/geisa/chapter.json';
import { readdirSync, readFileSync } from 'node:fs';
import { CHAPTERS, MISSIONS } from '../src/missions';
import { chapterPlaces } from '../src/ui/table/chapterPlaces';
import { BALANCE } from '../src/game/pageBalance';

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
  it("every chapter's table lies inside its area's grid and holds every place, its shape kept (the Harz, 2026-12-01)", () => {
    for (const ch of CHAPTERS) {
      const g = (JSON.parse(readFileSync(`areas/${ch.area}/ground.json`, 'utf8')) as { grid: typeof GRID }).grid, places = chapterPlaces(ch, MISSIONS, BALANCE as never), c = cutRound(places, g);
      expect(c.x0).toBeGreaterThanOrEqual(g.x0 - 1e-6); expect(c.y0).toBeGreaterThanOrEqual(g.y0 - 1e-6);
      expect(c.x1).toBeLessThanOrEqual(g.x0 + (g.nx - 1) * g.step + 1e-6); expect(c.y1).toBeLessThanOrEqual(g.y0 + (g.ny - 1) * g.step + 1e-6);
      for (const [x, y] of places) { expect(x).toBeGreaterThan(c.x0); expect(x).toBeLessThan(c.x1); expect(y).toBeGreaterThan(c.y0); expect(y).toBeLessThan(c.y1); }
      expect((c.x1 - c.x0) / (c.y1 - c.y0)).toBeCloseTo(CUT.aspect, 5);
    }
  });
  it('a cut wider than its grid is made smaller, its shape kept', () => {
    const c = cutRound([[0, -9000], [0, 9000]], { x0: -17000, y0: -13000, step: 30, nx: 1134, ny: 867 });
    expect(c.x0).toBeGreaterThanOrEqual(-17000); expect(c.x1).toBeLessThanOrEqual(-17000 + 1133 * 30 + 1e-6);
    expect((c.x1 - c.x0) / (c.y1 - c.y0)).toBeCloseTo(CUT.aspect, 5);
  });
});

describe('the tables\' baked pictures', () => {
  it('every one is a multiple of 4 a side (packed in 4-by-4 blocks: the GPU refuses one that is not)', () => {
    for (const f of readdirSync('assets/relief').filter(n => n.endsWith('.json'))) {
      const { width, height } = JSON.parse(readFileSync(`assets/relief/${f}`, 'utf8')) as { width: number; height: number };
      expect([f, width % 4, height % 4]).toEqual([f, 0, 0]);
    }
  });
});
