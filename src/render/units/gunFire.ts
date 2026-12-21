/**
 * A gun pass's fire, for the picture (a video game; the owner's play notes of 2026-11-27: the A-10 "should do a 15
 * degree dive and shoot its gun"): from when its gun opens (AircraftPose.gunOpensAt: the time agreed with the sound
 * expert) for FIRE.burst s, a flickering muzzle flash at the nose and a stream of bright rounds
 * running from it down to the gun's line, each landing where and when its hit bursts (src/render/units/explosions/booms.ts walks
 * the hits down the same line). With rockets (the HOG's ROCKETS: AircraftPose.gun.rockets), each rocket leaves a wing
 * pylon in turn, a bright motor and a short smoke trail running down to its hit, landing as booms.ts ripples the
 * rockets' blasts from the line's start (SIZE.missile.gap apart). Streaks and glows only, drawn by flightFx.ts as its
 * `extra`, so every rung draws it.
 *
 * @module
 */
import type { FxExtra } from './flightFx';
import type { AircraftPose, Xyz } from '../view';
import { gridHash } from '../hash';
import type { MetresPerPx } from '../types';
import { SIZE } from './explosions/boomTuning';

/** The gun's fire: how long it fires, s; the rounds drawn over the burst; a round's streak, m; its width on the screen,
 * px; the muzzle flash's size on the screen, px; the least length of the line the rounds walk down, m (booms.ts GUN.m);
 * the aircraft's drawn length (lookAircraft.ts's least on the screen, px, and its model's scale, m). */
const FIRE = { burst: 1, rounds: 30, streakM: 60, px: 4.5, flashPx: 34, lineM: 170, leastPx: 45, lengthM: 25 } as const;

/** A rocket: its time of flight, s; how far apart they land, s (booms.ts ripples the rockets' blasts as missiles'); its
 * pylon's place across the wing, a share of the drawn length; its motor's streak, m, width, px, and colour; its smoke
 * trail's share of its run and width, px; its launch flash, px, and how long, s. */
const ROCKET = { flight: 0.9, gap: SIZE.missile.gap, pylon: 0.28, streakM: 18, px: 7, rgb: [1, 0.72, 0.35] as const, trail: 0.4, trailPx: 5, flashPx: 22, flashS: 0.08 } as const;

/** A gun's line, kept from the pose while its strike was due (the rules drop the strike when its hits land). */
interface Line { from: Xyz; to: Xyz; at: number; opens: number; rockets?: readonly Xyz[] }

/** The gun passes' fire layer: placed each frame, drawn by flightFx.ts. */
export function createGunFire() {
  const lines = new Map<string, Line>();
  const rounds: FxExtra['rounds'][number][] = [], flashes: FxExtra['flashes'][number][] = [], trails: FxExtra['trails'][number][] = [];
  const lerp = (a: Xyz, b: Xyz, f: number): Xyz => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f });
  /** Rockets `hits` in flight at `time`, from aircraft `a`'s wing pylons (`half` its drawn half length), the first
   * landing at `at`: each its motor's streak and smoke trail, and a flash as it leaves. */
  const rocketsOn = (hits: readonly Xyz[], a: AircraftPose, half: number, at: number, time: number) => {
    hits.forEach((to, j) => {
      const f = (time - (at + j * ROCKET.gap - ROCKET.flight)) / ROCKET.flight;
      if (f < 0 || f > 1) return;
      // (Its pylon: under the wing, the sides alternating as they are fired.)
      const side = (j % 2 ? -1 : 1) * ROCKET.pylon * 2 * half, from = { x: a.x + Math.cos(a.heading) * side, y: a.y - Math.sin(a.heading) * side, z: a.z - 1.5 };
      const run = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z), back = Math.min(f, ROCKET.streakM / Math.max(1, run));
      rounds.push({ from: lerp(from, to, f - back), to: lerp(from, to, f), alpha: 1, px: ROCKET.px, rgb: ROCKET.rgb });
      trails.push({ from: lerp(from, to, Math.max(0, f - ROCKET.trail)), to: lerp(from, to, f - back), age: 0.5 * f, px: ROCKET.trailPx });
      if (f * ROCKET.flight < ROCKET.flashS) flashes.push({ at: from, age: 0.2, px: ROCKET.flashPx });
    });
  };
  return {
    /** Forgets the last battle's trails and what it saw (a restart: the battle's clock back at its start, the same ids
     * again; kept, the last battle's points were drawn in the new one, a white tube across the sky). */
    restart() { lines.clear(); },
    /** The rounds, rockets and muzzle flashes this frame (flightFx.ts's `extra`). */
    extra: { rounds, sparks: [], trails, flashes } as FxExtra,
    /** Where each gun line being fired starts (its first hit), for the hits to walk away from the aircraft. */
    starts(): { x: number; y: number }[] { return [...lines.values()].map(l => l.from); },
    /** Places the fire of the aircraft `aircraft` at game time `time`; `metresPerPx` the metres a pixel spans at a point. */
    update(aircraft: readonly AircraftPose[], time: number, metresPerPx: MetresPerPx) {
      rounds.length = flashes.length = trails.length = 0;
      for (const a of aircraft) if (a.gun && a.gunOpensAt !== undefined) lines.set(a.id, { ...a.gun, opens: a.gunOpensAt });
      for (const [id, L] of lines) {
        const tof = Math.max(0.15, L.at - L.opens), age = time - L.opens, last = L.rockets?.length ? L.at + L.rockets.length * ROCKET.gap - L.opens : 0;
        const a = aircraft.find(q => q.id === id);
        if (!a || a.health <= 0 || age > Math.max(FIRE.burst + tof, last) + 0.3) { lines.delete(id); continue; }
        // The nose: half the drawn length ahead along the heading and pitch (the model is never under its least size).
        const half = Math.max(FIRE.lengthM, FIRE.leastPx * metresPerPx(a.x, a.y, a.z)) / 2, p = a.pitch ?? 0;
        if (L.rockets) rocketsOn(L.rockets, a, half, L.at, time);
        if (age < 0) continue;
        const nose = { x: a.x + Math.sin(a.heading) * Math.cos(p) * half, y: a.y + Math.cos(a.heading) * Math.cos(p) * half, z: a.z + Math.sin(p) * half };
        if (age < FIRE.burst) flashes.push({ at: nose, age: 0.1 + 0.5 * gridHash(Math.floor(time * 60), 3.7), px: FIRE.flashPx * (0.75 + 0.5 * gridHash(Math.floor(time * 60), 9.1)) });
        // The line the rounds walk down, stretched as the hits are (booms.ts), from its first hit to its last.
        const len = Math.max(1, Math.hypot(L.to.x - L.from.x, L.to.y - L.from.y)), span = Math.max(FIRE.lineM, len);
        const ux = (L.to.x - L.from.x) / len, uy = (L.to.y - L.from.y) / len, mx = (L.from.x + L.to.x) / 2, my = (L.from.y + L.to.y) / 2, mz = (L.from.z + L.to.z) / 2;
        for (let k = 0; k < FIRE.rounds; k++) {
          const f = (time - L.opens - (k * FIRE.burst) / FIRE.rounds) / tof;
          if (f < 0 || f > 1) continue;
          const along = span * ((k + 0.5) / FIRE.rounds - 0.5), to = { x: mx + ux * along, y: my + uy * along, z: mz + 0.5 };
          const run = Math.hypot(to.x - nose.x, to.y - nose.y, to.z - nose.z), back = Math.min(f, FIRE.streakM / Math.max(1, run));
          rounds.push({ from: lerp(nose, to, f - back), to: lerp(nose, to, f), alpha: 1, px: FIRE.px });
        }
      }
    },
  };
}
