/**
 * The village's pure work asked of the load's workers (in the strike video game; the owner, 2026-12-20: the load's work
 * off the page's thread): the houses' shapes, the patch's and the far villages' side by side, and the props' places
 * (src/render/houses/villageJobs.ts). Where there is no worker, or it failed, each is worked out on the page as before,
 * paced (villagePart.ts, village.ts): the same shapes and props to the bit.
 *
 * @module
 */
import { paced, type Step } from '../../core/paced';
import { offThread } from '../../core/workerPool';
import type { ShapesElsewhere } from '../../houses/village';
import type { Footprint } from '../../houses/houseTypes';
import type { EdgeBytes } from '../../houses/villageSite';
import { footprintsAsk, propHousesAsk, propSiteOf, type GroundAsk, type PropPlanAsk } from '../../houses/villageJobs';
import { propPlanInPieces } from '../../props/propPlan';
import type { PropPlace, PropSite } from '../../props/propPlacement';
import type { PatchFile } from '../../ground/patchGround';
import { bytesOf, type PatchUrls } from './patchData';

/** The houses' shapes asked of the load's workers: the patch's `near` (on `nearGround`, beside the roads of `edges`) and
 * the far villages' `far` (on `farGround`, no roads), each null if its worker failed or none can be made. */
export function shapesOffThread(near: readonly Footprint[], far: readonly Footprint[] | null, nearGround: GroundAsk, farGround: GroundAsk, edges: EdgeBytes): ShapesElsewhere {
  return (trim, level) => {
    const ask = (list: readonly Footprint[], seed: number, at: typeof level, ground: GroundAsk, roads: EdgeBytes | null) => {
      const footprints = footprintsAsk(list);
      return offThread('houseShapes', { footprints, trim, seed, level: at, ground, edges: roads }, [footprints.rings.points.buffer as ArrayBuffer, footprints.rings.starts.buffer as ArrayBuffer])
        .catch((e: unknown) => { console.warn(`the houses' shapes were worked out on the page: ${String(e)}`); return null; });
    };
    return { near: ask(near, 1985, level, nearGround, edges), far: far ? ask(far, 1986, 'near', farGround, null) : Promise.resolve(null) };
  };
}

/** The props' places (propPlan.ts) on patch `p`: its fields and plots read, its roads touching it, `houses`, `hedges`
 * and `drives`; asked of a load worker, worked out here, paced, if it fails or there is none. */
export async function propsPlanned(urls: PatchUrls, p: PatchFile, edges: EdgeBytes, houses: PropSite['houses'], hedges: NonNullable<PropSite['hedges']>, drives: NonNullable<PropSite['drives']>, step: Step): Promise<PropPlace[]> {
  const fb = await bytesOf(urls.fields), pb = await bytesOf(urls.plots);
  const pf = (p as unknown as { fields: { step: number; nx: number; ny: number; list: number[][]; edgeUnit?: number } }).fields;
  // (The area's roads touching the patch only: the area has some eighteen thousand.)
  const inBox = ([x, y]: [number, number]) => x >= p.box.x0 && y >= p.box.y0 && x <= p.box.x0 + p.box.w && y <= p.box.y0 + p.box.h;
  const roads = ((await (await fetch(urls.network)).json()) as { roads: { pts: [number, number][]; width?: number }[] }).roads.filter(r => r.pts.some(inBox));
  const ask: PropPlanAsk = {
    houses: propHousesAsk(houses), fields: { x0: p.box.x0, y0: p.box.y0, step: pf.step, n: pf.nx, ny: pf.ny, cells: fb, list: pf.list, edgeUnit: pf.edgeUnit ?? 1 },
    roads, hedges, drives, edges, plots: pb,
  };
  // (The fields' and plots' bytes, read for the props alone, and the packed rings go over; the edges are copied, the
  // page reads them still.)
  const moved = [fb.buffer, pb.buffer, ask.houses.rings.points.buffer, ask.houses.rings.starts.buffer] as ArrayBuffer[];
  return offThread('propPlan', ask, moved).catch(async (e: unknown) => {
    console.warn(`the props were placed on the page: ${String(e)}`);
    // (Read again: what went over is gone from here. In pieces, a house at a time, within the frame's budget: at once
    // it was one frame of 130 ms behind the chooser.)
    const fresh: PropPlanAsk = { ...ask, houses: propHousesAsk(houses), fields: { ...ask.fields, cells: await bytesOf(urls.fields) }, plots: await bytesOf(urls.plots) };
    return paced(propPlanInPieces(propSiteOf(fresh)), step);
  });
}
