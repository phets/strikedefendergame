/**
 * The focus on an upgrade tree (a video game's chapter table; the owner, 2026-11-30: "to make them pop out, when the
 * upgrade visuals are being displayed, the background could be blurred"): while a unit's tree is up, everything but the
 * tree and its own unit is blurred, in the table's post chain (tableScreen.ts), before the look's grade. Sharp are the
 * pixels inside the tree's crown's frame or its unit's frame on the screen, and no deeper than the tree: the map, the
 * boards and the other stands behind or beside it go soft and a little darker. A disc blur of 12 taps (13 texture
 * reads a pixel, whether or not a tree is up: no branch), faded in and out with the tree's growth (`amount`).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { convertToTexture, float, mix, screenSize, screenUV, smoothstep, uniform, vec2, vec3, vec4 } from 'three/tsl';

/** The focus's settings, set each frame by the table: how much of the blur shows (0 to 1), the crown's and the
 * unit's frames on the screen (x0, y0, x1, y1 in the screen's 0 to 1, from its top left), and the farthest view
 * depth kept sharp (m). */
export const FOCUS = {
  amount: uniform(0), crown: uniform(new THREE.Vector4(0, 0, 0, 0)), unit: uniform(new THREE.Vector4(0, 0, 0, 0)), far: uniform(0),
};

/** The blur's radius at full amount (px at 720 p), and the soft edge round a sharp frame (share of the screen). */
const RADIUS_PX = 7, EDGE = 0.025;

/** Whether the screen's point is inside frame `r` (1), outside it (0), soft over EDGE. */
function inside(r: typeof FOCUS.crown): THREE.Node<'float'> {
  const x = smoothstep(r.x.sub(EDGE), r.x, screenUV.x).mul(float(1).sub(smoothstep(r.z, r.z.add(EDGE), screenUV.x)));
  const y = smoothstep(r.y.sub(EDGE), r.y, screenUV.y).mul(float(1).sub(smoothstep(r.w, r.w.add(EDGE), screenUV.y)));
  return x.mul(y);
}

/** `color` (the table's picture) with everything but the tree up blurred, `viewZ` the picture's view depth (negative,
 * three's); returns the picture and the texture made of it (freed with the chain). */
export function focusBlur(color: THREE.Node<'vec3'>, viewZ: THREE.Node<'float'>): { node: THREE.Node<'vec3'>; texture: { dispose(): void } } {
  const tex = convertToTexture(vec4(color, 1)), px = vec2(1, 1).div(screenSize).mul(screenSize.y.div(720));
  const near = float(1).sub(smoothstep(FOCUS.far, FOCUS.far.add(0.08), viewZ.negate()));
  const sharp = inside(FOCUS.crown).max(inside(FOCUS.unit)).mul(near), blurred = FOCUS.amount.mul(float(1).sub(sharp));
  const r = blurred.mul(RADIUS_PX);
  let sum: THREE.Node<'vec3'> = vec3(0);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2, d = k % 2 ? 1 : 0.5;
    sum = sum.add(tex.sample(screenUV.add(px.mul(vec2(Math.cos(a) * d, Math.sin(a) * d)).mul(r))).rgb);
  }
  // (A little darker too, the tree the brightest thing on the table.)
  const soft = mix(tex.sample(screenUV).rgb, sum.div(12), smoothstep(0, 0.35, blurred)).mul(float(1).sub(blurred.mul(0.28)));
  return { node: soft, texture: tex as unknown as { dispose(): void } };
}
