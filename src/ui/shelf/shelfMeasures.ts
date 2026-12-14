/**
 * The unit shelf's measures (in the strike video game): its slots' pitch and count, its ends' widths, a unit's desk
 * length over a slot; pure numbers, shared by the shelf's scene and the ruler (ruler.ts).
 *
 * @module
 */

/** The shelf's measures, m (their files'): a bay's width and how many, the money end's width, the stars end's (its
 * module and three bays' rail before it: room for four pennants, each with its figure and target on a card read at
 * 9 px at 1366 x 768), a unit's desk length over a bay, the stand's base radius. */
export const SHELF = { pitch: 0.32, stands: 6, money: 0.27, starsBays: 3, stars: 0.26 + 3 * 0.32, unit: 1.14, base: 0.055 } as const;
/** The shelf's whole width, m. */
export const SHELF_W = SHELF.money + SHELF.stands * SHELF.pitch + SHELF.stars;
/** Stand `k`'s middle along the shelf, m. */
export const standX = (k: number): number => -SHELF_W / 2 + SHELF.money + SHELF.pitch / 2 + k * SHELF.pitch;

