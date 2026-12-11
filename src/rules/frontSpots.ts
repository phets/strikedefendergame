/**
 * Where a tank of the moving front stands (a video game's rules; src/rules/front.ts, "Where a tank stands"): a crew
 * picks its own place near its line. Of the places it weighs (a lattice over a window of its stretch, shifted a
 * little for each tank so no two weigh the same ones), it takes the best by its ground (src/rules/frontGround.ts: a
 * wood's edge, beside a house, not the open field when cover is near), by its own taste (no two crews agree), by the
 * room it leaves its neighbours, by keeping its lane and by a short drive; never in water, a marsh or a house (in a
 * street between houses: the middle of the street's cell, clear of the walls on either side), never
 * on a road of the battle, never nearer another tank's place than `spots.apart`, never across the area's river from
 * its line. Pure; no dice.
 *
 * @module
 */
import type { XY } from './pattern';
import type { Route } from './road';
import type { Structure } from './buildings';
import type { Balance } from './spec';
import { frameOf, pointOf, type FrontSpec } from './frontFrame';
import { canStand, cellAt, groundMade, noise, type FrontGround } from './frontGround';
import { bankOf } from './frontRiver';

/** What a crew asks for: its tank's key (src/rules/frontGround.ts keyOf) and where it is now (m, the area's frame);
 * the window it looks in, m along the strip (`lo` to `hi`) and across it (`left` to `right`); and the lane it would
 * keep, m across the strip; and the bank of the area's river its place must be on (src/rules/frontRiver.ts bankOf;
 * 0 or absent: either). */
export interface Ask { key: number; from: XY; lo: number; hi: number; left: number; right: number; lane: number; bank?: 1 | 0 | -1 }

/** What the places are chosen on: the front, its ground, the battle's roads, and the room a tank keeps from a road's
 * middle, m. */
export interface SpotGround { f: FrontSpec; g: FrontGround; routes: readonly Route[]; room: number }

/** The places already taken near a crew that asks (TAKEN's first `TAKEN.n`: m along the strip, m across it). Filled
 * by the asker (`takePlace`) before `findSpots`. */
const TAKEN = { n: 0, depth: [] as number[], across: [] as number[] };

/** The best places found by `findSpots`, the best first (`n` of them, three at most): m along the strip, m across. */
export const FOUND = { n: 0, depth: [0, 0, 0], across: [0, 0, 0], score: [0, 0, 0] };

/** Each front's ground when the battle's start gave it none (a table laid by hand, without an area): open ground with
 * the table's buildings, made once. */
const FLAT = new WeakMap<FrontSpec, FrontGround>();

/** The ground of front `f` of table `b`: the one made at the battle's start, or open ground with the table's buildings. */
function groundOf(b: { structures?: readonly Structure[] }, f: FrontSpec): FrontGround {
  if (f.ground) return f.ground;
  let g = FLAT.get(f);
  if (!g) FLAT.set(f, (g = groundMade(f, b.structures ?? [])));
  return g;
}

/** What `findSpots` and the tanks' ways are worked out on, for front `f` of table `b` on the battle's `routes`. */
export const spotGroundOf = (b: Pick<Balance, 'structures' | 'column'>, f: FrontSpec, routes: readonly Route[]): SpotGround => ({ f, g: groundOf(b, f), routes, room: f.clear + b.column.body });

/** No place is taken yet (before the asker's `takePlace` calls). */
export function clearTaken(): void { TAKEN.n = 0; }

/** The place `depth` m along the strip and `across` m across it is taken by another tank. */
export function takePlace(depth: number, across: number): void {
  TAKEN.depth[TAKEN.n] = depth;
  TAKEN.across[TAKEN.n++] = across;
}

/** How far the place (depth, across) is from the nearest taken one, m (Infinity with none). */
function roomAt(depth: number, across: number): number {
  let least = Infinity;
  for (let k = 0; k < TAKEN.n; k++) least = Math.min(least, Math.hypot(TAKEN.depth[k]! - depth, TAKEN.across[k]! - across));
  return least;
}

/** How far point `p` is from the nearest of the routes' roads, m. */
function roadGap(routes: readonly Route[], p: XY): number {
  let best = Infinity;
  for (const r of routes) for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1]!, b = r.pts[i]!, dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(a[0] + dx * t - p.x, a[1] + dy * t - p.y));
  }
  return best;
}

/** The place (depth, across) put into FOUND where its `score` ranks it (the best three are kept). */
function keepFound(depth: number, across: number, score: number): void {
  let at = Math.min(FOUND.n, 2);
  if (FOUND.n === 3 && score <= FOUND.score[2]!) return;
  while (at > 0 && FOUND.score[at - 1]! < score) { FOUND.depth[at] = FOUND.depth[at - 1]!; FOUND.across[at] = FOUND.across[at - 1]!; FOUND.score[at] = FOUND.score[at - 1]!; at--; }
  FOUND.depth[at] = depth; FOUND.across[at] = across; FOUND.score[at] = score;
  FOUND.n = Math.min(3, FOUND.n + 1);
}

/** The best places for the crew that asks `ask` on `on` (the module's note), written into FOUND, the best first; how
 * many (0: no place in its window is free; with every place nearer a neighbour than `spots.apart`, it settles for
 * half that room before it gives up). */
export function findSpots(on: SpotGround, ask: Ask): number {
  for (let apart = on.f.spots.apart; ; apart /= 2) {
    weighSpots(on, ask, apart);
    if (FOUND.n || apart < on.f.spots.apart) return FOUND.n;
  }
}

/** findSpots with the least room `apart` m from a taken place. */
function weighSpots(on: SpotGround, ask: Ask, apart: number): void {
  const { f, g } = on, r = f.spots, q = frameOf(f), step = r.step;
  const fromDepth = (ask.from.x - f.from[0]) * q.ux + (ask.from.y - f.from[1]) * q.uy, fromAcross = (ask.from.x - f.from[0]) * q.rx + (ask.from.y - f.from[1]) * q.ry;
  FOUND.n = 0;
  // (Each tank's lattice is shifted by its own part of a step.)
  for (let d = ask.lo + noise(ask.key, 1, 2) * step; d <= ask.hi; d += step) for (let a = ask.left + noise(ask.key, 3, 4) * step; a <= ask.right; a += step) {
    if (!canStand(g, d, a)) continue;
    // (In a street between houses the place is the street's own cell's middle, clear of the walls on either side.)
    const cell = cellAt(g, d, a), isStreet = !!g.streets?.[cell], depth = isStreet ? g.d0 + (Math.floor(cell / g.na) + 0.5) * g.cell : d, across = isStreet ? g.a0 + ((cell % g.na) + 0.5) * g.cell : a;
    const room = roomAt(depth, across);
    if (room < apart) continue;
    const taste = noise(ask.key, Math.round(depth / step), Math.round(across / step));
    const score = g.worth[cellAt(g, depth, across)]! + r.taste * taste + (r.spread * Math.min(room, 2 * r.apart)) / (2 * r.apart) - (r.pull * Math.abs(across - ask.lane)) / r.shift - (r.far * Math.hypot(depth - fromDepth, across - fromAcross)) / 100;
    if (FOUND.n === 3 && score <= FOUND.score[2]!) continue;
    const p = pointOf(f, depth, across);
    if ((on.routes.length && roadGap(on.routes, p) < on.room) || (ask.bank && g.rivers && bankOf(g.rivers, p.x, p.y) !== ask.bank)) continue;
    keepFound(depth, across, score);
  }
}
