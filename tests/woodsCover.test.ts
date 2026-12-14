/**
 * The closed woods' footprint the projector's ink lies on (in the strike video game; src/render/marks/woodsCover.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { crownsCover, roofsCover, woodsCover } from '../src/render/marks/woodsCover';

const BOX = { x0: 0, y0: 0, size: 1000 }, SIDE = 200;

/** Trees (x, y, z, scale, turn, variant each) at the points given. */
const treesAt = (points: [number, number][]) => new Float32Array(points.flatMap(([x, y]) => [x, y, 0, 1, 0, 0]));
/** A block of trees `spacing` m apart from (x0, y0) to (x1, y1). */
const block = (x0: number, y0: number, x1: number, y1: number, spacing = 6): [number, number][] => {
  const out: [number, number][] = [];
  for (let y = y0; y <= y1; y += spacing) for (let x = x0; x <= x1; x += spacing) out.push([x, y]);
  return out;
};
const at = (cover: Uint8Array, x: number, y: number) => cover[Math.floor(y / 5) * SIDE + Math.floor(x / 5)]! / 255;

describe('the closed woods footprint', () => {
  it('lays a closed wood under one canopy and fills the gaps between its crowns', async () => {
    const cover = await woodsCover(treesAt(block(100, 100, 400, 400)), BOX, SIDE);
    expect(at(cover, 250, 250)).toBeGreaterThan(0.9);
    expect(at(cover, 253, 253)).toBeGreaterThan(0.9);
    expect(at(cover, 600, 600)).toBe(0);
  });

  it('cuts the wood at about its crowns edge, one smooth edge', async () => {
    const cover = await woodsCover(treesAt(block(100, 100, 400, 400)), BOX, SIDE);
    expect(at(cover, 250, 395)).toBeGreaterThan(0.5);
    expect(at(cover, 250, 420)).toBeLessThan(0.5);
  });

  it('leaves a single crown, a hedgerow and a small copse out', async () => {
    const hedge: [number, number][] = [];
    for (let x = 500; x <= 900; x += 6) hedge.push([x, 700]);
    const cover = await woodsCover(treesAt([[200, 800], ...hedge, ...block(700, 200, 740, 240)]), BOX, SIDE);
    expect(at(cover, 200, 800)).toBeLessThan(0.5);
    expect(at(cover, 700, 700)).toBeLessThan(0.5);
    expect(at(cover, 720, 220)).toBeLessThan(0.5);
  });
});

describe('the buildings roofs', () => {
  it('holds a roof top on its building and a cell round it, inside the table only', async () => {
    const roof = (x: number, y: number) => (x >= 300 && x <= 320 && y >= 300 && y <= 330 ? 412 : null);
    const top = (c: Float32Array, x: number, y: number) => c[Math.floor(y / 5) * SIDE + Math.floor(x / 5)]!;
    const cover = await roofsCover(roof, BOX, SIDE, { x0: 0, y0: 0, w: 1000, h: 1000 });
    expect(top(cover, 310, 315)).toBe(412);
    expect(top(cover, 322, 315)).toBe(412);
    expect(top(cover, 340, 315)).toBe(0);
    const outside = await roofsCover(roof, BOX, SIDE, { x0: 500, y0: 500, w: 400, h: 400 });
    expect(top(outside, 310, 315)).toBe(0);
  });
});

describe('the crowns footprint', () => {
  it('covers a crown wider than the woods stamp and nothing beside it', async () => {
    const cover = await crownsCover(treesAt([[500, 500]]), BOX, SIDE);
    expect(at(cover, 500, 500)).toBe(1);
    expect(at(cover, 504, 500)).toBe(1);
    expect(at(cover, 520, 500)).toBe(0);
  });
});
