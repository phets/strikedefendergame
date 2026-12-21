/**
 * The enemy units' velocities as the position prediction reads them (in the strike video game; the owner, 2026-12-14:
 * "predictions should be dead-reckoning based"; 2026-12-21: "the heading of the road should have nothing to do with
 * dead-reckoning"): every unit on the map, on a road or off it, at the velocity measured from its own movement over the
 * last VELOCITY_WINDOW_S s of battle time. No road in it: a column turned back down its road (src/rules/frontCallOff.ts)
 * is reckoned the way it is seen to drive. A display aid only:
 * the marks' memory, never the rules' (src/rules stays as it was; the rules hit where their own forecast says).
 *
 * @module
 */
import { vehiclePlace } from '../rules/vehicles';
import { isLeft } from '../rules/frontCallOff';
import type { Battle, Vehicle } from '../rules/state';
import type { XY } from '../rules/pattern';
import { deadReckoned } from './columns';

/** How much battle time a measured velocity spans, s: long enough to smooth a step's jitter, short enough that a tank
 * that stops shows it within half a second. */
export const VELOCITY_WINDOW_S = 0.5;

/** No movement. */
const STILL: XY = { x: 0, y: 0 };

/** Where each unit was at the start of its window (m, s of battle time), and its velocity last measured (m/s). */
interface Track { x: number; y: number; t: number; v: XY }

/** The measured velocities of battle `s`'s units on the map (and of our tanks at a front), kept from frame to frame. */
export function createVelocities() {
  const tracks = new Map<string, Track>();
  let seen: Battle | null = null;
  return {
    /** The units' places this frame taken in (a new battle, or its time gone back, starts again). */
    see(s: Battle): void {
      if (s !== seen) { tracks.clear(); seen = s; }
      for (const v of s.vehicles) {
        // (Not on the map: not yet on its road, or gone back off it, src/rules/frontCallOff.ts isLeft.)
        if (v.hp <= 0 || (!v.at && (v.along < 0 || isLeft(v)))) { tracks.delete(v.id); continue; }
        const p = vehiclePlace(s, v), k = tracks.get(v.id);
        if (!k || s.time < k.t) { tracks.set(v.id, { x: p.x, y: p.y, t: s.time, v: k?.v ?? STILL }); continue; }
        const dt = s.time - k.t;
        if (dt >= VELOCITY_WINDOW_S) tracks.set(v.id, { x: p.x, y: p.y, t: s.time, v: { x: (p.x - k.x) / dt, y: (p.y - k.y) / dt } });
      }
      // (Our tanks at a front too, on their road or off it: the aim's preview, src/game/aimForecast.ts.)
      for (const t of s.front?.ours ?? []) {
        if (t.hp <= 0) { tracks.delete(t.id); continue; }
        const k = tracks.get(t.id);
        if (!k || s.time < k.t) { tracks.set(t.id, { x: t.x, y: t.y, t: s.time, v: k?.v ?? STILL }); continue; }
        const dt = s.time - k.t;
        if (dt >= VELOCITY_WINDOW_S) tracks.set(t.id, { x: t.x, y: t.y, t: s.time, v: { x: (t.x - k.x) / dt, y: (t.y - k.y) / dt } });
      }
    },
    /** Unit `id`'s measured velocity, m/s (none yet measured, or not on the map: still). */
    of: (id: string): XY => tracks.get(id)?.v ?? STILL,
  };
}

/** Where vehicle `v` of battle `s` would be in `inS` s by dead reckoning: on at its measured velocity (`measured`) in a
 * straight line from where it is, the way it moves (one not yet on the map, from its road's start, standing: none of
 * its movement seen yet). */
export function predictedOf(s: Battle, v: Vehicle, measured: (id: string) => XY, inS: number): XY {
  return deadReckoned(vehiclePlace(s, !v.at && v.along < 0 ? { ...v, along: 0 } : v), measured(v.id), inS);
}
