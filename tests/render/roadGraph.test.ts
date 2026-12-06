/**
 * The baker's road graph (tools/bake/roadGraph.ts): lines joined into junctions and edges the rules route on.
 *
 * @module
 */
import { expect, test } from 'vitest';

import { lengthOf, roadGraph, type Line } from '../../tools/bake/roadGraph';

/** A road line through the points (x, y) given, flat at 300 m. */
const road = (cls: string, ...xy: number[]): Line => ({ kind: 'road', cls, width: 5, bridge: false, pts: xy.flatMap((v, i) => (i % 2 ? [v, 300] : [v])) });

test('a side road ending on another road\'s middle splits it there: a T of three edges and one junction', () => {
  const g = roadGraph([road('primary', 0, 0, 200, 0), road('track', 100, 1.5, 100, 80)]);
  expect(g.edges.length).toBe(3);
  const degree = g.nodes.map((_, n) => g.edges.filter(e => e.from === n || e.to === n).length);
  expect([...degree].sort()).toEqual([1, 1, 1, 3]);
  const j = g.nodes[degree.indexOf(3)]!;
  expect(Math.abs(j.x - 100) < 1e-6 && Math.abs(j.y) < 1e-6).toBe(true);
});

test('a road cut at a tile edge (ends 1 m apart) with the same attributes is one edge again', () => {
  const g = roadGraph([road('secondary', 0, 0, 100, 0), road('secondary', 101, 0, 250, 0)]);
  expect(g.edges.length).toBe(1);
  expect(g.nodes.length).toBe(2);
  expect(Math.abs(g.edges[0]!.length - 250) < 2).toBe(true);
});

test('a change of class keeps two edges; ends further than the snap stay apart', () => {
  expect(roadGraph([road('secondary', 0, 0, 100, 0), road('tertiary', 100, 0, 200, 0)]).edges.length).toBe(2);
  const apart = roadGraph([road('track', 0, 0, 100, 0), road('track', 105, 0, 200, 0)]);
  expect(apart.edges.length).toBe(2);
  expect(apart.nodes.length).toBe(4);
});

test('a crossroads: four arms meeting at one node; each edge knows its length and its two nodes', () => {
  const g = roadGraph([road('residential', -50, 0, 0, 0, 50, 0), road('residential', 0, -50, 0, 0.2, 0, 50)]);
  expect(g.edges.length).toBe(4);
  for (const e of g.edges) { expect(Math.abs(e.length - lengthOf(e.pts)) < 1e-9).toBe(true); expect(e.from).not.toBe(e.to); }
  const centre = g.nodes.findIndex(n => Math.hypot(n.x, n.y) < 1);
  expect(g.edges.filter(e => e.from === centre || e.to === centre).length).toBe(4);
});

test('a bridge over a road makes no junction', () => {
  const g = roadGraph([road('primary', -50, 0, 0, 0, 50, 0), { ...road('secondary', 0, -50, 0, 0, 0, 50), bridge: true }]);
  expect(g.edges.length).toBe(2);
});
