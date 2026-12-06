/**
 * A burning petrol slick (a video game; src/render/units/petrolSlick.ts): only at the water, only on it, rare, the same
 * every run; flat and low, gone after its burn.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { drawSlick, slickAt, SLICK, type SlickPaint } from '../src/render/units/petrolSlick';

/** Water north of y = 0 (a bank along the x axis). */
const north = (_x: number, y: number) => y > 0;
const flatGround = () => 10;

describe('petrol slick', () => {
  it('spills only on the water or at its edge, and only on the water', () => {
    expect(slickAt(0, 5, north, flatGround, 1)).not.toBeNull();
    const edge = slickAt(0, -10, north, flatGround, 1)!;
    expect(edge).not.toBeNull();
    expect(edge.y).toBeGreaterThan(0);
    for (const p of edge.pools) expect(p.y).toBeGreaterThan(0);
    expect(slickAt(0, -SLICK.edge - 5, north, flatGround, 1)).toBeNull();
  });
  it('is rare and the same every run', () => {
    let n = 0;
    for (let k = 0; k < 400; k++) if (slickAt(k * 13.7, 50 + k * 3.1, north, flatGround)) n++;
    expect(n / 400).toBeGreaterThan(SLICK.chance * 0.5);
    expect(n / 400).toBeLessThan(SLICK.chance * 1.6);
    expect(slickAt(12.3, 45.6, north, flatGround, 1)).toEqual(slickAt(12.3, 45.6, north, flatGround, 1));
  });
  it('burns low and flat, spreading, then is gone', () => {
    const s = slickAt(0, 5, north, flatGround, 1)!, pools: number[] = [], tall: number[] = [];
    const paint: SlickPaint = { pool: (_x, _y, rad) => pools.push(rad), tongue: (_x, _y, _w, h) => tall.push(h), puffs: [] };
    drawSlick(s, 1, 1, 'full', paint);
    const early = Math.max(...pools);
    pools.length = 0;
    drawSlick(s, SLICK.spread + 1, SLICK.spread + 1, 'full', paint);
    expect(Math.max(...pools)).toBeGreaterThan(early);
    expect(Math.max(...tall)).toBeLessThan(5);
    expect(paint.puffs.length).toBeGreaterThan(0);
    for (const p of paint.puffs) expect(p.density).toBeLessThan(0.5);
    pools.length = 0;
    drawSlick(s, SLICK.burn + 0.1, SLICK.burn + 0.1, 'full', paint);
    expect(pools.length).toBe(0);
  });
});
