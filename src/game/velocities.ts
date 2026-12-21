/**
 * The enemy units' velocities as the position prediction reads them (in the strike video game; the owner, 2026-12-14:
 * "predictions should be dead-reckoning based"): a unit on its road moves at the rules' speed along the road's heading
 * where it is (src/game/columns.ts roadVelocity); a unit off the roads (a front's tank, bounding, backing or holding)
 * at the velocity measured from its own movement over the last VELOCITY_WINDOW_S s of battle time. A display aid only:
 * the marks' memory, never the rules' (src/rules stays as it was; the rules hit where their own forecast says).
 *
 * @module
 */
import { speedOf, vehiclePlace } from '../rules/vehicles';
import { placeAlong } from '../rules/road';
import type { Balance } from '../rules/spec';
import type { Battle, Vehicle } from '../rules/state';
import type { XY } from '../rules/pattern';
import { deadReckoned, roadVelocity } from './columns';

/** How much battle time a measured velocity spans, s: long enough to smooth a step's jitter, short enough that a tank
 * that stops shows it within half a second. */
export const VELOCITY_WINDOW_S = 0.5;

/** No movement. */
const STILL: XY = { x: 0, y: 0 };

/** Where each unit was at the start of its window (m, s of battle time), and its velocity last measured (m/s). */
interface Track { x: number; y: number; t: number; v: XY }

/** The measured velocities of battle `s`'s units off the roads (and of our tanks at a front), kept from frame to frame. */
export function createVelocities() {
  const tracks = new Map<string, Track>();
  let seen: Battle | null = null;
  return {
    /** The units' places this frame taken in (a new battle, or its time gone back, starts again). */
    see(s: Battle): void {
      if (s !== seen) { tracks.clear(); seen = s; }
      for (const v of s.vehicles) {
        if (v.hp <= 0 || !v.at) { tracks.delete(v.id); continue; }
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
    /** Unit `id`'s measured velocity, m/s (none yet measured, or not off the roads: still). */
    of: (id: string): XY => tracks.get(id)?.v ?? STILL,
  };
}

/** Where vehicle `v` of battle `s` would be in `inS` s by dead reckoning: on its road at the rules' speed along the
 * road's heading where it is, a straight line; off the roads at its measured velocity (`measured`). */
export function predictedOf(s: Battle, b: Balance, v: Vehicle, measured: (id: string) => XY, inS: number): XY {
  if (v.at) return deadReckoned(vehiclePlace(s, v), measured(v.id), inS);
  // (Facing back down its road once turned back: src/rules/frontCallOff.ts.)
  const now = v.isTurned ? vehiclePlace(s, v) : placeAlong(s.routes[v.route]!, Math.max(0, v.along));
  return deadReckoned(now, roadVelocity(now, speedOf(s, b, v)), inS);
}
