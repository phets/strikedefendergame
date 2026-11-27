/**
 * The radio's events (a video game; the shared notes' radio-events.md, agreed with SOUND EXPERT): what the battle did
 * since the last look, as plain data for the voices, read from the battle state the screen draws, never deciding
 * anything. The rules emit no sound; this watcher keeps what it last saw (as src/rules/tally.ts does) and compares.
 * Each event names who speaks (a fleet asset, or the ground controller), its priority (1 first … 4) and what. The
 * queue, the spacing, the dropping of stale lines and the voices are the sound's (src/audio).
 *
 * - **A flight's own:** checkIn (its pass ordered), rollingIn (5 s before its release; not said within ROLL_IN_GAP_S of
 *   its check-in), weaponsAway (its release; a battery's salvo when ordered; when the strike hits at once, held until
 *   its kills are counted: not said if it has any, the kill line saying it, else said then as `missed`), kills (the knock-outs within KILL_WINDOW s of its impact, said once its window has
 *   closed), takingFire (its hit points fell; once a pass), returning (home to rearm: its last pass over, alive, its rounds spent),
 *   ready (rearmed; said only while nothing else is ready to use). Check-ins, returns and readiness of one type
 *   within GROUP_S s speak as one group, by the first callsign with the count `n`.
 * - **The controller's:** down (an aircraft lost), waveIn (a wave's first vehicle on the map: column or amphibians,
 *   from where, what, at which position, in how long), aaSpotted (an anti-aircraft kind in it), landed (amphibians
 *   ashore), underAttack (an enemy in a position), positionLost, starAtRisk (one of the mission's open stars about to
 *   fail).
 *
 * Not "radio.ts": that was the old babble code's name, deleted in #148.
 *
 * @module
 */
import { driveSpeed, isLost, isReady, shopOf, type AssetSpec, type Balance, type Battle, type Vehicle } from '../rules/battle';
import type { Mission } from '../rules/mission';
import { isAfloat, WATER_SHARE } from '../rules/water';

/** A fleet asset as the radio names it: its id, its template's ('hog', 'light'…) and its voice, the callsign's clip
 * key (voiceOf: 'hog11', a second A-10 'hog12'; 'light', a second battery 'light2'). */
export type RadioAsset = { asset: string; template: string; voice: string };
/** Who speaks: a fleet asset or the ground controller. */
export type RadioSpeaker = RadioAsset | 'control';

/** One radio event: when (s of battle time), who, how urgent (1 first … 4), and what (the module comment). */
export type RadioEvent = { t: number; by: RadioSpeaker; priority: 1 | 2 | 3 | 4 } & (
  | { is: 'checkIn'; n: number } | { is: 'rollingIn' } | { is: 'weaponsAway'; missed?: true }
  | { is: 'kills'; n: number }
  | { is: 'takingFire' } | { is: 'returning'; n: number } | { is: 'ready'; n: number }
  | ({ is: 'down' } & RadioAsset)
  | { is: 'waveIn'; wave: number; tail: boolean; who: 'column' | 'amphibians'; from: string; mix: Record<string, number>; at: string; inS: number }
  | { is: 'aaSpotted'; kind: string; from: string }
  | { is: 'landed'; from: string }
  | { is: 'underAttack'; at: string } | { is: 'positionLost'; at: string }
  | { is: 'starAtRisk'; star: 'keepOut'; at: string } | ({ is: 'starAtRisk'; star: 'noLoss' } & RadioAsset)
  | { is: 'starAtRisk'; star: 'tempo' | 'thrift' });
/** What a star at risk says beyond its name: the position closed on (KEEP OUT), the aircraft badly hit (NO LOSS). */
type RiskDetail = { at: string } | RadioAsset | Record<string, never>;

/** How long after a strike's impact its knock-outs count as its own, s. */
export const KILL_WINDOW = 3;
/** How long before its release a flight says it is rolling in, s. */
export const ROLL_IN_S = 5;
/** A rolling-in this soon after the same flight's check-in is not said (the lead's ruling, 2026-11-28), s. */
export const ROLL_IN_GAP_S = 4;
/** A strike hitting within this of its release (the Hog's gun 2 s, the light battery's shells 3.5 s) holds its
 * weapons-away for its kill line, which then says it (the lead's ruling, 2026-11-28), s. */
export const AT_ONCE_S = 4;
/** Check-ins, returns and readiness of one type within this of the first speak as one group: the first callsign says
 * it with the count ("Hog flight, two in"), the others are silent (the lead's ruling, 2026-11-28), s. */
export const GROUP_S = 3;
/** The kinds said as a group. */
const GROUPED = new Set<RadioEvent['is']>(['checkIn', 'returning', 'ready']);
/** A star at risk (radio-events.md): an enemy this close to a position, s; an aircraft under this share of its hit
 * points; the next wave due within this, s, with the last one still on the map. */
export const RISK = { keepOutS: 25, noLossShare: 0.3, tempoS: 15 } as const;

/** What the watcher last saw. */
export interface RadioWatch {
  templates: Record<string, string>; voices: Record<string, string>; flights: Map<string, string>; checkedAt: Map<string, number>; rolled: Set<string>; released: Set<string>;
  held: Map<string, RadioEvent>; fired: Set<string>; groups: Map<string, { e: RadioEvent; n: number; until: number }>;
  strikes: Set<string>; pending: Map<string, { asset: string; at: number; n: number }>; kills: number;
  hp: Record<string, number>; falls: number; ready: Record<string, boolean>; waves: Set<number>; landed: Set<number>;
  insides: number[]; isLost: boolean; risks: Set<string>;
}

/** A watcher of battle `s` from now: what is already there is not news. */
export function newRadioWatch(s: Battle): RadioWatch {
  const w: RadioWatch = { templates: {}, voices: {}, flights: new Map(s.flights.map(f => [f.id, f.asset])), checkedAt: new Map(), held: new Map(), fired: new Set(), groups: new Map(), rolled: new Set(), released: new Set(), strikes: new Set(s.strikes.map(k => k.id)),
    pending: new Map(), kills: s.kills, hp: { ...s.airHp }, falls: s.falls.length, ready: {}, waves: new Set(), landed: new Set(), insides: [...s.insides], isLost: isLost(s), risks: new Set() };
  seeFleet(w, s);
  for (const a of s.fleet) w.ready[a.id] = s.time >= (s.readyAt[a.id] ?? 0);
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
  seeFleet(w, s);
  const now = [...flightEvents(w, s), ...strikeEvents(w, s), ...readyEvents(w, s), ...lossEvents(w, s), ...waveEvents(w, s, b, m), ...positionEvents(w, s, m), ...riskEvents(w, s, b, m)];
  // The groups whose window has closed speak first: they began before this look's events.
  const out = closedGroups(w, s.time);
  for (const e of now) if (!joinGroup(w, e)) out.push(e);
  return out;
}

/** Event `e` held in its group (true) when it is a kind said as one: the first of its kind and type opens the group,
 * the others within GROUP_S only add to its count. */
function joinGroup(w: RadioWatch, e: RadioEvent): boolean {
  if (!GROUPED.has(e.is) || e.by === 'control') return false;
  const key = `${e.is} ${e.by.template}`, g = w.groups.get(key);
  if (g) g.n++;
  else w.groups.set(key, { e, n: 1, until: e.t + GROUP_S });
  return true;
}

/** The groups whose window closed by `t`, said by their first speaker with their count. */
function closedGroups(w: RadioWatch, t: number): RadioEvent[] {
  const out: RadioEvent[] = [];
  for (const [key, g] of [...w.groups]) {
    if (t < g.until) continue;
    w.groups.delete(key);
    out.push({ ...g.e, t, n: g.n } as RadioEvent);
  }
  return out;
}

/** The fleet's assets new to watcher `w`: their templates and voices, given once and kept (a lost aircraft keeps its
 * own for the controller's "down"). */
function seeFleet(w: RadioWatch, s: Battle): void {
  for (const a of s.fleet) {
    if (w.voices[a.id] !== undefined) continue;
    w.templates[a.id] = a.template ?? a.id;
    const held = new Set(s.fleet.filter(q => q.id !== a.id).map(q => w.voices[q.id]));
    w.voices[a.id] = voiceOf(a, k => held.has(k));
  }
}

/** Asset `a`'s callsign clip key, the first `taken` does not hold: an aircraft's name and number ('HOG 11' 'hog11'),
 * the next copy's number one up ('hog12'); a battery's first word ('light'), the next copy's numbered ('light2'). A
 * number frees when its asset leaves the fleet, so the clip keys stay few. */
export function voiceOf(a: AssetSpec, taken: (key: string) => boolean): string {
  const [word = a.id, num] = a.name.toLowerCase().split(' '), n = a.pass && num && /^\d+$/.test(num) ? Number(num) : undefined;
  for (let k = 0; ; k++) {
    const key = n !== undefined ? `${word}${n + k}` : k === 0 ? word : `${word}${k + 1}`;
    if (!taken(key)) return key;
  }
}

/** Fleet asset `id` as the radio names it, by what watcher `w` saw of it. */
const speaker = (w: RadioWatch, id: string): RadioAsset => ({ asset: id, template: w.templates[id] ?? id, voice: w.voices[id] ?? w.templates[id] ?? id });

/** One event at battle time `t`. */
const ev = (t: number, by: RadioSpeaker, priority: 1 | 2 | 3 | 4, what: RadioEvent extends infer E ? E extends { is: string } ? Omit<E, 't' | 'by' | 'priority'> : never : never): RadioEvent => ({ t, by, priority, ...what } as RadioEvent);

/** A flight's check-in, rolling in, release and return (its pass over with its aircraft alive). */
function flightEvents(w: RadioWatch, s: Battle): RadioEvent[] {
  const out: RadioEvent[] = [], now = new Set(s.flights.map(f => f.id));
  for (const f of s.flights) {
    const by = speaker(w, f.asset);
    if (!w.flights.has(f.id)) { w.flights.set(f.id, f.asset); w.checkedAt.set(f.id, s.time); out.push(ev(s.time, by, 3, { is: 'checkIn', n: 1 })); }
    if (!w.rolled.has(f.id) && s.time >= f.releaseAt - ROLL_IN_S && s.time < f.releaseAt) {
      w.rolled.add(f.id);
      if (s.time - (w.checkedAt.get(f.id) ?? -Infinity) >= ROLL_IN_GAP_S) out.push(ev(s.time, by, 3, { is: 'rollingIn' }));
    }
    if (!w.released.has(f.id) && s.time >= f.releaseAt) {
      w.released.add(f.id); w.rolled.add(f.id);
      const k = s.strikes.find(q => q.flight === f.id);
      release(w, out, ev(s.time, by, 2, { is: 'weaponsAway' }), k && k.at - s.time <= AT_ONCE_S ? k.id : undefined);
    }
  }
  for (const [id, asset] of [...w.flights]) {
    if (now.has(id)) continue;
    w.flights.delete(id); w.checkedAt.delete(id);
    // Home to rearm: its pass over, alive, its rounds spent (a sortie of several passes says it once, after its last).
    const left = Object.values(s.rounds[asset] ?? {}).some(n => n > 0);
    if (!left && (s.airHp[asset] ?? 1) > 0) out.push(ev(s.time, speaker(w, asset), 4, { is: 'returning', n: 1 }));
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
    if (!k.flight) release(w, out, ev(s.time, speaker(w, k.asset), 2, { is: 'weaponsAway' }), k.at - s.time <= AT_ONCE_S ? k.id : undefined);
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
    // A held weapons-away: the kill line says it; with no kills it is said now, after the impact, as a miss.
    const held = w.held.get(id);
    w.held.delete(id);
    if (p.n > 0) out.push(ev(s.time, speaker(w, p.asset), 2, { is: 'kills', n: p.n }));
    else if (held) out.push({ ...held, t: s.time, missed: true } as RadioEvent);
  }
  return out;
}

/** Weapons-away `e`: said now, or held for strike `strike`'s kill line when it hits at once. */
function release(w: RadioWatch, out: RadioEvent[], e: RadioEvent, strike: string | undefined): void {
  if (strike) w.held.set(strike, e);
  else out.push(e);
}

/** An asset newly rearmed and ready. */
function readyEvents(w: RadioWatch, s: Battle): RadioEvent[] {
  const out: RadioEvent[] = [];
  // Said only while nothing else the player has is ready to use (the HUD shows it): an asset ready before this look and
  // still free, aircraft or battery (the lead's ruling, 2026-11-28).
  const free = s.fleet.some(q => w.ready[q.id] === true && isReady(s, q, q.weapon));
  for (const a of s.fleet) {
    const is = s.time >= (s.readyAt[a.id] ?? 0);
    if (is && w.ready[a.id] === false && !free) out.push(ev(s.time, speaker(w, a.id), 3, { is: 'ready', n: 1 }));
    w.ready[a.id] = is;
  }
  return out;
}

/** An aircraft taking fire (its hit points fell) or lost (a new fall: the controller says it). */
function lossEvents(w: RadioWatch, s: Battle): RadioEvent[] {
  const out: RadioEvent[] = [];
  for (const [id, hp] of Object.entries(s.airHp)) {
    if (!(hp < (w.hp[id] ?? hp) && hp > 0)) continue;
    // Once a pass: the flight it is on (the lead's ruling on the radio's volume, 2026-11-28).
    const pass = s.flights.find(f => f.asset === id)?.id ?? id;
    if (w.fired.has(pass)) continue;
    w.fired.add(pass);
    out.push(ev(s.time, speaker(w, id), 1, { is: 'takingFire' }));
  }
  w.hp = { ...s.airHp };
  for (const f of s.falls.slice(w.falls)) out.push(ev(s.time, 'control', 1, { is: 'down', ...speaker(w, f.asset) }));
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
    const lead = vs.reduce((p, q) => (q.along > p.along ? q : p)), r = s.routes[lead.route]!, entry = m.waves.list[n % Math.max(1, m.waves.list.length)]?.entry ?? '', from = m.spoken?.[entry] ?? entry;
    if (!w.waves.has(n) && lead.along >= 0) {
      w.waves.add(n);
      const mix: Record<string, number> = {};
      for (const v of vs) mix[v.type] = (mix[v.type] ?? 0) + 1;
      out.push(ev(s.time, 'control', 2, { is: 'waveIn', wave: n + 1, tail: n >= m.waves.list.length, who: r.water !== undefined ? 'amphibians' : 'column', from, mix, at: atOf(m, r.to ?? 0), inS: Math.round(secondsLeft(s, b, lead)) }));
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

/** Whether the TEMPO or SPEND star `c` is at risk now; false for any other. */
function atRisk(s: Battle, b: Balance, c: Mission['stars'][number]): boolean {
  if (c.is === 'tempo') return s.nextColumn - s.time <= RISK.tempoS && s.vehicles.some(v => v.hp > 0 && v.wave === s.sent - 1);
  if (c.is === 'thrift') {
    const spent = (b.economy?.start ?? 0) + s.earned.reduce((t, e) => t + e.amount, 0) - s.money, cheapest = Math.min(...shopOf(b).map(i => i.price));
    // Only once something has been bought: a limit under the cheapest item is no news at the start.
    return Number.isFinite(cheapest) && spent > 0 && spent <= c.x && c.x - spent < cheapest;
  }
  return false;
}
