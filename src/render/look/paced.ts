/**
 * Long builds of the look in pieces (a video game; the one-page plan, src/game/worldBuild.ts): a builder written as a
 * generator yields between its pieces (a row of trees, a house) and returns what it built. Run at once (`drain`: the
 * look pages, the tests) or paced by the world's slicer (`paced`: behind the sand table, every frame within its budget),
 * it builds the same thing.
 *
 * @module
 */

/** A builder in pieces: it yields between them and returns what it built. */
export type Pieces<T> = Generator<void, T, void>;

/** What awaits between pieces: the world's slicer's `step` (src/game/worldBuild.ts), or nothing (at once). */
export type Step = (() => Promise<void>) | undefined;

/** Runs `g` at once. */
export function drain<T>(g: Pieces<T>): T {
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}

/** Runs `g`, awaiting `step` between its pieces (at once where none is given). */
export async function paced<T>(g: Pieces<T>, step: Step): Promise<T> {
  if (!step) return drain(g);
  for (;;) { const r = g.next(); if (r.done) return r.value; await step(); }
}

/** A geometry's position and its triangles' index, as `vertexNormalsInPieces` reads them (a three.js BufferGeometry). */
interface Shape {
  getAttribute(name: 'position' | 'normal'): { array: ArrayLike<number>; count: number } | undefined;
  getIndex(): { array: ArrayLike<number> } | null;
  setAttribute(name: 'normal', a: unknown): unknown;
}

/** Makes `normal` the attribute that `make(array)` wraps (a three.js Float32BufferAttribute of 3 a vertex). */
type NormalAttribute = (array: Float32Array) => unknown;

/** `geo`'s vertex normals as three's computeVertexNormals makes them (each triangle's area-weighted normal summed on its
 * corners, then made unit), in pieces of `piece` triangles. */
export function* vertexNormalsInPieces(geo: Shape, make: NormalAttribute, piece = 20000): Pieces<void> {
  const p = geo.getAttribute('position')!.array, count = geo.getAttribute('position')!.count, n = new Float32Array(3 * count);
  const ix = geo.getIndex()?.array, corners = ix ? ix.length : count;
  for (let t = 0; t + 2 < corners; t += 3) {
    const a = ix ? ix[t]! : t, b = ix ? ix[t + 1]! : t + 1, c = ix ? ix[t + 2]! : t + 2;
    const bx = p[3 * b]!, by = p[3 * b + 1]!, bz = p[3 * b + 2]!;
    const cbx = p[3 * c]! - bx, cby = p[3 * c + 1]! - by, cbz = p[3 * c + 2]! - bz, abx = p[3 * a]! - bx, aby = p[3 * a + 1]! - by, abz = p[3 * a + 2]! - bz;
    const nx = cby * abz - cbz * aby, ny = cbz * abx - cbx * abz, nz = cbx * aby - cby * abx;
    n[3 * a]! += nx; n[3 * a + 1]! += ny; n[3 * a + 2]! += nz;
    n[3 * b]! += nx; n[3 * b + 1]! += ny; n[3 * b + 2]! += nz;
    n[3 * c]! += nx; n[3 * c + 1]! += ny; n[3 * c + 2]! += nz;
    if ((t / 3) % piece === piece - 1) yield;
  }
  for (let v = 0; v < count; v++) {
    const l = Math.hypot(n[3 * v]!, n[3 * v + 1]!, n[3 * v + 2]!) || 1;
    n[3 * v]! /= l; n[3 * v + 1]! /= l; n[3 * v + 2]! /= l;
    if (v % (3 * piece) === 3 * piece - 1) yield;
  }
  geo.setAttribute('normal', make(n));
}
