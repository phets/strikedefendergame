/**
 * The measures' switch for C3, the CPU cut (in the strike video game; the owner's "C3 CPU cut first", 2026-12-07): on,
 * the cuts are in (the play's own setting, always); off, the frame does the work as before C3, so tools/cpuCut.mjs
 * compares the two at the same moment of one battle. Never play.
 *
 * @module
 */

/** Whether C3's cuts are in. */
let isCut = true;
/** What follows the switch (the renderer's walk, rendererInternals.ts). */
const followers: ((on: boolean) => void)[] = [];

/** Whether C3's cuts are in (always, but in the measures). */
export const isCpuCut = (): boolean => isCut;

/** `follow` called with the switch's state now and at every change. */
export function followCpuCut(follow: (on: boolean) => void): void {
  followers.push(follow);
  follow(isCut);
}

/** The measures' switch: off puts the work back as it was before C3 (`__strike.setCpuCut`). Never play. */
export function setCpuCut(on: boolean): void {
  isCut = on;
  for (const follow of followers) follow(on);
}

/** Whether the unit shelf is drawn every frame (the measures' hold: a busy wave's case, every run alike). */
let isShelfHeld = false;

/** Whether the unit shelf is held drawing every frame (shelf.ts). */
export const isShelfDrawnAlways = (): boolean => isShelfHeld;

/** The measures' hold: the unit shelf drawn every frame, whatever moves on it (`__strike.holdShelfDrawing`; the shelf
 * otherwise draws only when something on it changes, so a run's shelf cost hung on the battle's moment). Never play. */
export function holdShelfDrawing(on: boolean): void {
  isShelfHeld = on;
}
