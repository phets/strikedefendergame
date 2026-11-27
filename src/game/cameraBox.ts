/**
 * The battle camera's box for a mission's place (a video game's camera limits): the point looked at is held over the
 * place's own dressed patch, less a margin so the patch's edge never reads. Each patch has its own box in its
 * patch.json (Geisa's, Travemünde's, the Herrenbrücke's), so one fixed box for every mission sends the camera off a
 * map that isn't Geisa's at the first pan.
 *
 * @module
 */
import { placeFile, type Place } from '../render/look/patchFiles';
import type { CameraLimits } from '../ui/camera';

/** How far inside the patch's edge the point looked at is held, m (the engine track's figure). */
export const PATCH_MARGIN_M = 150;

/** A patch's square, as its patch.json gives it (m, the area's frame). */
export interface PatchSquare { x0: number; y0: number; size: number }

/** `base`'s distances, with the point looked at held inside `square` less `margin`. */
export function limitsOnPatch(base: CameraLimits, square: PatchSquare, margin = PATCH_MARGIN_M): CameraLimits {
  return { distMin: base.distMin, distMax: base.distMax, box: { x0: square.x0 + margin, y0: square.y0 + margin, x1: square.x0 + square.size - margin, y1: square.y0 + square.size - margin } };
}

/** `base`'s limits held over `place`'s patch (read from its patch.json). */
export async function limitsForPlace(base: CameraLimits, place: Place): Promise<CameraLimits> {
  const patch = (await (await fetch(placeFile(place, 'patch.json'))).json()) as { box: PatchSquare };
  return limitsOnPatch(base, patch.box);
}
