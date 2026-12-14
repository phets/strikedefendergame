/**
 * The anti-aircraft's reach shown by what it does, not a ring on the ground (the owner, 2026-11-26: "anti-air-artillery
 * could always be firing around and their tracers go out as far as their range. Same with missile launchers"; the
 * proposal in the side notes, strikedefendergame-diegetic-symbols-proposal.md):
 *
 * - **a gun** sweeps round all the time firing low, a fan of glowing tracer turning like a lighthouse's beam; every
 *   round comes down where the gun's reach ends on the ground (the rules' range, src/rules/air.ts) and kicks up a spurt
 *   of dust with a spark: the spurts make a live ring on the ground round it, refreshed as the fan sweeps, the exact
 *   edge where the passes are drawn and judged, seen from the play camera and from above (the lead: "put the edge on the
 *   ground"). A few bursts higher up hang dark flak at the heights the passes fly, for its height. While it fires at an
 *   aircraft (`firingAt`) it stops sweeping: that fire is the rules' own (flightFx.ts);
 * - **a launcher** keeps two or three ranging shots up at different bearings: each climbs from it, its white trail
 *   hanging, and bursts where its reach ends, the burst's dark smoke lingering, so its reach is seen whenever one
 *   looks, not only when a pass is drawn.
 *
 * Not real: no crew wastes rounds or missiles so. It is the game's way of drawing a reach in the world. Every choice
 * (bearings, times) is from a hash of the vehicle and the time, the same every frame; the rules decide nothing here.
 * The rounds, trails and flashes go to flightFx.ts, the puffs to smoke.ts (each one of the puff atlas's shapes, its seed's,
 * smokeAtlas.ts; the spurts in clumps along the edge, every one on it, as many as before): no draw of its own.
 *
 * @module
 */

import type { AaPose, Xyz } from '../view';
import type { FxExtra } from './flightFx';
import { WIND } from './smokeTuning';
import type { LoosePuff } from './smokeTypes';
import type { HeightFn, MetresPerPx } from '../types';

/** A gun's searching bursts: how many streams at once (their bearings spread round it) and the period between one
 * stream's bursts, s; rounds a burst, the time between them and each one's flight to the reach's edge, s (slower than a
 * real shell, to be seen); a round's streak, a share of its path; the heights its bursts burn out at, m over the gun
 * (a narrow band where the passes fly: so the flak hangs in a necklace of air bursts over the reach's edge, every
 * bearing filled, read as a ring from any angle),
 * and each round's scatter off its burst's line (rad). */
const BURST = { streams: 6, period: 3.2, rounds: 2, spacing: 0.1, flight: 1.3, streak: 0.07, band: [150, 190], scatter: 0.02 } as const;
/** A gun's sweep: one turn's time, s; the time between its rounds and each round's flight to the ground at the reach, s
 * (slower than a real shell, to be seen); its arc's top over the straight line, a share of the reach; a round's streak,
 * a share of its path. */
const SWEEP = { turn: 6, spacing: 0.03, flight: 1.1, arc: 0.07, streak: 0.06 } as const;
/** The dust a round kicks up where it lands: its life, s, size (m, birth and end), least size on the screen, px, colour
 * (linear) and density; how far from the exact edge it lands, m (a ragged ring, not a drawn line). */
const SPURT = { life: 6.5, from: 3, to: 13, px: 24, density: 0.9, scatter: 4 } as const;
/** A spurt's look, loosened so no two neighbours match (the ring's radius stays exact): its earth's colour between dark
 * and pale (linear); its size's spread; its bearing's jitter (rad) and its landing's (s); how high its dust kicks, m,
 * and how fast that slows; how far it drifts with the wind (a share of the wind's speed); the dark kick at the moment
 * of impact, its life, s, and size over the spurt's. */
const DUST_LOOK = { dark: [0.32, 0.28, 0.21], pale: [0.64, 0.58, 0.46], spread: [0.8, 1.6], bearing: 0.025, timing: 0.2, kick: 14, slow: 1.1, drift: 1.2, kickLife: 1.6, kickSize: 0.7 } as const;
/** The spurts in clumps, not evenly along the edge (the owner, 2026-12-14, "Yes, vary them"): the rounds `group` by
 * `group`, each pulled toward its group's middle along the sweep by a share between `pull`'s two; and each its own life,
 * a share of SPURT.life between `life`'s two (a share of 1 on the average: as many on the edge as before).
 * The pull kept short so the clumps stay close (the lead, 2026-12-14: the edge read sparser at the default 2 km than the
 * even ring, against the rule that a limit shows in the world): the gap between two neighbouring groups is at most
 * 1 + (group − 1) × pull's top round spacings (2.4; it was 3.8 at a pull of 0.7), so no long stretch of the edge goes bare;
 * and each spurt's density at least `least` of SPURT.density (the even ring's rounds were 0.7 to 1; the thinnest
 * shapes read paler than a round of the same density did); each spurt `size` × the round's, and DUST_LOOK.spread's
 * least 0.8 (was 0.5): the atlas's shapes cover about two thirds of their square where the round
 * filled it, so the neighbours overlap as the round's did. */
const CLUMP = { group: 5, pull: [0.1, 0.35], life: [0.85, 1.15], least: 0.85, size: 1.15 } as const;
/** The flak's own spread, each puff's: its size, density and life, shares between each pair's two; its shade, ± a share. */
const FLAK_LOOK = { size: [0.7, 1.35], density: [0.8, 1.15], life: [0.85, 1.15], shade: 0.18 } as const;
/** The kick's colour (linear): the earth thrown up, dark and wet. */
const CLOD = [0.16, 0.13, 0.1] as const;
/** A tracer round's width on the screen, px (the hot thing in the picture), and its glow's; the muzzle flash's, px. */
const ROUND_PX = 6, MUZZLE_PX = 18;
/** A flak puff: its life, s, size (m, birth and end), least size on the screen, px, colour (linear) and density.
 * (Charcoal and thin, small on the screen and soon gone: near-black, opaque, 34 px at the least and hanging 11 s, the
 * necklace read from the table as a chain of ink blots on the ground, the lead, 2026-12-09.) */
const FLAK = { life: 5, from: 6, to: 16, px: 14, colour: [0.14, 0.135, 0.13], density: 0.55 } as const;
/** A launcher's ranging shots: how many and the period between one shot's launches, s; its flight, s; its trail's
 * life, s, and stretches; its climb (rad); its burst's life, s, puffs, size (m) and least size on the screen, px. */
const RANGING = { shots: 3, period: 15, flight: 3.2, trail: 10, steps: 24, climb: [0.15, 0.5], burst: 10, puffs: 6, from: 8, to: 24, px: 40 } as const;
/** A ranging trail's width on the screen, px (thicker than the effects' own trails: it must be seen from far). */
const TRAIL_PX = 7;
/** The ranging burst's smoke (linear); a flash's life, s. */
const BURNT = [0.06, 0.055, 0.05] as const, FLASH_S = 0.35;

/** A seeded number in 0 … 1 from a vehicle's id and two counts. */
const hash = (id: string, a: number, b: number) => {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  const v = Math.sin(h * 0.0001 + a * 12.9898 + b * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

/** Where a shot from `at` at bearing `az` (rad, clockwise from north) and climb `el` (rad) leaves the reach (`reach` out,
 * `ceiling` up from where it starts): the side of its cylinder, or its top for a steep shot. */
export function reachEnd(at: Xyz, az: number, el: number, reach: number, ceiling: number): Xyz {
  const run = Math.min(reach, ceiling / Math.max(1e-6, Math.tan(el)));
  return { x: at.x + Math.sin(az) * run, y: at.y + Math.cos(az) * run, z: at.z + Math.min(ceiling, run * Math.tan(el)) };
}

/** The point a share `s` of the way from `a` to `b`, into `out`. */
const along = (a: Xyz, b: Xyz, s: number, out: Xyz) => { out.x = a.x + (b.x - a.x) * s; out.y = a.y + (b.y - a.y) * s; out.z = a.z + (b.z - a.z) * s; return out; };

/** Where along gun `id`'s sweep (its time, s) round `k` comes down: its firing time pulled toward its group's middle
 * (CLUMP), so the rounds land in clumps along the edge, every one still on it. */
export function clumpedAt(id: string, k: number): number {
  const fired = k * SWEEP.spacing, group = Math.floor(k / CLUMP.group), middle = (group * CLUMP.group + (CLUMP.group - 1) / 2) * SWEEP.spacing;
  const pull = CLUMP.pull[0] + (CLUMP.pull[1] - CLUMP.pull[0]) * hash(id, group, 15);
  return fired + (middle - fired) * pull;
}

/** The reach shown in the world over the drawn ground (`heightAt`): `update` fills `extra` (for flightFx.ts) and `puffs`
 * (for smoke.ts). */
export function createAaReach(heightAt: HeightFn) {
  const sparks: FxExtra['sparks'][number][] = [], sparkPool: { at: Xyz }[] = [], rounds: FxExtra['rounds'][number][] = [], trails: FxExtra['trails'][number][] = [], flashes: FxExtra['flashes'][number][] = [], puffs: LoosePuff[] = [];
  const roundPool: { from: Xyz; to: Xyz; alpha: number; px?: number }[] = [], trailPool: { from: Xyz; to: Xyz; age: number; px?: number }[] = [], flashPool: { at: Xyz; age: number; px?: number }[] = [], puffPool: LoosePuff[] = [];
  const xyz = (): Xyz => ({ x: 0, y: 0, z: 0 });
  const round = () => { const r = roundPool[rounds.length] ??= { from: xyz(), to: xyz(), alpha: 1 }; rounds.push(r); return r; };
  const trail = () => { const t = trailPool[trails.length] ??= { from: xyz(), to: xyz(), age: 0 }; trails.push(t); return t; };
  const spark = (at: Xyz) => { const p = sparkPool[sparks.length] ??= { at: xyz() }; Object.assign(p.at, at); sparks.push(p); };
  const flash = (at: Xyz, age: number, px?: number) => { const f = flashPool[flashes.length] ??= { at: xyz(), age: 0 }; Object.assign(f.at, at); f.age = age; f.px = px; flashes.push(f); };
  /** (Every puff here one of the puff atlas's shapes, smokeAtlas.ts: its seed picks it.) */
  const puff = (at: Xyz, size: number, f: number, colour: readonly number[], density: number, seed: number) => {
    // (Its own colour, copied: a colour worked out per puff is not kept by reference.)
    const p = puffPool[puffs.length] ??= { x: 0, y: 0, z: 0, size: 0, f: 0, colour: [0, 0, 0], density: 0, seed: 0, isShaped: true };
    const own = p.colour as number[];
    own[0] = colour[0]!; own[1] = colour[1]!; own[2] = colour[2]!;
    p.x = at.x; p.y = at.y; p.z = at.z; p.size = size; p.f = f; p.density = density; p.seed = seed;
    puffs.push(p);
  };
  const muzzle = xyz(), end = xyz(), tmp2 = xyz();
  /** A spurt's earth colour, a flak puff's shade, worked out here and copied into its puff. */
  const tint = [0, 0, 0];
  /** `a` + (`b` − `a`) × `s`: a share `s` between a pair. */
  const between = (pair: readonly [number, number], s: number) => pair[0] + (pair[1] - pair[0]) * s;

  /** Where round `r` of burst `n` of stream `k` of gun `g` burns out, into `out`. */
  const roundEnd = (g: AaPose, k: number, n: number, r: number, out: Xyz) => {
    // (Stream k's bearing in its own share of the circle, wandering within it burst by burst.)
    const az = ((k + hash(g.id, k, n)) / BURST.streams) * 2 * Math.PI + (hash(g.id, k + 20, n * 7 + r) - 0.5) * 2 * BURST.scatter;
    const height = Math.min(g.ceiling, BURST.band[0] + (BURST.band[1] - BURST.band[0]) * hash(g.id, k + 7, n));
    const el = Math.atan2(height, g.reach) + (hash(g.id, k + 30, n * 7 + r) - 0.5) * 2 * BURST.scatter;
    return Object.assign(out, reachEnd(muzzle, az, el, g.reach, g.ceiling));
  };
  /** Where a gun's round fired at bearing `az` comes down, its reach out on the drawn ground, into `out`. */
  const landing = (g: AaPose, az: number, out: Xyz) => {
    out.x = g.x + Math.sin(az) * g.reach;
    out.y = g.y + Math.cos(az) * g.reach;
    out.z = heightAt(out.x, out.y);
    return out;
  };
  /** A gun's sweep at game time `t`: its rounds in flight, and the dust and sparks where they came down. */
  const sweep = (g: AaPose, t: number, metresPerPx: number) => {
    if (g.firingAt) return;
    const turn = hash(g.id, 1, 2) * 2 * Math.PI, sense = hash(g.id, 3, 4) < 0.5 ? -1 : 1;
    const bearing = (at: number) => turn + (sense * 2 * Math.PI * at) / SWEEP.turn, last = Math.floor(t / SWEEP.spacing);
    // The muzzle's flash, flickering while it sweeps.
    flash(muzzle, 0.15 + 0.5 * hash(g.id, Math.floor(t * 20), 9), MUZZLE_PX);
    for (let i = 0; ; i++) {
      const k = last - i, fired = k * SWEEP.spacing, age = t - fired - hash(g.id, k, 8) * DUST_LOOK.timing;
      if (age > SWEEP.flight + SPURT.life * CLUMP.life[1] + DUST_LOOK.timing) break;
      if (fired < 0) break;
      if (age < 0) continue;
      // (Pulled toward its group's middle along the sweep: clumps along the edge, every one still on it.)
      const az = bearing(clumpedAt(g.id, k)) + (hash(g.id, k, 7) - 0.5) * 2 * DUST_LOOK.bearing;
      landing(g, az, end);
      const s = age / SWEEP.flight;
      if (s < 1) {
        // In flight: a glowing round on a low arc from the muzzle down to the edge.
        const rd = round(), s0 = Math.max(0, s - SWEEP.streak), lift = SWEEP.arc * g.reach;
        along(muzzle, end, s0, rd.from); rd.from.z += 4 * lift * s0 * (1 - s0);
        along(muzzle, end, s, rd.to); rd.to.z += 4 * lift * s * (1 - s);
        rd.alpha = 1;
        rd.px = ROUND_PX;
        spark(rd.to);
        continue;
      }
      // Down: the earth kicked up (a dark clod at once, then pale dust rising and drifting downwind), a bright spark at
      // the moment of impact; a little off the exact edge along its bearing, never off its radius by more than SCATTER.
      const after = age - SWEEP.flight, off = (hash(g.id, k, 5) - 0.5) * 2 * SPURT.scatter;
      // (Gone at the end of its life: the loop keeps a round DUST_LOOK.timing past it, and a life share over 1 drew as a
      // white square, smoke.ts.)
      const life = SPURT.life * between(CLUMP.life, hash(g.id, k, 14));
      if (after >= life) continue;
      const gx = end.x + Math.sin(az) * off, gy = end.y + Math.cos(az) * off, ground = heightAt(gx, gy), f = after / life;
      const spread = CLUMP.size * (DUST_LOOK.spread[0] + (DUST_LOOK.spread[1] - DUST_LOOK.spread[0]) * hash(g.id, k, 10));
      const size = Math.max(SPURT.from + (SPURT.to - SPURT.from) * Math.sqrt(f), SPURT.px * metresPerPx) * spread;
      const rise = (DUST_LOOK.kick / DUST_LOOK.slow) * (1 - Math.exp(-DUST_LOOK.slow * after)), drift = after * DUST_LOOK.drift;
      tmp2.x = gx + WIND[0] * drift; tmp2.y = gy + WIND[1] * drift; tmp2.z = ground + size * 0.3 + rise;
      const pale = hash(g.id, k, 11);
      for (let c = 0; c < 3; c++) tint[c] = DUST_LOOK.dark[c]! + (DUST_LOOK.pale[c]! - DUST_LOOK.dark[c]!) * pale;
      puff(tmp2, size, f, tint, SPURT.density * (CLUMP.least + (1 - CLUMP.least) * hash(g.id, k, 12)), hash(g.id, k, 6));
      if (after < DUST_LOOK.kickLife) {
        tmp2.x = gx; tmp2.y = gy; tmp2.z = ground + size * DUST_LOOK.kickSize * 0.4;
        puff(tmp2, size * DUST_LOOK.kickSize, after / DUST_LOOK.kickLife, CLOD, 1, hash(g.id, k, 13));
      }
      if (after < FLASH_S) { tmp2.z = ground + 1.5; flash(tmp2, after / FLASH_S, 14); }
    }
  };
  /** A gun's sweep and its searching bursts higher up at game time `t`, `metresPerPx` the metres a pixel covers at it. */
  const gun = (g: AaPose, t: number, metresPerPx: number) => {
    Object.assign(muzzle, { x: g.x, y: g.y, z: g.z + 3 });
    sweep(g, t, metresPerPx);
    for (let k = 0; k < BURST.streams; k++) {
      const clock = t / BURST.period + k / BURST.streams, now = Math.floor(clock);
      // This burst and the last ones still showing (their rounds in flight, their flak hanging).
      for (let n = now; n > now - 2 - Math.ceil((FLAK.life * FLAK_LOOK.life[1] + BURST.flight) / BURST.period); n--) {
        const since = (clock - n) * BURST.period;
        for (let r = 0; r < BURST.rounds; r++) {
          const age = since - r * BURST.spacing;
          if (age < 0) continue;
          roundEnd(g, k, n, r, end);
          const s = age / BURST.flight;
          // In flight (none while the gun fires at an aircraft: that fire is the rules').
          if (s < 1 && !g.firingAt) {
            const rd = round();
            along(muzzle, end, Math.max(0, s - BURST.streak), rd.from);
            along(muzzle, end, s, rd.to);
            rd.alpha = 1;
            spark(rd.to);
            continue;
          }
          if (s < 1) continue;
          const after = age - BURST.flight;
          if (after < FLASH_S) flash(end, after / FLASH_S);
          // (One puff a burst, at its last round: a necklace of air bursts round the reach, every bearing filled.)
          const seed = hash(g.id, k * 13 + r, n), life = FLAK.life * between(FLAK_LOOK.life, hash(g.id, k + 40, n));
          if (after < life && r === BURST.rounds - 1) {
            const f = after / life, shade = 1 + (hash(g.id, k + 50, n) - 0.5) * 2 * FLAK_LOOK.shade;
            for (let c = 0; c < 3; c++) tint[c] = FLAK.colour[c]! * shade;
            const size = Math.max(FLAK.from + (FLAK.to - FLAK.from) * Math.sqrt(f), FLAK.px * metresPerPx) * between(FLAK_LOOK.size, hash(g.id, k + 60, n));
            puff(end, size, f, tint, FLAK.density * between(FLAK_LOOK.density, hash(g.id, k + 70, n)), seed);
          }
        }
      }
    }
  };
  /** A launcher's ranging shots at game time `t`, `metresPerPx` the metres a pixel covers at it. */
  const launcher = (l: AaPose, t: number, metresPerPx: number) => {
    Object.assign(muzzle, { x: l.x, y: l.y, z: l.z + 3 });
    for (let k = 0; k < RANGING.shots; k++) {
      const clock = (t + (k * RANGING.period) / RANGING.shots) / RANGING.period, n = Math.floor(clock), age = (clock - n) * RANGING.period;
      if (age > RANGING.flight + RANGING.burst) continue;
      const az = hash(l.id, k, n) * 2 * Math.PI, el = RANGING.climb[0] + (RANGING.climb[1] - RANGING.climb[0]) * hash(l.id, k + 7, n);
      Object.assign(end, reachEnd(muzzle, az, el, l.reach, l.ceiling));
      const head = Math.min(1, age / RANGING.flight), bow = 0.06 * l.reach;
      /** The shot's path a share `s` of the way, into `out` (bowed up a little). */
      const path = (s: number, out: Xyz) => { along(muzzle, end, s, out); out.z += Math.sin(Math.PI * s) * bow; return out; };
      // Its trail: stretch after stretch as it passed, each aged from when it passed.
      for (let j = 0; j < RANGING.steps; j++) {
        const s0 = j / RANGING.steps, s1 = Math.min(head, (j + 1) / RANGING.steps);
        if (s0 >= head) break;
        const a = age - s1 * RANGING.flight;
        if (a > RANGING.trail) continue;
        const tr = trail();
        path(s0, tr.from);
        path(s1, tr.to);
        tr.age = Math.max(0, a) / RANGING.trail;
        tr.px = TRAIL_PX;
      }
      // Its head, bright while it flies.
      if (head < 1) spark(path(head, tmp2));
      // Its burst where its reach ends: a flash, then dark smoke lingering.
      const after = age - RANGING.flight;
      if (after < 0) continue;
      if (after < FLASH_S) flash(end, after / FLASH_S);
      const f = after / RANGING.burst;
      for (let j = 0; j < RANGING.puffs; j++) {
        const r = (RANGING.from + (RANGING.to - RANGING.from) * Math.sqrt(f)) * (0.7 + 0.5 * hash(l.id, j + 80, n));
        tmp2.x = end.x + (hash(l.id, j + 90, n) - 0.5) * r;
        tmp2.y = end.y + (hash(l.id, j + 95, n) - 0.5) * r;
        tmp2.z = end.z + (hash(l.id, j + 99, n) - 0.5) * r * 0.6;
        puff(tmp2, Math.max(r, RANGING.px * metresPerPx), f, BURNT, 0.9, hash(l.id, j + 60, n));
      }
    }
  };

  return {
    /** The searching rounds, the ranging trails and the flashes this frame (flightFx.ts). */
    extra: { rounds, sparks, trails, flashes } as FxExtra,
    /** The flak puffs and the ranging bursts this frame (smoke.ts). */
    puffs: puffs as readonly LoosePuff[],
    /** The reach of every vehicle in `aa` at game time `t`; `metresPerPx` the metres a screen pixel covers at a point. */
    update(aa: readonly AaPose[], t: number, metresPerPx: MetresPerPx) {
      rounds.length = sparks.length = trails.length = flashes.length = puffs.length = 0;
      for (const v of aa) (v.kind === 'gun' ? gun : launcher)(v, t, metresPerPx(v.x, v.y, v.z));
    },
  };
}
