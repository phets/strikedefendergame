/**
 * The battle camera's box for a mission's place (a video game's camera limits): the point looked at is held over the
 * place's own dressed patch, less a margin so the patch's edge never reads. Each patch has its own box in its
 * patch.json (Geisa's, Travemünde's, the Herrenbrücke's), so one fixed box for every mission sends the camera off a
 * map that isn't Geisa's at the first pan.
 *
 * A mission's box then grows to take in every place its enemies come in at (its entries and landing beaches), with a
 * margin: SILVER's and FRONT's columns start up to 2.3 km outside their 2 km patch, and the camera couldn't follow them
 * there to call strikes (the owner, 2026-12-06: "the camera cannot pan away from the central area"). Out there the
 * ground is the far ground's (src/render/ground/farGround.ts, drawn out to 6.5 km), plainer than the patch.
 *
 * @module
 */
import { placeFile, type Place } from '../render/core/patchFiles';
import type { CameraLimits } from '../ui/camera';
import type { PatchBox } from '../area/patchBox';

/** How far inside the patch's edge the point looked at is held, m (the engine track's figure). */
export const PATCH_MARGIN_M = 150;

/** A patch's square, as its patch.json gives it (m, the area's frame). */
export interface PatchSquare PatchBox

/** `base`'s distances, with the point looked at held inside `square` less `margin`. */
export function limitsOnPatch(base: CameraLimits, square: PatchSquare, margin = PATCH_MARGIN_M): CameraLimits {
  return { distMin: base.distMin, distMax: base.distMax, box: { x0: square.x0 + margin, y0: square.y0 + margin, x1: square.x0 + square.size - margin, y1: square.y0 + square.size - margin } };
}

/** How far past an entry the point looked at may go, m, so a column coming in is seen whole, not at the frame's edge. */
export const ENTRY_MARGIN_M = 250;

/** `limits` with its box grown to take in every point of `points`, each with `margin` round it (m, the area's frame). */
export function takingIn(limits: CameraLimits, points: readonly (readonly [number, number])[], margin = ENTRY_MARGIN_M): CameraLimits {
  if (!limits.box || points.length === 0) return limits;
  const box = { ...limits.box };
  for (const [x, y] of points) {
    box.x0 = Math.min(box.x0, x - margin); box.x1 = Math.max(box.x1, x + margin);
    box.y0 = Math.min(box.y0, y - margin); box.y1 = Math.max(box.y1, y + margin);
  }
  return { ...limits, box };
}

/** The places a mission's enemies come in at: its entries and its landing beaches. */
export function comingInAt(mission: { entries: Record<string, [number, number]>; landings?: Record<string, [number, number]> }): [number, number][] {
  return [...Object.values(mission.entries), ...Object.values(mission.landings ?? {})];
}

/** `base`'s limits held over `place`'s patch (read from its patch.json). */
export async function limitsForPlace(base: CameraLimits, place: Place): Promise<CameraLimits> {
  const patch = (await (await fetch(placeFile(place, 'patch.json'))).json()) as { box: PatchSquare };
  return limitsOnPatch(base, patch.box);
}
