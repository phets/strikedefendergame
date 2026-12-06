/**
 * The look's colour grade, in one place (a video game): the battle's post chain (postChain.ts dayPost) and the chapter
 * screen's sand table (src/ui/table) grade with the same numbers, so the dive from the table into the battle shows no
 * change of colour (the owner: the table's feeling over the whole game). AgX at EXPOSURE by the renderer at the end.
 *
 * @module
 */
import type * as THREE from 'three/webgpu';
import { float, saturation, vec3 } from 'three/tsl';

/** The grade's saturation, its contrast (a power round mid-grey, 0.18 linear) and the renderer's exposure under AgX. */
export const GRADE = { saturation: 1.2, contrast: 1.12, exposure: 1.15 } as const;

/** `lit` graded: richer colour, and contrast round mid-grey (a power, so the middle steepens without crushing the
 * shade to black); `sat` the saturation (GRADE's unless a look page tunes it). */
export function graded(lit: THREE.Node<'vec3'>, sat: number = GRADE.saturation): THREE.Node<'vec3'> {
  return saturation(lit, float(sat)).max(1e-4).div(0.18).pow(vec3(GRADE.contrast)).mul(0.18) as unknown as THREE.Node<'vec3'>;
}
