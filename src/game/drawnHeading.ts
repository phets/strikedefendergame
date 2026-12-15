/**
 * The ground vehicles' drawn heading (a video game; the owner, 2026-12-15, mission 1: the tanks turned corners by
 * snapping to the next leg's heading at each bend of their road). Picture only: the rules' place is kept exactly (what
 * is hit is what is drawn); only the way the hull faces is eased, so the rules decide nothing here and nothing here
 * reaches them (docs/HOUSE-RULES.md 1).
 *
 * Two cheap steps, no physics:
 * - **on a road** (`chordHeading`), the hull lies along the chord from the route's point `half` m behind the vehicle to
 *   the one `half` m ahead of it, as a vehicle's front and back follow the road: it starts turning before a bend and
 *   ends after it, through the bend's corner;
 * - **every vehicle** (`createDrawnHeadings`), the drawn heading eased toward that one at a capped turn rate
 *   (`DRAWN_TURN`, a tracked vehicle's slower than a wheeled one's), by the battle's clock (paused, nothing turns; at x4,
 *   four times as fast): a front tank set on its road's heading, a vehicle leaving its road, a 180° about-turn all turn
 *   at that rate, never in a frame. A vehicle that does not move keeps its heading (the rules keep it).
 *
 * @module
 */
import type { Route } from '../rules/road';

/** The drawn turn: its most rad/s for a tracked vehicle and a wheeled one (a wheeled one's drawn turns are wider and
 * quicker), the chord's half as a share of the drawn length (LENGTH_PER_BODY × body, lookUnits.ts), and the battle time
 * past which a step is a jump (a restart, a scrub), where the heading is set, not eased. */
export const DRAWN_TURN = { tracked: (90 * Math.PI) / 180, wheeled: (140 * Math.PI) / 180, chord: 0.6, jumpS: 0.5 } as const;

/** The wheeled vehicle types (the rules' types): the SA-9 (BRDM-2), the BTRs and the UAZ; every other is tracked. */
const WHEELED: ReadonlySet<string> = new Set(['sa9', 'btr60', 'btr80', 'uaz']);

/** A vehicle's drawn length per metre of body radius (lookUnits.ts LENGTH_PER_BODY). */
const LENGTH_PER_BODY = 1.75;

/** The chord's half for a vehicle of body radius `body`, m. */
export const chordHalf = (body: number) => DRAWN_TURN.chord * LENGTH_PER_BODY * body;

/** The angle from bearing `a` to bearing `b`, rad, between -π and π. */
const turnTo = (a: number, b: number) => { const d = (b - a) % (2 * Math.PI); return d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d; };

/** The route's point at `d` m along it (clamped to its ends), written to `out` (no allocation). */
function pointAlong(r: Route, d: number, out: { x: number; y: number }) {
  const at = Math.max(0, Math.min(r.length, d));
  let k = 1;
  while (k < r.cum.length - 1 && r.cum[k]! < at) k++;
  const a = r.pts[k - 1]!, b = r.pts[k]!, seg = r.cum[k]! - r.cum[k - 1]! || 1, u = (at - r.cum[k - 1]!) / seg;
  out.x = a[0] + (b[0] - a[0]) * u;
  out.y = a[1] + (b[1] - a[1]) * u;
}

const BACK = { x: 0, y: 0 }, AHEAD = { x: 0, y: 0 };

/** The heading of route `r`'s chord from `half` m behind `along` to `half` m ahead (rad, clockwise from north); `own`
 * (the leg's heading) where the chord is too short to tell (a route of one point). */
export function chordHeading(r: Route, along: number, half: number, own: number): number {
  pointAlong(r, along - half, BACK);
  pointAlong(r, along + half, AHEAD);
  const dx = AHEAD.x - BACK.x, dy = AHEAD.y - BACK.y;
  return dx * dx + dy * dy < 1e-6 ? own : Math.atan2(dx, dy);
}

/** `drawn` turned toward `target` by at most `most` rad, the result between -π and π. */
function easeHeading(drawn: number, target: number, most: number): number {
  const turn = turnTo(drawn, target), next = Math.abs(turn) <= most ? target : drawn + Math.sign(turn) * most;
  return turnTo(0, next);
}

/** One vehicle's drawn heading and the battle time it was drawn at. */
interface Drawn { heading: number; t: number }

/** The drawn headings of a battle's vehicles, by id, kept from frame to frame: `of(id, type, target, time)` is vehicle
 * `id`'s drawn heading at battle time `time`, eased from its last toward `target`. A vehicle's first, or after a jump
 * of the clock (back, or on by more than DRAWN_TURN.jumpS), is `target` itself. Allocates only a vehicle's first. */
export function createDrawnHeadings() {
  const by = new Map<string, Drawn>();
  return {
    of(id: string, type: string, target: number, time: number): number {
      const was = by.get(id);
      if (!was) { by.set(id, { heading: target, t: time }); return target; }
      const dt = time - was.t;
      was.heading = dt < 0 || dt > DRAWN_TURN.jumpS ? target : easeHeading(was.heading, target, (WHEELED.has(type) ? DRAWN_TURN.wheeled : DRAWN_TURN.tracked) * dt);
      was.t = time;
      return was.heading;
    },
    /** Forgets every vehicle (a battle started again). */
    clear() { by.clear(); },
  };
}
