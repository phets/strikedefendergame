/**
 * The aircraft being hit, on the shelf (in the strike video game; the owner, 2026-12-12: "Move to the shelf", the hit
 * vignette's small picture on the screen gone): while a pass is drawn under fire, the picked aircraft shakes in its
 * foam cut-out, harder the more of what it has left the forecast says it would lose (Gameplay's spec 5's tiers), beside
 * the "!" written on the ground (src/ui/threatSign.ts). The battle's marks set the forecast each frame
 * (`setHitForecast`); the shelf's stand reads it (slotShow.ts) and shakes its picked unit by `shakeOf`.
 *
 * @module
 */

/** The forecast's tier for the aircraft. */
export type Tier = 'light' | 'heavy' | 'severe' | 'lost';
/** The tier of a loss of `loss` hit points from `left` (Gameplay's spec 5): light under 25 %, heavy under 60, severe
 * under all, lost at all or more. */
export const tierOf = (loss: number, left: number): Tier => { const r = loss / Math.max(1e-6, left); return r >= 1 ? 'lost' : r >= 0.6 ? 'severe' : r >= 0.25 ? 'heavy' : 'light'; };

/** Each tier's shake: how far the model is thrown about in its cut-out, m (a bay is 0.28 m long: a few mm read as a
 * px or two at the battle's camera, so these are large), and how far it rocks, rad; how fast it rattles, Hz. */
export const SHAKE = { light: { m: 0.005, rad: 0.05 }, heavy: { m: 0.01, rad: 0.1 }, severe: { m: 0.016, rad: 0.17 }, lost: { m: 0.024, rad: 0.26 } } as const;
/** How fast it rattles, Hz; how long the shake takes to come up or die down, s. */
const RATTLE = { hz: 9, easeS: 0.12 } as const;

/** The forecast now (null: no pass under fire drawn). */
let forecast: Tier | null = null;

/** Sets the forecast for the picked aircraft's pass being drawn (null: none under fire). */
export function setHitForecast(tier: Tier | null): void { forecast = tier; }

/** The forecast now (null: none). */
export const hitForecast = (): Tier | null => forecast;

/** How strong the shake is (0 to 1 of its tier's) after `dt` s from `was`, toward full while `isOn`, else toward 0. */
export const shakeEased = (was: number, isOn: boolean, dt: number): number => Math.max(0, Math.min(1, was + ((isOn ? 1 : -1) * dt) / RATTLE.easeS));

/** The shake at time `t` (s) for `tier` at strength `k` (0 to 1): its offsets along the shelf, up and across (m) and
 * its roll and pitch (rad). Sums of sines at unrelated rates: a rattle that never repeats visibly, deterministic. */
export function shakeOf(tier: Tier, k: number, t: number): { x: number; y: number; z: number; roll: number; pitch: number } {
  const s = SHAKE[tier], w = 2 * Math.PI * RATTLE.hz * t, at = (a: number, b: number) => Math.sin(w * a + b) * 0.6 + Math.sin(w * a * 1.73 + b * 2.1) * 0.4;
  return { x: s.m * k * at(1, 0), y: Math.abs(s.m * k * at(1.31, 1.7)) * 0.6, z: s.m * k * at(0.87, 4.1) * 0.7, roll: s.rad * k * at(1.13, 2.3), pitch: s.rad * k * 0.5 * at(0.71, 5.2) };
}
