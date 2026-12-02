/**
 * The canopy hull (the full-area stress measure after step 4b): beyond the trees' stand-ins (forest.ts BANDS.standIn),
 * the woods drawn as what they are from kilometres away, a dark, uneven roof over the ground. The area's 30 m grid
 * lifted CANOPY m where its cells are forest, cut away where they are not, faded in (dithered) past the stand-ins'
 * reach, so near the camera only the trees themselves stand.
 *
 * @module
 */

import { drain, vertexNormalsInPieces, type Pieces } from '../look/paced';
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, float, fract, mx_noise_float, positionWorld, screenCoordinate, sin, smoothstep, vec3 } from 'three/tsl';
import { BATTLE_LOOK, paintTree } from '../look/battleLook';
import type { Box, LandGrid } from './areaForest';
import { slopeShadeAt } from './slopeShade';
import { charred, scorchAt } from './scorch';

/** The canopy's height over the ground, m, and the forest class (area.ts LAND). */
const CANOPY = 22, FOREST = 2;

/** The hull over `box` of grid `g`, `sink` m below its heights (as the backdrop), faded in from `from` m (a uniform:
 * the stand-ins' reach, which grows with the camera's height). */
export function canopyHull(g: LandGrid, box: Box, sink: number, from: THREE.UniformNode<'float', number>): THREE.Mesh {
  return drain(canopyHullInPieces(g, box, sink, from));
}

/** `canopyHull` in pieces (src/render/look/paced.ts): a yield every few rows and through its normals. The same hull. */
export function* canopyHullInPieces(g: LandGrid, box: Box, sink: number, from: THREE.UniformNode<'float', number>): Pieces<THREE.Mesh> {
  const i0 = Math.max(0, Math.floor((box.x0 - g.x0) / g.step)), i1 = Math.min(g.nx - 1, Math.ceil((box.x0 + box.w - g.x0) / g.step));
  const j0 = Math.max(0, Math.floor((box.y0 - g.y0) / g.step)), j1 = Math.min(g.ny - 1, Math.ceil((box.y0 + box.h - g.y0) / g.step));
  const w = i1 - i0 + 1, h = j1 - j0 + 1, pos = new Float32Array(w * h * 3), share = new Float32Array(w * h), idx: number[] = [];
  const isForest = (i: number, j: number) => (i >= 0 && j >= 0 && i < g.nx && j < g.ny && g.classes[j * g.nx + i] === FOREST ? 1 : 0);
  for (let j = 0; j < h; j++, j % 8 === 0 ? yield : 0) for (let i = 0; i < w; i++) {
    const gi = i0 + i, gj = j0 + j, v = j * w + i;
    // A corner's forest share: of the four cells round it.
    share[v] = (isForest(gi, gj) + isForest(gi - 1, gj) + isForest(gi, gj - 1) + isForest(gi - 1, gj - 1)) / 4;
    pos.set([g.x0 + gi * g.step, g.heights[gj * g.nx + gi]! - sink + CANOPY * share[v]!, -(g.y0 + gj * g.step)], 3 * v);
    // Every cell touching a wood (its corners' shares cut at a half in the shader: a wood's outline runs smoothly between
    // the cells' corners, not round their squares).
    if (i < w - 1 && j < h - 1 && (isForest(gi, gj) || isForest(gi - 1, gj) || isForest(gi + 1, gj) || isForest(gi, gj - 1) || isForest(gi, gj + 1))) idx.push(v, v + 1, v + w, v + 1, v + w + 1, v + w);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('forest', new THREE.BufferAttribute(share, 1));
  geo.setIndex(idx);
  yield;
  yield* vertexNormalsInPieces(geo, a => new THREE.BufferAttribute(a, 3));
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0, alphaTest: 0.5 });
  const east = positionWorld.x, north = positionWorld.z.negate();
  // Crowns at a few metres and stands at a few hundred, spruce darker than beech.
  const crowns = mx_noise_float(vec3(east.div(7), north.div(7), 3)).mul(0.25).add(1);
  const stands = mx_noise_float(vec3(east.div(260), north.div(260), 1)).mul(0.5).add(0.5);
  // (Lit by the slope it stands on: slopeShade.ts.)
  // (Charred near a blast in the woods: scorch.ts.)
  mat.colorNode = charred((BATTLE_LOOK === 'painted' ? paintTree(vec3(0.035, 0.07, 0.028).mul(crowns).mul(stands.mul(0.5).add(0.75))) : vec3(0.035, 0.07, 0.028).mul(crowns).mul(stands.mul(0.5).add(0.75))).mul(slopeShadeAt(east, north)), scorchAt(east, north));
  // Faded in past `from` (dithered), and only where the cell is wood.
  const d = cameraPosition.sub(positionWorld).length();
  const dither = fract(sin(screenCoordinate.x.mul(12.9898).add(screenCoordinate.y.mul(78.233))).mul(43758.5453));
  // (A wide fade, wandering with the ground: a narrow one drew a straight, dithered band across a wood where the
  // stand-ins give way, seen from the table's height and in the dive.)
  const wander = mx_noise_float(vec3(east.div(90), north.div(90), 17)).mul(0.12);
  mat.opacityNode = smoothstep(from.mul(float(0.92).add(wander)), from.mul(float(1.3).add(wander)), d).sub(dither.mul(0.98)).add(0.5).mul(smoothstep(float(0.45), float(0.55), attribute<'float'>('forest', 'float').add(mx_noise_float(vec3(east.div(45), north.div(45), 9)).mul(0.22))));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}
