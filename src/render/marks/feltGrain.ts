/**
 * The felt tip's grain (in the strike video game; the owner, 2026-12-11: the marks "are drawn with a felt tip pen on an
 * acetate slide and projected ... The stroke of the lines, both in the terrain and during the logo intro needs to look
 * more handmade - not in the wobbliness but in the imperfection of the stroke's coverage and density"): one small
 * tiling picture of how a felt tip lays its ink, shared by the battle's marks (feltTip.ts reads it as a texture) and the
 * opening's slides (src/ui/table/feltStroke.ts reads it here, on the CPU). Its x runs along the stroke, its y across.
 *
 * - **red, the streaks:** the felt's fibres lay the ink in lanes a texel or two across, each lane's density swelling
 *   and thinning slowly along the stroke;
 * - **green, the breaks:** the tip skipping: short, thin gaps in the coverage, stretched along the stroke;
 * - **blue, the swell:** the hand's pressure, a slow broad rise and fall of the whole stroke's tone.
 *
 * And the ink itself: what a pen's ink lets through (`inkRgb`, multiplied over the light, never adding any) and how
 * dense a stroke is at a point (`densityOf`, the same sum feltTip.ts makes on the GPU).
 *
 * Pure: the same picture every run (a seeded draw), no page or GPU needed.
 *
 * @module
 */

/** The grain's texels a side (it tiles both ways). */
export const GRAIN = 128;

/** How a stroke's density is made from the grain: its core's share of its rims' ink (the tip drags the ink to its
 * edges), the streaks' lightest lane, how deep a break goes, the swell's range, and a pooled end's density. */
export const FELT = { core: 0.7, streak: 0.42, breaks: 0.9, swell: [0.72, 1.14], pool: 1 } as const;

/** The brightest an ink may be (its luminance, 0 to 1): an authored colour paler than this is darkened to it, its hue
 * kept, so a pale mark still reads as ink (a white one as a grey pen's). */
export const INK_MOST = 0.42;
/** The brightest a highlighter's ink may be (Ink.bright: the air defence's yellow reach line, src/ui/reachLines.ts;
 * the owner, 2026-12-17, "a yellow line"): a yellow held to INK_MOST comes out olive on the meadows, so a highlighter
 * lets more through; still only ever darker (no channel over 1). */
export const INK_BRIGHT = 0.5;

/** A seeded random draw (mulberry32): the same grain every run. */
function drawFrom(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Smooth value noise over the grain's tiling, its lattice `cx` by `cy` texels a cell (each divides GRAIN). */
function valueNoise(cx: number, cy: number, rnd: () => number): Float32Array {
  const gx = GRAIN / cx, gy = GRAIN / cy, lattice = Float32Array.from({ length: gx * gy }, () => rnd()), out = new Float32Array(GRAIN * GRAIN);
  const ease = (t: number) => t * t * (3 - 2 * t), at = (i: number, j: number) => lattice[((j + gy) % gy) * gx + ((i + gx) % gx)]!;
  for (let y = 0; y < GRAIN; y++) for (let x = 0; x < GRAIN; x++) {
    const fx = x / cx, fy = y / cy, i = Math.floor(fx), j = Math.floor(fy), u = ease(fx - i), v = ease(fy - j);
    out[y * GRAIN + x] = (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  }
  return out;
}

/** `a` stretched to 0 to 1. */
function normalised(a: Float32Array): Float32Array {
  let lo = Infinity, hi = -Infinity;
  for (const v of a) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  return a.map(v => (v - lo) / Math.max(1e-6, hi - lo));
}

/** The streaks: each row (a lane across the stroke) its own slow swell along, two octaves, softened a texel across. */
function streaks(rnd: () => number): Float32Array {
  const slow = valueNoise(32, 1, rnd), quick = valueNoise(8, 1, rnd), out = new Float32Array(GRAIN * GRAIN);
  for (let y = 0; y < GRAIN; y++) for (let x = 0; x < GRAIN; x++) {
    const lane = (j: number) => { const k = ((y + j + GRAIN) % GRAIN) * GRAIN + x; return slow[k]! * 0.68 + quick[k]! * 0.32; };
    out[y * GRAIN + x] = lane(-1) * 0.25 + lane(0) * 0.5 + lane(1) * 0.25;
  }
  return normalised(out);
}

/** The breaks: short thin gaps stretched along the stroke, each its own length and depth (1 none, toward 0 a gap). */
function breaks(rnd: () => number): Float32Array {
  const out = new Float32Array(GRAIN * GRAIN).fill(1);
  for (let k = 0; k < 70; k++) {
    const cx = rnd() * GRAIN, cy = rnd() * GRAIN, len = 2 + rnd() * 6, wide = 0.6 + rnd() * 0.8, deep = 0.45 + rnd() * 0.5;
    for (let j = -3; j <= 3; j++) for (let i = -Math.ceil(len * 2); i <= Math.ceil(len * 2); i++) {
      const x = Math.round(cx) + i, y = Math.round(cy) + j, dx = (x - cx) / len, dy = (y - cy) / wide, k2 = ((y + GRAIN) % GRAIN) * GRAIN + ((x + GRAIN) % GRAIN);
      out[k2] = Math.min(out[k2]!, 1 - deep * Math.exp(-(dx * dx + dy * dy)));
    }
  }
  return out;
}

/** The grain's texels (RGBA bytes, GRAIN a side: see the module's doc for the channels). */
export function feltGrain(seed = 1985): Uint8Array {
  const rnd = drawFrom(seed), r = streaks(rnd), g = breaks(rnd), slow = valueNoise(64, 32, rnd), broad = valueNoise(16, 16, rnd);
  const b = normalised(slow.map((v, k) => v * 0.65 + broad[k]! * 0.35)), out = new Uint8Array(GRAIN * GRAIN * 4);
  for (let k = 0; k < GRAIN * GRAIN; k++) {
    out[k * 4] = Math.round(r[k]! * 255); out[k * 4 + 1] = Math.round(g[k]! * 255); out[k * 4 + 2] = Math.round(b[k]! * 255); out[k * 4 + 3] = 255;
  }
  return out;
}

/** The grain made once, for the CPU's reads. */
let made: Uint8Array | null = null;

/** The grain at (u, v) texels (u along the stroke, v across it), wrapped and read between texels: red, green, blue, 0
 * to 1 each. */
export function grainAt(u: number, v: number): [number, number, number] {
  const d = (made ??= feltGrain()), x = Math.floor(u), y = Math.floor(v), fx = u - x, fy = v - y, out: [number, number, number] = [0, 0, 0];
  const k = (i: number, j: number) => ((((y + j) % GRAIN) + GRAIN) % GRAIN) * GRAIN + ((((x + i) % GRAIN) + GRAIN) % GRAIN);
  const a = k(0, 0) * 4, b = k(1, 0) * 4, c = k(0, 1) * 4, e = k(1, 1) * 4;
  for (let ch = 0; ch < 3; ch++) out[ch] = ((d[a + ch]! * (1 - fx) + d[b + ch]! * fx) * (1 - fy) + (d[c + ch]! * (1 - fx) + d[e + ch]! * fx) * fy) / 255;
  return out;
}

/** How dense a stroke's ink is (0 to 1) where the grain reads `g` (grainAt) and `edge` says how near its rim the point
 * is (0 its core, 1 its rim): the same sum as feltTip.ts's on the GPU. */
export function densityOf(g: readonly [number, number, number], edge: number): number {
  const s = Math.min(1, Math.max(0, (edge - 0.35) / 0.6)), rim = FELT.core + (1 - FELT.core) * s * s * (3 - 2 * s);
  const swell = FELT.swell[0] + (FELT.swell[1] - FELT.swell[0]) * g[2];
  return Math.min(1, rim * (FELT.streak + (1 - FELT.streak) * g[0]) * (1 - FELT.breaks * (1 - g[1])) * swell);
}

/** What an ink of authored colour `rgb` (0 to 1 each) lets through, each channel 0 to 1: the colour itself, darkened to
 * INK_MOST's luminance where it is paler, its hue kept. */
export function inkRgb(rgb: readonly number[]): [number, number, number] {
  const lum = 0.2126 * rgb[0]! + 0.7152 * rgb[1]! + 0.0722 * rgb[2]!, k = Math.min(1, INK_MOST / Math.max(1e-3, lum));
  return [rgb[0]! * k, rgb[1]! * k, rgb[2]! * k];
}
