/**
 * The stars (a video game's rules): a mission shows three conditions chosen from a pool (a front mission two), each with its own
 * threshold (plain data in the mission's file); each one met is a star. The figures come from the tally kept beside
 * the battle (src/rules/tally.ts). Whether the mission was won is not judged here: the caller gives stars only for a
 * won mission. Pure.
 *
 * @module
 */
import { strikesOf, type Tally } from './tally';

/** A star condition as a mission's file names it (`is`) with its threshold:
 *
 * - `hold`: the weakest position ends with at least `x` percent of its hold;
 * - `keepOut`: at most `n` enemy vehicles ever entered a position;
 * - `noLoss`: at most `n` aircraft shot down;
 * - `aaQuick`: every anti-aircraft vehicle knocked out within `t` s of coming onto the map;
 * - `tempo`: at least `n` waves beaten before the next one entered;
 * - `thrift`: at most `x` money spent;
 * - `multiKill`: at least `n` strikes that knocked out `k` or more vehicles each;
 * - `early`: at least `n` waves called early (src/rules/earlyCall.ts; a call needs a clear field, so each is also a
 *   wave beaten in time: a stronger tempo);
 * - `overlap`: at least `n` waves on the map at once, some time in the battle. A dare: calls never make it (they need a
 *   clear field), only letting a wave live until the next comes in on its own. Never set beside `early` in one
 *   mission: the two pull opposite ways.
 * - `spareTown`: no empty house destroyed, strictly (the owner, 2026-12-01: "flattening ZERO empty houses keeps it;
 *   one empty house destroyed loses it"). An empty house is one with neither an enemy nest nor our team in it
 *   (src/rules/buildings.ts); levelling a nest's house never costs it. No threshold: it is always zero.
 * - `within`: the mission won within `t` s (a front mission's speed; the owner, 2026-12-09: "speed and clean hands");
 * - `cleanHands`: none of our tanks at the front hurt by our own calls (src/rules/front.ts). No threshold: zero.
 * - `flatten`: at least `n` of the front's sources flattened, every big building of each destroyed
 *   (src/rules/frontSources.ts; BORDER's zones A and B). */
export type Condition =
  | { is: 'hold'; x: number }
  | { is: 'keepOut'; n: number }
  | { is: 'noLoss'; n: number }
  | { is: 'aaQuick'; t: number }
  | { is: 'tempo'; n: number }
  | { is: 'thrift'; x: number }
  | { is: 'multiKill'; n: number; k: number }
  | { is: 'early'; n: number }
  | { is: 'overlap'; n: number }
  | { is: 'spareTown' }
  | { is: 'within'; t: number }
  | { is: 'cleanHands' }
  | { is: 'flatten'; n: number };

/** The pool's ids, in the order the design lists them. */
export const CONDITIONS = ['hold', 'keepOut', 'noLoss', 'aaQuick', 'tempo', 'thrift', 'multiKill', 'early', 'overlap', 'spareTown', 'within', 'cleanHands', 'flatten'] as const;

/** The tally's figure for condition `c`: the number shown beside its threshold. */
export function figureOf(t: Tally, c: Condition): number {
  switch (c.is) {
    case 'hold': return t.hold;
    case 'keepOut': return t.entered;
    case 'noLoss': return t.downed;
    case 'aaQuick': return t.aaLongest;
    case 'tempo': return t.tempo;
    case 'thrift': return t.spent;
    case 'multiKill': return strikesOf(t, c.k);
    case 'early': return t.early;
    case 'overlap': return t.overlap;
    case 'spareTown': return t.razed;
    case 'within': return t.time;
    case 'cleanHands': return t.ownHurt;
    case 'flatten': return t.flattened;
  }
}

/** The threshold of condition `c`: the number its figure is held against. */
export function targetOf(c: Condition): number {
  switch (c.is) {
    case 'hold': case 'thrift': return c.x;
    case 'keepOut': case 'noLoss': case 'tempo': case 'multiKill': case 'early': case 'overlap': case 'flatten': return c.n;
    case 'aaQuick': case 'within': return c.t;
    case 'spareTown': case 'cleanHands': return 0;
  }
}

/** Whether more is better for condition `c` (its figure must reach the threshold), or less (it must not pass it). */
export const isMoreBetter = (c: Condition): boolean => c.is === 'hold' || c.is === 'tempo' || c.is === 'multiKill' || c.is === 'early' || c.is === 'overlap' || c.is === 'flatten';

/** Whether the tally meets condition `c`. A time is met within a hundredth of a step of its threshold (the clock's
 * sums are not exact). */
export function isMet(t: Tally, c: Condition): boolean {
  const figure = figureOf(t, c), target = targetOf(c);
  if (isMoreBetter(c)) return figure >= target;
  return figure <= target + (c.is === 'aaQuick' || c.is === 'within' ? 1e-4 : 0);
}

/** The stars earned: for each of a mission's conditions, in their order, whether the tally meets it. */
export const metStarsOf = (t: Tally, conditions: readonly Condition[]): boolean[] => conditions.map(c => isMet(t, c));
