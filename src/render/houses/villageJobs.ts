/**
 * The village's load jobs (in the strike video game; src/render/core/jobs.ts, run by the load's workers): the houses'
 * shapes (houseShapes.ts) and the props' places (propPlan.ts), each asked with plain data and its ground, road and
 * house functions rebuilt from it (heightsAt.ts, villageSite.ts) as the page builds its own, so the result is the
 * page's to the bit (tests/render/villageJobs.test.ts).
 *
 * @module
 */
import { drain } from '../core/paced';
import { farHeight, surfaceOf, type GridHeights, type Surface } from '../ground/heightsAt';
import type { HeightFn } from '../types';
import { houseShapesInPieces, type HouseLevel } from './houseShapes';
import type { Footprint, Shapes, Trim } from './houseTypes';
import { cellOf, houseEdgeOf, packRings, roadEdgeOf, unpackRings, type EdgeBytes, type Rings } from './villageSite';
import { propPlanInPieces } from '../props/propPlan';
import type { PropPlace, PropSite } from '../props/propPlacement';

/** What a job hands back: its value and the buffers moved with it. */
interface JobAnswer<T> { value: T; transfer: ArrayBuffer[] }

/** The ground a job's houses stand on: the patch's surface, or the far ground over it where `far` is given. */
export interface GroundAsk { surface: Surface; far: GridHeights | null }

/** The ground's height function of `g`, as the page makes it (lookScene.ts's `bilinear`, villagePart.ts's `farAt`). */
function groundOf(g: GroundAsk): HeightFn {
  const surface = surfaceOf(g.surface);
  return g.far ? farHeight(g.far, g.surface, surface) : surface;
}

/** Footprints as a message carries them: their rings packed, the rest as it is. */
interface FootprintsAsk { rings: Rings; facts: Omit<Footprint, 'ring'>[] }

/** `list` packed for a job. */
export function footprintsAsk(list: readonly Footprint[]): FootprintsAsk {
  return { rings: packRings(list.map(f => f.ring)), facts: list.map(f => { const rest: Partial<Footprint> = { ...f }; delete rest.ring; return rest as Omit<Footprint, 'ring'>; }) };
}

/** The footprints of `a`. */
function footprintsOf(a: FootprintsAsk): Footprint[] {
  const rings = unpackRings(a.rings);
  return a.facts.map((f, k) => ({ ring: rings[k]!, ...f }));
}

/** The houses' shapes asked for (village.ts createVillage): the footprints, the trim sheet, the seed and level, the
 * ground (none: the map's base) and the roads' edges (none: no street sides). */
interface HouseShapesAsk { footprints: FootprintsAsk; trim: Trim; seed: number; level: HouseLevel; ground: GroundAsk | null; edges: EdgeBytes | null }

/** The houses' shapes (houseShapes.ts), worked out at once, their arrays handed back. */
export function houseShapesJob(ask: HouseShapesAsk): JobAnswer<Shapes> {
  const value = drain(houseShapesInPieces(footprintsOf(ask.footprints), ask.trim, ask.seed, ask.ground ? groundOf(ask.ground) : undefined, ask.edges ? roadEdgeOf(ask.edges) : undefined, ask.level));
  const arrays = [value.position, value.normal, value.tangent, value.rect, value.tile, value.tint, value.info, value.size, value.index];
  return { value, transfer: arrays.map(a => a.buffer as ArrayBuffer) };
}

/** The props' places asked for (villagePart.ts): PropSite's data, its houses' rings packed, and the bytes its road,
 * house and plot functions read (edges.bin, plots.bin on the same grid). */
export interface PropPlanAsk extends Omit<PropSite, 'houses' | 'roadAt' | 'houseAt' | 'plotAt'> {
  houses: { rings: Rings; facts: { index: number; isBarn: boolean }[] };
  edges: EdgeBytes; plots: Uint8Array;
}

/** `site`'s houses packed for a job. */
export function propHousesAsk(houses: PropSite['houses']): PropPlanAsk['houses'] {
  return { rings: packRings(houses.map(h => h.ring)), facts: houses.map(h => ({ index: h.index, isBarn: h.isBarn })) };
}

/** The site of `ask`, its functions rebuilt (as villagePart.ts makes them). */
export function propSiteOf(ask: PropPlanAsk): PropSite {
  const rings = unpackRings(ask.houses.rings), cell = cellOf(ask.edges), pb = ask.plots, edges = ask.edges;
  return {
    fields: ask.fields, roads: ask.roads, ...(ask.hedges ? { hedges: ask.hedges } : {}), ...(ask.drives ? { drives: ask.drives } : {}), houses: ask.houses.facts.map((h, k) => ({ index: h.index, ring: rings[k]!, isBarn: h.isBarn })),
    roadAt: roadEdgeOf(edges), houseAt: houseEdgeOf(edges), plotAt: (x, y) => pb[cell(x, y)]!,
  };
}

/** The props' places (propPlan.ts), worked out at once. */
export function propPlanJob(ask: PropPlanAsk): JobAnswer<PropPlace[]> {
  return { value: drain(propPlanInPieces(propSiteOf(ask))), transfer: [] };
}
