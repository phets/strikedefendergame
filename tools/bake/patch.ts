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
 *   node tools/bake/patch.ts <raw.json> <area folder> <out folder>
 *
 * @module
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { Line } from './roadGraph.ts';
import { CROPS, splitFields } from './fields.ts';

/** The patch: 2 km square round Geisa's middle, in the area's frame (the grid's centre: ground.json frame). */
export const PATCH = { x0: -100, y0: -5376, size: 2000 } as const;
/** The heights' step, m. */
export const HSTEP = 4;
/** The material weights' step, m. */
export const WSTEP = 2;

/** The ground materials, in their channel order (two RGBA layers): what each is, and its CC0 source. */
export const MATERIALS = [
  { id: 'meadow', source: 'ambientCG Grass004' },
  { id: 'field', source: 'ambientCG Ground048' },
  { id: 'forest', source: 'ambientCG Ground037' },
  { id: 'gravel', source: 'ambientCG Gravel023' },
  { id: 'asphalt', source: 'ambientCG Asphalt031' },
  { id: 'rock', source: 'ambientCG Rock064' },
  { id: 'water', source: 'generated (flat; water is drawn in step 7)' },
  { id: 'yard', source: 'ambientCG Gravel023, darker' },
] as const;
/** A material's channel. */
const M = Object.fromEntries(MATERIALS.map((m, i) => [m.id, i])) as Record<(typeof MATERIALS)[number]['id'], number>;

/** The material of each land class (the old repository's terrain/types.ts Face, as src/area/area.ts LAND). */
const OF_CLASS: Record<number, number> = {
  0: M.meadow, 1: M.field, 2: M.forest, 3: M.rock, 4: M.rock, 5: M.water, 6: M.water, 7: M.meadow, 8: M.asphalt, 9: M.rock,
  10: M.meadow, 11: M.field, 12: M.meadow, 13: M.meadow, 14: M.asphalt, 15: M.field, 16: M.water,
};
/** Road classes laid as asphalt (paved); the rest of the drawn roads as gravel (tracks, unpaved). */
const PAVED = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'service', 'pedestrian', 'living_street']);

/** The dump's shape, as far as the patch reads it. */
interface Raw { tiles: { lines: Line[]; buildings: { ring: number[] }[]; mesh: { vertices: number[]; triangles: number[]; faces: number[] } }[] }
/** The grid (ground.json `grid`). */
interface Grid { x0: number; y0: number; step: number; nx: number; ny: number; heightScale: number }

/** The 30 m grid's heights decoded (as src/area/area.ts decodeGrid). */
function gridHeights(g: Grid, raw: Uint8Array): Float32Array {
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), h = new Float32Array(g.nx * g.ny);
  for (let j = 0; j < g.ny; j++) { let acc = 0; for (let i = 0; i < g.nx; i++) { const k = j * g.nx + i; acc += view.getInt16(2 * k, true); h[k] = acc * g.heightScale; } }
  return h;
}

/** Catmull-Rom weights at share `t`. */
function cr(t: number): [number, number, number, number] {
  const t2 = t * t, t3 = t2 * t;
  return [(-t3 + 2 * t2 - t) / 2, (3 * t3 - 5 * t2 + 2) / 2, (-3 * t3 + 4 * t2 + t) / 2, (t3 - t2) / 2];
}

/** The grid's height at (x, y), Catmull-Rom (through every grid point). */
export function smoothHeight(g: Grid, h: Float32Array, x: number, y: number): number {
  const fx = (x - g.x0) / g.step, fy = (y - g.y0) / g.step, i = Math.floor(fx), j = Math.floor(fy), wx = cr(fx - i), wy = cr(fy - j);
  let v = 0;
  for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) {
    const ii = Math.min(g.nx - 1, Math.max(0, i - 1 + a)), jj = Math.min(g.ny - 1, Math.max(0, j - 1 + b));
    v += wx[a]! * wy[b]! * h[jj * g.nx + ii]!;
  }
  return v;
}

/** How far a house's yard reaches round its walls, m. */
const YARD = 1;

/** The material ids every WSTEP m over the patch: the land cover's triangles, then water lines, roads and yards. */
function materialIds(raw: Raw): Uint8Array {
  const n = PATCH.size / WSTEP + 1, ids = new Uint8Array(n * n).fill(M.meadow);
  const cell = (x: number, y: number) => [(x - PATCH.x0) / WSTEP, (y - PATCH.y0) / WSTEP] as const;
  for (const t of raw.tiles) {
    const v = t.mesh.vertices, tri = t.mesh.triangles;
    for (let f = 0; f < t.mesh.faces.length; f++) {
      const id = OF_CLASS[t.mesh.faces[f]!] ?? M.meadow, a = tri[3 * f]!, b = tri[3 * f + 1]!, c = tri[3 * f + 2]!;
      fillTriangle(ids, n, [cell(v[3 * a]!, v[3 * a + 1]!), cell(v[3 * b]!, v[3 * b + 1]!), cell(v[3 * c]!, v[3 * c + 1]!)], id);
    }
  }
  for (const t of raw.tiles) for (const b of t.buildings) {
    const ring: (readonly [number, number])[] = [];
    for (let k = 0; k < b.ring.length; k += 2) ring.push(cell(b.ring[k]!, b.ring[k + 1]!));
    // A building's footprint and a yard YARD m round it (a village's built land is mostly gardens: meadow); the house
    // itself is drawn in step 6.
    for (let k = 1; k + 1 < ring.length; k++) fillTriangle(ids, n, [ring[0]!, ring[k]!, ring[k + 1]!], M.yard);
    const edge: number[] = [];
    for (let k = 0; k < b.ring.length; k += 2) edge.push(b.ring[k]!, b.ring[k + 1]!, 0);
    edge.push(b.ring[0]!, b.ring[1]!, 0);
    paintLine(ids, n, { kind: 'yard', cls: '', width: 2 * YARD, bridge: false, pts: edge }, 2 * YARD, M.yard);
  }
  for (const t of raw.tiles) for (const l of t.lines) {
    if (l.kind === 'river' || l.kind === 'stream') paintLine(ids, n, l, Math.max(1.5, l.width), M.water);
    else if (l.kind === 'road' && (PAVED.has(l.cls) || l.cls === 'track')) paintLine(ids, n, l, l.width, PAVED.has(l.cls) && l.surface !== 'unpaved' ? M.asphalt : M.gravel);
  }
  return ids;
}

/** Fills the cells inside triangle `p` (in cell units) with `id`. */
function fillTriangle(ids: Uint8Array, n: number, p: readonly (readonly [number, number])[], id: number): void {
  const [a, b, c] = p as [readonly [number, number], readonly [number, number], readonly [number, number]];
  const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(n - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
  const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(n - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
  if (x0 > x1 || y0 > y1 || area === 0) return;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const w0 = ((b[0] - x) * (c[1] - y) - (c[0] - x) * (b[1] - y)) / area, w1 = ((c[0] - x) * (a[1] - y) - (a[0] - x) * (c[1] - y)) / area;
    if (w0 >= 0 && w1 >= 0 && w0 + w1 <= 1) ids[y * n + x] = id;
  }
}

/** Paints line `l` (area frame) `width` m wide into the cells with `id`. */
function paintLine(ids: Uint8Array, n: number, l: Line, width: number, id: number): void {
  const r = width / 2 / WSTEP;
  for (let k = 3; k < l.pts.length; k += 3) {
    const ax = (l.pts[k - 3]! - PATCH.x0) / WSTEP, ay = (l.pts[k - 2]! - PATCH.y0) / WSTEP, bx = (l.pts[k]! - PATCH.x0) / WSTEP, by = (l.pts[k + 1]! - PATCH.y0) / WSTEP;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - r)), x1 = Math.min(n - 1, Math.ceil(Math.max(ax, bx) + r));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - r)), y1 = Math.min(n - 1, Math.ceil(Math.max(ay, by) + r));
    const dx = bx - ax, dy = by - ay, d2 = dx * dx + dy * dy || 1;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / d2));
      if (Math.hypot(x - ax - t * dx, y - ay - t * dy) <= r) ids[y * n + x] = id;
    }
  }
}

/** The ids as soft weights: each cell's share of each material over a small disc (radius SOFT cells); two RGBA8
 * layers. The borders' wander is the shader's (patchGround.ts). */
function softWeights(ids: Uint8Array, n: number): Uint8Array {
  const SOFT = 1, out = new Uint8Array(n * n * 8), w = new Float32Array(8);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    w.fill(0);
    let sum = 0;
    for (let dy = -SOFT; dy <= SOFT; dy++) for (let dx = -SOFT; dx <= SOFT; dx++) {
      if (dx * dx + dy * dy > SOFT * SOFT) continue;
      const sx = Math.min(n - 1, Math.max(0, x + dx)), sy = Math.min(n - 1, Math.max(0, y + dy));
      w[ids[sy * n + sx]!]! += 1; sum++;
    }
    for (let m = 0; m < 8; m++) out[(m < 4 ? 0 : n * n * 4) + (y * n + x) * 4 + (m % 4)] = Math.round((255 * w[m]!) / sum);
  }
  return out;
}

/** How far round a spot the ground is averaged to tell a hollow, m. */
const HOLLOW = 60;

/** Each weight cell's wetness (0 to 255): how far its ground lies below the mean of the ground within HOLLOW m (a
 * hollow holds water; a rise dries), from the patch's heights (`hn` cells, HSTEP m) onto the weight cells (`wn`). */
function wetness(heights: Float32Array, hn: number, wn: number): Uint8Array {
  // A box mean by summed areas, then each weight cell's depth below it: 3 m below reads as soaked.
  const sat = new Float64Array((hn + 1) * (hn + 1)), r = Math.round(HOLLOW / HSTEP), out = new Uint8Array(wn * wn);
  for (let j = 0; j < hn; j++) for (let i = 0; i < hn; i++) sat[(j + 1) * (hn + 1) + i + 1] = heights[j * hn + i]! + sat[j * (hn + 1) + i + 1]! + sat[(j + 1) * (hn + 1) + i]! - sat[j * (hn + 1) + i]!;
  const mean = (i: number, j: number) => {
    const a = Math.max(0, i - r), b = Math.max(0, j - r), c = Math.min(hn, i + r + 1), d = Math.min(hn, j + r + 1);
    return (sat[d * (hn + 1) + c]! - sat[b * (hn + 1) + c]! - sat[d * (hn + 1) + a]! + sat[b * (hn + 1) + a]!) / ((c - a) * (d - b));
  };
  for (let y = 0; y < wn; y++) for (let x = 0; x < wn; x++) {
    const i = Math.min(hn - 1, Math.round((x * WSTEP) / HSTEP)), j = Math.min(hn - 1, Math.round((y * WSTEP) / HSTEP));
    out[y * wn + x] = Math.round(255 * Math.min(1, Math.max(0, (mean(i, j) - heights[j * hn + i]!) / 3)));
  }
  return out;
}

/** The patch's files from dump `raw` and the area in `areaDir`, into `outDir`. */
export function makePatch(raw: Raw, areaDir: string, outDir: string): Record<string, number> {
  const g = (JSON.parse(readFileSync(`${areaDir}/ground.json`, 'utf8')) as { grid: Grid }).grid, h = gridHeights(g, gunzipSync(readFileSync(`${areaDir}/ground.bin`)));
  const hn = PATCH.size / HSTEP + 1, heights = new Float32Array(hn * hn);
  for (let j = 0; j < hn; j++) for (let i = 0; i < hn; i++) heights[j * hn + i] = smoothHeight(g, h, PATCH.x0 + i * HSTEP, PATCH.y0 + j * HSTEP);
  const wn = PATCH.size / WSTEP + 1, ids = materialIds(raw), weights = softWeights(ids, wn);
  // The fields (fields.ts): Geisa's side of the 1985 line, so the collective farms' fields.
  const fields = splitFields(ids, wn, WSTEP, M.field), cells = new Uint8Array(wn * wn * 4);
  const wet = wetness(heights, hn, wn);
  for (let c = 0; c < wn * wn; c++) { const f = fields.fieldOf[c]!; cells.set([f & 255, f >> 8, fields.edge[c]!, wet[c]!], 4 * c); }
  mkdirSync(outDir, { recursive: true });
  writeFileSync(`${outDir}/heights.bin`, Buffer.from(heights.buffer));
  writeFileSync(`${outDir}/weights.bin`, Buffer.from(weights.buffer));
  writeFileSync(`${outDir}/fields.bin`, Buffer.from(cells.buffer));
  writeFileSync(`${outDir}/patch.json`, JSON.stringify({ version: 'patch-2', box: PATCH, heights: { step: HSTEP, n: hn }, weights: { step: WSTEP, n: wn, layers: 2 }, materials: MATERIALS,
    fields: { step: WSTEP, n: wn, cells: 'RGBA8: field id low, high, edge distance (1/8 m), wetness (0-255)', edgeUnit: 1 / 8, crops: CROPS.map(c => c.id), list: fields.fields.map(f => [f.crop, Math.round(f.angle * 1000) / 1000, Math.round(f.tint * 100) / 100, Math.round(f.stage * 100) / 100]) } }, null, 1));
  let lo = Infinity, hi = -Infinity;
  for (const v of heights) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  return { heightsN: hn, weightsN: wn, low: Math.round(lo), high: Math.round(hi), fields: fields.fields.length };
}

if (import.meta.main) {
  const [rawPath, areaDir, outDir] = process.argv.slice(2);
  if (!rawPath || !areaDir || !outDir) throw new Error('usage: node tools/bake/patch.ts <raw.json> <area folder> <out folder>');
  console.log(makePatch(JSON.parse(readFileSync(rawPath, 'utf8')) as Raw, areaDir, outDir));
}
