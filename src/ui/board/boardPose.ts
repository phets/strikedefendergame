/**
 * Where the projection board stands (in the strike video game; a draft behind `?panels=whiteboard`): upright, square on
 * to the viewer, as a screen on a briefing room's wall (the owner, 2026-12-12: "we are all used to overhead projectors
 * projecting onto the wall"), sized to a box of the screen. Pure: the overlay camera's lens in, the board's place and
 * size out; and the projector's keystone on it.
 *
 * The board is laid in the view's overlay (src/render/view.ts `overlay`: a camera at its scene's origin looking down
 * −Z), facing the camera. The overhead projector stands in front of it and below, out of frame, so what it throws is a
 * touch wider at the top than at the foot (KEYSTONE): the board's frame and the slide's are related by it.
 *
 * @module
 */

/** A box of the screen in its normalised frame (−1 to 1 across, −1 bottom to 1 top). */
export interface NdcBox { x0: number; x1: number; y0: number; y1: number }

/** The board's place in the overlay camera's frame (its middle, m) and its scale (its size of 1 m of the model). */
export interface BoardPose { x: number; y: number; z: number; scale: number }

/** How deep in the overlay the board stands (m: behind the stopwatch's card, at 1 m, so the watch stays in front). */
const DEPTH = 3;

/** The projector's keystone: how much wider the thrown picture is at the board's top than in its middle (and narrower
 * at its foot), a share: the projector in front and below, its light rising to the screen. */
export const KEYSTONE = 0.035;

/** The overlay camera's lens: its height's field of view (deg) and aspect. */
interface Lens { fov: number; aspect: number }

/** The board `w` x `h` (m) upright, as large as fits in `box` and in its middle, through the overlay camera `lens`. */
export function boardPose(lens: Lens, w: number, h: number, box: NdcBox): BoardPose {
  const t = Math.tan((lens.fov * Math.PI) / 360), viewH = 2 * DEPTH * t, viewW = viewH * lens.aspect;
  // (Square on to the camera: its size on the screen is its size over the view's at its depth.)
  const scale = Math.min(((box.x1 - box.x0) / 2) * viewW / w, ((box.y1 - box.y0) / 2) * viewH / h);
  return { x: (((box.x0 + box.x1) / 2) * viewW) / 2, y: (((box.y0 + box.y1) / 2) * viewH) / 2, z: -DEPTH, scale };
}

/** The board's bounds on the screen (NDC) at `pose`, for the bounds a press is taken in. */
export function boardBounds(lens: Lens, w: number, h: number, pose: BoardPose): NdcBox {
  const t = Math.tan((lens.fov * Math.PI) / 360), hw = (w * pose.scale) / 2, hh = (h * pose.scale) / 2, d = -pose.z;
  return { x0: (pose.x - hw) / (d * t * lens.aspect), x1: (pose.x + hw) / (d * t * lens.aspect), y0: (pose.y - hh) / (d * t), y1: (pose.y + hh) / (d * t) };
}

/** How much of the screen the thrown picture takes, across and down (the owner's reference, 2026-12-12: the projected
 * octagon smaller than the screen, a band of the dimmer unlit screen round it). */
export const PICTURE = 0.84;

/** How wide the thrown picture is at screen row `v` (0 top, 1 foot), against its middle's. */
const widthAt = (v: number): number => 1 + KEYSTONE * (1 - 2 * v);

/** The slide point (u, v) the projector throws at screen point (u, v) (each 0 to 1, v down; off the picture outside 0
 * to 1): the picture's share and the keystone undone. */
export const slideOfBoard = (u: number, v: number): [number, number] => [0.5 + (u - 0.5) / (widthAt(v) * PICTURE), 0.5 + (v - 0.5) / PICTURE];

/** The screen point (u, v) where slide point (u, v) lands. */
export const boardOfSlide = (u: number, v: number): [number, number] => { const bv = 0.5 + (v - 0.5) * PICTURE; return [0.5 + (u - 0.5) * widthAt(bv) * PICTURE, bv]; };
