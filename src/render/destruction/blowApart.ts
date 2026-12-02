/**
 * A small building blown apart (in the strike video game; the lead, 2026-12-01: "below about 20 m², blow it apart"): a
 * shed or a hut has no bake worth playing (its few planks fold), so its walls and roof are thrown as BURST.pieces
 * fragments from its outline, outward and up, tumbling until each lands; they lie where they fell for the battle. The
 * flight is worked out from the fall's time, so a pause holds it and a scrub replays it.
 *
 * @module
 */

import * as THREE from 'three/webgpu';

/** The fragments: how many, their size (m) from and to, their speed out and up (m/s) from and to, gravity (m/s²), how
 * fast they spin (rad/s) and how far into the ground they settle (a share of their size). */
const BURST = { pieces: 18, size: [0.35, 1.1], out: [2, 7], up: [3, 9], gravity: 9.81, spin: 6, settle: 0.3 } as const;

/** A seeded number in 0 … 1. */
const hash = (a: number, b: number): number => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

/** One fragment: where it starts (m, the area's frame, its height), its velocity (m/s), its size and spin axis. */
interface Fragment { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; axis: THREE.Vector3; ground: number }

/** A building's burst: the mesh to add, and `at(t)`, its fragments `t` s after the blow (before it: hidden). */
export interface Burst { mesh: THREE.InstancedMesh; at(t: number): void }

/** The burst of the building of outline `ring` (x, y pairs, m), `height` m tall, on the drawn ground `groundAt`, drawn
 * in `material`; `seed` makes each its own. */
export function blowApart(ring: ArrayLike<number>, height: number, groundAt: (x: number, y: number) => number, material: THREE.Material, seed: number): Burst {
  let cx = 0, cy = 0;
  const n = ring.length / 2;
  for (let k = 0; k < n; k++) { cx += ring[2 * k]!; cy += ring[2 * k + 1]!; }
  cx /= n; cy /= n;
  const frags: Fragment[] = [];
  for (let k = 0; k < BURST.pieces; k++) {
    // (From a point of the outline, toward its own side: the walls fly out, the roof up.)
    const corner = Math.floor(hash(k, seed) * n), px = ring[2 * corner]!, py = ring[2 * corner + 1]!, ox = px - cx, oy = py - cy, d = Math.hypot(ox, oy) || 1;
    const out = BURST.out[0] + (BURST.out[1] - BURST.out[0]) * hash(k, seed + 1), up = BURST.up[0] + (BURST.up[1] - BURST.up[0]) * hash(k, seed + 2), lean = (hash(k, seed + 3) - 0.5) * 0.8;
    const dx = ox / d, dy = oy / d, x = cx + ox * hash(k, seed + 4), y = cy + oy * hash(k, seed + 4);
    frags.push({ x, y, z: groundAt(x, y) + height * hash(k, seed + 5), vx: (dx - dy * lean) * out, vy: (dy + dx * lean) * out, vz: up, size: BURST.size[0] + (BURST.size[1] - BURST.size[0]) * hash(k, seed + 6), axis: new THREE.Vector3(hash(k, 7) - 0.5, hash(k, 8) - 0.5, hash(k, 9) - 0.5).normalize(), ground: 0 });
  }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.35, 0.7), material, frags.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return {
    mesh,
    at(t) {
      frags.forEach((f, k) => {
        if (t < 0) { mesh.setMatrixAt(k, m.makeScale(0, 0, 0)); return; }
        const landed = landingOf(f, groundAt), u = Math.min(t, landed);
        const x = f.x + f.vx * u, y = f.y + f.vy * u, z = Math.max(groundAt(x, y) - f.size * BURST.settle * (t >= landed ? 1 : 0), f.z + f.vz * u - (BURST.gravity * u * u) / 2);
        mesh.setMatrixAt(k, m.compose(p.set(x, z, -y), q.setFromAxisAngle(f.axis, BURST.spin * u), s.setScalar(f.size)));
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

/** When fragment `f` lands, s after the blow (its arc meeting the drawn ground, stepped at 50 ms; kept once found). */
function landingOf(f: Fragment, groundAt: (x: number, y: number) => number): number {
  if (f.ground > 0) return f.ground;
  let t = 0.05;
  for (; t < 6; t += 0.05) { const x = f.x + f.vx * t, y = f.y + f.vy * t; if (f.z + f.vz * t - (BURST.gravity * t * t) / 2 <= groundAt(x, y)) break; }
  f.ground = t;
  return t;
}
