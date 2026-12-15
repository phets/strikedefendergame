/**
 * The area's ground round the patch, in the patch's materials (a video game; a world part, worldPart.ts; farGround.ts):
 * its paint, roads, rivers and woods' line out to the scene's reach, under the depth haze, so the patch has no outline.
 *
 * @module
 */

import { paced } from '../../core/paced';
import { farGroundInPieces, farRoadsInPieces, farSurface } from '../../ground/farGround';
import { createFarRivers, farRivers, floorOf, setFarLevels, type WaterLine } from '../../ground/farRivers';
import { jsonOf } from './patchData';
import type { WorldPart } from './worldPart';

/** The far ground as a world part. */
export const farPart: WorldPart = {
  name: 'far',
  isIn: s => !!s.far,
  stage: () => 'far',
  async build({ s, p, urls, grid, bilinear, scene, reach, textures, parts }) {
    const net = await jsonOf<{ roads: Parameters<typeof farRoadsInPieces>[0] }>(urls.network);
    // (The patch's rivers drawn on past its box, where it has courses of its own, the far ground sunk under them:
    // farRivers.ts.)
    const lines = p.rivers?.list.length ? (await jsonOf<{ lines: WaterLine[] }>(urls.water)).lines : [], runs = farRivers(lines, p, reach);
    setFarLevels(runs, p, farSurface(grid, p, bilinear));
    const fg = await paced(farGroundInPieces(grid, p, bilinear, textures.color, reach, !!s.farWhole, floorOf(runs)), s.step);
    await s.step?.();
    const fr = await paced(farRoadsInPieces(net.roads, grid, p, bilinear, reach), s.step);
    await s.step?.();
    const rivers = createFarRivers(runs);
    scene.add(fg, fr, rivers);
    parts.far = [fg, fr, rivers];
  },
};
