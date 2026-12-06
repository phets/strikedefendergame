/**
 * The area's ground round the patch, in the patch's materials (a video game; a world part, worldPart.ts; farGround.ts):
 * its paint, roads and woods' line out to the scene's reach, under the depth haze, so the patch has no outline.
 *
 * @module
 */

import { paced } from '../../core/paced';
import { farGroundInPieces, farRoadsInPieces } from '../../ground/farGround';
import { jsonOf } from './patchData';
import type { WorldPart } from './worldPart';

/** The far ground as a world part. */
export const farPart: WorldPart = {
  name: 'far',
  isIn: s => !!s.far,
  stage: () => 'far',
  async build({ s, p, urls, grid, bilinear, scene, reach, textures, parts }) {
    const net = await jsonOf<{ roads: Parameters<typeof farRoadsInPieces>[0] }>(urls.network);
    const fg = await paced(farGroundInPieces(grid, p, bilinear, textures.color, reach, !!s.farWhole), s.step);
    await s.step?.();
    const fr = await paced(farRoadsInPieces(net.roads, grid, p, bilinear, reach), s.step);
    await s.step?.();
    scene.add(fg, fr);
    parts.far = [fg, fr];
  },
};
