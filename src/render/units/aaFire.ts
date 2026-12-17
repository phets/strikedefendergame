/**
 * The anti-aircraft guns' fire, subtle and as a crew would fire (in the strike video game; the owner, 2026-12-17: the
 * reach is a line the projector throws, yellow a gun's and purple a launcher's, src/ui/reachLines.ts; "the AAA still
 * fires, so the player can spot it from afar", but in short, occasional bursts, not a constant ring of puffs
 * advertising its range):
 *
 * - **a gun at rest** fires now and then a short burst up into the sky: a few tracer rounds climbing steeply on one
 *   bearing and burning out well inside its reach (they never mark where it ends), a flickering muzzle flash and a
 *   little grey gun smoke at the vehicle, drifting downwind. Many seconds of quiet between bursts, some slots none;
 * - **a gun firing at an aircraft** (`firingAt`, the rules' own fire: its tracer is drawn by flightFx.ts from the
 *   snapshot's `aaGuns`) flashes at the muzzle all the time, its smoke thicker, and dark flak puffs burst round the
 *   aircraft it fires at, left hanging where they burst;
 * - **a launcher** does nothing here: its reach is its line, its shots are the rules' (flightFx.ts).
 *
 * Until 2026-12-17 this file was aaReach.ts: a gun swept a fan of tracer to the reach's edge all the time, dust spurts
 * ringing it and a necklace of flak over it, and a launcher kept ranging shots up (#706, #709). Those showed the reach;
 * the line does now.
 *
 * Every choice at rest (when, which bearing, how many rounds) is a hash of the vehicle and the time, the same every
 * frame; the flak is kept from frame to frame (it hangs where the aircraft was). The rules decide nothing here. The
 * rounds and flashes go to flightFx.ts, the puffs to smoke.ts (each one of the puff atlas's shapes, its seed's,
 * smokeAtlas.ts): no draw of its own.
 *
 * @module
 */

import type { AaPose, AircraftPose, Xyz } from '../view';
import type { FxExtra } from './flightFx';
import { WIND } from './smokeTuning';
import type { LoosePuff } from './smokeTypes';
import type { MetresPerPx } from '../types';

/** A gun's bursts at rest: one chance a `slot` (s) and the share of slots that have one; how long a burst lasts, s
 * (between the pair), and the time between its tracer rounds, s; its climb (rad, between the pair) and its bearing's
 * wander over the burst (rad); a round's flight, s, and how far it climbs before it burns out, a share of the gun's
 * reach (well inside it: the tracer never marks the edge); its drop over the flight, m; its streak, a share of its path
 * (shorter than the rounds' spacing over the flight: apart, each its own glint, never one beam),
 * and its width on the screen, px (thin: a glint far off, not a beam). */
export const BURST = { slot: 9, share: 0.6, last: [0.5, 1.1], spacing: 0.09, climb: [0.5, 1.05], wander: 0.08, flight: 1.4, out: 0.6, drop: 30, streak: 0.025, px: 4 } as const;
/** The muzzle: its flash's size on the screen, px, and the gun's height over the ground, m. */
const MUZZLE = { px: 11, z: 3 } as const;
/** The gun smoke at the vehicle: one puff each `every` s of fire, its life, s, size, m (birth and end), least size on
 * the screen, px, its colour (linear) and density (while it fires at an aircraft, × `engaged`); how fast it rises, m/s,
 * and how far it drifts with the wind (a share of the wind's speed). */
const GUN_SMOKE = { every: 0.14, life: 3.2, from: 1.5, to: 7, px: 3, colour: [0.42, 0.41, 0.39], density: 0.35, engaged: 1.4, rise: 1.2, drift: 1 } as const;
/** The flak round an aircraft under fire: one puff each `every` s of fire, its life, s, size, m (birth and end), least
 * size on the screen, px, colour (linear) and density; how far from the aircraft it bursts, m (each way), and how many
 * are kept at most. */
const FLAK = { every: 0.3, life: 4, from: 4, to: 12, px: 6, colour: [0.13, 0.125, 0.12], density: 0.6, scatter: 45, most: 240 } as const;

/** A seeded number in 0 … 1 from a vehicle's id and two counts. */
const hash = (id: string, a: number, b: number) => {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  const v = Math.sin(h * 0.0001 + a * 12.9898 + b * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

/** `a` + (`b` − `a`) × `s`: a share `s` between a pair. */
const between = (pair: readonly [number, number], s: number) => pair[0] + (pair[1] - pair[0]) * s;

/** Gun `id`'s burst at rest in slot `n`, or null when the slot is quiet: when it starts, s (game time), how long it
 * lasts, s, its bearing (rad, clockwise from north) and its climb (rad). */
export function burstOf(id: string, n: number): { start: number; last: number; az: number; climb: number } | null {
  if (hash(id, n, 1) >= BURST.share) return null;
  const last = between(BURST.last, hash(id, n, 2));
  return { start: n * BURST.slot + hash(id, n, 3) * (BURST.slot - last), last, az: hash(id, n, 4) * 2 * Math.PI, climb: between(BURST.climb, hash(id, n, 5)) };
}

/** A flak puff left hanging where it burst: where, when, its seed. */
interface Flak { x: number; y: number; z: number; t: number; seed: number }

/** The guns' fire: `update` fills `extra` (for flightFx.ts) and `puffs` (for smoke.ts). */
export function createAaFire() {
  const rounds: FxExtra['rounds'][number][] = [], flashes: FxExtra['flashes'][number][] = [], puffs: LoosePuff[] = [];
  const roundPool: { from: Xyz; to: Xyz; alpha: number; px?: number }[] = [], flashPool: { at: Xyz; age: number; px?: number }[] = [], puffPool: LoosePuff[] = [];
  const xyz = (): Xyz => ({ x: 0, y: 0, z: 0 });
  const round = () => { const r = roundPool[rounds.length] ??= { from: xyz(), to: xyz(), alpha: 1 }; rounds.push(r); return r; };
  const flash = (at: Xyz, age: number, px?: number) => { const f = flashPool[flashes.length] ??= { at: xyz(), age: 0 }; Object.assign(f.at, at); f.age = age; f.px = px; flashes.push(f); };
  /** (Every puff here one of the puff atlas's shapes, smokeAtlas.ts: its seed picks it.) */
  const puff = (x: number, y: number, z: number, size: number, f: number, colour: readonly number[], density: number, seed: number) => {
    const p = puffPool[puffs.length] ??= { x: 0, y: 0, z: 0, size: 0, f: 0, colour, density: 0, seed: 0, isShaped: true };
    p.x = x; p.y = y; p.z = z; p.size = size; p.f = f; p.colour = colour; p.density = density; p.seed = seed;
    puffs.push(p);
  };
  // (The flak kept from frame to frame, oldest first, and each gun's last flak slot laid.)
  const flak: Flak[] = [], laid = new Map<string, number>();
  let lastTime = -Infinity;
  const muzzle = xyz(), burst = xyz();

  /** Where a round of a burst of bearing `az` and climb `el` is a share `s` of its flight, into `out`. */
  const roundAt = (g: AaPose, az: number, el: number, s: number, out: Xyz) => {
    const run = BURST.out * g.reach * s;
    out.x = muzzle.x + Math.sin(az) * Math.cos(el) * run;
    out.y = muzzle.y + Math.cos(az) * Math.cos(el) * run;
    out.z = muzzle.z + Math.sin(el) * run - BURST.drop * s * s;
    return out;
  };
  /** Gun smoke at gun `g` from its fire over [from, to] s (game time), seen at `t`. */
  const gunSmoke = (g: AaPose, from: number, to: number, t: number, density: number, metresPerPx: number) => {
    for (let k = Math.ceil(from / GUN_SMOKE.every); k * GUN_SMOKE.every <= to; k++) {
      const age = t - k * GUN_SMOKE.every;
      if (age < 0 || age >= GUN_SMOKE.life) continue;
      const f = age / GUN_SMOKE.life, size = Math.max(GUN_SMOKE.from + (GUN_SMOKE.to - GUN_SMOKE.from) * Math.sqrt(f), GUN_SMOKE.px * metresPerPx);
      const drift = age * GUN_SMOKE.drift;
      puff(muzzle.x + WIND[0] * drift, muzzle.y + WIND[1] * drift, muzzle.z + age * GUN_SMOKE.rise + size * 0.3, size, f, GUN_SMOKE.colour, density, hash(g.id, k, 21));
    }
  };
  /** A gun at rest at game time `t`: its bursts' rounds in flight, flashes and smoke. */
  const atRest = (g: AaPose, t: number, metresPerPx: number) => {
    const now = Math.floor(t / BURST.slot);
    // (This slot's burst and the last one's, while their rounds fly or their smoke hangs.)
    for (let n = now; n >= now - 1 && n >= 0; n--) {
      const b = burstOf(g.id, n);
      if (!b || t < b.start) continue;
      const end = b.start + b.last;
      if (t - end > Math.max(BURST.flight, GUN_SMOKE.life)) continue;
      if (t < end) flash(muzzle, 0.2 + 0.6 * hash(g.id, Math.floor(t * 24), 9), MUZZLE.px);
      for (let k = 0; k * BURST.spacing < b.last; k++) {
        const fired = b.start + k * BURST.spacing, s = (t - fired) / BURST.flight;
        if (s < 0 || s >= 1) continue;
        const az = b.az + (hash(g.id, n, 6) - 0.5) * 2 * BURST.wander * ((k * BURST.spacing) / b.last);
        const rd = round();
        roundAt(g, az, b.climb, Math.max(0, s - BURST.streak), rd.from);
        roundAt(g, az, b.climb, s, rd.to);
        // (Burning out: fading over the last third of its flight.)
        rd.alpha = Math.min(1, 3 * (1 - s));
        rd.px = BURST.px;
      }
      gunSmoke(g, b.start, Math.min(t, end), t, GUN_SMOKE.density, metresPerPx);
    }
  };
  /** Gun `g` firing at aircraft `at` at game time `t`: its muzzle, its smoke and the flak round the aircraft. */
  const engaged = (g: AaPose, at: Xyz | undefined, t: number, metresPerPx: number) => {
    flash(muzzle, 0.15 + 0.5 * hash(g.id, Math.floor(t * 24), 9), MUZZLE.px);
    gunSmoke(g, t - GUN_SMOKE.life, t, t, GUN_SMOKE.density * GUN_SMOKE.engaged, metresPerPx);
    if (!at) return;
    const slot = Math.floor(t / FLAK.every), from = laid.get(g.id) ?? slot - 1;
    for (let k = Math.max(from + 1, slot - 2); k <= slot; k++) {
      const off = (j: number) => (hash(g.id, k, j) - 0.5) * 2 * FLAK.scatter;
      flak.push({ x: at.x + off(31), y: at.y + off(32), z: at.z + off(33) * 0.6, t: k * FLAK.every, seed: hash(g.id, k, 34) });
    }
    laid.set(g.id, slot);
    if (flak.length > FLAK.most) flak.splice(0, flak.length - FLAK.most);
  };

  return {
    /** The rounds at rest and the muzzles' flashes this frame (flightFx.ts). */
    extra: { rounds, sparks: [], trails: [], flashes } as FxExtra,
    /** The gun smoke and the flak this frame (smoke.ts). */
    puffs: puffs as readonly LoosePuff[],
    /** The fire of every gun in `aa` at game time `t`, `aircraft` the aircraft in the air (the ones fired at);
     * `metresPerPx` the metres a screen pixel covers at a point. */
    update(aa: readonly AaPose[], aircraft: readonly AircraftPose[], t: number, metresPerPx: MetresPerPx) {
      rounds.length = flashes.length = puffs.length = 0;
      // (A new battle, or the clock turned back: no flak left over.)
      if (t < lastTime) { flak.length = 0; laid.clear(); }
      lastTime = t;
      for (const g of aa) {
        if (g.kind !== 'gun') continue;
        muzzle.x = g.x; muzzle.y = g.y; muzzle.z = g.z + MUZZLE.z;
        const mpp = metresPerPx(g.x, g.y, g.z);
        if (g.firingAt) engaged(g, aircraft.find(p => p.id === g.firingAt), t, mpp);
        else { laid.delete(g.id); atRest(g, t, mpp); }
      }
      while (flak.length && t - flak[0]!.t >= FLAK.life) flak.shift();
      for (const p of flak) {
        const age = t - p.t;
        if (age < 0) continue;
        const f = age / FLAK.life, size = Math.max(FLAK.from + (FLAK.to - FLAK.from) * Math.sqrt(f), FLAK.px * metresPerPx(p.x, p.y, p.z));
        puff(p.x + WIND[0] * age, p.y + WIND[1] * age, p.z, size, f, FLAK.colour, FLAK.density, p.seed);
        if (age < 0.2) { burst.x = p.x; burst.y = p.y; burst.z = p.z; flash(burst, age / 0.2, 9); }
      }
    },
  };
}
