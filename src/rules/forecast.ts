/**
 * The forecasts (a video game's rules): what an order drawn now would cost its aircraft or our own units, worked out by
 * running the same rules on a copy of the battle (src/rules/state.ts cloneBattle). Split out of the old src/rules/battle.ts (now gone).
 *
 * @module
 */
import { STEP } from './clock';
import type { XY } from './pattern';
import { type FriendlyHit, unitPlace } from './ground';
import { type Flight, flightAt, flightHeight, reaches } from './air';
import type { AssetSpec, Balance, WeaponSpec } from './spec';
import { type Battle, cloneBattle } from './state';
import { typeOf, vehiclePlace } from './vehicles';
import { isReady } from './refusal';
import { orderStrike } from './order';
import { gunShareOf, stepBattle, weaponOfAsset } from './step';

/** A stretch of a pass under fire: from and to, m along the flight from where it comes in, and the anti-aircraft
 * vehicles that reach it there (where each stands at the stretch's middle). */
export interface HotStretch { from: number; to: number; by: { id: string; at: XY }[] }

/** What a pass drawn now would cost its aircraft: its flight, the hit points it would lose, whether it would be shot
 * down, the stretches of its flight within reach of an anti-aircraft weapon that can hit it with the vehicles that reach
 * it, when its weapon would hit, and the vehicle a guided weapon would follow. */
export interface PassForecast { flight: Flight; loss: number; isDown: boolean; hot: HotStretch[]; impactAt: number; target: string | null;
  /** The loss split by the kind of weapon that does it (guns' fire by the second, missiles' hits), hit points; the two
   * sum to `loss` (shared out in proportion when the hits are more than the aircraft has left). */
  lossBy: LossBy }

/** Hit points lost to anti-aircraft guns and to anti-aircraft missiles. */
interface LossBy { gun: number; missile: number }

/** What a pass drawn now would cost its aircraft, by running the rules on a copy of the battle: the hit points it would
 * lose, whether it would be shot down, and the stretches of its flight within reach of an anti-aircraft weapon that can
 * hit it (distances along it from where it comes in, m; each starts where the flight enters a reach), with the vehicles
 * that reach it. The same rules as the battle, so the warning is what happens unless the player changes things first. */
export function forecastPass(s: Battle, b: Balance, a: AssetSpec, w: WeaponSpec, start: XY, end: XY, more: readonly XY[] = []): PassForecast | null {
  if (!a.pass || !isReady(s, a, w)) return null;
  const c = cloneBattle(s);
  if (!orderStrike(c, a, w, start, end, more)) return null;
  return flightsOf(c, b, [c.flights[c.flights.length - 1]!])[0]!;
}

/** What an order drawn now would do to our own units (src/rules/ground.ts FriendlyHit): the battle run on two copies,
 * with the order and without it, until its hits have landed; each unit that would lose more with it, by how much. Empty
 * when it hurts none of ours or could not be given. */
export function forecastFriendly(s: Battle, b: Balance, a: AssetSpec, w: WeaponSpec, start: XY, end: XY, more: readonly XY[] = []): FriendlyHit[] {
  const tanks = s.front?.ours.some(t => t.hp > 0 && nearLine(t, start, end) <= FRIENDLY_REACH_M + w.radius + w.scatter) ?? false;
  if (!tanks && !s.units.some(u => u.hp > 0)) return [];
  const withIt = cloneBattle(s), without = cloneBattle(s), was = withIt.missiles.length;
  if (!orderStrike(withIt, a, w, start, end, more)) return [];
  const k = withIt.strikes[withIt.strikes.length - 1], ms = w.guided ? withIt.missiles.slice(was) : [];
  const isDone = () => !(k && withIt.strikes.includes(k)) && !ms.some(m => withIt.missiles.includes(m));
  for (let n = 0; n < 120 / STEP && !isDone(); n++) { stepBattle(withIt, b); stepBattle(without, b); }
  const units = withIt.units.flatMap((u, n) => {
    const loss = (without.units[n]?.hp ?? 0) - u.hp;
    return loss > 1e-9 ? [{ id: u.id, at: unitPlace(b, u), loss, isDown: u.hp <= 0 }] : [];
  });
  if (!tanks) return units;
  // Our tanks at the front (src/rules/front.ts), each where it stands now. Matched by id: a platoon of ours can arrive
  // while the copies are stepped, so their lists can be longer than now's (a tank not on the map yet is shown where the
  // copy has it).
  const ours = withIt.front!.ours.flatMap(t => {
    const loss = (without.front!.ours.find(o => o.id === t.id)?.hp ?? t.hp) - t.hp, now = s.front!.ours.find(o => o.id === t.id) ?? t;
    return loss > 1e-9 ? [{ id: t.id, at: { x: now.x, y: now.y }, loss, isDown: t.hp <= 0 }] : [];
  });
  return [...units, ...ours];
}

/** How near an order's line one of our tanks must be for the forecast to be run for it, m, beyond its weapon's radius
 * and scatter (the longest pattern's half and a tank's drive until the impact: a call far from the line costs nothing). */
export const FRIENDLY_REACH_M = 400;

/** How far point `p` is from the line `a` to `b`, m. */
export function nearLine(p: XY, a: XY, b: XY): number {
  const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y);
}

/** What every pass in the air now will cost its aircraft (forecastPass's warning for the orders already given: while
 * the clock is paused, each queued order keeps its line and its cost drawn). */
export function forecastFlights(s: Battle, b: Balance): PassForecast[] {
  const c = cloneBattle(s);
  return flightsOf(c, b, [...c.flights]);
}

/** A loss of `loss` hit points split between guns and missiles: of `dealt` dealt in all (more than the loss when the
 * hits overkill the aircraft), `fromGuns` by guns and the rest by missiles, each scaled to the loss. */
export function lossSplit(loss: number, dealt: number, fromGuns: number): LossBy {
  if (dealt <= 0 || loss <= 0) return { gun: 0, missile: 0 };
  const gun = Math.min(fromGuns, dealt) * (loss / dealt);
  return { gun, missile: loss - gun };
}

/** The forecasts of `flights` (of `c`, a copy of the battle), the copy run on until each has ended or been shot down. */
function flightsOf(c: Battle, b: Balance, flights: Flight[]): PassForecast[] {
  const before = flights.map(f => c.airHp[f.asset] ?? 0);
  const impacts = flights.map(f => {
    const m = c.missiles.find(q => q.flight === f.id), k = c.strikes.find(q => q.flight === f.id), g = m && weaponOfAsset(c, m.asset).guided;
    return { at: m && g ? m.launchAt + g.standOff / g.speed : k?.at ?? f.endAt, target: m ? m.target : null };
  });
  type Open = { from: number; to: number; by: Map<string, XY> };
  const hot = flights.map(() => [] as HotStretch[]), open: (Open | null)[] = flights.map(() => null);
  const close = (k: number) => { const o = open[k]; if (o) hot[k]!.push({ from: o.from, to: o.to, by: [...o.by].map(([id, at]) => ({ id, at })) }); open[k] = null; };
  const isFlying = (f: Flight) => c.time < f.endAt && c.flights.some(q => q.id === f.id);
  // Each flight's damage from guns (a gun's fire is by the second, at the flight it is on: gunsOn); the rest of its loss
  // is the missiles'.
  const fromGuns = flights.map(() => 0);
  while (flights.some(isFlying)) {
    stepBattle(c, b);
    for (const [id, on] of Object.entries(c.gunsOn)) {
      const k = flights.findIndex(f => f.id === on), v = k < 0 ? undefined : c.vehicles.find(q => q.id === id), aa = v && typeOf(b, v).aa;
      if (aa?.kind === 'gun') fromGuns[k] = fromGuns[k]! + aa.dps * STEP * gunShareOf(c, flights[k]!.asset);
    }
    flights.forEach((f, k) => {
      if (!isFlying(f)) { close(k); return; }
      const p = flightAt(f, c.time), d = f.speed * (c.time - f.t0), by = new Map<string, XY>();
      for (const v of c.vehicles) {
        const aa = typeOf(b, v).aa;
        if (!aa || v.hp <= 0 || v.along < 0) continue;
        const at = vehiclePlace(c, v);
        if (reaches(aa, at, p, flightHeight(f, c.time))) by.set(v.id, { x: at.x, y: at.y });
      }
      if (!by.size) { close(k); return; }
      const o = open[k] ?? { from: d, to: d, by: new Map<string, XY>() };
      o.to = d;
      for (const [id, at] of by) if (!o.by.has(id)) o.by.set(id, at);
      open[k] = o;
    });
  }
  return flights.map((f, k) => {
    close(k);
    const left = c.airHp[f.asset] ?? 0, after = Math.max(0, left), loss = before[k]! - after;
    return { flight: f, loss, isDown: after <= 0, hot: hot[k]!, impactAt: impacts[k]!.at, target: impacts[k]!.target, lossBy: lossSplit(loss, before[k]! - left, fromGuns[k]!) };
  });
}
