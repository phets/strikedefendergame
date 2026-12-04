/**
 * The whole play area's trees (the full-area stress measure after step 4b): the patch's baked trees (trees.bin) inside
 * the patch, and outside it every forest cell of the area's 30 m land cover filled as the bake fills a wood
 * (tools/bake/trees.ts: about 6 m apart, spruce or beech by stand, the edge lower and broadleaved), on the area's 30 m
 * heights. Kept by chunk, so the drawing (forest.ts) walks only the chunks it needs. Seeded: the same trees every run.
 *
 * @module
 */
import { drain, type Pieces } from '../look/paced';
import { mxNoise3 } from './mxNoise';
import { blendStands } from './stands';

/** How far the woods' line wanders from the grid's, in forest share (mx_noise_float's ±1 times this), and the noise's
 * cell, m, and seed: the shaders' (the far ground's wood paint, farGround.ts; the canopy hull's cut, canopyHull.ts). */
const LINE_WANDER = 0.22, LINE_CELL = 45, LINE_SEED = 9;

/**
 * Whether (x, y) is in the woods of grid `g`: its forest share, bilinear between the grid's corners (each corner the
 * share of forest among the four samples round it, as the canopy hull's), with three's noise laid over it, over a half.
 * The far ground's wood paint and the canopy hull's cut run along the same line, so the trees, the hull and the paint
 * meet on one curve, not on the grid's 30 m steps (Rendering and the lead's AAA review, 2026-11-27).
 */
export function woodsLine(g: LandGrid): (x: number, y: number) => boolean {
  const isForest = (i: number, j: number) => (i >= 0 && j >= 0 && i < g.nx && j < g.ny && g.classes[j * g.nx + i] === FOREST ? 1 : 0);
  const corner = (i: number, j: number) => (isForest(i, j) + isForest(i - 1, j) + isForest(i, j - 1) + isForest(i - 1, j - 1)) / 4;
  return (x, y) => {
    const fx = (x - g.x0) / g.step, fy = (y - g.y0) / g.step, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    const share = (corner(i, j) * (1 - u) + corner(i + 1, j) * u) * (1 - v) + (corner(i, j + 1) * (1 - u) + corner(i + 1, j + 1) * u) * v;
    // (The noise moves the line by at most about LINE_WANDER: a share far from a half decides alone.)
    if (share >= 0.5 + LINE_WANDER * 1.05) return true;
    if (share <= 0.5 - LINE_WANDER * 1.05) return false;
    return share + mxNoise3(x / LINE_CELL, y / LINE_CELL, LINE_SEED) * LINE_WANDER > 0.5;
  };
}

/** A box in the area's frame, m. */
export interface Box { x0: number; y0: number; w: number; h: number }

/** The area's trees: x, y, z, scale, turn, variant per tree (the area's frame), sorted by chunk; `start[c]` is chunk
 * c's first tree, `start[c + 1]` the one after its last. */
export interface AreaTrees { trees: Float32Array; start: Uint32Array; box: Box; chunk: number; nx: number; ny: number }

/** The 30 m grid as the area gives it (area.ts decodeGrid), with its frame. */
export interface LandGrid { x0: number; y0: number; step: number; nx: number; ny: number; heights: Float32Array; classes: Uint8Array }

/** The forest class (area.ts LAND), the woods' spacing, m, the share of a wood's inside in spruce. */
const FOREST = 2, SPACING = 6, SPRUCE_SHARE = 0.6;
/** The trees the sort goes through between two yields (well under a millisecond each). */
const SORT_PIECE = 50000;
/** The chunk's side, m. */
export const CHUNK = 100;

/** A seeded generator (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** A smooth value from 0 to 1 at (x, y) on a lattice of `cell` m. */
function patchNoise(x: number, y: number, cell: number, salt: number): number {
  const h = (i: number, j: number) => { const s = Math.sin(i * 127.1 + j * 311.7 + salt * 74.7) * 43758.5453; return s - Math.floor(s); };
  const fx = x / cell, fy = y / cell, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  return (h(i, j) * (1 - su) + h(i + 1, j) * su) * (1 - sv) + (h(i, j + 1) * (1 - su) + h(i + 1, j + 1) * su) * sv;
}

/** The area's trees in `box`: `patch` (trees.bin) inside `patchBox`, the land cover's woods outside it, `sink` m below
 * the 30 m heights (as the backdrop lies). */
export function areaTrees(g: LandGrid, box: Box, patch: Float32Array, patchBox: Box, sink: number): AreaTrees {
  return drain(areaTreesInPieces(g, box, patch, patchBox, sink));
}

/** `areaTrees` in pieces (src/render/look/paced.ts): a yield after each row of the lattice and each stretch of the
 * sort, so the sand table's frames go on while a world builds behind them. The same trees. */
export function* areaTreesInPieces(g: LandGrid, box: Box, patch: Float32Array, patchBox: Box, sink: number, isClear: (x: number, y: number) => boolean = () => true): Pieces<AreaTrees> {
  const rnd = seeded(1985), list: number[] = [];
  const cls = (x: number, y: number) => {
    const i = Math.round((x - g.x0) / g.step), j = Math.round((y - g.y0) / g.step);
    return i < 0 || j < 0 || i >= g.nx || j >= g.ny ? -1 : g.classes[j * g.nx + i]!;
  };
  const heightAt = (x: number, y: number) => {
    const fx = Math.min(g.nx - 1.001, Math.max(0, (x - g.x0) / g.step)), fy = Math.min(g.ny - 1.001, Math.max(0, (y - g.y0) / g.step));
    const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, k = j * g.nx + i, h = g.heights;
    return (h[k]! * (1 - u) + h[k + 1]! * u) * (1 - v) + (h[k + g.nx]! * (1 - u) + h[k + g.nx + 1]! * u) * v - sink;
  };
  const inPatch = (x: number, y: number) => x >= patchBox.x0 && x < patchBox.x0 + patchBox.w && y >= patchBox.y0 && y < patchBox.y0 + patchBox.h;
  const isWood = woodsLine(g);
  for (let y = box.y0; y < box.y0 + box.h; y += SPACING, yield) for (let x = box.x0; x < box.x0 + box.w; x += SPACING) {
    const px = x + (rnd() - 0.5) * SPACING * 0.8, py = y + (rnd() - 0.5) * SPACING * 0.8;
    // (Off the roads' corridors too: roadClear.ts.)
    if (inPatch(px, py) || !isWood(px, py) || !isClear(px, py)) continue;
    let isEdge = false;
    for (let k = 0; k < 8 && !isEdge; k++) { const a = (k / 8) * Math.PI * 2; isEdge = cls(px + Math.cos(a) * 10, py + Math.sin(a) * 10) !== FOREST; }
    if (isEdge && rnd() < 0.3) continue;
    const isSpruce = patchNoise(px, py, 260, 1) < SPRUCE_SHARE && (!isEdge || rnd() < 0.35);
    const variant = isSpruce ? (rnd() < 0.5 ? 0 : 1) : rnd() < 0.75 ? 2 + (rnd() < 0.5 ? 0 : 1) : 4 + (rnd() < 0.5 ? 0 : 1);
    // (The stands' borders blended: stands.ts.)
    list.push(px, py, heightAt(px, py), isEdge ? 0.6 + rnd() * 0.3 : 0.85 + rnd() * 0.3, rnd() * Math.PI * 2, isEdge ? variant : blendStands(px, py, variant));
  }
  // (The patch's trees with their stands' borders blended too: an inner tree of a wood, as the bake makes them, at least
  // 0.9 of a grown tree; the edges and the lines along the ways as baked.)
  for (let k = 0; k < patch.length; k += 6) {
    for (let j = 0; j < 5; j++) list.push(patch[k + j]!);
    const x = patch[k]!, y = patch[k + 1]!, variant = patch[k + 5]!;
    list.push(patch[k + 3]! >= 0.9 && isWood(x, y) ? blendStands(x, y, variant) : variant);
    if (k % (6 * SORT_PIECE) === 6 * SORT_PIECE - 6) yield;
  }
  // (Copied a stretch at a time: the whole area's millions of numbers in one go held a frame for about 30 ms.)
  const all = new Float32Array(list.length);
  for (let k = 0; k < list.length; k += 6 * SORT_PIECE) { const end = Math.min(list.length, k + 6 * SORT_PIECE); for (let j = k; j < end; j++) all[j] = list[j]!; yield; }
  return yield* byChunk(all, box);
}

/** Trees sorted by chunk (a counting sort). */
function* byChunk(t: Float32Array, box: Box): Pieces<AreaTrees> {
  const nx = Math.ceil(box.w / CHUNK), ny = Math.ceil(box.h / CHUNK), n = t.length / 6;
  const chunkOf = (k: number) => Math.min(ny - 1, Math.max(0, Math.floor((t[6 * k + 1]! - box.y0) / CHUNK))) * nx + Math.min(nx - 1, Math.max(0, Math.floor((t[6 * k]! - box.x0) / CHUNK)));
  const start = new Uint32Array(nx * ny + 1);
  for (let k = 0; k < n; k++) { start[chunkOf(k) + 1]!++; if (k % SORT_PIECE === SORT_PIECE - 1) yield; }
  for (let c = 0; c < nx * ny; c++) start[c + 1]! += start[c]!;
  const at = start.slice(0, nx * ny), out = new Float32Array(t.length);
  for (let k = 0; k < n; k++) { const c = chunkOf(k); out.set(t.subarray(6 * k, 6 * k + 6), 6 * at[c]!++); if (k % SORT_PIECE === SORT_PIECE - 1) yield; }
  return { trees: out, start, box, chunk: CHUNK, nx, ny };
}
