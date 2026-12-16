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

/** How far the start has got, 0 to 1 (the loading sheet's ticks, src/ui/table/loadingSheet.ts): what `setStartProgress` was given, 1 once ready. */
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

/** The parts of the battle's load behind the opening (the owner, 2026-12-15: the loading sheet's ticks honest, the last
 * only when the case is about to open), each weighted by its usual share of the load's time (a cold start on the RTX
 * 5080, 2026-12-16: the world's build and warm-up some 9 s, its lay-in on the table, its shaders warmed, some 10 s, the
 * briefings' maps some 3.5 s of work, between the world's slices): the world (`startShare` of its progress), its
 * lay-in, the briefings painted. */
export const LOAD_WEIGHTS = { world: 0.4, lay: 0.45, briefs: 0.15 } as const;

/** The battle's load's share done (0 to 1) from each part's own (0 to 1 each, LOAD_WEIGHTS): 1 only once every part is
 * whole (a sum just short of 1 is held under it). */
export function loadShareOf(done: { world: number; lay: number; briefs: number }): number {
  const c = (v: number) => Math.min(1, Math.max(0, v)), W = LOAD_WEIGHTS;
  if (c(done.world) >= 1 && c(done.lay) >= 1 && c(done.briefs) >= 1) return 1;
  return Math.min(0.999, W.world * c(done.world) + W.lay * c(done.lay) + W.briefs * c(done.briefs));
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

/** The opening's own load behind the olive screen (the olive screen's bar: steps done over steps known, each weighted
 * by its usual time): the kit's faces and pictograms, the room with the projector and the case, its shaders warmed,
 * the chapter's case (its map, mission slide and foam tray) built and warmed. The battle's own load, on the opening's
 * still title frame, is `startProgress` (the loading sheet's ticks). */
export const OPENING_STEPS = { kit: 2, room: 4, warm: 6, table: 14 } as const;

/** A step of the opening's own load. */
export type OpeningStep = keyof typeof OPENING_STEPS;

/** The opening's own load's share done (0 to 1) from each step's own share done (`done`, 0 to 1 each, a step missing:
 * none of it), weighted by its usual time (OPENING_STEPS). */
export function openingShareOf(done: Partial<Record<OpeningStep, number>>): number {
  let sum = 0, all = 0;
  for (const [k, w] of Object.entries(OPENING_STEPS) as [OpeningStep, number][]) {
    all += w;
    sum += w * Math.min(1, Math.max(0, done[k] ?? 0));
  }
  return sum / all;
}

/** Each step's share done on this page (openingStep), and the share shown so far (it never goes back). */
const stepsDone: Partial<Record<OpeningStep, number>> = {};
let openingShown = 0;

/** Step `step` of the opening's own load `share` done (0 to 1; a step only goes forward). */
export function openingStep(step: OpeningStep, share = 1): void {
  stepsDone[step] = Math.max(stepsDone[step] ?? 0, Math.min(1, Math.max(0, share)));
}

/** The opening's own load's share done now (0 to 1), never less than before. */
export function openingShare(): number {
  openingShown = Math.max(openingShown, openingShareOf(stepsDone));
  return openingShown;
}
