/**
 * @module
 * The smoke layer's look (smoke.ts): the wind, a hit's dust, a smoke pot's column, a wreck's fire and a smoke screen,
 * each a table of numbers tuned on the owner's and the lead's shots.
 */

/** The wind (east, north), m/s: the smoke drifts with it (the flags fly with it too: commandPost.ts). */
export const WIND = [2.2, 1.1] as const;

/** A hit's dust: how long, its puffs, how fast they rise and how that slows, their size over the hit's radius (birth,
 * end), its density, its colour (linear). */
export const DUST = { s: 6, puffs: 7, rise: 4, decay: 0.5, from: 0.15, to: 0.5, density: 0.55, colour: [0.42, 0.36, 0.28] } as const;

/** A smoke pot's stream: puffs alive at once, each puff's life, s, its rise (m/s), its size (m, birth and end), its
 * density. */
export const SIGNAL = { puffs: 40, life: 18, rise: 4.5, from: 2.5, to: 32, density: 1.1 } as const;

/** A column's own look, from a hash of where it stands, so no two are alike: its lean (a share of the wind's drift),
 * its height (a share of SIGNAL.life), its turn off the wind (rad); its billows' reach sideways (a share of a puff's
 * size). */
export const COLUMN_LOOK = { lean: [0.55, 1.45], tall: [0.8, 1.25], turn: 0.5, billow: 0.55 } as const;

/** A burning column's foot: the share of its lowest puffs that glow, and their colour (linear). */
export const HOT_FOOT = 0.1, EMBER = [0.42, 0.16, 0.05] as const;

// (Smaller, thinner and shorter than it was, 50 s and a 40 s fade, 2 to 15 m, 0.9: a town's wrecks stood as one black
// wall over half of it and its ring, the owner's shots of 2026-11-30. It marks the burn; the play stays readable.)
/** A wreck's fire: how long it burns from when it is first seen knocked out, s, and how long its smoke thins after;
 * puffs alive at once, each puff's life, s, its rise (m/s), its size (m, birth and end), its density, its colour; the
 * point lights' count, colour, strength and reach (m). */
export const FIRE = { s: 25, fade: 15, puffs: 14, life: 8, rise: 6, from: 1.5, to: 9, density: 0.6, colour: [0.05, 0.045, 0.04], lights: 2, light: 0xff7a2e, strength: 260, reach: 28 } as const;

/** A smoke screen's look: its puffs, their size (m, rising and full), how high the bank stands, m, how long it takes to
 * billow up and to thin away, s, a puff's roll, s, its density and its colour (linear: a white-grey, unlike the black
 * of a fire's column). */
export const SCREEN = { puffs: 44, from: 12, to: 30, high: 9, buildS: 3, fadeS: 8, rollS: 9, density: 0.8, colour: [0.62, 0.63, 0.62] } as const;
