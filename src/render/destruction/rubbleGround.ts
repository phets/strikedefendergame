/**
 * The ground a fallen building leaves (in the strike video game; the lead, 2026-12-01: "the rubble should sit on dirt or
 * scorched ground there, not a pink pad"). The ground's own shading paints a building's outline as its floor, and that
 * outline outlives the building; so where one has fallen, a cover is laid over its outline and a ragged margin round it
 * (GROUND.margin m): a mesh draped on the drawn ground, CELL m a square, just above it, coloured as packed dirt and brick
 * dust, scorched darker toward the middle and in patches, its edge broken by noise.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { attribute, mix, mx_noise_float, positionWorld, smoothstep, vec3 } from 'three/tsl';
import type { HeightFn } from '../types';
import { biasTowardEye, GROUND_BIAS } from '../ground/groundBias';

/** The cover: its grid's cell (m), its margin past the outline (m), how high over the drawn ground it lies (m), how far
 * in its scorch deepens (m), its edge's raggedness (m), and its dirt, dust and scorch colours (linear). */
const GROUND = { cell: 1, margin: 2.2, lift: 0.06, scorchIn: 6, ragged: 1.6, dirt: [0.16, 0.13, 0.1], dust: [0.33, 0.3, 0.26], scorch: [0.05, 0.045, 0.04] } as const;

/** (x, y)'s signed distance into the outline `pairs` (positive inside, negative outside), m. */
export function signedInward(pairs: readonly (readonly [number, number])[], x: number, y: number): number {
  let d = Infinity, inside = false;
  for (let i = 0, j = pairs.length - 1; i < pairs.length; j = i++) {
    const [ax, ay] = pairs[j]!, [bx, by] = pairs[i]!, dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
    d = Math.min(d, Math.hypot(x - ax - t * dx, y - ay - t * dy));
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside ? d : -d;
}

/** (`?coverDebug`: the cover red, 1.5 m up, uncut: the check that it is drawn at all and where.) */
const DEBUG = new URLSearchParams(globalThis.location?.search ?? '').has('coverDebug');

/** The cover's material, shared by every fallen building. */
let shared: THREE.MeshStandardNodeMaterial | null = null;

/** The cover's material: dirt and dust in patches, scorched toward the middle (`aIn`, m into the outline), its edge past
 * the outline cut ragged. */
export function coverMaterial(): THREE.MeshStandardNodeMaterial {
  if (shared) return shared;
  const inward = attribute<'float'>('aIn', 'float'), n = mx_noise_float(positionWorld.div(2.3)), fine = mx_noise_float(positionWorld.div(0.6));
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
  biasTowardEye(material, GROUND_BIAS.ribbon);
  const ground = mix(vec3(...GROUND.dirt), vec3(...GROUND.dust), smoothstep(-0.2, 0.5, n));
  const scorch = smoothstep(0, GROUND.scorchIn, inward).mul(0.75).add(smoothstep(0.25, 0.6, mx_noise_float(positionWorld.div(5.1))).mul(0.35)).clamp(0, 0.9);
  material.colorNode = mix(ground, vec3(...GROUND.scorch), scorch).mul(fine.mul(0.12).add(1));
  // (Ragged past the outline: kept where the distance in, broken by noise, is above the margin's negative.)
  material.opacityNode = smoothstep(-GROUND.margin, -GROUND.margin + 0.4, inward.add(n.mul(GROUND.ragged)));
  material.alphaTest = 0.5;
  if (DEBUG) { material.colorNode = vec3(1, 0, 0); material.opacityNode = null; material.alphaTest = 0; }
  shared = material;
  return material;
}

/** The cover over the outline `ring` (x, y pairs, m), draped on the drawn ground `groundAt` (three's axes). */
export function rubbleGround(ring: ArrayLike<number>, groundAt: HeightFn): THREE.Mesh {
  const pairs: [number, number][] = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let k = 0; k + 1 < ring.length; k += 2) { const x = ring[k]!, y = ring[k + 1]!; pairs.push([x, y]); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const pad = GROUND.margin + GROUND.ragged, c = GROUND.cell;
  x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
  const nx = Math.ceil((x1 - x0) / c) + 1, ny = Math.ceil((y1 - y0) / c) + 1, pos = new Float32Array(nx * ny * 3), inward = new Float32Array(nx * ny), index: number[] = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * c, y = y0 + j * c, k = j * nx + i;
    pos.set([x, groundAt(x, y) + (DEBUG ? 1.5 : GROUND.lift), -y], 3 * k);
    inward[k] = signedInward(pairs, x, y);
    if (i < nx - 1 && j < ny - 1) index.push(k, k + 1, k + nx, k + 1, k + nx + 1, k + nx);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('aIn', new THREE.BufferAttribute(inward, 1));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, coverMaterial());
  mesh.receiveShadow = true;
  mesh.name = 'rubble ground';
  return mesh;
}

/** (For the checks: the cover's margin past the outline, m.) */
export const COVER_MARGIN = GROUND.margin;
