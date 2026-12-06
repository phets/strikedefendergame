/**
 * The picture's mood in the day's post chain (a video game; postChain.ts): four numbers into the one pass every rung
 * already makes, so no shader is built again when they change.
 *
 * - **Paused** (0 to 1): the colour drained to 40 %, a tenth darker, the edges darkened by up to 70 % (the orders, drawn
 *   over the canvas, stay bright).
 * - **Hit** (0 to 1): the frame's outer band (its outer 11 %) darkened toward a deep red, a third at most (more and the
 *   map can no longer be read).
 * - **Graded** (0 or 1): the `console` style's world, 0.9 as bright and 0.85 as saturated, so its phosphor marks read.
 * - **Dip** (0 to 1): an explosion's flash (booms.ts), the picture down to 0.8 for a moment, so the flash reads as
 *   blinding.
 *
 * @module
 */

import type * as THREE from 'three/webgpu';
import { float, saturation, screenUV, smoothstep, uniform, vec2, vec3, vec4 } from 'three/tsl';

/** The mood's numbers and the nodes that lay it on a picture. */
interface PostMood {
  /** The mood's four numbers (see the module comment), set between frames. */
  readonly paused: THREE.UniformNode<'float', number>; readonly hit: THREE.UniformNode<'float', number>; readonly graded: THREE.UniformNode<'float', number>; readonly dip: THREE.UniformNode<'float', number>;
  /** How much the mood darkens a pixel (linear light): the pause's tenth and its edges, the console style's tenth, a
   * flash's dip and the hit's band; its drain of colour and the hit's red left out (the marks keep theirs). */
  shade(): THREE.Node<'float'>;
  /** Picture `c` with the mood laid on: drained, dipped, its edges shut, the hit's red band. */
  apply(c: THREE.Node<'vec4'> | THREE.Node<'vec3'>): THREE.Node<'vec4'>;
}

/** The mood's uniforms and nodes, made once a chain. */
export function createPostMood(): PostMood {
  const paused = uniform(0), hit = uniform(0), graded = uniform(0), dip = uniform(0);
  /** The pause's darkened edges (0 in the middle, 1 at the frame's corners) and the hit's band (its outer 11 %). */
  const pauseEdge = smoothstep(0.18, 0.7, screenUV.sub(0.5).mul(vec2(1.25, 1)).length());
  const hitBand = () => { const near = screenUV.x.min(float(1).sub(screenUV.x)).min(screenUV.y).min(float(1).sub(screenUV.y)); return float(1).sub(smoothstep(0, 0.11, near)).mul(hit); };
  const shade = () => float(1).sub(paused.mul(0.1)).sub(graded.mul(0.1)).mul(float(1).sub(dip.mul(0.2))).mul(float(1).sub(pauseEdge.mul(paused.mul(0.7)))).mul(float(1).sub(hitBand().mul(0.3)));
  const apply = (c: THREE.Node<'vec4'> | THREE.Node<'vec3'>) => {
    const edge = pauseEdge;
    const drained = saturation((c as THREE.Node<'vec4'>).rgb, float(1).sub(paused.mul(0.6)).sub(graded.mul(0.15))).mul(float(1).sub(paused.mul(0.1)).sub(graded.mul(0.1)));
    const dipped = drained.mul(float(1).sub(dip.mul(0.2)));
    const shut = dipped.mul(float(1).sub(edge.mul(paused.mul(0.7))));
    // (The hit darkens the band and lays a pure red in it: a red wash, mixed or multiplied, came out orange and brown
    // through AgX.)
    const band = hitBand();
    return vec4(shut.mul(float(1).sub(band.mul(0.3))).add(vec3(0.06, 0, 0).mul(band)), 1) as unknown as THREE.Node<'vec4'>;
  };
  return { paused, hit, graded, dip, shade, apply };
}
