/**
 * The moving front (a video game's rules; the build plan's G1 to G5): a front mission's ground is a strip from our
 * edge to the far edge, cut across into stretches. On each stretch our tanks stand in line abreast, the enemy's line
 * facing them a gap further on. Our tanks are the front's own list (`FrontState.ours`), so no rule that means "the
 * enemy" ever meets them; the enemy's line tanks are ordinary vehicles standing off the road (src/rules/state.ts
 * Vehicle `at`, `facing`, `stretch`), so bursts, rewards, marks and picks treat them as any other.
 *
 * - **The fight:** a tank fires at the most hurt enemy in its reach on its own stretch (the first of equals in the
 *   battle's list: a stretch's tanks fire together at one), or, its own stretch empty of them, on the next stretch
 *   that has some; at its own reload. A shot takes its whole damage from a tank that
 *   drives and a share from one that stands (`fire.standing`), and the table's side share into a side or a rear
 *   (src/rules/armour.ts). The tanks' first shots are set by their places (`firstShot`), so of two equal tanks one
 *   fires half a reload before the other and wins by a shot; which, changes from pair to pair. A step's shots are all
 *   found before any lands. A knocked-out tank stays where it fell.
 * - **The move:** a stretch goes forward while we have more tanks on it than the enemy, back while fewer, and
 *   stands while equal, `move.step` m/s a tank of difference, `move.max` at most, slowed under forest; with no enemy
 *   tank on it, forward at the most, with none of ours, back at the most; with nobody on it, it is drawn level with
 *   its neighbours. A tank counts once it is near its place in the line. The tanks follow their line; the enemy's
 *   stand a gap beyond it, so the beaten side falls back.
 * - **The arrivals:** the enemy's columns come by their road, choose the stretch where their side is pushed back
 *   furthest (`join.choose` m short of their line; of equals, the one with the fewest of their tanks, then the
 *   lower), leave the road `join.leave` m short of it and drive to a free place in its line. Our platoons come the
 *   same road the other way, on the mission's schedule, and join the stretch where we are pushed back furthest. On
 *   the road they do not fire and are not fired at by the line; our calls hurt them as anything.
 * - **The end:** won when every stretch is at the far edge (`isFrontWon`); the enemy's tanks on a stretch pushed
 *   back onto our edge wear the position's hold as if inside it (`frontInside`).
 *
 * No dice: the front never draws from the battle's rng; every tie has its order. Pure.
 *
 * @module
 */
import { STEP } from './clock';
import type { XY } from './pattern';
import { placeAlong, type Route } from './road';
import type { Structure } from './buildings';
import { hitSideOf } from './armour';
import type { Balance } from './spec';
import type { Battle, Vehicle } from './state';
import { LAND } from '../area/area';

/** The front's rules' numbers (src/balance.json `frontRules`; a mission's `front` may set its own): how far a
 * standing tank keeps from a road's middle and a house's wall at the start, m; a tank's fire at the line (its reach,
 * m, its damage a shot, the time between shots, s, and the share of a shot a standing tank takes); a stretch's speed
 * (m/s for each tank of difference, the most, m/s, the share of it kept under forest) and a tank's own off the road
 * on its way to its line, m/s; where an arriving column chooses its stretch and where it leaves its road, m short of
 * its line; and how near the far edge, m, every stretch must be for the mission to be won. */
export interface FrontRules {
  clear: number;
  fire: { range: number; damage: number; reload: number; standing: number };
  move: { step: number; max: number; forest: number; join: number };
  join: { choose: number; leave: number };
  won: number;
}

/** A front mission's own figures (its file's `front`): the strip's axis from the middle of our edge to the middle of
 * the far edge (m, the area's frame); how many stretches cut it across and each one's width, m; our line at the start
 * (its tanks' type, how many a stretch, how far along the axis, m) and our platoons' schedule (the first at `first`
 * s, then one every `every` s, of `tanks` tanks; none when absent); and the enemy's line (its type, how many a
 * stretch, the gap between the two lines, m). */
export interface FrontPlan {
  from: [number, number]; to: [number, number]; stretches: number; width: number;
  ours: { type: string; each: number; at: number; arrive?: { first: number; every: number; tanks: number } };
  theirs: { type: string; each: number; gap: number };
}

/** A front as a battle's table holds it (`Balance.front`, src/rules/mission.ts): the mission's figures over the
 * rules' numbers. */
export interface FrontSpec extends FrontPlan, FrontRules {
  /** Each stretch's land class along its middle, from our edge to the far edge, one every LAND_STEP_M (src/area/area.ts
   * LAND; null off the ground): read once from the area at the battle's start (landOf), never from the file. */
  land?: (number | null)[][];
}

/** One of our tanks at the front: where it is (m, the area's frame) and its heading (rad, clockwise from north), its
 * hit points, when it can fire next (game time, s), its stretch (from 0, the left of the advance; -1 while it is
 * still on its road), its place in its line (m across the axis, and m behind the line), whether it is driving,
 * whether one of our own calls has hurt it, the bearing of its last shot (rad: its turret's, for the picture), and,
 * while it comes by road, how far along it, m (under 0: not on the map yet). */
interface FrontTank { id: string; x: number; y: number; heading: number; hp: number; reloadAt: number; stretch: number; across: number; behind: number; isMoving: boolean; hurtByOwn: boolean; aim?: number; along?: number }

/** The front's state in a battle: how far along the axis our line stands on each stretch, m (the enemy's a gap
 * further), which way each stretch went this step (1 forward, 0 standing, -1 back), our tanks, the stretch each
 * arriving group has chosen (an enemy wave `e<n>`, a platoon of ours `p<n>`), our platoons sent and when the next
 * comes (game time, s). Plain data: a forecast's copy of the battle copies it whole. */
export interface FrontState { line: number[]; flow: (1 | 0 | -1)[]; ours: FrontTank[]; joins: Record<string, number>; platoons: number; nextPlatoon: number }

/** What the picture reads of the front: the outline of the ground we hold (from our edge to our line, stretch by
 * stretch), and for each stretch its line's two ends and middle, the point a gap ahead of the middle (where the enemy
 * stands), and which way it flows (1 forward, 0 standing, -1 back). */
interface FrontView { held: XY[]; stretches: { a: XY; b: XY; mid: XY; ahead: XY; flow: 1 | 0 | -1 }[] }

/** How far apart along a stretch its land is read, m. */
export const LAND_STEP_M = 50;
/** How far along its line a tank may be put at the start to stand clear, m, and the step of the search, m. */
const NUDGE_MAX_M = 60, NUDGE_STEP_M = 6;
/** How long a line's shot is kept for the picture, s (as our units': src/rules/ground.ts). */
const SHOT_S = 8;
/** How much faster than its line's most a tank in the line drives to keep up with it. */
const CATCH_UP = 1.25;
/** How long a tank with nothing to fire at waits before it looks again, s. */
const LOOK_S = 0.5;
/** How near our edge, m, a stretch counts as pushed back onto it. */
const EDGE_M = 0.5;
/** A line's places for the tanks that join it: how many across a stretch, how far apart its rows stand, m, how many
 * rows, and how near another tank's place a place counts as taken, m. */
const PLACES = { across: 6, rowM: 40, rows: 3, takenM: 30 } as const;
/** How many stretches from its own a tank fires, its own empty of enemies: the next one only. */
const NEXT_STRETCHES = 1;
/** How far from its place a tank still drives nose first (nearer, it faces the enemy and backs or sidles), m. */
const TURN_M = 40;

/** The strip's frame: its length, m, the unit vector along its axis and the one across it (to the right of the
 * advance), the heading of the advance (rad, clockwise from north), and its whole width, m. */
function frameOf(f: FrontPlan): Frame {
  let q = FRAMES.get(f);
  if (!q) FRAMES.set(f, (q = frameMade(f)));
  return q;
}

/** The strip's frame (frameOf). */
interface Frame { length: number; ux: number; uy: number; rx: number; ry: number; heading: number; width: number }

/** Each front's frame, made once (the step asks for it for every tank). */
const FRAMES = new WeakMap<FrontPlan, Frame>();

/** The frame of strip `f`, worked out. */
function frameMade(f: FrontPlan): Frame {
  const dx = f.to[0] - f.from[0], dy = f.to[1] - f.from[1], length = Math.hypot(dx, dy) || 1, ux = dx / length, uy = dy / length;
  return { length, ux, uy, rx: uy, ry: -ux, heading: Math.atan2(ux, uy), width: f.stretches * f.width };
}

/** The point `depth` m along the strip's axis and `across` m to the right of it. */
function pointOf(f: FrontPlan, depth: number, across: number): XY {
  const q = frameOf(f);
  return { x: f.from[0] + q.ux * depth + q.rx * across, y: f.from[1] + q.uy * depth + q.ry * across };
}

/** How far along the strip's axis the point (x, y) is, m. */
const depthOf = (f: FrontPlan, q: Frame, x: number, y: number): number => (x - f.from[0]) * q.ux + (y - f.from[1]) * q.uy;

/** How far across the axis stretch `k`'s left end is, m (stretch 0 is the left of the advance). */
const leftOf = (f: FrontPlan, k: number): number => (k - f.stretches / 2) * f.width;

/** Each stretch's land class along its middle from our edge to the far edge, one every LAND_STEP_M, as `classAt`
 * gives it (the area's, src/area/area.ts): what a front mission's balance keeps as `front.land`. */
export function landOf(f: FrontPlan, classAt: (x: number, y: number) => number | null): (number | null)[][] {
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

/** What a standing tank keeps clear of at the start: the battle's roads and buildings, the room it keeps (`clear`, m,
 * from a road's middle and a house's wall) and a body's radius, m. */
interface Room { routes: readonly Route[]; structures: readonly Structure[]; clear: number; body: number }

/** Whether a tank may stand at `p`: off every road and clear of every house. */
function isClear(room: Room, p: XY): boolean {
  for (const st of room.structures) if (Math.hypot(st.x - p.x, st.y - p.y) < st.reach + room.clear) return false;
  return roadGap(room.routes, p) >= room.clear + room.body;
}

/** Where across the axis the tank of the slot at `across` stands, `depth` m along it: its slot, or the nearest clear
 * place along its line (a step to the right, then to the left, further each time); its slot when none is clear. */
function standAcross(room: Room, f: FrontPlan, depth: number, across: number): number {
  for (let r = 0; r <= NUDGE_MAX_M; r += NUDGE_STEP_M) for (const side of r ? [1, -1] : [1]) if (isClear(room, pointOf(f, depth, across + side * r))) return across + side * r;
  return across;
}

/** When the tank of slot `j` (of `each`) on stretch `k` first fires, s: the slots of a stretch one after the other
 * over a reload; of the two tanks that face each other, one half a reload before the other, ours first where `k + j`
 * is odd, the enemy's where it is even (so an even duel is won by a shot, here by us, there by them). */
function firstShot(f: FrontSpec, k: number, j: number, each: number, isOurs: boolean): number {
  const isEarly = (k + j) % 2 === 1 ? isOurs : !isOurs;
  return ((j / each + (isEarly ? 0 : 0.5)) % 1) * f.fire.reload;
}

/** The two lines of table `b`'s front at a battle's start, on its `routes`: our tanks in the front's state, and the
 * enemy's as vehicles for the battle's list (standing `at` their places, facing ours, of no wave, their road the first
 * route's end so no column queues behind them). Each stretch's tanks stand in line abreast across it, each moved
 * along its line off the roads and the houses. */
export function newFront(b: Balance, routes: readonly Route[]): { front: FrontState; theirs: Vehicle[] } {
  const f = b.front!, q = frameOf(f), room: Room = { routes, structures: b.structures ?? [], clear: f.clear, body: b.column.body };
  const front: FrontState = { line: Array.from({ length: f.stretches }, () => f.ours.at), flow: Array.from({ length: f.stretches }, () => 0 as const), ours: [], joins: {}, platoons: 0, nextPlatoon: f.ours.arrive?.first ?? Infinity };
  const theirs: Vehicle[] = [], along = routes[0]?.length ?? 0, back = q.heading + Math.PI;
  for (let k = 0; k < f.stretches; k++) {
    for (let j = 0; j < f.ours.each; j++) {
      const across = standAcross(room, f, f.ours.at, leftOf(f, k) + ((j + 0.5) * f.width) / f.ours.each), p = pointOf(f, f.ours.at, across);
      front.ours.push({ id: `o${k}-${j}`, x: p.x, y: p.y, heading: q.heading, hp: b.types[f.ours.type]?.hp ?? 100, reloadAt: firstShot(f, k, j, f.ours.each, true), stretch: k, across, behind: 0, isMoving: false, hurtByOwn: false });
    }
    for (let j = 0; j < f.theirs.each; j++) {
      const depth = f.ours.at + f.theirs.gap, across = standAcross(room, f, depth, leftOf(f, k) + ((j + 0.5) * f.width) / f.theirs.each);
      theirs.push({ id: `f${k}-${j}`, type: f.theirs.type, route: 0, slot: j, along, hp: b.types[f.theirs.type]?.hp ?? 100, reloadAt: firstShot(f, k, j, f.theirs.each, false), wave: -1, at: pointOf(f, depth, across), facing: back, stretch: k, across, behind: 0 });
    }
  }
  return { front, theirs };
}

/** The step's counts on each stretch (kept between steps: no list is made in a step): the tanks that count for its
 * move, ours and the enemy's (running, near their places), and all those running on it, ours and the enemy's. */
const OURS: number[] = [], THEIRS: number[] = [], OURS_ON: number[] = [], THEIRS_ON: number[] = [];

/** A shot found this step, landed once every shot is found: on one of ours or one of theirs, its damage, who fired. */
interface Hit { ours?: FrontTank; theirs?: Vehicle; damage: number; by: string }

/** One step of the front in battle `s` (nothing in a battle without one): the tanks on each stretch counted, the
 * stretches moved, the arrivals sent and joined, every tank driven toward its place, then both lines' fire;
 * `knockOut` is called for an enemy vehicle knocked out (the battle counts and pays it), with our tank's id. */
export function stepFront(s: Battle, b: Balance, knockOut: (v: Vehicle, by: string) => void): void {
  const f = b.front, front = s.front;
  if (!f || !front) return;
  const q = frameOf(f);
  countTanks(s, b, f, q, front);
  moveFront(f, q, front);
  sendPlatoon(s, b, f, front);
  joinFront(s, b, f, q, front);
  driveTanks(s, f, q, front);
  fireFront(s, b, f, front, knockOut);
}

/** How far the tank at (x, y) is from its place in its line: `depth` m along the axis, `across` m across it. */
function gapTo(f: FrontPlan, q: Frame, x: number, y: number, depth: number, across: number): number {
  return Math.hypot(f.from[0] + q.ux * depth + q.rx * across - x, f.from[1] + q.uy * depth + q.ry * across - y);
}

/** How far along the axis an enemy tank of stretch `k` stands, `behind` m behind its line: a gap beyond ours, the far
 * edge at most. */
const theirDepth = (f: FrontSpec, q: Frame, front: FrontState, k: number, behind: number): number => Math.min(q.length, front.line[k]! + f.theirs.gap + behind);

/** The counts of this step (OURS, THEIRS: the tanks that move a stretch, running and within a gap of their places;
 * OURS_ON, THEIRS_ON: every one running on it). Only a vehicle that fires on the ground counts as a tank. */
function countTanks(s: Battle, b: Balance, f: FrontSpec, q: Frame, front: FrontState): void {
  for (let k = 0; k < f.stretches; k++) { OURS[k] = 0; THEIRS[k] = 0; OURS_ON[k] = 0; THEIRS_ON[k] = 0; }
  for (const t of front.ours) {
    if (t.hp <= 0 || t.stretch < 0) continue;
    OURS_ON[t.stretch]!++;
    if (gapTo(f, q, t.x, t.y, front.line[t.stretch]! - t.behind, t.across) <= f.theirs.gap) OURS[t.stretch]!++;
  }
  for (const v of s.vehicles) {
    if (v.hp <= 0 || v.stretch === undefined || !v.at) continue;
    THEIRS_ON[v.stretch]!++;
    if (b.types[v.type]?.ground && gapTo(f, q, v.at.x, v.at.y, theirDepth(f, q, front, v.stretch, v.behind ?? 0), v.across ?? 0) <= f.theirs.gap) THEIRS[v.stretch]!++;
  }
}

/** The stretches' moves this step by their counts (the module's note). */
function moveFront(f: FrontSpec, q: Frame, front: FrontState): void {
  const n = f.stretches, top = q.length - f.won, most = f.move.max;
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
}

/** The stretch an arriving group joins: where its side is pushed back furthest (`sign` 1: ours, the least line; -1:
 * the enemy's, the greatest), of those within a metre the one with the fewest of its side's tanks on it (`on`), then
 * the lower. */
function weakest(front: FrontState, n: number, sign: 1 | -1, on: readonly number[]): number {
  let best = 0;
  for (let k = 1; k < n; k++) {
    const d = (front.line[k]! - front.line[best]!) * sign;
    if (d < -1 || (d <= 1 && on[k]! < on[best]!)) best = k;
  }
  return best;
}

/** A free place in a stretch's line for a tank that joins it: of the line's rows from the front, the first with a
 * place no running tank of `taken` (each one's across and behind, m) stands near, and in it the place furthest from
 * them (the leftmost of equals); the last row's when every row is full. */
function freePlace(f: FrontPlan, k: number, taken: readonly { across?: number; behind?: number }[]): { across: number; behind: number } {
  let across = 0, behind = 0;
  for (let row = 0; row < PLACES.rows; row++) {
    let room = -1;
    behind = row * PLACES.rowM;
    for (let i = 0; i < PLACES.across; i++) {
      const at = leftOf(f, k) + ((i + 0.5) * f.width) / PLACES.across;
      let near = Infinity;
      for (const t of taken) if ((t.behind ?? 0) === behind) near = Math.min(near, Math.abs((t.across ?? 0) - at));
      if (near > room) { room = near; across = at; }
    }
    if (room >= PLACES.takenM) break;
  }
  return { across, behind };
}

/** Our next platoon sent when it is due (the mission's schedule): its tanks on our road, one behind the other, the
 * first at its start. Our road is the enemy's first route driven the other way: from the position to the front. */
function sendPlatoon(s: Battle, b: Balance, f: FrontSpec, front: FrontState): void {
  const a = f.ours.arrive, road = s.routes[0];
  if (!a || !road || s.time < front.nextPlatoon) return;
  const p = placeAlong(road, road.length), hp = b.types[f.ours.type]?.hp ?? 100;
  for (let j = 0; j < a.tanks; j++) front.ours.push({ id: `p${front.platoons}-${j}`, x: p.x, y: p.y, heading: p.heading + Math.PI, hp, reloadAt: 0, stretch: -1, across: 0, behind: 0, isMoving: true, hurtByOwn: false, along: -j * b.column.gap });
  front.platoons++;
  front.nextPlatoon += a.every;
}

/** The arrivals that choose and join this step (the module's note): each enemy column vehicle on its road and each
 * of our platoons' tanks on ours. */
function joinFront(s: Battle, b: Balance, f: FrontSpec, q: Frame, front: FrontState): void {
  const n = f.stretches;
  for (const v of s.vehicles) {
    if (v.hp <= 0 || v.along < 0 || v.at || v.wave < 0) continue;
    const p = placeAlong(s.routes[v.route]!, v.along), depth = depthOf(f, q, p.x, p.y), key = `e${v.wave}`;
    let k = front.joins[key];
    if (k === undefined) {
      const to = weakest(front, n, -1, THEIRS_ON);
      if (depth > theirDepth(f, q, front, to, 0) + f.join.choose) continue;
      k = front.joins[key] = to;
    }
    if (depth > theirDepth(f, q, front, k, 0) + f.join.leave) continue;
    Object.assign(v, freePlace(f, k, s.vehicles.filter(w => w.hp > 0 && w.stretch === k)), { at: { x: p.x, y: p.y }, stretch: k, facing: p.heading, isMoving: true, reloadAt: s.time });
    THEIRS_ON[k]!++;
  }
  const road = s.routes[0];
  if (!road) return;
  for (const t of front.ours) {
    if (t.along === undefined || t.hp <= 0) continue;
    t.along += b.column.speed * STEP;
    if (t.along < 0) continue;
    const p = placeAlong(road, road.length - t.along), depth = depthOf(f, q, p.x, p.y), key = `p${t.id.slice(1, t.id.indexOf('-'))}`;
    t.x = p.x;
    t.y = p.y;
    t.heading = p.heading + Math.PI;
    const k = front.joins[key] ?? weakest(front, n, 1, OURS_ON);
    if (depth < front.line[k]! - f.join.leave && t.along < road.length) continue;
    front.joins[key] = k;
    Object.assign(t, freePlace(f, k, front.ours.filter(w => w.hp > 0 && w.stretch === k)), { stretch: k, along: undefined, reloadAt: s.time });
    OURS_ON[k]!++;
  }
}

/** Drives the tank at `p` (moved in place) straight toward its place (`depth` m along the axis, `across` m across
 * it), `reach` m at most; how far it still was from it, m (under 0.01: it stood). */
function driveTo(f: FrontPlan, q: Frame, p: XY, depth: number, across: number, reach: number): number {
  const dx = f.from[0] + q.ux * depth + q.rx * across - p.x, dy = f.from[1] + q.uy * depth + q.ry * across - p.y, d = Math.hypot(dx, dy);
  if (d < 0.01) return d;
  const go = Math.min(reach, d) / d;
  DROVE.x = dx;
  DROVE.y = dy;
  p.x += dx * go;
  p.y += dy * go;
  return d;
}

/** The way driveTo's tank last drove (m, not unit: only its bearing is read, at once). */
const DROVE: XY = { x: 0, y: 1 };

/** Every running tank in a line driven toward its place: ours onto its line, the enemy's a gap beyond it. A tank
 * near its place keeps up with its line and faces the enemy; one far from it (joining) drives at its own speed,
 * nose first. */
function driveTanks(s: Battle, f: FrontSpec, q: Frame, front: FrontState): void {
  const keep = f.move.max * CATCH_UP * STEP, join = f.move.join * STEP;
  for (const t of front.ours) {
    if (t.hp <= 0 || t.stretch < 0) continue;
    const depth = front.line[t.stretch]! - t.behind, far = gapTo(f, q, t.x, t.y, depth, t.across) > TURN_M, d = driveTo(f, q, t, depth, t.across, far ? join : keep);
    t.isMoving = d >= 0.01;
    t.heading = far ? Math.atan2(DROVE.x, DROVE.y) : q.heading;
  }
  for (const v of s.vehicles) {
    if (v.hp <= 0 || v.stretch === undefined || !v.at) continue;
    const depth = theirDepth(f, q, front, v.stretch, v.behind ?? 0), far = gapTo(f, q, v.at.x, v.at.y, depth, v.across ?? 0) > TURN_M, d = driveTo(f, q, v.at, depth, v.across ?? 0, far ? join : keep);
    v.isMoving = d >= 0.01;
    v.facing = far ? Math.atan2(DROVE.x, DROVE.y) : q.heading + Math.PI;
  }
}

/** The stretch a tank of stretch `k` fires into: its own while the other side has a tank running on it (`on`), else
 * a next one that has (the lower of the two); -1 when neither has. */
function targetStretch(n: number, k: number, on: readonly number[]): number {
  for (let d = 0; d <= Math.min(n - 1, NEXT_STRETCHES); d++) {
    if (k - d >= 0 && on[k - d]! > 0) return k - d;
    if (k + d < n && on[k + d]! > 0) return k + d;
  }
  return -1;
}

/** The share of a shot its target takes, fired from (fx, fy) at the target at (tx, ty) facing `facing`: `standing`
 * of it while it stands, and the table's side share into its side or rear (src/rules/armour.ts). */
function shareOf(b: Balance, f: FrontSpec, isMoving: boolean, facing: number, tx: number, ty: number, fx: number, fy: number): number {
  const side = b.armour && hitSideOf(facing, Math.atan2(fx - tx, fy - ty), b.armour.frontDeg) === 'side' ? b.armour.sideShare : 1;
  return (isMoving ? 1 : f.fire.standing) * side;
}

/** Both lines' fire this step (the module's note): each running tank in a line whose reload is over at the most
 * hurt enemy in its reach on the stretch it fires into; every shot found before any lands. A shot is kept for the picture
 * with its two ends as they were when it was fired. */
function fireFront(s: Battle, b: Balance, f: FrontSpec, front: FrontState, knockOut: (v: Vehicle, by: string) => void): void {
  if (s.unitShots.length && s.time - s.unitShots[0]!.t >= SHOT_S) s.unitShots = s.unitShots.filter(q => s.time - q.t < SHOT_S);
  const { range, damage, reload } = f.fire, n = f.stretches;
  let hits: Hit[] | null = null;
  for (const t of front.ours) {
    if (t.hp <= 0 || t.stretch < 0 || s.time < t.reloadAt) continue;
    const into = targetStretch(n, t.stretch, THEIRS_ON);
    let target: Vehicle | null = null, least = Infinity;
    if (into >= 0) for (const v of s.vehicles) {
      if (v.hp <= 0 || v.stretch !== into || !v.at || v.hp >= least || Math.hypot(v.at.x - t.x, v.at.y - t.y) > range) continue;
      target = v;
      least = v.hp;
    }
    if (!target) { t.reloadAt = s.time + LOOK_S; continue; }
    const at = target.at!;
    t.reloadAt = s.time + reload;
    t.aim = Math.atan2(at.x - t.x, at.y - t.y);
    (hits ??= []).push({ theirs: target, damage: damage * shareOf(b, f, !!target.isMoving, target.facing ?? 0, at.x, at.y, t.x, t.y), by: t.id });
    s.unitShots.push({ unit: t.id, target: target.id, t: s.time, side: 'ours', from: { x: t.x, y: t.y }, to: { x: at.x, y: at.y } });
  }
  for (const v of s.vehicles) {
    if (v.hp <= 0 || v.stretch === undefined || !v.at || s.time < v.reloadAt || !b.types[v.type]?.ground) continue;
    const into = targetStretch(n, v.stretch, OURS_ON), at = v.at;
    let target: FrontTank | null = null, least = Infinity;
    if (into >= 0) for (const t of front.ours) {
      if (t.hp <= 0 || t.stretch !== into || t.hp >= least || Math.hypot(t.x - at.x, t.y - at.y) > range) continue;
      target = t;
      least = t.hp;
    }
    if (!target) { v.reloadAt = s.time + LOOK_S; continue; }
    v.reloadAt = s.time + reload;
    v.aim = Math.atan2(target.x - at.x, target.y - at.y);
    (hits ??= []).push({ ours: target, damage: damage * shareOf(b, f, target.isMoving, target.heading, target.x, target.y, at.x, at.y), by: v.id });
    s.unitShots.push({ unit: v.id, target: target.id, t: s.time, side: 'theirs', from: { x: at.x, y: at.y }, to: { x: target.x, y: target.y } });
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

/** Our tanks an area hurts (our calls hurt our own: src/rules/step.ts applyBurst): each running tank on the map whose
 * body (radius `body`) the area of radius `radius` at `p` touches loses all of `damage`, and is marked as hurt by
 * our own call (the clean-hands star). */
export function hurtOurs(s: Battle, p: XY, radius: number, damage: number, body: number): void {
  if (!s.front) return;
  for (const t of s.front.ours) {
    if (t.hp <= 0 || (t.along !== undefined && t.along < 0) || Math.max(0, Math.hypot(t.x - p.x, t.y - p.y) - body) >= radius) continue;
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
