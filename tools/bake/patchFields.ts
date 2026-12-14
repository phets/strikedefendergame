/**
 * The hi-fi patch's distance fields and water (a video game's terrain, tools/bake/patch.ts): the roads', houses' and
 * water lines' distance fields (edges.ts) the shader draws them by, the mapped water areas' signed distance, the land
 * cover cut by roads and water for the field splitter, the fields' gateways onto the roads, and the rivers' banks
 * levelled in the heights.
 *
 * Render-only: the rules never read it.
 *
 * @module
 */

import type { Line } from './roadGraph.ts';
import { seeded } from './fields.ts';
import { footprintDistance, lineDistance, type EdgeLine } from './edges.ts';
import { HSTEP, M, WSTEP, type Box, type Raw } from './patchGrid.ts';

/** Road classes laid as asphalt (paved); the rest of the drawn roads as gravel (tracks, unpaved). */
const PAVED = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'service', 'pedestrian', 'living_street']);

/** The land cover with what cuts farmland into blocks painted over it (roads, tracks, water): for the field splitter
 * only, since the ground's own weights keep the natural cover and the hard features are drawn by their distance
 * fields (edges.ts). */
export function blocked(raw: Raw, box: Box, natural: Uint8Array): Uint8Array {
  const n = box.w / WSTEP + 1, ny = box.h / WSTEP + 1, ids = natural.slice();
  for (const t of raw.tiles) for (const l of t.lines) {
    if (l.kind === 'river' || l.kind === 'stream') paintLine(ids, n, ny, box, l, Math.max(1.5, waterWidth(l)), M.water);
    else if (l.kind === 'road' && (PAVED.has(l.cls) || l.cls === 'track')) paintLine(ids, n, ny, box, l, l.width, M.gravel);
  }
  return ids;
}

/** A water line's width, m: its own, except an untagged river's 20 m (the map's default for the class, which made the
 * Ulster at Geisa, about 10 m, a 20 m river): 10 m. */
export function waterWidth(l: Line): number {
  return l.kind === 'river' && l.width === 20 ? 10 : l.width;
}

/** Each cell's signed distance to the mapped water areas' edge (m, negative in the water, ±12.7), from the land cover's
 * water cells: a chamfer each way, then smoothed twice so the edge runs straight between the 2 m cells. */
export function waterAreaDistance(ids: Uint8Array, n: number, ny: number): Float32Array {
  const isWater = (c: number) => ids[c] === M.water, out = new Float32Array(n * ny);
  const chamfer = (seed: (c: number) => boolean) => {
    const d = new Float32Array(n * ny);
    for (let c = 0; c < n * ny; c++) d[c] = seed(c) ? 0 : 1e9;
    const pass = (y0: number, y1: number, dy: number, x0: number, x1: number, dx: number) => {
      for (let y = y0; y !== y1; y += dy) for (let x = x0; x !== x1; x += dx) {
        const c = y * n + x;
        if (x - dx >= 0 && x - dx < n) d[c] = Math.min(d[c]!, d[c - dx]! + 1);
        if (y - dy >= 0 && y - dy < ny) d[c] = Math.min(d[c]!, d[c - dy * n]! + 1);
      }
    };
    pass(0, ny, 1, 0, n, 1); pass(ny - 1, -1, -1, n - 1, -1, -1);
    return d;
  };
  const toWater = chamfer(isWater), toLand = chamfer(c => !isWater(c));
  for (let c = 0; c < n * ny; c++) out[c] = Math.max(-12.7, Math.min(12.7, (isWater(c) ? 0.5 - toLand[c]! : toWater[c]! - 0.5) * WSTEP));
  for (let k = 0; k < 2; k++) {
    const src = out.slice();
    for (let y = 1; y < ny - 1; y++) for (let x = 1; x < n - 1; x++) {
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
export const REACH = 25;

/** The patch's distance fields: roads, houses and water (edgeFields). */
export interface EdgeFields { roads: ReturnType<typeof lineDistance>; houses: Float32Array; water: ReturnType<typeof lineDistance> }

/** The patch's distance fields (edges.ts): roads (edges.bin R, G, B: distance to the centre and half-width in tenths of
 * a metre, kind), houses (A: signed distance in tenths, offset 12.8 m), water (edges2.bin R, G). */
export function edgeFields(raw: Raw, box: Box, n: number, ny: number, waterArea?: Float32Array): EdgeFields {
  const g = { n, ny, step: WSTEP, x0: box.x0, y0: box.y0 }, roadLines: EdgeLine[] = [], waterLines: EdgeLine[] = [], rings: number[][] = [];
  for (const t of raw.tiles) {
    for (const l of t.lines) {
      if (l.kind === 'river' || l.kind === 'stream') for (const pts of outsideWater(l.pts, box, n, ny, waterArea)) waterLines.push({ pts, width: Math.max(1.5, waterWidth(l)), kind: 1 });
      else if (l.kind === 'road' && (PAVED.has(l.cls) || l.cls === 'track')) roadLines.push({ pts: l.pts, width: ROAD_WIDTH[l.cls] ?? l.width, kind: roadKind(l) });
    }
    for (const b of t.buildings) rings.push(b.ring);
  }
  return { roads: lineDistance(roadLines, g, REACH), houses: footprintDistance(rings, g, 12.7), water: lineDistance(waterLines, g, REACH) };
}

/** A water line's runs of points (x, y, z triples) outside the mapped water areas (more than 2 m inside one: a river's
 * centre line through its own mapped area, as the Trave's): drawn there, the line's 25 m reach hid the area round it (the
 * shader takes an area's edge only beyond every line's reach). Without the areas, the whole line. */
function outsideWater(pts: readonly number[], box: Box, n: number, ny: number, waterArea?: Float32Array): number[][] {
  if (!waterArea) return [[...pts]];
  const out: number[][] = [];
  let run: number[] = [];
  for (let k = 0; k < pts.length; k += 3) {
    const i = Math.round((pts[k]! - box.x0) / WSTEP), j = Math.round((pts[k + 1]! - box.y0) / WSTEP);
    const isIn = i >= 0 && j >= 0 && i < n && j < ny && waterArea[j * n + i]! < -2;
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

/** How far a gateway's trampled patch reaches inside its field, m. */
const GATE = 9;
/** The gateways' bare soil (edges2.bin B, 0–255): where a field's edge comes within 4 m of a road, up to two gates a
 * field (seeded, at least 60 m apart), each a trampled patch fading out over GATE m inside the field. */
export function gateways(fieldOf: Uint16Array, roads: ReturnType<typeof lineDistance>, n: number, ny: number): Uint8Array {
  const out = new Uint8Array(n * ny), candidates = new Map<number, number[]>(), rnd = seeded(85);
  for (let c = 0; c < n * ny; c++) {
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
        if (xx < 0 || yy < 0 || xx >= n || yy >= ny || fieldOf[cc] !== f || d > GATE) continue;
        out[cc] = Math.max(out[cc]!, Math.round(255 * (1 - d / GATE) ** 1.5));
      }
    }
  }
  return out;
}

/** Paints line `l` (area frame) `width` m wide into the cells of patch `box` with `id`. */
function paintLine(ids: Uint8Array, n: number, ny: number, box: Box, l: Line, width: number, id: number): void {
  const r = width / 2 / WSTEP;
  for (let k = 3; k < l.pts.length; k += 3) {
    const ax = (l.pts[k - 3]! - box.x0) / WSTEP, ay = (l.pts[k - 2]! - box.y0) / WSTEP, bx = (l.pts[k]! - box.x0) / WSTEP, by = (l.pts[k + 1]! - box.y0) / WSTEP;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - r)), x1 = Math.min(n - 1, Math.ceil(Math.max(ax, bx) + r));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - r)), y1 = Math.min(ny - 1, Math.ceil(Math.max(ay, by) + r));
    const dx = bx - ax, dy = by - ay, d2 = dx * dx + dy * dy || 1;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / d2));
      if (Math.hypot(x - ax - t * dx, y - ay - t * dy) <= r) ids[y * n + x] = id;
    }
  }
}

/** The rivers' banks (levelRiverBanks): how far from the line the ground is levelled, where the bank flattens out, and
 * how deep the water lies below the meadow at the line, m. */
const BANK_REACH = 26, BANK_FLAT = 9, BANK_DEPTH = 1.1;
/** The river's old wide channel levelled (the lead on step 8a: the land cover's 25 m water area had carved a channel
 * between embankments into the 30 m grid's heights, and the river now drawn at its 10 m showed as a canal): within
 * BANK_REACH m of a river's line the ground is lifted to the meadow's level round it (the heights at BANK_REACH to
 * BANK_REACH + 12 m, averaged nearby), then a gentle bank carved down to the water: level from BANK_FLAT m, the water
 * BANK_DEPTH m below it at the line; `isLiftOnly`, the lift alone (the rivers' courses carve their channels,
 * riverCourse.ts). */
export function levelRiverBanks(raw: Raw, box: Box, heights: Float32Array, n: number, ny: number, waterArea?: Float32Array, wn = 0, wny = 0, isLiftOnly = false): void {
  const rivers = raw.tiles.flatMap(t => t.lines).filter(l => l.kind === 'river').flatMap(l => outsideWater(l.pts, box, wn, wny, waterArea).map(pts => ({ pts, width: waterWidth(l), kind: 1 })));
  if (!rivers.length) return;
  const g = { n, ny, step: HSTEP, x0: box.x0, y0: box.y0 }, d = lineDistance(rivers, g, BANK_REACH + 14).dist;
  // The meadow's level: each cell's mean over the ring of cells BANK_REACH to BANK_REACH + 12 m from the line, within
  // 40 m of it (a box blur of the ring's heights and of its count).
  const ring = new Float32Array(n * ny), count = new Float32Array(n * ny), r = Math.ceil(40 / HSTEP);
  for (let c = 0; c < n * ny; c++) if (d[c]! >= BANK_REACH && d[c]! <= BANK_REACH + 12) { ring[c] = heights[c]!; count[c] = 1; }
  const blur = (a: Float32Array) => {
    const t = new Float32Array(n * ny), o = new Float32Array(n * ny);
    for (let j = 0; j < ny; j++) { let acc = 0; for (let i = -r; i < n; i++) { if (i + r < n) acc += a[j * n + i + r]!; if (i - r - 1 >= 0) acc -= a[j * n + i - r - 1]!; if (i >= 0) t[j * n + i] = acc; } }
    for (let i = 0; i < n; i++) { let acc = 0; for (let j = -r; j < ny; j++) { if (j + r < ny) acc += t[(j + r) * n + i]!; if (j - r - 1 >= 0) acc -= t[(j - r - 1) * n + i]!; if (j >= 0) o[j * n + i] = acc; } }
    return o;
  };
  const sum = blur(ring), num = blur(count);
  for (let c = 0; c < n * ny; c++) {
    if (d[c]! >= BANK_REACH || num[c]! < 1) continue;
    const meadow = sum[c]! / num[c]!, fade = Math.min(1, Math.max(0, (BANK_REACH - d[c]!) / 6));
    // (Lifted only, where the rivers' courses carve their own channels: riverCourse.ts.)
    const bank = isLiftOnly ? meadow : meadow - BANK_DEPTH * Math.max(0, Math.min(1, (BANK_FLAT - d[c]!) / (BANK_FLAT - 3)));
    // The bank's profile, blended in over the reach's outer 6 m.
    heights[c] = heights[c]! + (bank - heights[c]!) * fade;
  }
}
