// Lifted from phets/merge src/sim/math.ts @ c0918793, 2026-11-25; cut: energyHeight (and its import of units).
/**
 * 3D vector helpers on plain `{ x, y, z }` objects (never mutated) and scalar helpers. World frame east-north-up.
 *
 * @module
 */


/** Minimal immutable-style 3D vector helpers. World frame is east-north-up (x, y, z). */
export interface Vec3 { x: number; y: number; z: number; }

/** A vector from its parts (each 0 when left out). */
export const v3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });
/** a + b. */
export const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
/** a − b. */
export const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
/** a times s. */
export const scale = (a: Vec3, s: number): Vec3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });
/** The dot product of a and b. */
export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
/** The cross product a × b. */
export const cross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
/** The length of a. */
export const len = (a: Vec3): number => Math.sqrt(dot(a, a));
/** a scaled to length 1, or `fallback` when a is (nearly) zero. */
export const norm = (a: Vec3, fallback: Vec3 = { x: 0, y: 0, z: 1 }): Vec3 => {
  const l = len(a);
  return l > 1e-9 ? scale(a, 1 / l) : fallback;
};
/** A copy of a. */
export const clone = (a: Vec3): Vec3 => ({ x: a.x, y: a.y, z: a.z });
/** Straight up in the world frame. */
export const UP: Vec3 = Object.freeze({ x: 0, y: 0, z: 1 });

/** Component of `a` perpendicular to unit vector `n`. */
export const perp = (a: Vec3, n: Vec3): Vec3 => sub(a, scale(n, dot(a, n)));

/** Rotate vector `a` about unit axis `k` by angle `t` (Rodrigues). */
export function rotateAbout(a: Vec3, k: Vec3, t: number): Vec3 {
  const c = Math.cos(t), s = Math.sin(t);
  const kxa = cross(k, a);
  const kda = dot(k, a);
  return {
    x: a.x * c + kxa.x * s + k.x * kda * (1 - c),
    y: a.y * c + kxa.y * s + k.y * kda * (1 - c),
    z: a.z * c + kxa.z * s + k.z * kda * (1 - c),
  };
}

/** Signed angle from `a` to `b` around unit axis `k` (both assumed perpendicular to k). */
export function signedAngle(a: Vec3, b: Vec3, k: Vec3): number {
  return Math.atan2(dot(cross(a, b), k), dot(a, b));
}

/** v held between lo and hi. */
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
/** The value a fraction t of the way from a to b. */
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** 0 at `e0` and below, 1 at `e1` and beyond, an S-curve (3t² − 2t³) between; `e1` may be below `e0`. */
export const smoothstep = (e0: number, e1: number, x: number): number => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };

/** Piecewise-linear interpolation through sorted [x, y] points, clamped at the ends. */
export function interp(points: ReadonlyArray<readonly [number, number]>, x: number): number {
  const first = points[0]!;
  if (x <= first[0]) return first[1];
  for (let i = 1; i < points.length; i++) {
    const p = points[i]!;
    if (x <= p[0]) {
      const q = points[i - 1]!;
      return q[1] + ((p[1] - q[1]) * (x - q[0])) / (p[0] - q[0]);
    }
  }
  return points[points.length - 1]![1];
}

/** Wrap an angle to (-PI, PI]. */
export function wrapPi(a: number): number {
  let r = a % (2 * Math.PI);
  if (r <= -Math.PI) r += 2 * Math.PI;
  if (r > Math.PI) r -= 2 * Math.PI;
  return r;
}

/** Wrap an angle to [0, 2π): a heading the HDG window shows. */
export const wrap2Pi = (a: number): number => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);

/** Heading in radians, clockwise from north, of a horizontal direction (its z, if any, is not read). */
export const headingOf = (v: { x: number; y: number }): number => Math.atan2(v.x, v.y);
/** The horizontal distance between `a` and `b`, m: their x and y only (`Math.hypot(a.x - b.x, a.y - b.y)`). */
export const distXY = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);
/** Heading in degrees, 0 to 360, clockwise from north, of a horizontal direction. */
export const headingDeg = (v: { x: number; y: number }): number => ((Math.atan2(v.x, v.y) * 180) / Math.PI + 360) % 360;
/** The horizontal unit direction of a heading (rad, clockwise from north): east sin h, north cos h. */
export const dirOf = (h: number): Vec3 => ({ x: Math.sin(h), y: Math.cos(h), z: 0 });
