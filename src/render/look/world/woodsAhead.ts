/**
 * The woods' trees started at the very start of a place's world build (in the strike video game; the owner,
 * 2026-12-20: the load's work off the page's thread): the trees' job (src/render/core/jobs.ts areaTreesJob) is sent to
 * a load worker as soon as the world is asked for (lookWorld.ts), from the place's own files, so it runs beside the
 * ground's build (~3 s) instead of after it; the woods' part (woodsPart.ts) then takes the trees made for its very
 * place and box, or works them out itself as before. One place's trees are kept at most (the area's millions of trees).
 *
 * @module
 */
import { decodeGrid, type AreaFile } from '../../../area/area';
import type { AreaTreesAsk } from '../../core/jobs';
import type { Place } from '../../core/patchFiles';
import { offThread } from '../../core/workerPool';
import { patchOf, type PatchFile, type PatchJson } from '../../ground/patchGround';
import type { WaterLine } from '../../ground/farRivers';
import { AREA_SPECIALS } from '../../areaSpecials';
import { borderClearing, loadBorderCourse } from '../../props/borderCourse';
import type { AreaTrees, Box, LandGrid } from '../../trees/areaForest';
import { bytesOf, gunzip, jsonOf, patchUrls, type PatchUrls } from './patchData';

/** The play area for the full-area measure: 16 x 12 km round the patch's middle `mid` (the area's frame, m; lookScene's,
 * and the trees' box where the step gives no reach). */
export const playBox = (mid: { x: number; y: number }): Box => ({ x0: mid.x - 8000, y0: mid.y - 6000, w: 16000, h: 12000 });

/** The trees' job asked for place `at` (its patch `p`, its files `urls`) over `play` on the area's grid `grid`: the
 * roads, the rivers past the patch and a table's border as the woods' corridors (roadClear.ts), the patch's baked trees. */
export async function woodsAskOf(at: Place, p: PatchFile, urls: PatchUrls, grid: LandGrid, play: Box): Promise<AreaTreesAsk> {
  // (The roads' cut corridors through the woods: no tree within a road's half width and 4 m of it, roadClear.ts;
  // a table's border cleared as one more, borderCourse.ts, for the patch's baked trees too.)
  const border = AREA_SPECIALS[at.patch]?.border, course = border ? await loadBorderCourse(border) : null;
  // (And the rivers the far ground draws on past the patch, farRivers.ts: no area tree in their water.)
  const rivers = p.rivers?.list.length ? (await jsonOf<{ lines: WaterLine[] }>(urls.water)).lines.filter(l => l.kind === 'river').map(l => ({ pts: l.pts as [number, number][], width: l.width === 20 ? 10 : l.width })) : [];
  const lanes = [...(await jsonOf<{ roads: { pts: [number, number][]; width?: number }[] }>(urls.network)).roads, ...rivers, ...(course ? [borderClearing(course)] : [])];
  return {
    grid: { x0: grid.x0, y0: grid.y0, step: grid.step, nx: grid.nx, ny: grid.ny, heights: grid.heights, classes: grid.classes },
    box: play, patch: new Float32Array((await bytesOf(urls.trees)).buffer), patchBox: p.box, sinkM: 1.5,
    lanes, marginM: 4, cleared: course ? [borderClearing(course)] : null,
  };
}

/** The key of place `at`. */
const keyOf = (at: Place) => `${at.area}/${at.patch}`;

/** The one place's trees started ahead: its place's key and the trees (null: not made off the page's thread). */
let ahead: { key: string; trees: Promise<AreaTrees | null> } | null = null;

/** The trees of place `at` (over the play box round its patch's middle) started in a load worker now, from its files;
 * any other place's started before let go. */
export function startWoodsAhead(at: Place): void {
  if (ahead?.key === keyOf(at)) return;
  const trees = (async () => {
    const urls = patchUrls(at), p = patchOf(await jsonOf<PatchJson>(urls.patchJson)), area = await jsonOf<AreaFile>(urls.groundJson);
    const grid = { ...area.grid, ...decodeGrid(area.grid, await gunzip(await (await fetch(urls.groundBin)).arrayBuffer())) };
    return offThread('areaTrees', await woodsAskOf(at, p, urls, grid, playBox({ x: p.box.x0 + p.box.w / 2, y: p.box.y0 + p.box.h / 2 })));
  })().catch((e: unknown) => { console.warn(`the trees were not started ahead: ${String(e)}`); return null; });
  ahead = { key: keyOf(at), trees };
}

/** The trees started ahead for place `at`, taken if they are over `play` (null: none were, or for another place or
 * box: the woods' part then works them out itself). */
export async function takeWoodsAhead(at: Place, play: Box): Promise<AreaTrees | null> {
  const a = ahead;
  ahead = null;
  const t = a?.key === keyOf(at) ? await a.trees : null, isOver = !!t && t.box.x0 === play.x0 && t.box.y0 === play.y0 && t.box.w === play.w && t.box.h === play.h;
  // (For the measures, read-only: whether the woods took the trees started ahead, tools/loadProfile.mjs.)
  if (typeof window !== 'undefined') ((window as unknown as { __look?: Record<string, unknown> }).__look ??= {}).treesAhead = isOver;
  return isOver ? t : null;
}
