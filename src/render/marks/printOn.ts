/**
 * Print on a surface (a video game): text and strokes laid on a mesh's own faces, the shelf's tags, the wave board's
 * counts and symbols, so they are lit, shaded and seen at an angle like the paint they are. A board (`printBoard`)
 * holds the frame's items in the surface's own square (x right, y down, 0 to 1 over its uv), and `printOn` is the node
 * a material's colour takes: the items laid over the colour under them, each pixel's edge as wide as a pixel.
 *
 * Text comes from the faces' distance atlas (faces.ts); strokes are segments, quadratic curves (a dome's foot to its
 * crown) and polylines, as the marks' are.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, clamp, dot, float, fwidth, int, ivec2, length, max, mix, textureLoad, texture, uniform, vec2, vec3 } from 'three/tsl';
import { CELL, RADIUS, layoutText, sharedAtlas, type Atlas, type TextSet } from './faces';

type F = THREE.Node<'float'>;
type V2 = THREE.Node<'vec2'>;
type V3 = THREE.Node<'vec3'>;

/** An item's kinds. */
export const PRINT = { glyph: 0, segment: 1, quad: 2 } as const;
/** Texels an item takes. */
export const PRINT_TEXELS = 4;

/** How an item is inked: its colour "r,g,b" and strength, its line's width and its dark outline (in the square's
 * units), how dark that outline is. */
export interface PrintInk { rgb: string; alpha?: number; width?: number; outline?: number; under?: number }
/** A point in the square. */
export interface SquarePt { x: number; y: number }

/** A board: its items' texture and count, and the frame's items. */
export interface PrintBoard {
  readonly texture: THREE.DataTexture;
  readonly count: THREE.UniformNode<'float', number>;
  begin(): void;
  /** Text at `at` (the middle of its capitals' height), `set.px` its size in the square's units. */
  text(at: SquarePt, text: string, set: TextSet & { ink: PrintInk }): void;
  segment(a: SquarePt, b: SquarePt, ink: PrintInk): void;
  /** A quadratic curve from `a` to `b` pulled toward `via`. */
  quad(a: SquarePt, via: SquarePt, b: SquarePt, ink: PrintInk): void;
  polyline(points: readonly SquarePt[], ink: PrintInk): void;
  /** The items sent (only when they changed). */
  end(): void;
}

/** A board of at most `most` items, its text from `atlas`. */
export function printBoard(most = 64, atlas: Atlas = sharedAtlas()): PrintBoard {
  const texture = new THREE.DataTexture(new Float32Array(most * PRINT_TEXELS * 4), most * PRINT_TEXELS, 1, THREE.RGBAFormat, THREE.FloatType);
  texture.minFilter = texture.magFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  const count = uniform(0), items: number[][] = [], colour = new THREE.Color();
  let last = '';
  const add = (kind: number, p: readonly number[], ink: PrintInk) => {
    if (items.length >= most) return;
    // (The surface's colour is light, not the screen's: the ink taken from the screen's colours.)
    const [r = 0, g = 0, b = 0] = ink.rgb.split(',').map(Number), lit = colour.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
    items.push([kind, ...p, ink.width ?? 0, lit.r, lit.g, lit.b, ink.alpha ?? 1, ink.outline ?? 0, ink.under ?? 0.85]);
  };
  return {
    texture, count,
    begin() { items.length = 0; },
    text(at, str, set) { for (const c of layoutText(atlas, str, set)) add(PRINT.glyph, [at.x + c.x0, at.y + c.y0, at.x + c.x1, at.y + c.y1, c.cell.u0, c.cell.v0, c.cell.u1, c.cell.v1], set.ink); },
    segment(a, b, ink) { add(PRINT.segment, [a.x, a.y, b.x, b.y, 0, 0, 0, 0], ink); },
    quad(a, via, b, ink) { add(PRINT.quad, [a.x, a.y, via.x, via.y, b.x, b.y, 0, 0], ink); },
    polyline(points, ink) { for (let k = 1; k < points.length; k++) this.segment(points[k - 1]!, points[k]!, ink); },
    end() {
      const key = JSON.stringify(items);
      if (key === last) return;
      last = key;
      const data = texture.image.data as Float32Array;
      data.fill(0);
      items.forEach((item, k) => data.set(item, k * PRINT_TEXELS * 4));
      count.value = items.length;
      texture.needsUpdate = true;
    },
  };
}

/** `under` (the surface's colour) with `board`'s items laid on at the mesh's `uv` (v up: the square's y is 1 − v). */
export function printOn(board: PrintBoard, uv: V2, under: V3, atlas: Atlas = sharedAtlas()): V3 {
  const items = texture(board.texture), cells = texture(atlas.texture);
  return Fn(() => {
    const q = vec2(uv.x, float(1).sub(uv.y)).toVar(), pixel = length(fwidth(q)).mul(Math.SQRT1_2).max(1e-6).toVar(), colour = vec3(under).toVar();
    Loop({ start: int(0), end: int(board.count), type: 'int', condition: '<' }, ({ i }: { i: THREE.Node<'int'> }) => {
      const at = (j: number) => textureLoad(items.value, ivec2(i.mul(PRINT_TEXELS).add(j), int(0))).toVar();
      // (Texels: kind and a, b; c and the cell's far corner; the width and the colour; the strength and the outline.)
      const t0 = at(0), t1 = at(1), t2 = at(2), t3 = at(3);
      const a = vec2(t0.y, t0.z), b = vec2(t0.w, t1.x), c = vec2(t1.y, t1.z), kind = t0.x, rgb = vec3(t2.z, t2.w, t3.x);
      // The edge's distance: a glyph's from the atlas; a line's from its middle, less half its width.
      const edge = float(0).toVar();
      If(kind.lessThan(PRINT.segment - 0.5), () => { edge.assign(glyphDistance(cells, a, b, c, vec2(t1.w, t2.x), q)); })
        .ElseIf(kind.lessThan(PRINT.quad - 0.5), () => { edge.assign(segmentDistance(a, b, q).sub(t2.y.mul(0.5))); })
        .Else(() => { edge.assign(curveDistance(a, b, c, q).sub(t2.y.mul(0.5))); });
      const outline = clamp(t3.z.sub(edge).div(pixel).add(0.5), 0, 1).mul(t3.w).mul(t3.z.greaterThan(0).select(float(1), float(0)));
      colour.assign(mix(colour, vec3(...OUTLINE), outline.mul(t3.y)));
      colour.assign(mix(colour, rgb, clamp(float(0.5).sub(edge.div(pixel)), 0, 1).mul(t3.y)));
    });
    return colour;
  })() as V3;
}

/** The outline's colour (the UI expert's #120806), linear. */
const OUTLINE = [0.006, 0.0024, 0.0018] as const;

/** How far `q` is from a glyph's edge: its box a to b, its cell c to `c1` in the atlas (`cells`). */
function glyphDistance(cells: THREE.TextureNode, a: V2, b: V2, c: V2, c1: V2, q: V2): F {
  const size = b.sub(a).max(1e-6), uv = mix(c, c1, clamp(q.sub(a).div(size), 0, 1)), outside = length(max(a.sub(q), q.sub(b)).max(0));
  return float(0.5).sub(cells.sample(uv).level(float(0)).x).mul(2 * RADIUS).mul(size.x.div(CELL)).add(outside);
}

/** How far `q` is from the segment a to b. */
function segmentDistance(a: V2, b: V2, q: V2): F {
  const pa = q.sub(a), ba = b.sub(a);
  return length(pa.sub(ba.mul(clamp(dot(pa, ba).div(dot(ba, ba).max(1e-12)), 0, 1))));
}

/** How far `q` is from the quadratic curve a (via b) to c: the nearest of 16 chords (a board's curves are short). */
function curveDistance(a: V2, b: V2, c: V2, q: V2): F {
  const best = float(1e9).toVar(), at = (t: number) => a.mul((1 - t) ** 2).add(b.mul(2 * t * (1 - t))).add(c.mul(t * t));
  for (let k = 0; k < 16; k++) best.assign(best.min(segmentDistance(at(k / 16), at((k + 1) / 16), q)));
  return best;
}
