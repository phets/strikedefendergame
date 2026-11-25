/**
 * The battle (a video game's rules): columns of enemy vehicles enter at the area's entries at a set interval and drive
 * the roads (src/rules/roadGraph.ts) to the position the player holds; each vehicle inside the position wears its hold
 * down, and at zero the position falls and the battle is lost. The player has assets: each ordered by a press and a
 * drag (src/rules/pattern.ts), its hits landing after its time to impact, scattered, each burst taking hit points from
 * the vehicles near it; then it rearms. Every number comes from the balance table (src/balance.json). Pure and
 * seeded; stepped at the clock's fixed STEP.
 *
 * @module
 */
import { createRng, type Rng } from './rng';
import { placeAlong, routeOf, type Route } from './road';
import { STEP } from './clock';
import { aimsOf, layPattern, type Laid, type Pattern, type XY } from './pattern';
import { joinedTo, nearestNode, shortestWay, type RoadGraph } from './roadGraph';

/** An asset's numbers (src/balance.json `assets`). */
export interface AssetSpec { id: string; name: string; weapon: string; pattern: Pattern; approach: number; toImpact: number; scatter: number; radius: number; damage: number; rearm: number }

/** The balance table's numbers the battle reads (src/balance.json). */
export interface Balance {
  /** The columns: vehicles each, the gap between them, m, speed, m/s, hit points, the radius of a vehicle's body, m
   * (a hit's area touching it hurts it), and when they come, s. */
  column: { type: string; vehicles: number; gap: number; speed: number; hp: number; body: number; every: number; firstAt: number };
  /** The position held: its centre (m, the area's frame), its radius, m, its hold, and how much each enemy vehicle
   * inside it takes from the hold each second. */
  position: { x: number; y: number; radius: number; hold: number; drain: number };
  /** Where the columns come in (m, the area's frame), taken in turn. */
  entries: [number, number][];
  assets: AssetSpec[];
}

/** A vehicle: its id, its route, its place in its column (0 the lead), how far along its route, m, its hit points (out of action at 0). */
export interface Vehicle { id: string; route: number; slot: number; along: number; hp: number }
/** A strike on its way: which asset, the pattern as laid, where each hit was aimed and will land, and when (s). */
export interface Strike { asset: string; laid: Laid; aims: XY[]; impacts: XY[]; at: number }
/** A burst: where, when (game time, s), and the radius of its area, m (what it hurts, and the mark drawn for it). */
export interface Burst { x: number; y: number; t: number; radius: number }

/** The battle's state. */
export interface Battle {
  time: number;
  rng: Rng;
  /** A route from each entry to the position. */
  routes: Route[];
  vehicles: Vehicle[];
  strikes: Strike[];
  /** The bursts so far (the picture draws the recent ones by time, and a mark for each). */
  bursts: Burst[];
  /** When each asset is ready again (game time, s), by its id. */
  readyAt: Record<string, number>;
  /** The position's hold left; the battle is lost at 0. */
  hold: number;
  /** Columns sent, vehicles knocked out, enemy vehicles in the position now. */
  sent: number;
  kills: number;
  inside: number;
  /** When the next column enters (game time, s). */
  nextColumn: number;
}

/** The routes from each entry to the position along the roads, each entry snapped to the nearest road joined to the
 * position's. */
export function routesOf(g: RoadGraph, b: Balance): Route[] {
  const to = nearestNode(g, b.position.x, b.position.y), joined = joinedTo(g, to);
  return b.entries.map(([x, y]) => shortestWay(g, nearestNode(g, x, y, joined), to)).filter((w): w is [number, number][] => !!w && w.length > 1).map(routeOf);
}

/** A battle at its start, its columns on `routes`, seeded. */
export function newBattle(routes: Route[], b: Balance, seed: number): Battle {
  if (!routes.length) throw new Error('no entry reaches the position by road');
  return { time: 0, rng: createRng(seed), routes, vehicles: [], strikes: [], bursts: [], readyAt: {}, hold: b.position.hold, sent: 0, kills: 0, inside: 0, nextColumn: b.column.firstAt };
}

/** Whether the battle is lost: the position has fallen. */
export const isLost = (s: Battle): boolean => s.hold <= 0;

/** Whether an asset can be ordered now. */
export const isReady = (s: Battle, a: AssetSpec): boolean => !isLost(s) && s.time >= (s.readyAt[a.id] ?? 0);

/** An asset's approach for a click, rad (`approach`, degrees clockwise from north). */
export const approachOf = (a: AssetSpec): number => (a.approach * Math.PI) / 180;

/** Orders asset `a` on the pattern drawn from `start` to `end` (src/rules/pattern.ts layPattern): its hits land after
 * its time to impact, each scattered. False (and nothing done) while it is not ready. */
export function orderStrike(s: Battle, a: AssetSpec, start: XY, end: XY): boolean {
  if (!isReady(s, a)) return false;
  const laid = layPattern(a.pattern, start, end, approachOf(a));
  // A point weapon takes the vehicle nearest the press (the owner's "one chosen vehicle").
  const target = a.pattern.shape === 'point' ? nearestVehicle(s, start) : null;
  const aims = target ? [vehiclePlace(s, target)] : aimsOf(a.pattern, laid, s.rng);
  const impacts = aims.map(p => {
    const r = a.scatter * Math.sqrt(s.rng.next()), t = s.rng.next() * 2 * Math.PI;
    return { x: p.x + Math.sin(t) * r, y: p.y + Math.cos(t) * r };
  });
  s.strikes.push({ asset: a.id, laid, aims: aims.map(p => ({ x: p.x, y: p.y })), impacts, at: s.time + a.toImpact });
  s.readyAt[a.id] = s.time + a.toImpact + a.rearm;
  return true;
}

/** The running vehicle nearest `at`, or null. */
function nearestVehicle(s: Battle, at: XY): Vehicle | null {
  let best: Vehicle | null = null, bestD = Infinity;
  for (const v of s.vehicles) {
    if (v.hp <= 0 || v.along < 0) continue;
    const p = vehiclePlace(s, v), d = Math.hypot(p.x - at.x, p.y - at.y);
    if (d < bestD) { best = v; bestD = d; }
  }
  return best;
}

/** A vehicle's ground speed now, m/s: the column's while it drives, 0 once stopped at its road's end or knocked out. */
export const speedOf = (s: Battle, b: Balance, v: Vehicle): number => (v.hp > 0 && v.along >= 0 && v.along < s.routes[v.route]!.length - v.slot * b.column.gap * 0.5 ? b.column.speed : 0);

/** A vehicle's tactical number: its column's digit (1 to 9, round again) then its place in the column, from 1. */
export const numberOf = (v: Vehicle): number => { const col = Number(v.id.slice(1, v.id.indexOf('-'))); return (col % 9 + 1) * 100 + v.slot + 1; };

/** Where a vehicle is (m, the area's frame) and its heading. */
export const vehiclePlace = (s: Battle, v: Vehicle) => placeAlong(s.routes[v.route]!, v.along);

/** Where a vehicle will be in `dt` s at the column's speed if nothing stops it (the rings of step C read it). */
export const placeIn = (s: Battle, b: Balance, v: Vehicle, dt: number) => placeAlong(s.routes[v.route]!, Math.min(s.routes[v.route]!.length, v.along + b.column.speed * dt));

/** Each running vehicle on the map: where it is now and where it will be in `dt` s if nothing stops it. */
export function vehiclesIn(s: Battle, b: Balance, dt: number): { now: XY; then: XY }[] {
  return s.vehicles.filter(v => v.hp > 0 && v.along + b.column.speed * dt >= 0).map(v => { const n = vehiclePlace(s, { ...v, along: Math.max(0, v.along) }), t = placeIn(s, b, v, dt); return { now: { x: n.x, y: n.y }, then: { x: t.x, y: t.y } }; });
}

/** One step: a column sent when due, the vehicles driven on along their roads into the position, the hold worn down by
 * the enemy inside it, the strikes landed when due and their damage dealt. */
export function step(s: Battle, b: Balance): void {
  s.time += STEP;
  if (!isLost(s) && s.time >= s.nextColumn) {
    const route = s.sent % s.routes.length;
    for (let k = 0; k < b.column.vehicles; k++) s.vehicles.push({ id: `c${s.sent}-${k}`, route, slot: k, along: -k * b.column.gap, hp: b.column.hp });
    s.sent++;
    s.nextColumn += b.column.every;
  }
  let inside = 0;
  for (const v of s.vehicles) {
    if (v.hp <= 0) continue;
    // Each stops at the road's end behind the one before it in its column, so a column fills the position.
    v.along = Math.min(s.routes[v.route]!.length - v.slot * b.column.gap * 0.5, v.along + b.column.speed * STEP);
    const p = vehiclePlace(s, v);
    if (v.along >= 0 && Math.hypot(p.x - b.position.x, p.y - b.position.y) <= b.position.radius) inside++;
  }
  s.inside = inside;
  if (!isLost(s)) s.hold = Math.max(0, s.hold - inside * b.position.drain * STEP);
  for (const k of s.strikes.filter(q => q.at <= s.time)) for (const p of k.impacts) burst(s, b.assets.find(a => a.id === k.asset)!, p, b.column.body);
  s.strikes = s.strikes.filter(q => q.at > s.time);
}

/** The least share of a hit's damage a vehicle takes when the hit's area only grazes its body. */
const GRAZE = 0.25;

/** A hit bursts at `p` with its asset's area (radius `a.radius`): every vehicle whose body (radius `body`) the area
 * touches loses hit points, all of the damage at the centre down to GRAZE of it where the area only grazes the body.
 * One rule for what is seen and what happens: the mark drawn for the hit is its area at its true size, so a mark that
 * touches a vehicle means that vehicle was hurt. */
function burst(s: Battle, a: AssetSpec, p: XY, body: number): void {
  s.bursts.push({ x: p.x, y: p.y, t: s.time, radius: a.radius });
  for (const v of s.vehicles) {
    if (v.hp <= 0 || v.along < 0) continue;
    const at = vehiclePlace(s, v), gap = Math.max(0, Math.hypot(at.x - p.x, at.y - p.y) - body);
    if (gap >= a.radius) continue;
    v.hp -= a.damage * (1 - (1 - GRAZE) * (gap / a.radius));
    if (v.hp <= 0) { v.hp = 0; s.kills++; }
  }
}
