/**
 * Every opaque shadow caster given a tiny alpha test (a video game's look; Rendering's battle fix). three's shadow pass
 * copies each caster's alpha test onto its one shadow material, and its setter bumps that material's version whenever
 * the test goes from none to some (the leaves) and back (the houses, the vehicles): every caster after a flip then had
 * its whole cache key computed again, about 180 times a frame, a tenth of a busy minute's main thread
 * (tools/busyMinute.mjs). With every caster tested, the version stays put. (A test at 1e-4 discards nothing of an opaque
 * surface.)
 *
 * A caster is best given its test where it is made, before it is first drawn: the warm-ups then build its shadow's
 * pipeline with the test, and no frame of play sees it change (keyed only by the view's sweep every 120 frames, the
 * battle's posts made at its start held a frame 170 ms some 3 s in, building their shadows again; a collapse's, 120 ms:
 * the RTX 3070 laptop, 2026-12-13). The sweep stays, for any caster made elsewhere.
 *
 * @module
 */
import type * as THREE from 'three/webgpu';

/** The least alpha test given every opaque shadow caster. */
export const CASTER_ALPHA_TEST = 1e-4;

/** Material `m` (or each of them) given the casters' test, where it has none. */
export function steadyCaster(m: THREE.Material | readonly THREE.Material[]): void {
  for (const material of Array.isArray(m) ? m : [m as THREE.Material]) if (material.alphaTest === 0) material.alphaTest = CASTER_ALPHA_TEST;
}

/** Every shadow caster under `root` given the test, once a material (`done`: the materials seen already). */
export function steadyShadowKeys(root: THREE.Object3D, done?: WeakSet<THREE.Material>): void {
  root.traverse(o => {
    const m = (o as THREE.Mesh).isMesh && o.castShadow ? (o as THREE.Mesh).material : null;
    for (const material of Array.isArray(m) ? m : m ? [m] : []) {
      if (done?.has(material)) continue;
      done?.add(material);
      steadyCaster(material);
    }
  });
}
