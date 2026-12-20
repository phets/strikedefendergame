/**
 * The intro's rules (in the strike video game; the owner, 2026-12-20, round 2's picks: the 80s FEZ GAMES ident, then
 * Title 1, POINT ALPHA 1985 slammed on): two animations in sequence, a click skipping the one playing (the first click
 * the ident, the next the title), the title's last frame held as the loading screen, its speed-stripe bar showing the
 * load's true share, never going back.
 *
 * The hold is an event, not a time (the owner: "there has to be a code hook that deterministically starts the loading
 * on the last frame (which is reached also by skipping the animation)"): the title's animations finished, naturally
 * or by a skip's `finish()`, and that frame painted, is the one path to it (`driveIntro`); the game's load waits for
 * it (`whenHeld`), and it happens once. No clock and no timer decide it. Pure: given the animations, so the tests pin it.
 *
 * @module
 */

/** How long the FEZ GAMES ident plays, s, then the title's animation, s (round 2's ident-80s and title-1): the scenes'
 * lengths, not the gate's. */
export const IDENT_S = 3.9, TITLE_S = 8.6;

/** Where the title's last frame lies on the scenes' shared clock, s (the looping parts placed there on a skip). */
export const HELD_AT_S = IDENT_S + TITLE_S;

/** An animation as the intro's rules see it (a Web Animation): it can be finished at once, and says when it is. */
interface Played { finish(): void; readonly finished: Promise<unknown> }

/** A looping motion (the film grain): stopped at the hold. */
interface Looping { pause(): void }

/** The intro driven by its animations: the ident's (none: a page that starts on the held title) and the title's, each
 * as played now, and its loops (stopped at the hold: the held loading frame is still, only its bar moves; the owner,
 * 2026-12-20: motion on it stuttered under the load and read as the animation still playing); `painted` settles once a frame has been drawn; `skippedTo` places the rest (the title's start after
 * the ident is skipped, the held frame's loops after the title is). The title's every animation finished, then a frame
 * painted: the title is held, once. */
export function driveIntro(scenes: { ident: readonly Played[]; title: readonly Played[]; loops?: readonly Looping[] }, painted: () => Promise<void>, skippedTo: (to: 'title' | 'held') => void = () => {}) {
  let step: 'ident' | 'title' | 'held' = scenes.ident.length ? 'ident' : 'title';
  let tellHeld: () => void = () => {};
  const held = new Promise<void>(resolve => { tellHeld = resolve; });
  const allFinished = (list: readonly Played[]) => Promise.all(list.map(a => a.finished));
  void allFinished(scenes.ident).then(() => { if (step === 'ident') step = 'title'; });
  // (The one way to the hold: the title's animations all finished, however they got there, and that frame painted.)
  void allFinished(scenes.title).then(() => { for (const l of scenes.loops ?? []) l.pause(); }).then(painted).then(() => { step = 'held'; tellHeld(); });
  return {
    /** A click: the animation playing finished at once (the ident, or the title: its end is the held frame). */
    skip(): void {
      if (step === 'ident') {
        step = 'title';
        for (const a of scenes.ident) a.finish();
        skippedTo('title');
      } else if (step === 'title') {
        for (const a of scenes.title) a.finish();
        skippedTo('held');
      }
    },
    /** Whether the title is held (its last frame painted). */
    isHeld: () => step === 'held',
    /** Settles once, when the title's last frame is painted: the game's load starts only then. */
    whenHeld: (): Promise<void> => held,
  };
}

/** The bar's share shown: each share given (0 to 1) shown never less than before. */
export function shownShare(): (share: number) => number {
  let shown = 0;
  return share => {
    shown = Math.max(shown, Math.min(1, Math.max(0, Number.isFinite(share) ? share : 0)));
    return shown;
  };
}

/** The sand table's load as one share (0 to 1) for the intro's bar: the opening's own load (the room, its shaders,
 * the case: src/game/startup.ts `openingShare`), then the battle's (the world, its lay-in, the briefings:
 * `startProgress`, from loadShareOf), by their usual times (a cold start on the RTX 5080: about a third and two
 * thirds). */
export function tableShareOf(opening: number, load: number): number {
  const c = (v: number) => Math.min(1, Math.max(0, v));
  return 0.35 * c(opening) + 0.65 * c(load);
}
