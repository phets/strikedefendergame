/**
 * What stands on the banks mirrored in the water (a video game; waterLook.ts), for the day's post chain (postChain.ts).
 *
 * @module
 */

import type * as THREE from 'three/webgpu';
import { convertToTexture, float, type pass, screenUV, smoothstep, vec4 } from 'three/tsl';
import { ssr } from 'three/addons/tsl/display/SSRNode.js';

/** The scene pass's picture with what stands on the banks mirrored in the water (the full chain's rungs only, the plain
 * chain has none): three's screen-space reflections at half size over the pass's water mask, laid over the water's own
 * sky by the reflections' strength. */
export function mirrored(scenePass: ReturnType<typeof pass>, camera: THREE.Camera): { color: THREE.Node<'vec4'>; parts: readonly unknown[] } {
  const color = scenePass.getTextureNode('output'), mask = scenePass.getTextureNode('water').r;
  const node = ssr(color, scenePass.getTextureNode('depth'), scenePass.getTextureNode('normal') as unknown as THREE.Node<'vec3'>, { metalnessNode: mask, roughnessNode: float(0.02), camera });
  node.resolutionScale = 0.5;
  node.maxDistance.value = 80;
  node.thickness.value = 1.5;
  node.quality.value = 0.5;
  const refl = node.getTextureNode().sample(screenUV).rgb, hit = smoothstep(0.0005, 0.01, refl.r.add(refl.g).add(refl.b)).mul(mask);
  // (Made a texture of its own: inlined, TRAA's resolve sampled 17 textures, over the per-stage limit of 16.)
  const mixed = convertToTexture(vec4(color.rgb.mul(float(1).sub(hit.mul(0.45))).add(refl.mul(mask).mul(0.9)), color.a));
  // (Its parts with render targets of their own, freed with the chain.)
  return { color: mixed as unknown as THREE.Node<'vec4'>, parts: [node, mixed] };
}
