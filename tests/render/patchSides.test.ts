/**
 * A patch the 1985 line crosses (tools/bake/patchSides.ts): which cells lie west of the line, and the farmland split
 * each side's own way.
 *
 * @module
 */
import { expect, test } from 'vitest';

import { fieldsBySide, westOf } from '../../tools/bake/patchSides';
import { COLLECTIVE, SMALL_STRIPS, splitFields } from '../../tools/bake/fields';

const FARM = 1, OTHER = 0;

/** A patch 400 m wide and 300 m high (201 by 151 cells of 2 m) from (0, 0), the line straight up it at x = 200. */
const N = 201, NY = 151, BOX = { x0: 0, y0: 0, step: 2, n: N, ny: NY }, LINE: [number, number][][] = [[[200, -50], [200, 450]]];

test('the cells west of the line are those the western point reaches', () => {
  const west = westOf({ line: LINE, west: [50, 200] }, BOX);
  expect(west.length).toBe(N * NY);
  expect(west[100 * N + 10]).toBe(1);
  expect(west[100 * N + 95]).toBe(1);
  expect(west[100 * N + 105]).toBe(0);
  expect(west[100 * N + 190]).toBe(0);
});

test('a western point outside the patch is refused', () => {
  expect(() => westOf({ line: LINE, west: [-50, 200] }, BOX)).toThrow(/west of the line/);
});

test('farmland west of the line is cut into many small strips, east of it into few large fields', () => {
  const ids = new Uint8Array(N * NY).fill(FARM), west = westOf({ line: LINE, west: [50, 200] }, BOX);
  const f = fieldsBySide(ids, west, FARM, OTHER, (g, isWest) => splitFields(g, N, 2, FARM, isWest ? SMALL_STRIPS : COLLECTIVE, 1985, NY));
  const of = (isWest: boolean) => { const seen = new Set<number>(); for (let c = 0; c < N * NY; c++) if (!!west[c] === isWest && f.fieldOf[c]) seen.add(f.fieldOf[c]!); return seen; };
  const w = of(true), e = of(false);
  expect(w.size).toBeGreaterThan(2 * e.size);
  // No field lies on both sides, and every id names a field of the list.
  for (const id of w) expect(e.has(id)).toBe(false);
  expect(Math.max(...w, ...e)).toBeLessThanOrEqual(f.fields.length);
});
