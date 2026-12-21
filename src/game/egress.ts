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
import { rocketsOf } from '../rules/pattern';
import { modelOf } from '../rules/shop';
import { weaponOfAsset } from '../rules/step';
import { typeOf, vehiclePlace } from '../rules/vehicles';
import type { Battle, Fall } from '../rules/state';
import type { AircraftPose } from '../contract/snapshot';
import { drawnFlight, drawnLag, gunOpensOf, passLookOf } from './drawnPass';

/** How long an aircraft is drawn leaving after its pass ends, s. */
export const EGRESS_S = 25;
/** How long an aircraft shot down is seen falling, s. */
export const FALL_S = 4;
/** How long after its release an aircraft dispenses flares, for show, s: through its break. */
const BREAK_FLARES_S = 7;

/** How far out, as a share of its reach, an anti-aircraft vehicle sets an aircraft coming in dispensing flares. */
const FLARE_REACH = 1.3;

/** A gun's line for flight `f` while its strike is due (its impacts' first and last along its heading), or none. */
function gunLineOf(s: Battle, f: Flight, heightAt: (x: number, y: number) => number): AircraftPose['gun'] {
  const k = s.strikes.find(q => q.flight === f.id);
  if (!k || !k.impacts.length || passLookOf(s, f) !== 'dive') return undefined;
  const along = (p: { x: number; y: number }) => Math.sin(f.heading) * p.x + Math.cos(f.heading) * p.y;
  const a = k.impacts.reduce((m, p) => (along(p) < along(m) ? p : m)), b = k.impacts.reduce((m, p) => (along(p) > along(m) ? p : m));
  // (Its rockets: the strike's last hits, src/rules/pattern.ts rocketsOf, nearest the line's start first.)
  const n = rocketsOf(weaponOfAsset(s, k.asset).pattern), rockets = k.impacts.slice(k.impacts.length - n).sort((p, q) => along(p) - along(q)).map(p => ({ x: p.x, y: p.y, z: heightAt(p.x, p.y) }));
  return { from: { x: a.x, y: a.y, z: heightAt(a.x, a.y) }, to: { x: b.x, y: b.y, z: heightAt(b.x, b.y) }, at: k.at, ...(n ? { rockets } : {}) };
}

/** An aircraft on its pass at battle `s`'s time, as the picture draws it (src/game/drawnPass.ts: the rules' path, or a
 * gun's dive, or a high bomber drawn low), its health, when its gun opens and its line, and whether it is dispensing
 * flares (for show): coming in within FLARE_REACH of a running anti-aircraft vehicle's reach that can climb to it (the
 * rules' height), or in its break after the release. */
export function flightPoseOf(s: Battle, f: Flight, heightAt: (x: number, y: number) => number): AircraftPose {
  const p = flightPose(f, s.time), d = drawnFlight(s, f, s.time, heightAt);
  // (Its break drawn as late as the picture flies behind the rules: src/game/drawnPass.ts.)
  const broke = f.releaseAt + drawnLag(s, f), isBreaking = s.time >= broke && s.time - broke < BREAK_FLARES_S;
  const isThreatened = s.time < f.releaseAt && s.vehicles.some(v => {
    const aa = typeOf(s.cfg, v).aa;
    if (!aa || v.hp <= 0 || v.along < 0 || !isInBand(aa, p.height)) return false;
    const at = vehiclePlace(s, v);
    return Math.hypot(at.x - p.x, at.y - p.y) <= FLARE_REACH * aa.range;
  });
  const health = (s.airHp[f.asset] ?? 0) / (s.fleet.find(a => a.id === f.asset)?.pass?.hp ?? 1);
  const gun = gunLineOf(s, f, heightAt), gunOpensAt = gunOpensOf(s, f);
  return { id: f.id, asset: f.asset, model: modelOf(s, f.asset), x: d.x, y: d.y, z: d.z, ground: heightAt(d.x, d.y), heading: d.heading, bank: d.bank, pitch: d.pitch, health, flares: isBreaking || isThreatened, ...(gunOpensAt !== undefined ? { gunOpensAt } : {}), ...(gun ? { gun } : {}) };
}

/** The leaving aircraft's poses, frame by frame: keeps each flight last seen, and when one is gone at the end of its
 * pass (not shot down before it), draws it leaving; one shot down, it keeps where the picture drew it then, for its
 * fall (`fallFrom`). */
export function createEgressTracker(heightAt: (x: number, y: number) => number) {
  const seen = new Map<string, Flight>(), leaving = new Map<string, Flight>(), downed = new Map<string, { x: number; y: number; height: number; heading: number }>();
  return {
    /** The poses of the aircraft leaving at battle `s`'s time. */
    of(s: Battle): AircraftPose[] {
      const now = new Set(s.flights.map(f => f.id));
      for (const [id, f] of seen) {
        // Gone at its pass's end: leaving. Gone before it: shot down (the rules take a downed flight away at once).
        if (!now.has(id) && s.time >= f.endAt) leaving.set(id, f);
        const fall = s.falls.filter(q => q.asset === f.asset && q.t >= f.t0).pop();
        if (!now.has(id) && s.time < f.endAt && fall) { const d = drawnFlight(s, f, fall.t, heightAt); downed.set(`${fall.asset}:${fall.t}`, { x: d.x, y: d.y, height: d.z - heightAt(d.x, d.y), heading: d.heading }); }
        if (!now.has(id)) seen.delete(id);
      }
      for (const f of s.flights) seen.set(f.id, f);
      const poses: AircraftPose[] = [];
      for (const [id, f] of leaving) {
        const age = s.time - f.endAt;
        if (age > EGRESS_S || age < 0) { leaving.delete(id); continue; }
        // On along the rules' own path past its end: the break's turn, then straight, climbing.
        const p = drawnFlight(s, f, s.time, heightAt);
        poses.push({ id, asset: f.asset, model: modelOf(s, f.asset), x: p.x, y: p.y, z: p.z, ground: heightAt(p.x, p.y), heading: p.heading, bank: p.bank, pitch: p.pitch, ...(gunOpensOf(s, f) !== undefined ? { gunOpensAt: gunOpensOf(s, f) } : {}), flares: s.time - f.releaseAt - drawnLag(s, f) < BREAK_FLARES_S, health: Math.max(0.01, (s.airHp[f.asset] ?? 0) / (s.fleet.find(a => a.id === f.asset)?.pass?.hp ?? 1)) });
      }
      return poses;
    },
    /** Where the picture drew the aircraft of fall `fl` when it was shot down (its height over the ground there), or
     * the rules' place when it was not seen. */
    fallFrom(fl: Fall): { x: number; y: number; height: number; heading: number } {
      return downed.get(`${fl.asset}:${fl.t}`) ?? fl;
    },
  };
}
