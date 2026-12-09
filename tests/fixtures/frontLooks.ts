/**
 * The video game's test fixtures: fronts as the marks read them (src/ui/frontMarks.ts FrontLook), shaped like the
 * mission data's plan (the lead's C1): 3 to 9 stretches along any axis, bent or hooked, a stretch closed by water,
 * a side with no enemy facing it. Used by tests/frontMarks.test.ts.
 *
 * @module
 */
import type { XY } from '../../src/rules/pattern';

/** One stretch: its line's ends and middle, the middle of the enemy's line facing it (none: an empty side), its flow,
 * and whether water closes it. */
export interface StretchFixture { a: XY; b: XY; mid: XY; ahead?: XY; flow: 1 | 0 | -1; closed?: boolean }
/** A front: the held ground's outline (our edge's ends first and last), our edge left to right, the stretches. */
export interface FrontFixture { held: XY[]; edge: XY[]; stretches: StretchFixture[] }

const FLOWS: (1 | 0 | -1)[] = [1, 0, -1];

/** A front from its line's stretch ends `ends` (n+1, left to right), the way toward the enemy at each stretch (`toward`,
 * unit), how far the enemy's line stands off it and our edge behind it, m; `closed` and `empty` the stretches water
 * closes and no enemy faces. */
function frontOf(ends: XY[], toward: (k: number, mid: XY) => XY, gap: number, depth: number, closed: number[] = [], empty: number[] = []): FrontFixture {
  const stretches = ends.slice(0, -1).map((a, k): StretchFixture => {
    const b = ends[k + 1]!, mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, u = toward(k, mid);
    return { a, b, mid, ...(empty.includes(k) ? {} : { ahead: { x: mid.x + u.x * gap, y: mid.y + u.y * gap } }), flow: FLOWS[k % 3]!, ...(closed.includes(k) ? { closed: true } : {}) };
  });
  // (Our edge: each stretch end set back `depth` against the way toward the enemy there.)
  const edge = ends.map((p, k) => { const u = toward(Math.min(k, stretches.length - 1), p); return { x: p.x - u.x * depth, y: p.y - u.y * depth }; });
  return { held: [edge[0]!, ...ends, edge[edge.length - 1]!], edge, stretches };
}

/** Three stretches along a north–south axis, the enemy to the east. */
export const THREE_EAST = frontOf([0, 1, 2, 3].map(k => ({ x: 500 + (k % 2) * 60, y: -300 + k * 300 })), () => ({ x: 1, y: 0 }), 200, 600);

/** Seven stretches hooked round a bulge (120° of a circle of 1200 m about the origin), the enemy outside it. */
export const SEVEN_HOOK = frontOf(
  Array.from({ length: 8 }, (_, k) => { const t = (210 + (k * 120) / 7) * (Math.PI / 180), r = 1200 + (k % 2 ? 40 : -30); return { x: Math.cos(t) * r, y: Math.sin(t) * r + 1500 }; }),
  (_, m) => { const l = Math.hypot(m.x, m.y - 1500); return { x: m.x / l, y: (m.y - 1500) / l }; }, 180, 500);

/** Five stretches along an east–west axis, the enemy to the north (`NORTH`), and the same mirrored, facing south. */
export const NORTH = frontOf([0, 1, 2, 3, 4, 5].map(k => ({ x: -1000 + k * 400, y: [0, 80, -40, 30, 120, 60][k]! })), () => ({ x: 0, y: 1 }), 220, 700);
export const SOUTH = frontOf([0, 1, 2, 3, 4, 5].map(k => ({ x: 1000 - k * 400, y: [0, 80, -40, 30, 120, 60][k]! })), () => ({ x: 0, y: -1 }), 220, 700);

/** Five stretches facing north, the third closed by water and no enemy facing the fifth. */
export const CLOSED = frontOf([0, 1, 2, 3, 4, 5].map(k => ({ x: -1000 + k * 400, y: [0, 60, 40, 20, 90, 50][k]! })), () => ({ x: 0, y: 1 }), 220, 700, [2], [4]);

/** Nine stretches running north-east, the enemy to the north-west (the most stretches the data takes). */
export const NINE_DIAGONAL = frontOf(Array.from({ length: 10 }, (_, k) => ({ x: -1400 + k * 300 + (k % 3) * 20, y: -1400 + k * 300 })), () => ({ x: -Math.SQRT1_2, y: Math.SQRT1_2 }), 160, 500);
