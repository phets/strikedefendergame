/**
 * The cards' portraits: each aircraft, our ground units and the two artillery pieces as a transparent 3/4 picture
 * (512 × 320 px WebP with alpha, drawn under the game's light by tools/look/portraits.mjs from the packed models; the
 * artillery's from simple shapes, no model of them being packed), inlined in the single-file build as data URLs.
 *
 * - `PORTRAITS` by model id: a10, f16, f111, f4g, b52, ah1 (the aircraft), m1, m3 (the Abrams, the Bradley), m102,
 *   m110 (the light and heavy artillery's pieces).
 * - `portraitOf(id)` by a balance asset's id (hog, viper, pig, weasel, buff, cobra, light, heavy; a copy's `-<n>` is
 *   dropped), a vehicle type (m1, m3) or a model id.
 *
 * @module
 */

import { MODEL_OF } from '../units/lookAircraft';

/** Each portrait's URL (a data URL in the build), by model id. */
export const PORTRAITS: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(import.meta.glob<string>('./portraits/*.webp', { query: '?url', import: 'default', eager: true })).map(([path, url]) => [path.replace(/^.*\/|\.webp$/g, ''), url]));

/** The piece each artillery asset fires (src/balance.json's assets: the M102 105 mm, the M110 203 mm); the enemy's
 * vehicle types' models whose id differs from the type's (src/render/units/lookUnits.ts MODELS). */
const PIECE_OF: Readonly<Record<string, string>> = { light: 'm102', heavy: 'm110', zsu234: 'zsu23_4' };

/** The portrait's URL for `id` (an asset's, a vehicle type's or a model's), or undefined if none is drawn. The enemy's
 * vehicles (t72, zsu234, sa9) are drawn from the side, for their silhouettes. */
export function portraitOf(id: string): string | undefined {
  const type = id.replace(/-\d+$/, '');
  return PORTRAITS[MODEL_OF[type] ?? PIECE_OF[type] ?? type];
}
