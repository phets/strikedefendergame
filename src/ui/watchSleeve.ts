/**
 * The stopwatch's sleeve at four o'clock taken out of its case at load (in the strike video game; the owner's mission-1
 * review, 2026-12-15: the pusher at four did nothing, so it is hidden, stopwatchModel.ts `HIDDEN_PUSHER`). The model's
 * `case` mesh holds the pushers' sleeves; the case is mirror-symmetric across x = 0 but for them (sleeves at two, four
 * and ten, none at eight), so a vertex near the hidden pusher with no mirror is the sleeve's, and a triangle made only
 * of such vertices is dropped from the index. The file itself is not changed.
 *
 * @module
 */

/** How far from the pusher's axis the sleeve's vertices lie, m, across the case's plane (the sleeve is about 4 mm
 * across; the pushers at two and ten are 26 mm away). */
const SLEEVE_REACH_M = 0.006;
/** The places a vertex and its mirror are compared at, decimals of a metre (a hundredth of a millimetre). */
const PLACES = 5;

/** A mesh's vertices, read one by one (a three.js position attribute, interleaved or not). */
interface Vertices { count: number; getX(k: number): number; getY(k: number): number; getZ(k: number): number }

/** The index of a mesh (`positions` its vertices; `index` three a triangle) without the triangles of the sleeve
 * around `at` (the hidden pusher's place, m, in the case's frame): triangles whose three vertices lie within
 * SLEEVE_REACH_M of it across x and y and have no mirror vertex across x = 0. */
export function indexWithoutSleeve(positions: Vertices, index: ArrayLike<number>, at: { x: number; y: number }): number[] {
  const key = (x: number, y: number, z: number) => `${x.toFixed(PLACES)},${y.toFixed(PLACES)},${z.toFixed(PLACES)}`;
  const count = positions.count, keys = new Set<string>();
  for (let k = 0; k < count; k++) keys.add(key(positions.getX(k), positions.getY(k), positions.getZ(k)));
  const isSleeve: boolean[] = [];
  for (let k = 0; k < count; k++) {
    const x = positions.getX(k), y = positions.getY(k), z = positions.getZ(k);
    isSleeve.push(Math.hypot(x - at.x, y - at.y) < SLEEVE_REACH_M && !keys.has(key(-x, y, z)));
  }
  const kept: number[] = [];
  for (let t = 0; t + 2 < index.length; t += 3) {
    const a = index[t]!, b = index[t + 1]!, c = index[t + 2]!;
    if (!(isSleeve[a] && isSleeve[b] && isSleeve[c])) kept.push(a, b, c);
  }
  return kept;
}
