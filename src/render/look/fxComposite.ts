/**
 * The half-size explosions laid over the scene's picture (in the strike video game; halfFx.ts): each full-size pixel
 * takes the four half-size texels round it, weighted as a bilinear filter would and by how near each texel's scene depth
 * (the full-size pixel under its centre, as the blasts read it) is to the pixel's own, so a fireball behind a roof or a
 * wood keeps a sharp edge there instead of a blurred, stepped one; where none is near, the nearest in depth.
 *
 * The blasts' colour is premultiplied (gpuFx.ts): laid over the scene as `scene × (1 − coverage) + colour`, as their
 * blending did when they were drawn in the scene's own pass.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { float, ivec2, perspectiveDepthToViewZ, screenUV, textureLoad, textureSize, uniform, vec2, vec4 } from 'three/tsl';
import { fxDepthPixel } from '../units/blast/halfFx';

/** How sharply a texel is passed over for its depth: the relative depth difference squared, times this (a texel 1 %
 * off weighs half as much; 5 % off, a twenty-sixth). */
const DEPTH_SHARP = 1e4;

/** The camera's near and far, m, for the depths' distances (set each frame: `syncCamera`). */
const near = uniform(0.1), far = uniform(1000);

/** The camera's near and far planes given to the composite. */
export function syncCamera(camera: THREE.PerspectiveCamera): void {
  near.value = camera.near;
  far.value = camera.far;
}

/** The half-size layers `fx` (the blasts' colour, or their glow: premultiplied, coverage in alpha) brought up to the
 * full-size pixel at `screenUV`, through the scene's depth `depth` (the texture the blasts were hidden by). */
export function upsampled(fx: THREE.TextureNode, depth: THREE.TextureNode): THREE.Node<'vec4'> {
  const halfSize = vec2(textureSize(fx) as unknown as THREE.Node<'ivec2'>), fullSize = vec2(textureSize(depth) as unknown as THREE.Node<'ivec2'>);
  const own = distance(textureLoad(depth, ivec2(screenUV.mul(fullSize))).x);
  // (The texel below and left of the pixel's place among the half-size texels' centres, and how far past it.)
  const at = screenUV.mul(halfSize).sub(0.5), base = at.floor(), f = at.sub(base);
  let sum: THREE.Node<'vec4'> = vec4(0), weight: THREE.Node<'float'> = float(0);
  for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
    const t = base.add(vec2(dx, dy)).clamp(vec2(0), halfSize.sub(1)) as THREE.Node<'vec2'>;
    const bilinear = (dx ? f.x : f.x.oneMinus()).mul(dy ? f.y : f.y.oneMinus());
    const off = distance(textureLoad(depth, fxDepthPixel(t)).x).sub(own).abs().div(own.max(0.1));
    // (A texel near in depth weighs as the filter would; a far one next to nothing, but never quite nothing, so the
    // nearest in depth wins where none is near.)
    const w = bilinear.add(1e-3).div(off.mul(off).mul(DEPTH_SHARP).add(1)).add(float(1e-6).div(off.add(1e-4)));
    sum = sum.add(textureLoad(fx, ivec2(t)).mul(w)) as THREE.Node<'vec4'>;
    weight = weight.add(w) as THREE.Node<'float'>;
  }
  return sum.div(weight) as unknown as THREE.Node<'vec4'>;
}

/** The distance of depth-buffer value `d`, m. */
function distance(d: THREE.Node<'float'>): THREE.Node<'float'> {
  return perspectiveDepthToViewZ(d, near, far).negate() as unknown as THREE.Node<'float'>;
}

/** `scene` with `fx` (premultiplied, coverage in alpha) laid over it. */
export function laidOver(scene: THREE.Node<'vec4'>, fx: THREE.Node<'vec4'>): THREE.Node<'vec4'> {
  return vec4(scene.rgb.mul(fx.a.oneMinus()).add(fx.rgb), scene.a) as unknown as THREE.Node<'vec4'>;
}
