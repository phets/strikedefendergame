/**
 * The enemy's reserve and the hold it decides (a video game's rules; src/rules/front.ts, "The hold"): a front mission
 * may name the enemy's reserve (`front.reserve`), a finite force. Then the mission is won by holding.
 *
 * - **No park** (the owner, 2026-12-11: "the enemy vehicles all parked bunched up in a perfect grid waiting to deploy
 *   are horrible. They need to either drive in from geisa or spawn somewhere"): the reserve is not on the table. It is
 *   the list of its vehicles' types (`FrontState.reserve`), and every column the enemy sends is taken from it, in its
 *   order, as many as the wave's mix: a column as any other, driving in by its road from the table's edge. With the
 *   list empty no column is sent any more: the reserve is finite.
 * - **Spent:** the list is empty and nobody of the enemy's columns is left on a road.
 * - **A stretch stands** while its line is no more than `hold.slack` m behind where it started and is not going back.
 * - **Won:** the reserve is spent and every stretch has stood for `hold.stand` s on end since (the attack is broken:
 *   what the enemy has left in his line pushes nobody back). The loss is every front mission's: the enemy on our
 *   edge until the position's hold runs out. Taking all the ground does not win a hold while the reserve remains.
 * - **In a mission in acts** (the Geisa campaign's mission 4): the reserve feeds every act's columns, so the last
 *   act's endless list ends when the reserve is spent, and the mission is won as its last act says (the advance), never
 *   by holding.
 *
 * The cue is the columns themselves: they come in by the roads while the reserve lasts and stop when it is spent,
 * and the enemy's line, fed no more, gives. No number, no sign.
 * No dice. Pure.
 *
 * @module
 */
import type { Balance } from './spec';
import type { Battle } from './state';
import type { FrontState } from './front';
import { onStretch, type FrontSpec } from './frontFrame';

/** The enemy's reserve in a mission's front: its vehicles' types in the order they come (`at`, `facing` and `abreast`
 * placed the park it once stood in, and are no longer read). */
export interface ReservePlan { at: [number, number]; facing: number; mix: string[]; abreast?: number }

/** Whether battle `s`'s front still has some of its reserve to send. */
export function hasReserve(s: Battle): boolean {
  return !!s.front?.reserve?.length;
}

/** Whether battle `s`'s front has a reserve and it is spent: none left to send and nobody of its columns on a road. */
export function isReserveSpent(s: Battle): boolean {
  if (!s.cfg.front?.reserve) return false;
  if (hasReserve(s)) return false;
  for (const v of s.vehicles) if (v.hp > 0 && v.wave >= 0 && v.stretch === undefined) return false;
  return true;
}

/** The column of wave `s.sent` taken from the reserve (the module's note) for route `route`: its next `count`
 * vehicles, queued on the road from `first` m along it, `column.gap` apart, as every column is. */
export function sendReserve(s: Battle, b: Balance, route: number, count: number, first: number): void {
  const left = s.front?.reserve;
  if (!left) return;
  for (let k = 0; k < count && left.length; k++) {
    const type = left.shift()!;
    s.vehicles.push({ id: `r${s.sent}-${k}`, type, route, slot: k, along: first - k * b.column.gap, hp: b.types[type]?.hp ?? 100, reloadAt: 0, wave: s.sent });
  }
}

/** The hold watched this step (the module's note): `stoodAt`, since when the reserve has been spent with every
 * stretch standing; none while it is not, or a stretch does not stand. Nothing in a front without a reserve, nor in
 * a mission in acts (its advance wins). */
export function watchHold(s: Battle, f: FrontSpec, front: FrontState): void {
  if (!f.reserve || s.cfg.front?.acts) return;
  let stands = isReserveSpent(s);
  for (let k = 0; stands && k < f.stretches; k++) stands = front.flow[k]! >= 0 && front.line[k]! >= onStretch(f.ours.at, k) - f.hold.slack;
  if (!stands) delete front.stoodAt;
  else front.stoodAt ??= s.time;
}

/** Whether the hold is won (the module's note): every stretch has stood for `hold.stand` s since the reserve was
 * spent. False in a front without a reserve. */
export function isHoldWon(s: Battle): boolean {
  const f = s.cfg.front, at = s.front?.stoodAt;
  return !!f?.reserve && at !== undefined && s.time - at >= f.hold.stand;
}
