/**
 * The water (a video game's rules; chapter 2, Lübeck Bay, the lead's ruling of 2026-11-27): an amphibious vehicle is
 * slow in water and can leave it only at a beach. A route from the sea runs straight from its entry, out on the water,
 * to its landing (a beach the mission names), then by road; a vehicle on that first stretch is afloat and drives at
 * the column's `waterShare` of its speed (a third when the table gives none). Only an amphibious type
 * (`VehicleType.amphibious`) may come in from the sea. Pure.
 *
 * @module
 */
import type { Route } from './road';

/** The share of its road speed a vehicle keeps afloat when the table gives none. */
export const WATER_SHARE = 1 / 3;

/** Whether a vehicle `along` m on route `r` is afloat (on its stretch from the sea; before its entry too). */
export const isAfloat = (r: Route, along: number): boolean => r.water !== undefined && along < r.water;

/** How far along route `r` a vehicle at `along` m gets in `dtS` s at road speed `speed`, m/s, keeping `share` of it
 * afloat: slow to its landing, then at its road speed. */
export function advance(r: Route, along: number, o: { speed: number; share: number; dtS: number }): number {
  const w = r.water, { speed, share, dtS } = o;
  if (w === undefined || along >= w || speed <= 0) return along + speed * dtS;
  const toLand = (w - along) / (speed * share);
  return dtS <= toLand ? along + speed * share * dtS : w + speed * (dtS - toLand);
}

/** The route from sea entry `at` to `landing`, then along the road points `road` (from the landing's nearest road to
 * the position): its stretch afloat is the first leg. */
export function seaRoute(at: [number, number], landing: [number, number], road: [number, number][]): { pts: [number, number][]; water: number } {
  return { pts: [at, landing, ...road], water: Math.hypot(landing[0] - at[0], landing[1] - at[1]) };
}
