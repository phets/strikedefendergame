/**
 * @module
 * The marks' presses (markLayer.ts): what shape, by its id, lies under a point of the screen or of the ground.
 */

import { KIND } from './markLayout';
import type { Pt, Shape } from './markTypes';

/** The topmost screen shape with an id within `slop` px of `px`, else the nearest ground one's within `slop` px. */
export function pickShape(shapes: readonly Shape[], px: Pt, ground: Pt | null, mpp: number, slop: number): string | null {
  for (let k = shapes.length - 1; k >= 0; k--) {
    const s = shapes[k]!;
    if (s.space === 1 && s.ink.id && distanceTo(s, px) <= slop) return s.ink.id;
  }
  if (!ground) return null;
  let best: string | null = null, bestD = slop * mpp;
  for (const s of shapes) if (s.space === 0 && s.ink.id) { const d = distanceTo(s, ground); if (d <= bestD) { bestD = d; best = s.ink.id; } }
  return best;
}

/** How far `q` is from shape `s`'s line or area (0 inside a filled one), in the shape's units. */
function distanceTo(s: Shape, q: Pt): number {
  const p = s.p, half = (s.ink.width ?? 0) / 2;
  if (s.kind === KIND.disc) return Math.max(0, Math.hypot(q.x - p[0]!, q.y - p[1]!) - p[2]!);
  if (s.kind === KIND.arc) return Math.max(0, Math.abs(Math.hypot(q.x - p[0]!, q.y - p[1]!) - p[2]!) - half);
  if (s.kind === KIND.rect) return Math.max(0, Math.abs(q.x - p[0]!) - p[2]!, Math.abs(q.y - p[1]!) - p[3]!);
  if (s.kind === KIND.glyph) return Math.max(0, p[0]! - q.x, q.x - p[2]!, p[1]! - q.y, q.y - p[3]!);
  if (s.kind === KIND.quad) return Math.max(0, quadDistance(p, q) - half);
  const [ax, ay, bx, by] = s.kind === KIND.triangle ? [p[0]!, p[1]!, (p[2]! + p[4]!) / 2, (p[3]! + p[5]!) / 2] : [p[0]!, p[1]!, p[2]!, p[3]!];
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((q.x - ax) * dx + (q.y - ay) * dy) / Math.max(1e-9, dx * dx + dy * dy)));
  return Math.max(0, Math.hypot(q.x - ax - t * dx, q.y - ay - t * dy) - half);
}

/** How far `q` is from the quadratic curve p (a, via, b), sampled at 33 points (the presses need no more). */
function quadDistance(p: readonly number[], q: Pt): number {
  let best = Infinity;
  for (let k = 0; k <= 32; k++) {
    const t = k / 32, a = (1 - t) ** 2, m = 2 * t * (1 - t), b = t * t;
    best = Math.min(best, Math.hypot(q.x - (a * p[0]! + m * p[2]! + b * p[4]!), q.y - (a * p[1]! + m * p[3]! + b * p[5]!)));
  }
  return best;
}
