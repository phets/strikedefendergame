/**
 * The explosions' look by what struck (a video game; booms.ts draws them): each kind's size, life, layers, shake and
 * dip, the gun run's and the carpet's spreads, the light, halo and shockwave, the column and its fires, the pools'
 * sizes and the fireball's colours. Numbers a player sees; the rules' own (damage, radius) are in balance.json.
 *
 * @module
 */

import { BLAST_S } from './blasts';

/** What struck. */
export type Kind = 'gun' | 'missile' | 'light' | 'bomb' | 'heavy' | 'carpet';
/** The detail drawn: everything, the laptop's share, or the least. */
export type BoomLevel = 'full' | 'lite' | 'least';

/** Each kind's look: the fireball's width, m; its life, s; its layers; how tall it climbs (over its width); the flash's
 * life, s; the debris pieces and their speed, m/s; the shake at 720 p, px; the zoom punch (0 to 1); the exposure dip's
 * depth (0 to 1); the gap between two blasts of one strike, s; the column's puff size over the width and its rise, m/s
 * (0: none); the ground fires. */
export const SIZE: Readonly<Record<Kind, { d: number; life: number; layers: number; climb: number; flash: number; debris: number; speed: number; shake: number; punch: number; dip: number; gap: number; column: number; rise: number; fires: number }>> = {
  gun: { d: 7, life: 0.45, layers: 1, climb: 0.6, flash: 0.06, debris: 0, speed: 45, shake: 2.5, punch: 0, dip: 0.15, gap: 0.03, column: 0, rise: 0, fires: 0 },
  missile: { d: 26, life: 1.1, layers: 5, climb: 1.8, flash: 0.1, debris: 10, speed: 32, shake: 4, punch: 0.4, dip: 0.7, gap: 0.1, column: 0.45, rise: 7, fires: 1 },
  light: { d: 32, life: 1.4, layers: 5, climb: 0.9, flash: 0.09, debris: 10, speed: 28, shake: 4, punch: 0.4, dip: 0.6, gap: 0.22, column: 0.8, rise: 5, fires: 2 },
  bomb: { d: 60, life: 2.3, layers: 8, climb: 1, flash: 0.1, debris: 16, speed: 36, shake: 8, punch: 0.8, dip: 1, gap: 0.12, column: 1, rise: 7.5, fires: 4 },
  heavy: { d: 45, life: 1.9, layers: 7, climb: 0.9, flash: 0.1, debris: 14, speed: 32, shake: 6, punch: 0.7, dip: 0.9, gap: 0.2, column: 0.9, rise: 6, fires: 3 },
  carpet: { d: 62, life: 2.5, layers: 7, climb: 1, flash: 0.1, debris: 10, speed: 36, shake: 10, punch: 1, dip: 1, gap: 0.085, column: 1.1, rise: 6.5, fires: 3 },
};
/** The heavy bomber's carpet: the fewest blasts drawn and the least length of its line, m, their spread across it, m. */
export const CARPET = { blasts: 24, m: 500, across: 80 } as const;
/** The A-10's gun run (the lead, 2026-11-27: "the first thing every new player fires ... a signature moment"): the
 * fewest hits drawn and the least length of their line, m, their spread across it, m; a dirt fountain's height (m,
 * least and its spread), width, m, and life, s; its spark burst's sparks; the dust plume's puffs a hit and their life,
 * s; how near a vehicle stands to a hit to be struck by it, m; the camera's reach for the shake, m. (Sparks only off a
 * vehicle struck, and no ricochets: the owner, 2026-12-13, explosions "look too much like fireworks"; a 30 mm burst is
 * dust and a flash.) */
export const GUN = { hits: 30, m: 170, across: 4, high: 13, spread: 6, wide: 5, life: 1.6, sparks: 3, plume: 2, plumeS: 10, struck: 7, nearM: 500 } as const;
/** The ground light's reach over the fireball's width and its life, s; the halo's size over the ball's and its life
 * over the ball's; the shockwave's reach over the width, its race out, s, and the dust ring's life, s. */
export const LIGHT = { reach: 3, s: 0.5 } as const, HALO = { size: 2.5, life: 0.55 } as const, SHOCK = { reach: 2, s: 0.4, dust: 2.5 } as const;
/** The column: how long it is fed, s, a puff every this many s, each puff's life, s; the ground fires' life, s, and the
 * embers' fall, s. */
// (Fed half as long and thinner than it was: the owner, 2026-11-30, "the smoke is too big, dense and lasts too long".)
export const COLUMN = { s: 14, every: 0.7, life: 10 } as const, FIRE_S = 18, EMBERS = { s: 6, n: 10 } as const;
/** How long the picture keeps a blast, s; how long after a vehicle is seen knocked out it pops again, s; the most
 * shake, px at 720 p; how long a shake and a punch last, s. */
export const KEEP_S = Math.max(COLUMN.s + COLUMN.life, BLAST_S), POP_S = 0.7, MOST_SHAKE = 12, SHAKE_S = 0.4, PUNCH_S = 0.3;
/** A wreck's fires: how far from its middle, m, and how high over the ground under it, m: on its hull, not dotted round
 * it (the lead, 2026-12-01, on the water rule: "a wreck's fire belongs on the wreck"; only a slick spreads fire). */
export const WRECK_FIRE = { spread: 2.4, lift: 1.2 } as const;
/** The most sprites of each layer. */
export const MAX = { fire: 1200, glow: 1600, top: 200, disc: 300, ring: 400, dirt: 400 } as const;
/** The fireball's colours (linear, over 1 for the hot ones): white-hot, orange, dark red, black-brown smoke. */
export const HEAT = { white: [2.4, 1.4, 0.35], orange: [1.9, 0.34, 0.02], red: [0.5, 0.05, 0.0], smoke: [0.035, 0.028, 0.022] } as const;

/** What struck a strike's hits: from their weapon's radius and how many came together. */
export function kindOf(radius: number, count: number): Kind {
  if (radius <= 12) return count >= 8 ? 'gun' : 'missile';
  if (radius <= 30) return count > 4 ? 'bomb' : 'light';
  return count >= 15 ? 'carpet' : 'heavy';
}

/** A blast's VFX (explosions/blasts.ts) over its fireball's width here (the owner's review, 2026-11-29: "about 1.5–2× its
 * current size at the play camera, so it reads as an event"). */
export const BLAST_SCALE = 1.6;
