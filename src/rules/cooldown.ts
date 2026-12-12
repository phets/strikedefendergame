/**
 * A unit's one cooldown and its charges (a video game's rules; the owner, 2026-12-12: "a single cooldown ... Some
 * abilities may have charges with a super-fast (e.g. 1 sec) cooldown, and when all charges are spent the proper
 * cooldown begins").
 *
 * The rule: spending a charge while others are left makes the next ready `chargeGap` s later; spending the last starts
 * the `cooldown` at once (at the order), and its end refills every charge (src/rules/step.ts). A set partly spent never
 * refills: the charges left wait, and the cooldown starts only when the last is spent. Pure; read-only, apart from
 * `spendCharges`.
 *
 * @module
 */
import { isDown } from './refusal';
import { chargeGapOf, chargesOf, type AssetSpec } from './spec';
import type { Battle } from './state';

/** The charges asset `a` has left now. */
export const chargesLeft = (s: Battle, a: AssetSpec): number => s.rounds[a.id]?.[a.weapon.id] ?? 0;

/** Spends `n` of asset `a`'s charges now and sets when it is next ready: after its charge gap while charges are left,
 * else after its whole cooldown (which refills them). */
export function spendCharges(s: Battle, a: AssetSpec, n: number): void {
  const left = (s.rounds[a.id] ??= {});
  left[a.weapon.id] = (left[a.weapon.id] ?? 0) - n;
  s.readyAt[a.id] = s.time + ((left[a.weapon.id] ?? 0) > 0 ? chargeGapOf(a) : a.cooldown);
}

/** Where a unit's charges are: `ready` (a charge can go now), `gap` (charges left, the gap after the last running),
 * `cooldown` (none left, the cooldown running), `down` (shot down). */
export type CooldownPhase = 'ready' | 'gap' | 'cooldown' | 'down';

/** A unit's charges and cooldown as the shelf and the panels read them (Snapshot `cooldowns`): its asset id, its phase,
 * its charges left and when full, the share of the charge gap done (1 outside a gap), the share of the cooldown done
 * (1 outside a cooldown), and the seconds until a charge is ready (0 when ready). */
export interface CooldownView { asset: string; phase: CooldownPhase; charges: number; full: number; gapDone: number; cooldownDone: number; leftS: number }

/** Asset `a`'s charges and cooldown at the battle's time. */
export function cooldownOf(s: Battle, a: AssetSpec): CooldownView {
  const charges = chargesLeft(s, a), full = chargesOf(a), leftS = Math.max(0, (s.readyAt[a.id] ?? 0) - s.time);
  const done = (of: number) => Math.min(1, Math.max(0, 1 - leftS / Math.max(1e-9, of)));
  if (isDown(s, a)) return { asset: a.id, phase: 'down', charges: 0, full, gapDone: 1, cooldownDone: 1, leftS: 0 };
  if (leftS <= 0) return { asset: a.id, phase: 'ready', charges, full, gapDone: 1, cooldownDone: 1, leftS: 0 };
  if (charges > 0) return { asset: a.id, phase: 'gap', charges, full, gapDone: done(chargeGapOf(a)), cooldownDone: 1, leftS };
  return { asset: a.id, phase: 'cooldown', charges, full, gapDone: 1, cooldownDone: done(a.cooldown), leftS };
}
