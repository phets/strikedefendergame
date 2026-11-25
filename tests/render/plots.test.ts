// The houses' plots (tools/bake/plots.ts).
import { expect, test } from 'vitest';

import { seeded } from '../../tools/bake/fields';
import { plots, USE } from '../../tools/bake/plots';

// A 100 m grid of 2 m cells: a road along j = 10 (y 20 m), two houses north of it, all else open meadow.
const n = 51, step = 2;
const roadEdge = new Float32Array(n * n), houseOf = new Int32Array(n * n);
for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) roadEdge[j * n + i] = Math.abs(j - 10) * step - 3;
for (let j = 15; j < 20; j++) for (let i = 8; i < 14; i++) houseOf[j * n + i] = 1;
for (let j = 15; j < 20; j++) for (let i = 30; i < 36; i++) houseOf[j * n + i] = 2;
const base = { n, step, x0: 0, y0: 0, open: () => true, roadEdge, houseOf };

test('the ground round each house goes to it: a lawn in front (nearer the road than the house), a garden behind, hedges along the plots', () => {
  const r = plots({ ...base, church: { x: 1e6, y: 1e6 } }, seeded(3));
  const use = (i: number, j: number) => r.cells[4 * (j * n + i)];
  expect(r.counts.plots).toBe(2);
  // Between the house and the road: a lawn; behind the house: orchard grass or beds; on the road: nothing.
  expect(use(10, 13)).toBe(USE.lawn);
  expect([USE.orchard, USE.beds]).toContain(use(10, 24));
  expect(use(10, 10)).toBe(USE.none);
  // Out of a plot's reach (22 m): nothing.
  expect(use(10, 45)).toBe(USE.none);
  expect(r.hedges.length).toBeGreaterThan(0);
  expect(r.fruit.length % 2).toBe(0);
});

test("the old town (near the church): a yard by the house, hedges only round the gardens behind the yards", () => {
  const r = plots({ ...base, church: { x: 20, y: 30 } }, seeded(3));
  expect(r.cells[4 * (13 * n + 10)]).toBe(USE.yard);
  expect(r.counts.yards).toBe(2);
  // No hedge within the yards' reach of a house (8 m, less a hedge's place on its cell's edge and its jitter).
  for (let k = 0; k < r.hedges.length; k += 3) {
    const x = r.hedges[k]!, y = r.hedges[k + 1]!, d = Math.min(Math.hypot(Math.max(16 - x, 0, x - 28), Math.max(30 - y, 0, y - 40)), Math.hypot(Math.max(60 - x, 0, x - 72), Math.max(30 - y, 0, y - 40)));
    expect(d).toBeGreaterThan(7);
  }
});
