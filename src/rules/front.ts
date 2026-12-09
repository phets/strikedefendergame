/**
 * The moving front (a video game's rules; the build plan's G1, the skeleton): a front mission's ground is a strip from
 * our edge to the far edge, cut across into stretches. On each stretch our tanks stand in line abreast, the enemy's
 * line facing them a gap further on. Our tanks are the front's own list (`FrontState.ours`), so no rule that means
 * "the enemy" ever meets them; the enemy's line tanks are ordinary vehicles standing off the road
 * (src/rules/state.ts Vehicle `at`, `facing`, `stretch`), so bursts, rewards, marks and picks treat them as any other.
 * Here: the mission's figures (`FrontSpec`), the two lines at the start (`newFront`), each stretch's land along its
 * way (`landOf`), the front's step (`stepFront`) and the one view the picture reads (`frontViewOf`).
 *
 * - **The fight** (G2): every tank fires at the nearest enemy in its reach, at its own reload; a shot takes its whole
 *   damage from a tank that drives and a share from one that stands (`fire.standing`). A step's shots are all found
 *   before any lands, so two equal tanks that fire together knock each other out together: one for one. The enemy's
 *   column tanks on the road fire and are fired at alike. A knocked-out tank stays where it fell.
 * - **The move** (G3): a stretch goes forward while we have more tanks on it than the enemy, back while fewer, and
 *   stands while equal, `move.step` m/s a tank of difference, `move.max` at most, slowed under forest; with no enemy
 *   tank on it, forward at the most, with none of ours, back at the most; with nobody on it, it is drawn level with
 *   its neighbours. The tanks follow their line abreast; the enemy's stand a gap beyond it, so the beaten side falls
 *   back. The mission is won when every stretch is at the far edge (`isFrontWon`); the enemy's tanks on a stretch
 *   pushed back onto our edge wear the position's hold as if inside it (`frontInside`).
 *
 * No dice: the front never draws from the battle's rng. Pure.
 *
 * @module
 */
import { STEP } from './clock';
import type { XY } from './pattern';
import type { Route } from './road';
import type { Structure } from './buildings';
import type { Balance } from './spec';
import type { Battle, Vehicle } from './state';
import { LAND } from '../area/area';

/** A front mission's figures (its file's `front`, laid onto src/balance.json's shape as `Balance.front`): the strip's
 * axis from the middle of our edge to the middle of the far edge (m, the area's frame); how many stretches cut it
 * across and each one's width, m; our line at the start (its tanks' type, how many a stretch, how far along the axis,
 * m) and the enemy's (its type, how many a stretch, the gap between the two lines, m); how far a standing tank
 * keeps from a road's middle and a house's wall, m; a tank's fire at the line (its reach, m, its damage a shot, the
 * time between shots, s, and the share of a shot a standing tank takes); a stretch's speed (m/s for each tank of
 * difference, the most, m/s, and the share of it kept under forest); and how near the far edge, m, every stretch
 * must be for the mission to be won. */
export interface FrontSpec {
  from: [number, number]; to: [number, number]; stretches: number; width: number;
  ours: { type: string; each: number; at: number };
  theirs: { type: string; each: number; gap: number };
  clear: number;
  fire: { range: number; damage: number; reload: number; standing: number };
  move: { step: number; max: number; forest: number };
  won: number;
  /** Each stretch's land class along its middle, from our edge to the far edge, one every LAND_STEP_M (src/area/area.ts
   * LAND; null off the ground): read once from the area at the battle's start (landOf), never from the file. */
  land?: (number | null)[][];
}

/** One of our tanks at the front: where it stands (m, the area's frame) and its heading (rad, clockwise from north),
 * its hit points, when it can fire next (game time, s), its stretch (from 0, the left of the advance), whether it is
 * driving, whether one of our own calls has hurt it, and the bearing of its last shot (rad, clockwise from north:
 * its turret's, for the picture). */
interface FrontTank { id: string; x: number; y: number; heading: number; hp: number; reloadAt: number; stretch: number; isMoving: boolean; hurtByOwn: boolean; aim?: number }

/** The front's state in a battle: how far along the axis our line stands on each stretch, m (the enemy's a gap
 * further), which way each stretch went this step (1 forward, 0 standing, -1 back), and our tanks. Plain data: a
 * forecast's copy of the battle copies it whole. */
export interface FrontState { line: number[]; flow: (1 | 0 | -1)[]; ours: FrontTank[] }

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
function frameOf(f: FrontSpec): Frame {
  let q = FRAMES.get(f);
  if (!q) FRAMES.set(f, (q = frameMade(f)));
  return q;
}

/** The strip's frame (frameOf). */
interface Frame { length: number; ux: number; uy: number; rx: number; ry: number; heading: number; width: number }

/** Each front's frame, made once (the step asks for it for every tank). */
const FRAMES = new WeakMap<FrontSpec, Frame>();

/** The frame of strip `f`, worked out. */
function frameMade(f: FrontSpec): Frame {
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
  const front: FrontState = { line: Array.from({ length: f.stretches }, () => f.ours.at), flow: Array.from({ length: f.stretches }, () => 0 as const), ours: [] }, theirs: Vehicle[] = [];
  const along = routes[0]?.length ?? 0, back = q.heading + Math.PI;
  for (let k = 0; k < f.stretches; k++) {
    for (let j = 0; j < f.ours.each; j++) {
      const p = standAt(room, f, pointOf(f, f.ours.at, leftOf(f, k) + ((j + 0.5) * f.width) / f.ours.each));
      front.ours.push({ id: `o${k}-${j}`, x: p.x, y: p.y, heading: q.heading, hp: b.types[f.ours.type]?.hp ?? 100, reloadAt: firstShot(f, k, j, f.ours.each), stretch: k, isMoving: false, hurtByOwn: false });
    }
    for (let j = 0; j < f.theirs.each; j++) {
      const p = standAt(room, f, pointOf(f, f.ours.at + f.theirs.gap, leftOf(f, k) + ((j + 0.5) * f.width) / f.theirs.each));
      theirs.push({ id: `f${k}-${j}`, type: f.theirs.type, route: 0, slot: j, along, hp: b.types[f.theirs.type]?.hp ?? 100, reloadAt: firstShot(f, k, j, f.theirs.each), wave: -1, at: p, facing: back, stretch: k });
    }
  }
  return { front, theirs };
}

/** When the tank of slot `j` (of `each`) on stretch `k` first fires, s: the slots of a stretch one after the other
 * over a reload, the stretches a little apart, the same on both sides (so equal tanks trade shot for shot). */
const firstShot = (f: FrontSpec, k: number, j: number, each: number): number => (j / each) * f.fire.reload + 0.11 * k;

/** How long a line's shot is kept for the picture, s (as our units': src/rules/ground.ts). */
const SHOT_S = 8;
/** How much faster than its line's most a tank drives to keep up with it. */
const CATCH_UP = 1.25;
/** How long a tank with nothing in its reach waits before it looks again, s. */
const LOOK_S = 0.5;
/** How near our edge, m, a stretch counts as pushed back onto it. */
const EDGE_M = 0.5;

/** The step's counts of tanks still running on each stretch, ours and the enemy's (kept between steps: no list is
 * made in a step). */
const OURS: number[] = [], THEIRS: number[] = [];

/** A shot found this step, landed once every shot is found: on one of ours or one of theirs, its damage, who fired. */
interface Hit { ours?: FrontTank; theirs?: Vehicle; damage: number; by: string }

/** One step of the front in battle `s` (nothing in a battle without one): its stretches move by their counts and
 * the tanks follow, then both lines fire; `knockOut` is called for an enemy vehicle knocked out (the battle counts
 * and pays it), with our tank's id. */
export function stepFront(s: Battle, b: Balance, knockOut: (v: Vehicle, by: string) => void): void {
  const f = b.front, front = s.front;
  if (!f || !front) return;
  moveFront(s, f, front);
  fireFront(s, b, f, front, knockOut);
}

/** The stretches' moves this step by their counts (the module's note), and every running tank driven toward its
 * line: ours onto it, the enemy's a gap beyond it (the far edge at most). */
function moveFront(s: Battle, f: FrontSpec, front: FrontState): void {
  const q = frameOf(f), n = f.stretches, top = q.length - f.won, most = f.move.max;
  for (let k = 0; k < n; k++) { OURS[k] = 0; THEIRS[k] = 0; }
  for (const t of front.ours) if (t.hp > 0) OURS[t.stretch]!++;
  for (const v of s.vehicles) if (v.hp > 0 && v.stretch !== undefined) THEIRS[v.stretch]!++;
  for (let k = 0; k < n; k++) {
    const ours = OURS[k]!, theirs = THEIRS[k]!, was = front.line[k]!;
    let speed: number;
    if (!ours && !theirs) {
      // Nobody's: drawn level with its neighbours.
      const left = k > 0 ? front.line[k - 1]! : front.line[k + 1] ?? was, right = k < n - 1 ? front.line[k + 1]! : left;
      speed = Math.max(-most, Math.min(most, ((left + right) / 2 - was) / STEP));
    } else if (!theirs) speed = most;
    else if (!ours) speed = -most;
    else speed = Math.max(-most, Math.min(most, (ours - theirs) * f.move.step));
    const land = f.land?.[k]?.[Math.floor(was / LAND_STEP_M)], next = Math.max(0, Math.min(top, was + speed * (land === LAND.forest ? f.move.forest : 1) * STEP));
    front.flow[k] = next > was + 1e-9 ? 1 : next < was - 1e-9 ? -1 : 0;
    front.line[k] = next;
  }
  const reach = most * CATCH_UP * STEP;
  for (const t of front.ours) if (t.hp > 0) t.isMoving = driveTo(q, f, t, front.line[t.stretch]!, reach);
  for (const v of s.vehicles) if (v.hp > 0 && v.stretch !== undefined && v.at) v.isMoving = driveTo(q, f, v.at, Math.min(q.length, front.line[v.stretch]! + f.theirs.gap), reach);
}

/** Drives the tank at `p` (moved in place) along the strip's axis toward `depth` m along it, `reach` m at most;
 * whether it drove. */
function driveTo(q: Frame, f: FrontSpec, p: XY, depth: number, reach: number): boolean {
  const d = depth - ((p.x - f.from[0]) * q.ux + (p.y - f.from[1]) * q.uy);
  if (Math.abs(d) < 0.01) return false;
  const go = Math.max(-reach, Math.min(reach, d));
  p.x += q.ux * go;
  p.y += q.uy * go;
  return true;
}

/** Where enemy vehicle `v` is, for the front's fire: its place where it stands, else along its road. */
function placeOf(s: Battle, v: Vehicle): XY {
  if (v.at) return v.at;
  const r = s.routes[v.route]!, along = Math.min(r.length, v.along);
  let i = 1;
  while (i < r.cum.length - 1 && r.cum[i]! < along) i++;
  const a = r.pts[i - 1]!, c = r.pts[i]!, t = (along - r.cum[i - 1]!) / Math.max(1e-9, r.cum[i]! - r.cum[i - 1]!);
  PLACE.x = a[0] + (c[0] - a[0]) * t;
  PLACE.y = a[1] + (c[1] - a[1]) * t;
  return PLACE;
}

/** placeOf's answer for a vehicle on its road (one object, read at once: no point is made a vehicle a step). */
const PLACE: XY = { x: 0, y: 0 };

/** Both lines' fire this step: each of our running tanks whose reload is over at the nearest running enemy vehicle
 * in its reach, each running enemy vehicle that fires on the ground at the nearest of our tanks in its; every shot
 * found before any lands. A shot is kept for the picture with its two ends as they were when it was fired. */
function fireFront(s: Battle, b: Balance, f: FrontSpec, front: FrontState, knockOut: (v: Vehicle, by: string) => void): void {
  if (s.unitShots.length && s.time - s.unitShots[0]!.t >= SHOT_S) s.unitShots = s.unitShots.filter(q => s.time - q.t < SHOT_S);
  const { range, damage, reload, standing } = f.fire;
  let hits: Hit[] | null = null;
  for (const t of front.ours) {
    if (t.hp <= 0 || s.time < t.reloadAt) continue;
    let target: Vehicle | null = null, best = range, tx = 0, ty = 0;
    for (const v of s.vehicles) {
      if (v.hp <= 0 || v.along < 0) continue;
      const p = placeOf(s, v), d = Math.hypot(p.x - t.x, p.y - t.y);
      if (d <= best) { target = v; best = d; tx = p.x; ty = p.y; }
    }
    if (!target) { t.reloadAt = s.time + LOOK_S; continue; }
    t.reloadAt = s.time + reload;
    t.aim = Math.atan2(tx - t.x, ty - t.y);
    const isStanding = target.at ? !target.isMoving : !!target.isHalted;
    (hits ??= []).push({ theirs: target, damage: damage * (isStanding ? standing : 1), by: t.id });
    s.unitShots.push({ unit: t.id, target: target.id, t: s.time, side: 'ours', from: { x: t.x, y: t.y }, to: { x: tx, y: ty } });
  }
  for (const v of s.vehicles) {
    if (v.hp <= 0 || v.along < 0 || s.time < v.reloadAt || !b.types[v.type]?.ground) continue;
    const p = placeOf(s, v), px = p.x, py = p.y;
    let target: FrontTank | null = null, best = range;
    for (const t of front.ours) {
      if (t.hp <= 0) continue;
      const d = Math.hypot(t.x - px, t.y - py);
      if (d <= best) { target = t; best = d; }
    }
    if (!target) { if (v.stretch !== undefined) v.reloadAt = s.time + LOOK_S; continue; }
    v.reloadAt = s.time + reload;
    v.aim = Math.atan2(target.x - px, target.y - py);
    (hits ??= []).push({ ours: target, damage: damage * (target.isMoving ? 1 : standing), by: v.id });
    s.unitShots.push({ unit: v.id, target: target.id, t: s.time, side: 'theirs', from: { x: px, y: py }, to: { x: target.x, y: target.y } });
  }
  if (!hits) return;
  for (const h of hits) {
    if (h.ours) { h.ours.hp = Math.max(0, h.ours.hp - h.damage); if (h.ours.hp <= 0) h.ours.isMoving = false; }
    const v = h.theirs;
    if (!v || v.hp <= 0) continue;
    v.hp -= h.damage;
    if (v.hp <= 0) { v.hp = 0; v.isMoving = false; knockOut(v, h.by); }
  }
}

/** Our tanks an area hurts (our calls hurt our own: src/rules/step.ts applyBurst): each running tank whose body
 * (radius `body`) the area of radius `radius` at `p` touches loses all of `damage`, and is marked as hurt by
 * our own call (the clean-hands star). */
export function hurtOurs(s: Battle, p: XY, radius: number, damage: number, body: number): void {
  if (!s.front) return;
  for (const t of s.front.ours) {
    if (t.hp <= 0 || Math.max(0, Math.hypot(t.x - p.x, t.y - p.y) - body) >= radius) continue;
    t.hp = Math.max(0, t.hp - damage);
    t.hurtByOwn = true;
    if (t.hp <= 0) t.isMoving = false;
  }
}

/** The enemy's line tanks that wear the position's hold: those running on a stretch pushed back onto our edge. */
export function frontInside(s: Battle): number {
  const front = s.front;
  if (!front) return 0;
  let n = 0;
  for (const v of s.vehicles) if (v.hp > 0 && v.stretch !== undefined && front.line[v.stretch]! <= EDGE_M) n++;
  return n;
}

/** Whether the front mission is won: all the ground is ours, every stretch at the far edge (within the front's
 * `won` m of it). False in a battle without a front. */
export function isFrontWon(s: Battle): boolean {
  const f = s.cfg.front, front = s.front;
  if (!f || !front) return false;
  const top = frameOf(f).length - f.won - 1e-6;
  return front.line.every(d => d >= top);
}

/** The front as the picture reads it, or null in a battle without one. */
export function frontViewOf(s: Battle): FrontView | null {
  const f = s.cfg.front, state = s.front;
  if (!f || !state) return null;
  const q = frameOf(f), held: XY[] = [pointOf(f, 0, -q.width / 2)];
  const stretches = state.line.map((depth, k) => {
    const left = leftOf(f, k), a = pointOf(f, depth, left), b = pointOf(f, depth, left + f.width);
    held.push(a, b);
    return { a, b, mid: pointOf(f, depth, left + f.width / 2), ahead: pointOf(f, depth + f.theirs.gap, left + f.width / 2), flow: state.flow[k] ?? 0 };
  });
  held.push(pointOf(f, 0, q.width / 2));
  return { held, stretches };
}
