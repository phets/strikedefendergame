/**
 * Whether a place is near the battle's roads (a video game; src/rules/frontSpots.ts isNearRoad): a front's crews ask it
 * for every place they weigh, so it skips the runs of a road too far away to hold a nearer segment. Its answer is the
 * answer of measuring every segment, for every point: random roads and points, and points at the very edge of the room.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { isNearRoad } from '../src/rules/frontSpots';
import { routeOf } from '../src/rules/road';

/** The least gap from `p` to the routes' segments, every segment measured (the way it was measured before). */
function gapAll(routes: { pts: [number, number][] }[], p: { x: number; y: number }): number {
  let best = Infinity;
  for (const r of routes) for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1]!, b = r.pts[i]!, dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(a[0] + dx * t - p.x, a[1] + dy * t - p.y));
  }
  return best;
}

/** A small repeatable random source. */
function rand(seed: number) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
}

describe('a place near the roads', () => {
  it('is near exactly when the nearest segment is nearer than the room', () => {
    const r = rand(1985);
    for (let n = 0; n < 40; n++) {
      // Winding roads of up to 200 points, some with repeated points (segments of no length).
      const routes = Array.from({ length: 1 + Math.floor(r() * 4) }, () => {
        let x = (r() - 0.5) * 4000, y = (r() - 0.5) * 4000;
        return routeOf(Array.from({ length: 2 + Math.floor(r() * 200) }, () => { if (r() > 0.05) { x += (r() - 0.5) * 120; y += (r() - 0.5) * 120; } return [x, y] as [number, number]; }));
      });
      for (let k = 0; k < 400; k++) {
        const room = 5 + r() * 60, p = { x: (r() - 0.5) * 5000, y: (r() - 0.5) * 5000 };
        expect(isNearRoad(routes, p, room)).toBe(gapAll(routes, p) < room);
        // (And at the edge: a room of just this point's gap, and the next number either side of it.)
        const g = gapAll(routes, p);
        for (const edge of [g, g * (1 + Number.EPSILON), g * (1 - Number.EPSILON)]) expect(isNearRoad(routes, p, edge)).toBe(g < edge);
      }
    }
  });
});
