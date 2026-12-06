/**
 * What an aim would catch (a video game's rules; the owner, 2026-11-29: "light those it will catch", and "a ghost of
 * the column at impact"): for an order of asset `a`'s weapon pressed at `start` and dragged to `end`, when its hits land,
 * the enemy vehicles their areas would touch then, and where every running vehicle will be then. The page lights the
 * caught ones and draws the ghosts from this, so what is lit is the rules' own answer, not the picture's guess.
 *
 * It reads the order as orderStrike lays it (src/rules/order.ts): the fixed footprint, its aims and each hit's scatter
 * drawn from a copy of the battle's random stream (so the same draws the order will take, as long as nothing draws in
 * between: the battle stepped), a guided missile on the vehicle it would take, and the column driven on to the impact
 * as if nothing stops it (a halt or a jam before then is not foreseen); a vehicle in smoke has no ghost and is never lit
 * (src/rules/smoke.ts). A drop catches nothing. Pure; read-only.
 *
 * @module
 */
import { aimsOf, layPattern, type XY } from './pattern';
import { createRng } from './rng';
import { isInSmoke } from './smoke';
import { alongAfter, placeAfter, vehiclePlace } from './vehicles';
import { approachOf } from './order';
import { pickedTargets } from './refusal';
import type { AssetSpec, WeaponSpec } from './spec';
import type { Battle } from './state';

/** An aim's catch: when its hits land (game time, s), the ids of the vehicles they would touch, and each running
 * vehicle's place then (its id; m, the area's frame), the ghost column; all empty when the order could not be given. */
interface Catch { at: number; caught: string[]; ghosts: { id: string; x: number; y: number }[] }

/** What an order of asset `a`'s weapon `w`, pressed at `start` and dragged to `end`, would catch (with `more`, a
 * guided call's further presses, src/rules/refusal.ts picksOf: every vehicle it picks). */
export function catchOf(s: Battle, a: AssetSpec, w: WeaponSpec, start: XY, end: XY, more: readonly XY[] = []): Catch {
  const none: Catch = { at: s.time, caught: [], ghosts: [] };
  const hits = hitsOf(s, a, w, start, end, more);
  if (!hits) return none;
  const dtS = hits.at - s.time, body = s.cfg.column.body;
  // (None for a vehicle in smoke: its forecast is hidden, src/rules/smoke.ts.)
  const ghosts = s.vehicles.filter(v => v.hp > 0 && alongAfter(s, s.cfg, v, dtS) >= 0 && !isInSmoke(s, vehiclePlace(s, v))).map(v => { const p = placeAfter(s, s.cfg, v, dtS); return { id: v.id, x: p.x, y: p.y }; });
  const caught = w.drop || w.damage <= 0 ? [] : ghosts.filter(g => hits.points.some(p => Math.hypot(g.x - p.x, g.y - p.y) - body < w.radius)).map(g => g.id);
  return { at: hits.at, caught, ghosts };
}

/** When and where an order's hits would land, or null when it could not be given (a guided one with nothing to take). */
function hitsOf(s: Battle, a: AssetSpec, w: WeaponSpec, start: XY, end: XY, more: readonly XY[]): { at: number; points: XY[] } | null {
  if (w.guided) {
    const targets = pickedTargets(s, w, [start, ...more]), g = w.guided;
    if (targets.some(v => !v) || !a.pass) return null;
    const at = s.time + g.lead + g.standOff / g.speed;
    return { at, points: targets.map(v => { const p = placeAfter(s, s.cfg, v!, at - s.time); return { x: p.x, y: p.y }; }) };
  }
  const rng = createRng(1);
  rng.state = s.rng.state;
  const aims = aimsOf(w.pattern, layPattern(w.pattern, start, end, approachOf(a)), rng);
  const points = aims.map(p => { const r = w.scatter * Math.sqrt(rng.next()), t = rng.next() * 2 * Math.PI; return { x: p.x + Math.sin(t) * r, y: p.y + Math.cos(t) * r }; });
  return { at: s.time + w.toImpact, points };
}
