/**
 * Where a weapon's hits are aimed. Every weapon has one fixed footprint, its tightest (the owner's rule of 2026-11-29,
 * replacing the drawn size of 2026-11-25: "each impact area has its fixed shape"; the drag that sized it was read by
 * nobody, since a spread pattern traded kills, seen, for wounds, unseen). The press is the footprint's start; the drag
 * sets only its direction, for the shapes that have one: a stick's bombs and a strafe's hits evenly along its line, a
 * cluster's ellipse with that line as its long axis, a barrage's pillbox from the press along it. A salvo's circle is centred on the press, a point weapon is on the
 * press, and neither has a direction. A click with no drag lays it along the asset's own approach. Every size comes
 * from the balance table (a weapon's least length; an upgrade may change it). Pure; the scatter is seeded.
 *
 * @module
 */
import type { Rng } from './rng';

/** A weapon's pattern (src/balance.json `pattern`): its shape and that shape's limits, m. */
export type Pattern =
  /** `count` bombs evenly along the drawn segment, between `minSpacing` and `maxSpacing` apart. */
  | { shape: 'stick'; count: number; minSpacing: number; maxSpacing: number }
  /** `count` bomblets over an ellipse whose long axis is the drawn segment (`minLength` to `maxLength`), its width
   * `widthRatio` of its length (so its density changes with it). */
  | { shape: 'cluster'; count: number; minLength: number; maxLength: number; widthRatio: number }
  /** One hit on the press (the rules aim it at the vehicle nearest the press). */
  | { shape: 'point' }
  /** `count` rounds over a circle round the press, its radius the drag's length (`minRadius` to `maxRadius`). */
  | { shape: 'salvo'; count: number; minRadius: number; maxRadius: number }
  /** `count` hits along the drawn segment (`minLength` to `maxLength`), `width` wide. */
  | { shape: 'strafe'; count: number; minLength: number; maxLength: number; width: number }
  /** `count` rounds over a pillbox (a rectangle with round ends) `length` m long from the press along the drag and
   * `width` m wide: the HEAVY's barrage (its tree's path B, the owner, 2026-11-30: the drag sets only its direction). */
  | { shape: 'barrage'; count: number; length: number; width: number };

/** A point in the area's frame, m. */
export interface XY { x: number; y: number }

/** A pattern as laid: from `start` along `heading` (rad, clockwise from north) for `length` m (a salvo: its radius),
 * its fixed size; `isAtMax` is always false now that nothing is drawn past a size (kept for the order marks, the UI
 * expert's, until they drop it). */
export interface Laid { start: XY; heading: number; length: number; isAtMax: boolean }

/** The point `along` m forward and `across` m to the right of `at`, facing `heading`. */
export const offset = (at: XY, heading: number, along: number, across: number): XY => ({
  x: at.x + Math.sin(heading) * along + Math.cos(heading) * across,
  y: at.y + Math.cos(heading) * along - Math.sin(heading) * across,
});

/** A weapon's least and greatest length, m (a stick's from its spacing; a salvo's are its radius; a point's 0). */
export function limitsOf(p: Pattern): { min: number; max: number } {
  switch (p.shape) {
    case 'stick': return { min: (p.count - 1) * p.minSpacing, max: (p.count - 1) * p.maxSpacing };
    case 'salvo': return { min: p.minRadius, max: p.maxRadius };
    case 'point': return { min: 0, max: 0 };
    case 'barrage': return { min: p.length, max: p.length };
    default: return { min: p.minLength, max: p.maxLength };
  }
}

/** A drag shorter than this, m, is a click: the footprint along the asset's approach. */
const CLICK_M = 3;

/** The footprint laid by a press at `start` dragged to `end`: its fixed size (the weapon's least length), along the
 * drag's direction, or along `approach` (rad: the asset's own heading) for a click. */
export function layPattern(p: Pattern, start: XY, end: XY, approach: number): Laid {
  const d = Math.hypot(end.x - start.x, end.y - start.y);
  const heading = d < CLICK_M ? approach : Math.atan2(end.x - start.x, end.y - start.y);
  return { start: { ...start }, heading, length: limitsOf(p).min, isAtMax: false };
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

/** Where each hit is aimed, before the weapon's scatter, for a pattern laid `l`. The cluster's, the salvo's and the
 * barrage's spread is seeded (`rng`); the stick, the strafe and the point are fixed. */
export function aimsOf(p: Pattern, l: Laid, rng: Rng): XY[] {
  const { start: at, heading, length } = l, even = (k: number, n: number) => (n > 1 ? (k / (n - 1)) * length : 0);
  switch (p.shape) {
    case 'stick': return Array.from({ length: p.count }, (_, k) => offset(at, heading, even(k, p.count), 0));
    case 'strafe': return Array.from({ length: p.count }, (_, k) => offset(at, heading, even(k, p.count), (rng.next() - 0.5) * p.width));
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

/** How dense a pattern laid `l` is, 0 to 1: 1 at its least length (its fixed footprint, so 1 for every order now),
 * falling as it spreads. */
export function densityOf(p: Pattern, l: Laid): number {
  const { min } = limitsOf(p);
  return min > 0 && l.length > 0 ? Math.min(1, (min / l.length) ** (p.shape === 'stick' || p.shape === 'strafe' ? 1 : 2)) : 1;
}
