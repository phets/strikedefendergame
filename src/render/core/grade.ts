/**
 * The look's colour grade, in one place (a video game): the battle's post chain (postChain.ts dayPost) and the chapter
 * screen's sand table (src/ui/table) grade with the same numbers, so the dive from the table into the battle shows no
 * change of colour (the owner: the table's feeling over the whole game). AgX at EXPOSURE by the renderer at the end.
 *
 * @module
 */
import type * as THREE from 'three/webgpu';
import { dot, float, frameId, hash, mix, saturation, screenCoordinate, screenUV, smoothstep, vec3 } from 'three/tsl';

/** The grade's saturation, its contrast (a power round mid-grey, 0.18 linear) and the renderer's exposure under AgX. */
export const GRADE = { saturation: 1.2, contrast: 1.12, exposure: 1.15 } as const;

/** `lit` graded: richer colour, and contrast round mid-grey (a power, so the middle steepens without crushing the
 * shade to black); `sat` the saturation (GRADE's unless a look page tunes it). */
export function graded(lit: THREE.Node<'vec3'>, sat: number = GRADE.saturation): THREE.Node<'vec3'> {
  return saturation(lit, float(sat)).max(1e-4).div(0.18).pow(vec3(GRADE.contrast)).mul(0.18) as unknown as THREE.Node<'vec3'>;
}

/** The operations room's film grade (the AAA audit's gap 5, 2026-12-19), over its picture already tone-mapped and
 * encoded: the shadows tinted toward teal and the mids and highlights toward warm (`cool`, `warm`: each channel's
 * gain, the tint's luminance kept near), the black point pulled back down (`black`: what the haze's lift leaves), a
 * vignette (`vignette`: the darkening at the corners, starting `vignetteFrom` out from the middle, in the picture's
 * half-diagonal) and fine film grain (`grain`: its strength, strongest in the mids). Gentle: the room and the sand
 * table in it stay in the chapter screen's painted grade. */
export const OPS_GRADE = { cool: [0.96, 1.0, 1.035], warm: [1.02, 1.0, 0.975], black: 0.012, vignette: 0.28, vignetteFrom: 0.45, grain: 0.022 } as const;

/** Rec. 709 luminance weights. */
const LUMA = [0.2126, 0.7152, 0.0722] as const;

/** `c` (display-referred, 0 to 1) through OPS_GRADE but for its grain: the split where `split` (1: the room's own
 * surfaces; the sand table keeps the chapter screen's painted colour), the black point and the vignette everywhere. */
export function opsGraded(c: THREE.Node<'vec3'>, split: THREE.Node<'float'>): THREE.Node<'vec3'> {
  const G = OPS_GRADE, lum = dot(c, vec3(...LUMA));
  const tint = mix(vec3(1, 1, 1), mix(vec3(...G.cool), vec3(...G.warm), smoothstep(0.08, 0.6, lum)), split.clamp(0, 1));
  const tinted = c.mul(tint), black = tinted.sub(G.black).max(0).div(1 - G.black);
  // (The vignette round the picture's middle, its distance in the half-diagonal, the picture's aspect kept.)
  const d = screenUV.sub(0.5).mul(2).length().div(Math.SQRT2);
  return black.mul(float(1).sub(smoothstep(G.vignetteFrom, 1, d).mul(G.vignette))) as unknown as THREE.Node<'vec3'>;
}

/** `c` (display-referred) with OPS_GRADE's grain: a fresh luminance noise each frame, strongest in the mids (none in
 * the blacks nor in a clipped white). Laid after the anti-aliasing, which would smear it. */
export function grained(c: THREE.Node<'vec3'>): THREE.Node<'vec3'> {
  const lum = dot(c, vec3(...LUMA)), mids = lum.mul(float(1).sub(lum)).mul(4);
  const seed = screenCoordinate.x.add(screenCoordinate.y.mul(4099)).add(float(frameId).mod(64).mul(1.37e5));
  return c.add(hash(seed).sub(0.5).mul(2 * OPS_GRADE.grain).mul(mids)) as unknown as THREE.Node<'vec3'>;
}
