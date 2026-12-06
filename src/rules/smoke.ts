/**
 * Smoke (a video game's rules; the owner, 2026-11-30: "smoke grenades: they inhibit the prediction of where the enemies
 * will be at impact time"): a vehicle whose type carries smoke (`smoke`, the BTR-80's) fires it once, the first time a
 * hit lands within its `trigger` of it while it runs; the cloud stands where it was fired, `radius` m round, for
 * `lasts` s. A vehicle inside a cloud has no forecast: the aim's ghosts and lit vehicles leave it out
 * (src/rules/catch.ts), a guided call can't take it (src/rules/vehicles.ts nearestVehicle), and the bots aim at where it
 * is, not where it will be. Where it is now is still seen, and a pattern still lands on it as anywhere. Pure; stepped
 * by src/rules/step.ts.
 *
 * @module
 */
import type { XY } from './pattern';
import type { Battle, Vehicle } from './state';
import type { VehicleType } from './spec';

/** A type's smoke (src/balance.json `types`): how near a hit must land to set it off, m, the cloud's radius, m, and how
 * long it stands, s. */
export interface SmokeSpec { trigger: number; radius: number; lasts: number }

/** A smoke cloud: its centre (m, the area's frame), radius, m, when it was fired and until when it stands (game time, s). */
export interface Smoke { x: number; y: number; radius: number; t: number; until: number }

/** The clouds that hits at `p` set off this step: each running carrier of smoke still holding it, within its trigger
 * of `p`, fires it where it stands (`place(v)`); `typeOf(v)` its type. */
export function setOffSmoke(s: Battle, p: XY, place: (v: Vehicle) => XY, typeOf: (v: Vehicle) => VehicleType): void {
  for (const v of s.vehicles) {
    const smoke = typeOf(v).smoke;
    if (!smoke || v.hp <= 0 || v.along < 0 || v.hasSmoked) continue;
    const at = place(v);
    if (Math.hypot(at.x - p.x, at.y - p.y) > smoke.trigger) continue;
    v.hasSmoked = true;
    (s.smokes ??= []).push({ x: at.x, y: at.y, radius: smoke.radius, t: s.time, until: s.time + smoke.lasts });
  }
}

/** Whether a vehicle at `at` stands in a cloud now. */
export const isInSmoke = (s: Battle, at: XY): boolean => (s.smokes ?? []).some(c => s.time < c.until && Math.hypot(at.x - c.x, at.y - c.y) <= c.radius);
