/**
 * The aim's preview (in the strike video game; the owner, 2026-12-15, after mission 1 fell to 24 fps while he aimed
 * the B-52): what a call drawn now would cost its aircraft and our own units, worked out by dead reckoning, the way
 * the prediction marks place the enemy (src/game/velocities.ts, PR #702). Each unit's place at a time to come is its
 * place now plus its velocity times the time (its velocity measured from its own movement, on a road or off it; no
 * road's heading in it: the owner, 2026-12-21); the pass is flown against those places, and the call's hits land on them.
 *
 * Before, the preview ran the rules on copies of the battle to the pass's end: every step of the whole front (the
 * arrivals choosing their stretches, the lines' fights), some 2,000 steps for a B-52's pass and twice up to 6,000 for
 * its friendly fire, again for every new drawing (every frame the pointer moves): 45 ms a frame early in geisa-hold,
 * 100 ms and more late. Now one copy of the battle is made only to lay the order (its flight and hits exactly as the
 * rules lay them), and the rest is the flight's points against a few straight lines.
 *
 * A display aid only: the rules (src/rules) decide what happens and are untouched, so what the preview leaves out can
 * differ from the outcome: a vehicle not yet on the map, a unit that turns or stops before the impact, an
 * anti-aircraft vehicle knocked out by anything but the calls already given, and the fights between the units.
 *
 * @module
 */
import { flightAt, flightHeight, reaches, type Flight } from '../rules/air';
import { STEP } from '../rules/clock';
import { lossSplit, nearLine, FRIENDLY_REACH_M, type HotStretch, type PassForecast } from '../rules/forecast';
import { isActive, unitPlace, type FriendlyHit } from '../rules/ground';
import { isLeft } from '../rules/frontCallOff';
import { orderStrike } from '../rules/order';
import type { XY } from '../rules/pattern';
import { isReady } from '../rules/refusal';
import type { AssetSpec, Balance, WeaponSpec } from '../rules/spec';
import { cloneBattle, type Battle } from '../rules/state';
import { gunShareOf, missileShare, weaponOfAsset } from '../rules/step';
import { driveSpeed, typeOf } from '../rules/vehicles';
import { predictedOf } from './velocities';

/** An anti-aircraft vehicle's weapon (its type's `aa`). */
type AaSpec = NonNullable<ReturnType<typeof typeOf>['aa']>;

/** A unit's measured velocity by its id, m/s (src/game/velocities.ts). */
type Measured = (id: string) => XY;

/** A hit to come: when (game time, s), where, its area's radius, m, its damage, and the vehicle a missile is aimed at. */
interface Hit { t: number; at: XY; radius: number; damage: number; target?: string }

/** An anti-aircraft vehicle as the preview flies against it: its place at `inAt` and velocity (m, m/s), its weapon,
 * when it is on the map (game time, s: now, or when one still off it drives on at its road's start), when it may fire
 * a missile again, and when the calls' hits would knock it out (Infinity: never). */
interface Gunner { id: string; x: number; y: number; vx: number; vy: number; aa: AaSpec; inAt: number; reloadAt: number; outAt: number }

/** A flight's preview, and when it would be shot down (game time, s; Infinity: never). */
interface Flown { forecast: PassForecast; downAt: number }

/** The place of a unit `p` m now moving at `v` m/s, `dt` s on. */
const ahead = (p: XY, v: XY, dt: number): XY => ({ x: p.x + v.x * dt, y: p.y + v.y * dt });

/** The hits the orders of battle `c` would bring (its strikes' impacts, its missiles' bursts on their targets), each
 * where it lands (a missile's target where dead reckoning has it then), from `now`. */
function hitsOf(c: Battle, measured: Measured): Hit[] {
  const hits: Hit[] = [];
  for (const k of c.strikes) {
    const w = weaponOfAsset(c, k.asset);
    for (const p of k.impacts) hits.push({ t: k.at, at: p, radius: w.radius, damage: w.damage });
  }
  for (const m of c.missiles) {
    const w = weaponOfAsset(c, m.asset), g = w.guided!, v = c.vehicles.find(q => q.id === m.target);
    if (!v || v.hp <= 0) continue;
    // (In the air: its way left to its target's place now; else its launch and its stand-off flown.)
    const to = m.at && predictedOf(c, v, measured, 0), t = m.at && to ? c.time + Math.hypot(to.x - m.at.x, to.y - m.at.y, m.at.z) / g.speed : m.launchAt + g.standOff / g.speed;
    hits.push({ t, at: predictedOf(c, v, measured, t - c.time), radius: w.radius, damage: w.damage * missileShare(c, g, v), target: v.id });
  }
  return hits;
}

/** When the hits `hits` would knock out a vehicle with `hp` hit points standing at `p` now and moving at `v` (its
 * body `body` m), game time, s; Infinity when they would not. `id`: the vehicle's own, for a missile aimed at it. */
function outAt(hits: readonly Hit[], id: string, hp: number, p: XY, v: XY, now: number, body: number): number {
  let left = hp;
  for (const h of [...hits].sort((x, y) => x.t - y.t)) {
    const at = ahead(p, v, h.t - now);
    if (h.target !== id && Math.max(0, Math.hypot(at.x - h.at.x, at.y - h.at.y) - body) >= h.radius) continue;
    left -= h.damage;
    if (left <= 0) return h.t;
  }
  return Infinity;
}

/** The anti-aircraft vehicles of battle `c` on the map, each with its dead-reckoned line and when the calls' hits
 * would knock it out. */
function gunnersOf(c: Battle, b: Balance, measured: Measured, hits: readonly Hit[]): Gunner[] {
  const out: Gunner[] = [];
  for (const v of c.vehicles) {
    const aa = typeOf(b, v).aa;
    // (One turned back and gone by its road's start, src/rules/frontCallOff.ts isLeft, never comes on again.)
    if (!aa || v.hp <= 0 || isLeft(v)) continue;
    // (One still off the map comes on at its road's start when its drive there is done, then as any on its road.)
    // (Reckoned from its measured velocity, src/game/velocities.ts; one not yet on the map, none of its movement seen,
    // stands at its road's start.)
    const isOff = v.along < 0 && !v.at, p = predictedOf(c, v, measured, 0), q = predictedOf(c, v, measured, 1);
    const vel = { x: q.x - p.x, y: q.y - p.y };
    const inAt = c.time + (isOff ? -v.along / Math.max(1e-6, driveSpeed(b, v)) : 0);
    out.push({ id: v.id, x: p.x, y: p.y, vx: vel.x, vy: vel.y, aa, inAt, reloadAt: v.reloadAt, outAt: outAt(hits, v.id, v.hp, p, vel, inAt, b.column.body) });
  }
  return out;
}

/** The passes of `flights` (of `c`, the battle with the order laid) flown against the anti-aircraft's dead-reckoned
 * places, step by step to their ends: each gun's fire by the second and each missile's hit as it reloads, at the
 * nearest flight it reaches (as the rules' fireAa), until the flight ends or is shot down. Every flight in the air is
 * flown (they share the guns); the forecasts are of `flights`. */
function flyAll(c: Battle, b: Balance, flights: readonly Flight[], measured: Measured): Flown[] {
  const now = c.time, all = c.flights, hp = new Map(all.map(f => [f.id, c.airHp[f.asset] ?? 0])), gunners = gunnersOf(c, b, measured, hitsOf(c, measured));
  const fromGuns = new Map(all.map(f => [f.id, 0])), downAt = new Map(all.map(f => [f.id, Infinity]));
  const hot = new Map(flights.map(f => [f.id, [] as HotStretch[]])), open = new Map<string, { from: number; to: number; by: Map<string, XY> }>();
  const close = (id: string) => { const o = open.get(id); if (o) hot.get(id)!.push({ from: o.from, to: o.to, by: [...o.by].map(([v, at]) => ({ id: v, at })) }); open.delete(id); };
  const isFlying = (f: Flight, t: number) => t < f.endAt && downAt.get(f.id)! === Infinity;
  const last = Math.max(now, ...all.map(f => f.endAt)), places = all.map(() => ({ x: 0, y: 0, h: 0 }));
  for (let n = 1; now + n * STEP < last + STEP; n++) {
    const t = now + n * STEP;
    all.forEach((f, k) => { const p = flightAt(f, t); places[k] = { x: p.x, y: p.y, h: flightHeight(f, t) }; });
    for (const g of gunners) {
      if (t >= g.outAt || t < g.inAt) continue;
      const at = { x: g.x + g.vx * (t - g.inAt), y: g.y + g.vy * (t - g.inAt) };
      let target = -1, best = Infinity;
      all.forEach((f, k) => {
        const p = places[k]!, d = Math.hypot(p.x - at.x, p.y - at.y);
        if (isFlying(f, t) && hp.get(f.id)! > 0 && reaches(g.aa, at, p, p.h) && d < best) { target = k; best = d; }
      });
      if (target < 0) continue;
      const f = all[target]!;
      if (g.aa.kind === 'gun') {
        const dealt = g.aa.dps * STEP * gunShareOf(c, f.asset);
        hp.set(f.id, hp.get(f.id)! - dealt);
        fromGuns.set(f.id, fromGuns.get(f.id)! + dealt);
      } else if (t >= g.reloadAt) {
        hp.set(f.id, hp.get(f.id)! - g.aa.damage);
        g.reloadAt = t + g.aa.reload;
      }
    }
    for (const f of all) if (isFlying(f, t) && hp.get(f.id)! <= 0) downAt.set(f.id, t);
    flights.forEach(f => {
      if (!isFlying(f, t)) { close(f.id); return; }
      const p = places[all.indexOf(f)]!, d = f.speed * (t - f.t0), by = new Map<string, XY>();
      for (const g of gunners) {
        if (t >= g.outAt || t < g.inAt) continue;
        const at = { x: g.x + g.vx * (t - g.inAt), y: g.y + g.vy * (t - g.inAt) };
        if (reaches(g.aa, at, p, p.h)) by.set(g.id, at);
      }
      if (!by.size) { close(f.id); return; }
      const o = open.get(f.id) ?? { from: d, to: d, by: new Map<string, XY>() };
      o.to = d;
      for (const [id, at] of by) if (!o.by.has(id)) o.by.set(id, at);
      open.set(f.id, o);
    });
  }
  return flights.map(f => {
    close(f.id);
    const before = c.airHp[f.asset] ?? 0, left = hp.get(f.id)!, after = Math.max(0, left), loss = before - after;
    const m = c.missiles.find(q => q.flight === f.id), k = c.strikes.find(q => q.flight === f.id), g = m && weaponOfAsset(c, m.asset).guided;
    const impactAt = m && g ? m.launchAt + g.standOff / g.speed : k?.at ?? f.endAt;
    return { forecast: { flight: f, loss, isDown: after <= 0, hot: hot.get(f.id)!, impactAt, target: m ? m.target : null, lossBy: lossSplit(loss, before - left, fromGuns.get(f.id)!) }, downAt: downAt.get(f.id)! };
  });
}

/** What a pass drawn now would cost its aircraft (the shape of src/rules/forecast.ts forecastPass), by dead reckoning
 * (the module's note); null when it could not be given. */
export function previewPass(s: Battle, b: Balance, a: AssetSpec, w: WeaponSpec, start: XY, end: XY, measured: Measured, more: readonly XY[] = []): PassForecast | null {
  if (!a.pass || !isReady(s, a, w)) return null;
  const c = cloneBattle(s);
  if (!orderStrike(c, a, w, start, end, more)) return null;
  return flyAll(c, b, [c.flights[c.flights.length - 1]!], measured)[0]!.forecast;
}

/** What every pass in the air now would cost its aircraft (the shape of forecastFlights), by dead reckoning. */
export function previewFlights(s: Battle, b: Balance, measured: Measured): PassForecast[] {
  return flyAll(s, b, s.flights, measured).map(f => f.forecast);
}

/** What an order drawn now would do to our own units (the shape of src/rules/forecast.ts forecastFriendly), by dead
 * reckoning: its hits (none from an aircraft shot down before it lets go) on our units' places then, each unit that
 * would lose hit points by how much (its place now). Empty when it hurts none of ours or could not be given. */
export function previewFriendly(s: Battle, b: Balance, a: AssetSpec, w: WeaponSpec, start: XY, end: XY, measured: Measured, more: readonly XY[] = []): FriendlyHit[] {
  const tanks = s.front?.ours.some(t => t.hp > 0 && nearLine(t, start, end) <= FRIENDLY_REACH_M + w.radius + w.scatter) ?? false;
  if (!tanks && !s.units.some(u => u.hp > 0)) return [];
  const c = cloneBattle(s), strikes = c.strikes.length, missiles = c.missiles.length;
  if (!orderStrike(c, a, w, start, end, more)) return [];
  const f = a.pass ? c.flights[c.flights.length - 1] : undefined, downAt = f ? flyAll(c, b, [f], measured)[0]!.downAt : Infinity;
  const own = { ...c, strikes: c.strikes.slice(strikes), missiles: c.missiles.slice(missiles).filter(m => m.launchAt < downAt) };
  // (A strike of an aircraft shot down before its release drops nothing.)
  if (f && downAt <= f.releaseAt) own.strikes = [];
  const hits = hitsOf(own, measured), now = s.time, body = b.column.body;
  const lossOf = (hp: number, p: XY, v: XY): number => {
    let loss = 0;
    for (const h of hits) { const at = ahead(p, v, h.t - now); if (Math.max(0, Math.hypot(at.x - h.at.x, at.y - h.at.y) - body) < h.radius) loss += h.damage; }
    return Math.min(hp, loss);
  };
  const out: FriendlyHit[] = [];
  for (const u of s.units) {
    if (!isActive(s, u)) continue;
    const at = unitPlace(b, u), loss = lossOf(u.hp, at, { x: 0, y: 0 });
    if (loss > 1e-9) out.push({ id: u.id, at: { x: at.x, y: at.y }, loss, isDown: loss >= u.hp });
  }
  if (!tanks) return out;
  for (const t of s.front!.ours) {
    if (t.hp <= 0 || (t.along !== undefined && t.along < 0)) continue;
    const loss = lossOf(t.hp, t, measured(t.id));
    if (loss > 1e-9) out.push({ id: t.id, at: { x: t.x, y: t.y }, loss, isDown: loss >= t.hp });
  }
  return out;
}
