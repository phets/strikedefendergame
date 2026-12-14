/**
 * The felt tip's stroke on the opening's slides (a video game's opening; the owner, 2026-12-11: the stroke "needs to
 * look more handmade - not in the wobbliness but in the imperfection of the stroke's coverage and density"): a drawn
 * layer's ink thinned and thickened as a felt tip lays it, from the grain the battle's marks read too
 * (src/render/marks/feltGrain.ts). The lines stay where they were drawn: only their density changes.
 *
 * At each inked pixel: the way the stroke runs there (given, for a fill's parallel strokes, or found from the ink
 * itself: the way its coverage changes least), the grain read along it and across it (streaks along the stroke, slight
 * breaks, a slow swell), and how near the stroke's rim the pixel is (the coverage less its blur: heavier rims, a lighter
 * core).
 *
 * @module
 */
import { densityOf, grainAt } from '../../render/marks/feltGrain';

/** A layer's pixels as the felt reads them: its ink's coverage (0 to 1) at each. */
type Field = Float32Array;

/** Scratch fields kept for the felt's passes, by slot (none made a pass: the briefing's map lays the felt a tile at a
 * time, hundreds of times, and a fresh set of fields each time made collections of 40-280 ms in its steps). */
const pool: Float32Array[] = [];
/** Slot `k`'s field, `n` long (grown when too short; its values are whatever was left there). */
function scratch(k: number, n: number): Float32Array {
  let b = pool[k];
  if (!b || b.length < n) b = pool[k] = new Float32Array(n);
  return b.subarray(0, n);
}
/** The slots: the coverage, its blur, the ways' blur, the tensor's three fields and their blurs, the ways, and the
 * blur's two passes' own. */
const SLOT = { cover: 0, soft: 1, waysBlur: 2, xx: 3, xy: 4, yy: 5, sx: 6, sxy: 7, sy: 8, ways: 9, passA: 10, passB: 11 } as const;

/** A box blur of `a` (`w` x `h`), `r` px each way (or only down the columns, `isDownOnly`), clamped at the edges,
 * twice (soft), written into `into` (which must not be `a`). */
function blurred(a: Field, w: number, h: number, r: number, isDownOnly: boolean, into: Field): Field {
  let src = a;
  const writes = isDownOnly ? 2 : 4;
  let k = 0;
  for (let pass = 0; pass < 2; pass++) for (const across of isDownOnly ? [false] : [true, false]) {
    const out = k === writes - 1 ? into : scratch(k % 2 ? SLOT.passB : SLOT.passA, w * h), n = across ? w : h, lines = across ? h : w, at = (line: number, i: number) => (across ? line * w + i : i * w + line);
    for (let line = 0; line < lines; line++) {
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += src[at(line, Math.min(n - 1, Math.max(0, i)))]!;
      for (let i = 0; i < n; i++) {
        out[at(line, i)] = sum / (2 * r + 1);
        sum += src[at(line, Math.min(n - 1, i + r + 1))]! - src[at(line, Math.max(0, i - r))]!;
      }
    }
    src = out;
    k++;
  }
  return src;
}

/** The way the ink runs at each pixel (its angle, rad): across the way its blurred coverage changes most, from the
 * gradient's tensor blurred `r` px (so a line's two sides agree). */
function waysOf(cover: Field, w: number, h: number, r: number): Field {
  const b = blurred(cover, w, h, Math.max(1, Math.round(r / 2)), false, scratch(SLOT.waysBlur, w * h)), xx = scratch(SLOT.xx, w * h).fill(0), xy = scratch(SLOT.xy, w * h).fill(0), yy = scratch(SLOT.yy, w * h).fill(0);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const k = y * w + x, gx = (b[k + 1]! - b[k - 1]!) * 0.5, gy = (b[k + w]! - b[k - w]!) * 0.5;
    xx[k] = gx * gx; xy[k] = gx * gy; yy[k] = gy * gy;
  }
  const sx = blurred(xx, w, h, r, false, scratch(SLOT.sx, w * h)), sxy = blurred(xy, w, h, r, false, scratch(SLOT.sxy, w * h)), sy = blurred(yy, w, h, r, false, scratch(SLOT.sy, w * h)), out = scratch(SLOT.ways, w * h);
  for (let k = 0; k < w * h; k++) out[k] = 0.5 * Math.atan2(2 * sxy[k]!, sx[k]! - sy[k]!) + Math.PI / 2;
  return out;
}

/** How much of the felt's unevenness a slide's stroke takes (the slide is seen large, close: the battle's whole would
 * read as gloss). */
const SLIDE_FELT = 0.5;

/** The darkest a felt tip's ink lets through: no ink is wholly black, so even the densest thins where the tip runs dry. */
const DENSEST = 0.012;

/** The light let through by ink that lets `through` through (0 to 1) laid only `dens` as dense (0 to 1): its optical
 * density scaled. */
const thinned = (through: number, dens: number): number => Math.max(through, DENSEST) ** dens;

/** How a layer holds its ink: as alpha over clear (`alpha`), or multiplied into white (`white`). */
type Held = 'alpha' | 'white';

/** The felt laid on canvas `c`'s ink (held as `held`) drawn with a tip `tip` px wide: its density varied as a felt tip
 * lays it; `angle` the way its strokes run (rad) where they are a fill's parallel strokes, else found from the ink;
 * `grainX`, `grainY`: where the canvas's left and top edges lie in a longer stroke or a larger picture painted in pieces
 * (its grain carried on, no seam: a ruled line's pieces, the briefing map's tiles). */
export function feltOn(c: HTMLCanvasElement, held: Held, tip: number, angle?: number, grainX = 0, grainY = 0): void {
  const w = c.width, h = c.height, g = c.getContext('2d', { willReadFrequently: true })!, img = g.getImageData(0, 0, w, h), d = img.data;
  const cover = scratch(SLOT.cover, w * h);
  // (Held in white: the ink's coverage where the layer is drawn at all, nothing where it is clear.)
  for (let k = 0; k < w * h; k++) cover[k] = (d[k * 4 + 3]! / 255) * (held === 'alpha' ? 1 : 1 - Math.min(d[k * 4]!, d[k * 4 + 1]!, d[k * 4 + 2]!) / 255);
  // (Strokes all level (`angle` 0, a rule painted level): the rim is found down the columns only, the blur along them
  // changing nothing but the ends; half the felt's cost on a sheet's 1700 px rule.)
  const soft = blurred(cover, w, h, Math.max(1, Math.round(tip * 0.35)), angle === 0, scratch(SLOT.soft, w * h)), ways = angle === undefined ? waysOf(cover, w, h, Math.max(2, Math.round(tip))) : null;
  // (A texel of the grain about a quarter of the tip: its lanes a felt's fibres, its streaks a few tips long.)
  const texel = Math.max(1, tip / 4), ca = Math.cos(angle ?? 0), sa = Math.sin(angle ?? 0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = y * w + x;
    if (cover[k]! < 0.01) continue;
    const c0 = ways ? Math.cos(ways[k]!) : ca, s0 = ways ? Math.sin(ways[k]!) : sa;
    const dens = 1 - SLIDE_FELT + SLIDE_FELT * densityOf(grainAt(((x + grainX) * c0 + (y + grainY) * s0) / texel, ((y + grainY) * c0 - (x + grainX) * s0) / texel), Math.min(1, Math.max(0, (cover[k]! - soft[k]!) * 4 - 0.6)));
    // (In the ink's density, not its share: a dense felt tip stays dark, only less so where it ran thin.)
    // (Held in white: every channel by its brightest one's thinning, so a red stays as red where it runs thin.)
    if (held === 'white') {
      const most = Math.max(d[k * 4]!, d[k * 4 + 1]!, d[k * 4 + 2]!, 1) / 255, f = thinned(most, dens) / most;
      for (let ch = 0; ch < 3; ch++) d[k * 4 + ch] = Math.min(255, Math.round(d[k * 4 + ch]! * f));
    }
    else {
      const ink = Math.min(d[k * 4]!, d[k * 4 + 1]!, d[k * 4 + 2]!) / 255, a = d[k * 4 + 3]! / 255, through = thinned(1 - a * (1 - ink), dens);
      d[k * 4 + 3] = Math.round(255 * Math.min(1, (1 - through) / Math.max(1e-3, 1 - ink)));
    }
  }
  g.putImageData(img, 0, 0);
}
