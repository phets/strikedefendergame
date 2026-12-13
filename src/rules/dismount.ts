/**
 * Dismounts (a video game's rules; the owner, 2026-11-30, the BMP-2 of the Harz design): a vehicle whose type carries
 * a squad (`dismount`) drops it, once, when it comes within its `reach` of a free building (the battle's building
 * places, src/rules/ground.ts); each of the nearest free buildings within its `spread` (its `count` at most) becomes a
 * nest of the squad's type: an enemy that stands in its building and does not move, a vehicle to the rules (hit,
 * picked, firing and paid for as any; it belongs to its carrier's wave). A building with a nest is taken: no other
 * squad or unit of ours can hold it. A carrier knocked out before it reaches buildings never drops its squad. Pure;
 * stepped by src/rules/step.ts.
 *
 * @module
 */
import type { XY } from './pattern';
import type { Balance } from './spec';
import type { Battle, Vehicle } from './state';

/** A type's squad (src/balance.json `types`, the BMP-2's): the type of the nest it makes, how close to a building its
 * carrier must come for it to get out, m, how far from the carrier then its men go, m, and the most buildings they
 * take. */
export interface DismountSpec { type: string; reach: number; spread: number; count: number }

/** The squads that get out this step: each carrier on the map, not yet emptied, within its reach of free buildings,
 * fills the nearest of them; `place(v)` is where a vehicle stands, `isFree(id)` whether a place is free (none of ours
 * and no nest in it, src/rules/ground.ts isFree). */
export function dismountSquads(s: Battle, b: Balance, place: (v: Vehicle) => XY, isFree: (id: string) => boolean): void {
  if (!b.spots?.length) return;
  for (const v of [...s.vehicles]) {
    const squad = b.types[v.type]?.dismount;
    if (!squad || v.hp <= 0 || v.along < 0 || v.isEmptied || v.at) continue;
    const at = place(v);
    // (The distance first, the free check only for the few near: a town has hundreds of places.)
    const near = b.spots
      .filter(sp => sp.kind === 'building' && Math.abs(sp.x - at.x) <= squad.spread && Math.abs(sp.y - at.y) <= squad.spread)
      .map(sp => ({ sp, d: Math.hypot(sp.x - at.x, sp.y - at.y) }))
      .filter(q => q.d <= squad.spread && isFree(q.sp.id))
      .sort((p, q) => p.d - q.d || (p.sp.id < q.sp.id ? -1 : 1))
      .slice(0, squad.count);
    if (!near.length || near[0]!.d > squad.reach) continue;
    v.isEmptied = true;
    near.forEach(({ sp }, k) => s.vehicles.push({ id: `${v.id}-n${k}`, type: squad.type, route: v.route, slot: v.slot, along: v.along, hp: b.types[squad.type]?.hp ?? 100,
      reloadAt: 0, wave: v.wave, at: { x: sp.x, y: sp.y }, spot: sp.id }));
  }
}
