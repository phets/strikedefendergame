/**
 * A gun pass's fire, for the picture (a video game; the owner's play notes of 2026-11-27: the A-10 "should do a 15
 * degree dive and shoot its gun"): from when its gun opens (AircraftPose.gunOpensAt: the time agreed with the sound
 * expert) for FIRE.burst s, a flickering muzzle flash at the nose and a stream of bright rounds
 * running from it down to the gun's line, each landing where and when its hit bursts (src/render/units/booms.ts walks
 * the hits down the same line). Streaks and glows only, drawn by flightFx.ts as its `extra`, so every rung draws it.
 *
 * @module
 */
import type { FxExtra } from './flightFx';
import type { AircraftPose, Xyz } from '../view';

/** The gun's fire: how long it fires, s; the rounds drawn over the burst; a round's streak, m; its width on the screen,
 * px; the muzzle flash's size on the screen, px; the least length of the line the rounds walk down, m (booms.ts GUN.m);
 * the aircraft's drawn length (lookAircraft.ts's least on the screen, px, and its model's scale, m). */
export const FIRE = { burst: 1, rounds: 30, streakM: 60, px: 4.5, flashPx: 34, lineM: 170, leastPx: 45, lengthM: 25 } as const;

/** A gun's line, kept from the pose while its strike was due (the rules drop the strike when its hits land). */
interface Line { from: Xyz; to: Xyz; at: number; opens: number }

/** A cheap repeatable hash in [0, 1). */
const hash = (a: number, b: number) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

/** The gun passes' fire layer: placed each frame, drawn by flightFx.ts. */
export function gunFire() {
  const lines = new Map<string, Line>();
  const rounds: FxExtra['rounds'][number][] = [], flashes: FxExtra['flashes'][number][] = [];
  const lerp = (a: Xyz, b: Xyz, f: number): Xyz => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f });
  return {
    /** Forgets the last battle's trails and what it saw (a restart: the battle's clock back at its start, the same ids
     * again; kept, the last battle's points were drawn in the new one, a white tube across the sky). */
    restart() { lines.clear(); },
    /** The rounds and muzzle flashes this frame (flightFx.ts's `extra`). */
    extra: { rounds, sparks: [], trails: [], flashes } as FxExtra,
    /** Where each gun line being fired starts (its first hit), for the hits to walk away from the aircraft. */
    starts(): { x: number; y: number }[] { return [...lines.values()].map(l => l.from); },
    /** Places the fire of the aircraft `aircraft` at game time `time`; `perPx` the metres a pixel spans at a point. */
    update(aircraft: readonly AircraftPose[], time: number, perPx: (x: number, y: number, z: number) => number) {
      rounds.length = flashes.length = 0;
      for (const a of aircraft) if (a.gun && a.gunOpensAt !== undefined) lines.set(a.id, { ...a.gun, opens: a.gunOpensAt });
      for (const [id, L] of lines) {
        const tof = Math.max(0.15, L.at - L.opens), age = time - L.opens;
        const a = aircraft.find(q => q.id === id);
        if (!a || a.health <= 0 || age > FIRE.burst + tof + 0.3) { lines.delete(id); continue; }
        if (age < 0) continue;
        // The nose: half the drawn length ahead along the heading and pitch (the model is never under its least size).
        const half = Math.max(FIRE.lengthM, FIRE.leastPx * perPx(a.x, a.y, a.z)) / 2, p = a.pitch ?? 0;
        const nose = { x: a.x + Math.sin(a.heading) * Math.cos(p) * half, y: a.y + Math.cos(a.heading) * Math.cos(p) * half, z: a.z + Math.sin(p) * half };
        if (age < FIRE.burst) flashes.push({ at: nose, age: 0.1 + 0.5 * hash(Math.floor(time * 60), 3.7), px: FIRE.flashPx * (0.75 + 0.5 * hash(Math.floor(time * 60), 9.1)) });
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
