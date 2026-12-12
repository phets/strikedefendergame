/**
 * @module
 * The houses' collapses' bakes (collapse.ts): loaded, measured, and made ready to stand, each a skinned clone with its
 * skeleton padded to one bone count and its fall's clip bound, a pool of them made in idle time.
 */

import * as THREE from 'three/webgpu';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { createGltfLoader } from '../core/ktx2';
import type { Trim } from '../houses/houseTypes';
import { bandsOf, type Bands } from './collapsePaint';
import { ARCHETYPES, type Archetype, type BakeSize } from './collapsePlan';
import { boneClip, holdSkeleton, type BoneClip } from './boneClip';
import { OFF, TIMING, type CollapseLook } from './collapseShared';

/** The archetypes' bakes (variants a, b and c) and standing sizes, and the most bones of any (every skeleton is padded
 * to it). */
export type Bakes = Record<Archetype, { variants: GLTF[]; size: BakeSize; bands: Bands }> & { bones: number };

/** The bakes of every archetype under `dir`, and each one's standing size (its first variant's box at rest). */
export async function loadBakes(dir: string, trim?: Trim): Promise<Bakes> {
  const entries = await Promise.all(ARCHETYPES.map(async name => {
    const variants = await Promise.all(['a', 'b', 'c'].map(v => createGltfLoader().loadAsync(`${dir}/${name}_${v}.glb`)));
    return [name, { variants, size: bakeSizeOf(variants[0]!.scene), bands: trim ? bandsOf(trim, houseUvs(variants[0]!.scene)) : NO_BANDS }] as const;
  }));
  // (The most bones of any bake, and never fewer than SKELETON.bones: every skeleton padded to it, the staged bakes'
  // too (loaded later), one skinned shader for all.)
  let bones: number = SKELETON.bones;
  for (const [, { variants }] of entries) for (const g of variants) g.scene.traverse(o => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh) bones = Math.max(bones, m.skeleton.bones.length); });
  return { ...(Object.fromEntries(entries) as Record<Archetype, { variants: GLTF[]; size: BakeSize; bands: Bands }>), bones };
}

/** The bone count every house's bake is padded to at least (padSkeleton): above the most of any staged bake (barn's,
 * 489), so the staged bakes, loaded after the collapses' bakes, share their skinned shader, built behind the table.
 * Padded to the collapses' own most (289) they drew in 15 shaders of their own, built in the battle's opening (the
 * strike video game's smoke:owner start, 2026-12-08: frames of 67 to 157 ms). Under three's uniform limit (64 KB, 1,024
 * bones); a bake with more is padded to its own count, with a warning. */
export const SKELETON = { bones: 512 } as const;

/** No bands (no trim description: the bakes as they are). */
const NO_BANDS: Bands = { wallA: [-1, -1], wallB: [-1, -1], roof: [-1, -1] };

/** The uv pairs of a bake's house faces (its `house` material's mesh), a face's first corner each. */
export function houseUvs(scene: THREE.Object3D): number[] {
  const out: number[] = [];
  scene.traverse(o => {
    const m = o as THREE.Mesh, uv = m.isMesh && (m.material as THREE.Material).name === 'house' ? m.geometry.getAttribute('uv') : null;
    if (!uv) return;
    const index = m.geometry.index;
    for (let k = 0; k < (index ? index.count : uv.count); k += 3) { const i = index ? index.getX(k) : k; out.push(uv.getX(i), uv.getY(i)); }
  });
  return out;
}

/** A bake's standing size: the box of its meshes at rest (three's axes). A skinned mesh's box with its bones at rest
 * (its bind matrices carry the meshopt quantisation's scale: its raw vertices' box is in quantised units). */
export function bakeSizeOf(scene: THREE.Object3D): BakeSize {
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3(), part = new THREE.Box3();
  scene.traverse(o => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isMesh) return;
    if (m.isSkinnedMesh) { m.skeleton.update(); m.computeBoundingBox(); part.copy(m.boundingBox!); } else { m.geometry.computeBoundingBox(); part.copy(m.geometry.boundingBox!); }
    box.union(part.applyMatrix4(m.matrixWorld));
  });
  return { cx: (box.min.x + box.max.x) / 2, cz: (box.min.z + box.max.z) / 2, length: box.max.x - box.min.x, depth: box.max.z - box.min.z, height: box.max.y };
}

/** `m`'s skeleton made `count` bones long with idle bones at the end (none of its vertices names them): three's
 * skinning writes the bone count into the shader, so seven archetypes of seven counts made seven times the pipelines,
 * each built in the battle (120 to 200 ms a frame on the 5080); padded alike, every bake shares one. */
function padSkeleton(m: THREE.SkinnedMesh, count: number): void {
  const bones = m.skeleton.bones, inverses = m.skeleton.boneInverses;
  if (bones.length >= count) return;
  // (One idle bone and its inverse for every pad: never posed, in no scene (no parent: the bone trees and parking pass
  // it by), its matrices the identity. A bone of its own each made some 0.8 GB of garbage in EAST QUARTER's 300 s, each
  // an Object3D, a house's dozens to hundreds as it was placed; 2026-12-12, the 3070's 100 to 150 ms frames were GC.)
  const n = count - bones.length;
  m.skeleton = new THREE.Skeleton([...bones, ...Array<THREE.Bone>(n).fill(IDLE_BONE)], [...inverses, ...Array<THREE.Matrix4>(n).fill(IDLE_INVERSE)]);
}

/** The idle bone every skeleton is padded with (padSkeleton), and its inverse. */
const IDLE_BONE = new THREE.Bone(), IDLE_INVERSE = new THREE.Matrix4();
IDLE_BONE.matrixAutoUpdate = false;

/** A bake made ready to stand: its skinned mesh cloned (geometry shared, its own bones) in `look`'s materials, its
 * fall's clip bound to its bones (boneClip.ts). */
export interface Prepared { root: THREE.Object3D; clip: BoneClip; duration: number }

/** Archetype `name`'s bake of `variant` made ready (Prepared). */
export function prepare(bakes: Bakes, name: Archetype, variant: 'a' | 'b' | 'c', look: CollapseLook): Prepared {
  const t0 = performance.now(), ready = prepareFrom(bakes[name].variants['abc'.indexOf(variant)]!, bakes.bones, look);
  if (TIMING) console.info(`collapses: ${name}_${variant} made ready in ${(performance.now() - t0).toFixed(1)} ms`);
  return ready;
}

/** `bake` made ready (Prepared), its skeleton padded to `bones`, its `collapse` clip bound. */
export function prepareFrom(bake: GLTF, bones: number, look: CollapseLook): Prepared {
  const root = cloneSkinned(bake.scene);
  root.traverse(o => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isMesh) return;
    // (Its skeleton held: worked out only when posed or moved, boneClip.ts holdSkeleton.)
    if (m.isSkinnedMesh) { padSkeleton(m, bones); holdSkeleton(m); }
    const named = (m.material as THREE.Material).name;
    m.userData.face = named === 'core' || named === 'inside' ? named : 'house';
    // (Its house faces in the painted material from the start (its paint set when it stands): a material changed at the
    // fall made its drawing anew there.)
    m.material = m.userData.face === 'core' ? look.core : m.userData.face === 'inside' ? look.inside : look.paint?.material ?? look.house;
    m.castShadow = !OFF.has('shadow');
    m.receiveShadow = true;
    m.frustumCulled = false;
  });
  const clip = bake.animations.find(c => c.name === 'collapse');                  // (never the first clip: see landmarkBakes.ts)
  if (!clip) throw new Error(`collapse bake: no clip named "collapse" (has: ${bake.animations.map(c => c.name).join(', ') || 'none'})`);
  return { root, clip: boneClip(root, clip), duration: clip.duration };
}

/** Two ready clones of every bake in `pool` (a big building takes several of one), made one a task (in idle time, not
 * all in one frame). */
export function fillPool(bakes: Bakes, pool: Map<string, Prepared[]>, look: CollapseLook, prime: (r: Prepared) => Prepared, done: () => void = () => undefined): void {
  const keys = [1, 2].flatMap(() => ARCHETYPES.flatMap(n => (['a', 'b', 'c'] as const).map(v => [n, v] as const)));
  const next = (k: number) => { if (k >= keys.length) return done(); const [n, v] = keys[k]!; (pool.get(`${n}_${v}`) ?? pool.set(`${n}_${v}`, []).get(`${n}_${v}`)!).push(prime(prepare(bakes, n, v, look))); setTimeout(() => next(k + 1), 0); };
  setTimeout(() => next(0), 0);
}
