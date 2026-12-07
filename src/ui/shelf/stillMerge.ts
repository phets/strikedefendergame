/**
 * The unit shelf's still pieces drawn as one mesh a material (in the strike video game; C3, the CPU cut, 2026-12-07):
 * the shelf is drawn most frames of a busy wave, its picture and its lamp's shadow, and each of its meshes costs three
 * a draw's whole work in each. Pieces that never move or change (the bays' rails; a unit's model but for its moving
 * parts and stores) are merged, in their parent's frame, one geometry a material, and the originals taken out; the
 * measures' switch (cpuCut.ts) puts them back.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { followCpuCut } from '../../render/core/cpuCut';

/** `meshes` (still, under `parent`) drawn as one mesh a material under `parent`: each geometry put into its frame and
 * merged with the others of its material; the originals taken out (put back while the measures' switch is off). A
 * material with one piece, or pieces whose attributes differ, is left as it is. */
/** `mesh`'s geometry in plain float attributes (a file's may be quantized, normalized or interleaved), not indexed if
 * `isIndexed` is false, moved by `place`. */
function plainGeometry(mesh: THREE.Mesh, place: THREE.Matrix4): THREE.BufferGeometry {
  const from = mesh.geometry, out = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(from.attributes)) {
    const n = attribute.count, size = attribute.itemSize, array = new Float32Array(n * size);
    for (let i = 0; i < n; i++) for (let c = 0; c < size; c++) array[i * size + c] = attribute.getComponent(i, c);
    out.setAttribute(name, new THREE.BufferAttribute(array, size));
  }
  if (from.index) out.setIndex(Array.from(from.index.array));
  return out.applyMatrix4(place);
}

/** What a merge needs alike: the material, the attributes' names and sizes, whether indexed. */
const signatureOf = (mesh: THREE.Mesh): string => `${(mesh.material as THREE.Material).uuid} ${Object.entries(mesh.geometry.attributes).map(([k, a]) => `${k}${a.itemSize}`).sort().join(',')} ${mesh.geometry.index ? 'i' : ''}`;

/** `meshes` (still, under `parent`) drawn as one mesh a material under `parent`: each geometry put into its frame and
 * merged with the others of its material and attributes; the originals taken out (put back while the measures' switch is
 * off). A group of one piece, or one that will not merge, is left as it is. */
export function mergeStill(parent: THREE.Object3D, meshes: readonly THREE.Mesh[]): void {
  parent.updateWorldMatrix(true, true);
  const toParent = parent.matrixWorld.clone().invert(), place = new THREE.Matrix4();
  const groups = new Map<string, THREE.Mesh[]>();
  for (const m of meshes) if (!Array.isArray(m.material)) groups.set(signatureOf(m), [...(groups.get(signatureOf(m)) ?? []), m]);
  const merged: THREE.Mesh[] = [], taken: { mesh: THREE.Mesh; parent: THREE.Object3D }[] = [];
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    let geometry: THREE.BufferGeometry | null = null;
    try { geometry = mergeGeometries(list.map(m => plainGeometry(m, place.multiplyMatrices(toParent, m.matrixWorld)))); } catch { geometry = null; }
    if (!geometry) continue;
    const mesh = new THREE.Mesh(geometry, list[0]!.material);
    mesh.name = 'still merged'; mesh.castShadow = list.some(m => m.castShadow); mesh.receiveShadow = list.some(m => m.receiveShadow);
    merged.push(mesh);
    for (const m of list) if (m.parent) taken.push({ mesh: m, parent: m.parent });
  }
  followCpuCut(on => {
    for (const t of taken) { if (on) t.mesh.removeFromParent(); else t.parent.add(t.mesh); }
    for (const mesh of merged) { if (on) parent.add(mesh); else mesh.removeFromParent(); }
  });
}

/** The meshes under `root` that never move apart from it: shown (and every parent up to `root`), not skinned, with no
 * children of their own (a smoke point or a part may hang under one), and not under any of `moving`. */
export function stillMeshesOf(root: THREE.Object3D, moving: readonly THREE.Object3D[]): THREE.Mesh[] {
  const out: THREE.Mesh[] = [], skip = new Set(moving);
  const walk = (o: THREE.Object3D) => {
    if (!o.visible || skip.has(o)) return;
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && !(mesh as THREE.SkinnedMesh).isSkinnedMesh && !o.children.length) out.push(mesh);
    for (const c of o.children) walk(c);
  };
  walk(root);
  return out;
}
