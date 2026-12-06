/**
 * The plain backdrop beyond the look's world (a video game): the area's 30 m grid round the patch as a mesh coloured by
 * land class, out to the haze.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { attribute, mx_noise_float, positionWorld } from 'three/tsl';
import { decodeGrid, type AreaFile } from '../../../area/area';
import { vertexNormalsInPieces, type Pieces } from '../../core/paced';
import type { PatchFile } from '../../ground/patchGround';

/** The colour of each land class on the backdrop (the area's LAND codes). */
const BACKDROP_COLOR: Record<number, number> = { 0: 0xb2b65e, 1: 0xc8b88a, 2: 0x2f4a2a, 3: 0x8d8a80, 5: 0x3c5a6e, 6: 0x3c5a6e, 7: 0x9c968a, 16: 0x3c5a6e };
/** Farmland beyond the patch, field by field (cells of FIELD m, each its own): ripe grain, a green crop, ploughed soil,
 * in the patch's own tones as the day's light draws them (measured off its pictures), so its edge does not read. */
const FIELDS = [0xd4c48c, 0xcfbd82, 0x93ad5a, 0x86a052, 0xa08060] as const, FIELD = { w: 260, h: 170 } as const;

/** The area's grid round patch `p` as a mesh coloured by class, out to `halfWidth` m round its middle: shared corners,
 * so the colours blend between cells, and 1.5 m below the grid, so the patch (on the same heights) covers it where they
 * overlap with no gap between them. Cells wholly within `hole` m of the patch's middle are left out (the far ground lies
 * there). */
export function* backdrop(file: AreaFile, raw: Uint8Array, p: PatchFile, hole: number, halfWidth: number): Pieces<THREE.Mesh> {
  const g = file.grid, { heights, classes } = decodeGrid(g, raw), c = new THREE.Color();
  const cx = p.box.x0 + p.box.size / 2, cy = p.box.y0 + p.box.size / 2;
  const i0 = Math.max(0, Math.floor((cx - halfWidth - g.x0) / g.step)), i1 = Math.min(g.nx - 1, Math.ceil((cx + halfWidth - g.x0) / g.step));
  const j0 = Math.max(0, Math.floor((cy - halfWidth - g.y0) / g.step)), j1 = Math.min(g.ny - 1, Math.ceil((cy + halfWidth - g.y0) / g.step));
  const w = i1 - i0 + 1, h = j1 - j0 + 1, pos = new Float32Array(w * h * 3), colour = new Float32Array(w * h * 3), index: number[] = [];
  for (let j = 0; j < h; j++, j % 8 === 0 ? yield : 0) for (let i = 0; i < w; i++) {
    const k = (j0 + j) * g.nx + i0 + i, v = j * w + i;
    pos.set([g.x0 + (i0 + i) * g.step, heights[k]! - 1.5, -(g.y0 + (j0 + j) * g.step)], 3 * v);
    const x = g.x0 + (i0 + i) * g.step, y = g.y0 + (j0 + j) * g.step, cls = classes[k]!;
    // A field's cell by a hash of its place (the grid's farmland has no fields of its own).
    const fi = Math.floor(x / FIELD.w + Math.floor(y / FIELD.h) * 0.37), fj = Math.floor(y / FIELD.h), hash = Math.abs(Math.sin(fi * 127.1 + fj * 311.7) * 43758.5453) % 1;
    c.setHex(cls === 1 ? FIELDS[Math.floor(hash * FIELDS.length)]! : BACKDROP_COLOR[cls] ?? BACKDROP_COLOR[0]!).convertSRGBToLinear();
    colour.set([c.r, c.g, c.b], 3 * v);
    const far = Math.hypot(x - cx, y - cy) > hole || Math.hypot(x + g.step - cx, y + g.step - cy) > hole;
    if (i < w - 1 && j < h - 1 && far) index.push(v, v + 1, v + w, v + 1, v + w + 1, v + w);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  geometry.setIndex(index);
  yield;
  yield* vertexNormalsInPieces(geometry, a => new THREE.BufferAttribute(a, 3));
  // Mottled at a few tens of metres (meadows and crops are never one flat colour).
  const material = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 1 });
  material.colorNode = attribute<'vec3'>('color', 'vec3').mul(mx_noise_float(positionWorld.mul(0.025)).mul(0.14).add(mx_noise_float(positionWorld.mul(0.11)).mul(0.06)).add(1));
  return new THREE.Mesh(geometry, material);
}
