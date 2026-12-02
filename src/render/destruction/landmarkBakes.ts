/**
 * The landmarks' own collapses (in the strike video game; 3D Models' bakes of 2026-12-02, models/landmark-collapses):
 * Geisa's church, the Martini-Kirche and the Brocken summit's buildings, each baked as the houses are (one skinned mesh
 * in the landmark's own material and `core`, one clip `collapse`, three falls a, b and c), in place of the sinking and
 * the rubble-kit ruin (landmarkFall.ts keeps those for a landmark without one). A landmark's fall is one of its three,
 * chosen by its name, so the same battle draws the same; it stands where the landmark stands (each bake's origin is its
 * node's own, in the world's axes), plays from the fall's time (boneClip.ts) and is left still once done (settle.ts).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { gltfLoader } from '../look/ktx2';
import { boneClip, pose, type BoneClip } from './boneClip';
import { settle } from './settle';

/** The bakes by patch and landmark name (landmarkFall.ts's names: `church`, `summit:<node>`), under
 * packed/destruction/landmarks as `<bake>_<v>.glb`. */
export const LANDMARK_BAKES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'patch-geisa': { church: 'geisa-church' },
  'patch-andreasberg': { church: 'andreasberg-church' },
  // (The Brocken's summit; its Soviet station, `gru`, has no bake: it sinks.)
  ...Object.fromEntries(['patch-brocken'].map(p => [p, Object.fromEntries(['station', 'post', 'weather', 'moschee', 'wolkenhaeuschen', 'oldtower'].map(n => [`summit:${n}`, `brocken-${n}`]))])),
};

/** A seeded choice among a, b and c by the landmark's name. */
export function fallOf(name: string): 'a' | 'b' | 'c' {
  let h = 7;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  return (['a', 'b', 'c'] as const)[h % 3]!;
}

/** A baked fall ready: its clone (drawn under the ground until the fall, its pipeline built then), its clip bound to
 * its bones, its length, s, and its bake (to make it again after it settles). */
export interface BakedFall { root: THREE.Object3D; clip: BoneClip; duration: number; isSettled: boolean; gltf: GLTF }

/** How far under the ground a fall waits, m. */
const UNDER = 5000;

/** `gltf`'s fall made ready in `group` in the landmark's own material `own` and `core`, waiting under the ground. */
function made(gltf: GLTF, group: THREE.Group, own: THREE.Material | null, core: THREE.Material): BakedFall | null {
  const clip = gltf.animations.find(c => c.name === 'collapse') ?? gltf.animations[0];
  if (!clip) return null;
  const root = cloneSkinned(gltf.scene);
  root.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if ((m.material as THREE.Material).name === 'core') m.material = core; else if (own) m.material = own;
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
  });
  root.position.y = -UNDER;
  group.add(root);
  return { root, clip: boneClip(root, clip), duration: clip.duration, isSettled: false, gltf };
}

/** The bakes of `names` (each a landmark's name and its standing object) for `patch`, from `dir`, made ready in `group`
 * as they load: a map from the landmark's name to its fall (missing while it loads, or without a bake). */
export function landmarkBakes(patch: string, dir: string, names: readonly { name: string; object: THREE.Object3D }[], group: THREE.Group, core: THREE.Material): Map<string, BakedFall> {
  const out = new Map<string, BakedFall>(), bakes = LANDMARK_BAKES[patch] ?? {};
  for (const { name, object } of names) {
    const bake = bakes[name];
    if (!bake) continue;
    // (The landmark's own material: its standing model's, so the fall wears the same atlas.)
    let own: THREE.Material | null = null;
    object.traverse(o => { const m = o as THREE.Mesh; if (!own && m.isMesh) own = m.material as THREE.Material; });
    void gltfLoader().loadAsync(`${dir}/${bake}_${fallOf(name)}.glb`).then(g => { const f = made(g, group, own, core); if (f) out.set(name, f); }, e => console.warn(`landmarks: ${bake} did not load, it sinks: ${String(e)}`));
  }
  return out;
}

/** `fall` stood where `object` stands, `t` s into its fall (held at its end), and settled once done. */
export function playBaked(fall: BakedFall, object: THREE.Object3D, t: number): void {
  if (fall.isSettled) return;
  object.updateMatrixWorld(true);
  object.getWorldPosition(fall.root.position);
  pose(fall.clip, Math.min(Math.max(0, t), fall.duration));
  if (t >= fall.duration) { settle(fall.root); fall.isSettled = true; }
}

/** `fall` back under the ground, unfallen (a new battle): made again from its bake if it had settled. */
export function standBaked(fall: BakedFall, group: THREE.Group, own: THREE.Material | null, core: THREE.Material): BakedFall {
  if (!fall.isSettled) { fall.root.position.y = -UNDER; pose(fall.clip, 0); return fall; }
  group.remove(fall.root);
  return made(fall.gltf, group, own, core) ?? fall;
}
