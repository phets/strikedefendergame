/**
 * @module
 * The marks' upload (markLayer.ts): the frame's shapes, anchors and tiles written into the textures the last pass
 * reads, in place (no garbage a frame), and a hash of what was written (sent only when it changes).
 */

import * as THREE from 'three/webgpu';
import { wholeData } from '../uploadUsed';
import type { HeightFn } from '../types';
import { KIND, LIST_ROW, LIST_ROWS, SHAPE_ROW, TEXELS, TILES } from './markLayout';
import type { MarkGpu, Shape } from './markTypes';
import { binShapes } from './markBinning';

/** The colours read so far, by their "r,g,b" (a frame's shapes use a few dozen: read once, not split every frame). */
const RGB = new Map<string, readonly [number, number, number]>();
/** A colour "r,g,b" as 0 to 1. */
const rgbOf = (s: string): readonly [number, number, number] => {
  let c = RGB.get(s);
  if (!c) { const [r = 0, g = 0, b = 0] = s.split(',').map(Number); RGB.set(s, c = [r / 255, g / 255, b / 255]); }
  return c;
};

/** A point, worked out in place. */
const v = new THREE.Vector3();

/** A hash of `data`'s first `n` numbers, from `seed` (FNV-1a over their bits). */
function hashOf(data: Float32Array, n: number, seed: number): number {
  const bits = new Uint32Array(data.buffer, data.byteOffset, Math.min(n, data.length));
  let h = (seed ^ 2166136261) >>> 0;
  for (let k = 0; k < bits.length; k++) h = Math.imul(h ^ bits[k]!, 16777619) >>> 0;
  return h;
}

/** The frame's shapes, anchors and tiles written into the textures; a hash of what was written. */
export function send(gpu: MarkGpu, shapes: readonly Shape[], anchors: readonly { x: number; y: number; z: number }[], camera: THREE.PerspectiveCamera, w: number, h: number, heightAt: HeightFn): number {
  const data = wholeData(gpu.shapes), a = gpu.anchors.image.data as Float32Array;
  data.fill(0);
  a.fill(0);
  anchors.forEach((p, k) => { v.set(p.x, p.z, -p.y).project(camera); a.set([(v.x + 1) / 2, (1 - v.y) / 2, v.z, v.z < 1 && v.z > -1 ? 1 : 0], k * 4); });
  // (A shape held to an anchor is given from it, px: placed where the camera drawing this frame sees the anchor, so it
  // never lags the world.)
  for (const s of shapes) if (s.space === 1 && s.anchor >= 0) {
    const ax = a[s.anchor * 4]! * w, ay = a[s.anchor * 4 + 1]! * h, n = s.kind === KIND.triangle || s.kind === KIND.quad ? 3 : s.kind === KIND.segment || s.kind === KIND.glyph ? 2 : 1;
    for (let j = 0; j < n; j++) { s.p[2 * j] = s.p[2 * j]! + ax; s.p[2 * j + 1] = s.p[2 * j + 1]! + ay; }
  }
  shapes.forEach((s, k) => writeShape(data, k, s));
  const lists = binShapes(shapes, camera, w, h, gpu.box, heightAt);
  writeTiles(gpu, lists);
  const heads = wholeData(gpu.heads);
  return hashOf(data, shapes.length * TEXELS * 4 + SHAPE_ROW * TEXELS * 4, hashOf(heads, heads.length, hashOf(a, anchors.length * 4, w * 7919 + h)));
}

/** Shape `k` into the shapes' texture: kind, space (and vital, pulse), points; widths (a glyph's cell's far corner),
 * colour, dashes, casing, anchor. */
function writeShape(data: Float32Array, k: number, s: Shape): void {
  const at = ((Math.floor(k / SHAPE_ROW) * SHAPE_ROW * TEXELS) + (k % SHAPE_ROW) * TEXELS) * 4, i = s.ink, rgb = rgbOf(i.rgb), p = s.p;
  const kind = s.kind === KIND.rect && i.width !== undefined ? KIND.outline : s.kind, glyph = s.kind === KIND.glyph;
  // (Written in place: an array of twenty a shape, every frame, was a gigabyte of a busy minute's garbage.)
  data[at] = kind; data[at + 1] = s.space + (i.vital ? 2 : 0) + (i.pulse ? 4 : 0) + (s.goesOn ? 8 : 0) + (i.keep ? 16 : 0) + (i.whole ? 32 : 0);
  data[at + 2] = p[0]!; data[at + 3] = p[1]!; data[at + 4] = p[2]!; data[at + 5] = p[3]!; data[at + 6] = p[4]!; data[at + 7] = p[5]!;
  data[at + 8] = glyph ? p[6]! : (i.width ?? 0) / 2; data[at + 9] = glyph ? p[7]! : (i.metres ?? 0) / 2;
  data[at + 10] = s.anchor; data[at + 11] = i.glow ?? 0;
  data[at + 12] = rgb[0]; data[at + 13] = rgb[1]; data[at + 14] = rgb[2]; data[at + 15] = i.alpha ?? 1;
  data[at + 16] = glyph ? s.bold ?? 0 : i.dash?.[0] ?? 0; data[at + 17] = i.dash?.[1] ?? 0;
  data[at + 18] = glyph && i.hollow ? -i.hollow : i.casing ?? 0; data[at + 19] = i.under ?? 0;
  // (A hatched triangle: its dashes' and casing's texels, which a fill does not read, carry the hatch.)
  if (i.hatch && s.kind === KIND.triangle) { data[at + 16] = i.hatch.spacing; data[at + 17] = i.hatch.width; data[at + 18] = (i.hatch.slant * Math.PI) / 180; }
}

/** How much of the lists' texture the last writeTiles filled. */
let listUsed = 0;

/** The tiles' heads (where each tile's list starts, how long) and their lists written. */
function writeTiles(gpu: MarkGpu, lists: readonly number[][]): void {
  const heads = wholeData(gpu.heads), list = wholeData(gpu.list);
  heads.fill(0);
  let at = 0;
  lists.forEach((l, t) => {
    const n = Math.min(l.length, LIST_ROW * LIST_ROWS - at), half = t < TILES * TILES ? 0 : 1, local = t - half * TILES * TILES;
    const texel = (Math.floor(local / TILES) * TILES * 2 + half * TILES + (local % TILES)) * 4;
    heads[texel] = at; heads[texel + 1] = n;
    for (let k = 0; k < n; k++) list[at + k] = l[k]!;
    at += n;
  });
  listUsed = at;
}

/** How much of the lists' texture the last frame filled (its entries). */
export function listEntriesUsed(): number {
  return listUsed;
}
