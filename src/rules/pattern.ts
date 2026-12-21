/**
 * Where a weapon's hits are aimed. Every weapon lays one fixed footprint (the owner's rule of 2026-11-29, restated
 * 2026-12-01: "impact areas are fixed"; the drag that once sized it was read by nobody, since a spread pattern traded
 * kills, seen, for wounds, unseen): its length, width or radius is the weapon's own, in the balance table (an upgrade
 * may change it), and the player only places and turns it. The press is the footprint's start; the drag sets only
 * its direction, for the shapes that have one: a stick's bombs and a strafe's hits evenly along its line, a cluster's
 * ellipse with that line as its long axis, a barrage's pillbox from the press along it. A salvo's circle is centred
 * on the press, a point weapon is on the press, and neither has a direction. A click with no drag lays it along the
 * heading the order gives (the asset's own approach when it gives none). Pure; the scatter is seeded.
 *
 * @module
 */
import type { Rng } from './rng';

/** A weapon's pattern (src/balance.json `pattern`): its shape and that shape's fixed size, m. */
export type Pattern =
  /** `count` bombs evenly along the line, `spacing` apart. */
  | { shape: 'stick'; count: number; spacing: number }
  /** `count` bomblets over an ellipse whose long axis is the line, `length` long and `widthRatio` of it wide. */
  | { shape: 'cluster'; count: number; length: number; widthRatio: number }
  /** One hit on the press (the rules aim it at the vehicle nearest the press). */
  | { shape: 'point' }
  /** `count` rounds over a circle of `radius` round the press. */
  | { shape: 'salvo'; count: number; radius: number }
  /** `count` hits along the line, `length` long and `width` wide; `rockets` of them rockets (rocketsOf). */
  | { shape: 'strafe'; count: number; length: number; width: number; rockets?: number }
  /** `count` rounds over a pillbox (a rectangle with round ends) `length` m long from the press along the drag and
   * `width` m wide: the HEAVY's barrage (its tree's path B, the owner, 2026-11-30). */
  | { shape: 'barrage'; count: number; length: number; width: number };

/** A point in the area's frame, m. */
export interface XY { x: number; y: number }

/** A pattern as laid: from `start` along `heading` (rad, clockwise from north) for `length` m (a salvo: its radius),
 * its fixed size. */
export interface Laid { start: XY; heading: number; length: number }

/** The point `along` m forward and `across` m to the right of `at`, facing `heading`. */
export const offset = (at: XY, heading: number, along: number, across: number): XY => ({
  x: at.x + Math.sin(heading) * along + Math.cos(heading) * across,
  y: at.y + Math.cos(heading) * along - Math.sin(heading) * across,
});

/** A weapon's footprint length, m: a stick's from its spacing, a salvo's its radius, a point's 0. */
export function patternSizeOf(p: Pattern): number {
  switch (p.shape) {
    case 'stick': return (p.count - 1) * p.spacing;
    case 'salvo': return p.radius;
    case 'point': return 0;
    default: return p.length;
  }
}

/** A drag shorter than this, m, is a click: the footprint along the given heading. */
const CLICK_M = 3;

/** The footprint laid by a press at `start` dragged to `end`: its fixed size along the drag's direction, or along
 * `approach` (rad) for a click. */
export function layPattern(p: Pattern, start: XY, end: XY, approach: number): Laid {
  const d = Math.hypot(end.x - start.x, end.y - start.y);
  const heading = d < CLICK_M ? approach : Math.atan2(end.x - start.x, end.y - start.y);
  return { start: { ...start }, heading, length: patternSizeOf(p) };
}

/** A point evenly at random in a pillbox `length` long from `at` along `heading` and `width` wide: drawn in its
 * rectangle until it falls inside the round ends (a seeded draw, so the same every time from the same state). */
function inPillbox(at: XY, heading: number, length: number, width: number, rng: Rng): XY {
  const r = width / 2, ends = [r, Math.max(r, length - r)];
  for (;;) {
    const along = rng.next() * length, across = (rng.next() - 0.5) * width;
    const near = Math.min(Math.max(along, ends[0]!), ends[1]!);
    if ((along - near) ** 2 + across ** 2 <= r * r) return offset(at, heading, along, across);
  }
}

/** How many of pattern `p`'s hits are rockets, fired with the gun (the HOG's ROCKETS, its tree's path A; the owner,
 * 2026-11-30: "rockets with the guns: footprint 12 > 24 m wide"): a strafe's last `rockets` hits (aimsOf), 0 for
 * every other shape. */
export const rocketsOf = (p: Pattern): number => (p.shape === 'strafe' ? Math.min(p.count, p.rockets ?? 0) : 0);

/** A strafe's hits laid `l`: `count` along its line, `width` wide. With rockets (rocketsOf), the gun's first, on the
 * inner half of the width, then the rockets', evenly along the line on its outer half, alternating sides. */
function strafeAims(p: Extract<Pattern, { shape: 'strafe' }>, l: Laid, rng: Rng): XY[] {
  const n = rocketsOf(p), guns = p.count - n, even = (k: number, m: number) => (m > 1 ? (k / (m - 1)) * l.length : 0);
  const gunWidth = n ? p.width / 2 : p.width;
  const gun = Array.from({ length: guns }, (_, k) => offset(l.start, l.heading, even(k, guns), (rng.next() - 0.5) * gunWidth));
  const rockets = Array.from({ length: n }, (_, k) => offset(l.start, l.heading, ((k + 0.5) / n) * l.length, (k % 2 ? -1 : 1) * (p.width / 4) * (1 + rng.next())));
  return [...gun, ...rockets];
}

/** Where each hit is aimed, before the weapon's scatter, for a pattern laid `l`. The cluster's, the salvo's and the
 * barrage's spread is seeded (`rng`); the stick, the strafe and the point are fixed. */
export function aimsOf(p: Pattern, l: Laid, rng: Rng): XY[] {
  const { start: at, heading, length } = l, even = (k: number, n: number) => (n > 1 ? (k / (n - 1)) * length : 0);
  switch (p.shape) {
    case 'stick': return Array.from({ length: p.count }, (_, k) => offset(at, heading, even(k, p.count), 0));
    case 'strafe': return strafeAims(p, l, rng);
    case 'cluster': {
      const w = length * p.widthRatio;
      return Array.from({ length: p.count }, () => { const r = Math.sqrt(rng.next()), a = rng.next() * 2 * Math.PI; return offset(at, heading, length / 2 + (Math.cos(a) * r * length) / 2, (Math.sin(a) * r * w) / 2); });
    }
    case 'salvo': return Array.from({ length: p.count }, () => { const r = length * Math.sqrt(rng.next()), a = rng.next() * 2 * Math.PI; return { x: at.x + Math.sin(a) * r, y: at.y + Math.cos(a) * r }; });
    case 'barrage': return Array.from({ length: p.count }, () => inPillbox(at, heading, length, p.width, rng));
    case 'point': return [{ ...at }];
  }
}

/** A pillbox's edge from `at` along `heading`, `length` long and `width` wide: each round end in 13 points. */
function pillboxEdge(at: XY, heading: number, length: number, width: number): XY[] {
  const r = width / 2, end = (along: number, from: number) => Array.from({ length: 13 }, (_, j) => { const t = from + (j * Math.PI) / 12; return offset(at, heading, along + Math.cos(t) * r, Math.sin(t) * r); });
  return [...end(Math.max(r, length - r), -Math.PI / 2), ...end(r, Math.PI / 2)];
}

/** The pattern's outline for the picture: an ellipse's, a circle's or a pillbox's edge, or null for a line or a
 * point. */
export function outlineOf(p: Pattern, l: Laid): XY[] | null {
  const ring = (along0: number, ra: number, rx: number) => Array.from({ length: 24 }, (_, k) => { const a = (k / 24) * 2 * Math.PI; return offset(l.start, l.heading, along0 + Math.cos(a) * ra, Math.sin(a) * rx); });
  if (p.shape === 'cluster') return ring(l.length / 2, l.length / 2, (l.length * p.widthRatio) / 2);
  if (p.shape === 'salvo') return ring(0, l.length, l.length);
  if (p.shape === 'barrage') return pillboxEdge(l.start, l.heading, l.length, p.width);
  return null;
}
