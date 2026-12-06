/**
 * The light of a sunny summer's day over the battle's world (a video game; sunny, saturated, high in contrast), from
 * three r186's WebGPU pieces:
 *
 * - a physical sky (SkyMesh: Rayleigh and Mie scattering) with the sun where the light is (sun.ts);
 * - the sun low from the south-south-west, warm, with shadows (in cascades in the battle: `cascadeShadows`); a blue fill
 *   from the sky and a warm one from the ground;
 * - the haze (depthHaze.ts); the post chain (postChain.ts).
 *
 * The cloud shadows drifting over the ground are the ground material's (patchGround.ts `cloudShadows`).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import { GRADE } from '../core/grade';
import { tuned } from '../core/flags';
import { sunDirection } from '../core/sun';
import { valleyHaze } from './depthHaze';

/** The day's light set on `scene` round `focus` (three's axes): the sky, the sun with its shadows over `ground`, the
 * fills and the haze. */
export function lightTheDay(renderer: THREE.WebGPURenderer, scene: THREE.Scene, sun: THREE.DirectionalLight, ground: THREE.Mesh, focus: THREE.Vector3): void {
  const dir = sunDirection();
  const sky = new SkyMesh();
  sky.scale.setScalar(60000);
  sky.turbidity.value = 2.6;
  sky.rayleigh.value = 1.1;
  sky.mieCoefficient.value = 0.004;
  sky.mieDirectionalG.value = 0.82;
  sky.sunPosition.value.copy(dir);
  scene.add(sky);
  scene.background = null;
  // (Warm, as a low sun is: the study's D.)
  sun.color.set(0xffd9a8);
  sun.intensity = tuned('sun', 5.2);
  sun.position.copy(focus).addScaledVector(dir, 6000);
  sun.target.position.copy(focus);
  scene.add(sun.target);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -1600, right: 1600, top: 1600, bottom: -1600, near: 100, far: 14000 });
  sun.shadow.bias = -0.0005;
  ground.castShadow = ground.receiveShadow = true;
  renderer.shadowMap.enabled = true;
  for (const o of scene.children) {
    const h = o as THREE.HemisphereLight;
    if (h.isHemisphereLight) { h.color.set(0x9ec4f0); h.groundColor.set(0x6b5a3e); h.intensity = tuned('fill', 0.85); }
  }
  // Distance haze from 3 km, and the valley's thin height fog (depthHaze.ts).
  valleyHaze(scene);
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = GRADE.exposure;
}

/** The sun's shadows on or off without its shadow node made again (the graphics panel turns them live): the light keeps
 * casting, so every material keeps the pipeline it has, and off, its shadow and each cascade's (cascadeShadows) show
 * nothing and draw no map (autoUpdate off). (Turning `castShadow` off disposed three's shadow node, whose next update
 * read its freed map, "reading 'depthTexture'", and every shadowed material compiled again: the page held 20 s and
 * more, Rendering measured, 2026-12-04.) While `isStill` (shadowWatch.ts: nothing moved since the last frame), on, the
 * maps of the last frame stand: not drawn again. */
export function setSunShadows(sun: THREE.DirectionalLight, on: boolean, isStill = false): void {
  const cascades = ((sun.shadow as unknown as { shadowNode?: { lights?: THREE.DirectionalLight[] } }).shadowNode?.lights ?? []).map(l => l.shadow);
  for (const sh of [sun.shadow, ...cascades]) {
    const isDrawn = on && !isStill;
    if (sh.intensity === (on ? 1 : 0) && sh.autoUpdate === isDrawn) continue;
    // (Turned on, drawn at once; still, kept as it is.)
    if (on && sh.intensity === 0) sh.needsUpdate = true;
    sh.intensity = on ? 1 : 0;
    sh.autoUpdate = isDrawn;
  }
}

/** The battle's fill (cascadeShadows): the sky's colour, the ground's bounce and their strength (the aircraft's close-up
 * page lights its model with the same, look/aircraft.html). */
export const FILL = { sky: 0xb4cce6, ground: 0xa58458, strength: 1.15 } as const;

/** The sun's shadows in cascades (from step 5, for the trees): four, split between near and far, out to 4 km, so a
 * tree's shadow is sharp at treetop and the patch's still fall from 1,500 m. And more of the sky's fill in `scene`: the
 * first pictures' shade under the woods was blue-black, darker than a sunny day's shade (about a quarter of the sun's
 * side, not a sixth). */
export function cascadeShadows(scene: THREE.Scene, sun: THREE.DirectionalLight): void {
  for (const o of scene.children) {
    const h = o as THREE.HemisphereLight;
    // (Its ground half warm and brighter: the sunlit ground's bounce, so a wall in shade is warm, not grey.)
    if (h.isHemisphereLight) { h.color.set(FILL.sky); h.groundColor.set(FILL.ground); h.intensity = tuned('fill', FILL.strength); }
  }
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { near: 1, far: 12000 });
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.3;
  const csm = new CSMShadowNode(sun, { cascades: 4, maxFar: 4000, mode: 'practical', lightMargin: 800 });
  csm.fade = true;
  sun.shadow.shadowNode = csm;
}
