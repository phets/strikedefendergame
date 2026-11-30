/**
 * The woods' light by the slope they stand on (a video game; the lead's Harz notes of 2026-11-30: "shading the crowns by
 * the slope: valley sides in shade, sunlit faces lighter; that's what makes forested mountains read, and right now the
 * forest is one even carpet"). The trees light their crowns as if on flat ground; here a small picture of the area's
 * grid holds, for each cell, how much more or less sun its slope takes than flat ground does, and every tree's material
 * (the near trees, the stand-ins, the canopy hull) multiplies its colour by it at its own place. Made once a world from
 * its 30 m grid (one byte a cell), so no tree carries anything more.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { texture, uniform, vec2 } from 'three/tsl';
import { SUN } from '../look/daylight';

/** The area's grid as the shade is made from it: its corner (x0, y0), step, size and heights (rows south to north). */
export interface ShadeGrid { x0: number; y0: number; step: number; nx: number; ny: number; heights: Float32Array }

/** The factor's range (a slope full in the sun at most, one turned away at least) and how much of the slope's own
 * light is kept (a painted model's softer than the sun's: the sand table's relief is shaded the same way). */
export const SLOPE = { least: 0.62, most: 1.3, keep: 0.85 } as const;

/** A factor stored as a byte: its place between SLOPE.least and SLOPE.most. */
function byteOf(f: number): number { return Math.round(((f - SLOPE.least) / (SLOPE.most - SLOPE.least)) * 255); }

/** A factor of 1 everywhere, until a world gives its own. */
const FLAT = new THREE.DataTexture(new Uint8Array([byteOf(1), 0, 0, 255]), 1, 1);
FLAT.needsUpdate = true;
const map = texture(FLAT), box = uniform(new THREE.Vector4(0, 0, 1, 1));

/** The factor at world (`east`, `north`), m: 1 on flat ground, more on a face in the sun, less on one away from it. */
export function slopeShadeAt(east: THREE.Node<'float'>, north: THREE.Node<'float'>): THREE.Node<'float'> {
  const uv = vec2(east.sub(box.x).div(box.z), north.sub(box.y).div(box.w));
  return map.sample(uv).r.mul(SLOPE.most - SLOPE.least).add(SLOPE.least);
}

/** The factor of grid `g`'s cell (i, j) against the sun's direction `sun` (three's axes, toward it): its slope's light
 * over flat ground's, kept `SLOPE.keep` of the way, clamped. */
export function slopeFactor(g: ShadeGrid, i: number, j: number, sun: THREE.Vector3): number {
  const h = (a: number, b: number) => g.heights[Math.min(g.ny - 1, Math.max(0, b)) * g.nx + Math.min(g.nx - 1, Math.max(0, a))]!;
  const dx = (h(i + 1, j) - h(i - 1, j)) / (2 * g.step), dy = (h(i, j + 1) - h(i, j - 1)) / (2 * g.step);
  // (The ground's normal in three's axes: x east, y up, z south; north is -z.)
  const nx = -dx, ny = 1, nz = dy, len = Math.hypot(nx, ny, nz);
  const lit = Math.max(0, (nx * sun.x + ny * sun.y + nz * sun.z) / len) / Math.max(0.05, sun.y);
  return Math.min(SLOPE.most, Math.max(SLOPE.least, 1 + (lit - 1) * SLOPE.keep));
}

/** The shade of grid `g` made and put in place for every tree's material (the world's own; a later world's replaces it). */
export function useSlopeShade(g: ShadeGrid): void {
  const pieces = useSlopeShadeInPieces(g);
  while (!pieces.next().done);
}

/** `useSlopeShade` in pieces (src/render/look/paced.ts): a yield every 48 rows, so the sand table's frames go on while
 * a world builds behind it (the Harz's grid is a million cells). */
export function* useSlopeShadeInPieces(g: ShadeGrid): Generator<void, void, void> {
  const el = (SUN.el * Math.PI) / 180, az = (SUN.az * Math.PI) / 180;
  const sun = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  const data = new Uint8Array(g.nx * g.ny * 4);
  for (let j = 0; j < g.ny; j++) {
    if (j % 48 === 47) yield;
    for (let i = 0; i < g.nx; i++) {
      const k = (j * g.nx + i) * 4;
      data[k] = byteOf(slopeFactor(g, i, j, sun));
      data[k + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, g.nx, g.ny);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  const old = map.value;
  map.value = t;
  if (old !== FLAT) old.dispose();
  box.value.set(g.x0, g.y0, (g.nx - 1) * g.step, (g.ny - 1) * g.step);
}
