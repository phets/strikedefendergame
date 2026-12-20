/**
 * @module
 * The marks' binning (markLayer.ts): each shape added to the tiles it reaches (the ground's over the area round the
 * patch, the screen's every TILE_PX), widened by its width at its distance, so a pixel looks only at its tile's few.
 *
 * Each shape's tiles are kept as a box of tiles, and the tiles' lists written straight into the lists' texture from
 * them (a count a tile, then each tile's shapes in their order), not gathered into 8192 arrays first: the same lists,
 * a tile's shapes in the order they were added, cut off where the texture is full (the marks' dirty ranges,
 * 2026-12-09).
 */

import * as THREE from 'three/webgpu';
import type { HeightFn } from '../types';
import { KIND, LIST_ROW, LIST_ROWS, SHAPE_ROW, SHAPE_ROWS, TILES, TILE_PX } from './markLayout';
import type { MarkGpu, Shape } from './markTypes';
import { FILM, FILM_INKS, PEN_M } from './projector';

/** How far behind a roof the ground its pixels are binned by may lie, m. */
const ROOF_REACH = 40;
/** The tiles: the ground's, then the screen's. */
const ALL_TILES = TILES * TILES * 2;

/** How far past its width a thrown stroke's glow and fringe reach, px (Ink.thrown). */
const THROWN_REACH = 8;

/** A point, worked out in place. */
const v = new THREE.Vector3();

/** One layer's bins: each shape's box of tiles (its grid's first tile, then i0, j0, i1, j1; none where i1 < i0), and a
 * count, a next free entry and an end a tile. */
export interface Bins { boxes: Int32Array; count: Uint32Array; next: Uint32Array; end: Uint32Array }

/** Bins for the most shapes a frame. */
export function makeBins(): Bins {
  return { boxes: new Int32Array(SHAPE_ROW * SHAPE_ROWS * 5), count: new Uint32Array(ALL_TILES), next: new Uint32Array(ALL_TILES), end: new Uint32Array(ALL_TILES) };
}

/** Each tile's shapes (the ground's tiles, then the screen's), by each shape's reach: its points' box widened by its
 * width (px turned to metres at the shape's distance from `camera` on the ground); into `bins` (boxes and counts). */
export function binShapes(bins: Bins, shapes: readonly Shape[], camera: THREE.PerspectiveCamera, w: number, h: number, box: MarkGpu['box'], heightAt: HeightFn): void {
  const tile = box.size / TILES;
  bins.count.fill(0);
  const metresPerPx = (2 * Math.tan((camera.fov * Math.PI) / 360)) / (camera.zoom * Math.max(1, h));
  for (let k = 0; k < shapes.length; k++) {
    const s = shapes[k]!;
    reachOf(s, REACH);
    const x0 = REACH[0]!, y0 = REACH[1]!, x1 = REACH[2]!, y1 = REACH[3]!;
    if (s.space === 0) {
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, mpp = Math.max(0.05, v.set(cx, heightAt(cx, cy), -cy).distanceTo(camera.position) * metresPerPx);
      // (A roof's pixels find their tile by the ground behind them, along the ray: as far again as a tall house.)
      const pad = ((s.ink.width ?? 0) / 2 + (s.ink.casing ?? 0) + 2 + (s.ink.glow ? (s.ink.width ?? 0) * 4 : 0) + (s.ink.thrown ? THROWN_REACH : 0)) * mpp * 3 + (s.ink.pen ? PEN_M / 2 : 0) + (FILM_INKS.has(s.ink.rgb) || s.ink.film ? PEN_M / 2 + (s.ink.filmUncut ? 0 : (FILM.marginM + FILM.reachPx * mpp) * 1.3) : 0) + (s.ink.metres ?? 0) / 2 + (s.kind === KIND.roof ? ROOF_REACH : 0);
      cover(bins, k, 0, (x0 - pad - box.x0) / tile, (y0 - pad - box.y0) / tile, (x1 + pad - box.x0) / tile, (y1 + pad - box.y0) / tile, TILES, TILES);
    } else {
      const pad = (s.ink.width ?? 0) / 2 + (s.ink.casing ?? 0) + 2 + (s.ink.glow ? (s.ink.width ?? 0) * 4 : 0);
      cover(bins, k, TILES * TILES, (x0 - pad) / TILE_PX, (y0 - pad) / TILE_PX, (x1 + pad) / TILE_PX, (y1 + pad) / TILE_PX, Math.min(TILES, Math.ceil(w / TILE_PX)), Math.min(TILES, Math.ceil(h / TILE_PX)));
    }
  }
}

/** Shape `k`'s box of tiles, from (i0, j0) to (i1, j1) of a `nx` × `ny` grid starting at `base`, kept, and each tile in
 * it counted (none where a bound is not a number). */
function cover(bins: Bins, k: number, base: number, i0: number, j0: number, i1: number, j1: number, nx: number, ny: number): void {
  const a = Math.max(0, Math.floor(i0)), b = Math.max(0, Math.floor(j0)), c = Math.min(nx - 1, Math.floor(i1)), d = Math.min(ny - 1, Math.floor(j1));
  const { boxes, count } = bins, at = k * 5, isSome = c >= a && d >= b;
  boxes[at] = base; boxes[at + 1] = isSome ? a : 0; boxes[at + 2] = isSome ? b : 0; boxes[at + 3] = isSome ? c : -1; boxes[at + 4] = isSome ? d : -1;
  if (isSome) for (let j = b; j <= d; j++) for (let i = a; i <= c; i++) count[base + j * TILES + i]!++;
}

/** The tiles' heads (where each tile's list starts, how long) and their lists written from `bins` for `n` shapes, each
 * number only where it differs from what is there; how many list entries are in use, and whether anything changed. */
export function writeTiles(bins: Bins, n: number, heads: Float32Array, list: Float32Array): { used: number; changed: boolean } {
  const { boxes, count, next, end } = bins, room = LIST_ROW * LIST_ROWS;
  let at = 0, changed = false;
  for (let t = 0; t < ALL_TILES; t++) {
    const m = Math.min(count[t]!, room - at), half = t < TILES * TILES ? 0 : 1, local = t - half * TILES * TILES;
    const texel = (Math.floor(local / TILES) * TILES * 2 + half * TILES + (local % TILES)) * 4;
    if (heads[texel] !== at || heads[texel + 1] !== m) { heads[texel] = at; heads[texel + 1] = m; changed = true; }
    next[t] = at; end[t] = at + m;
    at += m;
  }
  // (Each tile's shapes in their order, the first of them that fit.)
  for (let k = 0; k < n; k++) {
    const b = k * 5, base = boxes[b]!, i0 = boxes[b + 1]!, j0 = boxes[b + 2]!, i1 = boxes[b + 3]!, j1 = boxes[b + 4]!;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const t = base + j * TILES + i, q = next[t]!;
      if (q >= end[t]!) continue;
      if (list[q] !== k) { list[q] = k; changed = true; }
      next[t] = q + 1;
    }
  }
  return { used: at, changed };
}

/** reachOf's box, written in place each shape. */
const REACH = new Float64Array(4);

/** A shape's points' box (x0, y0, x1, y1), into `out`. */
function reachOf(s: Shape, out: Float64Array): Float64Array {
  const p = s.p;
  if (s.kind === KIND.arc || s.kind === KIND.disc) return box4(out, p[0]! - p[2]!, p[1]! - p[2]!, p[0]! + p[2]!, p[1]! + p[2]!);
  if (s.kind === KIND.rect) return box4(out, p[0]! - p[2]!, p[1]! - p[3]!, p[0]! + p[2]!, p[1]! + p[3]!);
  if (s.kind === KIND.dome) return box4(out, p[0]! - p[2]!, p[1]! - p[3]!, p[0]! + p[2]!, p[1]!);
  // (A turned glyph on the ground: every way its box can lie round its middle.)
  if (s.kind === KIND.glyph && p[8]) { const r = Math.hypot(p[2]! - p[0]!, p[3]! - p[1]!) / 2, x = (p[0]! + p[2]!) / 2, y = (p[1]! + p[3]!) / 2; return box4(out, x - r, y - r, x + r, y + r); }
  if (s.kind === KIND.roof) { const r = Math.hypot(p[2]!, p[3]!); return box4(out, p[0]! - r, p[1]! - r, p[0]! + r, p[1]! + r); }
  if (s.kind === KIND.triangle || s.kind === KIND.quad) return box4(out, Math.min(p[0]!, p[2]!, p[4]!), Math.min(p[1]!, p[3]!, p[5]!), Math.max(p[0]!, p[2]!, p[4]!), Math.max(p[1]!, p[3]!, p[5]!));
  return box4(out, Math.min(p[0]!, p[2]!), Math.min(p[1]!, p[3]!), Math.max(p[0]!, p[2]!), Math.max(p[1]!, p[3]!));
}

/** `out` set to (a, b, c, d). */
function box4(out: Float64Array, a: number, b: number, c: number, d: number): Float64Array {
  out[0] = a; out[1] = b; out[2] = c; out[3] = d;
  return out;
}
