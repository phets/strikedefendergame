/**
 * @module
 * The houses' looks (houseShapes.ts): what a building is by its area (a shed, a garage, a house, a barn), the strips
 * its walls, roof and plinth may take, and its paint's tint from trim.json's palettes.
 */

import type { Trim } from './houseTypes';

/** The plinths (trim sheet v3) by quarter: dressed stone in the old town, render or a tar band in the newer streets,
 * stone or render under barns; the seed between them. */
const PLINTHS = { old: ['plinth_stone', 'plinth_stone', 'plinth_render'], new: ['plinth_render', 'plinth_render', 'plinth_tar', 'plinth_stone'], barn: ['plinth_stone', 'plinth_render'] } as const;

/** A building's plinth strip. */
export function plinthOf(look: string, oldTown: boolean, random: () => number): string {
  return pick(look === 'barn' ? PLINTHS.barn : oldTown ? PLINTHS.old : PLINTHS.new, random);
}

/** A look: its wall and roof strips, its roof's form and pitch, its openings, whether it has a plinth and chimneys. */
export interface Look { name: string; walls: string[]; roofs: string[]; form: 'gable' | 'pent' | 'flat'; pitch: number; windows: string[]; door: string; plinth: boolean; chimneys: number }

/** The looks by area (trim.json `looks`, for untagged buildings), with the walls of Geisa's side (plaster, half-timber
 * and the GDR's grey render). */
export const LOOKS: { below: number; look: Look }[] = [
  { below: 25, look: { name: 'shed', walls: ['wall_planks_rough', 'wall_corrugated'], roofs: ['roof_corrugated', 'roof_felt'], form: 'pent', pitch: 10, windows: ['window_stable'], door: 'door_shed', plinth: false, chimneys: 0 } },
  { below: 60, look: { name: 'garage', walls: ['wall_concrete_block', 'wall_roughcast_grey'], roofs: ['roof_felt'], form: 'pent', pitch: 5, windows: [], door: 'door_garage_metal', plinth: false, chimneys: 0 } },
  { below: 400, look: { name: 'house', walls: ['wall_plaster', 'wall_plaster', 'wall_halftimber', 'wall_roughcast_grey'], roofs: ['roof_clay', 'roof_clay', 'roof_slate'], form: 'gable', pitch: 45, windows: ['window_shutters', 'window_wide', 'window_shutters'], door: 'door_front', plinth: true, chimneys: 2 } },
  { below: Infinity, look: { name: 'barn', walls: ['wall_barn_boards', 'wall_concrete_block'], roofs: ['roof_clay', 'roof_corrugated'], form: 'gable', pitch: 35, windows: ['vent_barn', 'window_stable'], door: 'door_barn', plinth: true, chimneys: 0 } },
];

/** sRGB (0–255) to linear light. */
const linear = (c: number) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };

/** Picks one of `list` with `random`. */
export const pick = <T>(list: readonly T[], random: () => number): T => list[Math.floor(random() * list.length)]!;

/** A strip's tint for one house: its palette's colour by weight, as a linear ratio to its base (1 where untintable). */
export function tintOf(trim: Trim, name: string, random: () => number): number[] {
  const t = trim.tints[name];
  if (!t || typeof t === 'string' || typeof t.palette === 'string') return [1, 1, 1];
  const w = t.weights ?? t.palette.map(() => 1), sum = w.reduce((a, b) => a + b, 0);
  let r = random() * sum, i = 0;
  while (i < w.length - 1 && r >= w[i]!) { r -= w[i]!; i++; }
  const c = t.palette[i]!;
  return [0, 1, 2].map(k => linear(c[k]!) / linear(t.baseMean[k]!));
}
