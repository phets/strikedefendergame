/**
 * The enemy's attack called off (a video game's rules; the owner of 2026-12-21, BORDER: "Mission 1 is won
 * unexpectedly. There are still plenty of red units on the map and columns heading towards the border but the game
 * finishes and I won without knowing why ... there also has to be an evident stop in enemy reinforcements"): a front
 * won by breaking the enemy's push (src/rules/frontSources.ts) ends his reinforcements in sight before it is won.
 *
 * - **Called off** (`FrontState.calledOffAt`): the first step the push is spent (every column of it sent or cut, none
 *   of it left on a road) with every stretch of ours standing (src/rules/frontReserve.ts). From then on, for good:
 *   - no column is sent any more (the waves' list, which repeats past the push, ends there);
 *   - his line is filled no more (src/rules/frontRefill.ts): what he has left in it thins as it is knocked out;
 *   - every vehicle of his still on a road, a column's or one driving up to fill his line, turns back
 *     (`Vehicle.isTurned`): it drives back down its road, facing the way it came, and leaves the table by its entry,
 *     where its road starts (off the map from then: `isLeft`). One not yet on the map leaves at once. A turned
 *     vehicle joins no line and can still be hit.
 * - **The win** (src/rules/frontReserve.ts isHoldWon): called off, and every stretch standing `hold.stand` s on end
 *   since (or since the last time one gave). So the mission is never won while a column still drives toward the
 *   border: from the call-off every vehicle of his on a road drives away from it (those turned back may still be
 *   seen driving off at the win: waiting for the last to leave the table took up to four minutes more).
 * - **The cue** is the world: the columns on the roads turn round and drive off east, the entry roads go quiet, no
 *   tank comes up to fill his line; and the controller's calls (src/game/radio/controller.ts `calledOff`, then
 *   `attackOver` just before the win). No ink, no counter.
 *
 * Pure; no dice.
 *
 * @module
 */
import type { Battle, Vehicle } from './state';
import type { FrontState } from './front';
import { isPushSpent, lastPushOf } from './frontSources';

/** Whether battle `s`'s front is one whose enemy calls his attack off: won by breaking his push (no reserve, no acts). */
export const isCallingOff = (s: Battle): boolean => { const f = s.cfg.front; return !!f && !f.reserve && !f.acts && lastPushOf(s.cfg.waves) >= 0; };

/** Whether the enemy's attack has been called off in battle `s` (the module's note). */
export const isCalledOff = (s: Battle): boolean => s.front?.calledOffAt !== undefined;

/** Whether vehicle `v` has turned back and left the table by its entry (it stays in the battle's list, off the map, as
 * a column's vehicle not yet on it does: the list only grows, src/rules/tally.ts). */
export const isLeft = (v: Vehicle): boolean => !!v.isTurned && v.along <= 0;

/** This step's call-off (the module's note): called off the first step the push is spent with every stretch
 * standing (`stands`), every vehicle on a road turned back. Nothing in a front that does not call off, nor once it is
 * called off. */
export function watchCallOff(s: Battle, front: FrontState, stands: boolean): void {
  if (front.calledOffAt !== undefined || !stands || !isCallingOff(s) || !isPushSpent(s)) return;
  front.calledOffAt = s.time;
  s.nextColumn = Infinity;
  // (One not yet on the map leaves at once: isLeft.)
  for (const v of s.vehicles) if (v.hp > 0 && !v.at && v.stretch === undefined) v.isTurned = true;
}
