/**
 * Where a weapon's hits are aimed, by its pattern's shape (the owner's rule of 2026-11-25: "not necessarily a line,
 * it should depend on the weapon type"). The order's gesture is always the same, a point and a drag; what the drag
 * means is the weapon's: the direction of a stick, a cluster's ellipse or a strafe; nothing for a salvo; and a point
 * weapon takes the vehicle nearest the point. Every size comes from the balance table. Pure; the scatter is seeded.
 *
 * @module
 */
import type { Rng } from './rng';

/** A weapon's pattern (src/balance.json `pattern`): its shape and that shape's sizes, m. */
export type Pattern =
  /** Bombs one after another along the drag, `spacing` apart. */
  | { shape: 'stick'; count: number; spacing: number }
  /** Bomblets over an ellipse `length` along the drag and `width` across it. */
  | { shape: 'cluster'; count: number; length: number; width: number }
  /** One hit on the point (the rules aim it at the vehicle nearest the point). */
  | { shape: 'point' }
  /** Rounds scattered over a circle of `radius` round the point; the drag means nothing. */
  | { shape: 'salvo'; count: number; radius: number }
  /** Hits along a narrow line `length` long and `width` wide along the drag. */
  | { shape: 'strafe'; count: number; length: number; width: number };

/** A point in the area's frame, m. */
export interface XY { x: number; y: number }

/** The point `along` m forward and `across` m to the right of `at`, facing `heading` (rad, clockwise from north). */
const offset = (at: XY, heading: number, along: number, across: number): XY => ({
  x: at.x + Math.sin(heading) * along + Math.cos(heading) * across,
  y: at.y + Math.cos(heading) * along - Math.sin(heading) * across,
});

/** Where each hit is aimed, before the weapon's scatter: the shape laid on `at` along `heading`. The cluster's and the
 * salvo's spread is seeded (`rng`); the stick, the strafe and the point are fixed. */
export function aimsOf(p: Pattern, at: XY, heading: number, rng: Rng): XY[] {
  switch (p.shape) {
    case 'stick': return Array.from({ length: p.count }, (_, k) => offset(at, heading, (k - (p.count - 1) / 2) * p.spacing, 0));
    case 'strafe': return Array.from({ length: p.count }, (_, k) => offset(at, heading, (k / Math.max(1, p.count - 1) - 0.5) * p.length, (rng.next() - 0.5) * p.width));
    case 'cluster': return Array.from({ length: p.count }, () => { const r = Math.sqrt(rng.next()), a = rng.next() * 2 * Math.PI; return offset(at, heading, (Math.cos(a) * r * p.length) / 2, (Math.sin(a) * r * p.width) / 2); });
    case 'salvo': return Array.from({ length: p.count }, () => { const r = p.radius * Math.sqrt(rng.next()), a = rng.next() * 2 * Math.PI; return { x: at.x + Math.sin(a) * r, y: at.y + Math.cos(a) * r }; });
    case 'point': return [{ ...at }];
  }
}

/** The pattern's outline for the overlay while ordering: the aims a seed-free preview shows (the cluster and the salvo
 * as their outline's points, the others as their aims). */
export function previewOf(p: Pattern, at: XY, heading: number): XY[] {
  const ring = (n: number, rx: number, ry: number) => Array.from({ length: n }, (_, k) => { const a = (k / n) * 2 * Math.PI; return offset(at, heading, Math.cos(a) * ry, Math.sin(a) * rx); });
  switch (p.shape) {
    case 'cluster': return ring(24, p.width / 2, p.length / 2);
    case 'salvo': return ring(24, p.radius, p.radius);
    case 'strafe': return [offset(at, heading, -p.length / 2, 0), offset(at, heading, p.length / 2, 0)];
    default: return aimsOf(p, at, heading, { next: () => 0.5, state: 0 } as Rng);
  }
}

/** Whether the drag's direction means anything to the pattern (a salvo's and a point's do not). */
export const isDirected = (p: Pattern): boolean => p.shape !== 'salvo' && p.shape !== 'point';
