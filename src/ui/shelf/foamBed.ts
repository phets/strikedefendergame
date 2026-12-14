/**
 * The ruler's slot dressing (in the strike video game; the shelf's foam bed until the owner's white ruler of
 * 2026-12-14, ruler.ts): the slot's level and a unit's model fitted to its pad, the strip of black cloth tape laid
 * across a lost unit's pad, a store item's rounds' dots.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { CUT, fitScale } from './cutOut';

/** The slot's levels, m: the ruler's top (where the models stand and the flap, the tape and the dots lie) and the old
 * cut-out's floor under it. */
export const BED = { top: 0.015, floor: 0 } as const;

/** The black cloth tape laid across a lost unit's pad, corner to corner, its ends stuck down on the ruler. */
export function tapeOf(): THREE.Mesh {
  const length = Math.hypot(2 * CUT.halfW, 2 * CUT.halfD) * 1.1;
  const tape = new THREE.Mesh(new THREE.BoxGeometry(length, 0.0012, 0.034), new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.95, name: 'cloth tape' }));
  tape.position.y = BED.top + 0.0011;
  tape.rotation.y = -Math.atan2(2 * CUT.halfD, 2 * CUT.halfW);
  tape.name = 'band'; tape.castShadow = tape.receiveShadow = true; tape.visible = false;
  return tape;
}

/** The dots of light for a store item's rounds (one shape for every bay). */
export const PIP_SHAPE = new THREE.CylinderGeometry(0.0065, 0.0065, 0.0006, 20);
/** The rounds' dots: their row's start along the cut-out's front, m, their pitch, m, and their place in front of it. */
export const PIP_ROW = { x: -CUT.halfW + 0.012, pitch: 0.017, z: CUT.halfD + 0.0105 } as const;

/** Unit model `g` (a desk model, its nose along −z) scaled to lie in its cut-out with its nose along the shelf. */
export function layInCutOut(g: THREE.Object3D): void {
  g.scale.setScalar(1); g.rotation.set(0, 0, 0); g.updateMatrixWorld(true);
  // (Its shown meshes only, as deskModel sized it: a hidden detail level or part would shrink it.)
  const box = new THREE.Box3();
  g.traverse(o => { let shown = (o as THREE.Mesh).isMesh === true; for (let q: THREE.Object3D | null = o; q && shown; q = q.parent) shown = q.visible; if (shown) box.expandByObject(o); });
  const size = box.getSize(new THREE.Vector3());
  // (Smaller than the pad by a margin all round: standing on the ruler, a model must sit inside its slot's outline.)
  g.scale.setScalar(fitScale(size.x, size.z) * 0.8);
}
