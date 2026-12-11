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
 *   fail). A front mission's columns are not numbered waves: columnJoins (a column on its way to join the enemy's
 *   line, from which entry), frontHeld (a hold's attack spent with the line standing), actBegins (a mission in acts'
 *   next act), frontEdge (half our line on its far edge).
 *
 * Not "radio.ts": that was the old babble code's name, deleted in #148.
 *
 * @module
 */
import { isLost } from '../rules/refusal';
import type { AssetSpec, Balance } from '../rules/spec';
import type { Battle } from '../rules/state';
import type { Mission } from '../rules/mission';
import { frontEvents, positionEvents, riskEvents, waveEvents } from './radio/controller';
import type { RadioEvent, RadioWatch } from './radio/events';
import { flightEvents, lossEvents, readyEvents, strikeEvents } from './radio/flight';
import { closedGroups, joinGroup } from './radio/grouping';

export type { RadioEvent } from './radio/events';
export { GROUP_S } from './radio/grouping';
export { ROLL_IN_GAP_S } from './radio/flight';

/** A watcher of battle `s` from now: what is already there is not news. */
export function newRadioWatch(s: Battle): RadioWatch {
  const w: RadioWatch = { templates: {}, voices: {}, flights: new Map(s.flights.map(f => [f.id, f.asset])), checkedAt: new Map(), held: new Map(), fired: new Set(), groups: new Map(), rolled: new Set(), released: new Set(), strikes: new Set(s.strikes.map(k => k.id)),
    pending: new Map(), kills: s.kills, hp: { ...s.airHp }, falls: s.falls.length, ready: {}, waves: new Set(), landed: new Set(), insides: [...s.insides], isLost: isLost(s), risks: new Set(),
    front: { held: s.front?.stoodAt !== undefined, edge: false, act: s.front?.act ?? 0 } };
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
  const now = [...flightEvents(w, s), ...strikeEvents(w, s), ...readyEvents(w, s), ...lossEvents(w, s), ...waveEvents(w, s, b, m), ...positionEvents(w, s, m), ...frontEvents(w, s), ...riskEvents(w, s, b, m)];
  // The groups whose window has closed speak first: they began before this look's events.
  const out = closedGroups(w, s.time);
  for (const e of now) if (!joinGroup(w, e)) out.push(e);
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
