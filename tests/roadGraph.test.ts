/**
 * The video game's tests: the road graph (src/rules/roadGraph.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import type { Road } from '../src/area/area';
import { nearestNode, roadGraph, shortestWay } from '../src/rules/roadGraph';

const road = (id: string, pts: [number, number][]): Road => ({ id, kind: 'minor', width: 6, pts });

describe('the road graph', () => {
  // A T: a long road west to east, a side road from its middle north, and a detour south.
  const roads = [
    road('main', [[0, 0], [500, 0], [1000, 0]]),
    road('north', [[500, 0], [500, 800]]),
    road('loop', [[0, 0], [0, -900], [1000, -900], [1000, 0]]),
  ];
  const g = roadGraph(roads);
  it('splits a road where another starts on it', () => {
    expect(g.edges.length).toBe(4);
  });
  it('finds the shortest way along the roads', () => {
    const way = shortestWay(g, nearestNode(g, 1000, 0), nearestNode(g, 500, 800))!;
    expect(way[0]).toEqual([1000, 0]);
    expect(way[way.length - 1]).toEqual([500, 800]);
    expect(way).toContainEqual([500, 0]);
    expect(way).not.toContainEqual([1000, -900]);
  });
  it('says when two places do not join', () => {
    const g2 = roadGraph([...roads, road('island', [[5000, 5000], [5100, 5000]])]);
    expect(shortestWay(g2, nearestNode(g2, 0, 0), nearestNode(g2, 5100, 5000))).toBeNull();
  });
});
