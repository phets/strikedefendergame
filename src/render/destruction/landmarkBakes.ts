/**
 * The landmarks' own collapses (in the strike video game; 3D Models' bakes of 2026-12-02, models/landmark-collapses):
 * Geisa's church, the Martini-Kirche and the Brocken summit's buildings, each baked as the houses are (one skinned mesh
 * on the houses' trim sheet and `core`, one clip `collapse`, three falls a, b and c), in place of the sinking and
 * the rubble-kit ruin (landmarkFall.ts keeps those for a landmark without one). A landmark's fall is one of its three,
 * chosen by its name, so the same battle draws the same; it stands where the landmark stands (each bake's origin is its
 * node's own, in the world's axes), plays from the fall's time (boneClip.ts) and is left still once done (settle.ts).
 * Its faces are drawn as a fallen house's are (collapsePaint.ts, #387): the bake's wall and roof strips moved onto the
 * strips and tints of the landmark's own look (LANDMARK_PAINT: the church's stone and slate, the tower's brown boards),
 * sooted toward its middle.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { gltfLoader } from '../look/ktx2';
import { boneClip, pose, type BoneClip } from './boneClip';
import { settle } from './settle';
import type { CollapseLook } from './collapse';
import type { HousePaint, Trim } from '../houses/houseShapes';

/** The bakes by patch and landmark name (landmarkFall.ts's names: `church`, `summit:<node>`), under
 * packed/destruction/landmarks as `<bake>_<v>.glb`. */
export const LANDMARK_BAKES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'patch-geisa': { church: 'geisa-church' },
  'patch-andreasberg': { church: 'andreasberg-church' },
  // (The Brocken's summit; its Soviet station, `gru`, has no bake: it sinks.)
  ...Object.fromEntries(['patch-brocken'].map(p => [p, Object.fromEntries(['station', 'post', 'weather', 'moschee', 'wolkenhaeuschen', 'oldtower'].map(n => [`summit:${n}`, `brocken-${n}`]))])),
};

/** Each bake's look on the houses' trim sheet: its walls' and roof's strips and tints (linear ratios), as near the
 * landmark's own textures as the sheet goes. */
export const LANDMARK_PAINT: Readonly<Record<string, HousePaint>> = {
  // (Geisa's church: its red-brown sandstone and grey slate.)
  'geisa-church': { wall: 'plinth_stone', roof: 'roof_slate', wallTint: [0.92, 0.66, 0.55], roofTint: [0.85, 0.88, 0.95] },
  // (The Martini-Kirche: pale yellow weatherboarding under orange-red clay.)
  'andreasberg-church': { wall: 'wall_planks_rough', roof: 'roof_clay', wallTint: [1.25, 1.1, 0.62], roofTint: [1.05, 0.9, 0.8] },
  // (The Brocken's: the dark boarded towers and blocks, the granite station and hut, the post's concrete.)
  'brocken-station': { wall: 'plinth_stone', roof: 'roof_slate', wallTint: [0.8, 0.8, 0.82], roofTint: [0.7, 0.72, 0.75] },
  'brocken-post': { wall: 'wall_concrete_block', roof: 'roof_felt', wallTint: [0.95, 0.94, 0.9], roofTint: [1, 1, 1] },
  'brocken-weather': { wall: 'wall_barn_boards', roof: 'roof_felt', wallTint: [0.55, 0.4, 0.3], roofTint: [1, 1, 1] },
  'brocken-moschee': { wall: 'wall_barn_boards', roof: 'roof_felt', wallTint: [0.5, 0.45, 0.4], roofTint: [1, 1, 1] },
  'brocken-wolkenhaeuschen': { wall: 'plinth_stone', roof: 'roof_slate', wallTint: [0.85, 0.82, 0.78], roofTint: [0.8, 0.8, 0.85] },
  'brocken-oldtower': { wall: 'wall_barn_boards', roof: 'roof_felt', wallTint: [0.72, 0.48, 0.34], roofTint: [1, 1, 1] },
};

/** The bake's faces (`geometry`'s uv, on the trim sheet `trim`) moved onto `paint`'s strips, once (the bake is the
 * landmark's alone): a face on a roof strip onto its roof's, any other onto its wall's, at its place within its strip.
 * Gives the two strips' bands. (The painter moves a house's two commonest walls and its roof only; a landmark's bake
 * uses more: the church's half-timbering, brick and plinths.) */
function onto(geometry: THREE.BufferGeometry, trim: Trim, paint: HousePaint): { wall: readonly [number, number]; roof: readonly [number, number] } {
  const strip = (name: string) => trim.strips.find(q => q.name === name)!, wall = strip(paint.wall), roof = strip(paint.roof);
  const out = { wall: [wall.v0, wall.v1] as const, roof: [roof.v0, roof.v1] as const }, uv = geometry.getAttribute('uv');
  if (!uv || geometry.userData.isOnto) return out;
  for (let i = 0; i < uv.count; i++) {
    const v = uv.getY(i), from = trim.strips.find(q => v >= q.v0 && v <= q.v1);
    if (!from) continue;
    const to = from.name.startsWith('roof') ? roof : wall;
    uv.setY(i, to.v0 + ((v - from.v0) / Math.max(1e-6, from.v1 - from.v0)) * (to.v1 - to.v0));
  }
  uv.needsUpdate = true;
  geometry.userData.isOnto = true;
  return out;
}

/** A seeded choice among a, b and c by the landmark's name. */
export function fallOf(name: string): 'a' | 'b' | 'c' {
  let h = 7;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  return (['a', 'b', 'c'] as const)[h % 3]!;
}

/** A baked fall ready: its clone (drawn under the ground until the fall, its pipeline built then), its clip bound to
 * its bones, its length, s, and its bake (to make it again after it settles). */
export interface BakedFall { root: THREE.Object3D; clip: BoneClip; duration: number; isSettled: boolean; gltf: GLTF; middle: THREE.Vector3; reach: number; paint: HousePaint | null }

/** How far under the ground a fall waits, m. */
const UNDER = 5000;

/** `gltf`'s fall made ready in `group` in `look` (the house collapses' painter and core), painted as `paint` round its
 * `middle` within `reach` m, waiting under the ground. */
function made(gltf: GLTF, group: THREE.Group, look: CollapseLook, paint: HousePaint | null, middle: THREE.Vector3, reach: number): BakedFall | null {
  const clip = gltf.animations.find(c => c.name === 'collapse') ?? gltf.animations[0];
  if (!clip) return null;
  const root = cloneSkinned(gltf.scene);
  root.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if ((m.material as THREE.Material).name === 'core') { m.material = look.core; return void (m.castShadow = m.receiveShadow = true, m.frustumCulled = false); }
    // (Its faces on the trim sheet: every strip moved onto the landmark's own (onto), the shared painter tinting and
    // sooting them, this landmark's paint read as it draws.)
    if (look.paint && look.trim && paint) {
      const bands = onto(m.geometry, look.trim, paint);
      m.material = look.paint.material;
      m.userData.paint = look.paint.dataFor({ wallA: bands.wall, wallB: [-1, -1], roof: bands.roof }, paint, middle, reach);
    } else m.material = look.house;
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
  });
  root.position.y = -UNDER;
  group.add(root);
  return { root, clip: boneClip(root, clip), duration: clip.duration, isSettled: false, gltf, middle, reach, paint };
}

/** The bakes of `names` (each a landmark's name and its standing object) for `patch`, from `dir`, made ready in `group`
 * as they load: a map from the landmark's name to its fall (missing while it loads, or without a bake). */
export function landmarkBakes(patch: string, dir: string, names: readonly { name: string; object: THREE.Object3D }[], group: THREE.Group, look: CollapseLook): Map<string, BakedFall> {
  const out = new Map<string, BakedFall>(), bakes = LANDMARK_BAKES[patch] ?? {};
  for (const { name, object } of names) {
    const bake = bakes[name];
    if (!bake) continue;
    void gltfLoader().loadAsync(`${dir}/${bake}_${fallOf(name)}.glb`).then(g => {
      // (Sooted toward the landmark's middle, over its reach.)
      object.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(object), c = box.getCenter(new THREE.Vector3());
      const f = made(g, group, look, LANDMARK_PAINT[bake] ?? null, new THREE.Vector3(c.x, box.min.y, c.z), Math.hypot(box.max.x - box.min.x, box.max.z - box.min.z) / 2);
      if (f) out.set(name, f);
    }, e => console.warn(`landmarks: ${bake} did not load, it sinks: ${String(e)}`));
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

/** `fall` back under the ground, unfallen (a new battle): made again from its bake in `look` if it had settled. */
export function standBaked(fall: BakedFall, group: THREE.Group, look: CollapseLook): BakedFall {
  if (!fall.isSettled) { fall.root.position.y = -UNDER; pose(fall.clip, 0); return fall; }
  group.remove(fall.root);
  return made(fall.gltf, group, look, fall.paint, fall.middle, fall.reach) ?? fall;
}
