/**
 * The operations room's pull-down screens (in the strike video game; the ops-room main screen, `?room=ops`, P1): where
 * the wall-screen slides stand on them in the room's world, and their rolling. Since the owner's one screen
 * (2026-12-18) the room hangs only the `middle` one, on the north wall: the ESC list at rest, the sheets it opens and
 * the missions' briefings in its place (src/ui/board/escMenu.ts docked); `left` is kept for a room that hangs it.
 *
 * - **The screens** are 3D Models' props (roomProps.ts: `ops room {left,middle} screen fabric` and `... slat`, their
 *   geometry already in the room's frame): a fabric hanging from its roller's axis, its top edge fixed, and the bottom
 *   slat at its foot.
 * - **Rolling** scales the fabric in y about its top edge and lifts the slat with its foot (`roll`, 0 up to 1 down).
 * - **The board on it** (src/ui/board/whiteboard.ts `world`): its face's middle a few millimetres in front of the
 *   fabric's middle, turned to face the fabric's front, as large as fits its height; the projector's way from above
 *   the room's middle, in front of the screen (projectorOf).
 *
 * Pure geometry but for the meshes it moves.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { BoardWorld } from '../board/whiteboard';

/** The screens, by the side of the gallery's frame they were first hung on (the room hangs `middle` alone now). */
export type ScreenName = 'left' | 'middle';

/** The board's face (whiteboard.ts BOARD), m of its own model: its height (its width is the slide's 4:3). */
const BOARD_H = 0.93;
/** How far in front of the fabric the board's face stands, m (no fighting for depth). */
const FACE_OFF = 0.004;
/** The screen projector's lens from the screen's middle: how far out in front of it and how high over it, m (an
 * overhead projector on the ceiling, out of the gallery's frame: the mock-up R5's beams come down from above). */
const LENS_AT = { out: 2.6, up: 1.5 } as const;

/** A screen in the room: its middle when down, its front (unit, world), its size (m), its top's height. */
export interface ScreenPlace { mid: THREE.Vector3; front: THREE.Vector3; w: number; h: number; top: number }

/** The place of a fabric whose world box is `box` and whose face looks along `front` (its thin side across it). */
export function screenPlaceOf(box: THREE.Box3, front: THREE.Vector3): ScreenPlace {
  const size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
  // (Its width the box's side across the front, on the floor's plan.)
  const w = Math.abs(front.x) > Math.abs(front.z) ? size.z : size.x;
  return { mid, front: front.clone().normalize(), w, h: size.y, top: box.max.y };
}

/** The projector's lens for screen place `s` (world). */
export function projectorOf(s: ScreenPlace): THREE.Vector3 {
  return s.mid.clone().addScaledVector(s.front, LENS_AT.out).add(new THREE.Vector3(0, LENS_AT.up, 0));
}

/** Where a board stands on screen place `s`, the room's fabric and slat `fabric`, `slat` rolled with it. */
export function boardOnScreen(s: ScreenPlace, fabric: THREE.Object3D | null, slat: THREE.Object3D | null): BoardWorld {
  const at = s.mid.clone().addScaledVector(s.front, FACE_OFF);
  // (The face's +Z to the fabric's front, its +Y up.)
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), s.front);
  const lamp = projectorOf(s).sub(s.mid).normalize();
  let last = -1;
  return {
    at, turn, scale: s.h / BOARD_H, lamp,
    roll(down) {
      if (down === last) return;
      last = down;
      rollScreen(fabric, slat, s, down);
    },
  };
}

/** The least the fabric is scaled to when rolled up (a zero scale would leave its normals undefined). */
const ROLLED = 1e-3;

/** The fabric `fabric` scaled to `down` of its height about its top edge (its geometry in the room's frame), the slat
 * `slat` lifted with its foot, both hidden when wholly up. */
export function rollScreen(fabric: THREE.Object3D | null, slat: THREE.Object3D | null, s: ScreenPlace, down: number): void {
  const k = Math.max(ROLLED, Math.min(1, down));
  if (fabric) { fabric.scale.y = k; fabric.position.y = s.top * (1 - k); fabric.visible = down > ROLLED; }
  // (The slat rides up under the roller: still seen there when rolled up, as the real one is.)
  if (slat) slat.position.y = (1 - k) * s.h;
}

/** The two screens of the ops room `room` (roomProps.ts's kept meshes), by name; a screen whose fabric is missing is
 * left out (the grey boxes). */
export function findScreens(room: THREE.Object3D): Partial<Record<ScreenName, BoardWorld & { place: ScreenPlace }>> {
  const out: Partial<Record<ScreenName, BoardWorld & { place: ScreenPlace }>> = {};
  room.updateMatrixWorld(true);
  for (const name of ['left', 'middle'] as const) {
    const fabric = room.getObjectByName(`ops room ${name} screen fabric`) as THREE.Mesh | undefined;
    if (!fabric?.isMesh) continue;
    const slat = room.getObjectByName(`ops room ${name} screen slat`) ?? null;
    fabric.geometry.computeBoundingBox();
    const box = fabric.geometry.boundingBox!.clone().applyMatrix4(fabric.matrixWorld);
    const n = fabric.geometry.getAttribute('normal'), front = n ? new THREE.Vector3(n.getX(0), 0, n.getZ(0)) : new THREE.Vector3(1, 0, 0);
    const place = screenPlaceOf(box, front);
    out[name] = { ...boardOnScreen(place, fabric, slat), place };
  }
  return out;
}
