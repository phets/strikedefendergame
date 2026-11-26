/**
 * An aircraft leaving after its pass, for the picture only: the rules end a flight `runOut` m past its pattern
 * (src/rules/air.ts), and the picture used to drop it there, in mid-air. It flies on along its heading and climbs out
 * for EGRESS_S s instead, far enough to leave the view, as a pose in the snapshot's `aircraft`. A flight shot down
 * leaves no egress: it falls (src/game/app.ts). The rules are only read; nothing here decides anything.
 *
 * @module
 */
import { flightAt, type Flight } from '../rules/air';
import type { Battle } from '../rules/battle';
import type { AircraftPose } from '../render/view';

/** How long an aircraft is drawn leaving after its pass ends, s. */
export const EGRESS_S = 25;
/** Its climb as it leaves: m/s at first, building by this much each second. */
const CLIMB = { start: 8, gain: 3 } as const;

/** The leaving aircraft's poses, frame by frame: keeps each flight last seen, and when one is gone at the end of its
 * pass (not shot down before it), draws it leaving. */
export function egressTracker(heightAt: (x: number, y: number) => number) {
  const seen = new Map<string, Flight>(), leaving = new Map<string, Flight>();
  return {
    /** The poses of the aircraft leaving at battle `s`'s time. */
    of(s: Battle): AircraftPose[] {
      const now = new Set(s.flights.map(f => f.id));
      for (const [id, f] of seen) {
        // Gone at its pass's end: leaving. Gone before it: shot down (the rules take a downed flight away at once).
        if (!now.has(id) && s.time >= f.endAt) leaving.set(id, f);
        if (!now.has(id)) seen.delete(id);
      }
      for (const f of s.flights) seen.set(f.id, f);
      const poses: AircraftPose[] = [];
      for (const [id, f] of leaving) {
        const age = s.time - f.endAt;
        if (age > EGRESS_S || age < 0) { leaving.delete(id); continue; }
        const p = flightAt(f, s.time), g = heightAt(p.x, p.y);
        const climb = CLIMB.start * age + 0.5 * CLIMB.gain * age * age;
        poses.push({ id, asset: f.asset, x: p.x, y: p.y, z: g + f.height + climb, ground: g, heading: f.heading, health: Math.max(0.01, (s.airHp[f.asset] ?? 0) / (s.fleet.find(a => a.id === f.asset)?.pass?.hp ?? 1)) });
      }
      return poses;
    },
  };
}
