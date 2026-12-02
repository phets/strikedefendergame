/**
 * The 1985 bridge laid straight (a video game's area data; the lead's decision of 2026-12-02 for BRIDGE): the bake's
 * road over the Trave follows today's tunnel, so tools/bake/straighten1985.ts lays the bridge's carriageways on its
 * axis. Its arithmetic on a made-up bridge, and Lübeck's network as shipped: the road the columns drive lies on the axis
 * that BRIDGE's span names.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { straighten, type Straight } from '../tools/bake/straighten1985';

/** Distance of `p` from the line through `a` and `b`, and how far along it, m. */
const onAxis = (p: [number, number], [a, b]: Straight['axis']) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
  return { s: ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L, off: ((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / L };
};

describe('the 1985 bridge laid straight', () => {
  it('lays a carriageway whose ends are on the axis onto it, and the other a deck beside it, its ends and joints kept joined', () => {
    const st: Straight = { axis: [[0, 0], [1000, 0]], reach: 100, deck: 7 };
    // One carriageway bowing 50 m off the axis between ends on it; the other, of two roads, 18 m off at its ends.
    const nodes: [number, number][] = [[0, 0], [1000, 0], [0, 18], [400, 70], [1000, 16]];
    const roads = [
      { id: 'one', bridge: true, from: 0, to: 1, pts: [[0, 0], [300, 50], [700, 45], [1000, 0]] as [number, number][] },
      { id: 'two-a', bridge: true, from: 2, to: 3, pts: [[0, 18], [200, 50], [400, 70]] as [number, number][] },
      { id: 'two-b', bridge: true, from: 3, to: 4, pts: [[400, 70], [800, 60], [1000, 16]] as [number, number][] },
      { id: 'far', bridge: true, from: 0, to: 0, pts: [[0, 500], [100, 500]] as [number, number][] },
    ];
    expect(straighten(roads, nodes, st).sort()).toEqual(['one', 'two-a', 'two-b']);
    expect(roads[0]!.pts).toEqual([[0, 0], [300, 0], [700, 0], [1000, 0]]);
    expect(roads[1]!.pts).toEqual([[0, 18], [200, 7], [400, 7]]);
    expect(roads[2]!.pts).toEqual([[400, 7], [800, 7], [1000, 16]]);
    // The joint between the two roads moved with them; the outer ends and the far road did not.
    expect(nodes[3]).toEqual([400, 7]);
    expect(nodes[2]).toEqual([0, 18]);
    expect(roads[3]!.pts).toEqual([[0, 500], [100, 500]]);
  });

  it('Lübeck as shipped: the road over the Trave lies on BRIDGE’s span, a deck’s width the other way beside it', () => {
    const cfg = JSON.parse(readFileSync('tools/bake/areas/luebeck-1985.json', 'utf8')) as { bridge1985: { straight: Straight } };
    const st = cfg.bridge1985.straight, m3 = JSON.parse(readFileSync('src/missions/luebeck/m3.json', 'utf8')) as { bridges?: { from: [number, number]; to: [number, number] }[] };
    const net = JSON.parse(readFileSync('areas/luebeck-1985/network.json', 'utf8')) as { roads: { bridge?: boolean; pts: [number, number][] }[] };
    const over = net.roads.filter(r => r.bridge && r.pts.every(p => { const q = onAxis(p, st.axis); return q.s > -st.reach && q.s < 900 && Math.abs(q.off) < st.reach; }));
    expect(over.length).toBeGreaterThanOrEqual(2);
    // Every inner point on the axis or a deck beside it (the ends join the approaches as baked).
    for (const r of over) for (const p of r.pts.slice(1, -1)) expect([0, st.deck]).toContainEqual(Math.round(Math.abs(onAxis(p, st.axis).off)));
    // BRIDGE's span is the axis (when the mission names it).
    const span = m3.bridges?.[0];
    if (span) for (const p of [span.from, span.to]) expect(Math.abs(onAxis(p, st.axis).off)).toBeLessThan(1);
  });
});
