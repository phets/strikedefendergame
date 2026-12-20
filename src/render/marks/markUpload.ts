/**
 * @module
 * The marks' upload (markLayer.ts): the frame's shapes, anchors and tiles written into the textures the last pass
 * reads, in place (no garbage a frame), and whether anything in them changed (they are sent only then).
 *
 * Dirty ranges (the marks' cut, 2026-12-09): each number is written only where it differs from what the texture holds
 * (last frame's), the shapes past this frame's cleared only as far as last frame's ran, and the tiles binned again only
 * when what they are binned by changed (the shapes, their widths, the camera's place, lens and the view's size, the
 * ground): a still frame writes nothing and sends nothing, a moving one only finds what moved.
 */

import * as THREE from 'three/webgpu';
import { wholeData } from '../uploadUsed';
import type { HeightFn } from '../types';
import { ANCHORS, KIND, SHAPE_ROW, SHAPE_ROWS, TEXELS } from './markLayout';
import type { MarkGpu, Shape } from './markTypes';
import { binShapes, makeBins, writeTiles, type Bins } from './markBinning';
import { FILM_INKS } from './projector';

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
/** Numbers a shape takes in the shapes' texture. */
const PER_SHAPE = TEXELS * 4;
/** What the binning reads of a shape that its texels may not carry: its width, casing, glow and metres. */
const BIN_INK = 4;

/** One layer's last frame: its shapes' count, what its tiles were binned by, the lists' entries in use, the bins. */
interface Sent {
  shapes: number; binInk: Float64Array; lens: Float64Array; heightAt: HeightFn | null; used: number; bins: Bins;
  /** The shapes' and anchors' numbers seen as bits (a written -0 or NaN told from what is there). */
  shapeBits: Uint32Array; anchorBits: Uint32Array;
}
/** Each layer's last frame (by its textures). */
const SENT = new WeakMap<MarkGpu, Sent>();
/** One shape's numbers, and the anchors', worked out before they are compared with what is there. */
const ONE = new Float32Array(PER_SHAPE), ONE_BITS = new Uint32Array(ONE.buffer), ANCHORED = new Float32Array(ANCHORS * 4), ANCHORED_BITS = new Uint32Array(ANCHORED.buffer);

/** `gpu`'s last frame, made at its first. */
function sentOf(gpu: MarkGpu): Sent {
  let s = SENT.get(gpu);
  if (!s) {
    const data = wholeData(gpu.shapes), a = gpu.anchors.image.data as Float32Array;
    s = { shapes: 0, binInk: new Float64Array(SHAPE_ROW * SHAPE_ROWS * BIN_INK), lens: new Float64Array(7).fill(NaN), heightAt: null, used: 0, bins: makeBins(), shapeBits: new Uint32Array(data.buffer, data.byteOffset, data.length), anchorBits: new Uint32Array(a.buffer, a.byteOffset, a.length) };
    SENT.set(gpu, s);
  }
  return s;
}

/** The frame's shapes, anchors and tiles written into the textures, only where they differ from the last frame's;
 * whether anything changed (the first frame always has). */
export function send(gpu: MarkGpu, shapes: readonly Shape[], anchors: readonly { x: number; y: number; z: number }[], camera: THREE.PerspectiveCamera, w: number, h: number, heightAt: HeightFn): boolean {
  const isFirst = !SENT.has(gpu), sent = sentOf(gpu), a = ANCHORED;
  a.fill(0);
  for (let k = 0; k < anchors.length; k++) { const p = anchors[k]!; v.set(p.x, p.z, -p.y).project(camera); a[k * 4] = (v.x + 1) / 2; a[k * 4 + 1] = (1 - v.y) / 2; a[k * 4 + 2] = v.z; a[k * 4 + 3] = v.z < 1 && v.z > -1 ? 1 : 0; }
  let changed = isFirst;
  for (let k = 0; k < ANCHORED_BITS.length; k++) if (sent.anchorBits[k] !== ANCHORED_BITS[k]) { sent.anchorBits[k] = ANCHORED_BITS[k]!; changed = true; }
  // (A shape held to an anchor is given from it, px: placed where the camera drawing this frame sees the anchor, so it
  // never lags the world.)
  for (const s of shapes) if (s.space === 1 && s.anchor >= 0) {
    const ax = a[s.anchor * 4]! * w, ay = a[s.anchor * 4 + 1]! * h, n = s.kind === KIND.triangle || s.kind === KIND.quad ? 3 : s.kind === KIND.segment || s.kind === KIND.glyph ? 2 : 1;
    for (let j = 0; j < n; j++) { s.p[2 * j] = s.p[2 * j]! + ax; s.p[2 * j + 1] = s.p[2 * j + 1]! + ay; }
  }
  let isShaped = false, isInked = false;
  for (let k = 0; k < shapes.length; k++) { const was = writeShape(sent, k, shapes[k]!); if (was & SHAPED) isShaped = true; if (was & INKED) isInked = true; }
  // (The shapes past this frame's that last frame's reached, cleared.)
  const bits = sent.shapeBits;
  for (let at = shapes.length * PER_SHAPE, end = sent.shapes * PER_SHAPE; at < end; at++) if (bits[at] !== 0) { bits[at] = 0; isShaped = true; }
  const isBinned = isShaped || isInked || shapes.length !== sent.shapes || isLensMoved(sent, camera, w, h) || heightAt !== sent.heightAt;
  sent.shapes = shapes.length;
  sent.heightAt = heightAt;
  if (isBinned) {
    binShapes(sent.bins, shapes, camera, w, h, gpu.box, heightAt);
    const tiles = writeTiles(sent.bins, shapes.length, wholeData(gpu.heads), wholeData(gpu.list));
    sent.used = tiles.used;
    if (tiles.changed) changed = true;
  }
  return changed || isShaped;
}

/** Whether the camera's place, lens or the view's size moved since the last frame (what the ground's widths are
 * binned by), kept for the next. */
function isLensMoved(sent: Sent, camera: THREE.PerspectiveCamera, w: number, h: number): boolean {
  const l = sent.lens, p = camera.position;
  if (l[0] === p.x && l[1] === p.y && l[2] === p.z && l[3] === camera.fov && l[4] === camera.zoom && l[5] === w && l[6] === h) return false;
  l[0] = p.x; l[1] = p.y; l[2] = p.z; l[3] = camera.fov; l[4] = camera.zoom; l[5] = w; l[6] = h;
  return true;
}

/** writeShape's answer: its texels changed; what the binning reads of its ink changed. */
const SHAPED = 1, INKED = 2;

/** Shape `k` into the shapes' texture: kind, space (and vital, pulse), points; widths (a glyph's cell's far corner),
 * colour, dashes, casing, anchor; only the numbers that differ from what is there. What changed (SHAPED, INKED). */
function writeShape(sent: Sent, k: number, s: Shape): number {
  const at = ((Math.floor(k / SHAPE_ROW) * SHAPE_ROW * TEXELS) + (k % SHAPE_ROW) * TEXELS) * 4, i = s.ink, rgb = rgbOf(i.rgb), p = s.p, data = ONE;
  const kind = s.kind === KIND.rect && i.width !== undefined ? KIND.outline : s.kind, glyph = s.kind === KIND.glyph;
  // (Worked out in place: an array of twenty a shape, every frame, was a gigabyte of a busy minute's garbage.)
  data[0] = kind; data[1] = s.space + (i.vital ? 2 : 0) + (i.pulse ? 4 : 0) + (s.goesOn ? 8 : 0) + (i.keep ? 16 : 0) + (i.whole ? 32 : 0) + (i.thrown ? 64 : 0) + (FILM_INKS.has(i.rgb) || i.film ? 128 : 0) + (i.filmUncut ? 256 : 0) + (i.pen ? 512 : 0) + (i.bright ? 1024 : 0) + (i.solid ? 2048 : 0) + (i.steady ? 4096 : 0);
  data[2] = p[0]!; data[3] = p[1]!; data[4] = p[2]!; data[5] = p[3]!; data[6] = p[4]!; data[7] = p[5]!;
  data[8] = glyph ? p[6]! : (i.width ?? 0) / 2; data[9] = glyph ? p[7]! : (i.metres ?? 0) / 2;
  // (A glyph's turn where its glow would be: a fill has no glow; a ground glyph's, markLayer.ts groundText.)
  data[10] = s.anchor; data[11] = glyph ? p[8] ?? 0 : i.glow ?? 0;
  data[12] = rgb[0]; data[13] = rgb[1]; data[14] = rgb[2]; data[15] = i.alpha ?? 1;
  data[16] = glyph ? s.bold ?? 0 : i.dash?.[0] ?? 0; data[17] = i.dash?.[1] ?? 0;
  data[18] = glyph && i.hollow ? -i.hollow : i.casing ?? 0; data[19] = i.under ?? 0;
  // (A hatched triangle: its dashes' and casing's texels, which a fill does not read, carry the hatch.)
  if (i.hatch && s.kind === KIND.triangle) { data[16] = i.hatch.spacing; data[17] = i.hatch.width; data[18] = (i.hatch.slant * Math.PI) / 180; }
  let changed = 0;
  const bits = sent.shapeBits;
  for (let j = 0; j < PER_SHAPE; j++) if (bits[at + j] !== ONE_BITS[j]) { bits[at + j] = ONE_BITS[j]!; changed = SHAPED; }
  const ink = sent.binInk, b = k * BIN_INK, width = i.width ?? 0, casing = i.casing ?? 0, glow = i.glow ?? 0, metres = i.metres ?? 0;
  if (ink[b] !== width || ink[b + 1] !== casing || ink[b + 2] !== glow || ink[b + 3] !== metres) { ink[b] = width; ink[b + 1] = casing; ink[b + 2] = glow; ink[b + 3] = metres; changed |= INKED; }
  return changed;
}

/** How much of the lists' texture `gpu`'s last frame filled (its entries). */
export function listEntriesUsed(gpu: MarkGpu): number {
  return SENT.get(gpu)?.used ?? 0;
}
