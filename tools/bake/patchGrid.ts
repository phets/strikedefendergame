/**
 * The hi-fi patch's grids (a video game's terrain, tools/bake/patch.ts): the dump's and the patch's shapes, the
 * heights (Catmull-Rom from the 30 m grid, through every grid height), the ground materials every WSTEP m from the land
 * cover (its wood edges made to wander), their soft weights, and each cell's wetness.
 *
 * Render-only: the rules never read it.
 *
 * @module
 */

import type { BoxFile, PatchBox } from '../../src/area/patchBox.ts';
import type { Line } from './roadGraph.ts';

/** A patch's box: its south-west corner, its width (east) and its height (north), m, in the area's frame (the grid's
 * centre: ground.json frame). A file gives a square by its side (src/area/patchBox.ts). */
export type Box = PatchBox;
/** Geisa's patch: 2 km square round its middle. */
export const GEISA: Box = { x0: -100, y0: -5376, w: 2000, h: 2000 };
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
export const M = Object.fromEntries(MATERIALS.map((m, i) => [m.id, i])) as Record<(typeof MATERIALS)[number]['id'], number>;

/** The material of each land class (the old repository's terrain/types.ts Face, as src/area/area.ts LAND), inland. */
export const INLAND: Record<number, number> = {
  0: M.meadow, 1: M.field, 2: M.forest, 3: M.rock, 4: M.rock, 5: M.water, 6: M.water, 7: M.meadow, 8: M.asphalt, 9: M.rock,
  10: M.meadow, 11: M.field, 12: M.meadow, 13: M.meadow, 14: M.asphalt, 15: M.field, 16: M.water,
};
/** Channel 5's material on a coast (its CC0 source as the others'): a coast's patches (a dump with `cover`) have no
 * rock and much sand. */
export const SAND = { id: 'sand', source: 'ambientCG Ground054 (to be packed by Rendering; drawn as rock until then)' } as const;
/** The material of each land class on a coast: channel 5 is sand there, and bare ground (11: beaches, dunes) is laid
 * with it. */
export const COAST: Record<number, number> = { ...INLAND, 3: M.meadow, 4: M.meadow, 9: M.meadow, 11: M.rock };

/** The dump's shape, as far as the patch reads it. */
export interface Raw { cover?: Cover[]; tiles: { lines: Line[]; buildings: { ring: number[] }[]; trees?: { pts: number[]; kinds: number[] }; mesh?: { vertices: number[]; triangles: number[]; faces: number[] } }[] }
/** A patch's land cover as openArea.ts gives it: the box, its farming and its old town's middle (none: no old town), the classes every
 * `step` m (n a row, `ny` rows or n when a square; rows south to north, base64). */
export interface Cover {
  id: string; box: BoxFile; farming: 'strips' | 'collective'; church: { x: number; y: number } | null; step: number; n: number; ny?: number; ids: string; treesFromRoads?: number;
  /** An inland patch (tableRaw.ts's: Geisa's big table): its land classes laid as Geisa's first patch's, not a coast's. */
  inland?: boolean;
  /** A patch the 1985 line crosses: the line and a point west of it (patchSides.ts). */
  sides?: { line: [number, number][][]; west: [number, number] };
}
/** The grid (ground.json `grid`). */
export interface Grid { x0: number; y0: number; step: number; nx: number; ny: number; heightScale: number }

/** The 30 m grid's heights decoded (as src/area/area.ts decodeGrid). */
export function gridHeights(g: Grid, raw: Uint8Array): Float32Array {
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), h = new Float32Array(g.nx * g.ny);
  for (let j = 0; j < g.ny; j++) { let acc = 0; for (let i = 0; i < g.nx; i++) { const k = j * g.nx + i; acc += view.getInt16(2 * k, true); h[k] = acc * g.heightScale; } }
  return h;
}

/** Catmull-Rom weights at share `t`. */
function catmullRomWeights(t: number): [number, number, number, number] {
  const t2 = t * t, t3 = t2 * t;
  return [(-t3 + 2 * t2 - t) / 2, (3 * t3 - 5 * t2 + 2) / 2, (-3 * t3 + 4 * t2 + t) / 2, (t3 - t2) / 2];
}

/** The grid's height at (x, y), Catmull-Rom (through every grid point). */
export function smoothHeight(g: Grid, h: Float32Array, x: number, y: number): number {
  const fx = (x - g.x0) / g.step, fy = (y - g.y0) / g.step, i = Math.floor(fx), j = Math.floor(fy), wx = catmullRomWeights(fx - i), wy = catmullRomWeights(fy - j);
  let v = 0;
  for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) {
    const ii = Math.min(g.nx - 1, Math.max(0, i - 1 + a)), jj = Math.min(g.ny - 1, Math.max(0, j - 1 + b));
    v += wx[a]! * wy[b]! * h[jj * g.nx + ii]!;
  }
  return v;
}

/** The material ids every WSTEP m over patch `box`, each land class laid with its material by `ofClass` (INLAND or
 * COAST): the land cover's triangles, or the dump's `cover` raster (the natural cover; roads, water and houses are
 * drawn by their distance fields). */
export function materialIds(raw: Raw, box: Box, ofClass: Record<number, number>, cover?: Cover): Uint8Array {
  const n = box.w / WSTEP + 1, ny = box.h / WSTEP + 1, ids = new Uint8Array(n * ny).fill(M.meadow);
  if (cover) {
    if (cover.step !== WSTEP || cover.n !== n || (cover.ny ?? cover.n) !== ny) throw new Error(`patch ${cover.id}: its cover is ${cover.n} by ${cover.ny ?? cover.n} cells of ${cover.step} m, the patch needs ${n} by ${ny} of ${WSTEP}`);
    const cls = Buffer.from(cover.ids, 'base64');
    for (let c = 0; c < n * ny; c++) ids[c] = ofClass[cls[c]!] ?? M.meadow;
    return warpBorders(ids, n, ny);
  }
  const cell = (x: number, y: number) => [(x - box.x0) / WSTEP, (y - box.y0) / WSTEP] as const;
  for (const t of raw.tiles) {
    if (!t.mesh) continue;
    const v = t.mesh.vertices, tri = t.mesh.triangles;
    for (let f = 0; f < t.mesh.faces.length; f++) {
      const id = ofClass[t.mesh.faces[f]!] ?? M.meadow, a = tri[3 * f]!, b = tri[3 * f + 1]!, c = tri[3 * f + 2]!;
      fillTriangle(ids, n, ny, [cell(v[3 * a]!, v[3 * a + 1]!), cell(v[3 * b]!, v[3 * b + 1]!), cell(v[3 * c]!, v[3 * c + 1]!)], id);
    }
  }
  return warpBorders(ids, n, ny);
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
function warpBorders(ids: Uint8Array, n: number, ny: number): Uint8Array {
  const out = new Uint8Array(ids.length), at = (i: number, j: number) => ids[Math.min(ny - 1, Math.max(0, Math.round(j))) * n + Math.min(n - 1, Math.max(0, Math.round(i)))]!;
  for (let j = 0; j < ny; j++) for (let i = 0; i < n; i++) {
    const dx = wobble(i, j, 40, 1) * 0.7 + wobble(i, j, 9, 2) * 0.3, dy = wobble(i, j, 40, 3) * 0.7 + wobble(i, j, 9, 4) * 0.3;
    const far = at(i + (dx * WANDER) / WSTEP, j + (dy * WANDER) / WSTEP), own = ids[j * n + i]!;
    out[j * n + i] = own === M.forest || far === M.forest ? far : own;
  }
  return out;
}

/** Fills the cells inside triangle `p` (in cell units) with `id`. */
function fillTriangle(ids: Uint8Array, n: number, ny: number, p: readonly (readonly [number, number])[], id: number): void {
  const [a, b, c] = p as [readonly [number, number], readonly [number, number], readonly [number, number]];
  const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(n - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
  const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(ny - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
  if (x0 > x1 || y0 > y1 || area === 0) return;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const w0 = ((b[0] - x) * (c[1] - y) - (c[0] - x) * (b[1] - y)) / area, w1 = ((c[0] - x) * (a[1] - y) - (a[0] - x) * (c[1] - y)) / area;
    if (w0 >= 0 && w1 >= 0 && w0 + w1 <= 1) ids[y * n + x] = id;
  }
}

/** The ids as soft weights: each cell's share of each material over a small disc (radius SOFT cells); two RGBA8
 * layers (`n` cells a row, `ny` rows). The borders' wander is the shader's (patchGround.ts). */
export function softWeights(ids: Uint8Array, n: number, ny: number): Uint8Array {
  const SOFT = 1, out = new Uint8Array(n * ny * 8), w = new Float32Array(8);
  for (let y = 0; y < ny; y++) for (let x = 0; x < n; x++) {
    w.fill(0);
    let sum = 0;
    for (let dy = -SOFT; dy <= SOFT; dy++) for (let dx = -SOFT; dx <= SOFT; dx++) {
      if (dx * dx + dy * dy > SOFT * SOFT) continue;
      const sx = Math.min(n - 1, Math.max(0, x + dx)), sy = Math.min(ny - 1, Math.max(0, y + dy));
      w[ids[sy * n + sx]!]! += 1; sum++;
    }
    for (let m = 0; m < 8; m++) out[(m < 4 ? 0 : n * ny * 4) + (y * n + x) * 4 + (m % 4)] = Math.round((255 * w[m]!) / sum);
  }
  return out;
}

/** How far round a spot the ground is averaged to tell a hollow, m. */
const HOLLOW = 60;

/** Each weight cell's wetness (0 to 255): how far its ground lies below the mean of the ground within HOLLOW m (a
 * hollow holds water; a rise dries), from the patch's heights (`hn` cells a row, `hny` rows, HSTEP m) onto the weight
 * cells (`wn` a row, `wny` rows). */
export function wetness(heights: Float32Array, hn: number, hny: number, wn: number, wny: number): Uint8Array {
  // A box mean by summed areas, then each weight cell's depth below it: 3 m below reads as soaked.
  const sat = new Float64Array((hn + 1) * (hny + 1)), r = Math.round(HOLLOW / HSTEP), out = new Uint8Array(wn * wny);
  for (let j = 0; j < hny; j++) for (let i = 0; i < hn; i++) sat[(j + 1) * (hn + 1) + i + 1] = heights[j * hn + i]! + sat[j * (hn + 1) + i + 1]! + sat[(j + 1) * (hn + 1) + i]! - sat[j * (hn + 1) + i]!;
  const mean = (i: number, j: number) => {
    const a = Math.max(0, i - r), b = Math.max(0, j - r), c = Math.min(hn, i + r + 1), d = Math.min(hny, j + r + 1);
    return (sat[d * (hn + 1) + c]! - sat[b * (hn + 1) + c]! - sat[d * (hn + 1) + a]! + sat[b * (hn + 1) + a]!) / ((c - a) * (d - b));
  };
  for (let y = 0; y < wny; y++) for (let x = 0; x < wn; x++) {
    const i = Math.min(hn - 1, Math.round((x * WSTEP) / HSTEP)), j = Math.min(hny - 1, Math.round((y * WSTEP) / HSTEP));
    out[y * wn + x] = Math.round(255 * Math.min(1, Math.max(0, (mean(i, j) - heights[j * hn + i]!) / 3)));
  }
  return out;
}
