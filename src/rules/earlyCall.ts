/**
 * The early call (a video game's rules; the owner's approval of 2026-11-28, item 7 of that day's playtest): once every
 * vehicle sent is knocked out (the field clear) and the next wave is more than EARLY_MIN_S away, the player may call it
 * now. The call pays a bonus for the time skipped: the next wave's own bonus, pro rata of its gap, times the waves'
 * `early` share (src/balance.json; a mission may set its own, 0 none). Every later wave moves up with it (the battle
 * counts each gap from the wave before). Called waves are kept (`Battle.called`) for the star `early`.
 *
 * Only on a clear field: the bot runs of 2026-11-28 showed a call at any time losing the hard missions even unpaid
 * (two waves at once), and winning the easy ones too cheaply when paid. Calls never put two waves on the map; that is
 * left to the star `overlap` (src/rules/stars.ts), a dare won only by letting a wave live. Pure.
 *
 * @module
 */
import { isLost } from './refusal';
import type { Balance, WavesSpec } from './spec';
import type { Battle } from './state';

/** The least time left before the next wave for a call to be open, s: under it, calling gains nothing worth a press. */
export const EARLY_MIN_S = 5;

/** The time between wave `n - 1` and wave `n` (the first's from the start), s. */
const gapBefore = (w: WavesSpec, n: number): number => (n === 0 ? w.first : w.before?.[n] ?? w.every);

/** Whether the field is clear: every vehicle sent so far knocked out (none still queued at its entry). */
const isFieldClear = (s: Battle): boolean => s.vehicles.every(v => v.hp <= 0);

/** Whether the player may call the next wave now: a share set, the battle on, a next wave due more than EARLY_MIN_S
 * away, the field clear. */
export function isCallOpen(s: Battle, b: Balance): boolean {
  const w = b.waves, left = s.nextColumn - s.time;
  return !!w && (w.early ?? 0) > 0 && !isLost(s) && Number.isFinite(left) && left > EARLY_MIN_S && isFieldClear(s);
}

/** What a call now would pay: the next wave's bonus over its gap, times the seconds left, times the share (0 while the
 * call is not open). */
export function earlyBonus(s: Battle, b: Balance): number {
  if (!isCallOpen(s, b)) return 0;
  const w = b.waves!, n = s.sent, bonus = w.bonus + w.bonusGrowth * n;
  return Math.round((w.early! * bonus * (s.nextColumn - s.time)) / Math.max(1, gapBefore(w, n)));
}

/** Calls the next wave now if the call is open: it enters at the next step, the bonus is paid (shown rising from the
 * position) and the wave is kept as called. Returns the bonus paid, or null if the call was not open. */
export function callEarly(s: Battle, b: Balance): number | null {
  if (!isCallOpen(s, b)) return null;
  const pay = earlyBonus(s, b);
  s.nextColumn = s.time;
  s.money += pay;
  s.earned.push({ x: b.position.x, y: b.position.y, amount: pay, t: s.time });
  s.called.push(s.sent);
  return pay;
}
