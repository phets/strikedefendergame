/**
 * The order's rings, chip and target drawn in the 3D world (a video game; src/render/marks): what src/ui/order.ts drew over the picture
 * as SVG, in the same style's look (src/ui/marks.ts), as the world's marks (the owner's rule of 2026-11-28: all
 * symbology in the three.js world). The call's lane is src/ui/callMarks.ts; these are the rest:
 *
 * - **The cursor:** its ring on the ground (solid when ready; hollow with a filling arc and the seconds left when not),
 *   and the chip by it: the picked weapon's glyph and its rounds in a dark box.
 * - **Our own units under a call** (a warning ring and their loss), a guided weapon's target ring and its launch mark,
 *   and the slots of a call that picks several.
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

/** Our own unit at screen point `q` under the call: a ring round it, closing in as it appears (`appearing`; the console:
 * with a hazard edge of stripes), and what it would lose on a plate. */
export function warningMarks(layer: MarkLayer, m: MarkStyle, q: Pt, text: string, appearing: number): void {
  const k = m.warn, r = 16 + 14 * (1 - appearing), isHazard = k.shape === 'hazard';
  layer.screen.arc(q, r, 0, 1, { rgb: k.rgb, alpha: 0.95, width: k.width, ...cased(m) });
  if (isHazard) {
    layer.screen.arc(q, r + 6.5, 0, 1, { rgb: '0,0,0', alpha: 0.75, width: 6, keep: true });
    layer.screen.arc(q, r + 6.5, 0, 1, { rgb: k.rgb, width: 4.5, dash: [5, 5], keep: true });
  }
  plateMark(layer, m, { x: q.x + (isHazard ? 28 : 18), y: q.y }, text, k.edge, k.ink);
}

/** A guided weapon's target at screen point `q`: a ring round the vehicle with four ticks across it, in the call's
 * colour, or in `rgb` (the light of the hit it would be: src/ui/bullseyePlate.ts). */
export function targetMarks(layer: MarkLayer, m: MarkStyle, q: Pt, alpha: number, rgb: string = m.call.rgb): void {
  const r = 16, tick: Ink = { rgb, alpha, width: 2, ...cased(m) };
  layer.screen.arc(q, r, 0, 1, { rgb, alpha, width: 2.5, ...cased(m) });
  for (let j = 0; j < 4; j++) {
    const ca = Math.cos((j * Math.PI) / 2), sa = Math.sin((j * Math.PI) / 2);
    layer.screen.segment({ x: q.x + ca * (r - 6), y: q.y + sa * (r - 6) }, { x: q.x + ca * (r + 6), y: q.y + sa * (r + 6) }, tick);
  }
}

/** The slots of a call that picks several vehicles, under the ring at screen point `q`: `taken` filled, the rest hollow,
 * so a player who pressed once and waits sees the call still open (the owner's "no silent rules"). */
const SLOTS = { below: 36, r: 7.5, gap: 20 } as const;

/** A call's picks taken (`taken` of `of`), as slots under the ring at `q`: a filled disc each taken, a ring each open. */
export function slotMarks(layer: MarkLayer, m: MarkStyle, q: Pt, taken: number, of: number): void {
  const k = m.call, x0 = q.x - ((of - 1) * SLOTS.gap) / 2, y = q.y + SLOTS.below;
  for (let j = 0; j < of; j++) {
    const at = { x: x0 + j * SLOTS.gap, y };
    if (j < taken) layer.screen.disc(at, SLOTS.r, { rgb: k.rgb, alpha: 1, ...cased(m) });
    else layer.screen.arc(at, SLOTS.r, 0, 1, { rgb: k.rgb, alpha: 0.9, width: 2, ...cased(m) });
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
