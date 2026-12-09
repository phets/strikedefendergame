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
