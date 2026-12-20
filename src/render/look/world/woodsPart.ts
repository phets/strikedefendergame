/**
 * The look's woods (a video game; a world part, worldPart.ts): the whole play area's trees (areaForest.ts, forest.ts)
 * and the canopy hull round them; or the hull alone (the map room's relief bake, from straight above); or the patch's
 * own stands (the look pages' early steps).
 *
 * @module
 */

import { paced } from '../../core/paced';
import { areaTreesInPieces, woodsLine } from '../../trees/areaForest';
import { canopyHullInPieces } from '../../trees/canopyHull';
import { createForest } from '../../trees/forest';
import { roadClearance, roadClearanceInPieces } from '../../trees/roadClear';
import { useScorch } from '../../trees/scorch';
import { useSlopeShadeInPieces } from '../../trees/slopeShade';
import { treeStands } from '../../trees/treeStands';
import { cascadeShadows } from '../daylight';
import type { AreaTreesAsk } from '../../core/jobs';
import { offThread } from '../../core/workerPool';
import { bytesOf, jsonOf } from './patchData';
import { AREA_SPECIALS } from '../../areaSpecials';
import { borderClearing, loadBorderCourse } from '../../props/borderCourse';
import type { WaterLine } from '../../ground/farRivers';
import type { WorldPart } from './worldPart';

/** The tree files (packed by tools/bake/pack.ts: a species' shapes as its file's scenes), in trees.bin's variant order
 * (tools/bake/trees.ts VARIANTS). */
const TREE_FILES = ['spruce#0', 'spruce#1', 'beech#0', 'beech#1', 'oak#0', 'oak#1', 'apple#0'].map(v => { const [f, n] = v.split('#'); return `${new URL(`../../../../packed/trees/${f}.glb`, import.meta.url).href}#${n}`; });

/** The woods as a world part. */
export const woodsPart: WorldPart = {
  name: 'woods',
  isIn: s => !!(s.area || s.hull || s.trees),
  // (After the ground's heights: the trees' lists read them.)
  stage: s => (s.area || s.trees ? 'trees' : null),
  async build({ renderer, s, at, p, urls, grid, groundAt, scene, sun, play, hullFrom, parts, info, world, treesMade }) {
    if (s.area) {
      // (The roads' cut corridors through the woods: no tree within a road's half width and 4 m of it, roadClear.ts;
      // a table's border cleared as one more, borderCourse.ts, for the patch's baked trees too.)
      const border = AREA_SPECIALS[at.patch]?.border, course = border ? await loadBorderCourse(border) : null;
      // (And the rivers the far ground draws on past the patch, farRivers.ts: no area tree in their water.)
      const rivers = p.rivers?.list.length ? (await jsonOf<{ lines: WaterLine[] }>(urls.water)).lines.filter(l => l.kind === 'river').map(l => ({ pts: l.pts as [number, number][], width: l.width === 20 ? 10 : l.width })) : [];
      const lanes = [...(await jsonOf<{ roads: { pts: [number, number][]; width?: number }[] }>(urls.network)).roads, ...rivers, ...(course ? [borderClearing(course)] : [])];
      const ask: AreaTreesAsk = {
        grid: { x0: grid.x0, y0: grid.y0, step: grid.step, nx: grid.nx, ny: grid.ny, heights: grid.heights, classes: grid.classes },
        box: play, patch: new Float32Array((await bytesOf(urls.trees)).buffer), patchBox: p.box, sinkM: 1.5,
        lanes, marginM: 4, cleared: course ? [borderClearing(course)] : null,
      };
      // (The trees worked out in a load worker (src/render/core/workerPool.ts) while the slopes' shade and the canopy
      // hull are built here; where there is none, or it failed, here after them, paced, as before: the same trees.)
      const off = offThread('areaTrees', ask).catch((e: unknown) => { console.warn(`the trees were worked out on the page: ${String(e)}`); return null; });
      // (The woods lit by the slopes they stand on, the area's grid: slopeShade.ts.)
      await paced(useSlopeShadeInPieces(grid), s.step);
      // (The woods and their ground scorched by the battle's bursts, the picture only: scorch.ts.)
      world.scorch = useScorch(p.box, woodsLine(grid));
      const hull = await paced(canopyHullInPieces(grid, play, 1.5, hullFrom), s.step);
      await s.step?.();
      const t = (await off) ?? await paced(areaTreesInPieces(ask.grid, ask.box, ask.patch, ask.patchBox, ask.sinkM, await paced(roadClearanceInPieces(lanes, ask.marginM), s.step), ask.cleared ? roadClearance(ask.cleared, 4) : undefined), s.step);
      treesMade?.(t.trees);
      const woods = await createForest(renderer, t, TREE_FILES, (x, y) => groundAt(x, y));
      world.woods = woods;
      world.areaTrees = t;
      await s.step?.();
      scene.add(woods.group, hull);
      parts.trees = [woods.group];
      parts.hull = [hull];
      info.trees = woods.stats.total;
      if (s.day) cascadeShadows(scene, sun);
    } else if (s.hull) {
      // The woods as their canopy alone, without a tree (the map room's relief bake, seen from straight above).
      const hull = await paced(canopyHullInPieces(grid, play, 1.5, hullFrom), s.step);
      hullFrom.value = 0;
      scene.add(hull);
      parts.hull = [hull];
    } else if (s.trees) {
      const stands = await treeStands(new Float32Array((await bytesOf(urls.trees)).buffer), TREE_FILES);
      world.stands = stands;
      scene.add(stands.group);
      info.trees = stands.count;
      if (s.day) cascadeShadows(scene, sun);
    }
  },
};
