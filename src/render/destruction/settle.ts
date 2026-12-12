/**
 * A collapse settled into a still mesh (in the strike video game; the lead, 2026-12-02: a Mk 84 levels a block, and
 * four big buildings felled by one blow beside three fallen made 30 frames of 17 to 24 ms). Once a piece's fall is
 * over, its skinned meshes are drawn as plain ones at their last pose: every vertex moved once by its own bone (each
 * vertex wholly its piece's bone: the bake), its normal turned with it. The GPU then skins only what is falling, not
 * every rubble pile in every pass of every frame.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { holdStill, walkedWhileShown } from '../core/stillMatrices';
import { OFF } from './collapseShared';
import { touchSkeleton } from './boneClip';

/** `m` (a skinned mesh posed: its skeleton's bones where they stand) as a plain mesh at that pose, in the same place,
 * material and look (its userData). */
export function settledMesh(m: THREE.SkinnedMesh): THREE.Mesh {
  // (Its bones' world matrices brought up to their pose first: they are not the mesh's children, and a piece posed and
  // settled in the same frame (capped straight to its pile: collapse.ts capLive) baked the pose last drawn, its rest,
  // an intact house left standing on a fallen building's place, the lead's PIG proof of 2026-12-02.)
  m.parent?.updateWorldMatrix(true, false);
  m.updateMatrixWorld(true);
  for (const b of m.skeleton.bones) b.updateWorldMatrix(true, false);
  touchSkeleton(m.skeleton);
  m.skeleton.update();
  const geometry = m.geometry, pos = geometry.getAttribute('position'), nor = geometry.getAttribute('normal'), bone = geometry.getAttribute('skinIndex');
  const out = new Float32Array(3 * pos.count), normals = nor ? new Float32Array(3 * pos.count) : null, v = new THREE.Vector3(), n = new THREE.Vector3();
  // (Each bone's whole move, in the mesh's own frame: unbound, posed, bound again; and its turn for the normals.)
  const moves = new Map<number, { at: THREE.Matrix4; turn: THREE.Matrix3 }>(), posed = new THREE.Matrix4();
  const moveOf = (b: number) => {
    let mv = moves.get(b);
    if (!mv) {
      posed.fromArray(m.skeleton.boneMatrices!, 16 * b);
      const at = new THREE.Matrix4().multiplyMatrices(m.bindMatrixInverse, posed).multiply(m.bindMatrix);
      mv = { at, turn: new THREE.Matrix3().getNormalMatrix(at) };
      moves.set(b, mv);
    }
    return mv;
  };
  for (let i = 0; i < pos.count; i++) {
    const mv = moveOf(bone.getX(i));
    v.fromBufferAttribute(pos, i).applyMatrix4(mv.at).toArray(out, 3 * i);
    if (nor && normals) n.fromBufferAttribute(nor, i).applyMatrix3(mv.turn).normalize().toArray(normals, 3 * i);
  }
  const still = new THREE.BufferGeometry();
  still.setAttribute('position', new THREE.BufferAttribute(out, 3));
  if (normals) still.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  const uv = geometry.getAttribute('uv');
  if (uv) still.setAttribute('uv', uv);
  if (geometry.index) still.setIndex(geometry.index);
  still.computeBoundingSphere();
  const mesh = new THREE.Mesh(still, m.material);
  mesh.position.copy(m.position);
  mesh.quaternion.copy(m.quaternion);
  mesh.scale.copy(m.scale);
  mesh.userData = { ...m.userData, isSettled: true };
  mesh.castShadow = m.castShadow;
  mesh.receiveShadow = m.receiveShadow;
  mesh.name = m.name;
  return mesh;
}

/** Every skinned mesh under `root` swapped for its settled mesh (settledMesh), in place, and `root` held still from
 * then on (stillMatrices.ts: its settled meshes and its bones, a fall's pile never moves again). Its bone trees that
 * hold no mesh are then left out of the walks: hidden (the cull's walk passes over them) and out of the matrix walk
 * (stagedDamage.ts park's way). A settled pile is never skinned again: a scrub back or a new battle makes its fall
 * anew from the bake (collapse.ts, bridgeSpans.ts, landmarkBakes.ts), so nothing puts them back. In GEISA NIGHTFALL
 * the collapses held about 4,500 such objects across 8 fallen buildings, every walk visiting each. */
export function settle(root: THREE.Object3D): void {
  const skinned: THREE.SkinnedMesh[] = [];
  root.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinned.push(o as THREE.SkinnedMesh); });
  const bones = boneTreesOf(skinned);
  for (const m of skinned) {
    const parent = m.parent;
    if (!parent) continue;
    parent.add(settledMesh(m));
    parent.remove(m);
  }
  holdStill(root);
  // (`?collapseOff=walks`: the bone trees left in the walks, as before, to measure.)
  // (Hidden, and passed over by three's matrix walk while hidden (stillMatrices.ts walkedWhileShown): three walks every
  // child whatever its matrixWorldAutoUpdate, so with the flag alone the bone trees were walked on every render call,
  // 170,000 objects five minutes into EAST QUARTER, frames of 40-50 ms on the 3070, 2026-12-12.)
  if (!OFF.has('walks')) for (const b of bones) { b.visible = false; b.matrixWorldAutoUpdate = false; walkedWhileShown(b); }
}

/** The bone trees of `skinned`'s skeletons (each its topmost bone) that hold none of them. */
export function boneTreesOf(skinned: readonly THREE.SkinnedMesh[]): THREE.Object3D[] {
  const holds = (o: THREE.Object3D) => skinned.some(m => { for (let a: THREE.Object3D | null = m; a; a = a.parent) if (a === o) return true; return false; });
  const tops = new Set<THREE.Object3D>();
  for (const m of skinned) for (const b of m.skeleton.bones) { let r: THREE.Object3D = b; while (r.parent && (r.parent as THREE.Bone).isBone) r = r.parent; tops.add(r); }
  return [...tops].filter(r => !holds(r));
}
