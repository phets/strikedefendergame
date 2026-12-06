/**
 * @module
 * The marks' binning (markLayer.ts): each shape added to the tiles it reaches (the ground's over the area round the
 * patch, the screen's every TILE_PX), widened by its width at its distance, so a pixel looks only at its tile's few.
 */

import * as THREE from 'three/webgpu';
import type { HeightFn } from '../types';
import { KIND, TILES, TILE_PX } from './markLayout';
import type { MarkGpu, Shape } from './markTypes';

/** How far behind a roof the ground its pixels are binned by may lie, m. */
const ROOF_REACH = 40;

/** A point, worked out in place. */
const v = new THREE.Vector3();

/** The tiles' lists, emptied and filled again each frame (made afresh, 8192 arrays a frame). */
const LISTS: number[][] = Array.from({ length: TILES * TILES * 2 }, () => []);

/** Each tile's shapes (the ground's tiles, then the screen's), by each shape's reach: its points' box widened by its
 * width (px turned to metres at the shape's distance from `camera` on the ground). */
export function binShapes(shapes: readonly Shape[], camera: THREE.PerspectiveCamera, w: number, h: number, box: MarkGpu['box'], heightAt: HeightFn): number[][] {
  const lists = LISTS, tile = box.size / TILES;
  for (const l of lists) l.length = 0;
  const metresPerPx = (2 * Math.tan((camera.fov * Math.PI) / 360)) / (camera.zoom * Math.max(1, h));
  shapes.forEach((s, k) => {
    reachOf(s, REACH);
    const x0 = REACH[0]!, y0 = REACH[1]!, x1 = REACH[2]!, y1 = REACH[3]!;
    if (s.space === 0) {
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, mpp = Math.max(0.05, v.set(cx, heightAt(cx, cy), -cy).distanceTo(camera.position) * metresPerPx);
      // (A roof's pixels find their tile by the ground behind them, along the ray: as far again as a tall house.)
      const pad = ((s.ink.width ?? 0) / 2 + (s.ink.casing ?? 0) + 2 + (s.ink.glow ? (s.ink.width ?? 0) * 4 : 0)) * mpp * 3 + (s.ink.metres ?? 0) / 2 + (s.kind === KIND.roof ? ROOF_REACH : 0);
      cover(lists, 0, k, (x0 - pad - box.x0) / tile, (y0 - pad - box.y0) / tile, (x1 + pad - box.x0) / tile, (y1 + pad - box.y0) / tile, TILES, TILES);
    } else {
      const pad = (s.ink.width ?? 0) / 2 + (s.ink.casing ?? 0) + 2 + (s.ink.glow ? (s.ink.width ?? 0) * 4 : 0);
      cover(lists, TILES * TILES, k, (x0 - pad) / TILE_PX, (y0 - pad) / TILE_PX, (x1 + pad) / TILE_PX, (y1 + pad) / TILE_PX, Math.min(TILES, Math.ceil(w / TILE_PX)), Math.min(TILES, Math.ceil(h / TILE_PX)));
    }
  });
  return lists;
}

/** Shape `k` added to the tiles from (i0, j0) to (i1, j1) of a `nx` × `ny` grid starting at `base`. */
function cover(lists: number[][], base: number, k: number, i0: number, j0: number, i1: number, j1: number, nx: number, ny: number): void {
  for (let j = Math.max(0, Math.floor(j0)); j <= Math.min(ny - 1, Math.floor(j1)); j++) for (let i = Math.max(0, Math.floor(i0)); i <= Math.min(nx - 1, Math.floor(i1)); i++) lists[base + j * TILES + i]!.push(k);
}

/** reachOf's box, written in place each shape. */
const REACH = new Float64Array(4);

/** A shape's points' box (x0, y0, x1, y1), into `out`. */
function reachOf(s: Shape, out: Float64Array): Float64Array {
  const p = s.p;
  if (s.kind === KIND.arc || s.kind === KIND.disc) return box4(out, p[0]! - p[2]!, p[1]! - p[2]!, p[0]! + p[2]!, p[1]! + p[2]!);
  if (s.kind === KIND.rect) return box4(out, p[0]! - p[2]!, p[1]! - p[3]!, p[0]! + p[2]!, p[1]! + p[3]!);
  if (s.kind === KIND.dome) return box4(out, p[0]! - p[2]!, p[1]! - p[3]!, p[0]! + p[2]!, p[1]!);
  if (s.kind === KIND.roof) { const r = Math.hypot(p[2]!, p[3]!); return box4(out, p[0]! - r, p[1]! - r, p[0]! + r, p[1]! + r); }
  if (s.kind === KIND.triangle || s.kind === KIND.quad) return box4(out, Math.min(p[0]!, p[2]!, p[4]!), Math.min(p[1]!, p[3]!, p[5]!), Math.max(p[0]!, p[2]!, p[4]!), Math.max(p[1]!, p[3]!, p[5]!));
  return box4(out, Math.min(p[0]!, p[2]!), Math.min(p[1]!, p[3]!), Math.max(p[0]!, p[2]!), Math.max(p[1]!, p[3]!));
}

/** `out` set to (a, b, c, d). */
function box4(out: Float64Array, a: number, b: number, c: number, d: number): Float64Array {
  out[0] = a; out[1] = b; out[2] = c; out[3] = d;
  return out;
}
