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
