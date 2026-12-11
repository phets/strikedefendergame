/**
 * The whole play area's trees (the full-area stress measure after step 4b): the patch's baked trees (trees.bin) inside
 * the patch, and outside it every forest cell of the area's 30 m land cover filled as the bake fills a wood
 * (tools/bake/trees.ts: about 6 m apart, spruce or beech by stand, the edge lower and broadleaved), on the area's 30 m
 * heights. Kept by chunk, so the drawing (forest.ts) walks only the chunks it needs. Seeded: the same trees every run.
 *
 * @module
 */
import { drain, type Pieces } from '../core/paced';
import { mxNoise3 } from './mxNoise';
import { blendStands } from './stands';
import { gridHash } from '../hash';
import { createRng } from '../../rules/rng';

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
  // (Each corner's count of forest samples worked out once, at its first asking (-1 until then): the trees' lattice asks
  // a 30 m cell's four corners for each of its 6 m points, 16 lookups each time; past the grid's corners, none.)
  const cw = g.nx + 1, counts = new Int8Array(cw * (g.ny + 1)).fill(-1);
  const corner = (i: number, j: number) => {
    if (i < 0 || j < 0 || i > g.nx || j > g.ny) return 0;
    const k = j * cw + i;
    let c = counts[k]!;
    if (c < 0) counts[k] = c = isForest(i, j) + isForest(i - 1, j) + isForest(i, j - 1) + isForest(i - 1, j - 1);
    return c / 4;
  };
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
/** The lattice's points (and the patch's trees) between two yields, and the trees byChunk sorts between two (each piece
 * a few ms at most on the owner's laptop). */
const POINT_PIECE = 2000, CHUNK_PIECE = 10000;
/** The chunk's side, m. */
const CHUNK = 100;

/** A smooth value from 0 to 1 at (x, y) on a lattice of `cell` m. */
function patchNoise(x: number, y: number, cell: number, salt: number): number {
  const fx = x / cell, fy = y / cell, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  return (gridHash(i, j, salt) * (1 - su) + gridHash(i + 1, j, salt) * su) * (1 - sv) + (gridHash(i, j + 1, salt) * (1 - su) + gridHash(i + 1, j + 1, salt) * su) * sv;
}

/** The area's trees in `box`: `patch` (trees.bin) inside `patchBox`, the land cover's woods outside it, `sink` m below
 * the 30 m heights (as the backdrop lies). */
export function areaTrees(g: LandGrid, box: Box, patch: Float32Array, patchBox: Box, sink: number): AreaTrees {
  return drain(areaTreesInPieces(g, box, patch, patchBox, sink));
}

/** `areaTrees` in pieces (src/render/core/paced.ts): a yield after each row of the lattice and each stretch of the
 * sort, so the sand table's frames go on while a world builds behind them. The same trees. `isClear` keeps the land
 * cover's woods off the roads; `isPatchClear` keeps the patch's baked trees off ground cleared since the bake. */
export function* areaTreesInPieces(g: LandGrid, box: Box, patch: Float32Array, patchBox: Box, sink: number, isClear: (x: number, y: number) => boolean = () => true, isPatchClear: (x: number, y: number) => boolean = () => true): Pieces<AreaTrees> {
  const numbers = createRng(1985), random = () => numbers.next(), list = new FloatList();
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
  // (A yield after each row and every POINT_PIECE points: a row of the whole area is some 2,700 points, each with its
  // edge test and its noise, 100 to 350 ms a row on the owner's laptop.)
  let points = 0;
  for (let y = box.y0; y < box.y0 + box.h; y += SPACING, yield) for (let x = box.x0; x < box.x0 + box.w; x += SPACING) {
    if (++points % POINT_PIECE === 0) yield;
    const px = x + (random() - 0.5) * SPACING * 0.8, py = y + (random() - 0.5) * SPACING * 0.8;
    // (Off the roads' corridors too: roadClear.ts.)
    if (inPatch(px, py) || !isWood(px, py) || !isClear(px, py)) continue;
    let isEdge = false;
    for (let k = 0; k < 8 && !isEdge; k++) { const a = (k / 8) * Math.PI * 2; isEdge = cls(px + Math.cos(a) * 10, py + Math.sin(a) * 10) !== FOREST; }
    if (isEdge && random() < 0.3) continue;
    const isSpruce = patchNoise(px, py, 260, 1) < SPRUCE_SHARE && (!isEdge || random() < 0.35);
    const variant = isSpruce ? (random() < 0.5 ? 0 : 1) : random() < 0.75 ? 2 + (random() < 0.5 ? 0 : 1) : 4 + (random() < 0.5 ? 0 : 1);
    // (The stands' borders blended: stands.ts.)
    list.push6(px, py, heightAt(px, py), isEdge ? 0.6 + random() * 0.3 : 0.85 + random() * 0.3, random() * Math.PI * 2, isEdge ? variant : blendStands(px, py, variant));
  }
  // (The patch's trees with their stands' borders blended too: an inner tree of a wood, as the bake makes them, at least
  // 0.9 of a grown tree; the edges and the lines along the ways as baked.)
  // (A baked tree on ground the patch has cleared since its bake, `isPatchClear`, left out: a table's border strip.)
  for (let k = 0; k < patch.length; k += 6) {
    const x = patch[k]!, y = patch[k + 1]!, variant = patch[k + 5]!;
    if (!isPatchClear(x, y)) continue;
    for (let j = 0; j < 5; j++) list.push(patch[k + j]!);
    list.push(patch[k + 3]! >= 0.9 && isWood(x, y) ? blendStands(x, y, variant) : variant);
    if (k % (6 * POINT_PIECE) === 6 * POINT_PIECE - 6) yield;
  }
  // (Sorted straight from the list's blocks: a copy of it first, the whole area's millions of numbers, was an allocation
  // and a copy in one piece.)
  return yield* byChunk(list, box);
}

/** The numbers a block of FloatList holds (a power of two: 1M, 4 MB). */
const BLOCK_BITS = 20, BLOCK = 1 << BLOCK_BITS;

/** A list of numbers stored as float32 in blocks of BLOCK (in the strike video game; the trees' list, 2026-12-09): a
 * plain array of the area's millions of numbers grew by copying itself whole, some 15 ms in one piece of the build;
 * blocks are never copied as it grows. Its numbers read back as float32, as a Float32Array's. */
class FloatList {
  private readonly blocks: Float32Array[] = [];
  private last = new Float32Array(0);
  private at = 0;
  /** How many numbers it holds. */
  length = 0;

  /** Number `x` added at its end. */
  push(x: number): void {
    if (this.at === this.last.length) { this.last = new Float32Array(BLOCK); this.blocks.push(this.last); this.at = 0; }
    this.last[this.at++] = x;
    this.length++;
  }

  /** Six numbers added at its end (a tree), no array made for them. */
  push6(a: number, b: number, c: number, d: number, e: number, f: number): void {
    this.push(a); this.push(b); this.push(c); this.push(d); this.push(e); this.push(f);
  }

  /** Its number `k`. */
  get(k: number): number {
    return this.blocks[k >>> BLOCK_BITS]![k & (BLOCK - 1)]!;
  }
}

/** Trees `t` (six numbers each) sorted by chunk (a counting sort). */
function* byChunk(t: FloatList, box: Box): Pieces<AreaTrees> {
  const nx = Math.ceil(box.w / CHUNK), ny = Math.ceil(box.h / CHUNK), n = t.length / 6;
  const chunkOf = (k: number) => Math.min(ny - 1, Math.max(0, Math.floor((t.get(6 * k + 1) - box.y0) / CHUNK))) * nx + Math.min(nx - 1, Math.max(0, Math.floor((t.get(6 * k) - box.x0) / CHUNK)));
  const start = new Uint32Array(nx * ny + 1);
  for (let k = 0; k < n; k++) { start[chunkOf(k) + 1]!++; if (k % CHUNK_PIECE === CHUNK_PIECE - 1) yield; }
  for (let c = 0; c < nx * ny; c++) start[c + 1]! += start[c]!;
  const at = start.slice(0, nx * ny), out = new Float32Array(t.length);
  // (Each tree's six numbers copied by index: a view of them made a tree, 50,000 a piece, was most of the sort's time.)
  for (let k = 0; k < n; k++) {
    const to = 6 * at[chunkOf(k)]!++, from = 6 * k;
    out[to] = t.get(from); out[to + 1] = t.get(from + 1); out[to + 2] = t.get(from + 2); out[to + 3] = t.get(from + 3); out[to + 4] = t.get(from + 4); out[to + 5] = t.get(from + 5);
    if (k % CHUNK_PIECE === CHUNK_PIECE - 1) yield;
  }
  return { trees: out, start, box, chunk: CHUNK, nx, ny };
}
