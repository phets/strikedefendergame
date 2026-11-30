/**
 * Aircraft on a pass and the enemy's anti-aircraft (a video game's rules; stage 2 step 1). An aircraft asset flies
 * each strike itself: it appears on the line the player drew, `speed × (toImpact − fall)` metres behind the pattern's
 * start, flies straight along it at its height, lets its load go `fall` seconds before the impact, then breaks away: a
 * hard banked turn to one side with a climb (BREAK), and leaves `runOut` metres of flight past the pattern. The break is
 * the rules' own path, so the anti-aircraft fires at the aircraft where it is seen and the forecast follows it. Anti-aircraft vehicles fire at the nearest aircraft within their reach and ceiling: a gun's damage
 * flows each second it has a target, a missile's comes as one hit each reload. No dice: the damage is the balance
 * table's. An aircraft keeps its damage for the mission; at zero it is destroyed and removed, and drops nothing if it
 * had not let go yet. Pure; stepped by src/rules/battle.ts.
 *
 * @module
 */
import type { Laid, XY } from './pattern';

/** An aircraft asset's pass (src/balance.json `assets[].pass`): its height above the ground, m, its speed, m/s, how long
 * its load falls, s, how far it flies on past the pattern, m, its hit points, and the share of the break's climb it
 * flies (1 when absent; 0 stays at its height, under the missile launchers' floor). */
export interface PassSpec { height: number; speed: number; fall: number; runOut: number; hp: number; climb?: number;
  /** The share of a gun's damage it takes, 1 when absent (the owner, 2026-11-30, R2: "guns do half damage to the
   * PIG"; its path A's first node sets 0.5). */
  gunShare?: number;
  /** How long it hovers over its launch point after its missiles strike, s, waiting for the next call (0 or absent:
   * it breaks away at once). The COBRA's path A step 2 (R4, the owner, 2026-11-30: "hovers and fights"). */
  hover?: number }

/** An anti-aircraft weapon (src/balance.json `types[].aa`): a gun (damage each second it has a target) or a missile
 * (one hit each reload); its reach on the ground, its ceiling and its floor (the least height it engages, 0 when
 * absent), m. */
export type AaSpec =
  | { kind: 'gun'; range: number; ceiling: number; floor?: number; dps: number }
  | { kind: 'missile'; range: number; ceiling: number; floor?: number; damage: number; reload: number };

/** An aircraft on its pass: which asset, where it came in (m), its heading, speed and height, when it was ordered,
 * when it lets go and when it leaves (game time, s). */
export interface Flight { id: string; asset: string; from: XY; heading: number; speed: number; height: number; t0: number; releaseAt: number; endAt: number;
  /** Its break after the release: to the right (1) or the left (−1) of its heading. */
  side: 1 | -1;
  /** The share of the break's climb it flies (its pass's `climb`; 1 when absent). */
  climb?: number;
  /** Until when it hovers over its release point (game time, s): from the release it holds still there, at its height,
   * then breaks away as it would have at the release (its `endAt` that much later). Absent: no hover. */
  holdUntil?: number }

/** The break after the release: begun `delay` s after it, a turn at `rate` rad/s through `turn` rad, rolled to `bank`
 * rad (in and out over `roll` s), and a climb from the release on, `climb` m/s at first, `gain` m/s more each second. */
export const BREAK = { delay: 0.4, rate: 0.3, turn: Math.PI / 2, bank: 1.2, roll: 0.8, climb: 15, gain: 6 } as const;

/** Where a flight is at time `t` and how: its place (m, the area's frame), its height above the ground, m, its heading
 * (rad, clockwise from north) and its bank (rad, right wing down positive). Straight until the break, then the turn,
 * then straight on the new heading; climbing from the release. */
export function flightPose(f: Flight, at: number): { x: number; y: number; height: number; heading: number; bank: number } {
  // A hover holds the pose of the release, then the break goes on as from the release.
  const hold = Math.max(0, (f.holdUntil ?? f.releaseAt) - f.releaseAt), t = at <= f.releaseAt ? at : Math.max(f.releaseAt, at - hold);
  const tb = f.releaseAt + BREAK.delay, straight = f.speed * (Math.min(t, tb) - f.t0);
  let x = f.from.x + Math.sin(f.heading) * straight, y = f.from.y + Math.cos(f.heading) * straight, heading = f.heading, bank = 0;
  if (t > tb) {
    const T = BREAK.turn / BREAK.rate, tau = Math.min(t - tb, T), r = f.speed / BREAK.rate, a = BREAK.rate * tau;
    // The arc in the frame of the heading at the break: forward r·sin a, across r·(1 − cos a) to the break's side.
    const fwd = r * Math.sin(a), across = f.side * r * (1 - Math.cos(a));
    x += Math.sin(f.heading) * fwd + Math.cos(f.heading) * across;
    y += Math.cos(f.heading) * fwd - Math.sin(f.heading) * across;
    heading = f.heading + f.side * a;
    const on = f.speed * Math.max(0, t - tb - T);
    x += Math.sin(heading) * on; y += Math.cos(heading) * on;
    bank = f.side * BREAK.bank * Math.min(1, (t - tb) / BREAK.roll, Math.max(0, (tb + T - t) / BREAK.roll));
  }
  const up = Math.max(0, t - f.releaseAt);
  return { x, y, height: f.height + (f.climb ?? 1) * (BREAK.climb * up + 0.5 * BREAK.gain * up * up), heading, bank };
}

/** The flight for asset `asset` ordered at `now` on the pattern `laid`, its hits due at `impactAt`. */
export function flightOf(id: string, asset: string, p: PassSpec, laid: Laid, now: number, impactAt: number): Flight {
  const releaseAt = impactAt - p.fall;
  return flightTo(id, asset, p, laid.start, laid.heading, now, releaseAt, laid.length + p.runOut);
}

/** A flight that is over `at` (m) on `heading` at `releaseAt`, ordered at `now`, and flies on `after` metres past it
 * before it leaves (a guided missile's launch: it turns away at once). */
export function flightTo(id: string, asset: string, p: PassSpec, at: XY, heading: number, now: number, releaseAt: number, after: number): Flight {
  const back = p.speed * Math.max(0, releaseAt - now);
  const from = { x: at.x - Math.sin(heading) * back, y: at.y - Math.cos(heading) * back };
  return { id, asset, from, heading, speed: p.speed, height: p.height, t0: now, releaseAt, endAt: releaseAt + after / p.speed, side: 1, ...(p.climb !== undefined ? { climb: p.climb } : {}) };
}

/** Where a flight is at time `t` (m, the area's frame; its height above the ground there is flightHeight). */
export function flightAt(f: Flight, t: number): XY {
  const p = flightPose(f, t);
  return { x: p.x, y: p.y };
}

/** A flight's height above the ground at time `t`, m (its pass's, then climbing from the release). */
export const flightHeight = (f: Flight, t: number): number => flightPose(f, t).height;

/** Where a flight leaves the picture (its end), m. */
export const flightEnd = (f: Flight): XY => flightAt(f, f.endAt);

/** Whether an anti-aircraft weapon at `at` reaches a flight at `p` (the flight's height between its floor and its
 * ceiling). */
export const reaches = (aa: AaSpec, at: XY, p: XY, height: number): boolean => isInBand(aa, height) && Math.hypot(p.x - at.x, p.y - at.y) <= aa.range;

/** Whether a height lies between an anti-aircraft weapon's floor and its ceiling. */
export const isInBand = (aa: AaSpec, height: number): boolean => height <= aa.ceiling && height >= (aa.floor ?? 0);
