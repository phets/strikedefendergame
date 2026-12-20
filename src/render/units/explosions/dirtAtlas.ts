/**
 * The dirt atlas of the video game's explosions (the owner, 2026-12-14: "the puffs of dirt are too obviously
 * repetitions of the same sprite"): DIRT.n clumpy, irregular shapes of earth thrown up, drawn once at load by code (no
 * file), each puff of a blast's skirt and landing puffs picking one (blastLayers.ts). Four kinds, two of each: a
 * lumpy cloud, a spray thrown along the card's +x (stretched along a blast's throw), a heap with clods broken off it,
 * and a torn sheet. Deterministic: the same texels every load.
 *
 * Channels: R, G the shape's slope (its normal's x and y, 0.5 flat), lit by the sun in the shader; B its thickness and
 * grain (where it thins out first as it settles); A its coverage, soft at the edge, nothing within a cell's rim (so
 * the mipmaps do not bleed one cell into the next).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { float, texture, vec2 } from 'three/tsl';
import { DIRT, dirtAtlasPixels } from './dirtPixels';

export { DIRT };

type N<T extends string = 'float'> = THREE.Node<T>;

/** The atlas as a texture, mipmapped, from its texels (`pixels`, drawn in a load worker by blasts.ts; here where none
 * are given: dirtPixels.ts, ~0.2 s of noise). */
export function dirtAtlas(pixels: Uint8Array = dirtAtlasPixels()): THREE.DataTexture {
  const t = new THREE.DataTexture(pixels, DIRT.cell * DIRT.cols, DIRT.cell * DIRT.rows, THREE.RGBAFormat);
  t.colorSpace = THREE.NoColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** The atlas cell of shape `variant` (a whole number, as it comes through a varying: perhaps a hair off it), as
 * dirtTexel picks it: the nearest whole number's. */
export function dirtCell(variant: number): { column: number; row: number } {
  const k = Math.floor(variant + 0.5);
  return { column: k % DIRT.cols, row: Math.floor(k / DIRT.cols) };
}

/** Shape `variant` (0 … DIRT.n − 1) of the atlas `tex` at the quad's point `q` (−1 … 1, y up). */
export const dirtTexel = (tex: THREE.Texture, q: N<'vec2'>, variant: N): N<'vec4'> => {
  // (Rounded to the nearest whole number first, as dirtCell: the shape's number comes through a perspective-correct
  // varying, which is not exact: 4 came through as 3.9999998 on some frames and not others, read as row 0 and column
  // 3.9999998, past the atlas's right edge, so the puff drew the clamped edge's streaks instead of its clump: a whole
  // clump blinking out and back from frame to frame, the owner's flicker of 2026-12-15.)
  const k = variant.add(0.5).floor(), column = k.mod(DIRT.cols), row = k.div(DIRT.cols).floor();
  const uv = vec2(column.add(q.x.mul(0.5).add(0.5)).div(DIRT.cols), row.add(float(0.5).sub(q.y.mul(0.5))).div(DIRT.rows));
  return texture(tex, uv) as unknown as N<'vec4'>;
};
