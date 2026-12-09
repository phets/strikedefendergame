/**
 * An aircraft's parts merged for the battle's draws (in the strike video game; C2 of the graphics plan: a B-52 drew 30
 * meshes, 24 of them its bombs): each of its levels' still parts and stores joined into one mesh per material, each
 * vertex knowing its store (`storeIndex`: 0 the airframe, k + 1 the k-th store), and a store hidden by its bit of the
 * mask (its vertices folded to a point, in the world's pass and the shadows' alike) instead of by its node.
 *
 * Kept apart, as they were: what moves or shows on its own (a rotor and its disc, `extras.spin` and their children;
 * the muzzle flash; anything `hiddenByDefault`), and blended glass (a canopy: its own pass). The store nodes stay
 * where they were, empty, so what reads them (their weapon and round) is unchanged.
 *
 * The shelf's desk models (src/ui/shelf) draw theirs the same way, each store scaled about its own origin by its entry
 * in an array (0 hides it; its pop as it is seated in a rearm grows it): `pivots` keeps each vertex's store origin.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { attribute, exp2, float, floor, int, mod, positionLocal, uniform, uniformArray, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** The most stores one level's mask holds (a float's exact bits: 2^24). */
export const MOST_STORES = 24;

/** A store's bit in a mask (k from 0). */
const storeBit = (k: number): number => 2 ** k;

/** The mask showing stores `shown` (their indices, from 0). */
export function maskOf(shown: Iterable<number>): number {
  let mask = 0;
  for (const k of shown) if (k >= 0 && k < MOST_STORES) mask += storeBit(k);
  return mask;
}

/** Whether store k shows in `mask` (the shader's test, in numbers). */
export function isShown(mask: number, k: number): boolean {
  return Math.floor(mask / storeBit(k)) % 2 === 1;
}

/** The mask of every store of `count` shown. */
export const allShown = (count: number): number => storeBit(Math.min(count, MOST_STORES)) - 1;

/** One level's merged meshes, each on its material (the source's, shared by the kind). */
interface MergedLevel { meshes: THREE.Mesh[] }

/** Whether `o` is kept apart from the merge (moving, shown on its own, or blended), with all under it. */
const keptApart = (o: THREE.Object3D, isFlash: (m: THREE.Material) => boolean): boolean => {
  const u = o.userData as { spin?: unknown; hiddenByDefault?: boolean };
  if (u.spin || u.hiddenByDefault) return true;
  const m = (o as THREE.Mesh).material as THREE.Material | undefined;
  return !!m && !Array.isArray(m) && (m.transparent || isFlash(m));
};

/** `geometry`'s attributes as plain floats (a packed model's are quantized, some normalized integers, some floats: three's
 * merge joins only alike ones). */
function asFloats(geometry: THREE.BufferGeometry): void {
  for (const [name, a] of Object.entries(geometry.attributes)) {
    const src = a as THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
    if (src.array instanceof Float32Array && !src.normalized && !(src as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) continue;
    const n = src.count, size = src.itemSize, out = new Float32Array(n * size);
    for (let i = 0; i < n; i++) for (let c = 0; c < size; c++) out[i * size + c] = src.getComponent(i, c);
    geometry.setAttribute(name, new THREE.BufferAttribute(out, size));
  }
}

/** Level `level`'s still parts and stores merged by material (its matrices as they stand: fold the gear first), the
 * merged meshes added to it and the parts' meshes taken off their nodes. `stores` are the store nodes in their order
 * (their index is their bit); `apart` more parts kept as they are, with all under them (what moves); `pivots` each
 * vertex's store origin kept (`storePivot`, for scaledMaterial); `storesOnly` the stores alone merged (the rest left as
 * it is: the shelf's, already merged by stillMerge.ts). Returns the merged meshes. */
export function mergeLevel(level: THREE.Object3D, stores: readonly THREE.Object3D[], isFlash: (m: THREE.Material) => boolean, apart: readonly THREE.Object3D[] = [], pivots = false, storesOnly = false): MergedLevel {
  level.updateMatrixWorld(true);
  const toLevel = new THREE.Matrix4().copy(level.matrixWorld).invert(), groups = new Map<THREE.Material, { geometry: THREE.BufferGeometry; source: THREE.Mesh }[]>();
  const storeOf = (o: THREE.Object3D): number => { for (let q: THREE.Object3D | null = o; q && q !== level; q = q.parent) { const k = stores.indexOf(q); if (k >= 0) return k; } return -1; };
  const pivotOf = stores.map(st => new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().multiplyMatrices(toLevel, st.matrixWorld)));
  const walk = (o: THREE.Object3D) => {
    if (keptApart(o, isFlash) || apart.includes(o)) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && !Array.isArray(m.material) && !(m as THREE.SkinnedMesh).isSkinnedMesh && !(m as THREE.InstancedMesh).isInstancedMesh) {
      const k = storeOf(m);
      if (k < MOST_STORES && !(storesOnly && k < 0)) {
        const g = m.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(toLevel, m.matrixWorld));
        g.setAttribute('storeIndex', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(k + 1), 1));
        // (Its store's origin in the level's frame, where its scale grows it from: none for the airframe.)
        if (pivots) { const at = k >= 0 ? pivotOf[k]! : new THREE.Vector3(), n = g.getAttribute('position').count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) at.toArray(a, i * 3); g.setAttribute('storePivot', new THREE.Float32BufferAttribute(a, 3)); }
        const list = groups.get(m.material) ?? [];
        list.push({ geometry: g, source: m });
        groups.set(m.material, list);
      }
    }
    for (const c of [...o.children]) walk(c);
  };
  for (const c of [...level.children]) walk(c);
  const meshes: THREE.Mesh[] = [];
  for (const [material, list] of groups) {
    if (list.length < 2) { for (const { geometry } of list) geometry.dispose(); continue; }
    // (The attributes every part has, the rest left off, so the parts join; indexed or not, alike.)
    const names = list.map(p => new Set(Object.keys(p.geometry.attributes))).reduce((a, b) => new Set([...a].filter(n => b.has(n))));
    const indexed = list.every(p => p.geometry.index);
    for (const { geometry } of list) {
      for (const n of Object.keys(geometry.attributes)) if (!names.has(n)) geometry.deleteAttribute(n);
      geometry.morphAttributes = {};
      asFloats(geometry);
    }
    const joined = mergeGeometries(list.map(p => (indexed ? p.geometry : p.geometry.index ? p.geometry.toNonIndexed() : p.geometry)), false);
    for (const { geometry } of list) geometry.dispose();
    if (!joined) continue;
    joined.computeBoundingSphere();
    const mesh = new THREE.Mesh(joined, material);
    mesh.name = `${level.name}_merged_${material.name || 'material'}`;
    mesh.castShadow = list.some(p => p.source.castShadow);
    mesh.receiveShadow = list.some(p => p.source.receiveShadow);
    level.add(mesh);
    meshes.push(mesh);
    // (The parts' nodes kept, their meshes swapped for empty groups in place: the nodes' names and extras unchanged.)
    for (const { source } of list) {
      const empty = new THREE.Object3D();
      empty.name = source.name;
      empty.userData = source.userData;
      empty.position.copy(source.position); empty.quaternion.copy(source.quaternion); empty.scale.copy(source.scale);
      for (const child of [...source.children]) empty.add(child);
      source.parent?.add(empty);
      source.removeFromParent();
    }
  }
  return { meshes };
}

/** A merged mesh's material made the aircraft's own (from `shared`, the kind's): its mask's uniform (every store
 * shown at first) folding a hidden store's vertices to a point. */
export function maskedMaterial(shared: THREE.Material): { material: THREE.Material; mask: { value: number } } {
  const material = shared.clone() as THREE.MeshStandardNodeMaterial, mask = uniform(2 ** MOST_STORES - 1);
  const k = attribute<'float'>('storeIndex', 'float');
  // (Bit k - 1 of the mask, for a store; the airframe, 0, always shown.)
  const shown = k.lessThan(0.5).or(mod(floor(mask.div(exp2(k.sub(1)))), float(2)).greaterThan(0.5));
  const base = (shared as THREE.MeshStandardNodeMaterial).positionNode ?? positionLocal;
  material.positionNode = shown.select(base, vec3(0, 0, 0));
  return { material, mask };
}

/** A merged mesh's material made a desk model's own (from `shared`), its stores scaled each about its own origin by its
 * entry of `scales` (0 hides it, 1 its rest, more its pop as it is seated; every store at rest at first). Needs the
 * mesh merged with `pivots`. */
export function scaledMaterial(shared: THREE.Material): { material: THREE.Material; scales: number[] } {
  const material = shared.clone() as THREE.MeshStandardNodeMaterial, scales = new Array<number>(MOST_STORES).fill(1), table = uniformArray(scales, 'float');
  const k = attribute<'float'>('storeIndex', 'float'), pivot = attribute<'vec3'>('storePivot', 'vec3');
  const base = ((shared as THREE.MeshStandardNodeMaterial).positionNode ?? positionLocal) as THREE.Node<'vec3'>;
  // (The airframe, 0, as it is; a store k + 1 about its origin by its scale.)
  const scale = table.element(int(k.sub(1).max(0))) as unknown as THREE.Node<'float'>;
  material.positionNode = k.lessThan(0.5).select(base, pivot.add(base.sub(pivot).mul(scale)));
  return { material, scales };
}

/** Stores `stores` (their nodes, as the shelf shows and pops them) written into `scales` (scaledMaterial's): a hidden
 * store 0, a shown one its scale over its rest (`userData.rest`, its scale when made: 1 at rest, more while it pops). */
export function scalesOf(stores: readonly THREE.Object3D[], scales: number[]): void {
  stores.forEach((o, j) => { if (j < scales.length) scales[j] = o.visible ? o.scale.x / ((o.userData.rest as THREE.Vector3 | undefined)?.x || 1) : 0; });
}
