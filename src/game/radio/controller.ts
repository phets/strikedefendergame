/**
 * The ground controller's radio lines (a video game; src/game/radioEvents.ts): a wave in (who, from where, what, at which
 * position, in how long), its air defence spotted, amphibians ashore, a position under attack or lost, a star at
 * risk, and the enemy's attack called off and then over.
 *
 * @module
 */
import { driveSpeed } from '../../rules/vehicles';
import { isLost } from '../../rules/refusal';
import { isCalledOff } from '../../rules/frontCallOff';
import { holdLeftOf } from '../../rules/frontReserve';
import { shopOf } from '../../rules/shop';
import type { AssetSpec, Balance } from '../../rules/spec';
import type { Battle, Vehicle } from '../../rules/state';
import type { Mission } from '../../rules/mission';
import { isAfloat, WATER_SHARE } from '../../rules/water';
import { ev, speaker, type RadioAsset, type RadioEvent, type RadioWatch } from './events';

/** What a star at risk says beyond its name: the position closed on (KEEP OUT), the aircraft badly hit (NO LOSS). */
type RiskDetail = { at: string } | RadioAsset | Record<string, never>;

/** A star at risk (radio-events.md): an enemy this close to a position, s; an aircraft under this share of its hit
 * points. */
const RISK = { keepOutS: 25, noLossShare: 0.3 } as const;

/** Position `k`'s spoken name in mission `m` (0 the main one). */
function atOf(m: Mission, k: number): string {
  const id = k === 0 ? 'main' : m.positions?.[k - 1]?.id ?? 'main';
  return m.spokenAt?.[id] ?? m.spokenAt?.['main'] ?? 'the position';
}

/** How long vehicle `v` takes to its route's end, s: slower afloat. */
function secondsLeft(s: Battle, b: Balance, v: Vehicle): number {
  const r = s.routes[v.route]!, speed = Math.max(0.1, driveSpeed(b, v)), share = b.column.waterShare ?? WATER_SHARE;
  const afloat = isAfloat(r, v.along) ? r.water! - Math.max(0, v.along) : 0, ashore = r.length - Math.max(v.along, r.water ?? 0);
  return afloat / (speed * share) + ashore / speed;
}

/** A wave's first vehicle on the map (said once: who, from where, what, at which position, in how long), its
 * anti-aircraft, and its amphibians ashore. */
export function waveEvents(w: RadioWatch, s: Battle, b: Balance, m: Mission): RadioEvent[] {
  const out: RadioEvent[] = [], waves = new Map<number, Vehicle[]>();
  for (const v of s.vehicles) waves.set(v.wave, [...(waves.get(v.wave) ?? []), v]);
  for (const [n, vs] of waves) {
    const lead = vs.reduce((p, q) => (q.along > p.along ? q : p)), r = s.routes[lead.route]!, entry = m.waves.list[n]?.entry ?? '', from = m.spoken?.[entry] ?? entry;
    if (!w.waves.has(n) && lead.along >= 0) {
      w.waves.add(n);
      const mix: Record<string, number> = {};
      for (const v of vs) mix[v.type] = (mix[v.type] ?? 0) + 1;
      out.push(ev(s.time, 'control', 2, { is: 'waveIn', wave: n + 1, who: r.water !== undefined ? 'amphibians' : 'column', from, mix, at: atOf(m, r.to ?? 0), inS: Math.round(secondsLeft(s, b, lead)) }));
      for (const kind of Object.keys(mix).filter(t => b.types[t]?.aa)) out.push(ev(s.time, 'control', 1, { is: 'aaSpotted', kind, from }));
    }
    if (r.water !== undefined && !w.landed.has(n) && lead.along >= r.water) { w.landed.add(n); out.push(ev(s.time, 'control', 2, { is: 'landed', from })); }
  }
  return out;
}

/** How long before a hold's win its last call is said, s of battle time (4 s heard at x4, the line's length; the
 * battle's clock and its radio stop at the win). */
export const ATTACK_OVER_S = 16;

/** The enemy's attack called off (src/rules/frontCallOff.ts: no more columns, those on the roads turned back), and
 * then over, ATTACK_OVER_S before the win: each said once. */
export function callOffEvents(w: RadioWatch, s: Battle): RadioEvent[] {
  const out: RadioEvent[] = [];
  if (!w.isCalledOff && isCalledOff(s)) { w.isCalledOff = true; out.push(ev(s.time, 'control', 1, { is: 'calledOff' })); }
  const left = holdLeftOf(s);
  if (w.isCalledOff && !w.isOver && left !== null && left <= ATTACK_OVER_S) { w.isOver = true; out.push(ev(s.time, 'control', 1, { is: 'attackOver' })); }
  return out;
}

/** An enemy newly in a position, and the battle lost. */
export function positionEvents(w: RadioWatch, s: Battle, m: Mission): RadioEvent[] {
  const out: RadioEvent[] = [];
  s.insides.forEach((n, k) => { if (n > 0 && !(w.insides[k]! > 0)) out.push(ev(s.time, 'control', 1, { is: 'underAttack', at: atOf(m, k) })); });
  w.insides = [...s.insides];
  if (isLost(s) && !w.isLost) {
    const k = Math.max(0, s.holds.findIndex(h => h <= 0));
    out.push(ev(s.time, 'control', 1, { is: 'positionLost', at: atOf(m, k) }));
  }
  w.isLost = isLost(s);
  return out;
}

/** The mission's stars about to fail (radio-events.md's tests), each said when it becomes at risk. */
export function riskEvents(w: RadioWatch, s: Battle, b: Balance, m: Mission): RadioEvent[] {
  const out: RadioEvent[] = [], now = new Set<string>();
  for (const c of m.stars) {
    const detail = riskOf(w, s, b, m, c);
    if (!detail) continue;
    now.add(c.is);
    if (!w.risks.has(c.is)) out.push(ev(s.time, 'control', 3, { is: 'starAtRisk', star: c.is, ...detail } as never));
  }
  w.risks = now;
  return out;
}

/** Star condition `c` at risk now (radio-events.md), with what the line names; undefined when it is not, or is one the
 * radio does not warn of. */
function riskOf(w: RadioWatch, s: Battle, b: Balance, m: Mission, c: Mission['stars'][number]): RiskDetail | undefined {
  if (c.is === 'keepOut') {
    const near = s.vehicles.filter(v => v.hp > 0 && v.along >= 0).map(v => ({ v, t: secondsLeft(s, b, v) })).filter(e => e.t <= RISK.keepOutS);
    if (!near.length) return undefined;
    const first = near.reduce((p, q) => (q.t < p.t ? q : p));
    return { at: atOf(m, s.routes[first.v.route]?.to ?? 0) };
  }
  if (c.is === 'noLoss') {
    const hpOf = (a: AssetSpec) => s.airHp[a.id] ?? a.pass!.hp;
    const hit = s.fleet.find((a: AssetSpec) => !!a.pass && hpOf(a) > 0 && hpOf(a) < a.pass.hp * RISK.noLossShare);
    return hit ? speaker(w, hit.id) : undefined;
  }
  return atRisk(s, b, c) ? {} : undefined;
}

/** Whether the SPEND star `c` is at risk now; false for any other (TEMPO too: below). */
function atRisk(s: Battle, b: Balance, c: Mission['stars'][number]): boolean {
  // (TEMPO is never called at risk: its call, "fifteen seconds to the next column", counted down to a wave; the owner,
  // 2026-12-14: no countdown to enemy waves in the audio.)
  if (c.is === 'thrift') {
    const spent = (b.economy?.start ?? 0) + s.earned.reduce((t, e) => t + e.amount, 0) - s.money, cheapest = Math.min(...shopOf(b).map(i => i.price));
    // Only once something has been bought: a limit under the cheapest item is no news at the start.
    return Number.isFinite(cheapest) && spent > 0 && spent <= c.x && c.x - spent < cheapest;
  }
  return false;
}
