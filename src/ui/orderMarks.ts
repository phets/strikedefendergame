/**
 * The order's rings, chip and target drawn in the 3D world (a video game; src/render/marks): what src/ui/order.ts drew over the picture
 * as SVG, in the same style's look (src/ui/marks.ts), as the world's marks (the owner's rule of 2026-11-28: all
 * symbology in the three.js world). The call's lane is src/ui/callMarks.ts; these are the rest:
 *
 * - **The cursor:** its ring on the ground (solid when ready; hollow with a filling arc and the seconds left when not),
 *   and the chip by it: the picked weapon's glyph and its rounds in a dark box.
 * - **Our own units under a call** (a warning ring and their loss), a guided weapon's target ring and its launch mark,
 *   and the slots of a call that picks several. The rings lie on the ground as the projector's light
 *   (src/ui/thrownKit.ts), each its size on the screen where it is; past the marks' ground, on the screen as before.
 *
 * The countdown windows are windowMarks.ts, the pass in the air passMarks.ts, the refusal refusedMarks.ts, and what they
 * share orderMarkKit.ts.
 *
 * @module
 */
import type { Ink, MarkLayer, Pt } from '../render/marks/markLayer';
import type { WeaponSpec } from '../rules/spec';
import type { XY } from '../rules/pattern';
import type { MarkStyle } from './marks';
import { cased, lift, midOf, plateMark, type OrderView } from './orderMarkKit';
import { dotInk, put, spotOf, thrown } from './thrownKit';

export type { RefusedWhy } from './refusedMarks';

/** The cursor ring's radius on screen, px. */
export const RING_PX = 13;

/** The cursor's ring on the ground at `at`: solid and lightly filled when the asset is ready (easing in from
 * `grow` px wider), else hollow and dim with an arc filling to `ready` (0 to 1) and the seconds left `readyIn` by it. */
export function cursorRing(layer: MarkLayer, v: OrderView, m: MarkStyle, at: XY, ready: number, grow: number, readyIn: string): void {
  const k = m.call, mpp = v.metresPerPx(lift(v, at));
  if (ready >= 1) {
    const r = (RING_PX + grow) * mpp;
    layer.ground.disc(at, r, { rgb: k.rgb, alpha: 0.15, keep: true });
    layer.ground.arc(at, r, 0, 1, { rgb: k.rgb, width: k.ring, ...cased(m) });
    return;
  }
  layer.ground.arc(at, RING_PX * mpp, 0, 1, { rgb: k.idle, alpha: 0.4, width: 1.5, ...cased(m) });
  if (ready > 0) layer.ground.arc(at, (RING_PX + 4) * mpp, 0, ready, { rgb: k.wait, alpha: 0.85, width: 2, ...cased(m) });
  const s = v.project(lift(v, at));
  if (s.isVisible) layer.screen.text({ x: s.x + 20, y: midOf(s.y + 5, 13) }, readyIn, { face: 'mono', px: 13, ink: { rgb: k.wait, alpha: 0.85, casing: 1.5, under: 0.6, keep: true } });
}

/** The press locked as the pattern's start (the styles without a lane): a ring on the ground. */
export function pressRing(layer: MarkLayer, v: OrderView, m: MarkStyle, at: XY): void {
  layer.ground.arc(at, RING_PX * v.metresPerPx(lift(v, at)), 0, 1, { rgb: m.call.rgb, width: m.call.ring, ...cased(m) });
}

/** The cursor's chip at screen point `at` (the cursor's): the picked weapon `w`'s glyph and its `rounds` in a dark box,
 * lit when it is ready. */
export function chipMarks(layer: MarkLayer, m: MarkStyle, at: Pt, w: WeaponSpec, rounds: number, isReady: boolean): void {
  const o = { x: at.x + 18, y: at.y + 10 }, rgb = isReady ? m.call.rgb : m.call.chipIdle;
  layer.screen.rect({ x: o.x + 25, y: o.y + 9 }, { x: 28, y: 11 }, 3, { rgb: m.plate, alpha: 0.7, keep: true });
  weaponGlyph(layer, o, w, rgb);
  layer.screen.text({ x: o.x + 34, y: midOf(o.y + 14, 13) }, String(rounds), { face: 'mono', px: 13, ink: { rgb, keep: true } });
}

/** A weapon's glyph (24 × 14 units shown 30 × 18 px) from its top left `o`. */
function weaponGlyph(layer: MarkLayer, o: Pt, w: WeaponSpec, rgb: string): void {
  const u = 1.25, at = (x: number, y: number) => ({ x: o.x + x * u, y: o.y + y * u }), line = { rgb, width: u, keep: true }, fill = { rgb, keep: true };
  const ring = (x: number, y: number, r: number) => layer.screen.arc(at(x, y), r * u, 0, 1, line);
  const dot = (x: number, y: number, r: number) => layer.screen.disc(at(x, y), r * u, fill);
  const s = w.pattern.shape;
  if (w.guided?.wire) {
    ring(17, 7, 4.5); dot(17, 7, 1.2);
    layer.screen.quad(at(0, 9), at(5, 5), at(8, 8), { rgb, width: 0.8 * u, keep: true });
    layer.screen.quad(at(8, 8), at(11, 11), at(12.5, 7), { rgb, width: 0.8 * u, keep: true });
  } else if (w.guided?.only === 'aa') {
    ring(12, 7, 5); dot(12, 7, 1.4);
    layer.screen.quad(at(3, 2), at(0, 7), at(3, 12), line);
    layer.screen.quad(at(21, 2), at(24, 7), at(21, 12), line);
  } else if (s === 'stick') for (const x of [2, 6, 10, 14, 18, 22]) dot(x, 7, 1.6);
  else if (s === 'cluster') {
    layer.screen.polyline(Array.from({ length: 25 }, (_, j) => at(12 + 10 * Math.cos((j * Math.PI) / 12), 7 + 4.5 * Math.sin((j * Math.PI) / 12))), line);
    [5, 9, 13, 17, 8, 15].forEach((x, j) => dot(x, j < 4 ? 6 : 9, 1));
  } else if (s === 'salvo') {
    ring(12, 7, 6);
    for (const [x, y] of [[9, 5], [14, 6], [11, 9], [15, 9]] as const) dot(x, y, 1.1);
  } else if (s === 'barrage') {
    layer.screen.polyline([...Array.from({ length: 13 }, (_, j) => at(18 + 4 * Math.sin((j * Math.PI) / 12), 7 - 4 * Math.cos((j * Math.PI) / 12))), ...Array.from({ length: 13 }, (_, j) => at(6 - 4 * Math.sin((j * Math.PI) / 12), 7 + 4 * Math.cos((j * Math.PI) / 12))), at(18, 3)], line);
    for (const [x, y] of [[6, 6], [10, 8], [14, 6], [18, 8]] as const) dot(x, y, 1.1);
  } else if (s === 'strafe') layer.screen.segment(at(1, 7), at(23, 7), { rgb, width: 2 * u, dash: [2 * u, 2 * u], keep: true });
  else {
    ring(12, 7, 5);
    for (const [a, b] of [[[12, 0], [12, 4]], [[12, 10], [12, 14]], [[5, 7], [9, 7]], [[15, 7], [19, 7]]] as const) layer.screen.segment(at(a[0], a[1]), at(b[0], b[1]), line);
  }
}

/** The warning ring: its radius and how much wider it starts, px; its line, px (bold: the hazard's), its lamp's
 * strength (a little over a line's: it must warn on a pale field, and stay amber) and its tint's inside it. One whole
 * ring: the hazard edge's stripes beside it ran together with it as light, and a ring of dashes warned less. */
const WARN = { r: 24, grow: 14, px: 6.4, bright: 1.25, fill: 0.4 } as const;

/** Our own unit at ground point `at` under the call: a ring round it on the ground, the projector's light, whole over
 * trees and roofs (it must warn), tinted inside, closing in as it appears (`appearing`; the console's hazard: a bold
 * ring), and what it would lose on a plate beside it on the screen. */
export function warningMarks(layer: MarkLayer, v: OrderView, m: MarkStyle, at: XY, text: string, appearing: number): void {
  const k = m.warn, r = WARN.r + WARN.grow * (1 - appearing), isHazard = k.shape === 'hazard', q = v.project(lift(v, at)), s = spotOf(layer, v, at, r + 12);
  if (s) {
    layer.ground.disc(at, r * s.mpp, { rgb: k.rgb, alpha: WARN.fill, whole: true, keep: true });
    layer.ground.arc(at, r * s.mpp, 0, 1, { ...thrown(k.rgb, WARN.bright, isHazard ? WARN.px : undefined), whole: true });
  } else if (q.isVisible) {
    layer.screen.arc(q, r, 0, 1, { rgb: k.rgb, alpha: 0.95, width: k.width, ...cased(m) });
    if (isHazard) layer.screen.arc(q, r + 6.5, 0, 1, { rgb: k.rgb, width: 4.5, dash: [5, 5], casing: 0.75, under: 0.75, keep: true });
  }
  if (q.isVisible) plateMark(layer, m, { x: q.x + (isHazard ? 34 : 18), y: q.y }, text, k.edge, k.ink);
}

/** The target ring: its radius, px; its four ticks, from and to (px from its middle: outside the ring, clear of its
 * glow at their far end) and their width, px. */
const TARGET = { r: 16, from: 20, to: 29, tickPx: 3 } as const;

/** A guided weapon's target at ground point `at`: a ring round the vehicle on the ground with four ticks out from it
 * (up, down, left and right as the screen sees them), the projector's light in the call's colour, or in `rgb` (the
 * light of the hit it would be: src/ui/bullseyePlate.ts). */
export function targetMarks(layer: MarkLayer, v: OrderView, m: MarkStyle, at: XY, alpha: number, rgb: string = m.call.rgb): void {
  const s = spotOf(layer, v, at, TARGET.to + 8);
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
  const k = m.call, x0 = -((of - 1) * SLOTS.gap) / 2, s = spotOf(layer, v, at, SLOTS.below + SLOTS.r + (of * SLOTS.gap) / 2), q = s ? null : v.project(lift(v, at));
  if (!s && !q?.isVisible) return;
  for (let j = 0; j < of; j++) {
    const x = x0 + j * SLOTS.gap;
    if (s && j < taken) layer.ground.arc(put(s, x, SLOTS.below), (SLOTS.r / 2) * s.mpp, 0, 1, dotInk(k.rgb, 1, SLOTS.r));
    else if (s) layer.ground.arc(put(s, x, SLOTS.below), SLOTS.r * s.mpp, 0, 1, thrown(k.rgb, 0.9, SLOTS.px));
    else if (j < taken) layer.screen.disc({ x: q!.x + x, y: q!.y + 36 }, 7.5, { rgb: k.rgb, alpha: 1, ...cased(m) });
    else layer.screen.arc({ x: q!.x + x, y: q!.y + 36 }, 7.5, 0, 1, { rgb: k.rgb, alpha: 0.9, width: 2, ...cased(m) });
  }
}

/** A guided weapon's launch at screen point `l`: a diamond where it is let go, a dashed line from there to its target `t`. */
export function launchMarks(layer: MarkLayer, m: MarkStyle, l: Pt, t: Pt): void {
  const k = m.call, d = 6 * Math.SQRT2, diamond = [{ x: l.x, y: l.y - d }, { x: l.x + d, y: l.y }, { x: l.x, y: l.y + d }, { x: l.x - d, y: l.y }];
  layer.screen.segment(l, t, { rgb: k.rgb, alpha: 0.85, width: 1.5, dash: [6, 4], ...cased(m) });
  layer.screen.polygon(diamond, { rgb: k.launch, keep: true });
  layer.screen.polyline([...diamond, diamond[0]!], { rgb: '0,0,0', width: 1, keep: true });
}

/** A dashed line on the screen from the pointer `a` to the vehicle a guided press would take `b`. */
export function snapLine(layer: MarkLayer, m: MarkStyle, a: Pt, b: Pt): void {
  layer.screen.segment(a, b, { rgb: m.call.rgb, alpha: 0.6, width: 1, dash: [3, 3], keep: true });
}
