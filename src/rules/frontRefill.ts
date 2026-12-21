/**
 * The enemy's line kept full (a video game's rules; the owner, 2026-12-12, BORDER: "red's side of the border stays
 * full. Each red border tank killed is replaced by one driving up the roads, which are already full of them at the
 * start, so red's line never empties"): a front may name a refill for the enemy's line (`front.theirs.refill`).
 *
 * - **What is kept:** on each stretch, the enemy's line tanks of the line's type (the ones it started with, and those
 *   sent to replace them): `theirs.each` of them, and `queued` more, on the stretch or on their way to it. The
 *   columns that join the line are not counted: they attack, the line only holds its side.
 * - **At the start** the `queued` of each stretch are already on its road, QUEUED_M short of its end and driving up.
 * - **A tank lost** is replaced at once by one that enters at the road's start and drives up to the same stretch (it
 *   chooses nothing: it joins the line it fills). The road is a column road reaching that stretch (a wave's whose
 *   sector holds it), never one out of a source that can be flattened, so a flattened zone sends nobody.
 * - **The cue** is the tanks themselves, driving up the roads one after another as the line loses them.
 * - **Called off** (src/rules/frontCallOff.ts): no tank is sent any more, and those on their way turn back.
 *
 * Pure; no dice. Its tanks are of no wave (`wave` -1, as the line's own): they are never part of the push and never
 * beaten.
 *
 * @module
 */
import type { Balance } from './spec';
import type { Battle, Vehicle } from './state';
import type { FrontState } from './front';
import { onStretch, type FrontSpec } from './frontFrame';
import { roadsOf } from './ground';
import { sourceOfWave } from './frontSources';
import { sectorOf } from './state';

/** A front's refill of the enemy's line (`front.theirs.refill`): how many tanks more than the line's own each stretch
 * keeps on its way to it. */
export interface RefillPlan { queued: number }

/** How far short of its road's end a queued tank starts, m (and each further one a column's gap more). */
const QUEUED_M = 900;

/** The battle's route a refill for stretch `k` drives (its index), or -1 where no column road reaches it: the first
 * wave row whose sector holds `k` and that rolls out of no source that can be flattened. */
function refillRouteOf(b: Balance, k: number): number {
  const w = b.waves, rows = b.waveRoutes ?? 0;
  if (!w) return -1;
  for (let r = 0; r < rows; r++) {
    if ((sectorOf(w, r) & (1 << k)) === 0) continue;
    const id = sourceOfWave(w, r), z = id ? b.front?.sources?.find(q => q.id === id) : undefined;
    if (!z?.box) return r;
  }
  return -1;
}

/** How many of the line's tanks stretch `k` has now, on it or on their way to it (the module's note). */
function keptOn(s: Battle, f: FrontSpec, k: number): number {
  let n = 0;
  for (const v of s.vehicles) if (v.hp > 0 && v.wave < 0 && !v.flank && v.type === f.theirs.type && (v.refill ?? v.stretch) === k) n++;
  return n;
}

/** A tank sent to fill stretch `k` on route `route`, `along` m along it. */
function sendRefill(s: Battle, b: Balance, f: FrontSpec, front: FrontState, k: number, route: number, along: number): void {
  const n = (front.refilled = (front.refilled ?? 0) + 1);
  const v: Vehicle = { id: `l${n}`, type: f.theirs.type, route, slot: 0, along, hp: b.types[f.theirs.type]?.hp ?? 100, reloadAt: 0, wave: -1, refill: k };
  s.vehicles.push(v);
}

/** This step's refill (the module's note): nothing in a front without one. The first step puts each stretch's queued
 * tanks on its road; every step after sends one for each tank a stretch lacks, from its road's start, behind the
 * last vehicle on that road. */
export function refillLine(s: Battle, b: Balance, f: FrontSpec, front: FrontState): void {
  const plan = f.theirs.refill;
  // (None once the enemy's attack is called off: src/rules/frontCallOff.ts.)
  if (!plan || front.isForming || front.calledOffAt !== undefined) return;
  const isFirst = front.refilled === undefined;
  if (isFirst) front.refilled = 0;
  for (let k = 0; k < f.stretches; k++) {
    const route = refillRouteOf(b, k), r = s.routes[route];
    if (!r) continue;
    const want = onStretch(f.theirs.each, k) + plan.queued;
    for (let lack = want - keptOn(s, f, k), j = 0; lack > 0; lack--, j++) {
      if (isFirst) { sendRefill(s, b, f, front, k, route, Math.max(0, r.length - QUEUED_M - j * b.column.gap)); continue; }
      sendRefill(s, b, f, front, k, route, tailOf(s, b, route));
    }
  }
}

/** Where a vehicle entering route `route` now starts, m: at its start, or a gap behind the last vehicle on its road. */
function tailOf(s: Battle, b: Balance, route: number): number {
  const road = roadsOf(s.routes);
  let tail = b.column.gap;
  for (const v of s.vehicles) if (v.hp > 0 && !v.at && road[v.route] === road[route]) tail = Math.min(tail, v.along);
  return Math.min(0, tail - b.column.gap);
}
