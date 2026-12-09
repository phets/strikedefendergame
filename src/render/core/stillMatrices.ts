/**
 * Still matrices (in the strike video game; C2 of the graphics plan, 2026-12-06): three composes every object's matrix
 * from its position, turn and scale again, and multiplies it by its parent's, on every render call's walk over the
 * scene (the world pass, and each shadow cascade drawn again), whether it moved or not. What never moves (the world's
 * containers, the falls' bones once they have settled, the aircraft's parts) is held still: its matrix composed once,
 * `matrixAutoUpdate` off, so the walk only passes over it. Whatever later moves it composes it once where it put it
 * (`holdOne`, or three's `updateMatrix`), as the aircraft do at each placing, or holds only what has stopped (a fall's
 * pieces once settled).
 *
 * A held object under a parent that still moves keeps following it: three multiplies a child's world matrix again
 * whenever its parent's changed. Held still is only about the object's own place in its parent.
 *
 * @module
 */
import * as THREE from 'three/webgpu';

/** `object` and everything under it held still where they stand now (each matrix composed once, then left), except
 * `moving` and what lies under it. */
export function holdStill(object: THREE.Object3D, moving?: (o: THREE.Object3D) => boolean): void {
  if (moving?.(object)) return;
  holdOne(object);
  for (const child of object.children) holdStill(child, moving);
}

/** `object` alone held still where it stands now (its children as they are). */
export function holdOne(object: THREE.Object3D): void {
  object.updateMatrix();
  object.matrixAutoUpdate = false;
}

/** The measures' switch (tools/matrixCpu.mjs, never play): `false` lets everything held under `root` move again, as
 * before still matrices; `true` holds those same objects still again, each composed once where it stands. */
export function setHeld(root: THREE.Object3D, on: boolean): void {
  if (!on) { root.traverse(o => { if (!o.matrixAutoUpdate) { o.matrixAutoUpdate = true; LET.add(o); } }); return; }
  for (const o of LET) holdOne(o);
  LET.clear();
}

/** The objects setHeld let move (to hold again). */
const LET = new Set<THREE.Object3D>();

/** The objects under `root` (itself included) and those whose matrix three composes on every walk. */
export function matrixCensus(root: THREE.Object3D): { objects: number; autoMatrix: number } {
  let objects = 0, autoMatrix = 0;
  root.traverse(o => { objects++; if (o.matrixAutoUpdate) autoMatrix++; });
  return { objects, autoMatrix };
}

/** three's own matrix walk, for an object whose walk is its own (walkedWhileShown). */
const OWN_WALK = THREE.Object3D.prototype.updateMatrixWorld;
/** The objects walkedWhileShown passed over while hidden: walked whole (forced) at their first walk shown again. */
const PASSED = new WeakSet<THREE.Object3D>();

/** `root` and everything under it passed over by three's matrix walk while `root` is hidden (in the strike video game;
 * the walks' cut, 2026-12-09: the aircraft not flying, 1,528 objects, and a hidden position's 112, walked on every
 * render call for nothing). Its first walk shown again is forced, so every matrix under it is composed again before it
 * is drawn, whatever moved while it was hidden. Only for what nothing reads the world matrices of while it is hidden. */
export function walkedWhileShown(root: THREE.Object3D): void {
  root.updateMatrixWorld = function (this: THREE.Object3D, force?: boolean) {
    if (!this.visible && !force) { PASSED.add(this); return; }
    const isBack = PASSED.delete(this);
    OWN_WALK.call(this, force || isBack);
  };
}
