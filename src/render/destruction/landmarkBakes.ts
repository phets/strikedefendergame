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
import { float, materialColor, mix, mx_noise_float, positionWorld, smoothstep, uniform, vec2 } from 'three/tsl';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { createGltfLoader } from '../core/ktx2';
import { boneClip, pose, type BoneClip } from './boneClip';
import { settle } from './settle';
import { OFF } from './collapseShared';
import { holdStill } from '../core/stillMatrices';
import { AREA_SPECIALS } from '../areaSpecials';

/** The bakes by patch and landmark name (landmarkFall.ts's names: `church`, `summit:<node>`), under
 * packed/destruction/landmarks as `<bake>_<v>.glb` (each patch's own: areaSpecials.ts). */
export const LANDMARK_BAKES: Readonly<Record<string, Readonly<Record<string, string>>>> = Object.fromEntries(Object.entries(AREA_SPECIALS).flatMap(([patch, a]) => (a.landmarkBakes ? [[patch, a.landmarkBakes]] : [])));

/** Each bake's broken stone, its cut faces' colour (linear): the landmark's own (Geisa's red-brown sandstone, the
 * Martini-Kirche's timber and plaster, the Brocken's dark boards and grey granite and concrete), so its rubble reads as
 * it; the rest a grey-brown. */
const LANDMARK_CORE: Readonly<Record<string, readonly [number, number, number]>> = {
  'geisa-church': [0.2, 0.11, 0.08], 'andreasberg-church': [0.42, 0.36, 0.24], 'brocken-station': [0.19, 0.19, 0.2], 'brocken-post': [0.3, 0.29, 0.27],
  'brocken-weather': [0.12, 0.085, 0.065], 'brocken-moschee': [0.1, 0.09, 0.08], 'brocken-wolkenhaeuschen': [0.2, 0.2, 0.2], 'brocken-oldtower': [0.14, 0.085, 0.06],
  // (The new tower's and the station's grey concrete; the mast's steel.)
  'brocken-newtower': [0.24, 0.24, 0.23], 'brocken-hvamast': [0.16, 0.17, 0.18], 'brocken-gru': [0.26, 0.26, 0.25],
};

/** The cut faces' material of `bake`, made once each. */
const cores = new Map<string, THREE.Material>();

/** Bake `bake`'s cut faces' material (LANDMARK_CORE), else `fallback`. */
function coreOf(bake: string, fallback: THREE.Material): THREE.Material {
  const c = LANDMARK_CORE[bake];
  if (!c) return fallback;
  let m = cores.get(bake);
  if (!m) { m = new THREE.MeshStandardMaterial({ color: new THREE.Color(...c), roughness: 0.95, metalness: 0, side: THREE.DoubleSide }); cores.set(bake, m); }
  return m;
}

/** A seeded choice among a, b and c by the landmark's name. */
export function fallOf(name: string): 'a' | 'b' | 'c' {
  let h = 7;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  return (['a', 'b', 'c'] as const)[h % 3]!;
}

/** A baked fall ready: its clone (drawn under the ground until the fall, its pipeline built then), its clip bound to
 * its bones, its length, s, and its bake (to make it again after it settles). */
export interface BakedFall { root: THREE.Object3D; clip: BoneClip; duration: number; isSettled: boolean;
  /** Whether it waits held still under the ground (hold, release). */ isHeld: boolean; gltf: GLTF; core: THREE.Material }

/** Each landmark's sooted own material, for standing its fall again (standBaked). */
export const ownOf = new Map<string, THREE.Material | null>();

/** How far under the ground a fall waits, m. */
const UNDER = 5000;

/** The landmark's own material for its fall: the standing model's material of the bake's name (the level the bake was
 * cut from: Geisa's file holds three), else its first; sooted toward its middle (`at`, x, y in the area's frame) within
 * `reach` m, as a fallen house is (collapsePaint.ts). */
function sootedOwn(object: THREE.Object3D, name: string, at: { x: number; y: number }, reach: number): THREE.Material | null {
  let byName: THREE.Material | null = null, first: THREE.Material | null = null;
  object.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mt = m.material as THREE.Material;
    first ??= mt;
    if (!byName && mt.name === name) byName = mt;
  });
  const own = (byName ?? first) as THREE.MeshStandardMaterial | null;
  if (!own) return null;
  // (Its maps named one by one: a node material's copy of a plain one leaves them behind, and the fall came out in the
  // material's flat colour, pale.)
  const sooted = new THREE.MeshStandardNodeMaterial({
    color: own.color, map: own.map, normalMap: own.normalMap, roughnessMap: own.roughnessMap, metalnessMap: own.metalnessMap, aoMap: own.aoMap,
    roughness: own.roughness, metalness: own.metalness, alphaTest: own.alphaTest, transparent: own.transparent, side: own.side,
  });
  const middle = uniform(new THREE.Vector2(at.x, -at.y)), d = vec2(positionWorld.x, positionWorld.z).sub(middle).length().div(Math.max(4, reach));
  sooted.colorNode = materialColor.mul(mix(float(0.45), float(1), smoothstep(0.1, 1, d.add(mx_noise_float(positionWorld.div(2.3)).mul(0.15)))));
  return sooted;
}

/** `gltf`'s fall made ready in `group` in the landmark's own material `own` and `core`, waiting under the ground. */
function made(gltf: GLTF, group: THREE.Group, own: THREE.Material | null, core: THREE.Material): BakedFall | null {
  // (Only the clip named `collapse`: a bake with a stale first clip beside it once played that one, its pieces 0.6 m
  // into the ground; tests/collapseClips.test.ts checks the files, this stops a bad one loudly.)
  const clip = gltf.animations.find(c => c.name === 'collapse');
  if (!clip) throw new Error(`landmark bake: no clip named "collapse" (has: ${gltf.animations.map(c => c.name).join(', ') || 'none'})`);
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
  const fall = { root, clip: boneClip(root, clip), duration: clip.duration, isSettled: false, isHeld: false, gltf, core };
  hold(fall);
  return fall;
}

/** `fall` held still where it stands posed (waiting under the ground: its 233 or so objects out of the matrix walk),
 * until it falls (release). */
function hold(fall: BakedFall): void {
  if (OFF.has('walks')) return;
  fall.root.updateMatrixWorld(true);
  holdStill(fall.root);
  fall.isHeld = true;
}

/** `fall` moving again (its fall begun): every object under it its matrix made each frame. */
function release(fall: BakedFall): void {
  fall.root.traverse(o => { o.matrixAutoUpdate = true; });
  fall.isHeld = false;
}

/** The bakes of `names` (each a landmark's name and its standing object) for `patch`, from `dir`, made ready in `group`
 * as they load: a map from the landmark's name to its fall (missing while it loads, or without a bake). */
export function landmarkBakes(patch: string, dir: string, names: readonly { name: string; object: THREE.Object3D }[], group: THREE.Group, core: THREE.Material): Map<string, BakedFall> {
  const out = new Map<string, BakedFall>(), bakes = LANDMARK_BAKES[patch] ?? {};
  ownOf.clear();
  for (const { name, object } of names) {
    const bake = bakes[name];
    if (!bake) continue;
    void createGltfLoader().loadAsync(`${dir}/${bake}_${fallOf(name)}.glb`).then(g => {
      // (The landmark's own material, by the bake's own material's name, so the fall wears its atlas; sooted inward.)
      const named = g.scene.getObjectsByProperty('isMesh', true).map(o => ((o as THREE.Mesh).material as THREE.Material).name).find(n => n !== 'core') ?? '';
      object.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(object), c = box.getCenter(new THREE.Vector3()), own = sootedOwn(object, named, { x: c.x, y: -c.z }, Math.hypot(box.max.x - box.min.x, box.max.z - box.min.z) / 2);
      ownOf.set(name, own);
      const f = made(g, group, own, coreOf(bake, core));
      if (f) out.set(name, f);
    }, e => console.warn(`landmarks: ${bake} did not load, it sinks: ${String(e)}`));
  }
  return out;
}

/** `fall` stood where `object` stands, `t` s into its fall (held at its end), and settled once done. */
export function playBaked(fall: BakedFall, object: THREE.Object3D, t: number): void {
  if (fall.isSettled) return;
  if (fall.isHeld) release(fall);
  object.updateMatrixWorld(true);
  object.getWorldPosition(fall.root.position);
  pose(fall.clip, Math.min(Math.max(0, t), fall.duration));
  if (t >= fall.duration) { settle(fall.root); fall.isSettled = true; }
}

/** `fall` back under the ground, unfallen (a new battle): made again from its bake if it had settled. */
export function standBaked(fall: BakedFall, group: THREE.Group, own: THREE.Material | null): BakedFall {
  if (!fall.isSettled) { if (fall.isHeld) release(fall); fall.root.position.y = -UNDER; pose(fall.clip, 0); hold(fall); return fall; }
  group.remove(fall.root);
  return made(fall.gltf, group, own, fall.core) ?? fall;
}
