/**
 * The houses' tests' shared ground (a video game's buildings): Point Alpha's Geisa patch read from disk, its drawn
 * ground's height anywhere on it, and a stand-in trim atlas with every strip and opening the houses ask for.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import type { Trim } from '../../src/render/houses/houseTypes';
import { patchBox, type BoxFile } from '../../src/area/patchBox';

/** The area's folder, relative to the repo. */
export const AREA = 'areas/pointalpha-1985/';
/** A binary file of the area as 32-bit floats. */
export const floatsIn = (file: string) => { const b = readFileSync(AREA + file); return new Float32Array(b.buffer, b.byteOffset, b.length / 4); };
/** The Geisa patch's description: its box and its height grid. */
const file = JSON.parse(readFileSync(AREA + 'patch-geisa/patch.json', 'utf8')) as { box: BoxFile; heights: { n: number; step: number } };
export const patch = { box: patchBox(file.box), heights: file.heights };
const heights = floatsIn('patch-geisa/heights.bin'), n = patch.heights.n;
/** The patch's drawn ground (bilinear), m. */
export const ground = (x: number, y: number) => {
  const gx = Math.min(n - 1.001, Math.max(0, (x - patch.box.x0) / patch.heights.step)), gy = Math.min(n - 1.001, Math.max(0, (y - patch.box.y0) / patch.heights.step));
  const i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j, k = j * n + i;
  return (heights[k]! * (1 - u) + heights[k + 1]! * u) * (1 - v) + (heights[k + n]! * (1 - u) + heights[k + n + 1]! * u) * v;
};
const strip = (name: string) => ({ name, u0: 0, u1: 1, v0: 0, v1: 0.1, heightMetres: 3, tileWidthMetres: 30, tintable: false });
/** A trim atlas with every strip and opening the houses use, each at a made-up place. */
export const TRIM: Trim = {
  strips: ['wall_plaster', 'wall_halftimber', 'wall_roughcast_grey', 'roof_clay', 'roof_slate', 'roof_verge', 'plinth_stone', 'plinth_render', 'plinth_tar', 'eaves', 'roof_ridge', 'roof_felt', 'wall_barn_boards', 'wall_concrete_block', 'roof_corrugated', 'wall_planks_rough', 'wall_corrugated'].map(strip),
  openings: ['window_shutters', 'window_wide', 'window_small', 'door_front', 'door_barn', 'door_shed', 'door_garage_metal', 'window_stable', 'vent_barn'].map(name => ({ name, u0: 0, u1: 0.1, v0: 0.5, v1: 0.6, widthMetres: 1.2, heightMetres: 1.3 })),
  tints: {},
};
