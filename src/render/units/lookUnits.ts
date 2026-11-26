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
import { attribute, cameraFar, cameraNear, float, normalView, positionView, positionViewDirection, viewZToPerspectiveDepth } from 'three/tsl';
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
/** The highlight (the owner after playing the look build: "The units are very hard to spot, they need to be
 * highlighted in some way"): the enemy's colour, and the anti-aircraft vehicles' own (told apart at a glance); a rim
 * of it on the vehicle where its sides turn from the eye; its silhouette, dimmed, through whatever stands in front of
 * it (a roof, a house, trees). Strongest where the vehicle is small on the screen (FULL_PX long or less), weakest where
 * it is large (FAINT_PX or more). */
// (Signal colours found nowhere else in the scene, the roofs owning orange-red; within white, so the day's tone
// mapping (AgX) leaves them saturated: brighter than white, it pales them to pink.)
export const HIGHLIGHT = { enemy: new THREE.Color(0.9, 0.0, 0.015), antiAir: new THREE.Color(0.95, 0.6, 0.0), rim: 1.6, through: 0.42, clear: 4, FULL_PX: 14, FAINT_PX: 90, faint: 0.22 } as const;

/** How strongly a vehicle `px` long on the screen is highlighted (1 small, HIGHLIGHT.faint large). */
export const highlightAt = (px: number) => HIGHLIGHT.faint + (1 - HIGHLIGHT.faint) * (1 - Math.min(1, Math.max(0, (px - HIGHLIGHT.FULL_PX) / (HIGHLIGHT.FAINT_PX - HIGHLIGHT.FULL_PX))));

/** The vehicles layer: added to `scene`, updated each frame with the snapshot's units. */
export async function lookUnits(scene: THREE.Scene, url: string, surfaceAt: (x: number, y: number) => number, isAntiAir: (type: string) => boolean = () => false): Promise<{ update(units: readonly UnitPose[], perPx: (x: number, y: number, z: number) => number): void; dispose(): void }> {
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
  // Each vehicle's highlight: its colour and strength (an instance attribute every part's mesh shares).
  const hi = new THREE.InstancedBufferAttribute(new Float32Array(MAX_UNITS * 4), 4);
  hi.setUsage(THREE.DynamicDrawUsage);
  const meshes: THREE.InstancedMesh[] = [], through: THREE.InstancedMesh[] = [];
  for (const name of PARTS) {
    const n = node(name), m = (n as THREE.Mesh).isMesh ? (n as THREE.Mesh) : (n.getObjectsByProperty('isMesh', true)[0] as THREE.Mesh);
    const geo = m.geometry.clone();
    geo.setAttribute('aHighlight', hi);
    const inst = new THREE.InstancedMesh(geo, rimmed(m.material as THREE.MeshStandardMaterial), MAX_UNITS);
    inst.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_UNITS * 3).fill(1), 3);
    inst.castShadow = inst.receiveShadow = true;
    inst.frustumCulled = false;
    inst.count = 0;
    // Its silhouette through what covers it: the same instances, drawn only where something nearer hides them.
    const ghost = new THREE.InstancedMesh(geo, throughCover(), MAX_UNITS);
    ghost.instanceMatrix = inst.instanceMatrix;
    ghost.frustumCulled = false;
    ghost.count = 0;
    ghost.renderOrder = 10;
    scene.add(inst, ghost);
    meshes.push(inst);
    through.push(ghost);
  }
  const hullRest = node('hull').matrix.clone(), turretRest = node('turret').matrix.clone(), gunRest = node('gun').matrix.clone();
  const trackRest = [node('tracks_L').matrix.clone(), node('tracks_R').matrix.clone()];
  const base = new THREE.Matrix4(), hull = new THREE.Matrix4(), turret = new THREE.Matrix4(), gun = new THREE.Matrix4(), turn = new THREE.Matrix4();
  const tracks = [new THREE.Matrix4(), new THREE.Matrix4()], mats = [hull, tracks[0]!, tracks[1]!, turret, gun];
  const q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), e = new THREE.Euler(0, 0, 0, 'YXZ'), c = new THREE.Color();
  return {
    update(units, perPx) {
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
        // The highlight: none on a wreck; else its kind's colour, as strong as it is small on the screen.
        const col = isAntiAir(u.type) ? HIGHLIGHT.antiAir : HIGHLIGHT.enemy, strength = u.health <= 0 ? 0 : highlightAt(len / perPx(u.x, u.y, u.z));
        hi.setXYZW(k, col.r, col.g, col.b, strength);
      }
      hi.needsUpdate = true;
      for (const ghost of through) ghost.count = n;
      for (const inst of meshes) {
        inst.count = n;
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      }
    },
    dispose() { for (const inst of [...meshes, ...through]) { scene.remove(inst); inst.dispose(); } },
  };
}

/** The model's material, with the highlight's rim: its colour where the vehicle's surface turns from the eye (a fresnel
 * edge), as strong as the vehicle's highlight. */
function rimmed(src: THREE.MeshStandardMaterial): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ map: src.map, normalMap: src.normalMap, roughnessMap: src.roughnessMap, metalnessMap: src.metalnessMap, aoMap: src.aoMap, roughness: src.roughness, metalness: src.metalness });
  const h = attribute<'vec4'>('aHighlight', 'vec4'), edge = float(1).sub(normalView.dot(positionViewDirection).abs()).pow(2.5);
  mat.emissiveNode = h.xyz.mul(edge.mul(HIGHLIGHT.rim).mul(h.w));
  return mat;
}

/** The silhouette through cover: the highlight's colour, dimmed, drawn only where something nearer (a roof, a wall, a
 * crown) hides the vehicle (the depth test reversed, taken HIGHLIGHT.clear m nearer), soft at its outline; never written
 * to the depth. */
function throughCover(): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthFunc: THREE.GreaterDepth });
  const h = attribute<'vec4'>('aHighlight', 'vec4'), face = normalView.dot(positionViewDirection).abs();
  // Its depth taken HIGHLIGHT.clear m nearer the eye, so the vehicle's own parts (a turret over its hull) never count as
  // what covers it; a roof, a wall or a crown well in front of it does.
  mat.depthNode = viewZToPerspectiveDepth(positionView.z.add(HIGHLIGHT.clear), cameraNear, cameraFar);
  mat.colorNode = h.xyz;
  mat.opacityNode = h.w.mul(HIGHLIGHT.through).mul(face.mul(0.5).add(0.5));
  return mat;
}
