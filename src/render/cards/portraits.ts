/**
 * The cards' portraits: each aircraft, our ground units and the two artillery pieces as a transparent 3/4 picture
 * (512 × 320 px WebP with alpha, drawn under the game's light by tools/look/portraits.mjs from the packed models; the
 * artillery's from simple shapes, no model of them being packed), inside both single-file builds.
 *
 * - `PORTRAITS` by model id: a10, f16, f111, f4g, b52, ah1, c130 (the aircraft), m1, m3 (the Abrams, the Bradley), m102,
 *   m110 (the light and heavy artillery's pieces).
 * - `portraitOf(id)` by a balance asset's id (hog, viper, pig, weasel, buff, cobra, c130, light, heavy; a copy's `-<n>` is
 *   dropped), a vehicle type (m1, m3) or a model id.
 *
 * @module
 */

// (The table, not lookAircraft.ts: importing that from the HUD's side brought a first-frame freeze: modelIds.ts.)
import { MODEL_OF } from '../units/modelIds';

/** Each portrait's file's URL as the build gives it, by model id (a data URL in the plain build; a file beside the
 * page in the look's, held inside it and answered by its fetch: tools/lookGame.mjs). */
const FILES: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(import.meta.glob<string>('./portraits/*.webp', { query: '?url', import: 'default', eager: true })).map(([path, url]) => [path.replace(/^.*\/|\.webp$/g, ''), url]));

/** Each portrait's URL, by model id: its file's, until it is fetched and held as a blob URL (`portraitsReady`). */
export const PORTRAITS: Record<string, string> = { ...FILES };

/** Every portrait fetched and held as a blob URL: an SVG `<image>` loads its picture outside the page's fetch, so in
 * the look's file opened from disk (whose fetch holds the pictures) a file's URL would not be found. A failed one keeps
 * its file's URL. */
export const portraitsReady: Promise<void> = Promise.all(Object.entries(FILES).map(async ([id, url]) => {
  if (url.startsWith('data:') || typeof fetch !== 'function' || typeof URL.createObjectURL !== 'function') return;
  try { PORTRAITS[id] = URL.createObjectURL(new Blob([await (await fetch(url)).arrayBuffer()], { type: 'image/webp' })); } catch { /* its file's URL kept */ }
})).then(() => undefined);

/** The piece each artillery asset fires (src/balance.json's assets: the M102 105 mm, the M110 203 mm); the enemy's
 * vehicle types' models whose id differs from the type's (src/render/units/lookUnits.ts MODELS). */
const PIECE_OF: Readonly<Record<string, string>> = { light: 'm102', heavy: 'm110', zsu234: 'zsu23_4', nest: 'bmp2', btr80: 'btr60' };

/** The portrait's URL for `id` (an asset's, a vehicle type's or a model's), or undefined if none is drawn. The enemy's
 * vehicles (t72, zsu234, sa9, pt76, btr60, bmp2) are drawn from the side, for their silhouettes. */
export function portraitOf(id: string): string | undefined {
  const type = id.replace(/-\d+$/, '');
  return PORTRAITS[MODEL_OF[type] ?? PIECE_OF[type] ?? type];
}
