/**
 * The snapshot's air fields from the rules' state (src/render/view.ts Snapshot `missiles`, `aaGuns`, `aaMissiles`;
 * `aa`; agreed with the Architect, 2026-11-26): the player's guided missiles in the air with their heading and climb from
 * their motion between frames, each anti-aircraft gun firing this frame, and each anti-aircraft missile fired within
 * TRAIL_S s; and every anti-aircraft vehicle running with its reach. The rules are only read.
 *
 * @module
 */

import { vehiclePlace } from '../rules/vehicles';
import type { Battle } from '../rules/state';
import { drawnFlight } from './drawnPass';
import { TRAIL_S } from '../ui/threat';
import type { AaPose, MissilePose, Snapshot, Xyz } from '../contract/snapshot';

/** How high over the ground an anti-aircraft vehicle's fire starts, m (its gun or rail over the hull). */
const MUZZLE = 3;

/** The air fields' maker: keeps each missile's last place (for its heading and climb) from frame to frame. */
export function createAirSnapshot(heightAt: (x: number, y: number) => number) {
  const last = new Map<string, { x: number; y: number; z: number; heading: number; climb: number }>();
  /** Where flight `id` is drawn now (z above sea level; src/game/drawnPass.ts), or null once it is gone. */
  const flightPlace = (s: Battle, id: string): Xyz | null => {
    const f = s.flights.find(q => q.id === id);
    if (!f) return null;
    const p = drawnFlight(s, f, s.time, heightAt);
    return { x: p.x, y: p.y, z: p.z };
  };
  /** Where vehicle `id` fires from (z above sea level), or null. */
  const vehicleFire = (s: Battle, id: string): Xyz | null => {
    const v = s.vehicles.find(q => q.id === id);
    if (!v) return null;
    const p = vehiclePlace(s, v);
    return { x: p.x, y: p.y, z: heightAt(p.x, p.y) + MUZZLE };
  };
  return {
    /** The air fields for battle `s` now. */
    of(s: Battle): Pick<Snapshot, 'missiles' | 'aaGuns' | 'aaMissiles' | 'aa'> {
      const missiles: MissilePose[] = [];
      for (const m of s.missiles) {
        if (!m.at) continue;
        const was = last.get(m.id), { x, y, z } = m.at;
        let heading = was?.heading ?? 0, climb = was?.climb ?? 0;
        if (was) {
          const run = Math.hypot(x - was.x, y - was.y);
          // (Kept from the last frame when it has not moved: a paused clock.)
          if (run > 1e-3) { heading = Math.atan2(x - was.x, y - was.y); climb = Math.atan2(z - was.z, run); }
        }
        last.set(m.id, { x, y, z, heading, climb });
        missiles.push({ id: m.id, x, y, z, heading, climb });
      }
      for (const id of last.keys()) if (!s.missiles.some(m => m.id === id && m.at)) last.delete(id);
      const aaGuns = Object.entries(s.gunsOn).flatMap(([vid, fid]) => {
        const from = vehicleFire(s, vid), to = flightPlace(s, fid);
        return from && to ? [{ from, to }] : [];
      });
      const aaMissiles = s.shots.filter(m => s.time - m.t < TRAIL_S).map(m => ({ from: { x: m.from.x, y: m.from.y, z: heightAt(m.from.x, m.from.y) + MUZZLE }, flight: m.flight, t: m.t }));
      // Every anti-aircraft vehicle running, with its reach (the look shows it by its fire).
      const aa: AaPose[] = s.vehicles.flatMap(v => {
        const spec = s.cfg?.types[v.type]?.aa;
        if (!spec || v.hp <= 0 || v.along < 0) return [];
        const p = vehiclePlace(s, v), firingAt = s.gunsOn[v.id];
        return [{ id: v.id, x: p.x, y: p.y, z: heightAt(p.x, p.y), kind: spec.kind, reach: spec.range, ceiling: spec.ceiling, ...(firingAt ? { firingAt } : {}) }];
      });
      return { missiles, aaGuns, aaMissiles, aa };
    },
  };
}
