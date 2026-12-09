/**
 * Ordering the asset, with no instruction text: the ground and the cursor say it (diegetic,
 * spatial). Everything here is drawn ON the ground (its points follow the terrain, projected):
 *
 * - The cursor carries a ring on the ground: solid when the asset is ready ("you can strike here"); hollow and dim
 *   with a thin arc that fills as it rearms when it is not.
 * - Every footprint is fixed (src/rules/pattern.ts). Before any press, with the asset
 *   ready, it follows the pointer, muted: its start under the pointer, running to the right along the screen (the
 *   screen is wider than tall). The press pins the start; dragging turns the footprint about it toward the pointer,
 *   never stretching it; the release orders it. A click with no drag orders it as it was shown.
 * - The time to impact is a small number at the pattern. Once ordered, the pattern stays on the ground, dimmer, its
 *   number counting down, until the impacts.
 * - While drawing, where each enemy vehicle will be when the hits land, and the threat to the pass, are the columns'
 *   and the sign's (src/ui/columnMarks.ts, threatSign.ts); for a weapon that picks a unit, a bullseye under each unit it
 *   can pick, where it is now (src/ui/pickMarks.ts); our own units under the call are rung, with what they would lose
 *   on a plate.
 * - While paused, each pass ordered and still in the air on the ground from where it comes in to where it leaves:
 *   thin and cool where it is safe, thick and red where an anti-aircraft weapon that can hit it reaches it, a thin line
 *   from each such vehicle to its stretch, and on a dark plate by the first red stretch the hit points it would lose.
 * - A right-click or Escape during the drag cancels it.
 *
 * How each mark looks (its colours, widths, dashes, and in the console's style the call as a lane from A to B with range
 * ticks, its area hatched, its countdown in an amber window on the side with room; of several ordered calls one shows
 * its window, the others their seconds alone) is the style's: src/ui/marks.ts.
 *
 * Every mark is drawn in the three.js world, its shapes in src/ui/callMarks.ts and
 * src/ui/orderMarks.ts. Drawing and input only: the rules take the order (src/rules/order.ts orderStrike).
 *
 * This file holds what the page gives and takes (OrderContext, Aim, PassView) and wires the two halves: the pointer and
 * keys (src/ui/orderInput.ts) and the marks (src/ui/orderView.ts).
 *
 * @module
 */
import type { WeaponSpec } from '../rules/spec';
import { layPattern, outlineOf, type Laid, type XY } from '../rules/pattern';
import type { MarkLayer } from '../render/marks/markLayer';
import type { HitSide } from './bullseyePlate';
import { listenOrderInput } from './orderInput';
import { createOrderView } from './orderView';
import type { RefusedWhy } from './refusedMarks';

/** A screen point. */
type Px = { x: number; y: number };

/** What ordering needs of the page. */
export interface OrderContext {
  /** The ground under a screen point (CSS px), or null. */
  groundAt(px: number, py: number): { x: number; y: number; z: number } | null;
  /** A point of the area on the screen (CSS px). */
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  /** The screen's size, CSS px (a countdown window keeps inside it). */
  view(): { w: number; h: number };
  /** The metres a screen pixel covers at a point. */
  metresPerPx(p: { x: number; y: number; z: number }): number;
  /** The ground's height at a point. */
  heightAt(x: number, y: number): number;
  /** How ready the asset is, 0 (just ordered) to 1 (ready), and the seconds until it is. */
  readiness(): number;
  readyIn(): number;
  /** The asset's approach for a click, rad. */
  approach(): number;
  /** Orders the strike drawn from `start` to `end`, with `more` presses for a call that picks several vehicles. */
  order(start: XY, end: XY, more?: readonly XY[]): void;
  /** How many vehicles a call of the weapon picks now (src/rules/refusal.ts picksOf: its picks, at most the rounds left). */
  picks?(): number;
  /** For a guided weapon, the vehicle a press at `at` would take (where it is), else null. */
  target(at: XY): XY | null;
  /** For a weapon whose hit has a side (a missile), where it would hit the vehicle taken at `at`: its side or its front
   * (the rules' answer, src/rules/armour.ts); null where the hit has no side. */
  hitOn?(at: XY): HitSide | null;
  /** A press at `at` refused (src/rules/refusal.ts refusalOf): where to mark it (the covered or smoked vehicle, or the
   * press itself), why, and for none of its class the missing class's picture; else null. */
  hidden?(at: XY): { at: XY; why: RefusedWhy; of?: string } | null;
  /** For an aircraft asset, the pass a drawing from `start` to `end` would fly and what it would cost (the rules' own
   * forecast, src/rules/forecast.ts forecastPass): where it comes in and leaves, its heading, the stretches under fire
   * (m along it from where it comes in), the hit points it would lose, and whether it would be shot down. */
  forecast(start: XY, end: XY): PassView | null;
  /** Our own units the drawing's hits would hurt (the rules' forecast, src/rules/forecast.ts forecastFriendly): where,
   * the hit points each would lose, and whether it would be destroyed. */
  friendly(start: XY, end: XY): { at: XY; loss: number; isDown: boolean }[];
  /** The picked weapon's rounds left. */
  rounds(): number;
  /** The picked asset's callsign (one word and its number), for the style that writes it by the countdown. */
  callsign?(): string;
  /** Where the other marks stand on the ground (the positions, the spots, the enemy's groups), for the style whose
   * countdown window keeps clear of them. */
  others?(): XY[];
  /** Screen points (px) the countdown window keeps clear of besides those: the "!" over a pass under fire. */
  crowdPx?(): Px[];
  /** The strikes ordered and not yet landed: as laid, where each hit is aimed, the seconds to impact, its asset's
   * callsign, and its own weapon (its pattern's shape is drawn by it, not by the weapon picked now). */
  pending(): { laid: Laid; aims: XY[]; inS: number; name?: string; weapon?: WeaponSpec }[];
  /** The passes ordered and still in the air, each with what it will cost (the rules' forecast), to draw as a pass being
   * drawn is: while the clock is paused, so several orders queued in one pause can each be read; none otherwise. */
  inFlight(): PassView[];
}

/** The call being drawn, pressed or only aimed (the pointer over the map with the asset ready): as laid, its outline
 * (null: a line or a point), the vehicle a guided weapon takes, its seconds to impact, its pass's forecast. */
export interface Aim { laid: Laid; outline: XY[] | null; target: XY | null; inS: number; pass: PassView | null; radius: number;
  /** The drawing's press and end as the release would order them (the rules' previews take these). */
  start: XY; end: XY }

/** A pass as the order draws it: where it comes in and leaves, its heading, the stretches under fire (m along it from
 * where it comes in) with the vehicles that reach them, the hit points it would lose, whether it would be shot down,
 * the seconds to impact, and a guided weapon's launch point. */
export interface PassView { from: XY; to: XY; heading: number;
  /** Its path, a point every PATH_STEP_M from where it comes in (straight, then its break's turn). */
  path: XY[]; hot: { from: number; to: number; by: { id: string; at: XY }[] }[]; loss: number; isDown: boolean; impactIn: number; launch?: XY;
  /** The loss by kind of shooter, hit points (the rules' forecast: the guns' fire and the missiles', summing to `loss`). */
  lossBy?: { gun: number; missile: number } }

/** The spacing of a pass's path points, m. */
export const PATH_STEP_M = 20;

/** Listens for orders on `el`. Its marks are drawn in the world (src/render/marks), in the look of the style in use
 * (src/ui/marks.ts), in two parts each frame: `world(layer)` the calls' patterns and the passes in the air, first
 * (before the enemy's ghosts, which lie over them), and `over(layer)` last, over the rest: the countdowns, the cursor's
 * ring and chip, our own units under the call drawn, a guided weapon's target. */
export function listenOrders(el: HTMLElement, c: OrderContext, weapon: () => WeaponSpec, signal?: AbortSignal): { world(layer: MarkLayer): void; over(layer: MarkLayer): void; isDrawing(): boolean; picked(): readonly XY[]; aim(): Aim | null } {
  const input = listenOrderInput(el, c, signal), view = createOrderView(c, weapon, input);
  return {
    isDrawing: () => !!input.start,
    /** A call that picks several vehicles: the presses taken so far, before the last one orders them all. */
    picked: () => input.picked,
    world: view.world,
    over: view.over,
    aim() {
      const from = input.start ?? (input.cursor && c.readiness() >= 1 ? input.cursor : null);
      if (!from) return null;
      const w = weapon(), end = input.endNow() ?? from, laid = layPattern(w.pattern, from, end, c.approach()), pass = c.forecast(from, end);
      return { laid, outline: outlineOf(w.pattern, laid), target: w.guided ? c.target(from) : null, inS: pass?.impactIn ?? w.toImpact, pass, radius: w.radius, start: from, end };
    },
  };
}
