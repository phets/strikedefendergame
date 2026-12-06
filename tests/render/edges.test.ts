/**
 * The hard edges as distance fields (tools/bake/edges.ts).
 *
 * @module
 */
import { expect, test } from 'vitest';

import { footprintDistance, lineDistance } from '../../tools/bake/edges';

const G = { n: 51, step: 2, x0: 0, y0: 0 };

test("a road's distance field: 0 on its centre, its edge where distance equals its half-width, straight between cells", () => {
  const { dist, half, kind } = lineDistance([{ pts: [0, 50, 0, 100, 50, 0], width: 6, kind: 3 }], G, 20);
  const at = (x: number, y: number) => dist[(y / 2) * G.n + x / 2]!;
  expect(at(40, 50)).toBeCloseTo(0, 6);
  expect(at(40, 56)).toBeCloseTo(6, 6);
  expect(half[25 * G.n + 20]).toBe(3);
  expect(kind[25 * G.n + 20]).toBe(3);
  // Between two cells the distance is their mean (bilinear), and the edge at 3 m falls where it should.
  expect((at(40, 52) + at(40, 54)) / 2).toBeCloseTo(3, 6);
  expect(dist[0]).toBe(20);
});

test('where two roads come near, each spot keeps the edge nearer to it', () => {
  const { half } = lineDistance([{ pts: [0, 40, 0, 100, 40, 0], width: 10, kind: 1 }, { pts: [0, 60, 0, 100, 60, 0], width: 2, kind: 2 }], G, 20);
  expect(half[(42 / 2) * G.n + 20]).toBe(5);
  expect(half[(60 / 2) * G.n + 20]).toBe(1);
});

test("a house's signed distance: negative inside its footprint, 0 on its walls, positive outside", () => {
  const d = footprintDistance([[20, 20, 40, 20, 40, 30, 20, 30]], G, 10);
  const at = (x: number, y: number) => d[(y / 2) * G.n + x / 2]!;
  expect(at(30, 24)).toBeCloseTo(-4, 6);
  expect(at(20, 24)).toBeCloseTo(0, 6);
  expect(at(30, 36)).toBeCloseTo(6, 6);
  expect(at(0, 0)).toBe(10);
});
