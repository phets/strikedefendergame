/**
 * Our ground units (a video game's rules): bought with kill money and placed on prepared spots
 * (the mission's `spots`), at any time; from then on they fight by themselves and cannot be ordered. Each fires at the
 * nearest running enemy vehicle in its reach, at its own rate. An enemy vehicle that can fire on the ground and has one
 * of our units in its reach halts and fights it ("halt and fight", his choice): it stops, fires at the nearest at its
 * own rate, and drives on once the unit is gone; the vehicles behind it on its road close up and wait (the road's
 * queue). Our own strikes hurt our units as they hurt the enemy's (src/rules/step.ts applyBurst). A unit destroyed frees
 * its spot. No dice: every number is the balance table's. Pure; stepped by src/rules/step.ts.
 *
 * @module
 */
import type { XY } from './pattern';
import type { Balance } from './spec';
import type { Battle, Vehicle } from './state';
import type { Route } from './road';
import { isStanding, wearBuilding, stageBookOf } from './buildings';

/** A shot of one of our units, for the picture: the unit, the vehicle it fired at, when (game time, s). A shot at
 * the front (src/rules/front.ts) also keeps whose it was and its two ends as they were when it was fired (m): the
 * shooter and its target drive on, the shot does not follow them. */
export interface UnitShot { unit: string; target: string; t: number; side?: 'ours' | 'theirs'; from?: XY; to?: XY }

/** How long a unit's shot is kept for the picture, s (the TOW's flight and its fading trail: src/render/units/unitFire.ts). */
const SHOT_S = 8;

/** A unit type (src/balance.json `units`, one row by role): its name, its model's id and its shot (`tow` or `gun`, for
 * the picture), the spot kind it
 * fits, its reach, m, its damage a shot and the time between shots, s, its hit points, its price and how long it takes
 * to arrive on its spot, s. */
export interface UnitRow { id: string; name: string; model: string; shot: 'tow' | 'gun'; fits: 'field' | 'building'; reach: number; damage: number; reload: number; hp: number; price: number; delay: number }

/** A prepared spot (the mission's data): its id, its middle (m, the area's frame), the way its entrance faces (rad,
 * clockwise from north) and its kind (a dug-in field position, or a building to hold). */
export interface Spot { id: string; x: number; y: number; heading: number; kind: 'field' | 'building';
  /** A house's index in its area's buildings (buildings.json: the picture draws its outline), when known. */
  building?: number }

/** An enemy vehicle type's fire on the ground (src/balance.json `types[].ground`): its reach, m, its damage a shot and
 * the time between shots, s. */
export interface GroundFire { range: number; damage: number; reload: number }

/** One of our units on its spot: its type's row id, its hit points, when it is in place (it fights and can be hit
 * from then on) and when it can fire next (game time, s). */
export interface Unit { id: string; row: string; spot: string; hp: number; readyAt: number; reloadAt: number }

/** A unit's row. */
export const rowOf = (b: Balance, u: Unit): UnitRow => b.units!.find(r => r.id === u.row)!;

/** How far from a battle's routes a building may stand and still be one of its places, m (a T-72's reach on the
 * ground is 280 m: a house farther off holds no column). */
export const PLACE_REACH = 300;

/** The building places of a battle (for the paratroopers): of the area's places (the middles of the
 * buildings near its roads: the area's houses.json, tools/bake/houses.ts), those within `reach` m of one of the battle's
 * routes, as building spots each named by its place's index (`h<k>`), so a battle and its picture name them alike. */
export function placesNear(routes: readonly Route[], places: readonly (readonly [number, number, number?])[], reach: number): Spot[] {
  const pts: [number, number][] = [];
  for (const r of routes) for (let d = 0; d <= r.length; d += reach / 4) { let i = r.cum.findIndex(v => v >= d); if (i < 1) i = 1; const a = r.pts[i - 1]!, q = r.pts[i]!, f = (d - r.cum[i - 1]!) / Math.max(1e-9, r.cum[i]! - r.cum[i - 1]!); pts.push([a[0] + (q[0] - a[0]) * f, a[1] + (q[1] - a[1]) * f]); }
  const out: Spot[] = [];
  places.forEach(([x, y, building], k) => { if (pts.some(([px, py]) => Math.abs(px - x) <= reach && Math.abs(py - y) <= reach && Math.hypot(px - x, py - y) <= reach)) out.push({ id: `h${k}`, x, y, heading: 0, kind: 'building', ...(building !== undefined ? { building } : {}) }); });
  return out;
}

/** Where each team of a drop released over `aims` would land (no drop outside a building's gliding distance): for each
 * aim in turn, the nearest free building place within its glide reach,
 * less the drop's scatter so the team surely reaches it, not taken by a team before it; null when any team would find
 * none (the drop may not be released there). The page draws the same answer while a drop line is drawn. */
export function dropPlan(s: Battle, b: Balance, aims: readonly XY[], drop: { glide: number }, scatter = 0): Spot[] | null {
  const each = dropTargets(s, b, aims, drop, scatter);
  return each.every(sp => sp) ? (each as Spot[]) : null;
}

/** Each team's house for a drop over `aims`, as dropPlan chooses it, or null for a team that would find none: the
 * page marks that team on a refused line. */
export function dropTargets(s: Battle, b: Balance, aims: readonly XY[], drop: { glide: number }, scatter = 0): (Spot | null)[] {
  const taken = new Set<string>(), reach = Math.max(0, drop.glide - scatter);
  return aims.map(p => {
    let best: Spot | null = null, bestD = reach;
    for (const sp of b.spots ?? []) {
      if (sp.kind !== 'building' || taken.has(sp.id) || !isFree(s, sp.id)) continue;
      const d = Math.hypot(sp.x - p.x, sp.y - p.y);
      if (d <= bestD) { best = sp; bestD = d; }
    }
    if (best) taken.add(best.id);
    return best;
  });
}

/** A paratroop team landing at `p` (nothing moves on the ground: all its movement is under canopy): it glides to its planned house (`planned`, the drop's plan) if that is still free and within reach,
 * else to the nearest free building place within the drop's glide reach, and holds it from now as a unit of the drop's
 * row; or it comes down short of one and is lost (a white cloth where it fell, `chutes`). */
export function landTeam(s: Battle, b: Balance, p: XY, drop: { row: string; glide: number }, planned?: string): void {
  const r = b.units?.find(q => q.id === drop.row), plan = planned ? b.spots?.find(q => q.id === planned) : undefined;
  let best: Spot | null = plan && isFree(s, plan.id) && Math.hypot(plan.x - p.x, plan.y - p.y) <= drop.glide ? plan : null, bestD = best ? -1 : drop.glide;
  for (const sp of b.spots ?? []) {
    if (sp.kind !== 'building' || !isFree(s, sp.id)) continue;
    const d = Math.hypot(sp.x - p.x, sp.y - p.y);
    if (d <= bestD) { best = sp; bestD = d; }
  }
  if (r && best) s.units.push({ id: `u${s.units.length}`, row: r.id, spot: best.id, hp: r.hp, readyAt: s.time, reloadAt: s.time });
  else (s.chutes ??= []).push({ x: p.x, y: p.y, t: s.time });
}

/** Each spots list's spots by id, made once a list (the rules look a spot up many times a step). */
const spotMaps = new WeakMap<readonly Spot[], Map<string, Spot>>();

/** Spot `id` of `spots`, or undefined. */
function spotOf(spots: readonly Spot[] | undefined, id: string): Spot | undefined {
  if (!spots) return undefined;
  let m = spotMaps.get(spots);
  if (!m) spotMaps.set(spots, (m = new Map(spots.map(q => [q.id, q]))));
  return m.get(id);
}

/** A unit's place (its spot's middle). */
export const unitPlace = (b: Balance, u: Unit): XY => { const p = spotOf(b.spots, u.spot)!; return { x: p.x, y: p.y }; };

/** Whether a unit is in place and standing (it fights and can be hit). */
export const isActive = (s: Battle, u: Unit): boolean => u.hp > 0 && s.time >= u.readyAt;

/** Whether spot `id` is free: no unit of ours standing on it or on its way to it, and no enemy nest in it
 * (src/rules/dismount.ts). */
export const isFree = (s: Battle, id: string): boolean => !s.units.some(u => u.spot === id && u.hp > 0) && !s.vehicles.some(v => v.spot === id && v.hp > 0) && isSpotStanding(s, id);

/** Whether spot `id`'s building still stands (src/rules/buildings.ts): a destroyed building is no one's place. A spot
 * without a known building always stands. */
function isSpotStanding(s: Battle, id: string): boolean {
  const sp = spotOf(s.cfg.spots, id);
  return sp?.building === undefined || isStanding(s.cfg.structures, s.wrecks, sp.building);
}

/** Whether building `index` has held an enemy nest or our team, standing or not (a house never held is empty: the
 * spare-the-town star counts the empty ones destroyed; a nest knocked out by the salvo that then levels its house
 * still made it the nest's house). Both stay in the battle's lists once down. */
export function isHeld(s: Battle, b: Balance, index: number): boolean {
  const spots = (b.spots ?? []).filter(sp => sp.building === index).map(sp => sp.id);
  return spots.some(id => s.units.some(u => u.spot === id) || s.vehicles.some(v => v.spot === id));
}

/** Buildings `indices` just destroyed (src/rules/buildings.ts): the enemy nest in one dies, knocked out by `by` (the
 * battle pays it through `knockOut`), and our team in one is lost. */
export function collapseHouses(s: Battle, b: Balance, indices: readonly number[], by: string, knockOut: (v: Vehicle) => void): void {
  const spots = new Set((b.spots ?? []).filter(sp => sp.building !== undefined && indices.includes(sp.building)).map(sp => sp.id));
  if (!spots.size) return;
  for (const v of s.vehicles) if (v.spot && spots.has(v.spot) && v.hp > 0) { v.hp = 0; v.by = by; knockOut(v); }
  for (const u of s.units) if (spots.has(u.spot)) u.hp = 0;
}

/** Places a unit of type `row` on spot `spot` if the money is there, the spot is free and fits it: it arrives after
 * its row's delay. False (and nothing done) otherwise, or once the battle is lost. */
export function placeUnit(s: Battle, row: string, spot: string): boolean {
  const r = s.cfg.units?.find(q => q.id === row), p = s.cfg.spots?.find(q => q.id === spot);
  if (!r || !p || p.kind !== r.fits || !isFree(s, spot) || s.money < r.price || s.hold <= 0) return false;
  s.money -= r.price;
  s.units.push({ id: `u${s.units.length}`, row, spot, hp: r.hp, readyAt: s.time + r.delay, reloadAt: s.time + r.delay });
  return true;
}

/** The nearest of `among` within `reach` of `at`, by `placeOf`, or null. */
function nearest<T>(among: readonly T[], placeOf: (t: T) => XY, at: XY, reach: number): T | null {
  let best: T | null = null, bestD = reach;
  for (const t of among) { const p = placeOf(t), d = Math.hypot(p.x - at.x, p.y - at.y); if (d <= bestD) { best = t; bestD = d; } }
  return best;
}

/** How far onto the map, m along its road, a vehicle must be before it fights our units or they fire at it (the
 * map's edge: nothing fights where the column only appears; src/balance.json column.edge, this when absent). */
export const EDGE_M = 150;

/** Whether vehicle `v` is far enough onto the map to fight or be fought (EDGE_M, or the table's column.edge). */
const isInPlay = (b: Balance, v: Vehicle): boolean => v.hp > 0 && v.along >= (b.column.edge ?? EDGE_M);

/** Whether vehicle `v` (running, in play) halts to fight: its type fires on the ground and one of our units in place
 * stands within its reach. */
function isFighting(s: Battle, b: Balance, v: Vehicle, at: XY): boolean {
  const g = b.types[v.type]?.ground;
  return !!g && isInPlay(b, v) && s.units.some(u => isActive(s, u) && Math.hypot(unitPlace(b, u).x - at.x, unitPlace(b, u).y - at.y) <= g.range);
}

/** The fire between our units and the enemy's vehicles this step: each unit in place at the nearest running vehicle in
 * its reach, each fighting vehicle at the nearest unit in its; `knockOut` is called for a vehicle knocked out (the
 * battle pays it), with the unit's id. */
export function groundFire(s: Battle, b: Balance, place: (v: Vehicle) => XY, knockOut: (v: Vehicle, by: string) => void): void {
  if (!s.units.length) return;
  s.unitShots = s.unitShots.filter(q => s.time - q.t < SHOT_S);
  // (Only vehicles in play, past the map's edge, are fired at or fire.)
  const running = s.vehicles.filter(v => isInPlay(b, v));
  for (const u of s.units) {
    if (!isActive(s, u) || s.time < u.reloadAt) continue;
    const r = rowOf(b, u), v = nearest(running, place, unitPlace(b, u), r.reach);
    if (!v) continue;
    u.reloadAt = s.time + r.reload;
    s.unitShots.push({ unit: u.id, target: v.id, t: s.time });
    v.hp -= r.damage;
    if (v.hp <= 0) { v.hp = 0; knockOut(v, u.id); }
  }
  const standing = s.units.filter(u => isActive(s, u));
  for (const v of running) {
    const g = b.types[v.type]?.ground;
    if (!g || v.hp <= 0 || s.time < v.reloadAt) continue;
    const u = nearest(standing, q => unitPlace(b, q), place(v), g.range);
    if (!u) continue;
    v.reloadAt = s.time + g.reload;
    u.hp = Math.max(0, u.hp - g.damage);
    // The house it holds wears down under the fire (src/rules/buildings.ts), and its fall takes the team with it.
    const house = spotOf(b.spots, u.spot)?.building;
    if (house !== undefined && s.cfg.buildings && wearBuilding(s.cfg.structures, s.wrecks, s.fallen, s.time, house, g.damage * s.cfg.buildings.fireShare, stageBookOf(s))) collapseHouses(s, b, [house], v.id, () => {});
  }
}

/** The vehicles' moves this step along their roads, as convoys (crowding only at the fixed emplacements): no vehicle
 * passes another on its road; each keeps at least
 * `column.gap` behind the one ahead while that one drives, and closes up to `column.jam` only behind one that is
 * stopped, then stops too, so a halt jams the column back from it. Only our emplacements stop a vehicle: fighting
 * one of our units (it stays), or the road's end at our position. A vehicle closer than its gap to the one ahead (it
 * just drove off) waits where it is, never backs up. `move(v)` is where `v` would be (m along its road) with nothing
 * in its way, its road's end at most. */
export function queueMoves(s: Battle, b: Balance, move: (v: Vehicle) => number, place: (v: Vehicle) => XY): void {
  const gap = b.column.gap, jam = b.column.jam ?? gap / 2, road = roadsOf(s.routes), byRoute = new Map<number, Vehicle[]>();
  for (const v of s.vehicles) if (v.hp > 0) { const r = road[v.route]!; (byRoute.get(r) ?? byRoute.set(r, []).get(r)!).push(v); }
  for (const list of byRoute.values()) {
    // Foremost first (the earlier sent first where two stand level): what is ahead holds everyone behind it.
    list.sort((p, q) => q.along - p.along || p.wave - q.wave || p.slot - q.slot);
    let ahead: number | null = null, isAheadStopped = false;
    for (const v of list) {
      // A nest in its building (src/rules/dismount.ts): it never moves and holds no one up.
      if (v.at) continue;
      if (s.units.length && isFighting(s, b, v, place(v))) { v.isHalted = true; ahead = v.along; isAheadStopped = true; continue; }
      const free = move(v), limit = ahead === null ? Infinity : ahead - (isAheadStopped ? jam : gap), end = s.routes[v.route]!.length;
      if (free > limit) {
        v.along = Math.max(v.along, limit);
        // Held behind a stopped one: stopped too (the jam runs back); behind a driving one: it follows at its gap.
        v.isHalted = isAheadStopped;
      } else v.along = free;
      ahead = v.along;
      isAheadStopped = v.isHalted === true || v.along >= end;
    }
  }
}

/** Each route's road: the index of the first route that runs the same road (the same start, end and length; a
 * mission makes one route a wave, so its waves from one entry are separate routes on one road). Kept by routes list. */
const ROADS = new WeakMap<readonly Route[], number[]>();
export function roadsOf(routes: readonly Route[]): number[] {
  let road = ROADS.get(routes);
  if (road) return road;
  const same = (p: Route, q: Route) => Math.abs(p.length - q.length) < 0.5 && p.pts[0]![0] === q.pts[0]![0] && p.pts[0]![1] === q.pts[0]![1] && p.pts.at(-1)![0] === q.pts.at(-1)![0] && p.pts.at(-1)![1] === q.pts.at(-1)![1];
  road = routes.map((r, i) => routes.findIndex((q, j) => j <= i && same(q, r)));
  ROADS.set(routes, road);
  return road;
}

/** Our units an area hurts: each unit in place within `radius` of `p` (its body `body` m round its spot) loses hit
 * points as a vehicle would (`share(gap)`: the share of the damage at that gap). */
export function hurtUnits(s: Battle, b: Balance, p: XY, radius: number, damage: number, body: number, share: (gap: number) => number): void {
  for (const u of s.units) {
    if (!isActive(s, u)) continue;
    const at = unitPlace(b, u), gap = Math.max(0, Math.hypot(at.x - p.x, at.y - p.y) - body);
    if (gap < radius) u.hp = Math.max(0, u.hp - damage * share(gap));
  }
}

/** What one order would do to our own units: each unit its hits would hurt (its place, the hit points it would lose,
 * whether it would be destroyed), by running the rules twice on copies of the battle, with the order and without it, to
 * the order's last hit. The same rules as the battle (src/rules/forecast.ts forecastFriendly). */
export interface FriendlyHit { id: string; at: XY; loss: number; isDown: boolean }
