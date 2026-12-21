/**
 * Vehicles on the map (a video game's rules): a vehicle's type, place, speed and tactical number, where it will be in a
 * while, and which one a press picks (the nearest running one, not under forest or in smoke). Split out of
 * the old src/rules/battle.ts (now gone).
 *
 * @module
 */
import { placeAlong } from './road';
import type { XY } from './pattern';
import { isInSmoke } from './smoke';
import { advance, isAfloat, WATER_SHARE } from './water';
import { advanceClimbing, climbShareAt } from './climb';
import { isCovered } from './cover';
import { throughSlow } from './bridges';
import type { Balance, VehicleType } from './spec';
import type { Battle, Vehicle } from './state';

/** A vehicle's type. */
export const typeOf = (b: Balance, v: Vehicle): VehicleType => b.types[v.type] ?? { hp: 100 };

/** The running vehicle nearest `at` (of those `can` takes, when given; those under forest too with `isCoveredToo`), or
 * null. */
export function nearestVehicle(s: Battle, at: XY, can?: (v: Vehicle) => boolean, isCoveredToo = false): Vehicle | null {
  let best: Vehicle | null = null, bestD = Infinity;
  for (const v of s.vehicles) {
    if (v.hp <= 0 || v.along < 0 || (can && !can(v)) || (!isCoveredToo && !isPickable(s, v))) continue;
    const p = vehiclePlace(s, v), d = Math.hypot(p.x - at.x, p.y - at.y);
    // (One in smoke can't be taken: src/rules/smoke.ts.)
    if (isInSmoke(s, p)) continue;
    if (d < bestD) { best = v; bestD = d; }
  }
  return best;
}

/** Whether vehicle `v` can be picked by a call that picks a vehicle: not under forest, with the table's cover on
 * (src/rules/cover.ts); a nest stands in a building, never under trees. */
export const isPickable = (s: Battle, v: Vehicle): boolean => !s.cfg.column.cover || !!v.at || !isCovered(s.routes[v.route]!, v.along);

/** A vehicle's ground speed now, m/s: the column's while it drives, 0 once stopped at its road's end or knocked out.
 * One turned back (src/rules/frontCallOff.ts) drives down its road from wherever it is, its road's end too, at the
 * speed alongAfter mirrors from the way up; 0 once it has left by its road's start. */
export const speedOf = (s: Battle, b: Balance, v: Vehicle): number => {
  const r = s.routes[v.route]!;
  if (v.hp <= 0 || v.isHalted || v.at || v.along < 0 || (v.isTurned ? v.along <= 0 : v.along >= r.length)) return 0;
  return driveSpeed(b, v) * (isAfloat(r, v.along) ? shareOf(b) : 1) * (b.column.climb && r.zs ? climbShareAt(r, v.along, b.column.climb) : 1) * (r.slow && v.along >= r.slow.from && v.along < r.slow.to ? r.slow.share : 1);
};

/** The share of its speed a vehicle keeps afloat (the table's, else src/rules/water.ts WATER_SHARE). */
const shareOf = (b: Balance): number => b.column.waterShare ?? WATER_SHARE;

/** How far along its route vehicle `v` gets in `dtS` s, slowed afloat (src/rules/water.ts) and, with the table's
 * `column.climb`, on its route's climbs (src/rules/climb.ts); a nest, nowhere. */
export function alongAfter(s: Battle, b: Balance, v: Vehicle, dtS: number): number {
  // (One turned back, src/rules/frontCallOff.ts, drives down its road as far as it would up it here; gone at its start.)
  if (v.at || (v.isTurned && v.along <= 0)) return v.along;
  const r = s.routes[v.route]!, o = { speed: driveSpeed(b, v), share: shareOf(b), dtS };
  const next = b.column.climb && r.zs ? advanceClimbing(r, v.along, { ...o, climb: b.column.climb }) : advance(r, v.along, o);
  // (Slowed through a crossing made for the game: src/rules/bridges.ts.)
  const ahead = throughSlow(r, v.along, next, dtS);
  return v.isTurned ? Math.max(0, 2 * v.along - ahead) : ahead;
}

/** A vehicle's tactical number: its column's digit (1 to 9, round again) then its place in the column, from 1. */
export const tacticalNumberOf = (v: Vehicle): number => { const column = Number(v.id.slice(1, v.id.indexOf('-'))); return (column % 9 + 1) * 100 + v.slot + 1; };

/** A vehicle's speed while it drives on the level, m/s: the column's, times its type's share and its wave's pace
 * (src/balance.json waves.pace). */
export function driveSpeed(b: Balance, v: Vehicle): number {
  const pace = b.waves?.pace;
  return b.column.speed * (typeOf(b, v).speed ?? 1) * (pace ? Math.min(1, pace.start + ((1 - pace.start) * v.wave) / Math.max(1, pace.waves)) : 1);
}

/** Where a vehicle is (m, the area's frame) and its heading (one standing `at` its place: the way it faces, north
 * when it has none). */
export const vehiclePlace = (s: Battle, v: Vehicle) => (v.at ? { x: v.at.x, y: v.at.y, heading: v.facing ?? 0 } : v.isTurned ? turnedPlace(s, v) : placeAlong(s.routes[v.route]!, v.along));

/** Where a vehicle turned back is (src/rules/frontCallOff.ts): on its road, facing the way it came. */
function turnedPlace(s: Battle, v: Vehicle): { x: number; y: number; heading: number } {
  const p = placeAlong(s.routes[v.route]!, v.along);
  return { x: p.x, y: p.y, heading: (p.heading + Math.PI) % (2 * Math.PI) };
}

/** Where a player can tell a vehicle will be in `dtS` s: placeAfter, or, for one in smoke (src/rules/smoke.ts), where it is
 * now. */
export const seenPlaceAfter = (s: Battle, b: Balance, v: Vehicle, dtS: number) => { const now = vehiclePlace(s, v); return isInSmoke(s, now) ? now : placeAfter(s, b, v, dtS); };

/** Where a vehicle will be in `dtS` s at the column's speed if nothing stops it. */
export const placeAfter = (s: Battle, b: Balance, v: Vehicle, dtS: number) => (v.at ? vehiclePlace(s, v) : placeAlong(s.routes[v.route]!, Math.min(s.routes[v.route]!.length, alongAfter(s, b, v, dtS))));

/** Each running vehicle on the map: where it is now and where it will be in `dtS` s if nothing stops it. */
export function vehiclesIn(s: Battle, b: Balance, dtS: number): { now: XY; then: XY }[] {
  return s.vehicles.filter(v => v.hp > 0 && alongAfter(s, b, v, dtS) >= 0).map(v => { const n = vehiclePlace(s, { ...v, along: Math.max(0, v.along) }), t = placeAfter(s, b, v, dtS); return { now: { x: n.x, y: n.y }, then: { x: t.x, y: t.y } }; });
}
