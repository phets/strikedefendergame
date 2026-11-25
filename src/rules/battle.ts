/**
 * The battle as step A plays it (the lead's re-cut, 2026-11-25: something ugly to play first): columns of vehicles
 * enter along one road at a set interval and drive it to its end; the player has one asset, ordered by a point and a
 * drag; after its time to impact its hits land in its weapon's pattern (src/rules/pattern.ts), scattered, and each burst takes hit points from
 * the vehicles near it. Every number comes from the balance table (src/balance.json). Pure and seeded; stepped at the
 * clock's fixed STEP.
 *
 * @module
 */
import { createRng, type Rng } from './rng';
import { placeAlong, type Route } from './road';
import { STEP } from './clock';
import { aimsOf, layPattern, type Laid, type Pattern, type XY } from './pattern';

/** The balance table's numbers the battle reads (src/balance.json). */
export interface Balance {
  column: { vehicles: number; gap: number; speed: number; hp: number; every: number; firstAt: number };
  asset: { name: string; weapon: string; pattern: Pattern; approach: number; toImpact: number; scatter: number; radius: number; damage: number; rearm: number };
}

/** A vehicle: its id, how far along the road it is, m, its hit points; out of action at 0. */
export interface Vehicle { id: string; along: number; hp: number }
/** A strike on its way: the pattern as laid, where each hit was aimed and where it will land, and when (game time, s). */
export interface Strike { laid: Laid; aims: XY[]; impacts: XY[]; at: number }
/** A burst: where and when (game time, s). */
export interface Burst { x: number; y: number; t: number }

/** The battle's state. */
export interface Battle {
  time: number;
  rng: Rng;
  route: Route;
  vehicles: Vehicle[];
  strikes: Strike[];
  /** The bursts so far (the picture draws the recent ones by time). */
  bursts: Burst[];
  /** When the asset is ready again (game time, s). */
  readyAt: number;
  /** Columns sent, vehicles knocked out, vehicles that reached the road's end. */
  sent: number;
  kills: number;
  through: number;
  /** When the next column enters (game time, s). */
  nextColumn: number;
}

/** A battle at its start on `route`, seeded. */
export function newBattle(route: Route, b: Balance, seed: number): Battle {
  return { time: 0, rng: createRng(seed), route, vehicles: [], strikes: [], bursts: [], readyAt: 0, sent: 0, kills: 0, through: 0, nextColumn: b.column.firstAt };
}

/** Whether the asset can be ordered now. */
export const isReady = (s: Battle): boolean => s.time >= s.readyAt;

/** The asset's approach for a click, rad (src/balance.json `approach`, degrees clockwise from north). */
export const approachOf = (b: Balance): number => (b.asset.approach * Math.PI) / 180;

/** Orders the asset on the pattern drawn from `start` to `end` (src/rules/pattern.ts layPattern): its hits land after
 * the time to impact, each scattered. False (and nothing done) while it is not ready. */
export function orderStrike(s: Battle, b: Balance, start: XY, end: XY): boolean {
  if (!isReady(s)) return false;
  const laid = layPattern(b.asset.pattern, start, end, approachOf(b));
  // A point weapon takes the vehicle on the road nearest the press (the owner's "one chosen vehicle").
  const target = b.asset.pattern.shape === 'point' ? nearestVehicle(s, start) : null;
  const aims = target ? [vehiclePlace(s, target)] : aimsOf(b.asset.pattern, laid, s.rng);
  const impacts = aims.map(p => {
    const r = b.asset.scatter * Math.sqrt(s.rng.next()), a = s.rng.next() * 2 * Math.PI;
    return { x: p.x + Math.sin(a) * r, y: p.y + Math.cos(a) * r };
  });
  s.strikes.push({ laid, aims: aims.map(p => ({ x: p.x, y: p.y })), impacts, at: s.time + b.asset.toImpact });
  s.readyAt = s.time + b.asset.toImpact + b.asset.rearm;
  return true;
}

/** The running vehicle on the road nearest `at`, or null. */
function nearestVehicle(s: Battle, at: { x: number; y: number }): Vehicle | null {
  let best: Vehicle | null = null, bestD = Infinity;
  for (const v of s.vehicles) {
    if (v.hp <= 0 || v.along < 0) continue;
    const p = vehiclePlace(s, v), d = Math.hypot(p.x - at.x, p.y - at.y);
    if (d < bestD) { best = v; bestD = d; }
  }
  return best;
}

/** Where a vehicle is (m, the area's frame) and its heading. */
export const vehiclePlace = (s: Battle, v: Vehicle) => placeAlong(s.route, v.along);

/** One step: a column sent when due, the vehicles driven on, the strikes landed when due, the bursts' damage dealt. */
export function step(s: Battle, b: Balance): void {
  s.time += STEP;
  if (s.time >= s.nextColumn) {
    for (let k = 0; k < b.column.vehicles; k++) s.vehicles.push({ id: `c${s.sent}-${k}`, along: -k * b.column.gap, hp: b.column.hp });
    s.sent++;
    s.nextColumn += b.column.every;
  }
  for (const v of s.vehicles) if (v.hp > 0) v.along += b.column.speed * STEP;
  const arrived = s.vehicles.filter(v => v.hp > 0 && v.along >= s.route.length);
  s.through += arrived.length;
  s.vehicles = s.vehicles.filter(v => !arrived.includes(v));
  for (const k of s.strikes.filter(q => q.at <= s.time)) for (const p of k.impacts) burst(s, b, p);
  s.strikes = s.strikes.filter(q => q.at > s.time);
}

/** A bomb bursts at `p`: each vehicle on the road within the radius loses hit points, the more the nearer. */
function burst(s: Battle, b: Balance, p: { x: number; y: number }): void {
  s.bursts.push({ x: p.x, y: p.y, t: s.time });
  for (const v of s.vehicles) {
    if (v.hp <= 0 || v.along < 0) continue;
    const at = vehiclePlace(s, v), d = Math.hypot(at.x - p.x, at.y - p.y);
    if (d >= b.asset.radius) continue;
    v.hp -= b.asset.damage * (1 - d / b.asset.radius);
    if (v.hp <= 0) { v.hp = 0; s.kills++; }
  }
}
