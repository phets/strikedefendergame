/**
 * Where a weapon's hits are aimed: the pattern is what the player draws (the owner's rule of 2026-11-25: "click and
 * drag should draw its line/area from where I click to where I lift and the bombs should fall exactly there, within
 * a sensible reason"). The press is the pattern's start and the release its end: a stick's bombs and a strafe's hits
 * evenly from one to the other, a cluster's ellipse with that segment as its long axis; a salvo's circle centred on
 * the press, its radius the drag's length; a point weapon on the press. Each weapon has a least and a greatest length
 * (src/balance.json): shorter, the pattern is its least length from the press along the drag; longer, it stops at its
 * greatest. A click with no drag is not an error: it lays the tightest pattern at the press, along the asset's own
 * approach. So dense against spread is the player's choice. Every size comes from the balance table. Pure; the
 * scatter is seeded.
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
  | { shape: 'strafe'; count: number; minLength: number; maxLength: number; width: number };

/** A point in the area's frame, m. */
export interface XY { x: number; y: number }

/** A pattern as laid: from `start` along `heading` (rad, clockwise from north) for `length` m (a salvo: its radius),
 * and whether the drawing ran past the weapon's greatest length (its end held there). */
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
    default: return { min: p.minLength, max: p.maxLength };
  }
}

/** A drag shorter than this, m, is a click: the tightest pattern along the asset's approach. */
const CLICK_M = 3;

/** The pattern laid by a drawing from `start` to `end` (`approach`, rad: the asset's own heading for a click). */
export function layPattern(p: Pattern, start: XY, end: XY, approach: number): Laid {
  const d = Math.hypot(end.x - start.x, end.y - start.y), { min, max } = limitsOf(p);
  const heading = d < CLICK_M ? approach : Math.atan2(end.x - start.x, end.y - start.y);
  return { start: { ...start }, heading, length: Math.max(min, Math.min(max, d)), isAtMax: d > max + 1e-6 && max > 0 };
}

/** Where each hit is aimed, before the weapon's scatter, for a pattern laid `l`. The cluster's and the salvo's spread
 * is seeded (`rng`); the stick, the strafe and the point are fixed. */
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
    case 'point': return [{ ...at }];
  }
}

/** The pattern's outline for the picture: an ellipse's or a circle's edge (24 points), or null for a line or a point. */
export function outlineOf(p: Pattern, l: Laid): XY[] | null {
  const ring = (along0: number, ra: number, rx: number) => Array.from({ length: 24 }, (_, k) => { const a = (k / 24) * 2 * Math.PI; return offset(l.start, l.heading, along0 + Math.cos(a) * ra, Math.sin(a) * rx); });
  if (p.shape === 'cluster') return ring(l.length / 2, l.length / 2, (l.length * p.widthRatio) / 2);
  if (p.shape === 'salvo') return ring(0, l.length, l.length);
  return null;
}

/** How dense a pattern laid `l` is, 0 to 1: 1 at its least length (all of it here), falling as it spreads. */
export function densityOf(p: Pattern, l: Laid): number {
  const { min } = limitsOf(p);
  return min > 0 && l.length > 0 ? Math.min(1, (min / l.length) ** (p.shape === 'stick' || p.shape === 'strafe' ? 1 : 2)) : 1;
}
