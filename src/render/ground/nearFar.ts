/**
 * The ground's near and far (in the strike video game; G5 of the graphics plan, the owner's "Start G5" of 2026-12-06):
 * the full ground (patchGround.ts, its eight layers, fields, edges and gardens) is worked out only within NEAR_M of the
 * camera, where its detail shows; beyond NEAR_M + BAND_M the ground is its plain bake from above (groundBake.ts), and
 * across the band between the two are blended. These are the distances and the blend's share, pure, so the shader
 * (groundBake.ts nearFarMaterial) and the tests read the same numbers.
 *
 * @module
 */

/** How far from the camera the full ground is drawn alone, m. */
export const NEAR_M = 500;
/** How wide the band is over which the full ground gives way to its bake, m. */
export const BAND_M = 100;

/** The full ground's share at `distanceM` from the camera: 1 within `nearM`, 0 from `nearM + bandM` on, a smooth step
 * between (the same curve as the shader's `smoothstep`). */
export function nearShare(distanceM: number, nearM = NEAR_M, bandM = BAND_M): number {
  if (bandM <= 0) return distanceM <= nearM ? 1 : 0;
  const t = Math.min(1, Math.max(0, (distanceM - nearM) / bandM));
  return 1 - t * t * (3 - 2 * t);
}

/** Whether a pixel at `distanceM` needs the full ground worked out at all (its share above 0): the shader's branch. */
export const needsFull = (distanceM: number, nearM = NEAR_M, bandM = BAND_M): boolean => nearShare(distanceM, nearM, bandM) > 0;

/** How the patch's ground is drawn: in `full` everywhere, `nearFar` (full near the camera, its bake far), or `plain`
 * (its bake everywhere). */
export type GroundDrawn = 'full' | 'nearFar' | 'plain';

/** How settings `r` draw the ground: plain where the plain ground is on (it wins), else near and far where the baked far
 * is on, else in full. */
export const groundDrawnOf = (r: { liteGround: boolean; bakedFar: boolean }): GroundDrawn => (r.liteGround ? 'plain' : r.bakedFar ? 'nearFar' : 'full');
