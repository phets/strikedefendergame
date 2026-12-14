/**
 * @module
 * Whether the sun's shadow maps must be drawn again this frame (a video game's shadow cache): only when the camera has
 * moved and the sun's shadows are in cascades (they follow it), or a shadow caster has (a house falling, a heap
 * growing, a tree list made again).
 * Parked, the maps of the last drawn frame stand, and their cost (the four cascades drawn: G4's measures, 4 ms of a
 * 17 ms frame in the battle camera at DPR 2) is saved. The trees' sway in the wind is not followed: their shadows hold
 * still while the camera does.
 */
import * as THREE from 'three/webgpu';
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';

/** Changes to the casters' shapes made in their shaders, not in their places (the woods' scorch map), counted. */
let shapeChanges = 0;

/** A caster's shape has changed in its shader (the woods scorched): the maps are drawn again next frame. */
export function markShadowsChanged(): void {
  shapeChanges++;
}

/** How often the casters are listed again (new models, removed ones), frames. */
const RELIST_EVERY = 15;

/** The places of an instanced mesh's instances, summed (many builders mark their instances changed every frame, moved
 * or not: the version alone would never hold still). Read again only when the version has moved. */
const instancesKeys = new WeakMap<THREE.InstancedMesh, { version: number; key: number }>();
function instancesKey(inst: THREE.InstancedMesh): number {
  const seen = instancesKeys.get(inst), version = inst.instanceMatrix.version;
  if (seen?.version === version) return seen.key;
  const a = inst.instanceMatrix.array;
  let key = inst.count;
  for (let i = 0, k = 0; i < inst.count; i++, k += 16) key += (i % 97 + 1) * (a[k + 12]! * 1.3 + a[k + 13]! * 1.7 + a[k + 14]! * 1.9 + a[k]! + a[k + 5]! + a[k + 10]!);
  instancesKeys.set(inst, { version, key });
  return key;
}

/** A number that changes when anything a shadow depends on changes: the casters' places, instances, bones, visibility. */
function castersKey(casters: readonly THREE.Mesh[]): number {
  let key = casters.length + shapeChanges * 7919;
  for (let i = 0; i < casters.length; i++) {
    const o = casters[i]!, e = o.matrixWorld.elements;
    key = key * 31 + e[12]! * 1.3 + e[13]! * 1.7 + e[14]! * 1.9 + e[0]! + e[5]! + e[10]! + (o.visible ? 1 : 0) + (o.castShadow ? 2 : 0);
    const inst = o as THREE.InstancedMesh;
    if (inst.isInstancedMesh) key += instancesKey(inst);
    const bones = (o as THREE.SkinnedMesh).skeleton?.boneMatrices;
    if (bones) for (let b = 12; b < bones.length; b += 16) key += bones[b]! + bones[b + 1]! * 1.1 + bones[b + 2]! * 1.2;
    key %= 1e12;
  }
  return key;
}

/** Watches `scene`'s shadow casters, `camera` and `sun` (its place and its target's; the shelf's lamp, a spotlight, too): isStill(settings) once a frame,
 * before it is drawn, with the graphics settings held (a new object whenever one changes: the casters listed again, the
 * maps drawn again). */
export function createShadowWatch(scene: THREE.Scene, camera: THREE.Camera, sun: THREE.Light & { target: THREE.Object3D }): { isStill(settings: object): boolean } {
  let casters: THREE.Mesh[] = [], frame = 0, lastKey = NaN, lastSettings: object | null = null;
  const last = new THREE.Matrix4(), lastProjection = new THREE.Matrix4(), lastSun = new THREE.Matrix4(), lastTarget = new THREE.Matrix4();
  const relist = () => {
    casters = [];
    scene.traverseVisible(o => { if ((o as THREE.Mesh).isMesh && o.castShadow) casters.push(o as THREE.Mesh); });
  };
  return {
    isStill(settings) {
      const isSame = settings === lastSettings;
      lastSettings = settings;
      if (frame++ % RELIST_EVERY === 0 || !isSame) relist();
      camera.updateMatrixWorld();
      sun.updateMatrixWorld();
      sun.target.updateMatrixWorld();
      const key = castersKey(casters);
      const isSunStill = lastSun.equals(sun.matrixWorld) && lastTarget.equals(sun.target.matrixWorld);
      // (The camera only for cascades, which follow it: a plain map (the sun's on a battle without woods, the shelf's
      // lamp) is drawn through its light's own camera, the same picture wherever the view stands. An explosion's shake
      // moved the view every frame of a strike, and each drew the sun's map again: some 30 % of a mass collapse's
      // frames on geisa-south, the RTX 3070 laptop, 2026-12-14.)
      const isViewStill = !((sun as { shadow?: { shadowNode?: unknown } }).shadow?.shadowNode instanceof CSMShadowNode) || (last.equals(camera.matrixWorld) && lastProjection.equals(camera.projectionMatrix));
      const isStill = isSame && isSunStill && key === lastKey && isViewStill;
      lastSun.copy(sun.matrixWorld);
      lastTarget.copy(sun.target.matrixWorld);
      lastKey = key;
      last.copy(camera.matrixWorld);
      lastProjection.copy(camera.projectionMatrix);
      return isStill;
    },
  };
}
