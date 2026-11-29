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
 * density, its colour (linear); how far behind the vehicle's middle it leaves its deck (a share of its body); and how
 * much of the vehicle's own speed a puff keeps behind it (the rest carried along in its wake, so the stream stands up
 * as a column over the trees, not laid flat along the road); and how much of the puffs' thinning they show (at the
 * layer's full thinning they were gone before the tree line). Read from the play camera at a glance (the lead, 2026-11-29:
 * the first numbers were "barely visible" there): a pale grey column over the tree line, and a dark one, burning. */
export const HURT = {
  smoking: { puffs: 12, life: 7, rise: 9, from: 3, to: 20, density: 1, colour: [0.5, 0.48, 0.45] },
  burning: { puffs: 14, life: 9, rise: 10, from: 4, to: 28, density: 1, colour: [0.08, 0.07, 0.062] },
  back: 0.35,
  trail: 0.3,
  fade: 0.55,
} as const;

/** The burning vehicle's fire on its deck: its glow's size, m, its brightness (over the wreck fires' 1: bright enough to
 * show through the column marks' tint), its height over the ground, m (above the hull), and how strong it lights the
 * ground round it (a share of a wreck's). */
export const DECK_FIRE = { size: 7, glow: 2.6, lift: 3.5, light: 0.6 } as const;

/** What a vehicle with `health` left (a share, 0 to 1) shows; nothing for ours or for a wreck (its own fire). */
export function hurtStageOf(health: number, side: UnitPose['side'], cuts: HurtCuts = HURT_CUTS): HurtStage {
  if (side === 'ours' || health <= 0) return 'none';
  if (health < cuts.burnBelow) return 'burning';
  return health < cuts.smokeBelow ? 'smoking' : 'none';
}

/** The place puff `k`'s born (its deck, `age` s ago as it drove: behind it along its heading by HURT.trail of the way it
 * drove since), into `out` [x, y] (the area's frame, m). */
export function deckAt(u: Pick<UnitPose, 'x' | 'y' | 'heading' | 'speed' | 'body'>, age: number, out: number[]): number[] {
  const fx = Math.sin(u.heading), fy = Math.cos(u.heading), back = u.body * HURT.back + u.speed * HURT.trail * age;
  out[0] = u.x - fx * back;
  out[1] = u.y - fy * back;
  return out;
}
