/**
 * @module
 * A fallen building placed (collapse.ts): its pieces stood from the bakes as collapsePlan.ts lays them (or its burst,
 * too small for one), the ground and heap it leaves, and its own paint on the bakes' faces, each a job of the
 * collapses' queue.
 */

import * as THREE from 'three/webgpu';
import { steadyShadowKeys } from '../core/steadyCasters';
import type { Footprint, HousePaint } from '../houses/houseTypes';
import { ringArea } from '../houses/footprintGeometry';
import type { FallenPose } from '../view';
import type { HeightFn } from '../types';
import type { PaintData } from './collapsePaint';
import { ARCHETYPES, collapsePlan, type Archetype, type BakeSize, type CollapsePiece } from './collapsePlan';
import { blowApart } from './blowApart';
import { rubbleGround } from './rubbleGround';
import { collapseHeap, heapHeight } from './collapseHeap';
import type { HeapPool } from './heapPool';
import { prepare, type Bakes, type Prepared } from './collapseBakes';
import { OFF, type CollapseLook, type Down } from './collapseShared';
import { holdStill } from '../core/stillMatrices';

/** `down`'s pieces built for `house`, fallen as `f`: each its archetype's bake of its variant, stretched to its piece
 * and its height, turned and set on the house's lowest ground; or, too small for a bake, its burst. */
export function placeDown(down: Down, house: Footprint, f: FallenPose, bakes: Bakes, look: CollapseLook, groundAt: HeightFn, pool?: Map<string, Prepared[]>, paint: HousePaint | null = null, rubble: HeapPool | null = null, jobs: Jobs = NOW): void {
  const { later, soon, prime } = jobs;
  const base = house.ground?.min ?? house.base, sizes = Object.fromEntries(ARCHETYPES.map(n => [n, bakes[n].size])) as Record<Archetype, BakeSize>;
  const plan = collapsePlan(house, f.x === null || f.y === null ? null : { x: f.x, y: f.y }, sizes);
  if (!plan.length) {
    if (!OFF.has('cover')) later(() => down.group.add(rubbleGround(house.ring, groundAt)));
    soon(() => { jobs.hide(); down.burst = blowApart(house.ring, house.top - house.base, groundAt, look.core, f.index); down.group.add(down.burst.mesh); });
    return;
  }
  groundJobs(down, house, f, look, groundAt, paint, rubble, later);
  paintDown(down, plan, bakes, look, paint, base);
  for (const [k, p] of (OFF.has('pieces') ? [] : plan).entries()) {
    const key = `${p.archetype}_${p.variant}`, size = bakes[p.archetype].size;
    // (Each piece a job of its own, its clone the pool's if it has one; the first ahead of other buildings' work, the
    // house hidden with it.)
    const job = () => { if (k === 0) jobs.hide(); stand(down, p, pool?.get(key)?.pop() ?? prepare(bakes, p.archetype, p.variant, look), size, base); };
    if (k === 0) soon(job); else later(job);
    if (pool) later(() => (pool.get(key) ?? pool.set(key, []).get(key)!).push(prime(prepare(bakes, p.archetype, p.variant, look))));
  }
}

/** The ground a fall leaves (dirt and scorch over its outline, not the floor the ground's shading paints there) and a
 * big building's heap, rising as it falls, in its own look: `later` jobs. */
export function groundJobs(down: Down, house: Footprint, f: FallenPose, look: CollapseLook, groundAt: HeightFn, paint: HousePaint | null, rubble: HeapPool | null, later: (job: () => void) => void): void {
  if (!OFF.has('cover')) later(() => down.group.add(rubbleGround(house.ring, groundAt)));
  const high = heapHeight(ringArea(house.ring).area);
  if (high > 0 && look.kit && look.trim && look.albedo && !OFF.has('heap')) {
    const pairs = Array.from({ length: house.ring.length / 2 }, (_, k) => [house.ring[2 * k]!, house.ring[2 * k + 1]!] as [number, number]), { albedo, trim } = look;
    later(() => { down.heap = { ...collapseHeap(albedo, trim, paint, pairs, high, groundAt, f.index), pool: rubble, isHeaped: false }; down.group.add(down.heap.mound); });
  }
}

/** `down`'s own look for `plan`: its walls' and roof's strips and tints on the bakes' faces (one an archetype), soot
 * toward the building's middle. */
export function paintDown(down: Down, plan: readonly CollapsePiece[], bakes: Bakes, look: CollapseLook, paint: HousePaint | null, base: number): void {
  const reach = Math.max(...plan.map(p => Math.hypot(p.cx - plan[0]!.cx, p.cy - plan[0]!.cy)), 0) + 8, mid = plan.reduce((m, p) => m.add(new THREE.Vector3(p.cx / plan.length, 0, -p.cy / plan.length)), new THREE.Vector3());
  mid.y = base;
  const paints = new Map<Archetype, PaintData>();
  if (look.paint) for (const p of plan) if (!paints.has(p.archetype)) paints.set(p.archetype, look.paint.dataFor(bakes[p.archetype].bands, paint, mid, reach));
  down.paints = paints;
  down.painted = look.paint?.material;
}

/** Where a fall's work goes (houseCollapses' queue): `later` the queue, `soon` ahead of it (a building's first piece),
 * `prime` a new pool clone drawn once, `hide` the house left out. */
export interface Jobs { later(job: () => void): void; soon(job: () => void): void; prime(r: Prepared): Prepared; hide(): void }

/** Every job done at once (the warm-up's and the checks' own placing). */
const NOW: Jobs = { later: job => job(), soon: job => job(), prime: r => r, hide: () => undefined };

/** Piece `p` of `down` stood from `ready`, stretched, turned and set on the ground `base`. */
export function stand(down: Down, p: CollapsePiece, ready: Prepared, size: BakeSize, base: number): void {
  const holder = new THREE.Group();
  const own = down.paints?.get(p.archetype), shared = own ? down.painted : undefined;
  if (own && shared) ready.root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.userData.face === 'house') { m.material = shared; m.userData.paint = own; } });
  steadyShadowKeys(ready.root);
  // (Its cut faces read its paint too: their embers' heat, charredCore.)
  if (own) ready.root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && (m.userData.face === 'core' || m.userData.face === 'inside')) m.userData.paint = own; });
  // (Its box's middle on the piece's: the L's is off its origin.)
  ready.root.scale.set(p.sx, p.sy, p.sz);
  ready.root.position.set(-size.cx * p.sx, 0, -size.cz * p.sz);
  holder.add(ready.root);
  holder.position.set(p.cx, base, -p.cy);
  holder.rotation.y = p.turn;
  // (Held still, its bones too: a fall's pose composes the bones it moves (boneClip.ts), and a piece standing in its
  // staged damage, or waiting for its fall, costs three's matrix walk nothing: core/stillMatrices.ts.)
  holdStill(holder);
  down.group.add(holder);
  down.pieces.push({ clip: ready.clip, duration: ready.duration, x: p.cx, y: p.cy, z: base, r: (Math.max(Math.abs(size.length * p.sx), size.depth * p.sz)) / 2, delay: p.delay, shown: -1, root: ready.root });
}
