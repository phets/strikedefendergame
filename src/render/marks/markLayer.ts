/**
 * The marks drawn in the 3D world (a video game; the owner of 2026-11-28: "We absolutely, 100%, have to integrate
 * EVERYTHING into the 3d world"): what the page's SVG overlay drew over the picture, drawn by the renderer in the chain's
 * last pass instead (markNode.ts), as exact shapes, not pictures: crisp at every distance, at least so many pixels wide.
 *
 * - **On the ground** (`ground`): segments, arcs, discs in the area's metres (x east, y north); each pixel's ground point
 *   rebuilt from the scene's depth, so a mark lies on the drawn slope; under a tree, a roof or behind a hill it is drawn
 *   faint, never hidden.
 * - **On the screen** (`screen`): segments, arcs, discs, triangles, rectangles, text in px (y down), held to a point in
 *   the world (`anchor`): faint when that point is hidden.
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
import { uploadRows, wholeData } from '../uploadUsed';

/** The shapes' kinds (markNode.ts draws each). */
export const KIND = { segment: 0, arc: 1, disc: 2, triangle: 3, rect: 4, outline: 5, glyph: 6, quad: 7, roof: 8, dome: 9 } as const;
/** Texels a shape takes in the shapes' texture, and the texture's size (SHAPE_ROW shapes a row). */
export const TEXELS = 5, SHAPE_ROW = 64, SHAPE_ROWS = 32;
/** The ground's tiles a side, and the screen's tile, px (TILES a side at most). */
export const TILES = 64, TILE_PX = 32;
/** The tiles' list of shapes: entries a row and rows. */
export const LIST_ROW = 1024, LIST_ROWS = 64;
/** The most anchors a frame. */
export const ANCHORS = 64;
/** The ground's heights a side (the faint test under trees and roofs). */
export const HEIGHTS = 512;
/** The ground's field a side (the drop's warm and cold ground: near a free roof or not). */
export const FIELD = 256;

/** How a shape is drawn: its colour "r,g,b" and strength, its width (px on the screen at least; wider where `metres`
 * wide is), its dashes (px, on and off), its dark under-stroke (px wider each side, and how dark), its glow (0 none, 1
 * the style's), whether it is vital (shown faint and dashed where a hill, a wood or a roof hides it; the rest hide), and
 * what it is for (presses), and whether it beats with the layer's `pulse` and flashes white with its `flash`
 * (markUniforms). A filled shape has no width; a text's `casing` is its dark outline, px, and a glyph `hollow` is only
 * a band that wide inside its edge (a ghost outside the pattern). A polyline's strength runs from `alpha` at its start
 * to `fadeTo` at its end where that is given (the time strip, faint at the vehicle, strong at its ghost). A mark to
 * `keep` keeps its colours through the pause's drain (the plan is made paused: markUniforms's `undrain…`). A ground
 * fill may be `hatch`ed: only lines across the screen inside it, `spacing` px apart, `width` px wide, slanted `slant`
 * degrees from upright toward the right, as an SVG pattern's (its lines on the screen's own grid, still as the view
 * moves). A mark drawn `whole` is drawn at its full strength over whatever hides it (a group's band: the forest it
 * drives under is what its hatch says). */
export interface Ink { rgb: string; alpha?: number; width?: number; metres?: number; dash?: readonly [number, number]; casing?: number; under?: number; glow?: number; vital?: boolean; pulse?: boolean; keep?: boolean; hollow?: number; fadeTo?: number; hatch?: Hatch; whole?: boolean; id?: string }

/** A fill's hatch: its lines' spacing and width, px, and their slant, degrees (Ink.hatch). */
export interface Hatch { spacing: number; width: number; slant: number }

/** A point, m (the ground) or px (the screen). */
export interface Pt { x: number; y: number }

/** One frame's shapes, kept for the presses. */
interface Shape { space: 0 | 1; kind: number; p: number[]; ink: Ink; anchor: number; goesOn?: boolean; bold?: number }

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
  /** A point in the world (m, z up) the screen's shapes are held to: faint where the scene hides it. -1 when full. */
  anchorAt(p: { x: number; y: number; z: number }): number;
  /** The frame's shapes binned and sent, seen by `camera` on a view `w` × `h` px. */
  end(camera: THREE.PerspectiveCamera, w: number, h: number): void;
  /** The ground's heights (the faint test) from `heightAt` over the layer's box, `step` awaited between slices (a world
   * built behind the table). */
  setGround(heightAt: (x: number, y: number) => number, step?: () => Promise<void>): Promise<void>;
  /** The ground's field: warm within `reach` m of any of `points` (a soft edge `soft` m wide), cold elsewhere; sent
   * only when the points change. */
  setField(points: readonly Pt[], reach: number, soft?: number): void;
  /** What is under screen point `px`: the id of the topmost screen shape with one within `slop` px, else the nearest
   * ground shape's with one within `slop` px of `ground` (the point under the press, m; `mpp` its metres a px). */
  pick(px: Pt, ground: Pt | null, mpp: number, slop?: number): string | null;
}

/** What the last pass reads. */
export interface MarkGpu {
  shapes: THREE.DataTexture; heads: THREE.DataTexture; list: THREE.DataTexture; anchors: THREE.DataTexture; heights: THREE.DataTexture; atlas: THREE.DataTexture; field: THREE.DataTexture;
  /** The ground's box (x0, y0, size, m) and its tile's size; the screen's tile (px). */
  box: { x0: number; y0: number; size: number };
}

/** The colours read so far, by their "r,g,b" (a frame's shapes use a few dozen: read once, not split every frame). */
const RGB = new Map<string, readonly [number, number, number]>();
/** A colour "r,g,b" as 0 to 1. */
const rgbOf = (s: string): readonly [number, number, number] => {
  let c = RGB.get(s);
  if (!c) { const [r = 0, g = 0, b = 0] = s.split(',').map(Number); RGB.set(s, c = [r / 255, g / 255, b / 255]); }
  return c;
};

/** A quadratic curve's points, its pull moved a hair off a straight line (the shader's closed form needs a bend). */
function curve(a: Pt, via: Pt, b: Pt): number[] {
  const len = Math.hypot(b.x - a.x, b.y - a.y), bend = Math.hypot(a.x - 2 * via.x + b.x, a.y - 2 * via.y + b.y), nudge = bend < 1e-3 * len ? 2e-3 * len : 0;
  return [a.x, a.y, via.x - ((b.y - a.y) / Math.max(len, 1e-9)) * nudge, via.y + ((b.x - a.x) / Math.max(len, 1e-9)) * nudge, b.x, b.y];
}

/** The field over `box` (FIELD a side, rows from y0): 255 within `reach` m of a point, 0 past `reach` + `soft`, eased
 * between (each point stamps only the texels it reaches). */
export function fillField(data: Uint8Array, box: { x0: number; y0: number; size: number }, points: readonly Pt[], reach: number, soft: number): void {
  data.fill(0);
  const cell = box.size / FIELD, far = reach + soft;
  for (const p of points) {
    const i0 = Math.max(0, Math.floor((p.x - far - box.x0) / cell)), i1 = Math.min(FIELD - 1, Math.ceil((p.x + far - box.x0) / cell));
    const j0 = Math.max(0, Math.floor((p.y - far - box.y0) / cell)), j1 = Math.min(FIELD - 1, Math.ceil((p.y + far - box.y0) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d = Math.hypot(box.x0 + (i + 0.5) * cell - p.x, box.y0 + (j + 0.5) * cell - p.y), t = Math.min(1, Math.max(0, (far - d) / Math.max(1e-6, soft)));
      const v = Math.round(255 * t * t * (3 - 2 * t)), k = j * FIELD + i;
      if (v > data[k]!) data[k] = v;
    }
  }
}

/** How far behind a roof the ground its pixels are binned by may lie, m. */
const ROOF_REACH = 40;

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
  const gpu: MarkGpu = {
    shapes: floatTexture(SHAPE_ROW * TEXELS, SHAPE_ROWS, 4), heads: floatTexture(TILES * 2, TILES, 4), list: floatTexture(LIST_ROW, LIST_ROWS, 1),
    anchors: floatTexture(ANCHORS, 1, 4), box, atlas: atlas.texture,
    heights: new THREE.DataTexture(new Uint16Array(HEIGHTS * HEIGHTS), HEIGHTS, HEIGHTS, THREE.RedFormat, THREE.HalfFloatType),
    field: new THREE.DataTexture(new Uint8Array(FIELD * FIELD), FIELD, FIELD, THREE.RedFormat, THREE.UnsignedByteType),
  };
  gpu.heights.minFilter = gpu.heights.magFilter = THREE.LinearFilter;
  gpu.field.minFilter = gpu.field.magFilter = THREE.LinearFilter;
  gpu.field.needsUpdate = true;
  let fieldKey = '';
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
  const text = (at: Pt, str: string, set: TextSet & { ink: Ink }, anchor?: number) => {
    for (const g of layoutText(atlas, str, set)) {
      add(1, KIND.glyph, [at.x + g.x0, at.y + g.y0, at.x + g.x1, at.y + g.y1, g.cell.u0, g.cell.v0, g.cell.u1, g.cell.v1], set.ink, anchor);
      if (g.bold && shapes.length) shapes[shapes.length - 1]!.bold = g.bold;
    }
  };
  /** The shapes last sent (the presses look at what is on the screen). */
  let sentShapes: Shape[] = [];
  let lastSent = -1, heightAt: (x: number, y: number) => number = () => 0;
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
    anchorAt(p) { if (anchors.length >= ANCHORS) return -1; anchors.push(p); return anchors.length - 1; },
    end(camera, w, h) {
      const sent = send(gpu, shapes, anchors, camera, w, h, heightAt);
      sentShapes = shapes.slice();
      // (Sent only when something changed: the same frame's textures stay.)
      // (The shapes' and the lists' used rows only: the rest is never read, the heads say how far each list runs.)
      if (sent !== lastSent) { lastSent = sent; uploadRows(gpu.shapes, shapes.length / SHAPE_ROW); uploadRows(gpu.list, listUsed / LIST_ROW); gpu.heads.needsUpdate = gpu.anchors.needsUpdate = true; }
    },
    async setGround(at, step) {
      heightAt = at;
      const data = gpu.heights.image.data as Uint16Array, apart = box.size / (HEIGHTS - 1);
      for (let j = 0; j < HEIGHTS; j++) {
        for (let i = 0; i < HEIGHTS; i++) data[j * HEIGHTS + i] = THREE.DataUtils.toHalfFloat(at(box.x0 + i * apart, box.y0 + j * apart));
        if (step && j % 64 === 63) await step();
      }
      gpu.heights.needsUpdate = true;
    },
    pick: (px, ground, mpp, slop = 8) => pickShape(sentShapes, px, ground, mpp, slop),
    setField(points, reach, soft = 20) {
      const key = `${reach} ${soft} ${points.map(p => `${p.x.toFixed(0)},${p.y.toFixed(0)}`).join(' ')}`;
      if (key === fieldKey) return;
      fieldKey = key;
      fillField(gpu.field.image.data as Uint8Array, box, points, reach, soft);
      gpu.field.needsUpdate = true;
    },
  };
  return layer;
}

const v = new THREE.Vector3();

/** A hash of `data`'s first `n` numbers, from `seed` (FNV-1a over their bits). */
function hashOf(data: Float32Array, n: number, seed: number): number {
  const bits = new Uint32Array(data.buffer, data.byteOffset, Math.min(n, data.length));
  let h = (seed ^ 2166136261) >>> 0;
  for (let k = 0; k < bits.length; k++) h = Math.imul(h ^ bits[k]!, 16777619) >>> 0;
  return h;
}

/** The frame's shapes, anchors and tiles written into the textures; a hash of what was written. */
function send(gpu: MarkGpu, shapes: readonly Shape[], anchors: readonly { x: number; y: number; z: number }[], camera: THREE.PerspectiveCamera, w: number, h: number, heightAt: (x: number, y: number) => number): number {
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

/** The tiles' lists, emptied and filled again each frame (made afresh, 8192 arrays a frame). */
const LISTS: number[][] = Array.from({ length: TILES * TILES * 2 }, () => []);

/** Each tile's shapes (the ground's tiles, then the screen's), by each shape's reach: its points' box widened by its
 * width (px turned to metres at the shape's distance from `camera` on the ground). */
function binShapes(shapes: readonly Shape[], camera: THREE.PerspectiveCamera, w: number, h: number, box: MarkGpu['box'], heightAt: (x: number, y: number) => number): number[][] {
  const lists = LISTS, tile = box.size / TILES;
  for (const l of lists) l.length = 0;
  const perPx = (2 * Math.tan((camera.fov * Math.PI) / 360)) / (camera.zoom * Math.max(1, h));
  shapes.forEach((s, k) => {
    reachOf(s, REACH);
    const x0 = REACH[0]!, y0 = REACH[1]!, x1 = REACH[2]!, y1 = REACH[3]!;
    if (s.space === 0) {
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, mpp = Math.max(0.05, v.set(cx, heightAt(cx, cy), -cy).distanceTo(camera.position) * perPx);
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

/** The topmost screen shape with an id within `slop` px of `px`, else the nearest ground one's within `slop` px. */
function pickShape(shapes: readonly Shape[], px: Pt, ground: Pt | null, mpp: number, slop: number): string | null {
  for (let k = shapes.length - 1; k >= 0; k--) {
    const s = shapes[k]!;
    if (s.space === 1 && s.ink.id && distanceTo(s, px) <= slop) return s.ink.id;
  }
  if (!ground) return null;
  let best: string | null = null, bestD = slop * mpp;
  for (const s of shapes) if (s.space === 0 && s.ink.id) { const d = distanceTo(s, ground); if (d <= bestD) { bestD = d; best = s.ink.id; } }
  return best;
}

/** How far `q` is from shape `s`'s line or area (0 inside a filled one), in the shape's units. */
function distanceTo(s: Shape, q: Pt): number {
  const p = s.p, half = (s.ink.width ?? 0) / 2;
  if (s.kind === KIND.disc) return Math.max(0, Math.hypot(q.x - p[0]!, q.y - p[1]!) - p[2]!);
  if (s.kind === KIND.arc) return Math.max(0, Math.abs(Math.hypot(q.x - p[0]!, q.y - p[1]!) - p[2]!) - half);
  if (s.kind === KIND.rect) return Math.max(0, Math.abs(q.x - p[0]!) - p[2]!, Math.abs(q.y - p[1]!) - p[3]!);
  if (s.kind === KIND.glyph) return Math.max(0, p[0]! - q.x, q.x - p[2]!, p[1]! - q.y, q.y - p[3]!);
  if (s.kind === KIND.quad) return Math.max(0, quadDistance(p, q) - half);
  const [ax, ay, bx, by] = s.kind === KIND.triangle ? [p[0]!, p[1]!, (p[2]! + p[4]!) / 2, (p[3]! + p[5]!) / 2] : [p[0]!, p[1]!, p[2]!, p[3]!];
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((q.x - ax) * dx + (q.y - ay) * dy) / Math.max(1e-9, dx * dx + dy * dy)));
  return Math.max(0, Math.hypot(q.x - ax - t * dx, q.y - ay - t * dy) - half);
}

/** How far `q` is from the quadratic curve p (a, via, b), sampled at 33 points (the presses need no more). */
export function quadDistance(p: readonly number[], q: Pt): number {
  let best = Infinity;
  for (let k = 0; k <= 32; k++) {
    const t = k / 32, a = (1 - t) ** 2, m = 2 * t * (1 - t), b = t * t;
    best = Math.min(best, Math.hypot(q.x - (a * p[0]! + m * p[2]! + b * p[4]!), q.y - (a * p[1]! + m * p[3]! + b * p[5]!)));
  }
  return best;
}
