/**
 * An aircraft leaving after its pass, for the picture only: the rules end a flight `runOut` m past its pattern
 * (src/rules/air.ts), and the picture used to drop it there, in mid-air. It flies on along its break's path instead
 * (src/rules/air.ts flightPose: the turn, then straight, climbing) for EGRESS_S s, far enough to leave the view, as a
 * pose in the snapshot's `aircraft`. A flight shot down leaves no egress: it falls (src/game/app.ts). The rules are
 * only read; nothing here decides anything.
 *
 * @module
 */
import { flightPose, isInBand, type Flight } from '../rules/air';
import { modelOf, typeOf, vehiclePlace, type Battle } from '../rules/battle';
import type { AircraftPose } from '../render/view';

/** How long an aircraft is drawn leaving after its pass ends, s. */
export const EGRESS_S = 25;
/** How long after its release an aircraft dispenses flares, for show, s: through its break. */
export const BREAK_FLARES_S = 7;

/** How far out, as a share of its reach, an anti-aircraft vehicle sets an aircraft coming in dispensing flares. */
const FLARE_REACH = 1.3;

/** An aircraft on its pass at battle `s`'s time, as the picture draws it: the rules' place, height, heading and bank
 * (src/rules/air.ts flightPose), its health, and whether it is dispensing flares (for show): coming in within
 * FLARE_REACH of a running anti-aircraft vehicle's reach that can climb to it, or in its break after the release. */
export function flightPoseOf(s: Battle, f: Flight, heightAt: (x: number, y: number) => number): AircraftPose {
  const p = flightPose(f, s.time), g = heightAt(p.x, p.y);
  const isBreaking = s.time >= f.releaseAt && s.time - f.releaseAt < BREAK_FLARES_S;
  const isThreatened = s.time < f.releaseAt && s.vehicles.some(v => {
    const aa = typeOf(s.cfg, v).aa;
    if (!aa || v.hp <= 0 || v.along < 0 || !isInBand(aa, p.height)) return false;
    const at = vehiclePlace(s, v);
    return Math.hypot(at.x - p.x, at.y - p.y) <= FLARE_REACH * aa.range;
  });
  const health = (s.airHp[f.asset] ?? 0) / (s.fleet.find(a => a.id === f.asset)?.pass?.hp ?? 1);
  return { id: f.id, asset: f.asset, model: modelOf(s, f.asset), x: p.x, y: p.y, z: g + p.height, ground: g, heading: p.heading, bank: p.bank, health, flares: isBreaking || isThreatened };
}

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
        // On along the rules' own path past its end: the break's turn, then straight, climbing.
        const p = flightPose(f, s.time), g = heightAt(p.x, p.y);
        poses.push({ id, asset: f.asset, model: modelOf(s, f.asset), x: p.x, y: p.y, z: g + p.height, ground: g, heading: p.heading, bank: p.bank, flares: s.time - f.releaseAt < BREAK_FLARES_S, health: Math.max(0.01, (s.airHp[f.asset] ?? 0) / (s.fleet.find(a => a.id === f.asset)?.pass?.hp ?? 1)) });
      }
      return poses;
    },
  };
}
