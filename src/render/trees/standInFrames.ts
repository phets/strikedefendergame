/**
 * The stand-ins' pictures at several elevations (in the strike video game; the owner, 2026-12-21: "trees do a weird
 * graphic behavior where they change orientation as the camera changes inclination"). A stand-in is a quad turned full
 * to the camera (forest.ts); with one picture of its tree from the side, every far tree seen from above lay on the
 * ground at its whole height, its trunk pointing away from the spot under the camera, and swung round as the camera
 * tilted. Now its tree is pictured from FRAMES elevations, level to straight down, and the quad shows the two frames
 * either side of its camera's elevation, blended: seen from above it shows a crown from above, its trunk as short as
 * a tree's would be, and nothing turns as the camera tilts.
 *
 * Each frame pictures the tree's upright cylinder (its height, its width across), a little more round it (PAD, so the
 * mipmaps of one frame do not reach into the next), its across the quad's across, its up the camera's up.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { asin, clamp, cos, float, floor, min, sin } from 'three/tsl';

type Node<T extends string> = THREE.Node<T>;

/** The elevations pictured: FRAMES of them, level to straight down, evenly spaced. */
export const FRAMES = 5;
/** The angle between two frames, radians. */
export const FRAME_STEP = Math.PI / 2 / (FRAMES - 1);
/** The margin round a frame's tree, as a share of its side (each side). */
export const PAD = 0.04;
/** A frame's side over its tree's. */
export const PADDED = 1 + 2 * PAD;

/** The height on a frame, in the tree's own units, of a tree `height` tall and `width` across seen from `el` radians
 * above the level, its margin included: its upright cylinder's height foreshortened plus its top's depth. */
export function frameExtent(height: number, width: number, el: number): number {
  return (height * Math.cos(el) + width * Math.sin(el)) * PADDED;
}

/** The frames either side of a view from `el` radians above the level, and how far toward the upper one (0 to 1). */
export function framesFor(el: number): { lower: number; t: number } {
  const f = Math.min(FRAMES - 1, Math.max(0, el / FRAME_STEP)), lower = Math.min(Math.floor(f), FRAMES - 2);
  return { lower, t: f - lower };
}

/** The camera that pictures frame `k` of a tree `height` tall and `width` across, standing at the origin: orthographic,
 * looking at its middle from `k` frames above the level, its up the side of it facing up. */
export function frameCamera(k: number, height: number, width: number): THREE.OrthographicCamera {
  const el = k * FRAME_STEP, half = frameExtent(height, width, el) / 2, across = (width * PADDED) / 2;
  const camera = new THREE.OrthographicCamera(-across, across, half, -half, -100, 100);
  const mid = new THREE.Vector3(0, height / 2, 0);
  camera.up.set(0, Math.cos(el), -Math.sin(el));
  camera.position.set(0, mid.y + 50 * Math.sin(el), 50 * Math.cos(el));
  camera.lookAt(mid);
  camera.updateMatrixWorld();
  return camera;
}

/** A stand-in quad's axes for a camera seen along `toCamera` from its tree (the shader's, forest.ts): across, level
 * and square to the view; up, the world's up as the camera sees it (square to the view and to across, never pointing
 * down). */
export function quadAxes(toCamera: THREE.Vector3): { right: THREE.Vector3; up: THREE.Vector3 } {
  const right = new THREE.Vector3(toCamera.z, 0, -toCamera.x).normalize();
  const up = new THREE.Vector3().crossVectors(toCamera.clone().normalize(), right);
  return { right, up };
}

/** The shader's frame choice (framesFor) for a view along `toCamera`, normalised: the lower frame and the share. */
export function framesNode(toCameraUnit: Node<'vec3'>): { lower: Node<'float'>; t: Node<'float'> } {
  const f = clamp(asin(clamp(toCameraUnit.y, 0, 1)).div(FRAME_STEP), 0, FRAMES - 1);
  const lower = min(floor(f), float(FRAMES - 2));
  return { lower, t: f.sub(lower) };
}

/** The shader's frameExtent for frame `k` (a float node). */
export function extentNode(k: Node<'float'>, height: number, width: number): Node<'float'> {
  const el = k.mul(FRAME_STEP);
  return cos(el).mul(height).add(sin(el).mul(width)).mul(PADDED);
}
