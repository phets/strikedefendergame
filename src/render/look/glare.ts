/**
 * The explosions' glare (the video game's blast VFX, the owner's review of 2026-11-29: "no blinding white-hot core and
 * no glare"; "the tone map is turning the bright orange to peach"): only the effects' fire blooms, nothing else on the
 * map, through the battle's full post chain (postChain.ts; the laptop's plain rungs have none).
 *
 * - **The glow attachment**: the scene pass writes a third attachment, `glow`, blended as each material is: an effect
 *   material's light (explosions/gpuFx.ts `glowOf`), and for every other material nothing, covering what is
 *   behind it by its own alpha (smoke in front of a fireball hides its glare; an opaque house hides it all).
 * - **The bloom**: three's BloomNode over that attachment alone (its mip chain at half size and below), added to the
 *   scene's light before the grade and AgX, so the halo is light like the fire.
 * - **The colour back**: AgX greys a bright orange toward peach (its gamut compression); where the glow attachment
 *   says fire, the last pass gives the tone-mapped pixel its saturation back (up to 1 + GLARE.resaturate), so fire comes
 *   out white at its core, then yellow, orange and dark red, and the rest of the picture keeps the grade untouched.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { float, Fn, luminance, output, saturation, smoothstep, vec4 } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { glowOf } from '../units/explosions/gpuFx';

/** The bloom's strength, its radius (0 to 1), the light below which nothing blooms (linear luminance); how much
 * saturation fire gets back after AgX; the glow at which it is all given back. */
const GLARE = { strength: 0.55, radius: 0.2, threshold: 0.5, resaturate: 1, full: 0.45 } as const;

/** What the scene pass writes to its `glow` attachment for each material: an effect's light, or nothing that covers
 * by the material's alpha. */
export const glowOutput = Fn(({ material }: { material: THREE.Material }) => glowOf.get(material) ?? vec4(0, 0, 0, output.a));

/** The glare of the scene pass's glow attachment `glow`: its light to add before the grade, and the colour given back
 * to fire after AgX (`recolour`, by `keep`, the share of the pixel the overlay leaves). */
export function glareOf(glow: THREE.TextureNode) {
  const blur = bloom(glow, GLARE.strength, GLARE.radius, GLARE.threshold);
  const fire = smoothstep(0.02, GLARE.full, luminance(glow.rgb));
  return {
    /** The bloom's light, linear. */
    light: blur.rgb as THREE.Node<'vec3'>,
    /** `shown` (tone-mapped, the screen's colours) with fire's saturation given back. */
    recolour: (shown: THREE.Node<'vec3'>, keep: THREE.Node<'float'> = float(1)) => saturation(shown, float(1).add(fire.mul(keep).mul(GLARE.resaturate))) as unknown as THREE.Node<'vec3'>,
    /** The bloom's own targets. */
    dispose: () => blur.dispose(),
  };
}
