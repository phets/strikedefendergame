/**
 * The game's vehicles on the look (lookView.ts): each UnitPose drawn with 3D MODELS' T-72 (packed/vehicles/t72.glb, its
 * middle level: hull, tracks, turret, gun), at the rules' drawn size (the body's length, balance.json column.body),
 * draped on the patch's drawn ground and tilted to its slope, its turret and gun turned as the pose says; a knocked-out
 * vehicle dark and burnt. The rules' x and y are kept (what is hit is what is drawn); only its height and tilt come from
 * the drawn ground (the Architect's agreement: a few decimetres at most along the routes).
 *
 * One instanced mesh per part, so a wave of any size is five draw calls.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { gltfLoader } from '../look/ktx2';
import type { UnitPose } from '../view';

/** The most vehicles drawn at once. */
const MAX_UNITS = 400;
/** A vehicle's drawn length per metre of body radius (the stand-in's box, src/render/standin/units.ts). */
const LENGTH_PER_BODY = 1.75;
/** A knocked-out vehicle's tone (burnt), and a hurt one's at no health left (it darkens as it is hurt). */
const BURNT = new THREE.Color(0.16, 0.14, 0.12), WORN = new THREE.Color(0.62, 0.6, 0.58), WHOLE = new THREE.Color(1, 1, 1);
/** The parts of the model's middle level, by node name, and how each turns: the turret about its ring, the gun in
 * elevation at its trunnions (the gun's node is the turret's child). */
const PARTS = ['hull', 'tracks_L', 'tracks_R', 'turret', 'gun'] as const;

/** The vehicles layer: added to `scene`, updated each frame with the snapshot's units. */
export async function lookUnits(scene: THREE.Scene, url: string, surfaceAt: (x: number, y: number) => number): Promise<{ update(units: readonly UnitPose[]): void; dispose(): void }> {
  const gltf = await gltfLoader().loadAsync(url), root = gltf.scene.children[0] ?? gltf.scene;
  const real = (root.userData as { size?: { length: number } }).size?.length ?? 6.95, level = gltf.scene.getObjectByName('middle')!;
  level.updateMatrixWorld(true);
  // Each part's mesh and its rest matrix under the level (hull at the origin, the turret and gun at their pivots).
  // (The loader names a repeated node `name_N`: the levels share their parts' names.)
  const node = (name: string) => {
    let hit: THREE.Object3D | undefined;
    level.traverse(o => { if (!hit && (o.name === name || new RegExp(`^${name}_[0-9]+$`).test(o.name))) hit = o; });
    if (!hit) throw new Error(`t72.glb: no ${name} in its middle level`);
    return hit;
  };
  const meshes = PARTS.map(name => {
    const n = node(name), m = (n as THREE.Mesh).isMesh ? (n as THREE.Mesh) : (n.getObjectsByProperty('isMesh', true)[0] as THREE.Mesh);
    const inst = new THREE.InstancedMesh(m.geometry, m.material, MAX_UNITS);
    inst.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_UNITS * 3).fill(1), 3);
    inst.castShadow = inst.receiveShadow = true;
    inst.frustumCulled = false;
    inst.count = 0;
    scene.add(inst);
    return inst;
  });
  const hullRest = node('hull').matrix.clone(), turretRest = node('turret').matrix.clone(), gunRest = node('gun').matrix.clone();
  const trackRest = [node('tracks_L').matrix.clone(), node('tracks_R').matrix.clone()];
  const base = new THREE.Matrix4(), hull = new THREE.Matrix4(), turret = new THREE.Matrix4(), gun = new THREE.Matrix4(), turn = new THREE.Matrix4();
  const tracks = [new THREE.Matrix4(), new THREE.Matrix4()], mats = [hull, tracks[0]!, tracks[1]!, turret, gun];
  const q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), e = new THREE.Euler(0, 0, 0, 'YXZ'), c = new THREE.Color();
  return {
    update(units) {
      const n = Math.min(MAX_UNITS, units.length);
      for (let k = 0; k < n; k++) {
        const u = units[k]!, len = LENGTH_PER_BODY * u.body, scale = len / real;
        // Draped: its height the drawn ground's under its middle; its pitch and roll from the ground under its ends
        // and sides (the drawn length and width).
        const fx = Math.sin(u.heading), fy = Math.cos(u.heading), half = len / 2, side = (len * 0.52) / 2;
        const zf = surfaceAt(u.x + fx * half, u.y + fy * half), zb = surfaceAt(u.x - fx * half, u.y - fy * half);
        const zr = surfaceAt(u.x + fy * side, u.y - fx * side), zl = surfaceAt(u.x - fy * side, u.y + fx * side);
        const pitch = Math.atan2(zf - zb, len), roll = Math.atan2(zl - zr, 2 * side);
        // Forward is −Z (north at heading 0); the heading turns it clockwise from north.
        base.compose(p.set(u.x, (zf + zb + zr + zl) / 4, -u.y), q.setFromEuler(e.set(pitch, -u.heading, roll)), s.setScalar(scale));
        hull.multiplyMatrices(base, hullRest);
        turret.multiplyMatrices(hull, turretRest).multiply(turn.makeRotationY(-u.turret));
        gun.multiplyMatrices(turret, gunRest).multiply(turn.makeRotationX(u.gun));
        tracks[0]!.multiplyMatrices(hull, trackRest[0]!);
        tracks[1]!.multiplyMatrices(hull, trackRest[1]!);
        c.copy(u.health <= 0 ? BURNT : WORN).lerp(WHOLE, u.health <= 0 ? 0 : Math.max(0, Math.min(1, u.health)));
        meshes.forEach((inst, j) => { inst.setMatrixAt(k, mats[j]!); inst.setColorAt(k, c); });
      }
      for (const inst of meshes) {
        inst.count = n;
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      }
    },
    dispose() { for (const inst of meshes) { scene.remove(inst); inst.dispose(); } },
  };
}
