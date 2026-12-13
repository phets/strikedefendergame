/**
 * What flies, drawn in the world, with enough presence to be noticed from the usual play view without moving the
 * camera:
 *
 * - **the player's missiles**: a bright head, and a smoke trail left behind it that lingers TRAIL.missile s, from
 *   launch to hit, and a flash where it ends;
 * - **each aircraft**: a thin contrail behind it (dark smoke once it is hurt or falling), and its pass marked on the
 *   ground under it, a dark track that fades;
 * - **the anti-aircraft guns' fire**: tracer, short hot streaks (a dull red tail, a white-hot head) running from the gun
 *   to the aircraft;
 * - **the anti-aircraft missiles**: a pale trail from the launcher to the aircraft, fading over the overlay's TRAIL_S
 *   (src/ui/threat.ts), with a flash at the aircraft (the rules' hit is at once).
 *
 * Streaks are quads stretched along their run and turned about it to the camera, soft across; glows are quads turned
 * to the camera, soft round. Their widths keep a least size on the screen.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { attribute, float, mix, smoothstep, uv, vec3 } from 'three/tsl';
import { TRAIL_S } from '../../ui/threat';
import type { AircraftPose, Snapshot, Xyz } from '../view';
import { set4, uploadUsed } from '../uploadUsed';
import type { HeightFn, MetresPerPx } from '../types';
import { createQuadLayer } from './quadLayer';

/** How long a trail lingers, s: a missile's smoke, an aircraft's contrail (and its smoke when hurt), its ground track. */
const TRAIL = { missile: 7, contrail: 2.5, smoke: 6, ground: 8 } as const;
/** Least widths on the screen, px: a missile's trail (fresh, old), a contrail, the ground track, a tracer; a glow's. */
const PX = { trail: 3, trailOld: 9, contrail: 1.2, ground: 10, tracer: 3.5, head: 12, flash: 60 } as const;
/** Tracer: streaks per gun, their length, m, and how fast they run, of the line per second. */
const TRACER = { streaks: 7, length: 45, rate: 1.4 } as const;
/** The flares: a pair every `every` s, ejected `out` m/s to each side and `down` m/s, slowing by `drag`/s, burning `s` s. */
const FLARE = { every: 0.35, out: 30, down: 12, drag: 1.2, s: 3 } as const;
/** How long a hit's flash lasts, s. */
const FLASH_S = 0.7;
/** What a caller places for the effects to draw (aaReach.ts): tracer rounds (a streak each, its strength 0 to 1, and a spark at its head), smoke
 * trail stretches (their age 0 to 1: wider and fainter as it grows) and flashes (their age 0 to 1). A round's colour and a
 * trail's strength and widening may be the caller's own (a tank gun's: a warm white tracer over a faint thread,
 * unitFire.ts). */
export interface FxExtra {
  rounds: readonly { from: Xyz; to: Xyz; alpha: number; px?: number; rgb?: readonly [number, number, number] }[];
  /** A bright spark at each tracer round's head. */
  sparks: readonly { at: Xyz }[];
  trails: readonly { from: Xyz; to: Xyz; age: number; px?: number; alpha?: number; grow?: number }[];
  flashes: readonly { at: Xyz; age: number; px?: number }[];
}

/** The most streaks and glows drawn at once. */
const MAX = 6000, MAX_GLOWS = 600;

/** A track's point at `t`; an aircraft's with its ground track's height under it, `g` (worked out once, when the point
 * is laid: the ground does not move). */
type Pt = Xyz & { t: number; g?: number };

/** A layer of instanced quads with a colour and alpha each (blended normally, or added for glows). */
function quads(scene: THREE.Scene, max: number, streak: boolean, glow: boolean) {
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: !glow, side: THREE.DoubleSide, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending });
  // (Added light is the same in any order: a glow's two-sided quads drawn in one pass, not three's two (back faces, then
  // front), one draw a frame saved. Blended normally, the order of a ribbon's faces shows: kept in two.)
  material.forceSinglePass = glow;
  const t = attribute<'vec4'>('aTint', 'vec4'), d = uv().sub(0.5).mul(2);
  // Soft across a streak; soft round a glow.
  const soft = streak ? float(1).sub(smoothstep(0.3, 1, d.x.abs())) : float(1).sub(smoothstep(0, 1, d.length())).pow(1.5);
  if (streak && glow) {
    // A hot streak (a tracer, a round: an even bright stick read as a white stick): dark and dull red at its tail
    // (uv's v 0, the streak's start), its own colour along it, a hot yellow in a thin core at its very head (v 1).
    const along = uv().y, core = float(1).sub(smoothstep(0, 0.45, d.x.abs()));
    const hot = mix(vec3(0.55, 0.06, 0.01), vec3(t.x, t.y, t.z), smoothstep(0, 0.55, along));
    material.colorNode = mix(hot, vec3(1, 0.88, 0.6), core.mul(smoothstep(0.85, 1, along)));
    material.opacityNode = soft.mul(t.w).mul(along.pow(1.6));
  } else {
    material.colorNode = vec3(t.x, t.y, t.z);
    material.opacityNode = soft.mul(t.w);
  }
  // (No shadows: a mesh casts and receives none by default.)
  return createQuadLayer(scene, max, material, { count: 0, order: glow ? 7 : 6 });
}

/** The flight effects layer: added to `scene` (its smoke on camera layer `smokeLayer`), updated each frame with the
 * snapshot. */
export function createFlightFx(scene: THREE.Scene, heightAt: HeightFn, smokeLayer = 0) {
  const smoke = quads(scene, MAX, true, false), bright = quads(scene, MAX, true, true), glows = quads(scene, MAX_GLOWS, false, true);
  // (The smoke on its own layer: from the aircraft's window's chase camera its own contrail stood up like a post.)
  smoke.mesh.layers.set(smokeLayer);
  const missiles = new Map<string, { pts: Pt[]; ended: number | null }>(), planes = new Map<string, { pts: Pt[]; hurt: boolean; seen: number }>();
  /** Each anti-aircraft missile's aim, fixed when first seen (its aircraft may be gone the next frame). */
  const aims = new Map<string, Xyz>();
  const m = new THREE.Matrix4(), a = new THREE.Vector3(), s3 = new THREE.Vector3();
  let ns = 0, nb = 0, ng = 0;
  /** A streak from `p` to `q` (the rules' frame), `px` wide at least (else `metres`), coloured. Its matrix worked out in
   * numbers and written straight into the instances (through Vector3 and Matrix4 calls each streak left garbage, and
   * thousands a frame meant the collector's pauses). The same sums as makeBasis(side × w, dir × len, side × dir)
   * at the midpoint, in the same order. */
  const streak = (layer: 'smoke' | 'bright', p: Xyz, q: Xyz, px: number, metres: number, r: number, g: number, blue: number, alpha: number, camera: THREE.Camera, metresPerPx: MetresPerPx) => {
    const L = layer === 'smoke' ? smoke : bright, k = layer === 'smoke' ? ns : nb;
    if (k >= MAX || alpha <= 0.003) return;
    // (The rules' frame to the scene's: x, z, −y.)
    const ax = p.x, ay = p.z, az = -p.y, bx = q.x, by = q.z, bz = -q.y;
    let dx = bx - ax, dy = by - ay, dz = bz - az;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 1e-3) return;
    const inv = 1 / len;
    dx *= inv; dy *= inv; dz *= inv;
    const mx = (ax + bx) * 0.5, my = (ay + by) * 0.5, mz = (az + bz) * 0.5, eye = camera.position;
    let ex = eye.x - mx, ey = eye.y - my, ez = eye.z - mz;
    const toEye = 1 / (Math.sqrt(ex * ex + ey * ey + ez * ez) || 1);
    ex *= toEye; ey *= toEye; ez *= toEye;
    // Across the streak, turned to the eye; and the third axis, square to both.
    let sx = dy * ez - dz * ey, sy = dz * ex - dx * ez, sz = dx * ey - dy * ex;
    const across = sx * sx + sy * sy + sz * sz;
    if (across < 1e-8) return;
    const unit = 1 / (Math.sqrt(across) || 1);
    sx *= unit; sy *= unit; sz *= unit;
    const nx = sy * dz - sz * dy, ny = sz * dx - sx * dz, nz = sx * dy - sy * dx;
    const w = Math.max(metres, px * metresPerPx((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2));
    const e = L.mesh.instanceMatrix.array as Float32Array, o = k * 16;
    e[o] = sx * w; e[o + 1] = sy * w; e[o + 2] = sz * w; e[o + 3] = 0;
    e[o + 4] = dx * len; e[o + 5] = dy * len; e[o + 6] = dz * len; e[o + 7] = 0;
    e[o + 8] = nx; e[o + 9] = ny; e[o + 10] = nz; e[o + 11] = 0;
    e[o + 12] = mx; e[o + 13] = my; e[o + 14] = mz; e[o + 15] = 1;
    set4(L.tint, k * 4, r, g, blue, alpha);
    if (layer === 'smoke') ns++; else nb++;
  };
  /** A glow at `p`, `px` across on the screen at least (else `metres`). */
  const glow = (p: Xyz, px: number, metres: number, r: number, g: number, blue: number, alpha: number, camera: THREE.Camera, metresPerPx: MetresPerPx) => {
    if (ng >= MAX_GLOWS || alpha <= 0.003) return;
    const w = Math.max(metres, px * metresPerPx(p.x, p.y, p.z));
    m.compose(a.set(p.x, p.z, -p.y), camera.quaternion, s3.set(w, w, 1));
    glows.mesh.setMatrixAt(ng, m);
    set4(glows.tint, ng * 4, r, g, blue, alpha);
    ng++;
  };
  /** Adds `p` at `t` to a track if it has moved, and drops what is older than `keep` s. */
  const track = (pts: Pt[], p: Xyz, t: number, keep: number, onGround = false) => {
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z) > 4) pts.push(onGround ? { ...p, t, g: heightAt(p.x, p.y) + 0.6 } : { ...p, t });
    while (pts.length && t - pts[0]!.t > keep) pts.shift();
  };
  /** The decoy flares (for show, no rule): while an aircraft's pose says `flares`, a pair popped every
   * FLARE.every s, out to its sides and down at its speed, falling and slowing; each a hot white-orange point with a short
   * smoke trail, burning out in FLARE.s. Points and streaks only (no lights), so every rung draws them. */
  const flares: { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number }[] = [], lastPop = new Map<string, number>();
  const drawFlares = (aircraft: readonly AircraftPose[], time: number, camera: THREE.Camera, metresPerPx: MetresPerPx) => {
    for (const pl of aircraft as readonly (AircraftPose & { flares?: boolean })[]) {
      if (!pl.flares) continue;
      const pts = planes.get(pl.id)?.pts, a = pts?.[pts.length - 2], b = pts?.[pts.length - 1];
      const dtS = a && b ? Math.max(0.05, b.t - a.t) : 1, vx = a && b ? (b.x - a.x) / dtS : 0, vy = a && b ? (b.y - a.y) / dtS : 0;
      if (time - (lastPop.get(pl.id) ?? -Infinity) < FLARE.every) continue;
      lastPop.set(pl.id, time);
      const sx = Math.cos(pl.heading), sy = -Math.sin(pl.heading);
      for (const side of [-1, 1]) flares.push({ x: pl.x, y: pl.y, z: pl.z - 2, vx: vx * 0.7 + sx * side * FLARE.out, vy: vy * 0.7 + sy * side * FLARE.out, vz: -FLARE.down, t: time });
    }
    for (let k = flares.length - 1; k >= 0; k--) if (time - flares[k]!.t > FLARE.s || time < flares[k]!.t) flares.splice(k, 1);
    /** Where flare `f` is `a` s after its pop: its speed slowing (drag), falling (gravity). */
    const at = (f: (typeof flares)[number], a: number): Xyz => { const d = (1 - Math.exp(-FLARE.drag * a)) / FLARE.drag; return { x: f.x + f.vx * d, y: f.y + f.vy * d, z: f.z + f.vz * d - 4.9 * a * a }; };
    for (const f of flares) {
      const a = time - f.t, burn = 1 - a / FLARE.s, p = at(f, a);
      glow(p, 5 + 6 * burn, 1.5, 1, 0.78, 0.45, Math.min(1, burn * 1.6), camera, metresPerPx);
      // Its trail: back over its last second, grey smoke thinning behind it.
      for (let k = 1; k <= 4; k++) {
        const t0 = Math.max(0, a - k * 0.25), t1 = Math.max(0, a - (k - 1) * 0.25);
        if (t1 <= t0) break;
        streak('smoke', at(f, t0), at(f, t1), 2 + k, 0.8 + k * 0.5, 0.85, 0.85, 0.82, 0.5 * (1 - k / 5) * Math.min(1, burn * 2), camera, metresPerPx);
      }
    }
  };
  /** The aircraft's contrails (smoke when hurt) and their tracks on the ground. */
  const gp: Xyz = { x: 0, y: 0, z: 0 }, gq: Xyz = { x: 0, y: 0, z: 0 };
  const drawPlanes = (aircraft: readonly AircraftPose[], time: number, camera: THREE.Camera, metresPerPx: MetresPerPx) => {
    for (const pl of aircraft) {
      let tr = planes.get(pl.id);
      if (!tr) planes.set(pl.id, tr = { pts: [], hurt: false, seen: time });
      tr.hurt = pl.health < 0.5;
      tr.seen = time;
      track(tr.pts, { x: pl.x, y: pl.y, z: pl.z }, time, TRAIL.ground, true);
    }
    for (const [id, tr] of planes) {
      while (tr.pts.length && time - tr.pts[0]!.t > TRAIL.ground) tr.pts.shift();
      if (!tr.pts.length) { planes.delete(id); continue; }
      const keep = tr.hurt ? TRAIL.smoke : TRAIL.contrail;
      for (let k = 1; k < tr.pts.length; k++) {
        const p = tr.pts[k - 1]!, q = tr.pts[k]!, age = time - q.t;
        // Its pass on the ground: a dark track under it (its two ends in the same two points every time: one pair a
        // segment a frame was a third of the minute's garbage).
        gp.x = p.x; gp.y = p.y; gp.z = p.g!; gq.x = q.x; gq.y = q.y; gq.z = q.g!;
        // (A wide, soft shadow band, not a line: thin and dark it reads as one more road.)
        streak('smoke', gp, gq, PX.ground, 12, 0.02, 0.025, 0.03, 0.42 * (1 - age / TRAIL.ground), camera, metresPerPx);
        if (age > keep) continue;
        const f = age / keep;
        if (tr.hurt) streak('smoke', p, q, PX.trail + 6 * f, 3 + 10 * f, 0.12, 0.11, 0.1, 0.8 * (1 - f), camera, metresPerPx);
        // (Thin and faint where fresh, wider and softer as it ages, gone from its tail forward: never a hard white line
        // the pass's length.)
        else streak('smoke', p, q, PX.contrail + 5 * f, 0.8 + 6 * f, 0.95, 0.96, 1, 0.4 * (1 - f) ** 1.5, camera, metresPerPx);
      }
    }
  };
  return {
    /** Forgets the last battle's trails and what it saw (a restart: the battle's clock back at its start, the same ids
     * again; kept, the last battle's points were drawn in the new one, a white tube across the sky). */
    restart() { missiles.clear(); planes.clear(); aims.clear(); flares.length = 0; lastPop.clear(); },
    /** Draws the snapshot's missiles, the aircraft's trails, the guns' fire and the anti-aircraft missiles; and `extra`,
     * placed by its caller (the anti-aircraft's searching rounds, ranging trails and their flashes: aaReach.ts). */
    update(s: Snapshot, camera: THREE.Camera, metresPerPx: MetresPerPx, extra?: FxExtra) {
      const time = s.clock.time;
      ns = nb = ng = 0;
      // The player's missiles: their tracks kept up, each ending (and flashing) when it leaves the snapshot.
      for (const ms of s.missiles) {
        let tr = missiles.get(ms.id);
        if (!tr) missiles.set(ms.id, tr = { pts: [], ended: null });
        track(tr.pts, { x: ms.x, y: ms.y, z: heightAt(ms.x, ms.y) + ms.z }, time, TRAIL.missile);
      }
      for (const [id, tr] of missiles) {
        if (tr.ended === null && !s.missiles.some(q => q.id === id)) tr.ended = time;
        while (tr.pts.length && time - tr.pts[0]!.t > TRAIL.missile) tr.pts.shift();
        if (!tr.pts.length) { missiles.delete(id); continue; }
        for (let k = 1; k < tr.pts.length; k++) {
          const p = tr.pts[k - 1]!, q = tr.pts[k]!, age = (time - q.t) / TRAIL.missile;
          // White smoke, widening and thinning as it ages.
          streak('smoke', p, q, PX.trail + (PX.trailOld - PX.trail) * age, 1.5 + 6 * age, 0.92, 0.92, 0.9, 0.9 * (1 - age) ** 1.3, camera, metresPerPx);
        }
        const head = tr.pts[tr.pts.length - 1]!;
        if (tr.ended === null) glow(head, PX.head, 3, 1, 0.8, 0.45, 1, camera, metresPerPx);
        else if (time - tr.ended < FLASH_S) { const f = (time - tr.ended) / FLASH_S; glow(head, PX.head + PX.flash * f, 8 + 30 * f, 1, 0.85, 0.55, 1 - f, camera, metresPerPx); }
      }
      drawPlanes(s.aircraft, time, camera, metresPerPx);
      drawFlares(s.aircraft, time, camera, metresPerPx);
      if (extra) {
        // (Orange-red, as tracer burns: a pale yellow came out a white stick through the additive blend and AgX.)
        for (const r of extra.rounds) streak('bright', r.from, r.to, r.px ?? PX.tracer, 0.8, r.rgb?.[0] ?? 1, r.rgb?.[1] ?? 0.42, r.rgb?.[2] ?? 0.1, 0.9 * r.alpha, camera, metresPerPx);
        for (const sp of extra.sparks) glow(sp.at, 12, 3, 1, 0.55, 0.2, 0.9, camera, metresPerPx);
        for (const t of extra.trails) streak('smoke', t.from, t.to, (t.px ?? PX.trail) + (t.grow ?? PX.trailOld - PX.trail) * t.age, 1.5 + 6 * t.age, 0.95, 0.95, 0.93, (t.alpha ?? 0.9) * (1 - t.age) ** 1.3, camera, metresPerPx);
        for (const f of extra.flashes) glow(f.at, f.px ?? PX.head + PX.flash * 0.5 * f.age, f.px ? 3 : 8 + 25 * f.age, 1, 0.8, 0.5, 1 - f.age, camera, metresPerPx);
      }
      // The guns' fire: tracer streaks running from the gun to the aircraft.
      for (const gun of s.aaGuns) {
        const len = Math.hypot(gun.to.x - gun.from.x, gun.to.y - gun.from.y, gun.to.z - gun.from.z), part = Math.min(1, TRACER.length / Math.max(1, len));
        for (let k = 0; k < TRACER.streaks; k++) {
          const f0 = (time * TRACER.rate + k / TRACER.streaks) % 1, f1 = Math.min(1, f0 + part);
          streak('bright', along(gun, f0, gp), along(gun, f1, gq), PX.tracer, 0.6, 1, 0.62, 0.18, 0.95, camera, metresPerPx);
        }
      }
      // The anti-aircraft missiles: a pale trail from the launcher to the aircraft, a flash there.
      for (const sh of s.aaMissiles) {
        const key = `${sh.flight}@${sh.t}`;
        let aim = aims.get(key);
        if (!aim) {
          const pl = s.aircraft.find(p => p.id === sh.flight) ?? nearest(s.aircraft, sh.from);
          if (!pl) continue;
          aims.set(key, aim = { x: pl.x, y: pl.y, z: pl.z });
        }
        const age = time - sh.t, fade = Math.max(0, 1 - age / TRAIL_S);
        streak('smoke', sh.from, aim, PX.trail + 4 * (1 - fade), 2 + 5 * (1 - fade), 0.85, 0.83, 0.9, 0.85 * fade, camera, metresPerPx);
        if (age < FLASH_S) glow(aim, PX.head + PX.flash * (age / FLASH_S), 10 + 30 * (age / FLASH_S), 1, 0.75, 0.45, 1 - age / FLASH_S, camera, metresPerPx);
      }
      for (const key of aims.keys()) if (!s.aaMissiles.some(sh => `${sh.flight}@${sh.t}` === key)) aims.delete(key);
      for (const [L, count] of [[smoke, ns], [bright, nb], [glows, ng]] as const) {
        L.mesh.count = count;
        uploadUsed(L.mesh.instanceMatrix, count);
        uploadUsed(L.attr, count);
      }
    },
    dispose() { for (const L of [smoke, bright, glows]) { scene.remove(L.mesh); L.mesh.geometry.dispose(); (L.mesh.material as THREE.Material).dispose(); } },
  };
}

/** The point `f` of the way along `line`'s from and to, into `out`. */
function along(line: { from: Xyz; to: Xyz }, f: number, out: Xyz): Xyz {
  out.x = line.from.x + (line.to.x - line.from.x) * f;
  out.y = line.from.y + (line.to.y - line.from.y) * f;
  out.z = line.from.z + (line.to.z - line.from.z) * f;
  return out;
}

/** The aircraft nearest `p`, or none. */
function nearest(aircraft: readonly AircraftPose[], p: Xyz): AircraftPose | undefined {
  let best: AircraftPose | undefined, d = Infinity;
  for (const q of aircraft) { const e = Math.hypot(q.x - p.x, q.y - p.y); if (e < d) { d = e; best = q; } }
  return best;
}
