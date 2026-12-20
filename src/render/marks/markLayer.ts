/**
 * The marks drawn in the 3D world (a video game; the owner of 2026-11-28: "We absolutely, 100%, have to integrate
 * EVERYTHING into the 3d world"): what the page's SVG overlay drew over the picture, drawn by the renderer in the chain's
 * last pass instead (markNode.ts), as exact shapes, not pictures: crisp at every distance, at least so many pixels wide.
 *
 * - **On the ground** (`ground`): segments, arcs, discs in the area's metres (x east, y north); each pixel's ground point
 *   rebuilt from the scene's depth, so a mark lies on the drawn slope; thrown straight down by the projector, it lies on
 *   a closed wood's canopy, a roof, a deck or the land at full strength (the owner, 2026-12-14; markNode.ts), ; through a
 *   lone crown or a hedgerow the land's ink is drawn, faint as before.
 * - **On the screen** (`screen`): segments, arcs, discs, triangles, rectangles, text in px (y down), held to a point in
 *   the world (`anchor`): faint when the land hides that point (a hill; never a crown or a roof).
 * - Both have quadratic curves (`quad`) and polylines (a polyline's dashes run on across its corners); the screen's
 *   text and signs are cells of the faces' distance atlas (faces.ts).
 *
 * Each frame the marks' builders (src/ui/positionMarks.ts...) call `begin`, add their shapes in the order they lie, then
 * `end` with the camera: the shapes are binned into tiles (the ground's over the area round the patch, the screen's
 * every TILE_PX) so a pixel looks only at its tile's few. What a shape is for (`id`) is kept for the presses (`pick`).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { CELL, PICTURE_PX, layoutText, sharedAtlas, type Atlas, type TextSet } from './faces';
import { uploadRows } from '../uploadUsed';
import type { HeightFn } from '../types';
import { ANCHORS, HEIGHTS, KIND, LIST_ROW, LIST_ROWS, SHAPE_ROW, SHAPE_ROWS, TEXELS, TILES } from './markLayout';
import type { Ink, MarkGpu, Pt, Shape } from './markTypes';
import { listEntriesUsed, send } from './markUpload';
import { pickShape } from './markPick';
import { WOODS, crownsCover, roofsCover, woodsCover } from './woodsCover';
import { offThread } from '../core/workerPool';

/** The buildings' footprint's cell, m. */
const ROOF_CELL_M = 3;

export { KIND, LIST_ROW, SHAPE_ROW, TEXELS, TILES } from './markLayout';
export type { Ink, MarkGpu, Pt } from './markTypes';

/** The layer: the shapes' textures and the frame's shapes. */
export interface MarkLayer {
  /** The textures and numbers markNode.ts reads. */
  readonly gpu: MarkGpu;
  begin(): void;
  /** The ground's shapes, m: a segment, an arc (from and to in turns from north, clockwise), a filled disc, a quadratic
   * curve from `a` to `b` pulled toward `via`, a polyline. */
  ground: {
    segment(a: Pt, b: Pt, ink: Ink): void; arc(c: Pt, r: number, from: number, to: number, ink: Ink): void; disc(c: Pt, r: number, ink: Ink): void; quad(a: Pt, via: Pt, b: Pt, ink: Ink): void; polyline(points: readonly Pt[], ink: Ink): void;
    /** Triangles filled, every three points one, laid as one (no seams where they meet, and any shape they make: a band
     * along a road); a triangle with no area is left out. */
    fill(triangles: readonly Pt[], ink: Ink): void;
    /** A building's roof faces tinted (its outline, x and y pairs, m, and its height, m: what is seen inside its
     * smallest box and over half its height), or only their edge, `ink.width` px wide, inside it. */
    roof(ring: ArrayLike<number>, high: number, ink: Ink): void;
    /** A text lying on the ground (written on the projector's sheet): set as the screen's (`set`, px; its point `at`
     * the middle of its capitals' height, `set.align`'s end there), each px `mpp` metres, its line running `turn` rad
     * (from east toward north) and its capitals standing up from it, its strokes `set.bold` px bolder. Text the atlas
     * has not got yet is left out. */
    text(at: Pt, text: string, set: TextSet & { ink: Ink; bold?: number }, mpp: number, turn: number): void;
  };
  /** The screen's shapes, px (from `anchor`'s point on the screen where one is given: anchorAt's; else from the screen's
   * top left): a segment, an arc (turns from +x toward +y),
   * a filled disc, a filled triangle, a rectangle (filled where `ink.width` is not given; corners rounded `round` px), a
   * quadratic curve, a polyline, a text at `at` (the middle of its capitals' height; `set.align`'s end there) and one
   * sign (a character of a face: the run-in's "!"). Text the atlas has not got yet is left out. */
  screen: {
    segment(a: Pt, b: Pt, ink: Ink, anchor?: number): void; arc(c: Pt, r: number, from: number, to: number, ink: Ink, anchor?: number): void; disc(c: Pt, r: number, ink: Ink, anchor?: number): void;
    triangle(a: Pt, b: Pt, c: Pt, ink: Ink, anchor?: number): void; rect(c: Pt, half: Pt, round: number, ink: Ink, anchor?: number): void;
    quad(a: Pt, via: Pt, b: Pt, ink: Ink, anchor?: number): void; polyline(points: readonly Pt[], ink: Ink, anchor?: number): void;
    /** A convex polygon filled (a fan of triangles from its first point, laid as one: no seams where they meet). */
    polygon(points: readonly Pt[], ink: Ink, anchor?: number): void;
    text(at: Pt, text: string, set: TextSet & { ink: Ink }, anchor?: number): void; glyph(at: Pt, name: string, set: { px: number; ink: Ink; face?: TextSet['face'] }, anchor?: number): void;
    /** A picture of the atlas (faces.ts loadPictures) centred on `at`, `px` wide (its longer side), mirrored by `flip`;
     * false when the atlas has not got it (the caller draws something plainer). */
    picture(at: Pt, name: string, set: { px: number; flip?: boolean; bold?: number; ink: Ink }, anchor?: number): boolean;
    /** A dome over the rim's middle `at` (a canopy): `half` its half width, `high` its height, px; filled, or only its
     * edge where `ink.width` is given. */
    dome(at: Pt, half: number, high: number, ink: Ink, anchor?: number): void;
  };
  /** How many more shapes this frame has room for (a shape past it is left out: a mark that costs many, a bullseye
   * laid on the screen, draws itself plainer before the frame is full). */
  left(): number;
  /** A point in the world (m, z up) the screen's shapes are held to: faint where the land hides it. -1 when full. */
  anchorAt(p: { x: number; y: number; z: number }): number;
  /** The frame's shapes binned and sent, seen by `camera` on a view `w` × `h` px. */
  end(camera: THREE.PerspectiveCamera, w: number, h: number): void;
  /** The ground's heights (crowns and roofs told from the land) from `heightAt` over the layer's box, `step` awaited between slices (a world
   * built behind the table). */
  setGround(heightAt: HeightFn, step?: () => Promise<void>): Promise<void>;
  /** The closed woods' footprint (woodsCover.ts) from the drawn trees (x, y, z, scale, turn, variant each), `step`
   * awaited between its passes: the ink over them lies on one canopy. */
  setWoods(trees: Float32Array, step?: () => Promise<void>): Promise<void>;
  /** The same footprints of `trees` started in a load worker now (src/render/core/workerPool.ts), for `setWoods` given
   * these very trees to take when they are done (the woods' part, as soon as its trees are made). */
  startWoods(trees: Float32Array): void;
  /** The buildings' footprint (woodsCover.ts roofsCover) inside `within` (the table's box) from `roofTopAt`: the ink
   * over a roof lies on its own plane, whatever its height. */
  setRoofs(roofTopAt: (x: number, y: number) => number | null, within: { x0: number; y0: number; w: number; h: number }, step?: () => Promise<void>): Promise<void>;
  /** What is under screen point `px`: the id of the topmost screen shape with one within `slop` px, else the nearest
   * ground shape's with one within `slop` px of `ground` (the point under the press, m; `mpp` its metres a px). */
  pick(px: Pt, ground: Pt | null, mpp: number, slop?: number): string | null;
}

/** A quadratic curve's points, its pull moved a hair off a straight line (the shader's closed form needs a bend). */
function curve(a: Pt, via: Pt, b: Pt): number[] {
  const len = Math.hypot(b.x - a.x, b.y - a.y), bend = Math.hypot(a.x - 2 * via.x + b.x, a.y - 2 * via.y + b.y), nudge = bend < 1e-3 * len ? 2e-3 * len : 0;
  return [a.x, a.y, via.x - ((b.y - a.y) / Math.max(len, 1e-9)) * nudge, via.y + ((b.x - a.x) / Math.max(len, 1e-9)) * nudge, b.x, b.y];
}

/** A building outline's smallest box: its centre, half sizes and the cos and sin of its turn (one edge's way each tried). */
export function boxOf(ring: ArrayLike<number>): number[] {
  const n = ring.length / 2;
  let best = [0, 0, 0, 0, 1, 0], area = Infinity;
  for (let k = 0; k < n; k++) {
    const dx = ring[2 * ((k + 1) % n)]! - ring[2 * k]!, dy = ring[2 * ((k + 1) % n) + 1]! - ring[2 * k + 1]!, len = Math.hypot(dx, dy);
    if (len < 1e-6) continue;
    const c = dx / len, s = dy / len;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let j = 0; j < n; j++) { const x = ring[2 * j]!, y = ring[2 * j + 1]!, u = x * c + y * s, v = y * c - x * s; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    if ((u1 - u0) * (v1 - v0) < area) { area = (u1 - u0) * (v1 - v0); const u = (u0 + u1) / 2, v = (v0 + v1) / 2; best = [u * c - v * s, u * s + v * c, (u1 - u0) / 2, (v1 - v0) / 2, c, s]; }
  }
  return best;
}

/** A float texture `w` × `h` of `channels`. */
function floatTexture(w: number, h: number, channels: 1 | 4): THREE.DataTexture {
  const t = new THREE.DataTexture(new Float32Array(w * h * channels), w, h, channels === 4 ? THREE.RGBAFormat : THREE.RedFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

/** The layer over `box` (the area's metres round the patch: its ground tiles and heights), its text from `atlas`. */
export function markLayer(box: { x0: number; y0: number; size: number }, atlas: Atlas = sharedAtlas()): MarkLayer {
  // (The heights' count a side: HEIGHTS over a 2 km table's layer, 6 km a side, a height every 11.7 m; doubled over a
  // layer more than half as wide again, Geisa's big table's 9.2 km, so a mark sits on its ground as exactly there.)
  const heightsN = box.size > 9000 ? 2 * HEIGHTS : HEIGHTS;
  // (The woods' footprint a WOODS.cellM cell, at most 2,048 a side.)
  const woodsN = Math.min(2048, Math.ceil(box.size / WOODS.cellM));
  // (The buildings' footprint a ROOF_CELL_M cell, at most 4,096 a side.)
  const roofsN = Math.min(4096, Math.ceil(box.size / ROOF_CELL_M));
  const gpu: MarkGpu = {
    shapes: floatTexture(SHAPE_ROW * TEXELS, SHAPE_ROWS, 4), heads: floatTexture(TILES * 2, TILES, 4), list: floatTexture(LIST_ROW, LIST_ROWS, 1),
    anchors: floatTexture(ANCHORS, 1, 4), box, atlas: atlas.texture,
    heights: new THREE.DataTexture(new Uint16Array(heightsN * heightsN), heightsN, heightsN, THREE.RedFormat, THREE.HalfFloatType),
    woods: new THREE.DataTexture(new Uint8Array(woodsN * woodsN), woodsN, woodsN, THREE.RedFormat, THREE.UnsignedByteType),
    roofs: new THREE.DataTexture(new Uint16Array(roofsN * roofsN), roofsN, roofsN, THREE.RedFormat, THREE.HalfFloatType),
    crowns: new THREE.DataTexture(new Uint8Array(roofsN * roofsN), roofsN, roofsN, THREE.RedFormat, THREE.UnsignedByteType),
  };
  gpu.crowns.minFilter = gpu.crowns.magFilter = THREE.LinearFilter; gpu.crowns.needsUpdate = true;
  gpu.roofs.minFilter = gpu.roofs.magFilter = THREE.NearestFilter; gpu.roofs.needsUpdate = true;
  gpu.heights.minFilter = gpu.heights.magFilter = THREE.LinearFilter;
  gpu.woods.minFilter = gpu.woods.magFilter = THREE.LinearFilter; gpu.woods.needsUpdate = true;
  /** The woods' footprints started in a load worker (startWoods), for the trees they are of. */
  let woodsAhead: { trees: Float32Array; covers: Promise<{ woods: Uint8Array; crowns: Uint8Array } | null> } | null = null;
  const shapes: Shape[] = [], anchors: { x: number; y: number; z: number }[] = [];
  const add = (space: 0 | 1, kind: number, p: number[], ink: Ink, anchor = -1) => { if (shapes.length < SHAPE_ROW * SHAPE_ROWS) shapes.push({ space, kind, p, ink, anchor }); };
  // (A polyline's segments carry how far along it each starts, so its dashes run on.)
  const polyline = (space: 0 | 1, points: readonly Pt[], ink: Ink, anchor?: number) => {
    const total = points.reduce((t, b, k) => (k ? t + Math.hypot(b.x - points[k - 1]!.x, b.y - points[k - 1]!.y) : 0), 0) || 1;
    let along = 0;
    for (let k = 1; k < points.length; k++) {
      const a = points[k - 1]!, b = points[k]!, mid = (along + Math.hypot(b.x - a.x, b.y - a.y) / 2) / total;
      add(space, KIND.segment, [a.x, a.y, b.x, b.y, along, 0], ink.fadeTo === undefined ? ink : { ...ink, alpha: (ink.alpha ?? 1) + (ink.fadeTo - (ink.alpha ?? 1)) * mid }, anchor);
      // (Every segment but the last goes on into the next: the shader lays them as one, the strongest at each pixel.)
      if (k < points.length - 1 && shapes.length) shapes[shapes.length - 1]!.goesOn = true;
      along += Math.hypot(b.x - a.x, b.y - a.y);
    }
  };
  // (Triangles laid as one run, as a polyline's segments.)
  const fill = (space: 0 | 1, t: readonly Pt[], ink: Ink) => {
    let last = -1;
    for (let k = 0; k + 2 < t.length; k += 3) {
      const a = t[k]!, b = t[k + 1]!, c = t[k + 2]!;
      if (Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) < 1e-6) continue;
      if (last >= 0 && shapes[last]) shapes[last]!.goesOn = true;
      const before = shapes.length;
      add(space, KIND.triangle, [a.x, a.y, b.x, b.y, c.x, c.y], ink);
      last = shapes.length > before ? shapes.length - 1 : -1;
    }
  };
  // (A glyph on the ground: its box held square to its own line, laid round the box's middle and turned `turn` there:
  // the shader turns the pixel back (markNode.ts shapeDistance). A cell's v runs down the letter, the ground's y up it.)
  const groundText = (at: Pt, str: string, set: TextSet & { ink: Ink; bold?: number }, mpp: number, turn: number) => {
    const c = Math.cos(turn), sn = Math.sin(turn);
    for (const g of layoutText(atlas, str, set)) {
      const lx = ((g.x0 + g.x1) / 2) * mpp, ly = -((g.y0 + g.y1) / 2) * mpp, hw = ((g.x1 - g.x0) / 2) * mpp, hh = ((g.y1 - g.y0) / 2) * mpp;
      const mx = at.x + lx * c - ly * sn, my = at.y + lx * sn + ly * c;
      const before = shapes.length;
      add(0, KIND.glyph, [mx - hw, my - hh, mx + hw, my + hh, g.cell.u0, g.cell.v1, g.cell.u1, g.cell.v0, turn], set.ink);
      if (shapes.length > before && (g.bold || set.bold)) shapes[before]!.bold = g.bold + (set.bold ?? 0);
    }
  };
  const text = (at: Pt, str: string, set: TextSet & { ink: Ink }, anchor?: number) => {
    for (const g of layoutText(atlas, str, set)) {
      add(1, KIND.glyph, [at.x + g.x0, at.y + g.y0, at.x + g.x1, at.y + g.y1, g.cell.u0, g.cell.v0, g.cell.u1, g.cell.v1], set.ink, anchor);
      if (g.bold && shapes.length) shapes[shapes.length - 1]!.bold = g.bold;
    }
  };
  /** The shapes last sent (the presses look at what is on the screen). */
  let sentShapes: Shape[] = [];
  let heightAt: HeightFn = () => 0;
  const layer: MarkLayer = {
    gpu,
    begin() { shapes.length = 0; anchors.length = 0; },
    ground: {
      segment: (a, b, ink) => add(0, KIND.segment, [a.x, a.y, b.x, b.y, 0, 0], ink),
      arc: (c, r, from, to, ink) => add(0, KIND.arc, [c.x, c.y, r, from, to, 0], ink),
      disc: (c, r, ink) => add(0, KIND.disc, [c.x, c.y, r, 0, 0, 0], ink),
      quad: (a, via, b, ink) => add(0, KIND.quad, curve(a, via, b), ink),
      polyline: (points, ink) => polyline(0, points, ink),
      fill: (triangles, ink) => fill(0, triangles, ink),
      text: groundText,
      // (Its height carried as the ink's metres: half of it is the shader's eaves.)
      roof: (ring, high, ink) => add(0, KIND.roof, boxOf(ring), { ...ink, metres: high }),
    },
    screen: {
      segment: (a, b, ink, anchor) => add(1, KIND.segment, [a.x, a.y, b.x, b.y, 0, 0], ink, anchor),
      arc: (c, r, from, to, ink, anchor) => add(1, KIND.arc, [c.x, c.y, r, from, to, 0], ink, anchor),
      disc: (c, r, ink, anchor) => add(1, KIND.disc, [c.x, c.y, r, 0, 0, 0], ink, anchor),
      triangle: (a, b, c, ink, anchor) => add(1, KIND.triangle, [a.x, a.y, b.x, b.y, c.x, c.y], ink, anchor),
      rect: (c, half, round, ink, anchor) => add(1, KIND.rect, [c.x, c.y, half.x, half.y, round, 0], ink, anchor),
      quad: (a, via, b, ink, anchor) => add(1, KIND.quad, curve(a, via, b), ink, anchor),
      polyline: (points, ink, anchor) => polyline(1, points, ink, anchor),
      polygon: (points, ink, anchor) => {
        for (let k = 2; k < points.length; k++) {
          add(1, KIND.triangle, [points[0]!.x, points[0]!.y, points[k - 1]!.x, points[k - 1]!.y, points[k]!.x, points[k]!.y], ink, anchor);
          // (Each triangle but the last goes on into the next: one run, the strongest at each pixel.)
          if (k < points.length - 1 && shapes.length) shapes[shapes.length - 1]!.goesOn = true;
        }
      },
      text,
      glyph: (at, name, set, anchor) => text(at, name, { face: set.face ?? 'stencil', px: set.px, align: 'centre', ink: set.ink }, anchor),
      dome: (at, half, high, ink, anchor) => add(1, KIND.dome, [at.x, at.y, half, high, 0, 0], ink, anchor),
      picture: (at, name, set, anchor) => {
        const cell = atlas.cells.get(`pic:${name}`), half = (set.px * CELL) / PICTURE_PX / 2;
        if (!cell) return false;
        add(1, KIND.glyph, [at.x - half, at.y - half, at.x + half, at.y + half, set.flip ? cell.u1 : cell.u0, cell.v0, set.flip ? cell.u0 : cell.u1, cell.v1], set.ink, anchor);
        // (Grown by `bold` px: a rim or a shadow under the silhouette itself.)
        if (set.bold && shapes.length) shapes[shapes.length - 1]!.bold = set.bold;
        return true;
      },
    },
    left: () => SHAPE_ROW * SHAPE_ROWS - shapes.length,
    anchorAt(p) { if (anchors.length >= ANCHORS) return -1; anchors.push(p); return anchors.length - 1; },
    end(camera, w, h) {
      const isChanged = send(gpu, shapes, anchors, camera, w, h, heightAt);
      sentShapes = shapes.slice();
      // (Sent only when something changed: the same frame's textures stay.)
      // (The shapes' and the lists' used rows only: the rest is never read, the heads say how far each list runs.)
      if (isChanged) { uploadRows(gpu.shapes, shapes.length / SHAPE_ROW); uploadRows(gpu.list, listEntriesUsed(gpu) / LIST_ROW); gpu.heads.needsUpdate = gpu.anchors.needsUpdate = true; }
    },
    async setGround(at, step) {
      heightAt = at;
      const data = gpu.heights.image.data as Uint16Array, apart = box.size / (heightsN - 1);
      for (let j = 0; j < heightsN; j++) {
        for (let i = 0; i < heightsN; i++) data[j * heightsN + i] = THREE.DataUtils.toHalfFloat(at(box.x0 + i * apart, box.y0 + j * apart));
        if (step && j % 64 === 63) await step();
      }
      gpu.heights.needsUpdate = true;
    },
    async setRoofs(roofTopAt, within, step) {
      const tops = await roofsCover(roofTopAt, box, gpu.roofs.image.width, within, step), data = gpu.roofs.image.data as Uint16Array;
      for (let k = 0; k < tops.length; k++) data[k] = THREE.DataUtils.toHalfFloat(tops[k]!);
      gpu.roofs.needsUpdate = true;
    },
    startWoods(trees) {
      // (The trees copied over as postMessage copies them; where there is no worker, or it fails, setWoods works the
      // footprints out here, as before: the same cells.)
      const covers = offThread('treeCovers', { trees, box, woodsSide: gpu.woods.image.width, crownsSide: gpu.crowns.image.width }).catch((e: unknown) => { console.warn(`the woods' footprints were worked out on the page: ${String(e)}`); return null; });
      woodsAhead = { trees, covers };
    },
    async setWoods(trees, step) {
      const ahead = woodsAhead?.trees === trees ? await woodsAhead.covers : null;
      woodsAhead = null;
      (gpu.woods.image.data as Uint8Array).set(ahead?.woods ?? await woodsCover(trees, box, gpu.woods.image.width, step));
      gpu.woods.needsUpdate = true;
      (gpu.crowns.image.data as Uint8Array).set(ahead?.crowns ?? await crownsCover(trees, box, gpu.crowns.image.width, step));
      gpu.crowns.needsUpdate = true;
    },
    pick: (px, ground, mpp, slop = 8) => pickShape(sentShapes, px, ground, mpp, slop),
  };
  return layer;
}
