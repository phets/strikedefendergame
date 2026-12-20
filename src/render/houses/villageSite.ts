/**
 * What the village's houses and props read of the patch's bakes, as plain functions of plain data (in the strike video
 * game): the distance to a road's edge and the cells of edges.bin, plots.bin and fields.bin (one 2 m grid), and the
 * buildings' outlines packed into one array. No three here, so the load's workers (villageJobs.ts) rebuild the very
 * functions the page uses (src/render/look/world/villagePart.ts) from the same bytes.
 *
 * @module
 */
import { isInBox, type PatchBox } from '../../area/patchBox';
import type { HeightFn } from '../types';

/** The patch's 2 m bake (edges.bin RGBA8: a road's centre distance, its half width, its kind, a house's signed
 * distance), its grid's box, counts and spacing, m (patch.json's weights grid). */
export interface EdgeBytes { bytes: Uint8Array; box: PatchBox; nx: number; ny: number; step: number }

/** How far off the patch its edges' bake is read no more, m, and the road edge's distance given beyond it: none near. */
const OFF_EDGES = 100;

/** The first byte of the cell of the 2 m grid at (x, y), clamped to it (four bytes a cell). */
export function cellOf(e: Omit<EdgeBytes, 'bytes'>): (x: number, y: number) => number {
  const { box, nx, ny, step } = e;
  return (x, y) => 4 * (Math.min(ny - 1, Math.max(0, Math.round((y - box.y0) / step))) * nx + Math.min(nx - 1, Math.max(0, Math.round((x - box.x0) / step))));
}

/** The distance to the nearest road's edge, m (edges.bin R − G, tenths of a metre), for the houses' street sides. */
export function roadEdgeOf(e: EdgeBytes): HeightFn {
  const { bytes: eb, box, nx: en, ny: eny, step: es } = e;
  const near = { x0: box.x0 - OFF_EDGES, y0: box.y0 - OFF_EDGES, w: box.w + 2 * OFF_EDGES, h: box.h + 2 * OFF_EDGES };
  return (x, y) => {
    // (Well off the patch, its edges' bake has nothing: no road's edge near, as the far villages' houses are drawn. A
    // house of the patch's at its edge reads its edge's cells as before.)
    if (!isInBox(near, x, y)) return OFF_EDGES;
    const i = Math.min(en - 1, Math.max(0, Math.round((x - box.x0) / es))), j = Math.min(eny - 1, Math.max(0, Math.round((y - box.y0) / es))), k = 4 * (j * en + i);
    return (eb[k]! - eb[k + 1]!) / 10;
  };
}

/** The signed distance to the nearest house's wall, m (edges.bin A, tenths of a metre over −12.8 m). */
export function houseEdgeOf(e: EdgeBytes): HeightFn {
  const cell = cellOf(e), eb = e.bytes;
  return (x, y) => eb[cell(x, y) + 3]! / 10 - 12.8;
}

/** Outlines packed for a worker: every ring's points one after another, and where each starts (the last its end). (A
 * ring of the area's buildings is a view into the whole of buildings.bin, which a message would copy for each; in
 * doubles, so any ring comes back as it went.) */
export interface Rings { points: Float64Array; starts: Uint32Array }

/** `rings` packed into one array. */
export function packRings(rings: readonly ArrayLike<number>[]): Rings {
  const starts = new Uint32Array(rings.length + 1);
  for (let k = 0; k < rings.length; k++) starts[k + 1] = starts[k]! + rings[k]!.length;
  const points = new Float64Array(starts[rings.length]!);
  rings.forEach((r, k) => points.set(r, starts[k]!));
  return { points, starts };
}

/** The rings of `r`, each a view into its one array. */
export function unpackRings(r: Rings): Float64Array[] {
  return Array.from({ length: r.starts.length - 1 }, (_, k) => r.points.subarray(r.starts[k]!, r.starts[k + 1]!));
}
