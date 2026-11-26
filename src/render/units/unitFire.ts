/**
 * Our ground units' fire in the world (the lead, 2026-11-26: "unit fire shown in the scene: the TOW's streak reused from
 * the flight effects, a muzzle flash and tracer for the tank"), from the snapshot's `unitShots` (the rules' own shots:
 * what fired, at what, when; the picture decides nothing):
 *
 * - **a TOW** (the Bradley's): a flash and a puff of back-blast at its launcher, the missile flying slow and low to its
 *   target with a bright head and a white trail that hangs and thins, a flash where it hits; the launcher is raised
 *   while a shot of its is in the air or its trail still hangs (`raised`, lookUnits.ts);
 * - **a gun** (the tank's): a muzzle flash and a burst of dust in front of the muzzle, a tracer streaking to the target,
 *   a spark where it strikes.
 *
 * The rounds, trails and flashes go to flightFx.ts (its `extra`), the puffs to smoke.ts: no draw of its own.
 *
 * @module
 */

import type { UnitShot, Xyz } from '../view';
import type { FxExtra } from './flightFx';
import type { LoosePuff } from './smoke';

/** A TOW: its speed, m/s (slower than a real one, ~280, to be seen); its height over the ground in flight, m; its trail's
 * life, s, stretches and width, px; the launcher's height over the ground, m. */
const TOW = { speed: 170, height: 3.5, trail: 7, steps: 18, px: 4, launcher: 3.2 } as const;
/** A gun: its tracer's speed, m/s, streak (a share of its path) and width, px; the muzzle's height over the ground, m. */
const GUN = { speed: 1400, streak: 0.12, px: 5, muzzle: 2.6 } as const;
/** A flash's life, s, and size on the screen, px (the muzzle's, a launch's, a hit's). */
const FLASH = { life: 0.3, muzzle: 26, launch: 22, hit: 30 } as const;
/** The smoke at a shot (a TOW's back-blast, the gun's muzzle dust): its life, s, size (m, birth and end), colour (linear)
 * and puffs. */
const BLAST = { life: 2.5, from: 2, to: 7, colour: [0.55, 0.52, 0.47], puffs: 3 } as const;
/** How long after its shot a unit's launcher stays raised, s (its missile's flight and the trail hanging). */
const RAISED_S = 8;

/** The fire layer: `update` fills `extra` (flightFx.ts) and `puffs` (smoke.ts), and says which launchers are raised. */
export function unitFire() {
  const rounds: { from: Xyz; to: Xyz; alpha: number; px?: number }[] = [], sparks: { at: Xyz }[] = [];
  const trails: { from: Xyz; to: Xyz; age: number; px?: number }[] = [], flashes: { at: Xyz; age: number; px?: number }[] = [];
  const puffs: LoosePuff[] = [], raised = new Set<string>();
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
    const flight = run / TOW.speed, head = Math.min(1, age / flight);
    // (Flying low: a little above the line between launcher and target.)
    const path = (s: number) => { const p = along(from, to, s); p.z += Math.sin(Math.PI * s) * TOW.height; return p; };
    if (age < RAISED_S) raised.add(sh.unit);
    if (age < FLASH.life) flashes.push({ at: from, age: age / FLASH.life, px: FLASH.launch });
    blast(from, age, sh.t % 1);
    for (let j = 0; j < TOW.steps; j++) {
      const s0 = j / TOW.steps, s1 = Math.min(head, (j + 1) / TOW.steps);
      if (s0 >= head) break;
      const a = age - s1 * flight;
      if (a > TOW.trail) continue;
      trails.push({ from: path(s0), to: path(s1), age: Math.max(0, a) / TOW.trail, px: TOW.px });
    }
    if (head < 1) sparks.push({ at: path(head) });
    else if (age - flight < FLASH.life) flashes.push({ at: to, age: (age - flight) / FLASH.life, px: FLASH.hit });
  };
  const gun = (sh: UnitShot, age: number) => {
    const from = xyz(sh.from, GUN.muzzle), to = xyz(sh.to, 1.5), run = Math.hypot(to.x - from.x, to.y - from.y);
    const flight = Math.max(0.05, run / GUN.speed), s = age / flight;
    if (age < FLASH.life) flashes.push({ at: from, age: age / FLASH.life, px: FLASH.muzzle });
    blast({ x: from.x, y: from.y, z: sh.from.z }, age, sh.t % 1);
    if (s < 1) rounds.push({ from: along(from, to, Math.max(0, s - GUN.streak)), to: along(from, to, s), alpha: 1, px: GUN.px });
    else if (age - flight < FLASH.life) flashes.push({ at: to, age: (age - flight) / FLASH.life, px: FLASH.hit * 0.7 });
  };
  return {
    /** The fire's rounds, trails and flashes this frame (flightFx.ts). */
    extra: { rounds, sparks, trails, flashes } as FxExtra,
    /** The back-blast and muzzle dust this frame (smoke.ts). */
    puffs: puffs as readonly LoosePuff[],
    /** Whether unit `id`'s launcher is raised (a TOW of its in the air or its trail hanging). */
    isRaised: (id: string) => raised.has(id),
    /** The fire of `shots` at game time `t`. */
    update(shots: readonly UnitShot[], t: number) {
      rounds.length = sparks.length = trails.length = flashes.length = puffs.length = 0;
      raised.clear();
      for (const sh of shots) {
        const age = t - sh.t;
        if (age < 0) continue;
        (sh.weapon === 'tow' ? tow : gun)(sh, age);
      }
    },
  };
}
