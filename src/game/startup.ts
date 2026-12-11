/**
 * The game's start behind the splash (a video game; the owner's "warm everything at start", 2026-12-09): from the first
 * table screen's build until everything the chooser and the first mission draw is built, the page is starting. Meanwhile
 * every warm-up runs whole, nothing spread over frames (src/render/core/warmUp.ts, the world's build in
 * src/render/look/lookView.ts), the splash covering the page; once it is done the game is ready, and from then nothing
 * warms behind the play.
 *
 * The splash's look (its picture, its hand-over) is not this module's: it waits for `whenGameReady()`.
 *
 * @module
 */

/** The longest the start's work runs before the page draws a frame, ms (the world's build and its warm-up, behind the
 * loading screen): the owner's "freezes up to 3 s are acceptable" (2026-12-11) on a GTX 970 class CPU, about half
 * the 3070 laptop's speed, with room for a step that runs past it (a step's work is not cut, only the next one put
 * off). Whole, the start held its frames 9 s (the warm-up's first batch), 4 s and 3 s on the 3070. */
export const START_SLICE_MS = 1000;

/** Where the page's start stands: not begun (a page opened straight on a battle, the tests), starting, or ready. */
type Phase = 'idle' | 'starting' | 'ready';

let phase: Phase = 'idle';
let tellReady: () => void = () => {};
const ready = new Promise<void>(r => { tellReady = r; });

/** The page's start begun: the first table screen is being built (later calls change nothing). */
export function beginStartup(): void {
  if (phase === 'idle') phase = 'starting';
}

/** Whether the page is starting: its warm-ups run whole, nothing spread over frames. */
export function isStarting(): boolean {
  return phase === 'starting';
}

/** How far the start has got, 0 to 1 (the loading screen's fill): what `setStartProgress` was given, 1 once ready. */
let progressOf: () => number = () => 0;

/** How far the start has got, 0 to 1, by the usual time of its parts (the screen's tables, the world's build and its
 * warm-up, the world laid into the table): 1 once the game is ready, 0 before the start has begun. */
export function startProgress(): number {
  return phase === 'ready' ? 1 : phase === 'idle' ? 0 : Math.max(0, Math.min(1, progressOf()));
}

/** The start's progress read from `f` (its world's, set by the table screen once it knows the world it waits for). */
export function setStartProgress(f: () => number): void {
  progressOf = f;
}

/** A world's progress (lookView.ts: its build to 0.4, its wait for the shelf and its uploads to 0.5, its warm-up to 1)
 * as a share of the time it takes behind the loading screen (on the 3070: 9, 11 and 11 s), so the fill moves evenly. */
export function startShare(w: number): number {
  const at = [[0, 0], [0.4, 0.29], [0.5, 0.64], [1, 1]] as const;
  for (let k = 1; k < at.length; k++) if (w <= at[k]![0]) return at[k - 1]![1] + ((w - at[k - 1]![0]) / (at[k]![0] - at[k - 1]![0])) * (at[k]![1] - at[k - 1]![1]);
  return 1;
}

/** Everything the start warms is done: the game is ready (once a page). */
export function gameReady(): void {
  if (phase === 'ready') return;
  phase = 'ready';
  tellReady();
}

/** Settles once every warm-up of the start is done (the splash's cue to hand over to the table). */
export function whenGameReady(): Promise<void> {
  return ready;
}
