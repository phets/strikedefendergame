/**
 * The field splitter (the look trial's step 2; the scope's main look risk): the map's farmland, which comes as large
 * land-use areas, cut into the single fields a farm works, each with its crop, the direction it is ploughed and
 * drilled, and how far each spot lies from its edge (for headlands).
 *
 * On a grid of the patch's materials (patch.ts, every WSTEP m):
 * 1. the farmland is cut into blocks by whatever crosses it (tracks, roads, streams, woods: anything not farmland);
 * 2. each block's long axis is found (its cells' principal axis); fields are ploughed along it;
 * 3. a block is cut into fields across and along that axis by the farming of its side of the 1985 border: the
 *    GDR's collective farms (LPG) worked fields of a few hundred metres (COLLECTIVE); the Federal Republic's small
 *    farms, strips a few dozen metres wide (SMALL_STRIPS, for the patches west of the line);
 * 4. each field draws a crop from a summer-of-1985 mix (CROPS), a tint and a growth stage, the same every bake;
 * 5. each cell's distance to its field's edge is measured (to 30 m), for the headland the plough turns on.
 *
 * Pure; plain arrays in and out.
 *
 * @module
 */

/** A farming style: how wide and long its fields run, m (each a range a field's size is drawn from). */
export interface Farming { width: [number, number]; length: [number, number] }
/** The GDR's collective fields (Geisa's side in 1985). */
export const COLLECTIVE: Farming = { width: [140, 320], length: [260, 520] };
/** The Federal Republic's small strips (west of the line). */
export const SMALL_STRIPS: Farming = { width: [18, 55], length: [150, 400] };

/** The crops of a summer's day in 1985, with their shares: what a field shows from above. */
export const CROPS = [
  { id: 'wheat', share: 0.28 }, { id: 'barley', share: 0.18 }, { id: 'rye', share: 0.08 }, { id: 'maize', share: 0.1 },
  { id: 'potato', share: 0.08 }, { id: 'clover', share: 0.12 }, { id: 'stubble', share: 0.1 }, { id: 'ploughed', share: 0.06 },
] as const;

/** A field: its crop (index into CROPS), the direction it is worked (radians from east, counter-clockwise), its tint
 * (−1 to 1: drier to lusher) and its growth stage (0 to 1). */
export interface Field { crop: number; angle: number; tint: number; stage: number }
/** The splitter's result: each cell's field (0: none; field i is fields[i − 1]), each cell's distance to its field's
 * edge (in EDGE_UNIT, to EDGE_MAX), and the fields. */
export interface Fields { fieldOf: Uint16Array; edge: Uint8Array; fields: Field[] }

/** How far the edge distance is measured, m. */
export const EDGE_MAX = 30;
/** The edge distance's stored unit, m: an eighth of a metre (stored in whole metres, every contour stepped a metre
 * at a time: the headland's lines were scalloped). EDGE_MAX in this unit fits a byte. */
export const EDGE_UNIT = 1 / 8;
/** The smallest block made fields of, m² (smaller farmland is left as one field). */
const MIN_BLOCK = 2500;

/** A seeded number generator (0 to 1), the same fields every bake. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}

/** The farmland's fields (the module comment), on a grid of `step` m, `n` cells a row and `ny` rows (n when not given:
 * a square), whose cells with id `farm` are farmland. */
export function splitFields(ids: Uint8Array, n: number, step: number, farm: number, farming: Farming = COLLECTIVE, seed = 1985, ny = n): Fields {
  const rnd = seeded(seed), fieldOf = new Uint16Array(n * ny), fields: Field[] = [];
  for (const block of blocksOf(ids, n, ny, farm)) {
    if (block.length * step * step < MIN_BLOCK) { fields.push(newField(rnd, 0)); for (const c of block) fieldOf[c] = fields.length; continue; }
    cutBlock(block, n, step, farming, rnd, fieldOf, fields);
  }
  byPlace(fieldOf, n, step, fields, seed);
  return { fieldOf, edge: edgeDistance(fieldOf, n, ny, step), fields };
}

/** The farmland's blocks: its 4-connected runs of `farm` cells, each as its cell indices. */
function blocksOf(ids: Uint8Array, n: number, ny: number, farm: number): number[][] {
  const seen = new Uint8Array(n * ny), out: number[][] = [];
  for (let start = 0; start < n * ny; start++) {
    if (seen[start] || ids[start] !== farm) continue;
    const block = [start];
    seen[start] = 1;
    for (let k = 0; k < block.length; k++) {
      const c = block[k]!, x = c % n, y = (c - x) / n;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const ax = x + dx, ay = y + dy, nc = ay * n + ax;
        if (ax < 0 || ay < 0 || ax >= n || ay >= ny || seen[nc] || ids[nc] !== farm) continue;
        seen[nc] = 1;
        block.push(nc);
      }
    }
    out.push(block);
  }
  return out;
}

/** A block's long axis, radians from east (its cells' principal axis). */
export function longAxis(block: readonly number[], n: number): number {
  let mx = 0, my = 0;
  for (const c of block) { mx += c % n; my += Math.floor(c / n); }
  mx /= block.length; my /= block.length;
  let sxx = 0, syy = 0, sxy = 0;
  for (const c of block) { const dx = (c % n) - mx, dy = Math.floor(c / n) - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
  return 0.5 * Math.atan2(2 * sxy, sxx - syy);
}

/** Block `block` cut into fields along and across its long axis, by `farming`; each field added to `fields`, its
 * cells marked in `fieldOf`. */
function cutBlock(block: readonly number[], n: number, step: number, farming: Farming, rnd: () => number, fieldOf: Uint16Array, fields: Field[]): void {
  const angle = longAxis(block, n), ca = Math.cos(angle), sa = Math.sin(angle);
  const along = (c: number) => ((c % n) * ca + Math.floor(c / n) * sa) * step, across = (c: number) => (-(c % n) * sa + Math.floor(c / n) * ca) * step;
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const c of block) { const u = along(c), v = across(c); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const cuts = (lo: number, hi: number, [a, b]: [number, number]) => { const out = [lo]; while (out.at(-1)! + a < hi) out.push(Math.min(hi, out.at(-1)! + a + rnd() * (b - a))); if (hi - out.at(-1)! < a / 2 && out.length > 1) out.pop(); return out; };
  const us = cuts(u0, u1 + 1e-6, farming.length), vs = cuts(v0, v1 + 1e-6, farming.width);
  const id = new Map<number, number>(), slot = (cuts: number[], x: number) => { let k = 0; while (k + 1 < cuts.length && x >= cuts[k + 1]!) k++; return k; };
  for (const c of block) {
    const key = slot(us, along(c)) * 1000 + slot(vs, across(c));
    if (!id.has(key)) { fields.push(newField(rnd, angle)); id.set(key, fields.length); }
    fieldOf[c] = id.get(key)!;
  }
}

/** Each field's crop, tint and stage drawn again from where it lies (its middle, to 50 m), not from its order: a change
 * elsewhere in the bake (a road cutting a block, a river's width) reorders the fields, and crops drawn in order then
 * moved from field to field between steps (the proof's potato ridges became clover). */
function byPlace(fieldOf: Uint16Array, n: number, step: number, fields: Field[], seed: number): void {
  const sx = new Float64Array(fields.length + 1), sy = new Float64Array(fields.length + 1), k = new Uint32Array(fields.length + 1);
  for (let c = 0; c < fieldOf.length; c++) { const f = fieldOf[c]!; if (f) { sx[f] = sx[f]! + (c % n); sy[f] = sy[f]! + Math.floor(c / n); k[f] = k[f]! + 1; } }
  fields.forEach((f, i) => {
    const id = i + 1, x = Math.round(((sx[id]! / Math.max(1, k[id]!)) * step) / 50), y = Math.round(((sy[id]! / Math.max(1, k[id]!)) * step) / 50);
    const again = newField(seeded((seed * 73856093) ^ (x * 19349663) ^ (y * 83492791)), f.angle);
    f.crop = again.crop; f.tint = again.tint; f.stage = again.stage;
  });
}

/** A new field worked along `angle`: its crop drawn from CROPS by their shares, its tint and stage. */
function newField(rnd: () => number, angle: number): Field {
  let r = rnd(), crop = 0;
  while (crop < CROPS.length - 1 && r >= CROPS[crop]!.share) { r -= CROPS[crop]!.share; crop++; }
  return { crop, angle, tint: rnd() * 2 - 1, stage: 0.6 + rnd() * 0.4 };
}

/** Each cell's distance to the nearest cell of another field (or none), m, to EDGE_MAX: a two-pass chamfer, then
 * smoothed. */
function edgeDistance(fieldOf: Uint16Array, n: number, ny: number, step: number): Uint8Array {
  const big = 1e9, d = new Float32Array(n * ny).fill(big), diag = Math.SQRT2;
  for (let c = 0; c < n * ny; c++) {
    const x = c % n, y = (c - x) / n, f = fieldOf[c];
    if (!f) { d[c] = 0; continue; }
    const isEdge = x === 0 || y === 0 || x === n - 1 || y === ny - 1 || fieldOf[c - 1] !== f || fieldOf[c + 1] !== f || fieldOf[c - n] !== f || fieldOf[c + n] !== f;
    if (isEdge) d[c] = 0;
  }
  for (let y = 0; y < ny; y++) for (let x = 0; x < n; x++) {
    const c = y * n + x;
    if (x > 0) d[c] = Math.min(d[c]!, d[c - 1]! + 1);
    if (y > 0) d[c] = Math.min(d[c]!, d[c - n]! + 1);
    if (x > 0 && y > 0) d[c] = Math.min(d[c]!, d[c - n - 1]! + diag);
    if (x < n - 1 && y > 0) d[c] = Math.min(d[c]!, d[c - n + 1]! + diag);
  }
  for (let y = ny - 1; y >= 0; y--) for (let x = n - 1; x >= 0; x--) {
    const c = y * n + x;
    if (x < n - 1) d[c] = Math.min(d[c]!, d[c + 1]! + 1);
    if (y < ny - 1) d[c] = Math.min(d[c]!, d[c + n]! + 1);
    if (x < n - 1 && y < ny - 1) d[c] = Math.min(d[c]!, d[c + n + 1]! + diag);
    if (x > 0 && y < ny - 1) d[c] = Math.min(d[c]!, d[c + n - 1]! + diag);
  }
  // Two 3 × 3 box blurs inside each field: the contours of a staircase edge (a diagonal border on the grid) become
  // straight runs, so the grass margin and the headland's lines are not saw-toothed.
  for (let pass = 0; pass < 2; pass++) {
    const src = d.slice();
    for (let y = 1; y < ny - 1; y++) for (let x = 1; x < n - 1; x++) {
      const c = y * n + x, f = fieldOf[c];
      // A field's own edge cells stay at 0: the blur rounds the contours inside, never the edge itself.
      if (!f || src[c] === 0) continue;
      let sum = 0, k = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const o = c + dy * n + dx; if (fieldOf[o] === f) { sum += src[o]!; k++; } }
      d[c] = sum / k;
    }
  }
  const out = new Uint8Array(n * ny);
  for (let c = 0; c < n * ny; c++) out[c] = Math.round(Math.min(EDGE_MAX, d[c]! * step) / EDGE_UNIT);
  return out;
}
