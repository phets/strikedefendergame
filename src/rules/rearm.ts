/**
 * A unit's turnaround as the shelf shows it (a video game's rules; the owner's unit shelf, 2026-11-28): whether it is
 * away on its pass, back and turning round with rounds left, back and rearming with none, ready, or shot down; its
 * rounds; and, while it rearms, how far the rearm has come, so the shelf's reload (the stores coming back one by one
 * under the model) is the rules' own timing, not a guess.
 *
 * The rules refill an emptied asset all at once when its rearm is over (src/rules/battle.ts, `readyAt`); the rearm runs
 * from its last hit's impact (the artillery) or its landing back on the shelf, if later (an aircraft: its pass leaves
 * the map after the impact), to then. Pure; read-only.
 *
 * @module
 */
import { isDown } from './battle';
import type { AssetSpec } from './spec';
import type { Battle } from './state';

/** Where a unit is in its turnaround (rearmOf). */
type Turnaround = 'ready' | 'away' | 'turning' | 'rearming' | 'down';

/** A unit's turnaround now: its state; its rounds now and when full; while rearming, the share of the rearm done (0 to
 * 1, else 1 when ready, 0 otherwise); when it is back on the shelf (game time, s: its pass's end while away, else now
 * or before); and when it can be ordered again. */
export interface RearmView { state: Turnaround; rounds: number; full: number; refill: number; backAt: number; readyAt: number }

/** Asset `a`'s turnaround at the battle's time. */
export function rearmOf(s: Battle, a: AssetSpec): RearmView {
  const full = a.weapon.rounds, rounds = s.rounds[a.id]?.[a.weapon.id] ?? 0, readyAt = s.readyAt[a.id] ?? 0;
  const flight = s.flights.find(f => f.asset === a.id), backAt = flight ? flight.endAt : Math.min(s.time, s.landedAt?.[a.id] ?? 0);
  const view = (state: Turnaround, refill: number): RearmView => ({ state, rounds, full, refill, backAt, readyAt });
  if (isDown(s, a)) return view('down', 0);
  if (flight) return view('away', 0);
  if (s.time >= readyAt) return view('ready', 1);
  if (rounds > 0) return view('turning', 0);
  // Emptied: the rearm from the impact (readyAt less the rearm), or the landing if that came later.
  const from = Math.max(readyAt - a.rearm, s.landedAt?.[a.id] ?? -Infinity);
  return view('rearming', Math.min(1, Math.max(0, (s.time - from) / Math.max(1e-9, readyAt - from))));
}

/** How many of a model's `n` stores to show for turnaround `v`: while rearming, one more each n-th of the rearm (the
 * last as it ends); otherwise in proportion to the rounds left (all when full, none when empty or away). */
export function storesShown(v: RearmView, n: number): number {
  if (v.state === 'rearming') return Math.floor(v.refill * n);
  if (v.state === 'ready' && v.rounds === 0) return n;
  return v.state === 'away' || v.state === 'down' || v.full <= 0 ? 0 : Math.round((n * v.rounds) / v.full);
}
