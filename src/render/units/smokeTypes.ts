/**
 * @module
 * What the smoke layer (smoke.ts) is handed to draw besides the battle's hits and wrecks: smoke pots, puffs placed by
 * their callers, and smoke screens.
 */

/** A smoke screen as the picture is handed it (src/rules/smoke.ts Smoke): its centre, radius, when fired and until. */
export interface Screen { x: number; y: number; radius: number; t: number; until: number }

/** A smoke pot: where (the area's frame, m), its smoke's colour (linear), its density and size over SIGNAL's (1 when
 * not given), whether a fire burns at its foot (a glow, and one of the fires' lights: an overrun roadblock's), and how
 * high over the ground its foot is, m (a burning house's roof: 0 when not given). */
export interface Signal { x: number; y: number; colour: readonly number[]; density?: number; size?: number; isBurning?: boolean; z?: number }

/** A puff placed by its caller (the anti-aircraft's flak, trails and bursts: aaReach.ts): where (z above sea level), its
 * size, m, its life share (0 to 1), its colour (linear), density and seed; `isShaped`: one of the puff atlas's shapes
 * (smokeAtlas.ts), its seed's, not the soft round. */
export interface LoosePuff { x: number; y: number; z: number; size: number; f: number; colour: readonly number[]; density: number; seed: number; isShaped?: boolean }
