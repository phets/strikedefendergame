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
import { holdStill } from '../core/stillMatrices';
import { steadyShadowKeys } from '../core/steadyCasters';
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
  const out = new Float32Array(3 * pos.count), normals = nor ? new Float32Array(3 * pos.count) : null;
  // (Each bone's whole move, in the mesh's own frame: unbound, posed, bound again; and its turn for the normals.)
  const moves: ({ at: THREE.Matrix4; turn: THREE.Matrix3 } | undefined)[] = [], posed = new THREE.Matrix4();
  const moveOf = (b: number) => {
    let mv = moves[b];
    if (!mv) {
      posed.fromArray(m.skeleton.boneMatrices!, 16 * b);
      const at = new THREE.Matrix4().multiplyMatrices(m.bindMatrixInverse, posed).multiply(m.bindMatrix);
      mv = { at, turn: new THREE.Matrix3().getNormalMatrix(at) };
      moves[b] = mv;
    }
    return mv;
  };
  // (Three's own sums (applyMatrix4's, its w too; applyMatrix3's and normalize's) on the arrays: a Vector3's read, move
  // and write for each vertex was most of a piece's freezing, a frame's settling.)
  for (let i = 0; i < pos.count; i++) {
    const mv = moveOf(bone.getX(i)), e = mv.at.elements, x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), w = 1 / (e[3]! * x + e[7]! * y + e[11]! * z + e[15]!);
    out[3 * i] = (e[0]! * x + e[4]! * y + e[8]! * z + e[12]!) * w; out[3 * i + 1] = (e[1]! * x + e[5]! * y + e[9]! * z + e[13]!) * w; out[3 * i + 2] = (e[2]! * x + e[6]! * y + e[10]! * z + e[14]!) * w;
    if (nor && normals) {
      const q = mv.turn.elements, a = nor.getX(i), b = nor.getY(i), c = nor.getZ(i);
      const nx = q[0]! * a + q[3]! * b + q[6]! * c, ny = q[1]! * a + q[4]! * b + q[7]! * c, nz = q[2]! * a + q[5]! * b + q[8]! * c, k = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      normals[3 * i] = nx * k; normals[3 * i + 1] = ny * k; normals[3 * i + 2] = nz * k;
    }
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
  steadyShadowKeys(mesh);
  return mesh;
}

/** Every skinned mesh under `root` swapped for its settled mesh (settledMesh), in place, and `root` held still from
 * then on (stillMatrices.ts: its settled meshes and its bones, a fall's pile never moves again). Its bone trees that
 * hold no mesh are then taken out of the scene graph, out of every walk. A settled pile is never skinned again: a scrub back or a new battle makes its fall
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
  // (Taken out, not hidden: a bake's bones are a flat list of tops under its root, a hundred and more a piece, and three
  // enters each child in both walks, hidden or not (its cull returns from a hidden one, after the call). Hidden, EAST
  // QUARTER's collapses held some 90,000 bones five minutes in, each entered by the matrix walk and by every pass's
  // cull: 10 to 12 ms a frame of each walk, the frame's median grown from 14 to 48 ms on the 3070, 2026-12-12.)
  if (!OFF.has('walks')) for (const b of bones) b.removeFromParent();
}

/** The bone trees of `skinned`'s skeletons (each its topmost bone) that hold none of them. */
export function boneTreesOf(skinned: readonly THREE.SkinnedMesh[]): THREE.Object3D[] {
  const holds = (o: THREE.Object3D) => skinned.some(m => { for (let a: THREE.Object3D | null = m; a; a = a.parent) if (a === o) return true; return false; });
  const tops = new Set<THREE.Object3D>();
  for (const m of skinned) for (const b of m.skeleton.bones) { let r: THREE.Object3D = b; while (r.parent && (r.parent as THREE.Bone).isBone) r = r.parent; tops.add(r); }
  return [...tops].filter(r => !holds(r));
}
