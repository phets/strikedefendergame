/**
 * A hurt enemy vehicle's smoke (the owner, 2026-11-29: a vehicle that has been hurt smokes, one that is nearly dead
 * burns): what a vehicle shows for the hit points the rules leave it, and where its puffs are. Drawn by smoke.ts with
 * its puffs and glows (no material of its own, so nothing new to warm).
 *
 * - **smoking** (its health under `smokeBelow`, balance.json column.hurt): a thin grey stream off its back deck,
 *   left behind as it drives and leaning downwind;
 * - **burning** (under `burnBelow`): a thicker dark stream and a small flickering fire on its deck;
 * - knocked out (0): the wreck's own fire and column (smoke.ts's FIRE), as before.
 *
 * @module
 */

import type { UnitPose } from '../standin/units';

/** The cut points, a share of a vehicle's hit points (balance.json column.hurt). */
export interface HurtCuts { smokeBelow: number; burnBelow: number }

/** What a hurt vehicle shows. */
export type HurtStage = 'none' | 'smoking' | 'burning';

/** The cut points when the balance has none. */
export const HURT_CUTS: HurtCuts = { smokeBelow: 0.99, burnBelow: 0.35 };

/** Each stage's stream: puffs alive at once, each puff's life, s, its rise, m/s, its size (m, birth and end), its
 * density, its colour (linear); how far behind the vehicle's middle it leaves its deck (a share of its body). */
export const HURT = {
  smoking: { puffs: 10, life: 4, rise: 4, from: 2.5, to: 10, density: 0.75, colour: [0.32, 0.3, 0.28] },
  burning: { puffs: 14, life: 6, rise: 5.5, from: 3, to: 14, density: 0.95, colour: [0.06, 0.052, 0.045] },
  back: 0.35,
} as const;

/** The burning vehicle's fire on its deck: its glow's size, m, and how strong it lights the ground round it (a share
 * of a wreck's). */
export const DECK_FIRE = { size: 4.5, light: 0.5 } as const;

/** What a vehicle with `health` left (a share, 0 to 1) shows; nothing for ours or for a wreck (its own fire). */
export function hurtStageOf(health: number, side: UnitPose['side'], cuts: HurtCuts = HURT_CUTS): HurtStage {
  if (side === 'ours' || health <= 0) return 'none';
  if (health < cuts.burnBelow) return 'burning';
  return health < cuts.smokeBelow ? 'smoking' : 'none';
}

/** The place puff `k`'s born (its deck, `age` s ago as it drove: behind it along its heading by its speed), into
 * `out` [x, y] (the area's frame, m). */
export function deckAt(u: Pick<UnitPose, 'x' | 'y' | 'heading' | 'speed' | 'body'>, age: number, out: number[]): number[] {
  const fx = Math.sin(u.heading), fy = Math.cos(u.heading), back = u.body * HURT.back + u.speed * age;
  out[0] = u.x - fx * back;
  out[1] = u.y - fy * back;
  return out;
}
