/**
 * The felt tip's ink on the GPU (in the strike video game; the owner, 2026-12-11: "they are drawn with a felt tip pen
 * on an acetate slide and projected. This means they filter light and can only make it darker"). Every projected mark
 * of the battle is ink on the projector's acetate: markNode.ts, frontZones.ts, src/render/units/projectedRing.ts and
 * the shelf's timer (src/ui/shelf/foamBed.ts) lay it with these.
 *
 * - **Subtractive only** (`inkOn`): an ink lets through its colour (`inkOf`, feltGrain.ts inkRgb's rule) and the light
 *   under a mark is multiplied by it, as far as the ink covers: it darkens and tints, never adds light.
 * - **The stroke** (`feltAt`, `strokeDensity`): the grain (feltGrain.ts) read in the ground's metres, along the stroke
 *   and across it: streaks along it, slight breaks, a slow swell, heavier at its rims than in its core.
 * - **Held in place:** two octaves of the grain, each a texel to between 1.5 and 3 px of the screen, faded into one
 *   another by the pixel's footprint: still on the ground as the camera moves, and never finer than a px far off (no
 *   sparkle). Two texture reads a stroke's pixel, read only where the stroke covers.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { dot, exp2, float, floor, fract, log2, min, mix, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import { FELT, GRAIN, INK_MOST, feltGrain } from './feltGrain';

type F = THREE.Node<'float'>;
type V3 = THREE.Node<'vec3'>;

/** The grain's texture: clear (an even stroke) until it is first drawn (paintGrain), so a mark laid before still shows. */
const GRAIN_TEX = (() => {
  const t = new THREE.DataTexture(new Uint8Array(GRAIN * GRAIN * 4).fill(255), GRAIN, GRAIN, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return { t, isPainted: false };
})();

/** Draws the grain into its texture, the first time only (a few ms: a battle's set-up). */
export function paintGrain(): void {
  if (GRAIN_TEX.isPainted) return;
  (GRAIN_TEX.t.image.data as Uint8Array).set(feltGrain());
  GRAIN_TEX.t.needsUpdate = true; GRAIN_TEX.isPainted = true;
}

/** The grain's texel at its finer octave over the screen's px: a texel to between 1.5 and 3 px. */
const TEXEL_PX = 1.5;

/** The grain at a stroke's point `along` it and `across` it, m, the pixel covering `mpp` m: red, green, blue (see
 * feltGrain.ts), its two octaves faded by the footprint, each shifted its own way so they never line up. */
export function feltAt(along: F, across: F, mpp: F): V3 {
  const e = log2(mpp.mul(TEXEL_PX).max(1e-6)), k = floor(e), w = e.sub(k);
  const read = (j: F) => {
    const texelM = exp2(j), shift = vec2(fract(j.mul(0.6180339)), fract(j.mul(0.7548776)));
    return texture(GRAIN_TEX.t).sample(vec2(along, across).div(texelM.mul(GRAIN)).add(shift)).level(float(0)).xyz;
  };
  return mix(read(k.add(1)), read(k.add(2)), w);
}

/** How dense the ink is (0 to 1) where the grain reads `g` (feltAt) and `edge` says how near the stroke's rim (0 its
 * core, 1 its rim): feltGrain.ts densityOf's sum. */
export function strokeDensity(g: V3, edge: F): F {
  const rim = mix(float(FELT.core), float(1), smoothstep(0.35, 0.95, edge));
  const swell = mix(float(FELT.swell[0]), float(FELT.swell[1]), g.z);
  return min(rim.mul(mix(float(FELT.streak), float(1), g.x)).mul(float(1).sub(float(1).sub(g.y).mul(FELT.breaks))).mul(swell), 1);
}

/** What an ink of colour `rgb` lets through (feltGrain.ts inkRgb): its colour, no paler than `most` (INK_MOST; a
 * highlighter's INK_BRIGHT). */
export function inkOf(rgb: V3, most: number | F = INK_MOST): V3 {
  return rgb.mul(min((typeof most === 'number' ? float(most) : most).div(dot(rgb, vec3(0.2126, 0.7152, 0.0722)).max(1e-3)), 1));
}

/** `colour` under ink `ink` (inkOf) laid `amount` deep (0 none to 1 its whole density; each channel its own, the lens
 * parts them): only ever darker. */
export function inkOn(colour: THREE.Node<'vec3'>, amount: V3, ink: V3): void {
  colour.mulAssign(vec3(1).sub(amount.clamp(0, 1).mul(vec3(1).sub(ink.clamp(0, 1)))));
}
