/**
 * The houses' plots (tools/bake/plots.ts).
 *
 * @module
 */
import { expect, test } from 'vitest';

import { seeded } from '../../tools/bake/fields';
import { readFileSync } from 'node:fs';
import { HEDGE, plots, sharpTurns, USE } from '../../tools/bake/plots';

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
  for (const run of r.hedges) for (let k = 0; k < run.length; k += 2) {
    const x = run[k]!, y = run[k + 1]!, d = Math.min(Math.hypot(Math.max(16 - x, 0, x - 28), Math.max(30 - y, 0, y - 40)), Math.hypot(Math.max(60 - x, 0, x - 72), Math.max(30 - y, 0, y - 40)));
    expect(d).toBeGreaterThan(6);
  }
});

/** A run's points as pairs. */
const pointsOf = (run: readonly number[]) => Array.from({ length: run.length / 2 }, (_, k) => [run[2 * k]!, run[2 * k + 1]!]);

test('the hedges along a diagonal road are straight runs, not a staircase: no run turns sharply twice within 6 m (the owner: "this awful staircase effect")', () => {
  // A road running at 37° across the grid, two houses beside it.
  const diag = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) diag[j * n + i] = Math.abs((j - 5) * 0.8 - i * 0.6) * step - 3;
  const houses = new Int32Array(n * n);
  for (let j = 28; j < 33; j++) for (let i = 10; i < 16; i++) houses[j * n + i] = 1;
  for (let j = 38; j < 43; j++) for (let i = 24; i < 30; i++) houses[j * n + i] = 2;
  const r = plots({ ...base, roadEdge: diag, houseOf: houses, church: { x: 1e6, y: 1e6 } }, seeded(5));
  expect(r.hedges.length).toBeGreaterThan(0);
  for (const run of r.hedges) {
    const turns = sharpTurns(pointsOf(run));
    for (let k = 0; k + 1 < turns.length; k++) expect(turns[k + 1]!.along - turns[k]!.along).toBeGreaterThanOrEqual(HEDGE.apart);
  }
});

test('the baked patch: no hedge run turns sharply twice within 6 m', () => {
  const b = readFileSync('areas/pointalpha-1985/patch-geisa/hedges.bin'), f = new Float32Array(b.buffer, b.byteOffset, b.length / 4);
  let runs = 0, worst = Infinity;
  for (let k = 0; k < f.length;) {
    const count = f[k++]!, run: number[][] = [];
    for (let j = 0; j < count; j++, k += 3) run.push([f[k]!, f[k + 1]!]);
    const turns = sharpTurns(run);
    for (let j = 0; j + 1 < turns.length; j++) worst = Math.min(worst, turns[j + 1]!.along - turns[j]!.along);
    runs++;
  }
  expect(runs).toBeGreaterThan(100);
  expect(worst).toBeGreaterThanOrEqual(HEDGE.apart);
});
