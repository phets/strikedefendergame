/**
 * The load's pure jobs run off the page's thread (in the strike video game; the owner, 2026-12-20: "We definitely need
 * to do this, even before it becomes a desktop app"): each job takes plain data (numbers, arrays, typed arrays, as
 * postMessage copies them) and returns (or settles to) its result with the buffers to hand back (transferred, not copied). The worker
 * (jobWorker.ts) and the page's own fallback (workerPool.ts) run the very same function, so a job's result is the same
 * to the bit wherever it ran.
 *
 * @module
 */
import { areaTreesInPieces, type AreaTrees, type Box, type LandGrid } from '../trees/areaForest';
import { roadClearance } from '../trees/roadClear';
import { drain } from './paced';
import { crownsCover, woodsCover } from '../marks/woodsCover';
import { dirtAtlasPixels } from '../units/explosions/dirtPixels';
import { houseShapesJob, propPlanJob } from '../houses/villageJobs';

/** A road, river or cleared strip as the woods' corridors take it (roadClear.ts): its points (x, y, m), its width, m. */
interface Lane { pts: readonly (readonly [number, number])[]; width?: number }

/** The area's trees asked for (woodsPart.ts): areaForest.ts's inputs as data, the corridors as their lines. */
export interface AreaTreesAsk {
  /** The area's 30 m grid (heights and land cover). */
  grid: LandGrid;
  /** The box the trees fill, and the patch's baked trees (trees.bin) with the patch's box. */
  box: Box; patch: Float32Array; patchBox: Box;
  /** How far below the 30 m heights the trees stand, m (as the backdrop lies). */
  sinkM: number;
  /** The roads, rivers and border strip the land cover's woods keep off, by their half width and `marginM`. */
  lanes: Lane[]; marginM: number;
  /** The strips cleared since the patch's bake (its baked trees left off them, by 4 m), or null. */
  cleared: Lane[] | null;
}

/** What a job hands back: its value and the buffers moved with it. */
interface JobAnswer<T> { value: T; transfer: ArrayBuffer[] }

/** The area's trees (areaForest.ts areaTrees, its corridors from roadClear.ts), worked out at once. */
export function areaTreesJob(ask: AreaTreesAsk): JobAnswer<AreaTrees> {
  const isClear = roadClearance(ask.lanes, ask.marginM), cleared = ask.cleared ? roadClearance(ask.cleared, 4) : undefined;
  const value = drain(areaTreesInPieces(ask.grid, ask.box, ask.patch, ask.patchBox, ask.sinkM, isClear, cleared));
  return { value, transfer: [value.trees.buffer as ArrayBuffer, value.start.buffer as ArrayBuffer] };
}

/** The marks' covers asked for from the drawn trees (markLayer.ts startWoods): the trees (x, y, z, scale, turn,
 * variant each), the marks' square (x0, y0, size, m) and each cover's side, cells. */
interface TreeCoversAsk { trees: Float32Array; box: { x0: number; y0: number; size: number }; woodsSide: number; crownsSide: number }

/** The closed woods' footprint and every crown's (woodsCover.ts), worked out at once. */
export async function treeCoversJob(ask: TreeCoversAsk): Promise<JobAnswer<{ woods: Uint8Array; crowns: Uint8Array }>> {
  const woods = await woodsCover(ask.trees, ask.box, ask.woodsSide), crowns = await crownsCover(ask.trees, ask.box, ask.crownsSide);
  return { value: { woods, crowns }, transfer: [woods.buffer as ArrayBuffer, crowns.buffer as ArrayBuffer] };
}

/** The blasts' dirt atlas's texels (dirtPixels.ts), asked for with nothing. */
export function dirtAtlasJob(): JobAnswer<Uint8Array> {
  const value = dirtAtlasPixels();
  return { value, transfer: [value.buffer as ArrayBuffer] };
}

/** Every job by its name. */
export const JOBS = { areaTrees: areaTreesJob, treeCovers: treeCoversJob, dirtAtlas: dirtAtlasJob, houseShapes: houseShapesJob, propPlan: propPlanJob } as const;

/** A job's name. */
export type JobName = keyof typeof JOBS;

/** What a job of `K` is asked. */
export type JobAsk<K extends JobName> = Parameters<(typeof JOBS)[K]>[0];

/** What a job of `K` returns. */
export type JobValue<K extends JobName> = Awaited<ReturnType<(typeof JOBS)[K]>>['value'];
