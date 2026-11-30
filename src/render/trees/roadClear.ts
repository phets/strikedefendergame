/**
 * The roads' cut corridors through the area's woods (a video game; the lead's Harz notes of 2026-11-30: "real forest
 * roads have a cut corridor visible from above"): whether a tree may stand at a point, by its distance to the road
 * network's nearest segment against that road's half width and a margin. The segments are kept in 40 m buckets, so a
 * tree tests only its own bucket's few (the area's millions of trees, a world built behind the sand table).
 *
 * @module
 */

/** A road as the area's network gives it: its points (x, y, m) and its width, m. */
export interface RoadLine { pts: readonly (readonly [number, number])[]; width?: number }

/** A bucket's side, m (larger than any road's half width with its margin, so a tree's own bucket and its neighbours'
 * hold every segment near it). */
const BUCKET = 40;
/** Roads put in their buckets between two yields. */
const ROADS_A_PIECE = 1500;

/** Whether a tree may stand at (x, y): more than its road's half width and `margin` m from every road of `roads` (a
 * road without a width taken as 4 m). */
export function roadClearance(roads: readonly RoadLine[], margin: number): (x: number, y: number) => boolean {
  const pieces = roadClearanceInPieces(roads, margin);
  for (let r = pieces.next(); ; r = pieces.next()) if (r.done) return r.value;
}

/** `roadClearance` in pieces (src/render/look/paced.ts): a yield after every ROADS_A_PIECE roads, so the sand table's
 * frames go on while the world builds behind it (the Harz's 24,500 roads were about a million bucket entries). */
export function* roadClearanceInPieces(roads: readonly RoadLine[], margin: number): Generator<void, (x: number, y: number) => boolean, void> {
  const buckets = new Map<number, number[]>();
  const key = (i: number, j: number) => i * 100003 + j;
  let n = 0;
  for (const r of roads) {
    if (++n % ROADS_A_PIECE === 0) yield;
    const reach = (r.width ?? 4) / 2 + margin;
    for (let k = 1; k < r.pts.length; k++) {
      const [ax, ay] = r.pts[k - 1]!, [bx, by] = r.pts[k]!;
      const i0 = Math.floor((Math.min(ax, bx) - reach) / BUCKET), i1 = Math.floor((Math.max(ax, bx) + reach) / BUCKET);
      const j0 = Math.floor((Math.min(ay, by) - reach) / BUCKET), j1 = Math.floor((Math.max(ay, by) + reach) / BUCKET);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const list = buckets.get(key(i, j)) ?? [];
        list.push(ax, ay, bx, by, reach);
        buckets.set(key(i, j), list);
      }
    }
  }
  return (x, y) => {
    const list = buckets.get(key(Math.floor(x / BUCKET), Math.floor(y / BUCKET)));
    if (!list) return true;
    for (let k = 0; k < list.length; k += 5) {
      const ax = list[k]!, ay = list[k + 1]!, dx = list[k + 2]! - ax, dy = list[k + 3]! - ay, reach = list[k + 4]!;
      const len2 = dx * dx + dy * dy, t = len2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0;
      const ex = ax + dx * t - x, ey = ay + dy * t - y;
      if (ex * ex + ey * ey < reach * reach) return false;
    }
    return true;
  };
}
