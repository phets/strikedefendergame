/**
 * A world built behind the page's frames (a video game; the one-page plan of 2026-11-27, src/game/stage.ts): its
 * work in parts, each cut into pieces that yield to the page between them, so every frame the table draws while a
 * world builds stays within the frame budget (16.6 ms on the owner's machine: the lead's ruling), and stopped at once
 * when the pick moves to another place, with whatever was built freed.
 *
 * Rendering cuts the look's build into the parts (src/render/look); this file only schedules them and keeps them.
 *
 * @module
 */
import type { Place, World } from './stage';

/** Hands the page its frames back while a world builds. */
export interface Slicer {
  /** Settles at once while this frame's slice lasts; once spent, after the next frame is drawn. Rejects with the
   * signal's reason when the build is stopped. Awaited between pieces of work. */
  step(): Promise<void>;
  /** The longest run of work between two yields so far, ms (a piece too big for the slice shows here). */
  longest(): number;
}

/** Waits for the page's next frame to be drawn: the frame callback, then a task after it (its draw is done). */
export const afterNextFrame = (): Promise<void> => new Promise(r => requestAnimationFrame(() => setTimeout(r)));

/** A slicer giving the work `budgetMs` of each frame (by `now`, ms), waiting with `wait` once it is spent. */
export function createFrameSlicer(signal: AbortSignal, budgetMs = 4, now: () => number = () => performance.now(), wait: () => Promise<void> = afterNextFrame): Slicer {
  let sliceAt = now(), longestMs = 0;
  return {
    async step() {
      signal.throwIfAborted();
      const ran = now() - sliceAt;
      longestMs = Math.max(longestMs, ran);
      if (ran < budgetMs) return;
      await wait();
      signal.throwIfAborted();
      sliceAt = now();
    },
    longest: () => longestMs,
  };
}

/** One part of a world: its share of the whole build (for the start lamp's progress), how it is built (yielding
 * through the slicer, and given the parts built before it), and how it is freed. */
export interface WorldPart<T, R> {
  weight: number;
  build(slicer: Slicer, before: Partial<R>): Promise<T>;
  dispose(made: T): void;
}

/** The parts of a world whose built parts are `R`, in the order they are built. */
type WorldParts<R> = { [K in keyof R]: WorldPart<R[K], R> };

/** A world being built from parts: the stage's World, with its parts once built and how far it has got. */
interface PartsWorld<R> extends World {
  /** The parts built (all of them once `ready` has settled). */
  parts(): Partial<R>;
  /** The share of the build done, 0 to 1 (by the parts' weights). */
  progress(): number;
  /** The longest run of work between two yields, ms, and the part it was in. */
  longest(): { ms: number; part: string };
}

/**
 * Builds `place`'s world from `parts`, in their order, each yielding through one slicer of `budgetMs` a frame. Stopped
 * by `signal` or by `dispose()`, or failing in a part, it frees the parts built, last first, and `ready` rejects;
 * `dispose()` after `ready` frees them all.
 */
export function buildWorld<R>(place: Place, parts: WorldParts<R>, signal: AbortSignal, options: { budgetMs?: number; now?: () => number; wait?: () => Promise<void> } = {}): PartsWorld<R> {
  const own = new AbortController(), stop = () => own.abort(signal.reason);
  if (signal.aborted) stop(); else signal.addEventListener('abort', stop, { once: true });
  const slicer = createFrameSlicer(own.signal, options.budgetMs, options.now, options.wait);
  const built: Partial<R> = {}, order: (keyof R)[] = [], keys = Object.keys(parts) as (keyof R)[];
  const total = keys.reduce((s, k) => s + parts[k].weight, 0) || 1;
  let done = 0, isDone = false, isFreed = false, worst = { ms: 0, part: '' };
  const free = () => {
    if (isFreed) return;
    isFreed = true;
    signal.removeEventListener('abort', stop);
    for (const k of order.reverse()) parts[k].dispose(built[k] as R[typeof k]);
    order.length = 0;
  };
  const ready = (async () => {
    try {
      for (const k of keys) {
        const made = await parts[k].build(slicer, built);
        if (isFreed) { parts[k].dispose(made); own.signal.throwIfAborted(); }
        built[k] = made;
        order.push(k);
        done += parts[k].weight;
        if (slicer.longest() > worst.ms) worst = { ms: slicer.longest(), part: String(k) };
        own.signal.throwIfAborted();
      }
      isDone = true;
    } catch (e) {
      free();
      throw e;
    }
  })();
  // (A build stopped is not an error of the page's: whoever waits on `ready` sees the rejection.)
  ready.catch(() => {});
  return {
    place,
    ready,
    isReady: () => isDone && !isFreed,
    parts: () => built,
    progress: () => (isFreed ? 0 : done / total),
    longest: () => worst,
    dispose() { own.abort(new DOMException('the world was let go', 'AbortError')); free(); },
  };
}
