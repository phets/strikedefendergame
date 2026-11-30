/**
 * A model's still parts merged, in the strike video game (the busy minute's last slow frames, 2026-11-30): three keeps
 * a block of uniforms for every object it draws and sends it again whenever the object moves, in every pass (the
 * scene's and each shadow cascade's). An aircraft in flight is some twenty meshes a level, each sent anew every frame:
 * nine aircraft in the air were about 900 such writes a frame, and the GPU process's queue made frames wait on them.
 * Here the parts of a level that never move against it (the airframe's panels, its gear folded up, its fixed pods)
 * become one mesh per material; what moves or shows and hides on its own (a store, a rotor, a muzzle flash, a glass
 * canopy) is kept as it is.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** `g` with every attribute as plain floats (a packed model's are quantized integers, normalized or scaled by its
 * node: a matrix baked into those would be written back as integers, wrong) and its morphs dropped. */
function asFloats(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  for (const name of Object.keys(g.attributes)) {
    const a = g.getAttribute(name) as THREE.BufferAttribute | THREE.InterleavedBufferAttribute, n = a.count, k = a.itemSize, f = new Float32Array(n * k);
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) f[i * k + j] = a.getComponent(i, j);
    out.setAttribute(name, new THREE.BufferAttribute(f, k));
  }
  if (g.index) out.setIndex(Array.from(g.index.array));
  return out;
}

/** A geometry's layout: its attributes' names, sizes and types, and whether it is indexed (what must match to merge). */
function layoutOf(g: THREE.BufferGeometry): string {
  const parts = Object.keys(g.attributes).sort().map(n => { const a = g.getAttribute(n) as THREE.BufferAttribute; return `${n}:${a.itemSize}:${a.array.constructor.name}:${a.normalized}`; });
  return `${parts.join(',')}|${g.index ? 'i' : 'n'}|${Object.keys(g.morphAttributes).length}`;
}

/**
 * Merges the still meshes under `level` (leaf meshes, not skinned, opaque, not mirrored, not under a node `keep` keeps)
 * into one mesh per material and layout, placed as they were (their matrices against `level` baked in); the merged
 * meshes are added to `level` and the originals taken out. Returns how many meshes were merged away.
 */
export function mergeStill(level: THREE.Object3D, keep: (o: THREE.Object3D) => boolean): number {
  level.updateWorldMatrix(true, true);
  const toLevel = new THREE.Matrix4().copy(level.matrixWorld).invert();
  const groups = new Map<string, { material: THREE.Material; meshes: THREE.Mesh[] }>();
  const isKept = (o: THREE.Object3D): boolean => { for (let p: THREE.Object3D | null = o; p && p !== level; p = p.parent) if (keep(p)) return true; return false; };
  level.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || (m as THREE.SkinnedMesh).isSkinnedMesh || m.children.length || !m.visible) return;
    if (Array.isArray(m.material) || m.material.transparent || isKept(m)) return;
    // (A mirrored part, its matrix turning it inside out, kept: baked in, its faces would face inward.)
    if (new THREE.Matrix4().multiplyMatrices(toLevel, m.matrixWorld).determinant() < 0) return;
    const key = `${m.material.uuid}|${layoutOf(asFloats(m.geometry))}`;
    const g = groups.get(key) ?? { material: m.material, meshes: [] };
    g.meshes.push(m);
    groups.set(key, g);
  });
  let merged = 0;
  for (const { material, meshes } of groups.values()) {
    if (meshes.length < 2) continue;
    const geos = meshes.map(m => asFloats(m.geometry).applyMatrix4(new THREE.Matrix4().multiplyMatrices(toLevel, m.matrixWorld)));
    const geo = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!geo) continue;
    const one = new THREE.Mesh(geo, material);
    one.name = `${level.name}_still_${material.name}`;
    one.castShadow = meshes.some(m => m.castShadow);
    one.receiveShadow = meshes.some(m => m.receiveShadow);
    level.add(one);
    for (const m of meshes) m.removeFromParent();
    merged += meshes.length - 1;
  }
  return merged;
}

/** An aircraft's part that shows, hides or turns on its own (kept out of the merge): a store (but the gun), a rotor or
 * what hangs under it, a part hidden till asked for (a rotor's disc), a muzzle flash or a rotor's disc material. */
export function isOwnPart(o: THREE.Object3D): boolean {
  const u = o.userData as { weapon?: string; spin?: unknown; hiddenByDefault?: boolean }, m = (o as THREE.Mesh).material as THREE.Material | undefined;
  return (!!u.weapon && u.weapon !== 'gau8') || !!u.spin || !!u.hiddenByDefault || (!!m && !Array.isArray(m) && (m.name.endsWith('muzzle_flash') || m.name.endsWith('_disc')));
}

/** An aircraft model's levels (`near`, `middle`, `far`) each with its still parts merged (its gear already folded). */
export function mergeAircraft(root: THREE.Object3D): number {
  let n = 0;
  for (const name of ['near', 'middle', 'far']) { const level = root.getObjectByName(name); if (level) n += mergeStill(level, isOwnPart); }
  return n;
}
