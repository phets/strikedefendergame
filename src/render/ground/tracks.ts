/**
 * The farm tracks as geometry (the lead on the look view's first cut: the tracks "a chain of ovals forming an X", a
 * texture error): along each track of the area's network (network.json, cls 'track') inside the patch, two ruts, or on
 * a paved track two concrete strips, draped on the drawn ground, their edges dissolved (alpha-hashed; TRAA resolves
 * them); the ground's own grass shows between and beside them. The ground shader drew them from the edges' distance
 * field, sampled every 2 m: within a cell of a track's centre its distance is off by up to some 0.7 m, so the ruts at
 * 0.85 m pinched into ovals wherever a track ran across the grid.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { attribute, float, mix, mx_noise_float, positionWorld, smoothstep, vec3 } from 'three/tsl';
import type { PatchBox } from '../../area/patchBox';

/** A track's two bands: their middles either side of its centre and their half-widths, m, for ruts and for concrete. */
const RUT = { at: 0.85, half: 0.2 }, SLAB = { at: 0.8, half: 0.4 };
/** How often the strips sample the ground along a track, m, and how far over it they lie. */
const EVERY = 1, LIFT = 0.04;
/** The ruts' soil and the slabs' concrete (sRGB 0–1). */
const SOIL = [0.3, 0.24, 0.17] as const, CONCRETE = [0.47, 0.46, 0.42] as const;

/** A road of the area's network as the bake reads it. */
interface NetRoad { cls?: string; surface?: string; pts: [number, number][] }

/** The tracks of `roads` inside `box`, on the drawn ground `surfaceAt`. */
export function createTracks(roads: readonly NetRoad[], box: PatchBox, surfaceAt: (x: number, y: number) => number): THREE.Mesh {
  const pos: number[] = [], across: number[] = [], paved: number[] = [], index: number[] = [];
  const inside = (x: number, y: number) => x > box.x0 + 1 && y > box.y0 + 1 && x < box.x0 + box.size - 1 && y < box.y0 + box.size - 1;
  for (const r of roads) {
    if (r.cls !== 'track') continue;
    const band = r.surface === 'paved' ? SLAB : RUT, isPaved = r.surface === 'paved' ? 1 : 0;
    for (let k = 1; k < r.pts.length; k++) {
      const [ax, ay] = r.pts[k - 1]!, [bx, by] = r.pts[k]!, len = Math.hypot(bx - ax, by - ay);
      if (len < 0.01 || !inside(ax, ay) || !inside(bx, by)) continue;
      const nx = -(by - ay) / len, ny = (bx - ax) / len, n = Math.max(1, Math.ceil(len / EVERY));
      // Each band a strip of its width; per point its place across it (−1 … 1).
      for (const side of [-1, 1]) {
        const base = pos.length / 3;
        for (let j = 0; j <= n; j++) for (const a of [-1, 1]) {
          const d = side * band.at + a * band.half, x = ax + ((bx - ax) * j) / n + nx * d, y = ay + ((by - ay) * j) / n + ny * d;
          pos.push(x, surfaceAt(x, y) + LIFT, -y);
          across.push(a);
          paved.push(isPaved);
        }
        // Wound to face up (as the walls' feet: along × left points up in the area's frame).
        for (let j = 0; j < n; j++) { const v = base + 2 * j; index.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
  geometry.setAttribute('aAcross', new THREE.Float32BufferAttribute(across, 1));
  geometry.setAttribute('aPaved', new THREE.Float32BufferAttribute(paved, 1));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  const a = attribute<'float'>('aAcross', 'float'), isPaved = attribute<'float'>('aPaved', 'float');
  const grain = mx_noise_float(positionWorld.mul(1.7)).mul(0.12).add(1), wear = mx_noise_float(positionWorld.mul(0.15));
  const material = new THREE.MeshStandardNodeMaterial({ metalness: 0, roughness: 0.95, alphaHash: true });
  material.colorNode = mix(vec3(...SOIL), vec3(...CONCRETE), isPaved).mul(grain);
  // Soft across each band, and broken along it where grass grows into it (less on concrete).
  material.opacityNode = float(1).sub(smoothstep(0.35, 1, a.abs())).mul(smoothstep(-0.55, -0.1, wear).mul(float(1).sub(isPaved)).add(isPaved)).mul(0.92);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}
