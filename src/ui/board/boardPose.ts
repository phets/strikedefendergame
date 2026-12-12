/**
 * Where the whiteboard lies (in the strike video game; a draft behind `?panels=whiteboard`): flat over the map as the
 * battle's camera sees it, sized to a box of the screen. Pure: the overlay camera's lens and the battle camera's tilt
 * in, the board's place, size and lean out.
 *
 * The board is laid in the view's overlay (src/render/view.ts `overlay`: a camera at its scene's origin looking down
 * −Z), leaning back as the map does under the battle's camera: lying flat on the map seen from `el` above the horizon,
 * its top edge away from the eye. The lean follows the camera's tilt but is held between TILT's ends: from a low view
 * the board flat on the map would be too squashed to read, from straight above it is a plain face.
 *
 * @module
 */

/** The lean the board takes from the camera's tilt above the horizon (rad): held between these. */
const TILT = { min: 1.08, max: 1.3 } as const;

/** A box of the screen in its normalised frame (−1 to 1 across, −1 bottom to 1 top). */
export interface NdcBox { x0: number; x1: number; y0: number; y1: number }

/** The board's place in the overlay camera's frame (its middle, m), its scale (its size of 1 m of the model), and its
 * turn about its x axis (rad: negative leans its top away). */
export interface BoardPose { x: number; y: number; z: number; scale: number; turn: number }

/** How deep in the overlay the board's middle lies (m: behind the stopwatch's card, at 1 m, so the watch stays in
 * front; well inside the camera's 50 m). */
const DEPTH = 3;

/** The overlay camera's lens: its height's field of view (deg) and aspect. */
interface Lens { fov: number; aspect: number }

/** The corners of a board `w` x `h` (m) at `pose`, projected through `lens`: their bounds on the screen (NDC). */
function boundsOf(lens: Lens, w: number, h: number, pose: BoardPose): NdcBox {
  const t = Math.tan((lens.fov * Math.PI) / 360), c = Math.cos(pose.turn), s = Math.sin(pose.turn);
  const out = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
  for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    const lx = (cx * w * pose.scale) / 2, ly = (cy * h * pose.scale) / 2;
    const X = pose.x + lx, Y = pose.y + ly * c, Z = pose.z + ly * s, d = Math.max(0.05, -Z);
    const nx = X / (d * t * lens.aspect), ny = Y / (d * t);
    out.x0 = Math.min(out.x0, nx); out.x1 = Math.max(out.x1, nx); out.y0 = Math.min(out.y0, ny); out.y1 = Math.max(out.y1, ny);
  }
  return out;
}

/** The board `w` x `h` (m, its frame and tray in) laid flat over the map seen from tilt `el` (rad), as large as fits
 * in `box` and in its middle, through the overlay camera `lens`. */
export function boardPose(lens: Lens, el: number, w: number, h: number, box: NdcBox): BoardPose {
  const lean = Math.max(TILT.min, Math.min(TILT.max, el));
  const pose: BoardPose = { x: 0, y: 0, z: -DEPTH, scale: 1, turn: -(Math.PI / 2 - lean) };
  const t = Math.tan((lens.fov * Math.PI) / 360);
  // (A few rounds: the scale to the box's tighter side, then the middle moved onto the box's; perspective makes each
  // round's change a little off, the next corrects it.)
  for (let k = 0; k < 8; k++) {
    const b = boundsOf(lens, w, h, pose);
    pose.scale *= Math.min((box.x1 - box.x0) / Math.max(1e-6, b.x1 - b.x0), (box.y1 - box.y0) / Math.max(1e-6, b.y1 - b.y0));
    const b2 = boundsOf(lens, w, h, pose);
    pose.x += (((box.x0 + box.x1) - (b2.x0 + b2.x1)) / 2) * DEPTH * t * lens.aspect;
    pose.y += (((box.y0 + box.y1) - (b2.y0 + b2.y1)) / 2) * DEPTH * t;
  }
  return pose;
}

/** The board's corners at `pose` on the screen (NDC), for the bounds a press is taken in. */
export const boardBounds = (lens: Lens, w: number, h: number, pose: BoardPose): NdcBox => boundsOf(lens, w, h, pose);
