/**
 * The flights' own radio lines (a video game; src/game/radioEvents.ts): check-in, rolling in, weapons away (held for
 * the kill line when the strike hits at once), kills, taking fire, returning and ready; and the controller's "down" for
 * an aircraft lost.
 *
 * @module
 */
import { isReady } from '../../rules/refusal';
import type { Battle } from '../../rules/state';
import { ev, speaker, type RadioEvent, type RadioWatch } from './events';

/** How long after a strike's impact its knock-outs count as its own, s. */
const KILL_WINDOW = 3;

/** How long before its release a flight says it is rolling in, s. */
const ROLL_IN_S = 5;

/** A rolling-in this soon after the same flight's check-in is not said (the lead's ruling, 2026-11-28), s. */
export const ROLL_IN_GAP_S = 4;

/** A strike hitting within this of its release (the Hog's gun 2 s, the light battery's shells 3.5 s) holds its
 * weapons-away for its kill line, which then says it (the lead's ruling, 2026-11-28), s. */
const AT_ONCE_S = 4;

/** A flight's check-in, rolling in, release and return (its pass over with its aircraft alive). */
export function flightEvents(w: RadioWatch, s: Battle): RadioEvent[] {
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
    // Home to rearm: its pass over, alive, its charges spent (a sortie of several passes says it once, after its last:
    // with charges a second apart, the last pass may still be in the air as the first leaves).
    const left = Object.values(s.rounds[asset] ?? {}).some(n => n > 0) || s.flights.some(f => f.asset === asset);
    if (!left && (s.airHp[asset] ?? 1) > 0) out.push(ev(s.time, speaker(w, asset), 4, { is: 'returning', n: 1 }));
  }
  return out;
}

/** A battery's salvo when ordered, and every strike's knock-outs once its window has closed. */
export function strikeEvents(w: RadioWatch, s: Battle): RadioEvent[] {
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

/** An asset newly rearmed and ready: at the end of its cooldown, never of a charge gap (an asset with charges left
 * counts as ready to the radio; src/rules/cooldown.ts). */
export function readyEvents(w: RadioWatch, s: Battle): RadioEvent[] {
  const out: RadioEvent[] = [];
  // Said only while nothing else the player has is ready to use (the HUD shows it): an asset ready before this look and
  // still free, aircraft or battery (the lead's ruling, 2026-11-28).
  const free = s.fleet.some(q => w.ready[q.id] === true && isReady(s, q, q.weapon));
  for (const a of s.fleet) {
    const is = s.time >= (s.readyAt[a.id] ?? 0) || Object.values(s.rounds[a.id] ?? {}).some(n => n > 0);
    if (is && w.ready[a.id] === false && !free) out.push(ev(s.time, speaker(w, a.id), 3, { is: 'ready', n: 1 }));
    w.ready[a.id] = is;
  }
  return out;
}

/** An aircraft taking fire (its hit points fell) or lost (a new fall: the controller says it). */
export function lossEvents(w: RadioWatch, s: Battle): RadioEvent[] {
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
