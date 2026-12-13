/**
 * A unit's cut-out in the shelf's foam, as numbers (in the strike video game; the owner's decision of 2026-12-11: "olive
 * rail, foam, DYMO", each unit lying in its own cut-out; his pick of 2026-12-12, take C: its charges and cooldown in
 * grease pencil on a clear acetate flap over it). Pure: the cut-out's measures, how large a unit's model may lie in it,
 * and what the flap shows for a unit's cooldown (#648's CooldownView). The meshes are foamBed.ts's and flap.ts's.
 *
 * @module
 */
import type { CooldownView } from '../../rules/cooldown';

/** A cut-out: its half width along the shelf and its half depth across it, m, its corners' radius, m, and its middle's
 * place across the shelf (z, toward the viewer), m. */
export const CUT = { halfW: 0.138, halfD: 0.112, r: 0.026, z: -0.008 } as const;

/** How a model `sizeX` across and `sizeZ` long (its nose along -z, m) is scaled to lie in a cut-out with its nose along
 * the shelf, `margin` m clear of the edge all round: never larger than it is. */
export function fitScale(sizeX: number, sizeZ: number, margin = 0.006): number {
  const along = 2 * CUT.halfW - 2 * margin, across = 2 * CUT.halfD - 2 * margin;
  return Math.min(1, along / Math.max(1e-6, sizeZ), across / Math.max(1e-6, sizeX));
}

/** A unit's charges and cooldown as the flap reads them (src/rules/cooldown.ts CooldownView: the battle's Snapshot
 * `cooldowns`). */
type CooldownOf = Pick<CooldownView, 'phase' | 'charges' | 'full' | 'gapDone' | 'cooldownDone' | 'leftS'>;

/** What the acetate flap over a cut-out shows (the owner's take C, 2026-12-12: grease pencil on an acetate flap): each
 * charge's pip, 0 (an empty ring: spent) to 1 (filled: ready), the next one between while the 1 s charge gap runs; the
 * share of the flap still hatched over in black (the cooldown not yet run, wiped from the left); the whole seconds
 * left written on it in white (0: none). */
export interface FlapLook { pips: number[]; hatch: number; secs: number }

/** The steps a filling pip and the hatching's wipe are drawn in (the flap is painted again only when one moves on). */
export const FLAP_STEPS = { pip: 8, hatch: 64 } as const;

/** The flap for a unit's cooldown `c`: none for a unit shot down (its cut-out's own look) or with none. Ready: a filled
 * pip a charge left, a ring a charge spent. The charge gap: the charge it waits for filling (`gapDone`). The cooldown:
 * every pip a ring, the flap hatched over for the share not yet run, the seconds left rounded up. A unit with one
 * charge (no upgrade for more runs; the owner, 2026-12-13) has no pips at all: only the cooldown's hatching. */
export function flapOf(c: CooldownOf | null | undefined): FlapLook | null {
  if (!c || c.phase === 'down') return null;
  const n = c.full > 1 ? c.full : 0, at = Math.min(n, Math.max(0, c.charges));
  if (c.phase === 'cooldown') return { pips: Array.from({ length: n }, () => 0), hatch: Math.min(1, Math.max(0, 1 - c.cooldownDone)), secs: Math.max(1, Math.ceil(c.leftS - 1e-6)) };
  // (The gap: the last of the charges left is the one not yet ready.)
  const filling = c.phase === 'gap' ? at - 1 : -1;
  return { pips: Array.from({ length: n }, (_, j) => (j === filling ? Math.min(1, Math.max(0, c.gapDone)) : j < at ? 1 : 0)), hatch: 0, secs: 0 };
}

/** Flap `f` in the steps it is drawn in (FLAP_STEPS): a pip short of full stays short of it, a sliver of hatching stays
 * a sliver until the cooldown ends. */
export function flapSteps(f: FlapLook): FlapLook {
  const pip = (p: number) => (p >= 1 ? 1 : Math.min(FLAP_STEPS.pip - 1, Math.floor(p * FLAP_STEPS.pip)) / FLAP_STEPS.pip);
  return { pips: f.pips.map(pip), hatch: Math.ceil(f.hatch * FLAP_STEPS.hatch) / FLAP_STEPS.hatch, secs: f.secs };
}

/** Flap `f`'s key as drawn (in its steps): painted again only when it changes. */
export const flapKey = (f: FlapLook | null): string => (f ? `${flapSteps(f).pips.join(',')}h${Math.ceil(f.hatch * FLAP_STEPS.hatch)}s${f.secs}` : '-');

/** The moment a cooldown ends, every charge back at once (the flap's last hatching wiped off, the pips filling
 * together): its length, s, and the steps it is drawn in. */
export const FLAP_END = { s: 1, steps: 10 } as const;

/** The step of the end's moment `since` s after it began: 1 to FLAP_END.steps while it runs, 0 before or after. */
export const endStep = (since: number): number => (since >= 0 && since < FLAP_END.s ? Math.min(FLAP_END.steps, 1 + Math.floor((since / FLAP_END.s) * FLAP_END.steps)) : 0);
