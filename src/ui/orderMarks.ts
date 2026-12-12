/**
 * The order's rings and target drawn in the 3D world (a video game; src/render/marks): what src/ui/order.ts drew over the picture
 * as SVG, in the same style's look (src/ui/marks.ts), as the world's marks (the owner's rule of 2026-11-28: all
 * symbology in the three.js world). The call's lane is src/ui/callMarks.ts; these are the rest:
 *
 * - **The cursor:** its ring on the ground (solid when ready; hollow with a filling arc when not). No chip by it: the
 *   picked unit lifts from its cut-out on the shelf, its rounds lie as dots of light in the foam, its timer band runs.
 * - **Our own units under a call** (a warning ring and their loss written beside it), a guided weapon's target ring
 *   and its launch mark, and the slots of a call that picks several. The rings lie on the ground as the projector's light
 *   (src/ui/thrownKit.ts), each its size on the screen where it is; past the marks' ground, on the screen as before.
 *
 * No countdown window: a call's time to impact is its unit's timer band on the shelf, and its own ring filling round its
 * aim point (src/ui/orderView.ts). The pass in the air is passMarks.ts, the refusal refusedMarks.ts, and what they
 * share orderMarkKit.ts.
 *
 * @module
 */
import type { Ink, MarkLayer, Pt } from '../render/marks/markLayer';
import type { XY } from '../rules/pattern';
import type { MarkStyle } from './marks';
import { cased, lift, plateMark, type OrderView } from './orderMarkKit';
import { dotInk, mppFor, put, spotFor, spotOf, thrown } from './thrownKit';
import { writeOn } from './inkWriting';
import { FILM_INKS, PEN_M } from '../render/marks/projector';

export type { RefusedWhy } from './refusedMarks';

/** The cursor ring's radius on screen, px. */
export const RING_PX = 13;

/** The cursor's ring on the ground at `at`, the projector's felt-tip ink in the aiming ink: solid and lightly tinted
 * when the asset is ready (easing in from `grow` px wider), else hollow and pale with an arc filling to `ready` (0 to
 * 1) as it rearms (the seconds are the shelf's timer band's: no number by the cursor). On film (the black aim) at the
 * map's scale and in the one pen, as every aim mark: its proportions the same at every zoom. */
export function cursorRing(layer: MarkLayer, v: OrderView, m: MarkStyle, at: XY, ready: number, grow: number): void {
  const k = m.call, mpp = mppFor(k.rgb, v.metresPerPx(lift(v, at)));
  if (ready >= 1) {
    const r = (RING_PX + grow) * mpp;
    layer.ground.disc(at, r, { rgb: k.rgb, alpha: 0.15, keep: true });
    layer.ground.arc(at, r, 0, 1, thrown(k.rgb, 1, CURSOR_PX));
    return;
  }
  // (On film: one disc of film under both, reaching the pen's half width past the arc (the rings cut none: their
  // cutouts joined left a hole in the middle and a wavy cut, held to the map).)
  const onFilm = FILM_INKS.has(k.rgb), uncut = { filmUncut: onFilm };
  if (onFilm) layer.ground.disc(at, RING_PX * mpp + PEN_M / 2, { rgb: k.rgb, alpha: 0, keep: true });
  layer.ground.arc(at, RING_PX * mpp, 0, 1, { ...thrown(k.idle, 0.85, CURSOR_PX * 0.7), ...uncut });
  // (The rearmed share inked over the pale ring on its own circle, from the ring's top as the screen sees it, clockwise:
  // one ring filling, not a second one beside it (the art director's review of #658).)
  const top = (spotOf(layer, v, at, RING_PX)?.turn ?? 0.25) - 0.25;
  if (ready > 0) layer.ground.arc(at, RING_PX * mpp, top, top + ready, { ...thrown(k.rgb, 1, CURSOR_PX), ...uncut });
}

/** The cursor ring's felt-tip line, px. */
const CURSOR_PX = 3;

/** The press locked as the pattern's start (the styles without a lane): a ring on the ground. */
export function pressRing(layer: MarkLayer, v: OrderView, m: MarkStyle, at: XY): void {
  layer.ground.arc(at, RING_PX * v.metresPerPx(lift(v, at)), 0, 1, { rgb: m.call.rgb, width: m.call.ring, ...cased(m) });
}

/** The warning ring: its radius and how much wider it starts, px; its line, px (bold: the hazard's), its lamp's
 * strength (a little over a line's: it must warn on a pale field, and stay amber) and its tint's inside it. One whole
 * ring: the hazard edge's stripes beside it ran together with it as light, and a ring of dashes warned less. */
const WARN = { r: 24, grow: 14, px: 6.4, bright: 1.25, fill: 0.4 } as const;

/** Our own unit at ground point `at` under the call: a ring round it on the ground, the projector's light, whole over
 * trees and roofs (it must warn), tinted inside, closing in as it appears (`appearing`; the console's hazard: a bold
 * ring), and what it would lose written in its ink beside it. */
export function warningMarks(layer: MarkLayer, v: OrderView, m: MarkStyle, at: XY, text: string, appearing: number): void {
  const k = m.warn, r = WARN.r + WARN.grow * (1 - appearing), isHazard = k.shape === 'hazard', q = v.project(lift(v, at)), s = spotOf(layer, v, at, r + 12);
  if (s) {
    layer.ground.disc(at, r * s.mpp, { rgb: k.rgb, alpha: WARN.fill, whole: true, keep: true });
    layer.ground.arc(at, r * s.mpp, 0, 1, { ...thrown(k.rgb, WARN.bright, isHazard ? WARN.px : undefined), whole: true });
  } else if (q.isVisible) {
    layer.screen.arc(q, r, 0, 1, { rgb: k.rgb, alpha: 0.95, width: k.width, ...cased(m) });
    if (isHazard) layer.screen.arc(q, r + 6.5, 0, 1, { rgb: k.rgb, width: 4.5, dash: [5, 5], casing: 0.75, under: 0.75, keep: true });
  }
  // What it would lose, written in the warning's ink on the sheet beside its ring (on the screen, on a plate, only past
  // the marks' ground).
  if (s) writeOn(layer, s, r + 12, 0, text, k.rgb, LOSS_HAND);
  else if (q.isVisible) plateMark(layer, m, { x: q.x + (isHazard ? 34 : 18), y: q.y }, text, k.edge, k.ink);
}

/** A loss written beside its ring: its height and its line, px. */
const LOSS_HAND = { px: 15, line: 2.2 } as const;

/** The target ring: its radius, px; its four ticks, from and to (px from its middle: outside the ring, clear of its
 * glow at their far end) and their width, px. */
const TARGET = { r: 16, from: 20, to: 29, tickPx: 3 } as const;

/** A guided weapon's target at ground point `at`: a ring round the vehicle on the ground with four ticks out from it
 * (up, down, left and right as the screen sees them), the projector's light in the call's colour, or in `rgb` (the
 * light of the hit it would be: src/ui/bullseyePlate.ts). */
export function targetMarks(layer: MarkLayer, v: OrderView, m: MarkStyle, at: XY, alpha: number, rgb: string = m.call.rgb): void {
  const s0 = spotOf(layer, v, at, TARGET.to + 8), s = s0 && spotFor(s0, rgb);
  if (!s) { const q = v.project(lift(v, at)); if (q.isVisible) targetOnScreen(layer, m, q, alpha, rgb); return; }
  layer.ground.arc(at, TARGET.r * s.mpp, 0, 1, thrown(rgb, alpha));
  for (const [x, y] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) layer.ground.segment(put(s, x * TARGET.from, y * TARGET.from), put(s, x * TARGET.to, y * TARGET.to), thrown(rgb, alpha, TARGET.tickPx));
}

/** The target past the marks' ground, at screen point `q`: the ring with four ticks across it, inked. */
function targetOnScreen(layer: MarkLayer, m: MarkStyle, q: Pt, alpha: number, rgb: string): void {
  const r = TARGET.r, tick: Ink = { rgb, alpha, width: 2, ...cased(m) };
  layer.screen.arc(q, r, 0, 1, { rgb, alpha, width: 2.5, ...cased(m) });
  for (let j = 0; j < 4; j++) {
    const ca = Math.cos((j * Math.PI) / 2), sa = Math.sin((j * Math.PI) / 2);
    layer.screen.segment({ x: q.x + ca * (r - 6), y: q.y + sa * (r - 6) }, { x: q.x + ca * (r + 6), y: q.y + sa * (r + 6) }, tick);
  }
}

/** The slots of a call that picks several vehicles, under the target's ring: `taken` filled, the rest hollow, so a
 * player who pressed once and waits sees the call still open (the owner's "no silent rules"): how far below the ring's
 * middle (px: on the ground toward the camera, clear of the ring's lower tick), each one's radius and their spacing,
 * px, and an open one's line, px. */
const SLOTS = { below: 52, r: 8, gap: 24, px: 2.6 } as const;

/** A call's picks taken (`taken` of `of`), as slots on the ground under the ring at ground point `at`, the projector's
 * light: a solid dot of light each taken, a ring each open. */
export function slotMarks(layer: MarkLayer, v: OrderView, m: MarkStyle, at: XY, taken: number, of: number): void {
  const k = m.call, x0 = -((of - 1) * SLOTS.gap) / 2, s0 = spotOf(layer, v, at, SLOTS.below + SLOTS.r + (of * SLOTS.gap) / 2), s = s0 && spotFor(s0, k.rgb), q = s ? null : v.project(lift(v, at));
  if (!s && !q?.isVisible) return;
  for (let j = 0; j < of; j++) {
    const x = x0 + j * SLOTS.gap;
    if (s && j < taken) layer.ground.arc(put(s, x, SLOTS.below), (SLOTS.r / 2) * s.mpp, 0, 1, dotInk(k.rgb, 1, SLOTS.r));
    else if (s) layer.ground.arc(put(s, x, SLOTS.below), SLOTS.r * s.mpp, 0, 1, thrown(k.rgb, 0.9, SLOTS.px));
    else if (j < taken) layer.screen.disc({ x: q!.x + x, y: q!.y + 36 }, 7.5, { rgb: k.rgb, alpha: 1, ...cased(m) });
    else layer.screen.arc({ x: q!.x + x, y: q!.y + 36 }, 7.5, 0, 1, { rgb: k.rgb, alpha: 0.9, width: 2, ...cased(m) });
  }
}

/** A guided weapon's launch at ground point `l`, its target at `t`: on the ground as the aiming ink, a diamond where it
 * is let go and a dashed line from there to its target. */
export function launchMarks(layer: MarkLayer, v: OrderView, m: MarkStyle, l: XY, t: XY): void {
  const k = m.call, s0 = spotOf(layer, v, l, 12), s = s0 && spotFor(s0, k.launch);
  if (!s) return;
  layer.ground.segment(l, t, { ...thrown(k.rgb, 0.85, 2), dash: [6, 4] });
  const d = 7, diamond = [put(s, 0, -d), put(s, d, 0), put(s, 0, d), put(s, -d, 0)];
  layer.ground.polyline([...diamond, diamond[0]!], thrown(k.launch, 1, 2.4));
}

/** A dashed line of the aiming ink on the ground from the pointer's ground point `a` to the vehicle a guided press
 * would take `b`. */
export function snapLine(layer: MarkLayer, m: MarkStyle, a: XY, b: XY): void {
  layer.ground.segment(a, b, { ...thrown(m.call.rgb, 0.7, 1.6), dash: [3, 3] });
}
