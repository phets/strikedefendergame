/**
 * The call's pattern drawn in the 3D world (a video game; src/render/marks): what src/ui/order.ts drew over the picture
 * as SVG, in the same style's look (src/ui/marks.ts), as the world's marks, so the enemy's ghosts (src/ui/columnMarks.ts)
 * lie over it by draw order: its tinted area is laid on the ground (whole: over trees and roofs, as before), and the
 * ghosts, flat bullseyes on the ground too, are added after it. The call's countdown window stays with order.ts.
 *
 * - **The lane** (the console): its area tinted, its edge, the line from A to B with range ticks across it, a ring at A
 *   and a larger one at the aim point B, a dot at each impact: all on the ground, following the terrain, as the
 *   projector's felt-tip ink in the aiming green (src/ui/thrownKit.ts; src/render/marks/projector.ts GEL_AIM_INK).
 * - **The plain call** (the kit): its outline tinted and stroked, or its line, and the impact marks.
 *
 * @module
 */
import type { MarkLayer } from '../render/marks/markLayer';
import type { WeaponSpec } from '../rules/spec';
import { offset, outlineOf, type Laid, type XY } from '../rules/pattern';
import { appearedShare, type MarkStyle } from './marks';
import { isOnGround } from '../render/marks/markLayout';
import { spotOf, thrown } from './thrownKit';
import { FILM_INKS } from '../render/marks/projector';

/** What the call's marks need of the view: a ground point on the screen, the ground's height, the metres a px covers. */
interface CallContext {
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  heightAt(x: number, y: number): number;
  metresPerPx(p: { x: number; y: number; z: number }): number;
}

/** A call to draw: as laid, where each hit is aimed, its weapon, its strength (1 drawn, the style's `pending` once
 * ordered), and its key (its appearing is kept by it: src/ui/marks.ts appear). */
interface CallMark { laid: Laid; aims: readonly XY[]; weapon: WeaponSpec; alpha: number; key: string;
  /** The preview under the pointer before any press: a sketch in the style's `call.previewRgb`, its edge half as wide again on a pale under-stroke, its fill a third. */
  isMuted?: boolean }

/** The share of a hatched area's colour the hatching gives it (its lines' width over their spacing, at their strength). */
const HATCH_SHARE = 0.16;
/** A lane's band is never thinner than this many px either side of its line. */
const BAND_PX = 11;

/** The area a lane covers: the pattern's own outline, else a band `half` m either side of its line, round at its ends. */
function laneArea(w: WeaponSpec, laid: Laid, half: number): XY[] {
  const own = outlineOf(w.pattern, laid);
  if (own) return own;
  const end = offset(laid.start, laid.heading, laid.length, 0), cap = (at: XY, from: number) => Array.from({ length: 9 }, (_, j) => { const t = ((from + j * 22.5) * Math.PI) / 180; return offset(at, laid.heading, Math.cos(t) * half, Math.sin(t) * half); });
  return [...cap(end, -90), ...cap(laid.start, 90)];
}

/** The preview on film (its ink one of FILM_INKS: the owner's black aim, 2026-12-12): drawn in the aim's own black on
 * its own cutout, a lighter hand than the call drawn (its strokes `stroke` times as wide, its dots `dot` times, its
 * tint `fill` of the drawn call's), so a press still reads as the call inked in; no pale under-stroke (the film's cut
 * holds it apart from the trees and roofs). */
const FILM_PREVIEW = { stroke: 0.55, dot: 0.7, fill: 0.5 } as const;

/** The weight of a call's strokes and dots (1 drawn; FILM_PREVIEW's for a preview on film). */
const weightOf = (m: MarkStyle, call: CallMark) => (call.isMuted && FILM_INKS.has(m.call.rgb) ? FILM_PREVIEW : { stroke: 1, dot: 1 });

/** The call `call` added to `layer` in style `m`. */
export function mountCallMarks(layer: MarkLayer, c: CallContext, m: MarkStyle, call: CallMark): void {
  const k = m.call, onFilm = FILM_INKS.has(k.previewRgb), f = onFilm ? FILM_PREVIEW.fill : 1 / 3;
  const style = call.isMuted ? { ...m, call: { ...k, rgb: k.previewRgb, core: k.previewRgb, edge: k.edge * (onFilm ? FILM_PREVIEW.stroke : 1.5), line: k.line * (onFilm ? FILM_PREVIEW.stroke : 1), fill: k.fill * f, fillDense: k.fillDense * f, area: k.area * f } } : m;
  if (m.call.shape === 'lane') lane(layer, c, style, call);
  else plain(layer, c, style, call);
}

/** A ground point with its height. */
const lift = (c: CallContext, p: XY) => ({ x: p.x, y: p.y, z: c.heightAt(p.x, p.y) });

/** The dark under-stroke of the style, as the marks' ink takes it. */
const casedBy = (m: MarkStyle) => ({ casing: m.casing, under: m.casingAlpha, keep: true });

/** The preview's pale under-stroke (Rendering, 2026-12-01: like the reach rings' band), so its dark line stays apart
 * from dark roofs and trees. */
const HALO = { rgb: '225,225,215', alpha: 0.35, px: 1 };
/** A muted preview's edge `pts` laid on its pale under-stroke first (nothing for a drawn call). */
function haloUnder(layer: MarkLayer, m: MarkStyle, call: CallMark, pts: XY[]): void {
  if (call.isMuted && !FILM_INKS.has(m.call.rgb)) layer.ground.polyline(pts, { rgb: HALO.rgb, alpha: HALO.alpha, width: m.call.edge + 2 * HALO.px, keep: true });
}

/** A lane: area, edge, line, ticks, its end rings and its impact dots, all on the ground as the projector's felt-tip
 * ink in the aiming green (the owner, 2026-12-12: no symbol over the table that is not in the world; the letters A and
 * B that stood on the screen are gone: the small ring is where the pass comes in, the large one its aim point). */
function lane(layer: MarkLayer, c: CallContext, m: MarkStyle, call: CallMark): void {
  const { laid, weapon: w, alpha } = call, k = m.call, p = w.pattern, a = appearedShare(m, `lane ${call.key}`), mpp = c.metresPerPx(lift(c, laid.start)), weight = weightOf(m, call);
  const end = offset(laid.start, laid.heading, laid.length, 0), isDrawn = laid.length > 0 && p.shape !== 'salvo';
  const area = laneArea(w, laid, Math.max(w.radius, BAND_PX * mpp));
  // The area's tint (its hatching's share of colour laid in with it), then its edge.
  const tint = k.area * alpha + (k.fill + k.fillDense) * alpha * a * HATCH_SHARE;
  polygon(layer, c, area, { rgb: k.rgb, alpha: tint, keep: true });
  haloUnder(layer, m, call, [...area, area[0]!]);
  layer.ground.polyline([...area, area[0]!], thrown(k.rgb, alpha, k.edge));
  if (isDrawn) {
    layer.ground.segment(laid.start, end, thrown(k.core, alpha, k.line));
    // The range ticks: one every `ticks` m (fewer on a long call or from far), every other one long.
    const step = k.ticks * Math.max(1, Math.ceil(laid.length / k.ticks / 14), Math.ceil((14 * mpp) / k.ticks));
    for (let j = 0; j < Math.max(0, Math.ceil(laid.length / step) - 1); j++) {
      const d = (j + 1) * step, px = j % 2 ? 8 : 4;
      layer.ground.segment(offset(laid.start, laid.heading, d, -px * mpp), offset(laid.start, laid.heading, d, px * mpp), thrown(k.rgb, alpha, TICK_PX * weight.stroke));
    }
    endRing(layer, c, m, laid.start, END.a, alpha, weight.stroke);
  }
  aimMarks(layer, c, m, call.aims, alpha * 0.9, weight.dot);
  // The aim point: a ring, closing in as it appears (the call's line ends at its middle).
  endRing(layer, c, m, end, END.b + END.grow * (1 - a), alpha, weight.stroke);
}

/** A range tick's line, px. */
const TICK_PX = 1.8;

/** The rings at a lane's ends: A's radius (clear of the impact mark that may lie on it), B's (the aim point's, the larger) and how much wider it starts, px, and
 * their line, px. */
const END = { a: 9, b: 13, grow: 12, px: 3 } as const;

/** A ring `r` px round a lane's end `at`, its line `weight` times END.px, on the ground as the projector's light; past
 * the marks' ground, on the screen, inked. */
function endRing(layer: MarkLayer, c: CallContext, m: MarkStyle, at: XY, r: number, alpha: number, weight = 1): void {
  const s = spotOf(layer, c, at, r + 8);
  if (s) { layer.ground.arc(at, r * s.mpp, 0, 1, { ...thrown(m.call.core, alpha, END.px * weight), whole: true }); return; }
  const q = c.project(lift(c, at));
  if (q.isVisible) layer.screen.arc(q, r, 0, 1, { rgb: m.call.core, alpha, width: 2.2, ...casedBy(m) });
}

/** The plain call: its outline tinted and stroked, or its line; its impact marks. */
function plain(layer: MarkLayer, c: CallContext, m: MarkStyle, call: CallMark): void {
  const { laid, weapon: w, alpha } = call, k = m.call, outline = outlineOf(w.pattern, laid);
  if (outline) {
    polygon(layer, c, outline, { rgb: k.rgb, alpha: k.fill + k.fillDense * alpha, keep: true });
    haloUnder(layer, m, call, [...outline, outline[0]!]);
    layer.ground.polyline([...outline, outline[0]!], { rgb: k.rgb, alpha, width: k.edge, ...casedBy(m) });
  } else if (laid.length > 0) layer.ground.segment(laid.start, offset(laid.start, laid.heading, laid.length, 0), { rgb: k.rgb, alpha: 0.5 * alpha, width: k.line, ...casedBy(m) });
  aimMarks(layer, c, m, call.aims, alpha);
}

/** The impact marks: a solid dab of the projector's ink at each hit's aim, its size held on the screen (every footprint
 * is fixed, so all at the dense size); past the marks' ground, on the screen, inked. */
function aimMarks(layer: MarkLayer, c: CallContext, m: MarkStyle, aims: readonly XY[], alpha: number, weight = 1): void {
  const k = m.call, r = k.aim + k.aimDense;
  for (const q of aims) {
    const s = spotOf(layer, c, q, DOT_PX + 4);
    if (s) { layer.ground.disc(q, DOT_PX * 0.5 * weight * s.mpp, { rgb: k.core, alpha, whole: true, keep: true }); continue; }
    const p = c.project(lift(c, q));
    if (p.isVisible) layer.screen.disc(p, r, { rgb: k.core, alpha, ...casedBy(m) });
  }
}

/** An impact dab's width on the ground, px (a felt tip touched down). */
const DOT_PX = 5;

/** An area on the ground (its edge's points, convex) filled on the ground itself, a fan from its first point, whole:
 * under the marks laid after it, so the enemy's ghosts (flat bullseyes on the ground: src/ui/columnMarks.ts) read over
 * it. Where any of it lies past the layer's ground (an entry far from the patch), filled on the screen as the screen
 * sees it instead (none when any point is behind the camera). */
function polygon(layer: MarkLayer, c: CallContext, ring: readonly XY[], ink: { rgb: string; alpha: number; keep: boolean }): void {
  if (ring.every(p => isOnGround(layer.gpu.box, p))) {
    const fan: XY[] = [];
    for (let k = 2; k < ring.length; k++) fan.push(ring[0]!, ring[k - 1]!, ring[k]!);
    layer.ground.fill(fan, { ...ink, whole: true });
    return;
  }
  const pts = ring.map(p => c.project(lift(c, p)));
  if (pts.some(p => !p.isVisible)) return;
  layer.screen.polygon(pts, ink);
}
