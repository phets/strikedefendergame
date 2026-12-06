/**
 * The field proof's light and post chain (a video game: the look pages' early steps, `sun` without `day`: step 3 and the
 * field proof): a sun about 30° high from the south-west, so the fields' rows rake and catch it, and ambient occlusion
 * multiplied in. The game draws with the day's light (daylight.ts, postChain.ts).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { mrt, normalView, output, pass } from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';

/** The field proof's light on `scene` round `mid`: the sun with shadows over `ground`, less fill, so the sun's side and
 * the shade's side differ. */
export function lightBySun(renderer: THREE.WebGPURenderer, scene: THREE.Scene, sun: THREE.DirectionalLight, ground: THREE.Mesh, mid: { x: number; y: number }): void {
  const el = (30 * Math.PI) / 180, az = (225 * Math.PI) / 180;
  sun.position.set(mid.x + Math.sin(az) * Math.cos(el) * 5000, 300 + Math.sin(el) * 5000, -(mid.y + Math.cos(az) * Math.cos(el) * 5000));
  sun.target.position.set(mid.x, 300, -mid.y);
  scene.add(sun.target);
  sun.intensity = 4;
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -1600, right: 1600, top: 1600, bottom: -1600, near: 100, far: 12000 });
  sun.shadow.bias = -0.0005;
  ground.castShadow = ground.receiveShadow = true;
  renderer.shadowMap.enabled = true;
  renderer.toneMappingExposure = 0.9;
  for (const o of scene.children) if ((o as THREE.HemisphereLight).isHemisphereLight) (o as THREE.HemisphereLight).intensity = 0.7;
}

/** The field proof's post chain: the scene with its normals, ambient occlusion multiplied in, AgX by the renderer. */
export function fieldProofPost(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): { render(): Promise<void> } {
  const scenePass = pass(scene, camera);
  scenePass.setMRT(mrt({ output, normal: normalView }));
  const occlusion = ao(scenePass.getTextureNode('depth'), scenePass.getTextureNode('normal'), camera).getTextureNode().r;
  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputNode = scenePass.getTextureNode('output').mul(occlusion);
  return { render: async () => pipeline.render() };
}
