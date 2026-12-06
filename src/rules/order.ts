/**
 * Ordering a call (a video game's rules): an asset's weapon laid on the pattern drawn, its aircraft's pass and break, a
 * guided weapon's missiles and a hovering aircraft's hold, the drop's preview. Split out of the old src/rules/battle.ts (now gone).
 *
 * @module
 */
import { STEP } from './clock';
import { aimsOf, layPattern, type XY } from './pattern';
import type { Spot } from './ground';
import { type Flight, flightAt, flightOf, flightTo } from './air';
import type { AssetSpec, WeaponSpec } from './spec';
import type { Battle, Vehicle } from './state';
import { nearestVehicle, placeAfter, typeOf, vehiclePlace } from './vehicles';
import { dropHouses, isReady, pickedTargets, picksOf, refusingVehicle } from './refusal';

/** An asset's approach for a click, rad (`approach`, degrees clockwise from north). */
export const approachOf = (a: AssetSpec): number => (a.approach * Math.PI) / 180;

/** The side an aircraft breaks to after its release: away from the nearest running anti-aircraft vehicle within half
 * again its reach of the release point (the threat it turns its back on); with none, to the right for the first of its
 * kind and alternating (an even asset number left), so a combined strike's aircraft fan out. */
function breakSide(s: Battle, f: Flight): 1 | -1 {
  const at = flightAt(f, f.releaseAt);
  let best = Infinity, side: 1 | -1 = (Number(f.asset.split('-')[1] ?? 1) % 2 === 0 ? -1 : 1);
  for (const v of s.vehicles) {
    const aa = typeOf(s.cfg, v).aa;
    if (!aa || v.hp <= 0 || v.along < 0) continue;
    const p = vehiclePlace(s, v), d = Math.hypot(p.x - at.x, p.y - at.y);
    if (d > 1.5 * aa.range || d >= best) continue;
    best = d;
    // The vehicle to the right of the heading (its cross product negative here): break left, and the other way.
    const cross = Math.sin(f.heading) * (p.y - at.y) - Math.cos(f.heading) * (p.x - at.x);
    side = cross < 0 ? -1 : 1;
  }
  return side;
}

/** A drop's preview while it is pressed at `start` (the drag sets only the C-130's heading): the house each
 * team will be planned into, exactly as orderStrike will plan it (dropHouses), or null for a team that would find none
 * (then the order is refused); empty for a weapon that drops nothing. */
export function dropPreview(s: Battle, w: WeaponSpec, start: XY): (Spot | null)[] {
  return w.drop ? dropHouses(s, { ...w, drop: w.drop }, start) : [];
}

/** How far from where it hovers a hovering aircraft takes a vehicle without a new pass: twice its launch stand-off. */
export const HOVER_REACH = 2;

/** Asset `a`'s flight hovering now (its hold not yet over, src/rules/air.ts Flight.holdUntil), or null. */
export const hoverOf = (s: Battle, a: AssetSpec): Flight | null =>
  s.flights.find(f => f.asset === a.id && f.holdUntil !== undefined && s.time >= f.releaseAt && s.time < f.holdUntil) ?? null;

/** Flight `f` hovering until `until` (game time, s): its leaving moved by as much. */
function holdFlightUntil(f: Flight, until: number): void {
  f.endAt += until - (f.holdUntil ?? f.releaseAt);
  f.holdUntil = until;
}

/** Orders asset `a`'s weapon `w` on the pattern drawn from `start` to `end` (src/rules/pattern.ts layPattern): its hits
 * land after its time to impact, each scattered; an aircraft asset flies the pass that carries them. A guided weapon
 * takes the vehicle nearest the press, and one more for each of `more` (the further presses of a call that picks
 * several, picksOf); its aircraft launches them short of the first vehicle (the drag, if any, sets the approach), all
 * at once, and each missile follows its own. An aircraft that hovers (its pass's `hover`, R4) stays over its launch
 * point until `hover` s after its missiles strike while it has rounds left, and a call in that time launches from there
 * at once, at vehicles within HOVER_REACH stand-offs (a call further off ends the hover and flies a new pass); it leaves
 * when its last missile strikes. One round of the weapon is spent a vehicle (one for an unguided order);
 * the asset then turns, or rearms once it is empty. False (and nothing done) while it is not ready, has too few rounds
 * of `w`, is given more presses than it picks (any for an unguided weapon), or a press has nothing to take. */
export function orderStrike(s: Battle, a: AssetSpec, w: WeaponSpec, start: XY, end: XY, more: readonly XY[] = []): boolean {
  if (!isReady(s, a, w) || (w.drop && s.money < w.drop.cost)) return false;
  if (more.length && (!w.guided || 1 + more.length > picksOf(s, a, w))) return false;
  const laid = layPattern(w.pattern, start, end, approachOf(a));
  // (A point weapon pressed nearest a vehicle under forest is refused, nothing fired: the owner, 2026-12-02. A guided one
  // finds no target there, below.)
  if (w.pattern.shape === 'point' && !w.guided && refusingVehicle(s, start, w)) return false;
  // A drop only where every team has a free roof near the press (dropHouses, what the preview showed); then it is paid
  // for, and each team is aimed at its house.
  const houses = w.drop ? dropHouses(s, { ...w, drop: w.drop }, start) : null;
  const plan = houses && houses.every(h => h) ? (houses as Spot[]) : null;
  if (w.drop && !plan) return false;
  const dropAims = plan ? plan.map(h => ({ x: h.x, y: h.y })) : null;
  if (w.drop) s.money -= w.drop.cost;
  let impactAt = s.time + w.toImpact, spent = 1;
  if (w.guided && a.pass) {
    const targets = pickedTargets(s, w, [start, ...more]);
    if (targets.some(v => !v)) return false;
    const first = targets[0]!, g = w.guided, launchAt = s.time + g.lead, then = placeAfter(s, s.cfg, first, g.lead);
    let flight = hoverOf(s, a);
    const over = flight ? flightAt(flight, flight.releaseAt) : null;
    const far = (v: Vehicle) => { const p = vehiclePlace(s, v); return over ? Math.hypot(p.x - over.x, p.y - over.y) : 0; };
    if (flight && targets.some(v => far(v!) > HOVER_REACH * g.standOff)) { holdFlightUntil(flight, s.time); flight = null; }
    if (flight) impactAt = launchAt + Math.max(...targets.map(v => far(v!))) / g.speed;
    else {
      const at = { x: then.x - Math.sin(laid.heading) * g.standOff, y: then.y - Math.cos(laid.heading) * g.standOff };
      flight = flightTo(`f${s.flown++}`, a.id, a.pass, at, laid.heading, s.time, launchAt, 200);
      flight.side = breakSide(s, flight);
      s.flights.push(flight);
      impactAt = launchAt + g.standOff / g.speed;
    }
    const f = flight, tick = Math.round(s.time / STEP), letter = (k: number) => (k ? String.fromCharCode(96 + k) : '');
    // The first missile keeps the id it always had (m and the flights flown); the others follow it, lettered; a
    // hover's later calls by their flight and their step.
    targets.forEach((v, k) => s.missiles.push({ id: over ? `m${f.id}h${tick}${letter(k)}` : `m${s.flown}${letter(k)}`, asset: a.id, weapon: w.id, target: v!.id, flight: f.id, launchAt }));
    spent = targets.length;
    // It hovers while it has rounds left (until its hover is over), and stays until its last missile strikes.
    const left = (s.rounds[a.id]?.[w.id] ?? 0) - spent;
    if (a.pass.hover && left > 0) holdFlightUntil(f, impactAt + a.pass.hover);
    else if (f.holdUntil !== undefined) holdFlightUntil(f, Math.max(s.time, impactAt));
  } else {
    // A point weapon unguided takes the vehicle nearest the press (the owner's "one chosen vehicle").
    const target = w.pattern.shape === 'point' ? nearestVehicle(s, start) : null;
    const aims = target ? [vehiclePlace(s, target)] : dropAims ?? aimsOf(w.pattern, laid, s.rng);
    const impacts = aims.map(p => {
      const r = w.scatter * Math.sqrt(s.rng.next()), t = s.rng.next() * 2 * Math.PI;
      return { x: p.x + Math.sin(t) * r, y: p.y + Math.cos(t) * r };
    });
    const flight = a.pass ? flightOf(`f${s.flown++}`, a.id, a.pass, laid, s.time, impactAt) : null;
    if (flight) { flight.side = breakSide(s, flight); s.flights.push(flight); }
    s.strikes.push({ id: `k${s.ordered++}`, asset: a.id, weapon: w.id, laid, aims: aims.map(p => ({ x: p.x, y: p.y })), impacts, at: impactAt, ...(flight ? { flight: flight.id } : {}), ...(plan ? { houses: plan.map(h => h.id) } : {}) });
  }
  const left = s.rounds[a.id]!;
  left[w.id] = (left[w.id] ?? 0) - spent;
  s.readyAt[a.id] = Object.values(left).some(n => n > 0) ? s.time + a.turn : impactAt + a.rearm;
  return true;
}
