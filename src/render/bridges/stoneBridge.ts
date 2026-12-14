/**
 * An old town's stone bridge (in the strike video game; bridgeKit.ts `stone`; the art director on #682, 2026-12-14:
 * "red Main sandstone, darker and duller brown-red with block variation, with one or two low segmental arches over the
 * water instead of a box girder ... a coping line, and step the wing walls down into the bank"). Its body is one
 * piece: the bridge's elevation, from its footings under the bed up to the road, with one or two low segmental arches
 * cut through it over the water (a pier between two), pushed through its whole width, so the arches' vaults are the
 * holes' own faces; cutwaters on the pier, and wing walls stepping down into the bank at each corner. The stone is
 * coursed by the world's position (no texture): blocks 1.15 by 0.48 m, each its own shade of the red-brown, mortar
 * joints a shade darker.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { abs, attribute, float, floor, fract, mix, mx_cell_noise_float, mx_noise_float, normalWorld, positionWorld, select, smoothstep, vec2, vec3 } from 'three/tsl';

/** What the body is built over: the deck's length, its half width (kerbs in), m; the deck's line at each end, the water's
 * level and the bed, m (heights from end a's deck line); and the water's two edges along the deck, m from end a. */
export interface StoneSpan { length: number; half: number; za: number; zb: number; level: number; bed: number; shore: readonly [number, number] }

/** How far the arches' springing stands over the water, m; how thick the stone stands over an arch's crown, m; the
 * pier's width, m. */
const SPRING = 0.25, OVER_CROWN = 0.75, PIER = 1.3;

/** The arches over the water: one, or two either side of a pier where the opening is long; each its two ends along the
 * deck (m from end a). */
function archesOf(s: StoneSpan): [number, number][] {
  const x0 = s.shore[0] - 0.4, x1 = s.shore[1] + 0.4;
  if (x1 - x0 < 9) return [[x0, x1]];
  const mid = (x0 + x1) / 2;
  return [[x0, mid - PIER / 2], [mid + PIER / 2, x1]];
}

/** The bridge's elevation (x along from end a, y up from a's deck line): the road's line on top, the footings under
 * the bed, and each arch a hole, straight sides from under the bed to the springing, a segmental arc over. */
function elevation(s: StoneSpan): THREE.Shape {
  const top = (x: number) => (s.zb * x) / s.length - 0.06, foot = s.bed - 1.4, shape = new THREE.Shape();
  shape.moveTo(0, foot).lineTo(s.length, foot).lineTo(s.length, top(s.length)).lineTo(0, top(0)).closePath();
  for (const [a, b] of archesOf(s)) {
    const w = b - a, spring = s.level + SPRING, rise = Math.max(0.5, Math.min(0.32 * w, top((a + b) / 2) - OVER_CROWN - spring));
    // (A segmental arc over chord w with rise r: radius (w²/4 + r²) / 2r, its centre under the crown.)
    const r = (w * w / 4 + rise * rise) / (2 * rise), cx = (a + b) / 2, cy = spring + rise - r, half = Math.asin(w / 2 / r);
    const hole = new THREE.Path();
    hole.moveTo(a, s.bed - 1).lineTo(b, s.bed - 1).lineTo(b, spring);
    for (let k = 1; k <= 16; k++) { const t = Math.PI / 2 - half + (2 * half * k) / 16; hole.lineTo(cx + Math.cos(t) * r, cy + Math.sin(t) * r); }
    hole.lineTo(a, s.bed - 1);
    shape.holes.push(hole);
  }
  return shape;
}

/** A box `size` at `at` (its middle) as plain triangles: positions and normals, pushed onto `pos` and `nor`. */
function pushBox(pos: number[], nor: number[], size: [number, number, number], at: [number, number, number], shape?: (p: THREE.Vector3) => void): void {
  const g = new THREE.BoxGeometry(...size).toNonIndexed(), gp = g.getAttribute('position'), v = new THREE.Vector3();
  for (let i = 0; i < gp.count; i++) { v.fromBufferAttribute(gp, i); shape?.(v); gp.setXYZ(i, v.x + at[0], v.y + at[1], v.z + at[2]); }
  g.computeVertexNormals();
  pos.push(...gp.array);
  nor.push(...g.getAttribute('normal').array);
  g.dispose();
}

/** The stone body of span `s` in the bridge's frame (x along, y up from end a's deck line, z across): the arched
 * elevation pushed through its width, the pier's cutwaters, the stepped wing walls; positions, normals and a shade. */
export function stoneBody(s: StoneSpan): THREE.BufferGeometry {
  const width = 2 * s.half + 0.3;
  const body = new THREE.ExtrudeGeometry(elevation(s), { depth: width, bevelEnabled: false, curveSegments: 1 }).translate(0, 0, -width / 2).toNonIndexed();
  body.computeVertexNormals();
  const pos = [...body.getAttribute('position').array], nor = [...body.getAttribute('normal').array];
  body.dispose();
  const arches = archesOf(s), spring = s.level + SPRING;
  // (The pier's cutwaters: pointed noses up and down stream, to the springing and a little over.)
  if (arches.length === 2) {
    const mid = (arches[0]![1] + arches[1]![0]) / 2, low = s.bed - 1, high = spring + 0.6;
    for (const side of [-1, 1]) pushBox(pos, nor, [PIER, high - low, 1.6], [mid, (low + high) / 2, side * (width / 2 + 0.8)], p => { if (p.z * side > 0) p.x *= 0.05; });
  }
  // (The wing walls: at each corner, two short steps down along the bank, each lower and further out, into its slope.)
  for (const end of [0, 1]) {
    const face = end ? arches.at(-1)![1] + 0.3 : arches[0]![0] - 0.3, deck = (end ? s.zb : s.za) - 0.3;
    for (const side of [-1, 1]) for (let k = 0; k < 2; k++) {
      const top = deck - 0.35 - k * 0.7, low = s.bed - 0.8, z = side * (width / 2 + 0.5 + k * 0.95);
      pushBox(pos, nor, [0.7, top - low, 1.0], [face, (top + low) / 2, z]);
      pushBox(pos, nor, [0.85, 0.12, 1.05], [face, top + 0.06, z]);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(new Array(pos.length).fill(1), 3));
  return out;
}

/** sRGB 0–255 to a linear colour node. */
const srgb = (r: number, g: number, b: number) => vec3((r / 255) ** 2.2, (g / 255) ** 2.2, (b / 255) ** 2.2);

/** Red Main sandstone laid in courses by the world's position: on an upright face the blocks run along the face, on a
 * flat one along x; each block its own shade between a dull brown-red and a deeper red, the joints darker, weathering
 * broad and faint; the vertices' shade (a coping lighter) over it. */
export function sandstone(): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
  const n = normalWorld, isFlat = abs(n.y).greaterThan(0.7);
  // (Along an upright face: the face's own horizontal direction.)
  const along = select(isFlat, positionWorld.x, positionWorld.x.mul(n.z.negate()).add(positionWorld.z.mul(n.x)));
  const up = select(isFlat, positionWorld.z, positionWorld.y);
  const course = 0.48, length = 1.15, row = floor(up.div(course)), u = along.div(length).add(row.mul(0.47)), col = floor(u);
  const shade = mx_cell_noise_float(vec2(col, row.add(31)));
  // (A dull, weathered brown-red: the blocks between a greyed brown and a deeper red-brown, never a brick's red.)
  const block = mix(srgb(92, 66, 56), srgb(112, 70, 58), shade).mul(mx_cell_noise_float(vec2(col.add(7), row)).mul(0.14).add(0.92));
  // (The joints: thin, a shade darker, not a brick's pale mortar grid.)
  const v = fract(up.div(course)), jointU = smoothstep(float(0.012), float(0.03), fract(u).min(fract(u).oneMinus())), jointV = smoothstep(float(0.02), float(0.05), v.min(v.oneMinus()));
  const stain = mx_noise_float(positionWorld.mul(vec3(0.3, 0.8, 0.3))).mul(0.1);
  m.colorNode = mix(srgb(72, 58, 50), block, jointU.mul(jointV).mul(0.6).add(0.4)).mul(stain.add(1)).mul(attribute<'vec3'>('color', 'vec3'));
  return m;
}
