/**
 * The look trial's step 4: the light of a sunny summer's day over the patch, to the mood of the owner's references
 * (sunny, saturated, high in contrast). Three r186's WebGPU pieces, set for this place:
 *
 * - a physical sky (SkyMesh: Rayleigh and Mie scattering) with the sun where the light is;
 * - the sun about 38° high from the south-south-west (late morning), warm, with shadows over the patch; a blue fill
 *   from the sky and a warm one from the ground;
 * - haze: distance haze in the sky's colour, and a thin height fog lying in the Ulster's valley (TSL's height fog
 *   squares density × height below its top × view depth, so its density is of the order of 1e-5);
 * - the post chain: GTAO (ambient occlusion), a grade (more saturation and contrast), AgX, TRAA (temporal
 *   antialiasing: the fields' rows and the edges' fine lines without shimmer).
 *
 * The cloud shadows drifting over the ground are the ground material's (patchGround.ts `cloudShadows`).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { exponentialHeightFogFactor, float, fog, mrt, mx_noise_float, normalView, output, pass, positionWorld, rangeFogFactor, saturation, smoothstep, vec3, velocity } from 'three/tsl';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';

/** The grade's saturation (1.25 in step 4; the lead on step 6: "rich but natural", not acid meadows and orange
 * roofs). */
const SATURATION = 1.08;
/** The sun: its height above the horizon and its bearing (from north, clockwise), degrees. */
export const SUN = { el: 38, az: 200 } as const;
/** The haze's colour near the horizon (the sky's own there, a little greyed). */
const HAZE = new THREE.Color(0xc9d8e6);
/** The valley floor round Geisa (m above sea level) and how far above it the height fog reaches. */
const VALLEY = 285, FOG_TOP = 330;

/** A setting from the page's URL for the look pages' tests (?sunEl=30&fill=0.7...), else `fallback`. */
function tuned(name: string, fallback: number): number {
  const v = Number(new URLSearchParams(globalThis.location?.search ?? '').get(name));
  return Number.isFinite(v) && v !== 0 ? v : fallback;
}

/** The sun's direction (towards it) in three's axes. */
export function sunDirection(): THREE.Vector3 {
  const el = (tuned('sunEl', SUN.el) * Math.PI) / 180, az = (tuned('sunAz', SUN.az) * Math.PI) / 180;
  // Bearing from north clockwise: east is +x, north is −z in three.
  return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
}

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
  sun.color.set(0xfff0dc);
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
  // Distance haze from 3 km, and the valley's thin height fog.
  type F = THREE.Node<'float'>;
  const far = rangeFogFactor(float(3000), float(16000)) as unknown as F, low = exponentialHeightFogFactor(float(0.000006), float(FOG_TOP)) as unknown as F;
  scene.fog = null;
  scene.fogNode = fog(vec3(HAZE.r, HAZE.g, HAZE.b), far.max(low.mul(0.35)));
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.15;
  void VALLEY;
}

/** The game's look view (lookView.ts): the day's haze thickened outside the dressed patch `box` (the area's frame), so
 * the patch fades into it within some hundreds of metres of its edge and the edge never reads against the plain
 * backdrop (the lead and the Architect on the first look build: at a shallow angle the edge showed). It starts a little
 * inside the box, so no line marks where the patch ends. */
export function islandHaze(scene: THREE.Scene, box: { x0: number; y0: number; size: number }): void {
  type F = THREE.Node<'float'>;
  const far = rangeFogFactor(float(3000), float(16000)) as unknown as F, low = exponentialHeightFogFactor(float(0.000006), float(FOG_TOP)) as unknown as F;
  // How far outside the box a point is, m, negative inside it (the area's frame: x east, y north = −z).
  const north = positionWorld.z.negate();
  const dx = float(box.x0).sub(positionWorld.x).max(positionWorld.x.sub(box.x0 + box.size));
  const dy = float(box.y0).sub(north).max(north.sub(box.y0 + box.size));
  // Its start wanders (some ISLAND.wander m either way over a few hundred metres), so no straight line marks it.
  const wander = mx_noise_float(vec3(positionWorld.x.div(320), north.div(320), 5)).mul(ISLAND.wander);
  const outside = smoothstep(float(-ISLAND.inside), float(ISLAND.gone), dx.max(dy).add(wander)).mul(ISLAND.most);
  scene.fogNode = fog(vec3(HAZE.r, HAZE.g, HAZE.b), far.max(low.mul(0.35)).max(outside));
}

/** The island haze: it begins this far inside the patch's edge, m, is full this far outside it, its most, and how far
 * its start wanders. */
const ISLAND = { inside: 220, gone: 330, most: 0.94, wander: 110 } as const;

/** The sun's shadows in cascades (from step 5, for the trees): four, split between near and far, out to 4 km, so a
 * tree's shadow is sharp at treetop and the patch's still fall from 1,500 m. And more of the sky's fill in `scene`: the
 * first pictures' shade under the woods was blue-black, darker than a sunny day's shade (about a quarter of the sun's
 * side, not a sixth). */
export function cascadeShadows(scene: THREE.Scene, sun: THREE.DirectionalLight): void {
  for (const o of scene.children) {
    const h = o as THREE.HemisphereLight;
    if (h.isHemisphereLight) { h.color.set(0xb4cce6); h.intensity = tuned('fill', 1.25); }
  }
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { near: 1, far: 12000 });
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.3;
  const csm = new CSMShadowNode(sun, { cascades: 4, maxFar: 4000, mode: 'practical', lightMargin: 800 });
  csm.fade = true;
  sun.shadow.shadowNode = csm;
}

/** The day's post chain: the scene with its normals and motion, GTAO, the grade (saturation, contrast round mid-grey),
 * TRAA; AgX by the renderer at the end. */
export function dayPost(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): { render(): Promise<void> } {
  const scenePass = pass(scene, camera);
  scenePass.setMRT(mrt({ output, normal: normalView, velocity }));
  const color = scenePass.getTextureNode('output'), depth = scenePass.getTextureNode('depth');
  const occlusion = ao(depth, scenePass.getTextureNode('normal'), camera).getTextureNode().r;
  // GTAO at 60 % (step 5: at 85 % it laid a broad dark band over the ground beside a wood's 27 m wall, darker than
  // its shadow). ?noao: the chain without GTAO (a test switch for the look pages).
  const lit = tuned('noao', 0) ? color.rgb : color.rgb.mul(occlusion.mul(0.6).add(0.4));
  // The grade: richer colour, and contrast round mid-grey (0.18 linear).
  // The contrast is a power round mid-grey, so it steepens the middle without crushing the shade to black (a straight
  // line round 0.18 took 0.05 to 0.02: step 5's black shade under the woods).
  const graded = saturation(lit, float(tuned('sat', SATURATION))).max(1e-4).div(0.18).pow(vec3(1.12)).mul(0.18);
  const pipeline = new THREE.RenderPipeline(renderer);
  // ?notraa: the chain without TRAA (a test switch for the look pages).
  pipeline.outputNode = tuned('notraa', 0) || new URLSearchParams(globalThis.location?.search ?? '').has('notraa') ? graded : traa(graded, depth, scenePass.getTextureNode('velocity'), camera);
  return { render: async () => pipeline.render() };
}
