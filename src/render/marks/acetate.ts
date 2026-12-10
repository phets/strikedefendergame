/**
 * The projector's acetate sheet (in the strike video game; the owner, 2026-12-10, on the projector look: "Add the effect
 * of the shadows and distortions of the little smudges and specks of dust on the acetate sheet used in the projector"):
 * a picture of the sheet's flaws, made once on the CPU, as the lamp sees them out of focus.
 *
 * - **red:** how much light the sheet lets through there (1.25 × the byte's share: a speck's shadow under 1, the bright
 *   ring round an out-of-focus speck a little over 1);
 * - **green, blue:** how the sheet bends the light there (its thickness's slope × `BEND_GAIN`, 128 none):
 *   grease and fingerprints are thin lenses, so the light they pass lands a little aside.
 *
 * Dust specks and a few fibres (sharp shadows), greasy smudges (broad, faint) and fingerprints (whorls of faint ridges),
 * all blurred by the lens. The same every run (a seeded draw). The mip chain is made here too: read far, the specks
 * average away to a faint grey instead of sparkling.
 *
 * @module
 */

/** The sheet's texels a side, and how many of each flaw it carries. */
export const SHEET = { size: 1024, specks: 420, fibres: 14, smudges: 14, prints: 4 } as const;

/** The thickness's slope that bends the light the most (its byte's full reach). */
const BEND_GAIN = 9;

/** A seeded random draw (mulberry32): the same sheet every run. */
function drawFrom(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** The sheet's two fields: `shade` (light held back, 0 to 1, below 0 a bright ring) and `thick` (its film's thickness). */
interface Fields { n: number; shade: Float32Array; thick: Float32Array }

/** Adds `f(dx, dy)` to the fields round (cx, cy) within `reach` texels, wrapping round the sheet's edges (it tiles). */
function stamp(fl: Fields, cx: number, cy: number, reach: number, f: (dx: number, dy: number) => [number, number]): void {
  const n = fl.n, r = Math.ceil(reach);
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    const [s, t] = f(i + Math.round(cx) - cx, j + Math.round(cy) - cy);
    if (s === 0 && t === 0) continue;
    const k = ((Math.round(cy) + j + n) % n) * n + ((Math.round(cx) + i + n) % n);
    fl.shade[k] = fl.shade[k]! + s; fl.thick[k] = fl.thick[k]! + t;
  }
}

/** A dust speck: a soft dark disc (out of focus, a faint bright ring round it), a small bump of thickness. */
function speck(fl: Fields, rnd: () => number): void {
  const r = 2 + rnd() ** 2 * 7, dark = 0.25 + rnd() * 0.45, cx = rnd() * fl.n, cy = rnd() * fl.n;
  stamp(fl, cx, cy, r * 3.2, (dx, dy) => {
    const d = Math.hypot(dx, dy) / r;
    return [dark * Math.exp(-d * d * 1.4) - dark * 0.08 * Math.exp(-((d - 1.8) ** 2) * 3), 0.5 * Math.exp(-d * d)];
  });
}

/** A fibre: a thin curling hair, its shadow along a short wandering path. */
function fibre(fl: Fields, rnd: () => number): void {
  let x = rnd() * fl.n, y = rnd() * fl.n, a = rnd() * Math.PI * 2;
  const steps = 30 + Math.floor(rnd() * 70), dark = 0.16 + rnd() * 0.18, turn = (rnd() - 0.5) * 0.12;
  for (let k = 0; k < steps; k++) {
    a += turn + (rnd() - 0.5) * 0.15; x += Math.cos(a); y += Math.sin(a);
    stamp(fl, x, y, 3, (dx, dy) => { const d = Math.hypot(dx, dy); return [dark * 0.35 * Math.exp(-d * d * 0.9), 0.1 * Math.exp(-d * d)]; });
  }
}

/** A greasy smudge: a broad faint haze of uneven film, thicker toward its middle. */
function smudge(fl: Fields, rnd: () => number): void {
  const rx = 30 + rnd() * 90, ry = rx * (0.4 + rnd() * 0.5), a = rnd() * Math.PI, c = Math.cos(a), s = Math.sin(a);
  const cx = rnd() * fl.n, cy = rnd() * fl.n, dark = 0.1 + rnd() * 0.1, ph = rnd() * 9;
  stamp(fl, cx, cy, rx * 2.4, (dx, dy) => {
    const u = (dx * c + dy * s) / rx, v = (dy * c - dx * s) / ry, d2 = u * u + v * v;
    if (d2 > 5.5) return [0, 0];
    const lumpy = 0.7 + 0.3 * Math.sin(u * 5.1 + ph) * Math.sin(v * 3.7 - ph), e = Math.exp(-d2 * 1.6) * lumpy;
    return [dark * e, 2.2 * e];
  });
}

/** A fingerprint: an oval of whorled ridges, each ridge a faint line of grease (shadow and film), fading at its rim. */
function print(fl: Fields, rnd: () => number): void {
  const rx = 45 + rnd() * 25, ry = rx * 1.3, a = rnd() * Math.PI, c = Math.cos(a), s = Math.sin(a), cx = rnd() * fl.n, cy = rnd() * fl.n;
  const gap = 6.5 + rnd() * 1.5, dark = 0.15 + rnd() * 0.06, warp = rnd() * 6;
  stamp(fl, cx, cy, ry * 1.9, (dx, dy) => {
    const u = (dx * c + dy * s) / rx, v = (dy * c - dx * s) / ry, d2 = u * u + v * v;
    if (d2 > 3.4) return [0, 0];
    // (Ridges: rings of a slightly squashed, wavering whorl, the core off its middle.)
    const w = Math.hypot(dx * c + dy * s, (dy * c - dx * s) * 0.8 + 8) + 2.5 * Math.sin(Math.atan2(dy, dx) * 2 + warp);
    const ridge = 0.5 + 0.5 * Math.cos((w / gap) * Math.PI * 2), fade = Math.exp(-d2 * 2.2) * (0.6 + 0.4 * Math.sin(u * 4 + warp));
    return [dark * ridge * fade, 0.35 * ridge * fade];
  });
}

/** A box blur `r` texels each way, wrapping (the lens's blur, twice for a soft one). */
function blur(a: Float32Array, n: number, r: number): void {
  const tmp = new Float32Array(n), span = 2 * r + 1;
  for (const across of [true, false]) for (let line = 0; line < n; line++) {
    for (let i = 0; i < n; i++) { let sum = 0; for (let k = -r; k <= r; k++) { const m = (i + k + n) % n; sum += a[across ? line * n + m : m * n + line]!; } tmp[i] = sum / span; }
    for (let i = 0; i < n; i++) a[across ? line * n + i : i * n + line] = tmp[i]!;
  }
}

/** The sheet's texels (RGBA bytes, SHEET.size a side; see the module's doc for the channels). */
export function acetateSheet(seed = 1985): Uint8Array {
  const n = SHEET.size, rnd = drawFrom(seed), fl: Fields = { n, shade: new Float32Array(n * n), thick: new Float32Array(n * n) };
  for (let k = 0; k < SHEET.smudges; k++) smudge(fl, rnd);
  for (let k = 0; k < SHEET.prints; k++) print(fl, rnd);
  for (let k = 0; k < SHEET.specks; k++) speck(fl, rnd);
  for (let k = 0; k < SHEET.fibres; k++) fibre(fl, rnd);
  blur(fl.shade, n, 1); blur(fl.shade, n, 1); blur(fl.thick, n, 2); blur(fl.thick, n, 2);
  const out = new Uint8Array(n * n * 4), at = (i: number, j: number) => fl.thick[((j + n) % n) * n + ((i + n) % n)]!;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, pass = Math.min(1.25, Math.max(0, 1 - fl.shade[k]!));
    const gx = (at(i + 1, j) - at(i - 1, j)) * 0.5, gy = (at(i, j + 1) - at(i, j - 1)) * 0.5;
    out[k * 4] = Math.round((pass / 1.25) * 255);
    out[k * 4 + 1] = Math.round(Math.min(255, Math.max(0, 128 + gx * 127 * BEND_GAIN)));
    out[k * 4 + 2] = Math.round(Math.min(255, Math.max(0, 128 + gy * 127 * BEND_GAIN)));
    out[k * 4 + 3] = 255;
  }
  return out;
}

/** The mip chain under `data` (RGBA bytes, `n` a side): each level the mean of four texels of the one above. */
export function mipsOf(data: Uint8Array, n: number): { data: Uint8Array; width: number; height: number }[] {
  const levels = [{ data, width: n, height: n }];
  for (let m = n, prev = data; m > 1; ) {
    const h = m / 2, next = new Uint8Array(h * h * 4);
    for (let j = 0; j < h; j++) for (let i = 0; i < h; i++) for (let c = 0; c < 4; c++) {
      const at = (x: number, y: number) => prev[(y * m + x) * 4 + c]!;
      next[(j * h + i) * 4 + c] = (at(2 * i, 2 * j) + at(2 * i + 1, 2 * j) + at(2 * i, 2 * j + 1) + at(2 * i + 1, 2 * j + 1) + 2) >> 2;
    }
    levels.push({ data: next, width: h, height: h }); prev = next; m = h;
  }
  return levels;
}
