/**
 * The rivers' water and their road bridges (in the strike video game; a world part, worldPart.ts): each river course
 * the patch's bake gives (patch.json `rivers`, tools/bake/riverCourse.ts) as its water's ribbon (riverWater.ts), and
 * each road the map marks a bridge where it crosses one as a bridge (src/render/bridges): the town's of red sandstone
 * near the old town's middle, the others concrete. Their decks are left in the world for the vehicles to ride, the road
 * paint under them cut. A patch without courses draws neither, and the road paint is left as baked.
 *
 * @module
 */

import type * as THREE from 'three/webgpu';
import { createRiverWater, waterUnder, type RiverCourse } from '../../ground/riverWater';
import { paintWorldRoad, type RoadSeg } from '../../ground/hardEdges';
import { buildBridge, type BridgeKind } from '../../bridges/bridgeKit';
import { bridgeOver, cutUnder } from '../../bridges/riverBridges';
import { jsonOf } from './patchData';
import type { WorldPart } from './worldPart';

/** How near the old town's middle a bridge is of the town's old stone, m. */
const OLD_TOWN_M = 700;
/** The carriageway's width by the road's class, m (the bake's road widths, a little over). */
const CARRIAGEWAY: Record<string, number> = { primary: 7, secondary: 6.6, tertiary: 6, unclassified: 5, residential: 5 };

/** The patch's rivers and road bridges. */
export const riverPart: WorldPart = {
  name: 'rivers',
  isIn: s => !!s.edges,
  async build({ s, p, urls, bilinear, scene, parts, world }) {
    const courses: readonly RiverCourse[] = p.rivers?.list ?? [];
    paintWorldRoad('rivers');
    waterUnder('roads', []);
    if (!courses.length) return;
    const water = createRiverWater(p);
    scene.add(water);
    const net = await jsonOf<{ roads: { id: string; cls?: string; bridge?: boolean; pts: [number, number][] }[] }>(urls.network);
    const town = p.oldTown;
    const cuts: RoadSeg[] = [], bridges: THREE.Object3D[] = [];
    world.decks = [];
    for (const road of net.roads) {
      if (!road.bridge || !CARRIAGEWAY[road.cls ?? '']) continue;
      const kind: BridgeKind = town && Math.hypot(road.pts[0]![0] - town.x, road.pts[0]![1] - town.y) < OLD_TOWN_M ? 'stone' : 'concrete';
      const spec = bridgeOver(road.pts, courses, bilinear, CARRIAGEWAY[road.cls!]!, kind);
      if (!spec) continue;
      const built = buildBridge(spec);
      scene.add(built.group);
      bridges.push(built.group);
      world.decks.push(built.deck);
      cuts.push(cutUnder(spec));
    }
    paintWorldRoad('rivers', cuts);
    waterUnder('roads', world.decks.map(d => ({ ax: d.ax, ay: d.ay, bx: d.bx, by: d.by, half: d.half })));
    parts.rivers = [water];
    parts.bridges = bridges;
    await s.step?.();
  },
};
