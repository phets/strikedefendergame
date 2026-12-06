/**
 * How the picture flies an aircraft's pass where it reads better than the rules' straight, level line (a video game;
 * the owner's play notes of 2026-11-27, relayed by the lead): for the picture only; the rules are only read.
 *
 * - **A gun pass** (a strafe, the A-10's): it rolls in, dives at DIVE.angle toward the line, and its gun opens
 *   DIVE.slant m from the line's start, DIVE.tof s before the first hit (`gunOpensAt`: the time agreed with the sound
 *   expert, so the muzzle fire and the gun's sound start together). It fires for DIVE.burst s, then pulls up and climbs
 *   away over the line. It is drawn on the rules' track at their speed, a fixed time behind them, so that it is where
 *   it fires from when the gun opens.
 * - **A high bomber** (a pass at HIGH.over m or more: the B-52's 3,000 m is above the game camera): drawn HIGH.drawn m
 *   over the ground, its load's `fall` less HIGH.ahead s behind the rules' track: it crosses over the target HIGH.ahead s
 *   before its bombs land, and they walk in behind it (bombs keep most of its speed as they fall, and trail it).
 * - **Anything else**: the rules' own path (src/rules/air.ts flightPose).
 *
 * What the anti-aircraft can reach is still decided at the rules' place and height; its fire is drawn to the drawn
 * aircraft.
 *
 * @module
 */
import { flightPose, type Flight, type PassSpec } from '../rules/air';
import type { AssetSpec } from '../rules/spec';
import type { Battle } from '../rules/state';

/** The gun pass:
 * - its dive angle, rad;
 * - the slant range the gun opens at, m;
 * - how long before the first hit it opens (its rounds' time of flight), s;
 * - how long it fires, s;
 * - how long the dive lasts before the gun opens, s;
 * - the push-over's length, m;
 * - how long the pull-up takes, s;
 * - the climb it pulls up to, rad;
 * - the roll-in's bank, rad;
 * - the least height over the ground under it, m. */
export const DIVE = { angle: (15 * Math.PI) / 180, slant: 450, tof: 0.4, burst: 1, dive: 3, pushM: 90, pull: 1.6, climb: (14 * Math.PI) / 180, roll: 0.9, floor: 40 } as const;
/** A high bomber: the least pass height drawn lower, m; the height it is drawn at over the ground, m; and how long
 * before its bombs land it is over the target, s (clear of their fireballs, so it is seen). */
export const HIGH = { over: 1500, drawn: 260, ahead: 4 } as const;

/** How the picture flies a pass. */
type PassLook = 'dive' | 'low' | 'level';

/** An aircraft's drawn place (z above sea level, m), heading and bank (rad, as flightPose), and pitch (rad, nose up
 * positive). */
interface DrawnPose { x: number; y: number; z: number; heading: number; bank: number; pitch: number }

/** Flight `f`'s asset in battle `s`: in the fleet, else its type's row in the roster (as src/rules/battle.ts modelOf). */
const assetOf = (s: Battle, f: Flight): AssetSpec | undefined =>
  s.fleet?.find(q => q.id === f.asset) ?? s.cfg?.assets.find(q => q.id === f.asset || f.asset.startsWith(`${q.id}-`));

/** How the picture flies flight `f` of battle `s`: a dive for a gun (a strafe pattern), low for a high bomber. */
export function passLookOf(s: Battle, f: Flight): PassLook {
  const a = assetOf(s, f);
  if (a?.weapon.pattern.shape === 'strafe') return 'dive';
  return f.height >= HIGH.over ? 'low' : 'level';
}

/** When a gun pass's gun opens, game s: DIVE.tof before its first hit (its release, then its load's `fall`). */
const gunOpensAt = (f: Flight, pass: PassSpec | undefined): number => f.releaseAt + Math.max(DIVE.tof, pass?.fall ?? 0) - DIVE.tof;

/** How far behind the rules' track the picture flies, s: a gun pass so that it is DIVE.slant from the line's start (the
 * rules' place at the release) when its gun opens; a high bomber over the target HIGH.ahead s before its load lands. */
const lagOf = (look: PassLook, f: Flight, pass: PassSpec | undefined): number =>
  look === 'dive' ? gunOpensAt(f, pass) - f.releaseAt + (DIVE.slant * Math.cos(DIVE.angle)) / Math.max(1, f.speed) : look === 'low' ? Math.max(0, (pass?.fall ?? 0) - HIGH.ahead) : 0;

/** The dive's height over the aim at `d` m before it (the push-over rounded over DIVE.pushM m at the dive's start `dS`). */
function diveRise(d: number, dS: number): number {
  const w = DIVE.pushM / 2, k = Math.tan(DIVE.angle);
  if (d <= dS - w) return k * d;
  if (d >= dS + w) return k * dS;
  return k * (d - (d - dS + w) ** 2 / (4 * w));
}

/** A gun pass's drawn height (above sea level) at time `t`, its gun opening at `open` over an aim at `zAim`: the dive,
 * then the pull-up from the burst's end. */
function diveZ(speed: number, open: number, t: number, zAim: number): number {
  const k = Math.tan(DIVE.angle), d0 = DIVE.slant * Math.cos(DIVE.angle), dS = d0 + speed * DIVE.dive, te = open + DIVE.burst;
  if (t <= te) return zAim + diveRise(d0 + speed * (open - t), dS);
  const zEnd = zAim + diveRise(d0 - speed * DIVE.burst, dS), a = -speed * k, b = speed * Math.tan(DIVE.climb), s = t - te;
  // Its climb rate from the dive's to the climb's over DIVE.pull s, then held.
  return s < DIVE.pull ? zEnd + a * s + ((b - a) * s * s) / (2 * DIVE.pull) : zEnd + ((a + b) * DIVE.pull) / 2 + b * (s - DIVE.pull);
}

/** Where the picture draws flight `f` (look `look`, pass `pass`) at time `t`; `heightAt` the drawn ground. */
function drawnAt(f: Flight, look: PassLook, pass: PassSpec | undefined, t: number, heightAt: (x: number, y: number) => number): DrawnPose {
  const lag = lagOf(look, f, pass), open = gunOpensAt(f, pass), aim = flightPose(f, f.releaseAt), zAim = heightAt(aim.x, aim.y);
  const zOf = (u: number) => {
    const p = flightPose(f, u - lag), g = heightAt(p.x, p.y);
    if (look === 'level') return g + p.height;
    if (look === 'low') return g + HIGH.drawn + (p.height - f.height);
    // (Its own climb after the pull-up, never under the floor; the rules' height is not drawn for a dive.)
    return Math.max(diveZ(f.speed, open, u, zAim), g + DIVE.floor);
  };
  const p = flightPose(f, t - lag), z = zOf(t), h = 0.05;
  const pitch = Math.atan2(zOf(t + h) - zOf(t - h), 2 * h * Math.max(1, f.speed));
  // The roll-in: a quick bank and back as it pushes over into the dive.
  const half = DIVE.pushM / Math.max(1, f.speed), u = (t - (open - DIVE.dive) + half) / (2 * half);
  const roll = look === 'dive' && u > 0 && u < 1 ? DIVE.roll * Math.sin(Math.PI * u) : 0;
  return { x: p.x, y: p.y, z, heading: p.heading, bank: p.bank + roll, pitch };
}

/** The pass spec of flight `f`'s asset in battle `s`. */
const passOf = (s: Battle, f: Flight): PassSpec | undefined => assetOf(s, f)?.pass;

/** Where the picture draws flight `f` of battle `s` at time `t`. */
export function drawnFlight(s: Battle, f: Flight, t: number, heightAt: (x: number, y: number) => number): DrawnPose {
  return drawnAt(f, passLookOf(s, f), passOf(s, f), t, heightAt);
}

/** How far behind the rules' track the picture flies flight `f` of battle `s`, s (its break and its flares that long
 * after the rules'). */
export const drawnLag = (s: Battle, f: Flight): number => lagOf(passLookOf(s, f), f, passOf(s, f));

/** When flight `f`'s gun opens (gunOpensAt) if it is a gun pass, else undefined. */
export const gunOpensOf = (s: Battle, f: Flight): number | undefined => (passLookOf(s, f) === 'dive' ? gunOpensAt(f, passOf(s, f)) : undefined);
