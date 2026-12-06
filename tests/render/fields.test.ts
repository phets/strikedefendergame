/**
 * The field splitter (tools/bake/fields.ts): farmland cut into the fields a farm works.
 *
 * @module
 */
import { expect, test } from 'vitest';

import { COLLECTIVE, EDGE_MAX, EDGE_UNIT, longAxis, SMALL_STRIPS, splitFields } from '../../tools/bake/fields';

const FARM = 1, OTHER = 0, STEP = 2;

/** A grid n × n of `OTHER` with the rectangle (x0..x1, y0..y1) in cells set to farmland. */
function grid(n: number, ...rects: [number, number, number, number][]): Uint8Array {
  const g = new Uint8Array(n * n).fill(OTHER);
  for (const [x0, y0, x1, y1] of rects) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g[y * n + x] = FARM;
  return g;
}

test('a block is ploughed along its long axis', () => {
  const n = 200, g = grid(n, [10, 80, 189, 119]);
  const block: number[] = [];
  g.forEach((v, c) => { if (v === FARM) block.push(c); });
  expect(Math.abs(Math.cos(longAxis(block, n)))).toBeGreaterThan(0.99);
});

test('a track across the farmland makes two blocks, whose fields never share a field id', () => {
  const n = 200, g = grid(n, [10, 10, 90, 189], [94, 10, 189, 189]);
  const f = splitFields(g, n, STEP, FARM, COLLECTIVE);
  const left = new Set<number>(), right = new Set<number>();
  for (let y = 10; y <= 189; y++) { for (let x = 10; x <= 90; x++) left.add(f.fieldOf[y * n + x]!); for (let x = 94; x <= 189; x++) right.add(f.fieldOf[y * n + x]!); }
  for (const id of left) expect(right.has(id)).toBe(false);
  expect(f.fieldOf[5 * n + 5]).toBe(0);
});

test("collective farming makes fields hundreds of metres across; small farms' strips are tens of metres", () => {
  const n = 400, g = grid(n, [0, 0, 399, 399]);
  const big = splitFields(g, n, STEP, FARM, COLLECTIVE), small = splitFields(g, n, STEP, FARM, SMALL_STRIPS);
  const areaPer = (f: ReturnType<typeof splitFields>) => (n * n * STEP * STEP) / f.fields.length;
  expect(areaPer(big)).toBeGreaterThan(40000);
  expect(areaPer(small)).toBeLessThan(15000);
  for (const field of big.fields) expect(field.crop).toBeGreaterThanOrEqual(0);
});

test('the edge distance: 0 on a field\'s edge, growing inward, capped', () => {
  const n = 120, g = grid(n, [10, 10, 109, 109]);
  const f = splitFields(g, n, STEP, FARM, { width: [400, 400], length: [400, 400] });
  const m = (c: number) => f.edge[c]! * EDGE_UNIT;
  expect(m(10 * n + 50)).toBe(0);
  expect(m(15 * n + 50)).toBeCloseTo(10, 0);
  expect(m(60 * n + 60)).toBe(EDGE_MAX);
});

test('the same fields every bake', () => {
  const n = 150, g = grid(n, [0, 0, 149, 149]);
  expect(splitFields(g, n, STEP, FARM).fields).toEqual(splitFields(g, n, STEP, FARM).fields);
});
