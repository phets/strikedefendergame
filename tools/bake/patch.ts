/**
 * The look trial's patch (the engine track's scope, steps 1 on): a 2 × 2 km square round Geisa baked for the picture
 * from the dump of the old game's tiles (dump.mjs, with their ground meshes) and the shipped 30 m grid:
 *
 * - `heights.bin`: the ground every HSTEP m, Catmull-Rom from the 30 m grid (it passes through every grid height, so
 *   the picture stands where the rules do, the area's truth), as 32-bit floats, rows south to north;
 * - `weights.bin`: each ground material's share every WSTEP m, two RGBA8 layers (eight channels, MATERIALS in order),
 *   rasterised from the meshes' land-cover triangles (whose edges follow the map's own), with the roads, the water
 *   and the buildings' yards painted over them, then softened over a few metres and broken by noise so no border is
 *   a straight pixel line;
 * - `fields.bin`: the farmland's fields every WSTEP m (fields.ts): each cell's field (two bytes) and its distance to
 *   the field's edge (m), RGBA8; the fields' crops, directions, tints and stages in patch.json;
 * - `patch.json`: the box, the steps, the materials and their sources, the fields.
 *
 * Render-only: the rules never read it.
 *
 * Its subjects: patchGrid.ts (heights, materials, weights, wetness), patchFields.ts (the distance fields, water,
 * gateways, the rivers' banks), patchTrees.ts (trees, plots); fields.ts splits the farmland.
 *
 *   node tools/bake/patch.ts <raw.json> <area folder> <out folder>
 *
 * @module
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { COLLECTIVE, CROPS, SMALL_STRIPS, splitFields } from './fields.ts';
import { VARIANTS } from './trees.ts';
import { USE } from './plots.ts';
import { COAST, GEISA, gridHeights, HSTEP, INLAND, M, materialIds, MATERIALS, SAND, smoothHeight, softWeights, wetness, WSTEP, type Box, type Cover, type Grid, type Raw } from './patchGrid.ts';
import { blocked, edgeFields, gateways, levelRiverBanks, REACH, waterAreaDistance, type EdgeFields } from './patchFields.ts';
import { patchPlots, patchTrees } from './patchTrees.ts';
import { carveCourses, nearestCourse, riverLines, setLevels, type Course } from './riverCourse.ts';
import { fieldsBySide, westOf } from './patchSides.ts';
import { boxFile, countsFile, patchBox, type CountsFile } from '../../src/area/patchBox.ts';

export { GEISA, HSTEP, MATERIALS, smoothHeight, WSTEP, type Box } from './patchGrid.ts';

/** Geisa's church (the old town's middle), the area's frame. */
const GEISA_CHURCH = { x: 705, y: -4459 } as const;
/** A patch with no old town's stand-in middle: so far off that no plot is in its reach. */
const NO_TOWN = { x: 1e9, y: 1e9 } as const;

/** What a patch is baked by: its box, its old town's middle, its land classes' materials (INLAND or COAST) and the
 * materials it lists, and how far its trees stand from a road's edge (m: 2.5, Geisa's and Lübeck's, or the area config's
 * `treesFromRoads`, the Harz's forest roads: a cut corridor that shows from above, the lead's hairpins of 2026-11-30). */
interface Setting { box: Box; church: { x: number; y: number }; ofClass: Record<number, number>; materials: readonly { id: string; source: string }[]; roadClear: number }

/** The patch's setting: Geisa's without a cover, else the cover's. */
function settingOf(cover?: Cover): Setting {
  return {
    box: cover ? patchBox(cover.box) : GEISA, church: cover ? cover.church ?? NO_TOWN : GEISA_CHURCH, ofClass: cover && !cover.inland ? COAST : INLAND,
    materials: cover && !cover.inland ? MATERIALS.map(m => (m.id === 'rock' ? SAND : m)) : MATERIALS, roadClear: cover?.treesFromRoads ?? 2.5,
  };
}

/** The patch's heights every HSTEP m from the area's 30 m grid in `areaDir` (ground.json and ground.bin), and the
 * grid's own height reader. */
function patchHeights(areaDir: string, box: Box): { hn: number; hny: number; heights: Float32Array; heightOf: (x: number, y: number) => number } {
  const g = (JSON.parse(readFileSync(`${areaDir}/ground.json`, 'utf8')) as { grid: Grid }).grid, h = gridHeights(g, gunzipSync(readFileSync(`${areaDir}/ground.bin`)));
  const hn = box.w / HSTEP + 1, hny = box.h / HSTEP + 1, heights = new Float32Array(hn * hny);
  for (let j = 0; j < hny; j++) for (let i = 0; i < hn; i++) heights[j * hn + i] = smoothHeight(g, h, box.x0 + i * HSTEP, box.y0 + j * HSTEP);
  return { hn, hny, heights, heightOf: (x: number, y: number) => smoothHeight(g, h, x, y) };
}

/** The distance fields as bytes: edges.bin (roads, houses) and edges2.bin (water, gateways, water areas), RGBA8. */
function edgeBytes(edges: EdgeFields, bare: Uint8Array, waterArea: Float32Array): [Uint8Array, Uint8Array] {
  const cells = waterArea.length, e1 = new Uint8Array(cells * 4), e2 = new Uint8Array(cells * 4), tenth = (v: number) => Math.min(255, Math.round(v * 10));
  for (let c = 0; c < cells; c++) {
    e1.set([tenth(edges.roads.dist[c]!), tenth(edges.roads.half[c]!), edges.roads.kind[c]!, tenth(edges.houses[c]! + 12.8)], 4 * c);
    // (Past a line's reach its distance is stored as 25.5, more than the reach: the shader takes a mapped water area's
    // edge only where no line is within the reach, `waterD > 25`, and 25.0 failed it, so no area showed.)
    e2.set([edges.water.dist[c]! >= REACH ? 255 : tenth(edges.water.dist[c]!), tenth(edges.water.half[c]!), bare[c]!, tenth(waterArea[c]! + 12.8)], 4 * c);
  }
  return [e1, e2];
}

/** The hedges' runs as one array: per run its point count, then x, y, z per point. */
function hedgeRuns(runs: number[][], heightOf: (x: number, y: number) => number): Float32Array {
  const hedges = new Float32Array(runs.reduce((n, r) => n + 1 + (r.length / 2) * 3, 0));
  let hk = 0;
  for (const r of runs) {
    hedges[hk++] = r.length / 2;
    for (let k = 0; k < r.length; k += 2) { hedges.set([r[k]!, r[k + 1]!, heightOf(r[k]!, r[k + 1]!)], hk); hk += 3; }
  }
  return hedges;
}

/** Dump `raw` with its river lines standing as `courses`' lines (their heights the ground's), its other lines as they are. */
function withCourses(raw: Raw, courses: readonly Course[], heightOf: (x: number, y: number) => number): Raw {
  if (!courses.length) return raw;
  const lines = courses.map(c => {
    const pts: number[] = [];
    for (let k = 0; k < c.pts.length; k += 3) pts.push(c.pts[k]!, c.pts[k + 1]!, heightOf(c.pts[k]!, c.pts[k + 1]!));
    return { kind: 'river', cls: 'river', width: 2 * c.half, bridge: false, pts };
  });
  return { ...raw, tiles: raw.tiles.map((t, k) => ({ ...t, lines: [...t.lines.filter(l => l.kind !== 'river'), ...(k === 0 ? lines : [])] })) };
}

/** The patch's heights (HSTEP m cells, `n` a row, `ny` rows from `box`'s corner) read bilinear at (x, y). */
function surface(heights: Float32Array, box: Box, n: number, ny: number): (x: number, y: number) => number {
  return (x, y) => {
    const gx = Math.min(n - 1.001, Math.max(0, (x - box.x0) / HSTEP)), gy = Math.min(ny - 1.001, Math.max(0, (y - box.y0) / HSTEP));
    const i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j, k = j * n + i;
    return (heights[k]! * (1 - u) + heights[k + 1]! * u) * (1 - v) + (heights[k + n]! * (1 - u) + heights[k + n + 1]! * u) * v;
  };
}

/** Writes patch.json into `outDir`: the box, the steps, the materials, the files' layouts, the fields' list. `h` and
 * `w`: the heights' and the weights' cell counts as the file gives them (src/area/patchBox.ts). */
function writePatchJson(outDir: string, s: Setting, cover: Cover | undefined, h: CountsFile, w: CountsFile, fields: ReturnType<typeof splitFields>, rivers: readonly Course[]): void {
  writeFileSync(`${outDir}/patch.json`, JSON.stringify({ version: 'patch-3', edges: { step: WSTEP, ...w, roads: 'edges.bin RGBA8: road centre distance, half-width (0.1 m), kind (1 asphalt, 2 unpaved, 3 track, 4 concrete), house signed distance (0.1 m, +12.8 m)', water: 'edges2.bin RGBA8: water centre distance, half-width (0.1 m), gateways bare soil (0-255), water area signed distance (0.1 m, +12.8 m)' }, box: boxFile(s.box), ...(cover ? { oldTown: cover.church } : {}), heights: { step: HSTEP, ...h }, weights: { step: WSTEP, ...w, layers: 2 }, materials: s.materials,
    trees: { file: 'trees.bin Float32: x, y, z, scale, turn, variant per tree', variants: VARIANTS },
    plots: { file: 'plots.bin RGBA8: use (0 none, 1 lawn, 2 yard, 3 vegetable beds, 4 orchard grass), plot hash, distance to the plot edge (0.1 m), spare', uses: USE, hedges: 'hedges.bin Float32: runs, each its point count then x, y, z per point' },
    fields: { step: WSTEP, ...w, cells: 'RGBA8: field id low, high, edge distance (1/8 m), wetness (0-255)', edgeUnit: 1 / 8, crops: CROPS.map(c => c.id), list: fields.fields.map(f => [f.crop, Math.round(f.angle * 1000) / 1000, Math.round(f.tint * 100) / 100, Math.round(f.stage * 100) / 100]) },
    ...(rivers.length ? { rivers: { about: 'each river: its half width, m, and its course every 4 m: x, y, the water level (m), riverCourse.ts', list: rivers.map(r => ({ half: r.half, pts: r.pts.map(v => Math.round(v * 100) / 100) })) } } : {}) }, null, 1));
}

/** The patch's files from dump `raw` and the area in `areaDir`, into `outDir`: Geisa's, or with `id`, the dump's
 * patch of that id (its `cover`: box, farming, old town). */
export function makePatch(raw: Raw, areaDir: string, outDir: string, id?: string): Record<string, number> {
  const cover = id === undefined ? undefined : raw.cover?.find(c => c.id === id);
  if (id !== undefined && !cover) throw new Error(`the dump has no patch ${id}: ${(raw.cover ?? []).map(c => c.id).join(', ')}`);
  const s = settingOf(cover), box = s.box, { hn, hny, heights, heightOf } = patchHeights(areaDir, box);
  const wn = box.w / WSTEP + 1, wny = box.h / WSTEP + 1, ids = materialIds(raw, box, s.ofClass, cover);
  // Mapped water areas (the river's own area, ponds) are drawn by their own signed distance, crisp; in the soft weights
  // they are meadow, so no blue smears past their banks.
  const waterArea = waterAreaDistance(ids, wn, wny), natural = ids.map(v => (v === M.water ? M.meadow : v)), weights = softWeights(natural, wn, wny);
  // The rivers' courses (riverCourse.ts, a table's): their map lines rounded and resampled, drawing the rivers' water.
  // Everything else is baked from the map's own lines as before, so the ground away from the rivers is unchanged.
  const rivers = cover ? riverLines(raw, box) : [];
  // (The banks levelled along the rivers' lines outside the mapped water areas: inside one, the line would carve a groove.)
  levelRiverBanks(raw, box, heights, hn, hny, cover ? waterArea : undefined, wn, wny, rivers.length > 0);
  // (Then each course's water level from its banks, and its channel carved.)
  setLevels(rivers, surface(heights, box, hn, hny));
  carveCourses(rivers, box, heights, hn, hny, HSTEP);
  // The fields (fields.ts): by the patch's side of the 1985 line (Geisa's the collective farms'); cut by the roads and
  // water.
  // (A patch the line crosses, its cover's `sides`: each side its own way, patchSides.ts.)
  const farm = blocked(raw, box, ids), cells = new Uint8Array(wn * wny * 4), farming = cover?.farming === 'strips' ? SMALL_STRIPS : COLLECTIVE;
  const fields = cover?.sides ? fieldsBySide(farm, westOf(cover.sides, { x0: box.x0, y0: box.y0, step: WSTEP, n: wn, ny: wny }), M.field, M.meadow, (g, isWest) => splitFields(g, wn, WSTEP, M.field, isWest ? SMALL_STRIPS : COLLECTIVE, 1985, wny)) : splitFields(farm, wn, WSTEP, M.field, farming, 1985, wny);
  const edges = edgeFields(raw, box, wn, wny, cover ? waterArea : undefined);
  // (The water drawn by the courses where there are any: their lines, and no land cover's water hugging them, which was
  // the old wide channel; edges.bin, the gateways, the plots and the trees keep the map's own as they were.)
  const drawn = rivers.length ? riverEdges(raw, rivers, box, wn, wny, ids, heightOf) : { water: edges.water, area: waterArea };
  const [e1, e2] = edgeBytes({ ...edges, water: drawn.water }, gateways(fields.fieldOf, edges.roads, wn, wny), drawn.area);
  const wet = wetness(heights, hn, hny, wn, wny);
  for (let c = 0; c < wn * wny; c++) { const f = fields.fieldOf[c]!; cells.set([f & 255, f >> 8, fields.edge[c]!, wet[c]!], 4 * c); }
  const gardens = patchPlots(raw, box, natural, fields.fieldOf, edges, waterArea, wn, wny, s.church);
  const fruit = [];
  for (let k = 0; k < gardens.fruit.length; k += 2) fruit.push({ x: gardens.fruit[k]!, y: gardens.fruit[k + 1]! });
  const placed = patchTrees(raw, box, natural, edges, waterArea, heightOf, fruit, s.roadClear), hedges = hedgeRuns(gardens.hedges, heightOf);
  // (A tree moved onto the bank keeps clear of the roads and houses as the placing does.)
  const cellAt = (x: number, y: number) => Math.min(wny - 1, Math.max(0, Math.round((y - box.y0) / WSTEP))) * wn + Math.min(wn - 1, Math.max(0, Math.round((x - box.x0) / WSTEP)));
  const isClear = (x: number, y: number) => { const c = cellAt(x, y); return edges.roads.dist[c]! - edges.roads.half[c]! > s.roadClear && edges.houses[c]! > 1.5; };
  const trees = rivers.length ? offTheBridges(offTheWater(placed, rivers, surface(heights, box, hn, hny), isClear), bridgesOver(raw, rivers)) : placed;
  if (rivers.length) settleHedges(hedges, rivers, surface(heights, box, hn, hny));
  mkdirSync(outDir, { recursive: true });
  const files = { trees, plots: gardens.cells, hedges, heights, weights, fields: cells, edges: e1, edges2: e2 };
  for (const [name, data] of Object.entries(files)) writeFileSync(`${outDir}/${name}.bin`, Buffer.from(data.buffer));
  writePatchJson(outDir, s, cover, countsFile(hn, hny), countsFile(wn, wny), fields, rivers);
  let lo = Infinity, hi = -Infinity;
  for (const v of heights) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  return { heightsN: hn, heightsRows: hny, weightsN: wn, weightsRows: wny, low: Math.round(lo), high: Math.round(hi), fields: fields.fields.length, trees: trees.length / 6, hedges: gardens.hedges.length, ...gardens.counts };
}

/** How far from a course's middle a tree stands at least, m past its half width (a crown's reach: the water shows from
 * above); how near a course the trees and hedges are set on the carved ground, m. */
const TREE_OFF = 4.5, NEAR_COURSE = 45;
/** How wide the band on the bank is that a tree moved off the water stands in, m. */
const TREE_BAND = 2.5;

/** The water's distance fields with the rivers drawn by their courses (edges.ts): the courses' lines and the map's
 * streams, and the land cover's water areas less those hugging a course (the old wide channel); its own copy of `ids`. */
function riverEdges(raw: Raw, rivers: readonly Course[], box: Box, wn: number, wny: number, ids: Uint8Array, heightOf: (x: number, y: number) => number) {
  const own = ids.slice();
  for (let c = 0; c < own.length; c++) if (own[c] === M.water && nearestCourse(rivers, box.x0 + (c % wn) * WSTEP, box.y0 + Math.floor(c / wn) * WSTEP, 30)) own[c] = M.meadow;
  const area = waterAreaDistance(own, wn, wny);
  return { water: edgeFields(withCourses(raw, rivers, heightOf), box, wn, wny, area).water, area };
}

/** Trees `trees` (trees.bin's six numbers each) with those within a course's half width and TREE_OFF m of its middle
 * moved out onto the bank, straight away from the water, into a band TREE_BAND m wide (in the order they stood, so a
 * bank's row stays a row, its count as before), unless `isClear` refuses the new place (a road, a house); those near a
 * course set on the carved ground `carved`. */
function offTheWater(trees: Float32Array, rivers: readonly Course[], carved: (x: number, y: number) => number, isClear: (x: number, y: number) => boolean): Float32Array {
  const out: number[] = [];
  for (let k = 0; k < trees.length; k += 6) {
    let x = trees[k]!, y = trees[k + 1]!;
    const at = nearestCourse(rivers, x, y, NEAR_COURSE);
    if (at && at.d < at.half + TREE_OFF) {
      const off = at.half + TREE_OFF + (at.d / (at.half + TREE_OFF)) * TREE_BAND, len = at.d || 1, ux = at.d ? (x - at.px) / len : 1, uy = at.d ? (y - at.py) / len : 0;
      x = at.px + ux * off; y = at.py + uy * off;
      if (!isClear(x, y)) continue;
    }
    out.push(x, y, at ? carved(x, y) : trees[k + 2]!, trees[k + 3]!, trees[k + 4]!, trees[k + 5]!);
  }
  return new Float32Array(out);
}

/** How far from a river bridge's line no tree stands, m (a crown's reach past the deck and its railings, and the
 * nearer crowns out of a play camera's line to it: the bridge reads as a bridge over the river, as the B278's over the
 * Ulster did not under the riverside spruces, 2026-12-14); how far past the line's ends the clearing runs along the
 * road, m (its approaches, clear of overhanging crowns). */
const BRIDGE_CLEAR = 35, BRIDGE_APPROACH = 70;

/** The road bridges over the courses `rivers`: each road line of `raw` the map marks a bridge with a point within
 * 30 m of a course's middle, as its ends (x, y, x, y). */
function bridgesOver(raw: Raw, rivers: readonly Course[]): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  for (const t of raw.tiles) for (const l of t.lines) {
    if (l.kind !== 'road' || !l.bridge || l.pts.length < 6) continue;
    let near = false;
    for (let k = 0; k < l.pts.length && !near; k += 3) near = !!nearestCourse(rivers, l.pts[k]!, l.pts[k + 1]!, 30);
    if (near) out.push([l.pts[0]!, l.pts[1]!, l.pts[l.pts.length - 3]!, l.pts[l.pts.length - 2]!]);
  }
  return out;
}

/** Trees `trees` less those within BRIDGE_CLEAR m of a bridge of `bridges` (its line run on BRIDGE_APPROACH m past each
 * end); the rest in the order they stood. */
function offTheBridges(trees: Float32Array, bridges: readonly [number, number, number, number][]): Float32Array {
  if (!bridges.length) return trees;
  const out: number[] = [];
  for (let k = 0; k < trees.length; k += 6) {
    const x = trees[k]!, y = trees[k + 1]!;
    const isNear = bridges.some(([ax, ay, bx, by]) => {
      const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
      const t = Math.max(-BRIDGE_APPROACH, Math.min(len + BRIDGE_APPROACH, (x - ax) * ux + (y - ay) * uy));
      return Math.hypot(x - (ax + ux * t), y - (ay + uy * t)) < BRIDGE_CLEAR;
    });
    if (!isNear) for (let q = 0; q < 6; q++) out.push(trees[k + q]!);
  }
  return new Float32Array(out);
}

/** Hedges `hedges` (hedges.bin's runs) near a course set on the carved ground `carved`, in place. */
function settleHedges(hedges: Float32Array, rivers: readonly Course[], carved: (x: number, y: number) => number): void {
  for (let k = 0; k < hedges.length;) {
    const n = hedges[k++]!;
    for (let q = 0; q < n; q++, k += 3) if (nearestCourse(rivers, hedges[k]!, hedges[k + 1]!, NEAR_COURSE)) hedges[k + 2] = carved(hedges[k]!, hedges[k + 1]!);
  }
}

if (import.meta.main) {
  const [rawPath, areaDir, outDir, id] = process.argv.slice(2);
  if (!rawPath || !areaDir || !outDir) throw new Error('usage: node tools/bake/patch.ts <raw.json> <area folder> <out folder> [patch id]');
  console.log(makePatch(JSON.parse(readFileSync(rawPath, 'utf8')) as Raw, areaDir, outDir, id));
}
