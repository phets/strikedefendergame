/**
 * A landmark's fall (a video game; the owner, 2026-12-01: the landmarks are
 * destructible, "no cheating scenery"; the lead: "No landmark should stand when the rules say it fell"): Geisa's church,
 * the Brocken summit's buildings and any landmark without a baked collapse sinks into the ground over FALL.s s, shaking,
 * under a burst of dust that hangs DUST.s s, and leaves a rubble mound on its footprint, FALL.mound of its height (at
 * least FALL.least m), built as it sinks: with the rubble kit, the mound in the landmark's own colours and heaped with
 * its broken pieces, wall stubs at its corners and its tower's broken base (landmarkRuin.ts). A landmark with a collapse
 * of its own (landmarkBakes.ts: 3D Models' bakes) plays that instead, under the same dust. Each falls at the battle's
 * time the rules give (lookView.ts), so a replay draws the same; a new battle stands them again.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import type { LoosePuff } from '../units/smokeTypes';
import { landmarkLook, landmarkRuin, moundMaterial, moundPlaces } from './landmarkRuin';
import { isInside } from './ruinPlan';
import { ownOf, playBaked, standBaked, type BakedFall } from './landmarkBakes';
import { sineHash } from '../hash';
import type { HeightFn } from '../types';
import type { PatchBox } from '../../area/patchBox';

/** The fall: how long it sinks, s; how far it shakes, m; the mound's height over the landmark's, at least, at most, m. */
export const FALL = { s: 3.2, shake: 0.35, mound: 0.22, least: 1.5, most: 7 } as const;
/** The dust: its puffs, their size from and to, m, how long it hangs, s, how fast it rises, m/s, its colour and density. */
const DUST = { puffs: 40, from: 6, to: 30, s: 11, rise: 1.1, colour: [0.52, 0.49, 0.44], density: 0.8 } as const;

/** A rubble mound on footprint `ring` ([x, y] in the area's frame), `height` m at its crest: a grid of CELL m over the
 * footprint, each point raised by its distance in from the outline (a heap, its top uneven by `seed`), each on the drawn
 * ground `groundAt`; three's axes (x, height, −y). */
export function rubbleMound(ring: readonly (readonly [number, number])[], height: number, groundAt: HeightFn, seed = 1): THREE.BufferGeometry {
  const CELL = 1.5, xs = ring.map(p => p[0]), ys = ring.map(p => p[1]);
  const x0 = Math.min(...xs) - CELL, x1 = Math.max(...xs) + CELL, y0 = Math.min(...ys) - CELL, y1 = Math.max(...ys) + CELL;
  const nx = Math.ceil((x1 - x0) / CELL) + 1, ny = Math.ceil((y1 - y0) / CELL) + 1;
  // Each point's distance in from the outline (0 outside), the deepest for the crest.
  const edge = (x: number, y: number) => {
    let d = Infinity;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[j]!, [bx, by] = ring[i]!, dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
      d = Math.min(d, Math.hypot(x - ax - t * dx, y - ay - t * dy));
    }
    return isInside(ring, x, y) ? d : 0;
  };
  const inward = new Float32Array(nx * ny);
  let deepest = 1e-6;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const v = edge(x0 + i * CELL, y0 + j * CELL); inward[j * nx + i] = v; deepest = Math.max(deepest, v); }
  const pos = new Float32Array(nx * ny * 3), index: number[] = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * CELL, y = y0 + j * CELL, k = j * nx + i, u = inward[k]! / deepest;
    // (A heap: steep at its edge, rounded over its top, broken by blocks a metre or two across.)
    const lump = u > 0 ? (0.75 + 0.5 * sineHash(i * 1.3 + seed, j * 0.7)) : 0, h = height * Math.sqrt(u) * lump;
    pos.set([x, groundAt(x, y) + h - (u > 0 ? 0 : 0.3), -y], 3 * k);
    if (i < nx - 1 && j < ny - 1 && (u > 0 || inward[k + 1]! > 0 || inward[k + nx]! > 0 || inward[k + nx + 1]! > 0)) index.push(k, k + 1, k + nx, k + 1, k + nx + 1, k + nx);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** The landmark standing in place of each building the village leaves out (`kept`: the indices it draws): the area's
 * buildings (`offsets` into `ring`, x, y pairs) whose middle is in `box` and not kept, each the nearest of `spots`
 * within NEAR m. The rules' fallen name buildings by their index: this is how a blow on the church's building reaches
 * the church. */
export function landmarksOver(offsets: readonly number[], ring: Float32Array, kept: ReadonlySet<number>, spots: readonly { name: string; x: number; y: number }[], box: PatchBox): Map<number, string> {
  const out = new Map<number, string>();
  for (let k = 0; k + 1 < offsets.length; k++) {
    if (kept.has(k)) continue;
    let x = 0, y = 0;
    const a = 2 * offsets[k]!, b = 2 * offsets[k + 1]!, n = (b - a) / 2;
    for (let i = a; i < b; i += 2) { x += ring[i]! / n; y += ring[i + 1]! / n; }
    if (x < box.x0 || y < box.y0 || x > box.x0 + box.w || y > box.y0 + box.h) continue;
    let best: { name: string; d: number } | null = null;
    for (const q of spots) { const d = Math.hypot(q.x - x, q.y - y); if (d < NEAR && (!best || d < best.d)) best = { name: q.name, d }; }
    if (best) out.set(k, best.name);
  }
  return out;
}

/** How far a left-out building's middle may be from the landmark it is given to, m. */
export const NEAR = 80;

/** A landmark that can fall: the object standing (in the scene, three's axes), its footprint ([x, y], the area's frame) or
 * its box's when none. */
export interface Fallable { name: string; object: THREE.Object3D; ring?: readonly (readonly [number, number])[] }

/** The landmarks' falls: `fall(name, t)` starts one at the battle's time t, s (true if it is known), `at(t)` holds every
 * fallen one at t s after its fall, `update(now)` (the battle's time, s) moves them and gives their dust, `stand()` puts
 * every one back (a new battle), `group` their mounds and baked falls. */
export interface LandmarkFalls { group: THREE.Group; fall(name: string, t: number): boolean; at(t: number | null): void; update(now: number): LoosePuff[]; stand(): void; names: string[] }

/** The falls of `list` on the drawn ground `groundAt`; with the rubble kit `kit` (landmarkRuin.ts, KIT's order), each
 * mound heaped with its landmark's broken pieces, stubs and tower base; `baked(group)` its baked falls (landmarkBakes.ts),
 * made ready in the group, with the core material to stand them again. */
export function createLandmarkFalls(list: readonly Fallable[], groundAt: HeightFn, kit?: readonly THREE.BufferGeometry[], baked?: { make(group: THREE.Group): Map<string, BakedFall>; core: THREE.Material }): LandmarkFalls {
  const group = new THREE.Group(), bakedFalls = baked?.make(group) ?? new Map<string, BakedFall>(), rubble = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.36, 0.33, 0.3), roughness: 0.95, metalness: 0 });
  group.name = 'landmark falls';
  const box = new THREE.Box3(), falling = new Map<string, { f: Fallable; began: number; x0: number; y0: number; tall: number; rise: number; mound: THREE.Object3D; at: { x: number; y: number; z: number; r: number } }>(), dust: LoosePuff[] = [];
  let held: number | null = null, shown = true;
  // Each landmark's mound and ruin made now, not in its fall: the view's warm-up behind the table (lookView.ts
  // warmBehind) draws them once, under the ground, and builds their materials' pipelines with the world's; the battle's
  // first update hides them until their falls. (Made in the fall, geisa-hold's seven landmarks falling together built
  // some 120 materials and shadow variants in play: frames of 480 to 510 ms on the 3070, 2026-12-12.)
  const ruins = new Map<string, { mound: THREE.Object3D; tall: number; rise: number; at: { x: number; y: number; z: number; r: number } }>();
  for (const f of list) {
    if (bakedFalls.has(f.name) || ruins.has(f.name)) continue;
    f.object.updateWorldMatrix(true, true);
    box.setFromObject(f.object);
    const ring = f.ring ?? [[box.min.x, -box.max.z], [box.max.x, -box.max.z], [box.max.x, -box.min.z], [box.min.x, -box.min.z]];
    const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cy = ring.reduce((s, p) => s + p[1], 0) / ring.length, r = Math.max(...ring.map(p => Math.hypot(p[0] - cx, p[1] - cy)));
    const height = Math.min(FALL.most, Math.max(FALL.least, (box.max.y - box.min.y) * FALL.mound));
    // (With the kit: the heap under the pieces in the landmark's own colours, and the ruin on it, read while it stands.)
    const look = kit ? landmarkLook(f.object, ring) : null, geometry = rubbleMound(ring, height, groundAt, f.name.length), heap = new THREE.Mesh(look ? moundPlaces(geometry, look, f.name.length) : geometry, look ? moundMaterial(look) : rubble), mound = new THREE.Group();
    heap.castShadow = heap.receiveShadow = true;
    mound.add(heap);
    if (kit && look) mound.add(landmarkRuin(kit, look, ring, height, groundAt, f.name.length));
    mound.position.y = -(height + 1);
    group.add(mound);
    ruins.set(f.name, { mound, tall: Math.max(1, box.max.y - box.min.y), rise: height + 1, at: { x: cx, y: cy, z: groundAt(cx, cy), r } });
  }
  return {
    group, names: list.map(f => f.name),
    fall(name, now) {
      const f = list.find(q => q.name === name);
      if (!f || falling.has(name)) return !!f;
      f.object.updateMatrixWorld(true);
      // (With a bake of its own: no mound, the bake plays in its place, under the dust.)
      if (bakedFalls.has(name)) { box.setFromObject(f.object); const c = box.getCenter(new THREE.Vector3()), r = Math.max(4, Math.hypot(box.max.x - box.min.x, box.max.z - box.min.z) / 2); falling.set(name, { f, began: now, x0: f.object.position.x, y0: f.object.position.y, tall: 1, rise: 0, mound: new THREE.Group(), at: { x: c.x, y: -c.z, z: groundAt(c.x, -c.z), r } }); return true; }
      const ruin = ruins.get(name)!;
      ruin.mound.position.y = -ruin.rise;
      ruin.mound.visible = true;
      falling.set(name, { f, began: now, x0: f.object.position.x, y0: f.object.position.y, tall: ruin.tall, rise: ruin.rise, mound: ruin.mound, at: ruin.at });
      return true;
    },
    at(t) { held = t; },
    update(now) {
      dust.length = 0;
      // (The warm-up over: the mounds not fallen hidden, passed over by the walks and the draws.)
      if (shown) { shown = false; for (const [name, ruin] of ruins) if (!falling.has(name)) ruin.mound.visible = false; }
      for (const [name, q] of falling) {
        const t = held ?? now - q.began, u = Math.min(1, Math.max(0, t / FALL.s)), drop = u * u * (3 - 2 * u), own = bakedFalls.get(name);
        if (own) {
          // (Its own collapse: the standing model gone at once, the bake falling in its place.)
          q.f.object.visible = t < 0;
          if (t >= 0) playBaked(own, q.f.object, t);
        } else {
          // The landmark sinks, shaking, eased in, and is gone once under; the mound rises out of the ground as it sinks.
          q.f.object.position.y = q.y0 - drop * q.tall * 1.05;
          q.f.object.position.x = q.x0 + (sineHash(t * 40, 1) - 0.5) * 2 * FALL.shake * (1 - u);
          q.f.object.visible = u < 1;
          q.mound.position.y = -(1 - drop) * q.rise;
        }
        if (t < 0.2 || t > DUST.s + 0.2) continue;
        const f = (t - 0.2) / DUST.s;
        for (let k = 0; k < DUST.puffs; k++) {
          const a = sineHash(k, name.length) * 2 * Math.PI, w = sineHash(name.length, k), rr = q.at.r * (0.2 + 1.5 * w) * (0.5 + Math.sqrt(f));
          dust.push({ x: q.at.x + Math.cos(a) * rr + 2.2 * t * 0.35, y: q.at.y + Math.sin(a) * rr + 1.1 * t * 0.35, z: q.at.z + 2 + DUST.rise * t * (0.4 + w), size: DUST.from + (DUST.to - DUST.from) * Math.sqrt(f), f, colour: DUST.colour, density: DUST.density * (1 - f) ** 0.7, seed: (a + w) % 1 });
        }
      }
      return dust;
    },
    stand() {
      for (const [name, q] of falling) {
        q.f.object.position.x = q.x0;
        q.f.object.position.y = q.y0;
        q.f.object.visible = true;
        // (Its mound kept, hidden, for its next fall.)
        q.mound.visible = false;
        q.mound.position.y = -q.rise;
        const own = bakedFalls.get(name);
        if (own && baked) bakedFalls.set(name, standBaked(own, group, ownOf.get(name) ?? null));
      }
      falling.clear();
      held = null;
    },
  };
}
