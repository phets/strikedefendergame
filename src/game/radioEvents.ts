/**
 * The radio's events (a video game; the shared notes' radio-events.md, agreed with SOUND EXPERT): what the battle did
 * since the last look, as plain data for the voices, read from the battle state the screen draws, never deciding
 * anything. The rules emit no sound; this watcher keeps what it last saw (as src/rules/tally.ts does) and compares.
 * Each event names who speaks (a fleet asset, or the ground controller), its priority (1 first … 4) and what. The
 * queue, the spacing, the dropping of stale lines and the voices are the sound's (src/audio).
 *
 * - **A flight's own:** checkIn (its pass ordered), rollingIn (5 s before its release), weaponsAway (its release; a
 *   battery's salvo when ordered), kills (the knock-outs within KILL_WINDOW s of its impact, said once its window has
 *   closed), takingFire (its hit points fell), returning (home to rearm: its last pass over, alive, its rounds spent),
 *   ready (rearmed).
 * - **The controller's:** down (an aircraft lost), waveIn (a wave's first vehicle on the map: column or amphibians,
 *   from where, what, at which position, in how long), aaSpotted (an anti-aircraft kind in it), landed (amphibians
 *   ashore), underAttack (an enemy in a position), positionLost, starAtRisk (one of the mission's open stars about to
 *   fail).
 *
 * Not "radio.ts": that was the old babble code's name, deleted in #148.
 *
 * @module
 */
import { driveSpeed, isLost, shopOf, type AssetSpec, type Balance, type Battle, type Vehicle } from '../rules/battle';
import type { Mission } from '../rules/mission';
import { isAfloat, WATER_SHARE } from '../rules/water';

/** Who speaks: a fleet asset (its id, and its template's: 'hog', 'light'…) or the ground controller. */
export type RadioSpeaker = { asset: string; template: string } | 'control';

/** One radio event: when (s of battle time), who, how urgent (1 first … 4), and what (the module comment). */
export type RadioEvent = { t: number; by: RadioSpeaker; priority: 1 | 2 | 3 | 4 } & (
  | { is: 'checkIn' } | { is: 'rollingIn' } | { is: 'weaponsAway' }
  | { is: 'kills'; n: number }
  | { is: 'takingFire' } | { is: 'returning' } | { is: 'ready' }
  | { is: 'down'; asset: string; template: string }
  | { is: 'waveIn'; who: 'column' | 'amphibians'; from: string; mix: Record<string, number>; at: string; inS: number }
  | { is: 'aaSpotted'; kind: string; from: string }
  | { is: 'landed'; from: string }
  | { is: 'underAttack'; at: string } | { is: 'positionLost'; at: string }
  | { is: 'starAtRisk'; star: 'keepOut' | 'noLoss' | 'tempo' | 'thrift' });

/** How long after a strike's impact its knock-outs count as its own, s. */
export const KILL_WINDOW = 3;
/** How long before its release a flight says it is rolling in, s. */
export const ROLL_IN_S = 5;
/** A star at risk (radio-events.md): an enemy this close to a position, s; an aircraft under this share of its hit
 * points; the next wave due within this, s, with the last one still on the map. */
export const RISK = { keepOutS: 25, noLossShare: 0.3, tempoS: 15 } as const;

/** What the watcher last saw. */
export interface RadioWatch {
  templates: Record<string, string>; flights: Map<string, string>; rolled: Set<string>; released: Set<string>;
  strikes: Set<string>; pending: Map<string, { asset: string; at: number; n: number }>; kills: number;
  hp: Record<string, number>; falls: number; ready: Record<string, boolean>; waves: Set<number>; landed: Set<number>;
  insides: number[]; isLost: boolean; risks: Set<string>;
}

/** A watcher of battle `s` from now: what is already there is not news. */
export function newRadioWatch(s: Battle): RadioWatch {
  const w: RadioWatch = { templates: {}, flights: new Map(s.flights.map(f => [f.id, f.asset])), rolled: new Set(), released: new Set(), strikes: new Set(s.strikes.map(k => k.id)),
    pending: new Map(), kills: s.kills, hp: { ...s.airHp }, falls: s.falls.length, ready: {}, waves: new Set(), landed: new Set(), insides: [...s.insides], isLost: isLost(s), risks: new Set() };
  for (const a of s.fleet) { w.templates[a.id] = a.template ?? a.id; w.ready[a.id] = s.time >= (s.readyAt[a.id] ?? 0); }
  // The waves already on the map, and those already ashore, are not news either.
  for (const v of s.vehicles) {
    if (v.along >= 0) w.waves.add(v.wave);
    const water = s.routes[v.route]?.water;
    if (water !== undefined && v.along >= water) w.landed.add(v.wave);
  }
  return w;
}

/** The events of battle `s` (on table `b`, mission `m`) since watcher `w` last looked; `w` is brought up to date. */
export function radioEvents(w: RadioWatch, s: Battle, b: Balance, m: Mission): RadioEvent[] {
  for (const a of s.fleet) w.templates[a.id] ??= a.template ?? a.id;
  return [...flightEvents(w, s), ...strikeEvents(w, s), ...readyEvents(w, s), ...lossEvents(w, s), ...waveEvents(w, s, b, m), ...positionEvents(w, s, m), ...riskEvents(w, s, b, m)];
}

/** Speaker `id` of the fleet, by the template it was seen with. */
const speaker = (w: RadioWatch, id: string): RadioSpeaker => ({ asset: id, template: w.templates[id] ?? id });

/** One event at battle time `t`. */
const ev = (t: number, by: RadioSpeaker, priority: 1 | 2 | 3 | 4, what: RadioEvent extends infer E ? E extends { is: string } ? Omit<E, 't' | 'by' | 'priority'> : never : never): RadioEvent => ({ t, by, priority, ...what } as RadioEvent);

/** A flight's check-in, rolling in, release and return (its pass over with its aircraft alive). */
function flightEvents(w: RadioWatch, s: Battle): RadioEvent[] {
  const out: RadioEvent[] = [], now = new Set(s.flights.map(f => f.id));
  for (const f of s.flights) {
    const by = speaker(w, f.asset);
    if (!w.flights.has(f.id)) { w.flights.set(f.id, f.asset); out.push(ev(s.time, by, 3, { is: 'checkIn' })); }
    if (!w.rolled.has(f.id) && s.time >= f.releaseAt - ROLL_IN_S && s.time < f.releaseAt) { w.rolled.add(f.id); out.push(ev(s.time, by, 3, { is: 'rollingIn' })); }
    if (!w.released.has(f.id) && s.time >= f.releaseAt) { w.released.add(f.id); w.rolled.add(f.id); out.push(ev(s.time, by, 2, { is: 'weaponsAway' })); }
  }
  for (const [id, asset] of [...w.flights]) {
    if (now.has(id)) continue;
    w.flights.delete(id);
    // Home to rearm: its pass over, alive, its rounds spent (a sortie of several passes says it once, after its last).
    const left = Object.values(s.rounds[asset] ?? {}).some(n => n > 0);
    if (!left && (s.airHp[asset] ?? 1) > 0) out.push(ev(s.time, speaker(w, asset), 4, { is: 'returning' }));
  }
  return out;
}

/** A battery's salvo when ordered, and every strike's knock-outs once its window has closed. */
function strikeEvents(w: RadioWatch, s: Battle): RadioEvent[] {
  const out: RadioEvent[] = [];
  for (const k of s.strikes) {
    if (w.strikes.has(k.id)) continue;
    w.strikes.add(k.id);
    w.pending.set(k.id, { asset: k.asset, at: k.at, n: 0 });
    if (!k.flight) out.push(ev(s.time, speaker(w, k.asset), 2, { is: 'weaponsAway' }));
  }
  const fell = s.kills - w.kills;
  w.kills = s.kills;
  if (fell > 0) {
    const open = [...w.pending.values()].filter(p => p.at <= s.time + 1e-9 && s.time - p.at <= KILL_WINDOW).sort((p, q) => q.at - p.at)[0];
    if (open) open.n += fell;
  }
  for (const [id, p] of [...w.pending]) {
    if (s.time - p.at <= KILL_WINDOW) continue;
    w.pending.delete(id);
    if (p.n > 0) out.push(ev(s.time, speaker(w, p.asset), 2, { is: 'kills', n: p.n }));
  }
  return out;
}

/** An asset newly rearmed and ready. */
function readyEvents(w: RadioWatch, s: Battle): RadioEvent[] {
  const out: RadioEvent[] = [];
  for (const a of s.fleet) {
    const is = s.time >= (s.readyAt[a.id] ?? 0);
    if (is && w.ready[a.id] === false) out.push(ev(s.time, speaker(w, a.id), 3, { is: 'ready' }));
    w.ready[a.id] = is;
  }
  return out;
}

/** An aircraft taking fire (its hit points fell) or lost (a new fall: the controller says it). */
function lossEvents(w: RadioWatch, s: Battle): RadioEvent[] {
  const out: RadioEvent[] = [];
  for (const [id, hp] of Object.entries(s.airHp)) {
    if (hp < (w.hp[id] ?? hp) && hp > 0) out.push(ev(s.time, speaker(w, id), 1, { is: 'takingFire' }));
  }
  w.hp = { ...s.airHp };
  for (const f of s.falls.slice(w.falls)) out.push(ev(s.time, 'control', 1, { is: 'down', asset: f.asset, template: w.templates[f.asset] ?? f.asset }));
  w.falls = s.falls.length;
  return out;
}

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
function waveEvents(w: RadioWatch, s: Battle, b: Balance, m: Mission): RadioEvent[] {
  const out: RadioEvent[] = [], waves = new Map<number, Vehicle[]>();
  for (const v of s.vehicles) waves.set(v.wave, [...(waves.get(v.wave) ?? []), v]);
  for (const [n, vs] of waves) {
    const lead = vs.reduce((p, q) => (q.along > p.along ? q : p)), r = s.routes[lead.route]!, entry = m.waves.list[n]?.entry ?? '', from = m.spoken?.[entry] ?? entry;
    if (!w.waves.has(n) && lead.along >= 0) {
      w.waves.add(n);
      const mix: Record<string, number> = {};
      for (const v of vs) mix[v.type] = (mix[v.type] ?? 0) + 1;
      out.push(ev(s.time, 'control', 2, { is: 'waveIn', who: r.water !== undefined ? 'amphibians' : 'column', from, mix, at: atOf(m, r.to ?? 0), inS: Math.round(secondsLeft(s, b, lead)) }));
      for (const kind of Object.keys(mix).filter(t => b.types[t]?.aa)) out.push(ev(s.time, 'control', 1, { is: 'aaSpotted', kind, from }));
    }
    if (r.water !== undefined && !w.landed.has(n) && lead.along >= r.water) { w.landed.add(n); out.push(ev(s.time, 'control', 2, { is: 'landed', from })); }
  }
  return out;
}

/** An enemy newly in a position, and the battle lost. */
function positionEvents(w: RadioWatch, s: Battle, m: Mission): RadioEvent[] {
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
function riskEvents(w: RadioWatch, s: Battle, b: Balance, m: Mission): RadioEvent[] {
  const out: RadioEvent[] = [], now = new Set<string>();
  for (const c of m.stars) if (atRisk(s, b, c)) now.add(c.is);
  for (const star of now) if (!w.risks.has(star)) out.push(ev(s.time, 'control', 3, { is: 'starAtRisk', star: star as 'keepOut' }));
  w.risks = now;
  return out;
}

/** Whether star condition `c` is at risk now (radio-events.md); false for one the radio does not warn of. */
function atRisk(s: Battle, b: Balance, c: Mission['stars'][number]): boolean {
  if (c.is === 'keepOut') return s.vehicles.some(v => v.hp > 0 && v.along >= 0 && secondsLeft(s, b, v) <= RISK.keepOutS);
  if (c.is === 'noLoss') return s.fleet.some((a: AssetSpec) => !!a.pass && (s.airHp[a.id] ?? a.pass.hp) > 0 && (s.airHp[a.id] ?? a.pass.hp) < a.pass.hp * RISK.noLossShare);
  if (c.is === 'tempo') return s.nextColumn - s.time <= RISK.tempoS && s.vehicles.some(v => v.hp > 0 && v.wave === s.sent - 1);
  if (c.is === 'thrift') {
    const spent = (b.economy?.start ?? 0) + s.earned.reduce((t, e) => t + e.amount, 0) - s.money, cheapest = Math.min(...shopOf(b).map(i => i.price));
    // Only once something has been bought: a limit under the cheapest item is no news at the start.
    return Number.isFinite(cheapest) && spent > 0 && spent <= c.x && c.x - spent < cheapest;
  }
  return false;
}
