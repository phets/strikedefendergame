/**
 * The moving front (a video game's rules; the build plan's G1, the skeleton): a front mission's ground is a strip from
 * our edge to the far edge, cut across into stretches. On each stretch our tanks stand in line abreast, the enemy's
 * line facing them a gap further on. Our tanks are the front's own list (`FrontState.ours`), so no rule that means
 * "the enemy" ever meets them; the enemy's line tanks are ordinary vehicles standing off the road
 * (src/rules/state.ts Vehicle `at`, `facing`, `stretch`), so bursts, rewards, marks and picks treat them as any other.
 * Here: the mission's figures (`FrontSpec`), the two lines at the start (`newFront`), each stretch's land along its
 * way (`landOf`), and the one view the picture reads (`frontViewOf`). The lines only stand for now: their fire and
 * their moves come with the next slices. No dice: the front never draws from the battle's rng. Pure.
 *
 * @module
 */
import type { XY } from './pattern';
import type { Route } from './road';
import type { Structure } from './buildings';
import type { Balance } from './spec';
import type { Battle, Vehicle } from './state';

/** A front mission's figures (its file's `front`, laid onto src/balance.json's shape as `Balance.front`): the strip's
 * axis from the middle of our edge to the middle of the far edge (m, the area's frame); how many stretches cut it
 * across and each one's width, m; our line at the start (its tanks' type, how many a stretch, how far along the axis,
 * m) and the enemy's (its type, how many a stretch, the gap between the two lines, m); and how far a standing tank
 * keeps from a road's middle and a house's wall, m. */
export interface FrontSpec {
  from: [number, number]; to: [number, number]; stretches: number; width: number;
  ours: { type: string; each: number; at: number };
  theirs: { type: string; each: number; gap: number };
  clear: number;
  /** Each stretch's land class along its middle, from our edge to the far edge, one every LAND_STEP_M (src/area/area.ts
   * LAND; null off the ground): read once from the area at the battle's start (landOf), never from the file. */
  land?: (number | null)[][];
}

/** One of our tanks at the front: where it stands (m, the area's frame) and its heading (rad, clockwise from north),
 * its hit points, when it can fire next (game time, s), its stretch (from 0, the left of the advance), whether it is
 * driving, and whether one of our own calls has hurt it. */
interface FrontTank { id: string; x: number; y: number; heading: number; hp: number; reloadAt: number; stretch: number; isMoving: boolean; hurtByOwn: boolean }

/** The front's state in a battle: how far along the axis our line stands on each stretch, m (the enemy's a gap
 * further), and our tanks. Plain data: a forecast's copy of the battle copies it whole. */
export interface FrontState { line: number[]; ours: FrontTank[] }

/** What the picture reads of the front: the outline of the ground we hold (from our edge to our line, stretch by
 * stretch), and for each stretch its line's two ends and middle, the point a gap ahead of the middle (where the enemy
 * stands), and which way it flows (1 forward, 0 standing, -1 back). */
interface FrontView { held: XY[]; stretches: { a: XY; b: XY; mid: XY; ahead: XY; flow: 1 | 0 | -1 }[] }

/** How far apart along a stretch its land is read, m. */
export const LAND_STEP_M = 50;

/** How far from its slot a tank may be put to stand clear, m, and the step of the search, m. */
const NUDGE_MAX_M = 120, NUDGE_STEP_M = 6;

/** The strip's frame: its length, m, the unit vector along its axis and the one across it (to the right of the
 * advance), the heading of the advance (rad, clockwise from north), and its whole width, m. */
function frameOf(f: FrontSpec) {
  const dx = f.to[0] - f.from[0], dy = f.to[1] - f.from[1], length = Math.hypot(dx, dy) || 1, ux = dx / length, uy = dy / length;
  return { length, ux, uy, rx: uy, ry: -ux, heading: Math.atan2(ux, uy), width: f.stretches * f.width };
}

/** The point `depth` m along the strip's axis and `across` m to the right of it. */
function pointOf(f: FrontSpec, depth: number, across: number): XY {
  const q = frameOf(f);
  return { x: f.from[0] + q.ux * depth + q.rx * across, y: f.from[1] + q.uy * depth + q.ry * across };
}

/** How far across the axis stretch `k`'s left end is, m (stretch 0 is the left of the advance). */
const leftOf = (f: FrontSpec, k: number): number => (k - f.stretches / 2) * f.width;

/** Each stretch's land class along its middle from our edge to the far edge, one every LAND_STEP_M, as `classAt`
 * gives it (the area's, src/area/area.ts): what a front mission's balance keeps as `front.land`. */
export function landOf(f: FrontSpec, classAt: (x: number, y: number) => number | null): (number | null)[][] {
  const steps = Math.floor(frameOf(f).length / LAND_STEP_M) + 1;
  return Array.from({ length: f.stretches }, (_, k) => Array.from({ length: steps }, (_, n) => { const p = pointOf(f, n * LAND_STEP_M, leftOf(f, k) + f.width / 2); return classAt(p.x, p.y); }));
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

/** What a standing tank keeps clear of: the battle's roads and buildings, the tanks placed before it, the room it
 * keeps (`clear`, m, from a road's middle and a house's wall) and a body's radius, m. */
interface Room { routes: readonly Route[]; structures: readonly Structure[]; placed: XY[]; clear: number; body: number }

/** Whether a tank may stand at `p`: off every road, clear of every house, and not into a tank already placed. */
function isClear(room: Room, p: XY): boolean {
  for (const q of room.placed) if (Math.hypot(q.x - p.x, q.y - p.y) < 3 * room.body) return false;
  for (const st of room.structures) if (Math.hypot(st.x - p.x, st.y - p.y) < st.reach + room.clear) return false;
  return roadGap(room.routes, p) >= room.clear + room.body;
}

/** Where the tank of slot `p` stands: its slot, or the nearest clear point to it (searched ring by ring, along the
 * line first, a fixed order: the same ground gives the same places); its slot when nothing within NUDGE_MAX_M is
 * clear. The place is kept as taken. */
function standAt(room: Room, f: FrontSpec, p: XY): XY {
  const q = frameOf(f);
  let at = p;
  search: for (let r = 0; r <= NUDGE_MAX_M; r += NUDGE_STEP_M) for (let k = 0; k < (r ? 16 : 1); k++) {
    // (Along the line to the right, then round by sixteenths.)
    const turn = (k * Math.PI) / 8, c = Math.cos(turn) * r, s = Math.sin(turn) * r, to = { x: p.x + q.rx * c + q.ux * s, y: p.y + q.ry * c + q.uy * s };
    if (isClear(room, to)) { at = to; break search; }
  }
  room.placed.push(at);
  return at;
}

/** The two lines of table `b`'s front at a battle's start, on its `routes`: our tanks in the front's state, and the
 * enemy's as vehicles for the battle's list (standing `at` their places, facing ours, of no wave, their road the first
 * route's end so no column queues behind them). Each stretch's tanks stand in line abreast across it, each moved
 * off the roads and the houses to the nearest clear ground. */
export function newFront(b: Balance, routes: readonly Route[]): { front: FrontState; theirs: Vehicle[] } {
  const f = b.front!, q = frameOf(f), room: Room = { routes, structures: b.structures ?? [], placed: [], clear: f.clear, body: b.column.body };
  const front: FrontState = { line: Array.from({ length: f.stretches }, () => f.ours.at), ours: [] }, theirs: Vehicle[] = [];
  const along = routes[0]?.length ?? 0, back = q.heading + Math.PI;
  for (let k = 0; k < f.stretches; k++) {
    for (let j = 0; j < f.ours.each; j++) {
      const p = standAt(room, f, pointOf(f, f.ours.at, leftOf(f, k) + ((j + 0.5) * f.width) / f.ours.each));
      front.ours.push({ id: `o${k}-${j}`, x: p.x, y: p.y, heading: q.heading, hp: b.types[f.ours.type]?.hp ?? 100, reloadAt: 0, stretch: k, isMoving: false, hurtByOwn: false });
    }
    for (let j = 0; j < f.theirs.each; j++) {
      const p = standAt(room, f, pointOf(f, f.ours.at + f.theirs.gap, leftOf(f, k) + ((j + 0.5) * f.width) / f.theirs.each));
      theirs.push({ id: `f${k}-${j}`, type: f.theirs.type, route: 0, slot: j, along, hp: b.types[f.theirs.type]?.hp ?? 100, reloadAt: 0, wave: -1, at: p, facing: back, stretch: k });
    }
  }
  return { front, theirs };
}

/** The front as the picture reads it, or null in a battle without one. */
export function frontViewOf(s: Battle): FrontView | null {
  const f = s.cfg.front, state = s.front;
  if (!f || !state) return null;
  const q = frameOf(f), held: XY[] = [pointOf(f, 0, -q.width / 2)];
  const stretches = state.line.map((depth, k) => {
    const left = leftOf(f, k), a = pointOf(f, depth, left), b = pointOf(f, depth, left + f.width);
    held.push(a, b);
    return { a, b, mid: pointOf(f, depth, left + f.width / 2), ahead: pointOf(f, depth + f.theirs.gap, left + f.width / 2), flow: 0 as const };
  });
  held.push(pointOf(f, 0, q.width / 2));
  return { held, stretches };
}
