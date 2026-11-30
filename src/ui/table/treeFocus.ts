/**
 * The focus on an upgrade tree (a video game's chapter table; the owner, 2026-11-30: "to make them pop out, when the
 * upgrade visuals are being displayed, the background could be blurred"): while a unit's tree is up, everything but the
 * tree and its own unit is blurred, in the table's post chain (tableScreen.ts), before the look's grade. Sharp are the
 * pixels inside the tree's crown's frame or its unit's frame on the screen, and no deeper than the tree: the map, the
 * boards and the other stands behind or beside it go soft and a little darker. A disc blur of 12 taps, each weighed by
 * its depth (26 texture reads a pixel, whether or not a tree is up: no branch), faded in and out with the tree's growth
 * (`amount`).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { convertToTexture, float, mix, perspectiveDepthToViewZ, screenSize, screenUV, smoothstep, uniform, vec2, vec4 } from 'three/tsl';

/** The focus's settings, set each frame by the table: how much of the blur shows (0 to 1), the crown's and the
 * unit's frames on the screen (x0, y0, x1, y1 in the screen's 0 to 1, from its top left), and the farthest view
 * depth kept sharp (m). */
export const FOCUS = {
  amount: uniform(0), crown: uniform(new THREE.Vector4(0, 0, 0, 0)), unit: uniform(new THREE.Vector4(0, 0, 0, 0)), far: uniform(0),
};

/** The blur's radius at full amount (px at 720 p), and the soft edge round a sharp frame (share of the screen). */
const RADIUS_PX = 7, EDGE = 0.025;

/** Whether the screen's point `uv` is inside frame `r` (1), outside it (0), soft over EDGE. */
function inside(r: typeof FOCUS.crown, uv: THREE.Node<'vec2'>): THREE.Node<'float'> {
  const x = smoothstep(r.x.sub(EDGE), r.x, uv.x).mul(float(1).sub(smoothstep(r.z, r.z.add(EDGE), uv.x)));
  const y = smoothstep(r.y.sub(EDGE), r.y, uv.y).mul(float(1).sub(smoothstep(r.w, r.w.add(EDGE), uv.y)));
  return x.mul(y);
}

/** `color` (the table's picture) with everything but the tree up blurred; `depth` the picture's depth texture and
 * `near`, `far` its camera's planes (the pass's); returns the picture and the texture made of it (freed with the chain).
 * Each tap of the blur counts only where the picture is not the tree's (outside its frames, or deeper): a background
 * pixel beside a tag never takes the tag's colours (a halo, which doubled the tags' edges). */
export function focusBlur(color: THREE.Node<'vec3'>, depth: THREE.TextureNode, near: THREE.Node<'float'>, far: THREE.Node<'float'>): { node: THREE.Node<'vec3'>; texture: { dispose(): void } } {
  const tex = convertToTexture(vec4(color, 1)), px = vec2(1, 1).div(screenSize).mul(screenSize.y.div(720));
  const deepAt = (uv: THREE.Node<'vec2'>) => perspectiveDepthToViewZ(depth.sample(uv).r, near, far).negate();
  /** How much the picture at `uv` is the tree's (1) or the rest's (0). */
  const treeAt = (uv: THREE.Node<'vec2'>) => inside(FOCUS.crown, uv).max(inside(FOCUS.unit, uv)).mul(float(1).sub(smoothstep(FOCUS.far, FOCUS.far.add(0.08), deepAt(uv))));
  const blurred = FOCUS.amount.mul(float(1).sub(treeAt(screenUV)));
  const r = blurred.mul(RADIUS_PX), centre = tex.sample(screenUV).rgb;
  let sum: THREE.Node<'vec3'> = centre, weight: THREE.Node<'float'> = float(1);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2, d = k % 2 ? 1 : 0.5, uv = screenUV.add(px.mul(vec2(Math.cos(a) * d, Math.sin(a) * d)).mul(r));
    const w = float(1).sub(treeAt(uv));
    sum = sum.add(tex.sample(uv).rgb.mul(w)); weight = weight.add(w);
  }
  // (A little darker too, the tree the brightest thing on the table.)
  const soft = mix(centre, sum.div(weight), smoothstep(0, 0.35, blurred)).mul(float(1).sub(blurred.mul(0.28)));
  return { node: soft, texture: tex as unknown as { dispose(): void } };
}
