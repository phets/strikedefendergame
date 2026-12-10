/**
 * The hi-fi patch's trees and plots (a video game's terrain, tools/bake/patch.ts): the trees placed by trees.ts (the
 * woods, tree lines along tracks, minor roads and streams, the map's own trees), clear of roads, houses and water; and
 * the houses' plots by plots.ts on the weights' grid.
 *
 * Render-only: the rules never read it.
 *
 * @module
 */

import { seeded } from './fields.ts';
import { placeTrees, type TreeInputs } from './trees.ts';
import { plots } from './plots.ts';
import { M, WSTEP, type Box, type Raw } from './patchGrid.ts';
import { waterWidth, type EdgeFields } from './patchFields.ts';

/** The patch's trees (trees.ts) as x, y, z, scale, turn, variant: the woods of `natural`, tree lines along the tracks,
 * minor roads and streams, the map's own trees; clear of roads (`roadClear` m from a road's edge), houses and water by
 * the distance fields. */
export function patchTrees(raw: Raw, box: Box, natural: Uint8Array, e: EdgeFields, waterArea: Float32Array, heightAt: (x: number, y: number) => number, fruit: { x: number; y: number }[], roadClear: number): Float32Array {
  const n = box.w / WSTEP + 1, ny = box.h / WSTEP + 1, cellOf = (x: number, y: number) => {
    const i = Math.round((x - box.x0) / WSTEP), j = Math.round((y - box.y0) / WSTEP);
    return i < 0 || j < 0 || i >= n || j >= ny ? -1 : j * n + i;
  };
  const isClear = (x: number, y: number, fromHouses: number) => {
    const c = cellOf(x, y);
    return c >= 0 && e.roads.dist[c]! - e.roads.half[c]! > roadClear && e.houses[c]! > fromHouses && e.water.dist[c]! - e.water.half[c]! > 1 && waterArea[c]! > 1.5;
  };
  const list = placeTrees({ n, ny, step: WSTEP, x0: box.x0, y0: box.y0, isForest: c => natural[c] === M.forest, heightAt, isClear, lines: treeLines(raw), single: singleTrees(raw), fruit }, seeded(1985));
  const out = new Float32Array(list.length * 6);
  list.forEach((t, k) => out.set([t.x, t.y, t.z, t.scale, t.turn, t.variant], 6 * k));
  return out;
}

/** The tree lines (trees.ts): along the tracks, the minor roads, the streams and the rivers. */
function treeLines(raw: Raw): TreeInputs['lines'] {
  const lines: TreeInputs['lines'] = [];
  for (const t of raw.tiles) for (const l of t.lines) {
    if (l.kind === 'road' && l.cls === 'track') lines.push({ pts: l.pts, offset: l.width / 2 + 2.5, every: [9, 14], share: 0.4, broadleaf: true });
    else if (l.kind === 'road' && (l.cls === 'tertiary' || l.cls === 'unclassified' || l.cls === 'secondary')) lines.push({ pts: l.pts, offset: l.width / 2 + 4, every: [11, 15], share: 0.45, broadleaf: true });
    else if (l.kind === 'stream' && l.cls !== 'canal') lines.push({ pts: l.pts, offset: Math.max(1.5, l.width) / 2 + 2, every: [5, 9], share: 0.7, broadleaf: false });
    else if (l.kind === 'river') lines.push({ pts: l.pts, offset: waterWidth(l) / 2 + 2.5, every: [6, 10], share: 0.6, broadleaf: false });
  }
  return lines;
}

/** The map's own single trees (the dump's `trees`). */
function singleTrees(raw: Raw): TreeInputs['single'] {
  const single: TreeInputs['single'] = [];
  for (const t of raw.tiles) {
    const pts = t.trees?.pts ?? [];
    for (let k = 0; k < pts.length / 3; k++) single.push({ x: pts[3 * k]!, y: pts[3 * k + 1]!, conifer: t.trees!.kinds[k] === 0 });
  }
  return single;
}

/** Each weight cell's house (its index in the dump's buildings, from 1; 0 none): the cells whose centre lies in the
 * house's footprint. */
function houseCells(raw: Raw, box: Box, n: number, ny: number): Int32Array {
  const houseOf = new Int32Array(n * ny);
  let index = 0;
  for (const t of raw.tiles) for (const b of t.buildings) {
    index++;
    const r = b.ring, m = r.length / 2;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let k = 0; k < m; k++) { x0 = Math.min(x0, r[2 * k]!); x1 = Math.max(x1, r[2 * k]!); y0 = Math.min(y0, r[2 * k + 1]!); y1 = Math.max(y1, r[2 * k + 1]!); }
    const i0 = Math.max(0, Math.floor((x0 - box.x0) / WSTEP)), i1 = Math.min(n - 1, Math.ceil((x1 - box.x0) / WSTEP));
    const j0 = Math.max(0, Math.floor((y0 - box.y0) / WSTEP)), j1 = Math.min(ny - 1, Math.ceil((y1 - box.y0) / WSTEP));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = box.x0 + i * WSTEP, y = box.y0 + j * WSTEP;
      let ins = false;
      for (let k = 0, p = m - 1; k < m; p = k++) { const ax = r[2 * p]!, ay = r[2 * p + 1]!, bx = r[2 * k]!, by = r[2 * k + 1]!; if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) ins = !ins; }
      if (ins) houseOf[j * n + i] = index;
    }
  }
  return houseOf;
}

/** The houses' plots (plots.ts) on the weights' grid: open meadow round the houses, each house's footprint cells; the
 * old town's middle `church`. */
export function patchPlots(raw: Raw, box: Box, natural: Uint8Array, fieldOf: Uint16Array, e: EdgeFields, waterArea: Float32Array, n: number, ny: number, church: { x: number; y: number }): ReturnType<typeof plots> {
  const houseOf = houseCells(raw, box, n, ny), roadEdge = new Float32Array(n * ny);
  for (let c = 0; c < n * ny; c++) roadEdge[c] = e.roads.dist[c]! - e.roads.half[c]!;
  const open = (c: number) => natural[c] === M.meadow && !fieldOf[c] && e.water.dist[c]! - e.water.half[c]! > 1 && waterArea[c]! > 1;
  return plots({ n, ny, step: WSTEP, x0: box.x0, y0: box.y0, open, roadEdge, houseOf, church }, seeded(1961));
}
