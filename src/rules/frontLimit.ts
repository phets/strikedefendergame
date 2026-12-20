/**
 * The moving front's limit of advance (a video game's rules; src/rules/front.ts; the owner, 2026-12-20, drawing on an
 * ULSTER battle: "Blue units must not advance beyond the red border", and of that line: "the red line is for your
 * corrections to the logic, not for symbology"): a front mission may name the ground our side never enters
 * (`front.limit`, the outline of the ground beyond the line, m, the area's frame). It is a rule only, with no mark of
 * its own on the map: what the player sees is our tanks stopping short of it (their zones' edge, the road posts of
 * the push, src/rules/frontPush.ts).
 *
 * - **No tank of ours stands or drives there:** the cells of the front's ground whose middle lies beyond (`limitCells`)
 *   are as a house to our tanks' ways (src/rules/frontGround.ts wayOn) and no place of ours is taken in them
 *   (src/rules/frontSpots.ts); the enemy's are not bound by it.
 * - **No line of ours stands past it:** a stretch's line goes no further along the strip than where its middle first
 *   enters the ground beyond (`limitsOf`); that is its far edge (src/rules/frontRiver.ts topOf), so a stretch stopped by
 *   the limit counts as at its far edge for the win and for the arrivals, as one stopped on the river's bank.
 * - **No platoon of ours drives its road into it:** a tank on our road leaves the road before the road enters the
 *   ground beyond (src/rules/frontArrive.ts joinFront).
 *
 * Pure; no dice.
 *
 * @module
 */
import { pointOf, type FrontPlan } from './frontFrame';

/** A point, m (the area's frame). */
type Point = readonly [number, number];

/** How far apart along a stretch's middle the limit is looked for, m. */
const STEP_M = 5;

/** Whether the point (x, y) lies inside the closed outline `outline` (m; the straight lines between its points), by
 * the even-odd count of its sides crossed. False with fewer than three points. */
export function isInside(outline: readonly Point[], x: number, y: number): boolean {
  if (outline.length < 3) return false;
  let isIn = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [xi, yi] = outline[i]!, [xj, yj] = outline[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) isIn = !isIn;
  }
  return isIn;
}

/** Whether the point (x, y) lies beyond the limit `limit` (the outline of the ground beyond, m): inside it. False with
 * no limit. */
export const isBeyond = (limit: readonly Point[] | undefined, x: number, y: number): boolean => !!limit && isInside(limit, x, y);

/** How far along the strip each stretch's line may go before its middle enters the ground beyond front `f`'s limit, m
 * (Infinity: the limit never crosses it), read every STEP_M from our edge to the strip's far end; undefined on a front
 * without a limit. */
export function limitsOf(f: FrontPlan): number[] | undefined {
  if (!f.limit) return undefined;
  const length = Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1]);
  return Array.from({ length: f.stretches }, (_, k) => {
    const mid = (k - f.stretches / 2 + 0.5) * f.width;
    for (let d = 0; d <= length; d += STEP_M) { const p = pointOf(f, d, mid); if (isBeyond(f.limit, p.x, p.y)) return Math.max(0, d - STEP_M); }
    return Infinity;
  });
}

/** The cells of a front's ground `g` (src/rules/frontGround.ts) whose middle lies beyond front `f`'s limit (1): our
 * tanks never stand on them nor drive over them. Undefined on a front without a limit. */
export function limitCells(f: FrontPlan, g: { d0: number; a0: number; cell: number; nd: number; na: number }): Uint8Array | undefined {
  if (!f.limit) return undefined;
  const out = new Uint8Array(g.nd * g.na);
  for (let i = 0; i < g.nd; i++) for (let j = 0; j < g.na; j++) {
    const p = pointOf(f, g.d0 + (i + 0.5) * g.cell, g.a0 + (j + 0.5) * g.cell);
    if (isBeyond(f.limit, p.x, p.y)) out[i * g.na + j] = 1;
  }
  return out;
}
