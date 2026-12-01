/**
 * The shadow pass's material kept from changing its version (a video game; the world built behind the sand table,
 * 2026-12-01). three draws a scene's shadow casters with one material per light, and before each caster copies that
 * caster's alpha test onto it; its setter bumps the material's version whenever the test goes from none to some (the
 * leaves, the flags) or back (the houses, the vehicles), and every caster drawn after a flip, finding the version
 * moved, worked its whole cache key out again (every property of the material listed and joined): 389,066 times while
 * one world was built, some 2.6 GB of the build's 11 GB of garbage, behind its 20 to 35 ms collections.
 *
 * Each shadow caster's draw is keyed by the caster and its own material, so the shared material's version tells it
 * nothing: here its alpha test is set without the bump. (A caster whose own test went from none to some would keep its
 * shadow's old program; none here does but steadyShadowKeys' 1e-4, which discards nothing.)
 *
 * @module
 */

import type * as THREE from 'three/webgpu';

/** The shadow materials already quieted. */
const quiet = new WeakSet<THREE.Material>();

/** `m`'s alpha test made to set without moving its version. */
function quietAlphaTest(m: THREE.Material): void {
  if (quiet.has(m)) return;
  quiet.add(m);
  const own = m as unknown as { _alphaTest: number };
  Object.defineProperty(m, 'alphaTest', { configurable: true, get: () => own._alphaTest, set: (v: number) => { own._alphaTest = v; } });
}

/** Scene `scene`'s shadow passes drawn with their material's version kept: every shadow material three sets as the
 * scene's override (its shadow pass's) quieted the first time. */
export function steadyShadowPass(scene: THREE.Scene): void {
  let held = scene.overrideMaterial;
  Object.defineProperty(scene, 'overrideMaterial', {
    configurable: true,
    get: () => held,
    set: (m: THREE.Material | null) => {
      if (m && (m as { isShadowPassMaterial?: boolean }).isShadowPassMaterial) quietAlphaTest(m);
      held = m;
    },
  });
}
