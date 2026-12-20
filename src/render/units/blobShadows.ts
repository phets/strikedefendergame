/**
 * The vehicles' cheap shadows (the laptop's rungs, quality.ts `staticShadows`: the sun's shadow map is drawn once for
 * the still scene, so what moves casts none there): a soft dark oval on the drawn ground under each vehicle, its
 * length the drawn vehicle's, turned with it and pushed a little away from the sun. One instanced quad, a draw call.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { float, smoothstep, uv } from 'three/tsl';
import type { UnitPose } from '../view';
import { uploadUsed } from '../uploadUsed';
import { NOT_VEHICLES } from './modelIds';
import type { HeightFn } from '../types';
import { biasTowardEye, GROUND_BIAS } from '../ground/groundBias';

/** The most ovals drawn. */
const MAX = 800;
/** A vehicle's drawn length per metre of body radius (as lookUnits.ts), and the oval's width and length over it. */
const LENGTH_PER_BODY = 1.75, WIDTH = 0.62, LENGTH = 1.15;
/** How dark the oval's middle is (its alpha), and how far it is pushed from the sun, as a share of the length. */
const DARK = 0.5, PUSH = 0.25;
/** Its height over the drawn ground, m (above the ground's own surface, under the vehicle). */
const LIFT = 0.15;

/** The ovals: added to `scene`, hidden until `setOn(true)`; `surfaceAt` the drawn ground's height; `toSun` the unit
 * vector toward the sun (three's axes). */
export function createBlobShadows(scene: THREE.Scene, surfaceAt: HeightFn, toSun: THREE.Vector3) {
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, color: 0x000000 });
  // A soft oval: dark in the middle, fading to nothing at the quad's edge.
  const r = uv().sub(0.5).mul(2).length();
  material.opacityNode = float(DARK).mul(smoothstep(float(1), float(0.35), r));
  biasTowardEye(material, GROUND_BIAS.blobShadow);
  const mesh = new THREE.InstancedMesh(geometry, material, MAX);
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = false;
  mesh.count = 0;
  mesh.visible = false;
  scene.add(mesh);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  return {
    /** Shown or not. */
    setOn(on: boolean) { mesh.visible = on; },
    /** The ovals under `units` (none while hidden). */
    update(units: readonly UnitPose[]) {
      if (!mesh.visible) return;
      const away = Math.hypot(toSun.x, toSun.z) > 1e-6 ? { x: -toSun.x / Math.hypot(toSun.x, toSun.z), z: -toSun.z / Math.hypot(toSun.x, toSun.z) } : { x: 0, z: 0 };
      let n = 0;
      for (const u of units) {
        if (n >= MAX) break;
        if (NOT_VEHICLES.has(u.type)) continue;
        const len = LENGTH_PER_BODY * u.body, x = u.x + away.x * len * PUSH, y = u.y - away.z * len * PUSH;
        q.setFromAxisAngle(up, -u.heading);
        mesh.setMatrixAt(n++, m.compose(p.set(x, surfaceAt(x, y) + LIFT, -y), q, s.set(len * WIDTH, 1, len * LENGTH)));
      }
      mesh.count = n;
      uploadUsed(mesh.instanceMatrix, n);
    },
    dispose() { scene.remove(mesh); geometry.dispose(); material.dispose(); mesh.dispose(); },
  };
}
