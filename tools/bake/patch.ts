/**
 * The look trial's patch (the engine track's scope, steps 1 on): a 2 × 2 km square round Geisa baked for the picture
 * from the dump of the old game's tiles (dump.mjs, with their ground meshes) and the shipped 30 m grid:
 *
 * - `heights.bin`: the ground every HSTEP m, Catmull-Rom from the 30 m grid (it passes through every grid height, so
 *   the picture stands where the rules do, the area's truth), as 32-bit floats, rows south to north; or, given the
 *   patch's fine heights (fineHeights.ts: the survey's own model), those, eased into the grid's over FINE_EDGE m at the
 *   patch's border so the far ground meets it;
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
 *   node tools/bake/patch.ts <raw.json> <area folder> <out folder> [patch id] [fine heights file]
 *
 * @module
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { Line } from './roadGraph.ts';
import { COLLECTIVE, CROPS, seeded, SMALL_STRIPS, splitFields } from './fields.ts';
import { footprintDistance, lineDistance, type EdgeLine } from './edges.ts';
import { placeTrees, VARIANTS, type TreeInputs } from './trees.ts';
import { plots, USE } from './plots.ts';
import { layDam, type Dam } from './dams.ts';
import { modelTriangles, underModel, type ModelUnder } from './damModels.ts';
import { DAM_SITES } from '../../src/render/houses/damSites.ts';

/** A patch's box: its south-west corner and its side, m, in the area's frame (the grid's centre: ground.json frame). */
export interface Box { x0: number; y0: number; size: number }
/** Geisa's patch: 2 km square round its middle. */
export const GEISA: Box = { x0: -100, y0: -5376, size: 2000 };
/** The patch being baked (makePatch sets it: Geisa's, or a patch of the dump's `cover`). */
let PATCH: Box = GEISA;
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

/** The material of each land class (the old repository's terrain/types.ts Face, as src/area/area.ts LAND). A coast's
 * patches (a dump with `cover`) have no rock and much sand: there channel 5 is sand and bare ground (11: beaches, dunes)
 * is laid with it (SAND). */
let OF_CLASS: Record<number, number>;
const INLAND: Record<number, number> = {
  0: M.meadow, 1: M.field, 2: M.forest, 3: M.rock, 4: M.rock, 5: M.water, 6: M.water, 7: M.meadow, 8: M.asphalt, 9: M.rock,
  10: M.meadow, 11: M.field, 12: M.meadow, 13: M.meadow, 14: M.asphalt, 15: M.field, 16: M.water,
};
/** Channel 5's material on a coast (its CC0 source as the others'), and the classes laid with it there. */
const SAND = { id: 'sand', source: 'ambientCG Ground054 (to be packed by Rendering; drawn as rock until then)' } as const;
const COAST: Record<number, number> = { ...INLAND, 3: M.meadow, 4: M.meadow, 9: M.meadow, 11: M.rock };
OF_CLASS = INLAND;
/** Road classes laid as asphalt (paved); the rest of the drawn roads as gravel (tracks, unpaved). */
const PAVED = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'service', 'pedestrian', 'living_street']);

/** The dump's shape, as far as the patch reads it. */
interface Raw { cover?: Cover[]; tiles: { lines: Line[]; buildings: { ring: number[] }[]; trees?: { pts: number[]; kinds: number[] }; mesh?: { vertices: number[]; triangles: number[]; faces: number[] } }[] }
/** A patch's land cover as openArea.ts gives it: the box, its farming and its old town's middle (none: no old town), the classes every
 * `step` m (n × n, rows south to north, base64). */
interface Cover { id: string; box: Box; farming: 'strips' | 'collective'; church: { x: number; y: number } | null; step: number; n: number; ids: string; treesFromRoads?: number }
/** The grid (ground.json `grid`). */
interface Grid { x0: number; y0: number; step: number; nx: number; ny: number; heightScale: number }

/** Where fine heights give way to the grid's at the patch's border: from the edge inward, m (the grid's own there, then
 * eased to the fine ones). */
export const FINE_EDGE = { from: 30, to: 150 } as const;

/** `heights` (the grid's, `n` a side, HSTEP apart) moved toward `fine` everywhere but at the border (FINE_EDGE). */
export function easeFine(heights: Float32Array, fine: Float32Array, n: number): void {
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const d = Math.min(i, j, n - 1 - i, n - 1 - j) * HSTEP, u = Math.min(1, Math.max(0, (d - FINE_EDGE.from) / (FINE_EDGE.to - FINE_EDGE.from))), w = u * u * (3 - 2 * u), k = j * n + i;
    heights[k] = heights[k]! + (fine[k]! - heights[k]!) * w;
  }
}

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
/** The material ids every WSTEP m over the patch: the land cover's triangles (the natural cover; roads, water and houses
 * are drawn by their distance fields). */
function materialIds(raw: Raw, cover?: Cover): Uint8Array {
  const n = PATCH.size / WSTEP + 1, ids = new Uint8Array(n * n).fill(M.meadow);
  if (cover) {
    if (cover.step !== WSTEP || cover.n !== n) throw new Error(`patch ${cover.id}: its cover is ${cover.n} cells of ${cover.step} m, the patch needs ${n} of ${WSTEP}`);
    const cls = Buffer.from(cover.ids, 'base64');
    for (let c = 0; c < n * n; c++) ids[c] = OF_CLASS[cls[c]!] ?? M.meadow;
    return warpBorders(ids, n);
  }
  const cell = (x: number, y: number) => [(x - PATCH.x0) / WSTEP, (y - PATCH.y0) / WSTEP] as const;
  for (const t of raw.tiles) {
    if (!t.mesh) continue;
    const v = t.mesh.vertices, tri = t.mesh.triangles;
    for (let f = 0; f < t.mesh.faces.length; f++) {
      const id = OF_CLASS[t.mesh.faces[f]!] ?? M.meadow, a = tri[3 * f]!, b = tri[3 * f + 1]!, c = tri[3 * f + 2]!;
      fillTriangle(ids, n, [cell(v[3 * a]!, v[3 * a + 1]!), cell(v[3 * b]!, v[3 * b + 1]!), cell(v[3 * c]!, v[3 * c + 1]!)], id);
    }
  }
  return warpBorders(ids, n);
}

/** How far a wood's edge wanders, m. */
const WANDER = 12;
/** A smooth value from −1 to 1 at cell (i, j) on a lattice of `cell` cells. */
function wobble(i: number, j: number, cell: number, salt: number): number {
  const h = (a: number, b: number) => { const s = Math.sin(a * 127.1 + b * 311.7 + salt * 74.7) * 43758.5453; return s - Math.floor(s); };
  const fx = i / cell, fy = j / cell, a = Math.floor(fx), b = Math.floor(fy), u = fx - a, v = fy - b, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  return ((h(a, b) * (1 - su) + h(a + 1, b) * su) * (1 - sv) + (h(a, b + 1) * (1 - su) + h(a + 1, b + 1) * su) * sv) * 2 - 1;
}
/** The land cover's straight triangle borders made to wander (the lead's finding on step 4: angular wedges round the
 * village): along a wood's edge each cell takes the class up to WANDER m off, by smooth noise (two scales). Only the
 * woods' edges: the fields' are straight (worked by machine), and moving them would move the fields' middles, by which
 * their crops are drawn (fields.ts). The roads, water and houses are drawn by their own distance fields. */
function warpBorders(ids: Uint8Array, n: number): Uint8Array {
  const out = new Uint8Array(ids.length), at = (i: number, j: number) => ids[Math.min(n - 1, Math.max(0, Math.round(j))) * n + Math.min(n - 1, Math.max(0, Math.round(i)))]!;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const dx = wobble(i, j, 40, 1) * 0.7 + wobble(i, j, 9, 2) * 0.3, dy = wobble(i, j, 40, 3) * 0.7 + wobble(i, j, 9, 4) * 0.3;
    const far = at(i + (dx * WANDER) / WSTEP, j + (dy * WANDER) / WSTEP), own = ids[j * n + i]!;
    out[j * n + i] = own === M.forest || far === M.forest ? far : own;
  }
  return out;
}

/** The land cover with what cuts farmland into blocks painted over it (roads, tracks, water): for the field splitter
 * only, since the ground's own weights keep the natural cover and the hard features are drawn by their distance
 * fields (edges.ts). */
function blocked(raw: Raw, natural: Uint8Array): Uint8Array {
  const n = PATCH.size / WSTEP + 1, ids = natural.slice();
  for (const t of raw.tiles) for (const l of t.lines) {
    if (l.kind === 'river' || l.kind === 'stream') paintLine(ids, n, l, Math.max(1.5, waterWidth(l)), M.water);
    else if (l.kind === 'road' && (PAVED.has(l.cls) || l.cls === 'track')) paintLine(ids, n, l, l.width, M.gravel);
  }
  return ids;
}

/** A water line's width, m: its own, except an untagged river's 20 m (the map's default for the class, which made the
 * Ulster at Geisa, about 10 m, a 20 m river): 10 m. */
function waterWidth(l: Line): number {
  return l.kind === 'river' && l.width === 20 ? 10 : l.width;
}

/** Each cell's signed distance to the mapped water areas' edge (m, negative in the water, ±12.7), from the land cover's
 * water cells: a chamfer each way, then smoothed twice so the edge runs straight between the 2 m cells. */
function waterAreaDistance(ids: Uint8Array, n: number): Float32Array {
  const isWater = (c: number) => ids[c] === M.water, out = new Float32Array(n * n);
  const chamfer = (seed: (c: number) => boolean) => {
    const d = new Float32Array(n * n);
    for (let c = 0; c < n * n; c++) d[c] = seed(c) ? 0 : 1e9;
    const pass = (y0: number, y1: number, dy: number, x0: number, x1: number, dx: number) => {
      for (let y = y0; y !== y1; y += dy) for (let x = x0; x !== x1; x += dx) {
        const c = y * n + x;
        if (x - dx >= 0 && x - dx < n) d[c] = Math.min(d[c]!, d[c - dx]! + 1);
        if (y - dy >= 0 && y - dy < n) d[c] = Math.min(d[c]!, d[c - dy * n]! + 1);
      }
    };
    pass(0, n, 1, 0, n, 1); pass(n - 1, -1, -1, n - 1, -1, -1);
    return d;
  };
  const toWater = chamfer(isWater), toLand = chamfer(c => !isWater(c));
  for (let c = 0; c < n * n; c++) out[c] = Math.max(-12.7, Math.min(12.7, (isWater(c) ? 0.5 - toLand[c]! : toWater[c]! - 0.5) * WSTEP));
  for (let k = 0; k < 2; k++) {
    const src = out.slice();
    for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) sum += src[(y + dy) * n + x + dx]!;
      out[y * n + x] = sum / 9;
    }
  }
  return out;
}

/** The road kinds the shader draws (edges.bin B): asphalt, an unpaved road, a farm track (ruts and a grass middle), a
 * concrete track. */
const ROAD_KIND = { asphalt: 1, unpaved: 2, track: 3, concrete: 4 } as const;
/** How far the distance fields reach, m (a byte of tenths). */
const REACH = 25;

/** The patch's distance fields (edges.ts): roads (edges.bin R, G, B: distance to the centre and half-width in tenths of
 * a metre, kind), houses (A: signed distance in tenths, offset 12.8 m), water (edges2.bin R, G). */
function edgeFields(raw: Raw, n: number, waterArea?: Float32Array): { roads: ReturnType<typeof lineDistance>; houses: Float32Array; water: ReturnType<typeof lineDistance> } {
  const g = { n, step: WSTEP, x0: PATCH.x0, y0: PATCH.y0 }, roadLines: EdgeLine[] = [], waterLines: EdgeLine[] = [], rings: number[][] = [];
  for (const t of raw.tiles) {
    for (const l of t.lines) {
      if (l.kind === 'river' || l.kind === 'stream') for (const pts of outsideWater(l.pts, n, waterArea)) waterLines.push({ pts, width: Math.max(1.5, waterWidth(l)), kind: 1 });
      else if (l.kind === 'road' && (PAVED.has(l.cls) || l.cls === 'track')) roadLines.push({ pts: l.pts, width: ROAD_WIDTH[l.cls] ?? l.width, kind: roadKind(l) });
    }
    for (const b of t.buildings) rings.push(b.ring);
  }
  return { roads: lineDistance(roadLines, g, REACH), houses: footprintDistance(rings, g, 12.7), water: lineDistance(waterLines, g, REACH) };
}

/** A water line's runs of points (x, y, z triples) outside the mapped water areas (more than 2 m inside one: a river's
 * centre line through its own mapped area, as the Trave's): drawn there, the line's 25 m reach hid the area round it (the
 * shader takes an area's edge only beyond every line's reach). Without the areas, the whole line. */
function outsideWater(pts: readonly number[], n: number, waterArea?: Float32Array): number[][] {
  if (!waterArea) return [[...pts]];
  const out: number[][] = [];
  let run: number[] = [];
  for (let k = 0; k < pts.length; k += 3) {
    const i = Math.round((pts[k]! - PATCH.x0) / WSTEP), j = Math.round((pts[k + 1]! - PATCH.y0) / WSTEP);
    const isIn = i >= 0 && j >= 0 && i < n && j < n && waterArea[j * n + i]! < -2;
    if (!isIn) { run.push(pts[k]!, pts[k + 1]!, pts[k + 2]!); continue; }
    if (run.length >= 6) out.push(run);
    run = [];
  }
  if (run.length >= 6) out.push(run);
  return out;
}

/** The roads' widths as a border village's were in 1985, m (the map's class defaults, residential 5, tertiary 8,
 * secondary 10, primary 12, trunk 16, drew them as wide as motorways: the lead on step 6). */
const ROAD_WIDTH: Record<string, number> = { residential: 4.2, living_street: 4, service: 3, unclassified: 4.5, tertiary: 5.5, secondary: 6.2, primary: 6.8, trunk: 7.5, pedestrian: 3.5 };

/** A road's kind for the shader. */
function roadKind(l: Line): number {
  if (l.cls === 'track') return l.surface === 'paved' ? ROAD_KIND.concrete : ROAD_KIND.track;
  return PAVED.has(l.cls) && l.surface !== 'unpaved' ? ROAD_KIND.asphalt : ROAD_KIND.unpaved;
}

/** The gateways' bare soil (edges2.bin B, 0–255): where a field's edge comes within 4 m of a road, up to two gates a
 * field (seeded, at least 60 m apart), each a trampled patch fading out over GATE m inside the field. */
const GATE = 9;
function gateways(fieldOf: Uint16Array, roads: ReturnType<typeof lineDistance>, n: number): Uint8Array {
  const out = new Uint8Array(n * n), candidates = new Map<number, number[]>(), rnd = seeded(85);
  for (let c = 0; c < n * n; c++) {
    const f = fieldOf[c]!;
    if (f && roads.dist[c]! - roads.half[c]! < 4) (candidates.get(f) ?? candidates.set(f, []).get(f)!).push(c);
  }
  const r = Math.ceil(GATE / WSTEP);
  for (const [f, cells] of candidates) {
    const gates: number[] = [];
    for (let tries = 0; tries < 8 && gates.length < 2; tries++) {
      const c = cells[Math.floor(rnd() * cells.length)]!, x = c % n, y = (c - x) / n;
      if (gates.some(o => Math.hypot((o % n) - x, Math.floor(o / n) - y) * WSTEP < 60)) continue;
      gates.push(c);
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const xx = x + dx, yy = y + dy, cc = yy * n + xx, d = Math.hypot(dx, dy) * WSTEP;
        if (xx < 0 || yy < 0 || xx >= n || yy >= n || fieldOf[cc] !== f || d > GATE) continue;
        out[cc] = Math.max(out[cc]!, Math.round(255 * (1 - d / GATE) ** 1.5));
      }
    }
  }
  return out;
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

/** The patch's trees (trees.ts) as x, y, z, scale, turn, variant: the woods of `natural`, tree lines along the tracks,
 * minor roads and streams, the map's own trees; clear of roads, houses and water by the distance fields. */
function patchTrees(raw: Raw, natural: Uint8Array, e: ReturnType<typeof edgeFields>, waterArea: Float32Array, heightAt: (x: number, y: number) => number, fruit: { x: number; y: number }[]): Float32Array {
  const n = PATCH.size / WSTEP + 1, cellOf = (x: number, y: number) => {
    const i = Math.round((x - PATCH.x0) / WSTEP), j = Math.round((y - PATCH.y0) / WSTEP);
    return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i;
  };
  const isClear = (x: number, y: number, fromHouses: number) => {
    const c = cellOf(x, y);
    // (Not on paved ground either: a dam's crest, dams.ts.)
    return c >= 0 && e.roads.dist[c]! - e.roads.half[c]! > ROAD_CLEAR && e.houses[c]! > fromHouses && e.water.dist[c]! - e.water.half[c]! > 1 && waterArea[c]! > 1.5 && natural[c] !== M.asphalt;
  };
  const lines: TreeInputs['lines'] = [];
  for (const t of raw.tiles) for (const l of t.lines) {
    if (l.kind === 'road' && l.cls === 'track') lines.push({ pts: l.pts, offset: l.width / 2 + 2.5, every: [9, 14], share: 0.4, broadleaf: true });
    else if (l.kind === 'road' && (l.cls === 'tertiary' || l.cls === 'unclassified' || l.cls === 'secondary')) lines.push({ pts: l.pts, offset: l.width / 2 + 4, every: [11, 15], share: 0.45, broadleaf: true });
    else if (l.kind === 'stream' && l.cls !== 'canal') lines.push({ pts: l.pts, offset: Math.max(1.5, l.width) / 2 + 2, every: [5, 9], share: 0.7, broadleaf: false });
    else if (l.kind === 'river') lines.push({ pts: l.pts, offset: waterWidth(l) / 2 + 2.5, every: [6, 10], share: 0.6, broadleaf: false });
  }
  const single: TreeInputs['single'] = [];
  for (const t of raw.tiles) {
    const pts = t.trees?.pts ?? [];
    for (let k = 0; k < pts.length / 3; k++) single.push({ x: pts[3 * k]!, y: pts[3 * k + 1]!, conifer: t.trees!.kinds[k] === 0 });
  }
  const list = placeTrees({ n, step: WSTEP, x0: PATCH.x0, y0: PATCH.y0, isForest: c => natural[c] === M.forest, heightAt, isClear, lines, single, fruit }, seeded(1985));
  const out = new Float32Array(list.length * 6);
  list.forEach((t, k) => out.set([t.x, t.y, t.z, t.scale, t.turn, t.variant], 6 * k));
  return out;
}

/** How far a tree stands from a road's edge, m: 2.5 (Geisa's and Lübeck's), or the area config's `treesFromRoads` for a
 * patch (the Harz's forest roads: a cut corridor that shows from above, the lead's hairpins of 2026-11-30). */
let ROAD_CLEAR = 2.5;

/** Geisa's church (the old town's middle), the area's frame; the patch being baked's (makePatch sets it). */
const GEISA_CHURCH = { x: 705, y: -4459 } as const;
let CHURCH: { x: number; y: number } = GEISA_CHURCH;
/** A patch with no old town's stand-in middle: so far off that no plot is in its reach. */
const NO_TOWN = { x: 1e9, y: 1e9 } as const;

/** The houses' plots (plots.ts) on the weights' grid: open meadow round the houses, each house's footprint cells. */
function patchPlots(raw: Raw, natural: Uint8Array, fieldOf: Uint16Array, e: ReturnType<typeof edgeFields>, waterArea: Float32Array, n: number): ReturnType<typeof plots> {
  const houseOf = new Int32Array(n * n), roadEdge = new Float32Array(n * n);
  let index = 0;
  for (const t of raw.tiles) for (const b of t.buildings) {
    index++;
    const r = b.ring, m = r.length / 2;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let k = 0; k < m; k++) { x0 = Math.min(x0, r[2 * k]!); x1 = Math.max(x1, r[2 * k]!); y0 = Math.min(y0, r[2 * k + 1]!); y1 = Math.max(y1, r[2 * k + 1]!); }
    const i0 = Math.max(0, Math.floor((x0 - PATCH.x0) / WSTEP)), i1 = Math.min(n - 1, Math.ceil((x1 - PATCH.x0) / WSTEP));
    const j0 = Math.max(0, Math.floor((y0 - PATCH.y0) / WSTEP)), j1 = Math.min(n - 1, Math.ceil((y1 - PATCH.y0) / WSTEP));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = PATCH.x0 + i * WSTEP, y = PATCH.y0 + j * WSTEP;
      let ins = false;
      for (let k = 0, p = m - 1; k < m; p = k++) { const ax = r[2 * p]!, ay = r[2 * p + 1]!, bx = r[2 * k]!, by = r[2 * k + 1]!; if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) ins = !ins; }
      if (ins) houseOf[j * n + i] = index;
    }
  }
  for (let c = 0; c < n * n; c++) roadEdge[c] = e.roads.dist[c]! - e.roads.half[c]!;
  const open = (c: number) => natural[c] === M.meadow && !fieldOf[c] && e.water.dist[c]! - e.water.half[c]! > 1 && waterArea[c]! > 1;
  return plots({ n, step: WSTEP, x0: PATCH.x0, y0: PATCH.y0, open, roadEdge, houseOf, church: CHURCH }, seeded(1961));
}

/** The river's old wide channel levelled (the lead on step 8a: the land cover's 25 m water area had carved a channel
 * between embankments into the 30 m grid's heights, and the river now drawn at its 10 m showed as a canal): within
 * BANK_REACH m of a river's line the ground is lifted to the meadow's level round it (the heights at BANK_REACH to
 * BANK_REACH + 12 m, averaged nearby), then a gentle bank carved down to the water: level from BANK_FLAT m, the water
 * BANK_DEPTH m below it at the line. */
const BANK_REACH = 26, BANK_FLAT = 9, BANK_DEPTH = 1.1;
function levelRiverBanks(raw: Raw, heights: Float32Array, n: number, waterArea?: Float32Array, wn = 0): void {
  const rivers = raw.tiles.flatMap(t => t.lines).filter(l => l.kind === 'river').flatMap(l => outsideWater(l.pts, wn, waterArea).map(pts => ({ pts, width: waterWidth(l), kind: 1 })));
  if (!rivers.length) return;
  const g = { n, step: HSTEP, x0: PATCH.x0, y0: PATCH.y0 }, d = lineDistance(rivers, g, BANK_REACH + 14).dist;
  // The meadow's level: each cell's mean over the ring of cells BANK_REACH to BANK_REACH + 12 m from the line, within
  // 40 m of it (a box blur of the ring's heights and of its count).
  const ring = new Float32Array(n * n), count = new Float32Array(n * n), r = Math.ceil(40 / HSTEP);
  for (let c = 0; c < n * n; c++) if (d[c]! >= BANK_REACH && d[c]! <= BANK_REACH + 12) { ring[c] = heights[c]!; count[c] = 1; }
  const blur = (a: Float32Array) => {
    const t = new Float32Array(n * n), o = new Float32Array(n * n);
    for (let j = 0; j < n; j++) { let acc = 0; for (let i = -r; i < n; i++) { if (i + r < n) acc += a[j * n + i + r]!; if (i - r - 1 >= 0) acc -= a[j * n + i - r - 1]!; if (i >= 0) t[j * n + i] = acc; } }
    for (let i = 0; i < n; i++) { let acc = 0; for (let j = -r; j < n; j++) { if (j + r < n) acc += t[(j + r) * n + i]!; if (j - r - 1 >= 0) acc -= t[(j - r - 1) * n + i]!; if (j >= 0) o[j * n + i] = acc; } }
    return o;
  };
  const sum = blur(ring), num = blur(count);
  for (let c = 0; c < n * n; c++) {
    if (d[c]! >= BANK_REACH || num[c]! < 1) continue;
    const meadow = sum[c]! / num[c]!, fade = Math.min(1, Math.max(0, (BANK_REACH - d[c]!) / 6));
    const bank = meadow - BANK_DEPTH * Math.max(0, Math.min(1, (BANK_FLAT - d[c]!) / (BANK_FLAT - 3)));
    // The bank's profile, blended in over the reach's outer 6 m.
    heights[c] = heights[c]! + (bank - heights[c]!) * fade;
  }
}

/** The patch's files from dump `raw` and the area in `areaDir`, into `outDir`: Geisa's, or with `id`, the dump's
 * patch of that id (its `cover`: box, farming, old town). */
export function makePatch(raw: Raw, areaDir: string, outDir: string, id?: string, fine?: Float32Array, dams: readonly Dam[] = [], models: ReadonlyMap<number, ModelUnder> = new Map()): Record<string, number> {
  const cover = id === undefined ? undefined : raw.cover?.find(c => c.id === id);
  if (id !== undefined && !cover) throw new Error(`the dump has no patch ${id}: ${(raw.cover ?? []).map(c => c.id).join(', ')}`);
  PATCH = cover?.box ?? GEISA; CHURCH = cover ? cover.church ?? NO_TOWN : GEISA_CHURCH; OF_CLASS = cover ? COAST : INLAND; ROAD_CLEAR = cover?.treesFromRoads ?? 2.5;
  const materials = cover ? MATERIALS.map(m => (m.id === 'rock' ? SAND : m)) : MATERIALS;
  const g = (JSON.parse(readFileSync(`${areaDir}/ground.json`, 'utf8')) as { grid: Grid }).grid, h = gridHeights(g, gunzipSync(readFileSync(`${areaDir}/ground.bin`)));
  const hn = PATCH.size / HSTEP + 1, heights = new Float32Array(hn * hn);
  for (let j = 0; j < hn; j++) for (let i = 0; i < hn; i++) heights[j * hn + i] = smoothHeight(g, h, PATCH.x0 + i * HSTEP, PATCH.y0 + j * HSTEP);
  if (fine) { if (fine.length !== hn * hn) throw new Error(`fine heights: ${fine.length} values, the patch needs ${hn * hn}`); easeFine(heights, fine, hn); }
  const wn = PATCH.size / WSTEP + 1, ids = materialIds(raw, cover);
  // The dams' walls laid in (dams.ts): the reservoir filled out to and under each wall, its footprint at the crest.
  for (const d of dams) console.log(`dam ${d.id} ${d.name ?? ''}: reservoir level ${layDam({ x0: PATCH.x0, y0: PATCH.y0, heights, hn, hstep: HSTEP, ids, wn, wstep: WSTEP, water: M.water, crest: M.asphalt }, d, models.get(d.id))?.toFixed(1) ?? 'none'} m, crest ${d.crest} m`);
  // Mapped water areas (the river's own area, ponds) are drawn by their own signed distance, crisp; in the soft weights
  // they are meadow, so no blue smears past their banks.
  const waterArea = waterAreaDistance(ids, wn), natural = ids.map(v => (v === M.water ? M.meadow : v)), weights = softWeights(natural, wn);
  // (The banks levelled along the rivers' lines outside the mapped water areas: inside one, the line would carve a groove.)
  // (Not on fine heights: the survey's own model has the river's bed as it is, and levelled a valley below a dam filled
  // up by 28 m, the Ecker's, 2026-12-01.)
  if (!fine) levelRiverBanks(raw, heights, hn, cover ? waterArea : undefined, wn);
  // The fields (fields.ts): by the patch's side of the 1985 line (Geisa's the collective farms'); cut by the roads and
  // water.
  const fields = splitFields(blocked(raw, ids), wn, WSTEP, M.field, cover?.farming === 'strips' ? SMALL_STRIPS : COLLECTIVE), cells = new Uint8Array(wn * wn * 4);
  const edges = edgeFields(raw, wn, cover ? waterArea : undefined), bare = gateways(fields.fieldOf, edges.roads, wn);
  const e1 = new Uint8Array(wn * wn * 4), e2 = new Uint8Array(wn * wn * 4), tenth = (v: number) => Math.min(255, Math.round(v * 10));
  for (let c = 0; c < wn * wn; c++) {
    e1.set([tenth(edges.roads.dist[c]!), tenth(edges.roads.half[c]!), edges.roads.kind[c]!, tenth(edges.houses[c]! + 12.8)], 4 * c);
    // (Past a line's reach its distance is stored as 25.5, more than the reach: the shader takes a mapped water area's
    // edge only where no line is within the reach, `waterD > 25`, and 25.0 failed it, so no area showed.)
    e2.set([edges.water.dist[c]! >= REACH ? 255 : tenth(edges.water.dist[c]!), tenth(edges.water.half[c]!), bare[c]!, tenth(waterArea[c]! + 12.8)], 4 * c);
  }
  const wet = wetness(heights, hn, wn);
  for (let c = 0; c < wn * wn; c++) { const f = fields.fieldOf[c]!; cells.set([f & 255, f >> 8, fields.edge[c]!, wet[c]!], 4 * c); }
  const gardens = patchPlots(raw, natural, fields.fieldOf, edges, waterArea, wn);
  // (The trees and hedges on the ground as drawn: with fine heights, the patch's own, bilinear.)
  const onPatch = (x: number, y: number) => {
    const fx = Math.min(hn - 1.001, Math.max(0, (x - PATCH.x0) / HSTEP)), fy = Math.min(hn - 1.001, Math.max(0, (y - PATCH.y0) / HSTEP)), i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, k = j * hn + i;
    return (heights[k]! * (1 - u) + heights[k + 1]! * u) * (1 - v) + (heights[k + hn]! * (1 - u) + heights[k + hn + 1]! * u) * v;
  };
  const heightOf = fine ? onPatch : (x: number, y: number) => smoothHeight(g, h, x, y);
  const fruit = [];
  for (let k = 0; k < gardens.fruit.length; k += 2) fruit.push({ x: gardens.fruit[k]!, y: gardens.fruit[k + 1]! });
  const trees = patchTrees(raw, natural, edges, waterArea, heightOf, fruit);
  // The hedges' runs: per run its point count, then x, y, z per point.
  const hedges = new Float32Array(gardens.hedges.reduce((n, r) => n + 1 + (r.length / 2) * 3, 0));
  let hk = 0;
  for (const r of gardens.hedges) {
    hedges[hk++] = r.length / 2;
    for (let k = 0; k < r.length; k += 2) { hedges.set([r[k]!, r[k + 1]!, heightOf(r[k]!, r[k + 1]!)], hk); hk += 3; }
  }
  mkdirSync(outDir, { recursive: true });
  writeFileSync(`${outDir}/trees.bin`, Buffer.from(trees.buffer));
  writeFileSync(`${outDir}/plots.bin`, Buffer.from(gardens.cells.buffer));
  writeFileSync(`${outDir}/hedges.bin`, Buffer.from(hedges.buffer));
  writeFileSync(`${outDir}/heights.bin`, Buffer.from(heights.buffer));
  writeFileSync(`${outDir}/weights.bin`, Buffer.from(weights.buffer));
  writeFileSync(`${outDir}/fields.bin`, Buffer.from(cells.buffer));
  writeFileSync(`${outDir}/edges.bin`, Buffer.from(e1.buffer));
  writeFileSync(`${outDir}/edges2.bin`, Buffer.from(e2.buffer));
  writeFileSync(`${outDir}/patch.json`, JSON.stringify({ version: 'patch-3', edges: { step: WSTEP, n: wn, roads: 'edges.bin RGBA8: road centre distance, half-width (0.1 m), kind (1 asphalt, 2 unpaved, 3 track, 4 concrete), house signed distance (0.1 m, +12.8 m)', water: 'edges2.bin RGBA8: water centre distance, half-width (0.1 m), gateways bare soil (0-255), water area signed distance (0.1 m, +12.8 m)' }, box: PATCH, ...(cover ? { oldTown: cover.church } : {}), heights: { step: HSTEP, n: hn }, weights: { step: WSTEP, n: wn, layers: 2 }, materials,
    trees: { file: 'trees.bin Float32: x, y, z, scale, turn, variant per tree', variants: VARIANTS },
    plots: { file: 'plots.bin RGBA8: use (0 none, 1 lawn, 2 yard, 3 vegetable beds, 4 orchard grass), plot hash, distance to the plot edge (0.1 m), spare', uses: USE, hedges: 'hedges.bin Float32: runs, each its point count then x, y, z per point' },
    fields: { step: WSTEP, n: wn, cells: 'RGBA8: field id low, high, edge distance (1/8 m), wetness (0-255)', edgeUnit: 1 / 8, crops: CROPS.map(c => c.id), list: fields.fields.map(f => [f.crop, Math.round(f.angle * 1000) / 1000, Math.round(f.tint * 100) / 100, Math.round(f.stage * 100) / 100]) } }, null, 1));
  let lo = Infinity, hi = -Infinity;
  for (const v of heights) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  return { heightsN: hn, weightsN: wn, low: Math.round(lo), high: Math.round(hi), fields: fields.fields.length, trees: trees.length / 6, hedges: gardens.hedges.length, ...gardens.counts };
}

if (import.meta.main) {
  const [rawPath, areaDir, outDir, id, finePath] = process.argv.slice(2);
  if (!rawPath || !areaDir || !outDir) throw new Error('usage: node tools/bake/patch.ts <raw.json> <area folder> <out folder> [patch id] [fine heights file]');
  const fine = finePath ? (b => new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4))(readFileSync(finePath)) : undefined;
  // (The dams beside the fine heights, fineHeights.ts.)
  const dams = finePath ? (JSON.parse(readFileSync(finePath.replace(/\.bin$/, '-dams.json'), 'utf8')) as Dam[]) : [];
  // (A dam with 3D Models' wall on this patch (damSites.ts): its model laid over the patch's cells, the ground cut under
  // it, its wall the water's barrier.)
  const site = id ? DAM_SITES[id] : undefined, models = new Map<number, ModelUnder>(), box = (JSON.parse(readFileSync(`${outDir}/patch.json`, 'utf8')) as { box: Box }).box;
  if (site && dams.some(d => d.id === site.osm)) models.set(site.osm, underModel(await modelTriangles(site, site.source), box.x0, box.y0, box.size / WSTEP + 1, WSTEP));
  console.log(makePatch(JSON.parse(readFileSync(rawPath, 'utf8')) as Raw, areaDir, outDir, id, fine, dams, models));
}
