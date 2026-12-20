/**
 * The yards' drives drawn (in the strike video game; the lead on #422: "the drives aren't drawn"): each drive (drives.ts)
 * a ribbon of gravel laid on the ground from the house's wall to the road's edge, through its hedge's gap, its two
 * wheel tracks worn darker and its edges frayed into the grass. One mesh for the patch, a few centimetres over the
 * ground, so the car parked on it stands on gravel.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { abs, float, mix, mx_noise_float, positionWorld, smoothstep, uv, vec3 } from 'three/tsl';
import type { Drive } from './drives';
import type { HeightFn } from '../types';
import { biasTowardEye, GROUND_BIAS } from '../ground/groundBias';

/** A drive's width, m; its ribbon's lift over the ground, m; its length's step, m; the gravel's colour and its wheel
 * tracks', linear. */
const RIBBON = { width: 2.8, lift: 0.04, step: 1, gravel: [0.34, 0.31, 0.26], track: [0.22, 0.2, 0.17] } as const;

/** The drives' ribbon geometry over the ground `groundAt` (m, the area's frame): uv.x across (0 to 1), uv.y along, m. */
function driveGeometry(drives: readonly Drive[], groundAt: HeightFn): THREE.BufferGeometry {
  const pos: number[] = [], uvs: number[] = [], index: number[] = [];
  for (const d of drives) {
    const len = Math.hypot(d.bx - d.ax, d.by - d.ay);
    if (len < 1) continue;
    const ux = (d.bx - d.ax) / len, uy = (d.by - d.ay) / len, n = Math.max(1, Math.ceil(len / RIBBON.step)), base = pos.length / 3;
    for (let k = 0; k <= n; k++) {
      const t = (k / n) * len, cx = d.ax + ux * t, cy = d.ay + uy * t;
      for (const side of [-1, 1]) {
        const x = cx - uy * side * (RIBBON.width / 2), y = cy + ux * side * (RIBBON.width / 2);
        pos.push(x, groundAt(x, y) + RIBBON.lift, -y);
        uvs.push(side < 0 ? 0 : 1, t);
      }
      if (k) { const a = base + 2 * (k - 1); index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** The drives' mesh: gravel, two darker wheel tracks, its edges dithered into the grass (alpha-hashed, so it stays in
 * the opaque pass). */
export function driveRibbons(drives: readonly Drive[], groundAt: HeightFn): THREE.Mesh {
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
  const across = uv().x, grain = mx_noise_float(positionWorld.xz.mul(3.1)).mul(0.5).add(0.5), patch = mx_noise_float(positionWorld.xz.mul(0.35)).mul(0.5).add(0.5);
  // (The wheel tracks a quarter of the way in from each edge.)
  const track = smoothstep(float(0.12), float(0.03), abs(abs(across.sub(0.5)).sub(0.26)));
  const gravel = vec3(...RIBBON.gravel).mul(grain.mul(0.3).add(0.85)).mul(patch.mul(0.2).add(0.9));
  material.colorNode = mix(gravel, vec3(...RIBBON.track), track.mul(0.7));
  // (The edges frayed: the grass grows over the last 15 % each side, unevenly.)
  const edge = abs(across.sub(0.5)).mul(2), fray = mx_noise_float(positionWorld.xz.mul(1.7)).mul(0.12);
  material.opacityNode = smoothstep(float(1), float(0.82), edge.add(fray));
  material.alphaHash = true;
  biasTowardEye(material, GROUND_BIAS.ribbon);
  const mesh = new THREE.Mesh(driveGeometry(drives, groundAt), material);
  mesh.name = 'drives';
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  return mesh;
}
