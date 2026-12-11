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

/** The start's steps and their usual share of its time (weights: steps done over steps known, until the warm-up's own
 * progress lands; the picked mission's world is most of it). Two parts, each shown on its own: the opening's own load
 * behind the olive screen (`opening`: the kit's faces and pictograms, the room with the projector and the case, its
 * shaders warmed: its loading bar), and the battle's load on the opening's still title frame (`world`: the chapter's
 * case built and warmed, the mission's world built, its lay-in warmed into the map: the 1985 fill). */
export const START_STEPS = { opening: { kit: 2, room: 4, warm: 6 }, world: { table: 12, world: 60, lay: 28 } } as const;

/** A part of the start. */
type StartPart = keyof typeof START_STEPS;
/** A step of the start. */
export type StartStep = keyof typeof START_STEPS.opening | keyof typeof START_STEPS.world;

/** Part `part`'s true share done (0 to 1) from each step's own share done (`done`, 0 to 1 each, a step missing: none
 * of it), weighted by its usual time (START_STEPS). */
export function startShareOf(part: StartPart, done: Partial<Record<StartStep, number>>): number {
  let sum = 0, all = 0;
  for (const [k, w] of Object.entries(START_STEPS[part]) as [StartStep, number][]) {
    all += w;
    sum += w * Math.min(1, Math.max(0, done[k] ?? 0));
  }
  return sum / all;
}

/** Each step's share done on this page (startStep). */
const stepsDone: Partial<Record<StartStep, number>> = {};
/** Each part's share shown so far: it never goes back. */
const shown: Record<StartPart, number> = { opening: 0, world: 0 };

/** Step `step` of the page's start `share` done (0 to 1; a step only goes forward). */
export function startStep(step: StartStep, share = 1): void {
  stepsDone[step] = Math.max(stepsDone[step] ?? 0, Math.min(1, Math.max(0, share)));
}

/** The progress hook: part `part` of the page's start, its true share done now (0 to 1; 1 once ready), never less
 * than before. */
export function startShare(part: StartPart): number {
  shown[part] = phase === 'ready' ? 1 : Math.max(shown[part], startShareOf(part, stepsDone));
  return shown[part];
}
