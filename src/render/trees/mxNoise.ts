/**
 * three's `mx_noise_float` (the MaterialX Perlin noise of three/tsl, node_modules/three/src/nodes/materialx/
 * MaterialXNoise.js) on the CPU (a video game; the woods' edge): the shaders warp the far ground's wood paint and the
 * canopy hull's cut by it, and the trees' placement (areaForest.ts) thins the woods' edges by the same function at the
 * same places, so trees, hull and paint meet on one line. Line for line the shader's: the same Bob Jenkins hash on
 * 32-bit integers, the same gradients, fade and scale; only its float32 against our float64 differs, by millimetres.
 *
 * @module
 */

/** `x` rotated left by `k` bits, 32-bit. */
const rotl = (x: number, k: number) => ((x << k) | (x >>> (32 - k))) >>> 0;

/** Bob Jenkins' final mix of a, b, c (mx_bjfinal), 32-bit. */
function bjfinal(a: number, b: number, c: number): number {
  c = (c ^ b) >>> 0; c = (c - rotl(b, 14)) >>> 0;
  a = (a ^ c) >>> 0; a = (a - rotl(c, 11)) >>> 0;
  b = (b ^ a) >>> 0; b = (b - rotl(a, 25)) >>> 0;
  c = (c ^ b) >>> 0; c = (c - rotl(b, 16)) >>> 0;
  a = (a ^ c) >>> 0; a = (a - rotl(c, 4)) >>> 0;
  b = (b ^ a) >>> 0; b = (b - rotl(a, 14)) >>> 0;
  c = (c ^ b) >>> 0; c = (c - rotl(b, 24)) >>> 0;
  return c;
}

/** The hash of 2 or 3 integers (mx_hash_int). */
function hash(...v: number[]): number {
  const seed = (0xdeadbeef + (v.length << 2) + 13) >>> 0;
  const a = (seed + (v[0]! >>> 0)) >>> 0, b = (seed + (v[1]! >>> 0)) >>> 0, c = (seed + (v.length > 2 ? v[2]! >>> 0 : 0)) >>> 0;
  return bjfinal(a, b, c);
}

/** The smooth step of Perlin's (mx_fade). */
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** The gradient of hash `h` at (x, y) (mx_gradient_float, 2D). */
function grad2(h: number, x: number, y: number): number {
  const k = h & 7, u = k < 4 ? x : y, v = 2 * (k < 4 ? y : x);
  return (k & 1 ? -u : u) + (k & 2 ? -v : v);
}

/** The gradient of hash `h` at (x, y, z) (mx_gradient_float, 3D). */
function grad3(h: number, x: number, y: number, z: number): number {
  const k = h & 15, u = k < 8 ? x : y, v = k < 4 ? y : k === 12 || k === 14 ? x : z;
  return (k & 1 ? -u : u) + (k & 2 ? -v : v);
}

/** three's mx_noise_float at (x, y): about -1 to 1, 0 on the integer lattice. */
export function mxNoise2(x: number, y: number): number {
  const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, u = fade(fx), v = fade(fy), s1 = 1 - u;
  const v0 = grad2(hash(X, Y), fx, fy), v1 = grad2(hash(X + 1, Y), fx - 1, fy), v2 = grad2(hash(X, Y + 1), fx, fy - 1), v3 = grad2(hash(X + 1, Y + 1), fx - 1, fy - 1);
  return 0.6616 * ((1 - v) * (v0 * s1 + v1 * u) + v * (v2 * s1 + v3 * u));
}

/** three's mx_noise_float at (x, y, z): about -1 to 1, 0 on the integer lattice. */
export function mxNoise3(x: number, y: number, z: number): number {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), fx = x - X, fy = y - Y, fz = z - Z, s = fade(fx), t = fade(fy), r = fade(fz);
  const g = (i: number, j: number, k: number) => grad3(hash(X + i, Y + j, Z + k), fx - i, fy - j, fz - k);
  const s1 = 1 - s, t1 = 1 - t, r1 = 1 - r;
  return 0.982 * (r1 * (t1 * (g(0, 0, 0) * s1 + g(1, 0, 0) * s) + t * (g(0, 1, 0) * s1 + g(1, 1, 0) * s)) + r * (t1 * (g(0, 0, 1) * s1 + g(1, 0, 1) * s) + t * (g(0, 1, 1) * s1 + g(1, 1, 1) * s)));
}
