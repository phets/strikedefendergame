/**
 * The dams on a patch (a video game's terrain; the owner's Ecker dam, 2026-12-01: "Is this supposed to be a dam?"):
 * OpenStreetMap's `waterway=dam` areas, the wall's footprint, laid into the patch's ground for 3D Models' wall to stand
 * on. The survey's model and OSM's water area both stop short of a wall: the reservoir ended at a meadow, a grass bank
 * where the wall should be.
 *
 * - The reservoir is filled out to the wall: the ground beside the water, no higher than its level and reached from it
 *   without crossing the wall, is water at the level; the water runs EDGE_UNDER m under the wall (at the crest's height,
 *   inside the wall), so its shore and foam are hidden by the wall's face.
 * - The rest of the footprint is the crest's height (OSM's `ele`), the crest road's ground for the units on it, in the
 *   crest's material (no wood grows on it).
 *
 * Pure: the patch's heights and material cells in, changed in place.
 *
 * @module
 */

import type { ModelUnder } from './damModels.ts';

/** A dam: its footprint (x, y pairs, m, the area's frame) and its crest's height, m. */
export interface Dam { id: number; name?: string; ring: [number, number][]; crest: number }

/** How far the water runs under the wall, m; how near the dam the reservoir's level is read, m; how far round the
 * footprint the water may fill, m; how much higher than the level the ground it fills may be, m; how far below a dam's
 * model the ground is cut, m. */
export const DAM_WATER = { edgeUnder: 4, levelReach: 300, fillReach: 120, rise: 1, cut: 0.5 } as const;

/** Whether (x, y) lies inside `ring`. */
export function insideRing(x: number, y: number, ring: readonly [number, number][]): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!, [xj, yj] = ring[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** The ground a patch is made of: its box's corner (m), its heights (`hn` a side, `hstep` m apart) and its material
 * cells (`wn` a side, `wstep` m apart; `water` the water's material, `crest` the crest's). */
export interface PatchGround { x0: number; y0: number; heights: Float32Array; hn: number; hstep: number; ids: Uint8Array; wn: number; wstep: number; water: number; crest: number }

/** Dam `d` laid into patch ground `p` (the module comment): the reservoir's level found, the water filled out to the
 * wall and under it, the footprint raised to the crest. The level, or null where no water lies near the dam. */
export function layDam(p: PatchGround, d: Dam, model?: ModelUnder): number | null {
  const { wn, wstep, ids, water } = p, xs = d.ring.map(q => q[0]), ys = d.ring.map(q => q[1]);
  const bx0 = Math.min(...xs), bx1 = Math.max(...xs), by0 = Math.min(...ys), by1 = Math.max(...ys), mx = (bx0 + bx1) / 2, my = (by0 + by1) / 2;
  const cellX = (i: number) => p.x0 + i * wstep, cellY = (j: number) => p.y0 + j * wstep;
  const hAt = (x: number, y: number) => {
    const fx = Math.min(p.hn - 1.001, Math.max(0, (x - p.x0) / p.hstep)), fy = Math.min(p.hn - 1.001, Math.max(0, (y - p.y0) / p.hstep)), i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, k = j * p.hn + i, h = p.heights;
    return (h[k]! * (1 - u) + h[k + 1]! * u) * (1 - v) + (h[k + p.hn]! * (1 - u) + h[k + p.hn + 1]! * u) * v;
  };
  // The level: the middle of the water's heights near the dam.
  const r = Math.ceil(DAM_WATER.levelReach / wstep), ci = Math.round((mx - p.x0) / wstep), cj = Math.round((my - p.y0) / wstep), levels: number[] = [];
  for (let j = Math.max(0, cj - r); j <= Math.min(wn - 1, cj + r); j++) for (let i = Math.max(0, ci - r); i <= Math.min(wn - 1, ci + r); i++) if (ids[j * wn + i] === water) levels.push(hAt(cellX(i), cellY(j)));
  if (!levels.length) return null;
  levels.sort((a, b) => a - b);
  const level = levels[Math.floor(levels.length / 2)]!;
  // The cells round the footprint the fill may reach, and the footprint's own.
  const m = DAM_WATER.fillReach, i0 = Math.max(0, Math.floor((bx0 - m - p.x0) / wstep)), i1 = Math.min(wn - 1, Math.ceil((bx1 + m - p.x0) / wstep));
  const j0 = Math.max(0, Math.floor((by0 - m - p.y0) / wstep)), j1 = Math.min(wn - 1, Math.ceil((by1 + m - p.y0) / wstep));
  // (With the dam's model (damModels.ts): its holding wall the footprint, the water's barrier; without, OSM's ring.)
  const isFoot = model ? (i: number, j: number) => model.holds[j * wn + i] === 1 : (i: number, j: number) => insideRing(cellX(i), cellY(j), d.ring);
  // The fill: from the water, over ground no higher than the level (and its rise), never into the footprint (so never
  // past the wall to the valley below it).
  const filled = new Uint8Array(wn * wn), queue: number[] = [];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (ids[j * wn + i] === water && !isFoot(i, j)) { filled[j * wn + i] = 1; queue.push(j * wn + i); }
  while (queue.length) {
    const c = queue.pop()!, i = c % wn, j = (c - i) / wn;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const ii = i + a, jj = j + b, k = jj * wn + ii;
      if (ii < i0 || ii > i1 || jj < j0 || jj > j1 || filled[k] || isFoot(ii, jj) || hAt(cellX(ii), cellY(jj)) > level + DAM_WATER.rise) continue;
      filled[k] = 1; queue.push(k);
    }
  }
  // The water EDGE_UNDER m into the footprint from the filled side; the rest of the footprint the crest.
  const under = Math.ceil(DAM_WATER.edgeUnder / wstep), foot = new Uint8Array(wn * wn);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    if (!isFoot(i, j)) continue;
    let nearWater = false;
    for (let b = -under; b <= under && !nearWater; b++) for (let a = -under; a <= under && !nearWater; a++) { const k = (j + b) * wn + i + a; if (filled[k] && !isFoot(i + a, j + b)) nearWater = true; }
    foot[j * wn + i] = nearWater ? 2 : 1;
  }
  for (let c = 0; c < wn * wn; c++) if (filled[c] || foot[c] === 2) ids[c] = water; else if (foot[c] === 1 || (model && model.under[c]! < Infinity)) ids[c] = p.crest;
  // The heights: the filled water at the level; the whole footprint at the crest, its strip of water too (hidden under
  // the wall; at the level, the crest's walkway along the footprint's upstream edge, the column's road over the Ecker
  // dam, was drawn 5 m down in it, 2026-12-01).
  // With the model: the water and its strip at the level, and under the rest of the model the ground cut CUT m below its
  // lowest point there (the wall stands in a gap down to its own foot; the terrain drawn as the wall, a smeared white
  // cliff, was "absolutely dreadful", the owner, 2026-12-01).
  const step = p.hstep / wstep;
  for (let j = 0; j < p.hn; j++) for (let i = 0; i < p.hn; i++) {
    const c = Math.min(wn - 1, Math.round(j * step)) * wn + Math.min(wn - 1, Math.round(i * step)), k = j * p.hn + i;
    if (model) {
      if (filled[c] || foot[c] === 2) p.heights[k] = level;
      else if (model.under[c]! < Infinity) p.heights[k] = Math.min(p.heights[k]!, model.under[c]! - DAM_WATER.cut);
    } else if (foot[c]) p.heights[k] = d.crest;
    else if (filled[c]) p.heights[k] = level;
  }
  return level;
}
