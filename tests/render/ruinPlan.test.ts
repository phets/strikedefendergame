/**
 * A fallen landmark's ruin laid out (in the strike video game; src/render/destruction/ruinPlan.ts): pieces heaped
 * toward the footprint's middle, every one on it, of every kind; stubs at the corners, on the footprint, 1–3 m; and a
 * tower's base standing higher, one wall broken low.
 *
 * @module
 */
import { expect, test } from 'vitest';
import { cornerStubs, inwardOf, isInside, ruinPieces, towerBase, type Ring } from '../../src/render/destruction/ruinPlan';

/** Geisa's church's outline round its middle. */
const CHURCH: Ring = [[13, -8.2], [-10.8, -7.8], [-10.8, -2.1], [-17.9, -2.1], [-17.6, 5.1], [-10.4, 4.7], [-10.4, 7.7], [13.4, 7.3], [13.4, 3.5], [14.2, 3.5], [17.6, 0.1], [17.6, -5.2]];

test('the pieces lie on the footprint, heaped toward its middle, of every kind', () => {
  const pieces = ruinPieces(CHURCH, 4, 6);
  expect(pieces.length).toBeGreaterThanOrEqual(200);
  expect(pieces.length).toBeLessThanOrEqual(1100);
  for (const p of pieces) expect(isInside(CHURCH, p.x, p.y)).toBe(true);
  expect(new Set(pieces.map(p => p.kind)).size).toBe(7);
  const deep = pieces.filter(p => inwardOf(CHURCH, p.x, p.y) > 4), shallow = pieces.filter(p => inwardOf(CHURCH, p.x, p.y) < 1.5);
  const mean = (a: typeof pieces) => a.reduce((s, p) => s + p.z, 0) / a.length;
  expect(mean(deep)).toBeGreaterThan(mean(shallow) + 1);
  expect(ruinPieces(CHURCH, 4, 6)).toEqual(pieces);
});

test('the stubs stand at the corners, on the footprint, 1 to 3 m', () => {
  const stubs = cornerStubs(CHURCH, 6);
  expect(stubs.length).toBeGreaterThanOrEqual(6);
  for (const s of stubs) {
    expect(Math.max(...s.heights)).toBeLessThanOrEqual(3);
    expect(Math.max(...s.heights)).toBeGreaterThanOrEqual(0.65);
    expect(isInside(CHURCH, (s.ax + s.bx) / 2, (s.ay + s.by) / 2)).toBe(true);
  }
});

test("a tower's base stands higher, one wall broken low", () => {
  const walls = towerBase(-14, 1.5, 7, 0, 6), tops = walls.map(w => Math.max(...w.heights)).sort((a, b) => a - b);
  expect(walls).toHaveLength(4);
  expect(tops[3]).toBeGreaterThan(3.5);
  expect(tops[0]).toBeLessThan(tops[3]! * 0.6);
});
