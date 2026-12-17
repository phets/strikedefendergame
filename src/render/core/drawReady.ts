/**
 * The battle's readiness check (in the strike video game; the laptop's diagnosis of 2026-12-17: through the try-out
 * link the battle started before the ground's pipeline was made, and three r187 passes over a draw whose pipeline is not
 * made yet, so the ground showed as haze alone for its first 6 to 7 s): the frame the battle will draw is drawn off the
 * screen, every pipeline it lacks asked of the GPU's compiler in the background and waited for, again and again, until
 * one such frame passes over nothing. Nothing is timed: the battle starts when its frame is whole, on a fast card or a
 * first run on a fresh install (no shader cache) alike.
 *
 * @module
 */

/** One test frame: drawn as the battle draws, each pipeline it asked the GPU's compiler for pushed into `made`, each
 * object it passed over (its pipeline not made yet) added to `skipped`. */
export type ReadyProbe = (made: Promise<unknown>[], skipped: Set<unknown>) => void;

/** What the check took: its test frames, and those that passed over a draw. */
interface ReadyReport { frames: number; lacking: number }

/** Draws `probe` until a frame of it asks for no pipeline and passes over no draw: after each that did, its pipelines
 * waited for and `next` (the next animation frame, so pipelines made elsewhere come back too). Stopped by `signal`. */
export async function untilDrawable(probe: ReadyProbe, next: () => Promise<void>, signal?: AbortSignal): Promise<ReadyReport> {
  let frames = 0, lacking = 0;
  for (;;) {
    signal?.throwIfAborted();
    const made: Promise<unknown>[] = [], skipped = new Set<unknown>();
    probe(made, skipped);
    frames++;
    if (!made.length && !skipped.size) return { frames, lacking };
    lacking++;
    await Promise.all(made);
    await next();
  }
}
