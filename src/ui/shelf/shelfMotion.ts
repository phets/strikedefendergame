/**
 * The unit shelf's motion (a video game; the owner's notes of 2026-11-29): a picked aircraft lifts off its stand and
 * flies there (a slow roll, pitch and yaw sway, its propellers turning); an aircraft sent off climbs, banks and dives
 * off the screen's bottom edge, and one coming back flies in from below, flares and settles onto its rod; a picked gun
 * traverses its turret and raises its barrel, and kicks back with a puff when it fires; a unit reloading sits low and
 * dim, each round popping in as it seats, and at full the stand flashes brass and the model lifts a hair.
 *
 * Poses only, from the time since each moment: the shelf (src/ui/shelf/shelf.ts) decides the moments from the panels'
 * model and draws them. No allocation per frame: every pose is written into the caller's own.
 *
 * @module
 */

/** A unit's pose on the shelf: its place, m, and its yaw, pitch and roll, rad (applied in that order, YXZ). */
export interface Pose { x: number; y: number; z: number; yaw: number; pitch: number; roll: number }

/** A new pose, zeroed. */
export const pose = (): Pose => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 });

/** The rest in its cut-out: its yaw (the nose along the shelf to the right, as it lies in the foam), pitch and roll, rad
 * (flat: 2026-12-11, the foam shelf; on the walnut stands it was -0.45, 0.08 and 0.12, the nose off to the right and away). */
export const REST = { yaw: -Math.PI / 2, pitch: 0, roll: 0 } as const;

/** The picked aircraft: its lift-off, s; how high it holds over the stand, m; its sway's roll, pitch and yaw, rad, and
 * their rates, Hz (none a multiple of another: never the same figure twice); its bob, m and Hz; its bank. */
export const FLY = { liftS: 0.35, up: 0.035, roll: 0.13, rollHz: 0.31, pitch: 0.05, pitchHz: 0.47, yaw: 0.07, yawHz: 0.19, bob: 0.007, bobHz: 0.83, bank: -0.22 } as const;

/** A flight off the shelf or back to it: how long, s; its path's control points from the seat, m (x along the shelf,
 * y up, z toward the viewer: the picture's bottom edge is about z 0.25 at the shelf's height, so the last point is
 * below the screen); its bank for its turn, rad per rad of yaw a second; the flare's pitch at the end of a return. */
export const FLIGHT = {
  launchS: 1.25, returnS: 1.45,
  launch: [[0, 0, 0], [0, 0.11, 0.01], [0.2, 0.11, 0.12], [0.24, -0.06, 0.7]],
  back: [[-0.22, -0.06, 0.7], [-0.2, 0.12, 0.2], [0, 0.11, 0.0], [0, 0, 0]],
  bank: 0.32, flare: 0.3, trailS: 0.05,
} as const;

/** A gun picked: its aim's time, s, its turret's traverse and its barrel's raise, rad; a shot's kick back, of the
 * barrel's length, and how long it takes to run out again, s; its puff's life, s. */
export const AIM = { s: 0.4, traverse: 0.55, raise: 0.38, kick: 0.18, kickS: 0.3, puffS: 1.6 } as const;

/** A gun's shot at its muzzle and its stand (the owner's choice of 2026-11-29: a flash, a heavier puff, the dust): the
 * flash's life, s, its size at its start and its end, m, and its glow's over its core; the puff's spread, m, forward
 * along the bore and drifting along the shelf, how far each puff hangs under the muzzle, of its size (the raised
 * muzzle stands at the picture's top edge: a puff rising from it was cut flat there), the puffs' size at their birth
 * and their end, m; the dust ring's life, s, its radii (of the stand's base: from, to) on the base's top and on the
 * shelf round it, its height over the shelf, m. */
export const FIRE = {
  flashS: 0.13, flashFrom: 0.05, flashTo: 0.018, glow: 2.2,
  ahead: 0.025, drift: 0.07, hang: 0.4, puffFrom: 0.03, puffTo: 0.12,
  dustS: 0.75, base: [0.4, 1.05], shelf: [0.95, 2.4], dustY: 0.002,
} as const;

/** A shot's flash `dt` s after it: its share of full (at once, then gone over FIRE.flashS); 0 outside. */
export const flashOf = (dt: number): number => (dt < 0 || dt >= FIRE.flashS ? 0 : 1 - ease(dt / FIRE.flashS));
/** A shot's dust `dt` s after it: how far out it has run (0 to 1, fast then slowing) and how thick it is still. */
export const dustOf = (dt: number): { out: number; thick: number } => {
  if (dt < 0 || dt >= FIRE.dustS) return { out: 0, thick: 0 };
  const f = dt / FIRE.dustS;
  return { out: 1 - (1 - f) ** 3, thick: Math.min(1, f * 12) * (1 - f) ** 1.5 };
};

/** Reloading: how low the unit sits, m, and how dark (its paint's share); a round's pop as it seats, its scale over
 * one and its time, s; the ready moment's flash time, s, its brass's brightness over the ring's, and its lift, m. */
export const RELOAD = { low: 0.02, dim: 0.36, pop: 0.6, popS: 0.22, readyS: 0.7, flash: 1.6, lift: 0.012 } as const;

/** `x` eased in and out (0 to 1). */
export const ease = (x: number): number => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
/** A bump over `s` seconds `dt` after its moment: 1 at once, falling to 0; 0 before and after. */
export const decay = (dt: number, s: number): number => (dt < 0 || dt > s ? 0 : (1 - dt / s) ** 2);

/** The cubic Bezier through `p` at `s` along axis `i`, and its slope. */
function bez(p: readonly (readonly number[])[], s: number, i: number): number {
  const u = 1 - s;
  return u * u * u * p[0]![i]! + 3 * u * u * s * p[1]![i]! + 3 * u * s * s * p[2]![i]! + s * s * s * p[3]![i]!;
}
function slope(p: readonly (readonly number[])[], s: number, i: number): number {
  const u = 1 - s;
  return 3 * u * u * (p[1]![i]! - p[0]![i]!) + 6 * u * s * (p[2]![i]! - p[1]![i]!) + 3 * s * s * (p[3]![i]! - p[2]![i]!);
}
/** The heading along `p` at `s` (the nose along the path's level slope: yaw 0 looks down -z). */
const headingAt = (p: readonly (readonly number[])[], s: number): number => Math.atan2(-slope(p, s, 0), -slope(p, s, 2));
/** `a` turned to the nearest of its turns from `ref`. */
const near = (a: number, ref: number): number => a + Math.round((ref - a) / (2 * Math.PI)) * 2 * Math.PI;

/** The flight `which` (off the shelf or back) `t` s after it began, into `out`, from the seat: its place along its path,
 * nose along it, banked into its turn and pitched with its climb or dive (and flaring onto the rod at a return's end).
 * Whether it is still flying. */
export function flightPose(which: 'launch' | 'back', t: number, out: Pose): boolean {
  const p = which === 'launch' ? FLIGHT.launch : FLIGHT.back, T = which === 'launch' ? FLIGHT.launchS : FLIGHT.returnS;
  const k = Math.min(1, Math.max(0, t / T));
  // (A launch leaves slowly and speeds up; a return comes in fast and slows to settle.)
  const s = which === 'launch' ? k * k * (1.6 - 0.6 * k) : 1 - (1 - k) * (1 - k);
  out.x = bez(p, s, 0); out.y = bez(p, s, 1); out.z = bez(p, s, 2);
  // (Near the seat the path stands still or climbs straight: there the nose keeps the stand's own heading.)
  const level = Math.hypot(slope(p, s, 0), slope(p, s, 2)), held = which === 'launch' ? 1 - ease(s / 0.25) : ease((s - 0.78) / 0.22);
  const yaw = level > 1e-4 ? near(headingAt(p, s), REST.yaw) : REST.yaw;
  out.yaw = yaw + (REST.yaw - yaw) * Math.max(held, level > 1e-4 ? 0 : 1);
  const ds = 0.01, s2 = Math.min(1, s + ds), s1 = Math.max(0, s - ds);
  const turn = level > 1e-4 && s2 > s1 ? (near(headingAt(p, s2), yaw) - near(headingAt(p, s1), yaw)) / (s2 - s1) : 0;
  const climb = Math.atan2(slope(p, s, 1), Math.max(1e-4, level));
  out.pitch = REST.pitch * held + (1 - held) * Math.max(-0.7, Math.min(0.5, climb * 0.8)) + (which === 'back' ? FLIGHT.flare * decay(1 - s, 0.28) * ease((s - 0.6) / 0.2) : 0);
  out.roll = REST.roll * held + (1 - held) * Math.max(-0.9, Math.min(0.9, turn * FLIGHT.bank));
  return k < 1;
}

/** The picked aircraft's hold `share` of the way off its stand (0 resting, 1 flying), `t` s on the page's clock, into
 * `out`, from the seat: lifted, banked and swaying. */
export function holdPose(share: number, t: number, out: Pose): void {
  const k = ease(share), w = (hz: number) => Math.sin(t * hz * Math.PI * 2);
  out.x = 0; out.z = 0;
  out.y = k * (FLY.up + w(FLY.bobHz) * FLY.bob);
  out.yaw = REST.yaw + k * w(FLY.yawHz) * FLY.yaw;
  // (A lift-off's nose up, then the sway.)
  out.pitch = REST.pitch + k * (w(FLY.pitchHz) * FLY.pitch + 0.12 * (1 - share) * share * 4);
  out.roll = REST.roll + k * (FLY.bank - REST.roll + w(FLY.rollHz) * FLY.roll);
}

/** A shot's kick: how far back the barrel is, of AIM.kick, `dt` s after it fired (out at once, running out again). */
export const kickOf = (dt: number): number => (dt < 0 || dt > AIM.kickS ? 0 : dt < 0.04 ? dt / 0.04 : 1 - ease((dt - 0.04) / (AIM.kickS - 0.04)));
