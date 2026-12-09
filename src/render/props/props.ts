/**
 * The farm, village and garden kits drawn where propPlan.ts places them (in the strike video game): every placed prop,
 * whole and wrecked, set on the drawn ground and merged into one mesh a material (C2 of the graphics plan: the props
 * drew a draw a piece, 54 in GEISA NIGHTFALL's battle view, each piece on its kit's one material). A prop within a
 * burst's reach shows its wreck from the burst's time (the READMEs' cheap damaged look, on the same footprint); before
 * it, its whole self, so a replay and a scrub draw the same: each merged mesh's index holds, of every prop, its whole
 * triangles or its wreck's, made again only when a burst lands or the time goes back. A kit that does not load leaves
 * its props out, with a warning.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createGltfLoader } from '../core/ktx2';
import type { BurstPose } from '../../contract/snapshot';
import type { PropPlace } from './propPlacement';
import { FAR_FORCED } from '../farForced';
import type { HeightFn } from '../types';

/** A burst's reach for a prop: its radius times this, and this much more for the prop's own size, m. */
const REACH = { share: 1.1, more: 1.5 } as const;

/** A part of a merged mesh: its prop (its place in the plan) and whether it is that prop's wreck, its triangles' run in
 * the merged index. */
interface Part { prop: number; isWreck: boolean; start: number; count: number }

/** A merged mesh a material: the mesh, its whole index (every part's triangles), and its parts. */
export interface Merged { mesh: THREE.Mesh; all: Uint32Array; parts: Part[] }

/** The props' layer: its group, `update` (each frame: the battle's landed bursts and its time) and how many stand
 * wrecked. */
export interface Props { group: THREE.Group; update(bursts: readonly BurstPose[], time: number): void; wrecked(): number; ready: Promise<void> }

/** The props `places` from the kits under `dir` (`<kit>_kit.glb`), set on `groundAt`. */
export function createProps(places: readonly PropPlace[], dir: string, groundAt: HeightFn): Props {
  const group = new THREE.Group(), merged: Merged[] = [], hasWreck = new Set<number>();
  group.name = 'props';
  // (Which props show their wreck now, as last drawn; changed only when a burst lands or the time goes back.)
  let shown = '', wreckedCount = 0;
  const ready = Promise.all((['farm', 'village', 'garden'] as const).map(async kit => {
    if (!places.some(p => p.kit === kit)) return null;
    try { return { kit, scene: (await createGltfLoader().loadAsync(`${dir}/${kit}_kit.glb`)).scene }; } catch (e) { console.warn(`props: the ${kit} kit did not load, its props left out: ${String(e)}`); return null; }
  })).then(kits => {
    // Every placed prop's whole and wreck, on its place, a list a material.
    const byMaterial = new Map<THREE.Material, { geometry: THREE.BufferGeometry; prop: number; isWreck: boolean }[]>();
    const nodes = new Map<string, { whole: THREE.Object3D; wreck?: THREE.Object3D } | null>();
    places.forEach((p, prop) => {
      const scene = kits.find(k => k?.kit === p.kit)?.scene;
      if (!scene) return;
      const key = `${p.kit}/${p.piece}`;
      if (!nodes.has(key)) nodes.set(key, levelsOf(scene, p.kit, p.piece));
      const n = nodes.get(key);
      if (!n) return;
      const place = placeOf(p, groundAt);
      for (const [node, isWreck] of [[n.whole, false], [n.wreck, true]] as const) {
        if (!node) continue;
        if (isWreck) hasWreck.add(prop);
        for (const { geometry, material } of meshesOf(node, place)) {
          const list = byMaterial.get(material) ?? [];
          list.push({ geometry, prop, isWreck });
          byMaterial.set(material, list);
        }
      }
    });
    for (const [material, list] of byMaterial) {
      const m = mergedOf(material, list);
      if (!m) continue;
      group.add(m.mesh);
      merged.push(m);
    }
    shown = '';
  });
  return {
    group, ready, wrecked: () => wreckedCount,
    update(bursts, time) {
      // (The bursts landed by now: a key of their count, so a new one or a scrub back redraws.)
      let n = 0;
      for (const b of bursts) if (b.t <= time) n++;
      const key = `${n} ${merged.length}`;
      if (key === shown) return;
      shown = key;
      // (Each prop hit or not: a prop with no wreck stays whole.)
      const hit = places.map((p, prop) => hasWreck.has(prop) && bursts.some(b => b.t <= time && Math.hypot(b.x - p.x, b.y - p.y) < b.radius * REACH.share + REACH.more));
      wreckedCount = hit.filter(Boolean).length;
      for (const m of merged) showParts(m, hit);
    },
  };
}

/** Of a merged mesh `m`, each part shown as `hit` says (a prop's wreck when it is hit, its whole else): its index made
 * of their runs, drawn up to their end. */
export function showParts(m: Merged, hit: readonly boolean[]): void {
  const index = m.mesh.geometry.getIndex()!, out = index.array as Uint32Array;
  let n = 0;
  for (const part of m.parts) {
    if (part.isWreck !== !!hit[part.prop]) continue;
    out.set(m.all.subarray(part.start, part.start + part.count), n);
    n += part.count;
  }
  m.mesh.geometry.setDrawRange(0, n);
  index.needsUpdate = true;
}

/** Piece `piece` of kit `kit`'s nodes in `scene`: its whole (its `_lod1` where the kit has one, the garden kit's: from the
 * closest zoom, 150 m, it is all that reads; its card when the page asks for the far levels: farForced.ts) and its
 * wreck; null, with a warning, when the kit has no such piece. */
function levelsOf(scene: THREE.Object3D, kit: string, piece: string): { whole: THREE.Object3D; wreck?: THREE.Object3D } | null {
  const far = FAR_FORCED.has('props');
  const whole = (far ? scene.getObjectByName(`${piece}_card`) : undefined) ?? scene.getObjectByName(`${piece}_lod1`) ?? scene.getObjectByName(piece);
  const wreck = (far ? scene.getObjectByName(`${piece}_wrecked_card`) : undefined) ?? scene.getObjectByName(`${piece}_wrecked`);
  if (!whole) { console.warn(`props: ${kit}_kit has no ${piece}`); return null; }
  return { whole, ...(wreck ? { wreck } : {}) };
}

/** Prop `p`'s matrix: on the ground under it, turned. */
function placeOf(p: PropPlace, groundAt: HeightFn): THREE.Matrix4 {
  return new THREE.Matrix4().compose(new THREE.Vector3(p.x, groundAt(p.x, p.y), -p.y), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.turn), new THREE.Vector3(1, 1, 1));
}

/** Node `node`'s meshes, each its geometry at `place` (its own place in the node baked in, as plain floats, indexed) and
 * its material. */
function meshesOf(node: THREE.Object3D, place: THREE.Matrix4): { geometry: THREE.BufferGeometry; material: THREE.Material }[] {
  const out: { geometry: THREE.BufferGeometry; material: THREE.Material }[] = [];
  node.updateMatrixWorld(true);
  const inverse = new THREE.Matrix4().copy(node.matrixWorld).invert();
  node.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material)) return;
    const geometry = m.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(place, new THREE.Matrix4().multiplyMatrices(inverse, m.matrixWorld)));
    asFloats(geometry);
    if (!geometry.index) geometry.setIndex([...Array(geometry.getAttribute('position').count).keys()]);
    out.push({ geometry, material: m.material });
  });
  return out;
}

/** `geometry`'s attributes as plain floats (a packed kit's are quantized: three's merge joins only alike ones). */
function asFloats(geometry: THREE.BufferGeometry): void {
  for (const [name, a] of Object.entries(geometry.attributes)) {
    const src = a as THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
    if (src.array instanceof Float32Array && !src.normalized && !(src as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) continue;
    const n = src.count, size = src.itemSize, out = new Float32Array(n * size);
    for (let i = 0; i < n; i++) for (let c = 0; c < size; c++) out[i * size + c] = src.getComponent(i, c);
    geometry.setAttribute(name, new THREE.BufferAttribute(out, size));
  }
}

/** The parts `list` on `material` merged into one mesh (the attributes every part has), each part's run in its index
 * kept; every part's whole shown at first, no wreck. Null when they will not join. */
export function mergedOf(material: THREE.Material, list: readonly { geometry: THREE.BufferGeometry; prop: number; isWreck: boolean }[]): Merged | null {
  const names = list.map(p => new Set(Object.keys(p.geometry.attributes))).reduce((a, b) => new Set([...a].filter(n => b.has(n))));
  for (const { geometry } of list) { for (const n of Object.keys(geometry.attributes)) if (!names.has(n)) geometry.deleteAttribute(n); geometry.morphAttributes = {}; }
  const parts: Part[] = [];
  let start = 0;
  for (const { geometry, prop, isWreck } of list) { const count = geometry.index!.count; parts.push({ prop, isWreck, start, count }); start += count; }
  const geometry = mergeGeometries(list.map(p => p.geometry), false);
  for (const p of list) p.geometry.dispose();
  if (!geometry) { console.warn(`props: the parts on ${material.name || 'a material'} would not join, left out`); return null; }
  // (A 32-bit index whatever its size, its whole kept aside: the drawn one is made of its runs.)
  const all = Uint32Array.from(geometry.index!.array as ArrayLike<number>);
  geometry.setIndex(new THREE.BufferAttribute(all.slice(), 1));
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.name = `props merged ${material.name || ''}`.trim();
  const m: Merged = { mesh, all, parts };
  showParts(m, []);
  return m;
}
