/**
 * Our ground units' fire in the world (the lead, 2026-11-26: "unit fire shown in the scene: the TOW's streak reused from
 * the flight effects, a muzzle flash and tracer for the tank"), from the snapshot's `unitShots` (the rules' own shots:
 * what fired, at what, when; the picture decides nothing):
 *
 * - **a TOW** (the Bradley's): a flash and a puff of back-blast at its launcher, the missile flying slow and low to its
 *   target, wobbling a little on its wire, with a small bright head and a trail of smoke puffs (sized in metres, so it
 *   never balloons near the camera) that thicken, drift downwind and fade, a flash where it hits; the launcher is raised
 *   while a shot of its is in the air or its trail still hangs (`raised`, lookUnits.ts);
 * - **a gun** (the tank's): a muzzle flash at its barrel's tip and a burst of dust in front of it, a tracer streaking
 *   to the target over a faint thread of smoke gone a moment after, a flash and a burst of dust where it strikes; its gun kicked back (`recoilOf`, lookUnits.ts). Seen at
 *   the front's overview (the lead, R2: "a tank's shot wasn't clearly visible"): the lines stand 120 m apart, so a
 *   round at its true speed is gone in a few frames; the picture flies each at least GUN.minFlight s, its streak a
 *   share of the way.
 *
 * The rounds, trails and flashes go to flightFx.ts (its `extra`), the puffs to smoke.ts: no draw of its own.
 *
 * @module
 */

import type { UnitPose, UnitShot, Xyz } from '../view';
import type { FxExtra } from './flightFx';
import { WIND } from './smokeTuning';
import type { LoosePuff } from './smokeTypes';

/** A TOW: its speed, m/s (slower than a real one, ~280, to be seen); its height over the ground in flight, m; its trail's
 * life, s, stretches and width, px; the launcher's height over the ground, m. */
const TOW = { speed: 170, height: 3.5, trail: 7, launcher: 3.2 } as const;
/** A TOW's smoke: a puff every this many metres of its path, each's size (m, birth and end), density and colour
 * (linear); its wobble on the wire, m, and how many swings over its flight. */
const TRAIL = { every: 2, from: 1.1, to: 4, density: 0.85, colour: [0.86, 0.86, 0.84], wobble: 1.6, swings: 3.5 } as const;
/** A gun: its tracer's speed, m/s, the least time the picture flies a round, s, its streak's length, m, and at the
 * most a share of the way (short: a long one read as a white stick), its width, px; the muzzle's height over the
 * ground and its reach ahead of the hull's middle, m (the barrel's tip, turned at the target); its kick back, m, and
 * for how long, s. */
const GUN = { speed: 1400, minFlight: 0.3, streak: 10, streakShare: 0.15, px: 3, muzzle: 2.6, ahead: 5, kick: 0.6, kickS: 0.35 } as const;
/** Its tracer's colour (linear): a warm white-orange, the round a fast bright streak. */
const GUN_RGB = [1, 0.62, 0.3] as const;
/** A gun round's thread of smoke behind it (the lead on the first look: "a thick solid white ribbon, like a beam";
 * it should read as a fast shot): how long it lasts after the strike, s, its width and widening, px, and its most
 * strength. Eaten from the muzzle end first, soft, and gone within GUN_TRAIL.s of the strike. */
const GUN_TRAIL = { s: 0.4, px: 0.7, grow: 0.8, alpha: 0.22 } as const;
/** A flash's life, s, and size on the screen, px (the muzzle's, a launch's, a hit's). */
const FLASH = { life: 0.3, muzzle: 48, launch: 30, hit: 34 } as const;
/** The smoke at a shot (a TOW's back-blast, the gun's muzzle dust): its life, s, size (m, birth and end), colour (linear)
 * and puffs. */
const BLAST = { life: 2.5, from: 3, to: 10, colour: [0.6, 0.56, 0.48], puffs: 3 } as const;
/** How far in front of the gun its muzzle dust rises, m (clear of the scrape's parapet). */
const DUST_AHEAD = 10;
/** How long after its shot a unit's launcher stays raised, s (its missile's flight and the trail hanging); how near its
 * shot's `from` a unit stands to be the one that fired, m (when the shot does not name it). */
const RAISED_S = 8, SAME_PLACE = 6;
/** How long a shot is drawn after its time, s: a TOW's flight (the picture's) and its trail outlast the rules' 3 s. */
const KEEP_S = 16;

/** The fire layer: `update` fills `extra` (flightFx.ts) and `puffs` (smoke.ts), and says which launchers are raised. */
export function createUnitFire() {
  const rounds: { from: Xyz; to: Xyz; alpha: number; px?: number; rgb?: readonly [number, number, number] }[] = [], sparks: { at: Xyz }[] = [];
  const trails: { from: Xyz; to: Xyz; age: number; px?: number; alpha?: number; grow?: number }[] = [], flashes: { at: Xyz; age: number; px?: number }[] = [];
  const puffs: LoosePuff[] = [], raisedAt: Xyz[] = [], raisedIds = new Set<string>();
  /** Each gun fired in the last GUN.kickS s: its unit's id and the shot's age, s. */
  const kicks = new Map<string, number>();
  /** Every shot seen, by its time and place, drawn until KEEP_S after it (the snapshot keeps each only 3 s). */
  const seen = new Map<string, UnitShot>();
  const xyz = (p: Xyz, dz = 0): Xyz => ({ x: p.x, y: p.y, z: p.z + dz });
  /** The point a share `s` of the way from `a` to `b`. */
  const along = (a: Xyz, b: Xyz, s: number): Xyz => ({ x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s, z: a.z + (b.z - a.z) * s });
  const blast = (at: Xyz, age: number, seed: number) => {
    if (age > BLAST.life) return;
    const f = age / BLAST.life;
    for (let k = 0; k < BLAST.puffs; k++) {
      const ox = Math.sin(seed * 7 + k * 2.1) * 2, oy = Math.cos(seed * 5 + k * 1.7) * 2;
      puffs.push({ x: at.x + ox, y: at.y + oy, z: at.z + 1 + age * 1.5, size: BLAST.from + (BLAST.to - BLAST.from) * Math.sqrt(f), f, colour: BLAST.colour, density: 0.7, seed: (seed * 13 + k) % 1 });
    }
  };
  const tow = (sh: UnitShot, age: number) => {
    const from = xyz(sh.from, TOW.launcher), to = xyz(sh.to, 1.5), run = Math.hypot(to.x - from.x, to.y - from.y);
    const flight = run / TOW.speed, head = Math.min(1, age / flight), side = { x: -(to.y - from.y) / Math.max(1, run), y: (to.x - from.x) / Math.max(1, run) };
    // (Flying low, a little above the line between launcher and target, swinging gently on its wire, the swing
    // fading as it nears the target.)
    const path = (s: number) => {
      const p = along(from, to, s), w = Math.sin(s * TRAIL.swings * 2 * Math.PI + sh.t) * TRAIL.wobble * Math.sin(Math.PI * Math.min(1, s * 1.2));
      p.x += side.x * w; p.y += side.y * w; p.z += Math.sin(Math.PI * s) * TOW.height + 0.4 * w;
      return p;
    };
    if (age < RAISED_S) { if (sh.unit) raisedIds.add(sh.unit); else raisedAt.push(sh.from); }
    if (age < FLASH.life) flashes.push({ at: from, age: age / FLASH.life, px: FLASH.launch });
    blast(from, age, sh.t % 1);
    // Its smoke: a puff every TRAIL.every metres it has flown, born as it passed, thickening, drifting, fading.
    const steps = Math.max(2, Math.ceil(run / TRAIL.every));
    for (let j = 0; j <= steps; j++) {
      const s = j / steps;
      if (s > head) break;
      const a = age - s * flight;
      if (a > TOW.trail) continue;
      const f = Math.max(0, a) / TOW.trail, p = path(s);
      puffs.push({ x: p.x + WIND[0] * a * 0.6, y: p.y + WIND[1] * a * 0.6, z: p.z + a * 0.25, size: TRAIL.from + (TRAIL.to - TRAIL.from) * Math.sqrt(f), f, colour: TRAIL.colour, density: TRAIL.density, seed: (j * 0.137 + sh.t) % 1 });
    }
    if (head < 1) sparks.push({ at: path(head) });
    else if (age - flight < FLASH.life) flashes.push({ at: to, age: (age - flight) / FLASH.life, px: FLASH.hit });
  };
  const gun = (sh: UnitShot, age: number) => {
    const base = xyz(sh.from, GUN.muzzle), to = xyz(sh.to, 1.5), whole = Math.max(1, Math.hypot(to.x - base.x, to.y - base.y));
    // (From the barrel's tip: the turret turned at the target, its gun reaching GUN.ahead m out.)
    const from = along(base, to, Math.min(0.5, GUN.ahead / whole)), run = Math.hypot(to.x - from.x, to.y - from.y);
    const flight = Math.max(GUN.minFlight, run / GUN.speed), s = age / flight, streak = Math.max(GUN.streak, run * GUN.streakShare);
    if (sh.unit && age < GUN.kickS) kicks.set(sh.unit, age);
    if (age < FLASH.life) flashes.push({ at: from, age: age / FLASH.life, px: FLASH.muzzle });
    // (Its dust out in front, beyond the parapet the vehicle sits behind.)
    const ahead = along(from, to, Math.min(0.5, DUST_AHEAD / Math.max(1, run)));
    blast({ x: ahead.x, y: ahead.y, z: sh.from.z }, age, sh.t % 1);
    const life = flight + GUN_TRAIL.s;
    if (age < life) trails.push({ from: along(from, to, (age / life) ** 2), to: s < 1 ? along(from, to, s) : to, age: Math.max(0, age - flight) / GUN_TRAIL.s, px: GUN_TRAIL.px, grow: GUN_TRAIL.grow, alpha: GUN_TRAIL.alpha });
    if (s < 1) { rounds.push({ from: along(from, to, Math.max(0, s - streak / Math.max(1, run))), to: along(from, to, s), alpha: 1, px: GUN.px, rgb: GUN_RGB }); sparks.push({ at: along(from, to, s) }); }
    else {
      // Where it strikes: a flash, and dust thrown up off the target.
      if (age - flight < FLASH.life) flashes.push({ at: to, age: (age - flight) / FLASH.life, px: FLASH.hit });
      blast({ x: to.x, y: to.y, z: sh.to.z }, age - flight, (sh.t * 7.3) % 1);
    }
  };
  return {
    /** Forgets the last battle's trails and what it saw (a restart: the battle's clock back at its start, the same ids
     * again; kept, the last battle's points were drawn in the new one, a white tube across the sky). */
    restart() { seen.clear(); raisedIds.clear(); raisedAt.length = 0; kicks.clear(); },
    /** The fire's rounds, trails and flashes this frame (flightFx.ts). */
    extra: { rounds, sparks, trails, flashes } as FxExtra,
    /** The back-blast and muzzle dust this frame (smoke.ts). */
    puffs: puffs as readonly LoosePuff[],
    /** Whether `u`'s launcher is raised (a TOW of its in the air or its trail hanging). */
    isRaised: (u: UnitPose) => raisedIds.has(u.id) || raisedAt.some(p => Math.hypot(p.x - u.x, p.y - u.y) < SAME_PLACE),
    /** How far `u`'s gun is kicked back now, m: GUN.kick at its shot, back home over GUN.kickS s. */
    recoilOf: (u: UnitPose) => { const a = kicks.get(u.id); return a === undefined ? 0 : GUN.kick * (1 - a / GUN.kickS) ** 2; },
    /** The fire of `shots` (and of those seen before, until KEEP_S after each) at game time `t`. */
    update(shots: readonly UnitShot[], t: number) {
      rounds.length = sparks.length = trails.length = flashes.length = puffs.length = raisedAt.length = 0;
      raisedIds.clear(); kicks.clear();
      for (const sh of shots) seen.set(`${sh.t}:${sh.from.x}:${sh.from.y}`, sh);
      for (const [key, sh] of seen) {
        const age = t - sh.t;
        if (age > KEEP_S || age < -1) { seen.delete(key); continue; }
        if (age < 0) continue;
        (sh.weapon === 'tow' ? tow : gun)(sh, age);
      }
    },
  };
}
