/**
 * The video game's tests: the roads' first stretch our ground units do not fight on, drawn (src/ui/edgeBand.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import type { Balance } from '../src/rules/spec';
import { newBattle } from '../src/rules/state';
import { EDGE_M } from '../src/rules/ground';
import { routeOf } from '../src/rules/road';
import { edgeStretches, mountEdgeBand, stripOf } from '../src/ui/edgeBand';
import type { MarkLayer } from '../src/render/marks/markLayer';

// A video game's roads' first stretch our ground units do not fight on (src/ui/edgeBand.ts, Gameplay's rules-must-show
// audit, row 26): EDGE_M (or the table's column.edge) from each entry, as the rules' isInPlay reads it.

const B: Balance = { ...(balance as unknown as Balance), waves: undefined, position: { x: 0, y: 0, radius: 200, hold: 20, drain: 1 }, entries: [[3000, 0]] };

describe('the edge band', () => {
  it('runs from each entry down its road for the edge\'s length, no more', () => {
    const s = newBattle([routeOf([[3000, 0], [1500, 300], [0, 0]])], B, 1), [pts] = edgeStretches(s, B), edge = B.column.edge ?? EDGE_M;
    expect(pts![0]).toEqual({ x: 3000, y: 0 });
    let len = 0;
    for (let k = 1; k < pts!.length; k++) len += Math.hypot(pts![k]!.x - pts![k - 1]!.x, pts![k]!.y - pts![k - 1]!.y);
    expect(len).toBeCloseTo(edge, 3);
  });
  it('lays a strip of two triangles a stretch, its half width either side of the road', () => {
    const tri = stripOf([{ x: 0, y: 0 }, { x: 10, y: 0 }], 7);
    expect(tri).toHaveLength(6);
    expect(Math.max(...tri.map(p => p.y))).toBeCloseTo(7, 6);
    expect(Math.min(...tri.map(p => p.y))).toBeCloseTo(-7, 6);
  });
  it('draws each stretch as one hatched fill and two dashed edges, the same shapes every frame', () => {
    const s = newBattle([routeOf([[3000, 0], [1500, 300], [0, 0]])], B, 1), fills: unknown[] = [], lines: unknown[] = [];
    const layer = { ground: { fill: (t: unknown, ink: { hatch?: unknown }) => { expect(ink.hatch).toBeDefined(); fills.push(t); }, polyline: (p: unknown) => lines.push(p) } } as unknown as MarkLayer;
    mountEdgeBand(layer, s, B);
    mountEdgeBand(layer, s, B);
    expect(fills).toHaveLength(2);
    expect(lines).toHaveLength(4);
    expect(fills[1]).toBe(fills[0]);
  });
});
