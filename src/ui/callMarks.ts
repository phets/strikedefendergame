/**
 * The call's pattern drawn in the 3D world (a video game; src/render/marks): what src/ui/order.ts drew over the picture
 * as SVG, in the same style's look (src/ui/marks.ts), as the world's marks, so the enemy's ghosts (src/ui/columnMarks.ts)
 * lie over it by draw order: its tinted area is laid on the ground (whole: over trees and roofs, as before), and the
 * ghosts, flat bullseyes on the ground too, are added after it. The call's countdown window stays with order.ts.
 *
 * - **The lane** (the console): its area tinted, its edge, the bright line from A to B with range ticks across it (on
 *   the ground, following the terrain), a ring at A and a larger one at the aim point B, the projector's light on
 *   the ground (src/ui/thrownKit.ts); the impact marks and the letters A and B (on the screen).
 * - **The plain call** (the kit): its outline tinted and stroked, or its line, and the impact marks.
 *
 * @module
 */
import type { MarkLayer, Pt } from '../render/marks/markLayer';
import type { WeaponSpec } from '../rules/spec';
import { offset, outlineOf, type Laid, type XY } from '../rules/pattern';
import { appearedShare, type MarkStyle } from './marks';
import { isOnGround } from '../render/marks/markLayout';
import { spotOf, thrown } from './thrownKit';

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

/** The call `call` added to `layer` in style `m`. */
export function mountCallMarks(layer: MarkLayer, c: CallContext, m: MarkStyle, call: CallMark): void {
  const k = m.call, style = call.isMuted ? { ...m, call: { ...k, rgb: k.previewRgb, core: k.previewRgb, edge: k.edge * 1.5, fill: k.fill / 3, fillDense: k.fillDense / 3, area: k.area / 3 } } : m;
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
  if (call.isMuted) layer.ground.polyline(pts, { rgb: HALO.rgb, alpha: HALO.alpha, width: m.call.edge + 2 * HALO.px, keep: true });
}

/** A lane: area, edge, line and ticks on the ground; the impact marks, A and B, and the aim point on the screen. */
function lane(layer: MarkLayer, c: CallContext, m: MarkStyle, call: CallMark): void {
  const { laid, weapon: w, alpha } = call, k = m.call, p = w.pattern, a = appearedShare(m, `lane ${call.key}`), mpp = c.metresPerPx(lift(c, laid.start));
  const end = offset(laid.start, laid.heading, laid.length, 0), isDrawn = laid.length > 0 && p.shape !== 'salvo';
  const area = laneArea(w, laid, Math.max(w.radius, BAND_PX * mpp));
  // The area's tint (its hatching's share of colour laid in with it), then its edge.
  const tint = k.area * alpha + (k.fill + k.fillDense) * alpha * a * HATCH_SHARE;
  polygon(layer, c, area, { rgb: k.rgb, alpha: tint, keep: true });
  haloUnder(layer, m, call, [...area, area[0]!]);
  layer.ground.polyline([...area, area[0]!], { rgb: k.rgb, alpha, width: k.edge, ...casedBy(m) });
  if (isDrawn) {
    layer.ground.segment(laid.start, end, { rgb: k.core, alpha, width: k.line, ...casedBy(m) });
    // The range ticks: one every `ticks` m (fewer on a long call or from far), every other one long.
    const step = k.ticks * Math.max(1, Math.ceil(laid.length / k.ticks / 14), Math.ceil((14 * mpp) / k.ticks));
    for (let j = 0; j < Math.max(0, Math.ceil(laid.length / step) - 1); j++) {
      const d = (j + 1) * step, px = j % 2 ? 8 : 4;
      layer.ground.segment(offset(laid.start, laid.heading, d, -px * mpp), offset(laid.start, laid.heading, d, px * mpp), { rgb: k.rgb, alpha, width: 1.6, ...casedBy(m) });
    }
  }
  aimMarks(layer, c, m, call.aims, alpha * 0.9);
  const from = c.project(lift(c, laid.start)), to = c.project(lift(c, end));
  if (isDrawn && from.isVisible && to.isVisible) {
    // A and B, each on the far side of its end from the other.
    const len = Math.hypot(to.x - from.x, to.y - from.y) || 1, ux = (to.x - from.x) / len, uy = (to.y - from.y) / len;
    endRing(layer, c, m, laid.start, END.a, alpha);
    letter(layer, { x: from.x - ux * 18, y: from.y - uy * 18 }, 'A', k.core, alpha);
    letter(layer, { x: to.x + ux * 22, y: to.y + uy * 22 }, 'B', k.core, alpha);
  }
  // The aim point: a ring, closing in as it appears (the call's line ends at its middle).
  endRing(layer, c, m, end, END.b + END.grow * (1 - a), alpha);
}

/** The rings at a lane's ends: A's radius (clear of the impact mark that may lie on it), B's (the aim point's, the larger) and how much wider it starts, px, and
 * their line, px. */
const END = { a: 9, b: 13, grow: 12, px: 3 } as const;

/** A ring `r` px round a lane's end `at`, on the ground as the projector's light; past the marks' ground, on the
 * screen, inked. */
function endRing(layer: MarkLayer, c: CallContext, m: MarkStyle, at: XY, r: number, alpha: number): void {
  const s = spotOf(layer, c, at, r + 8);
  if (s) { layer.ground.arc(at, r * s.mpp, 0, 1, { ...thrown(m.call.core, alpha, END.px), whole: true }); return; }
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

/** The impact marks, each on a dark edge (every footprint is fixed, so all at the dense size). */
function aimMarks(layer: MarkLayer, c: CallContext, m: MarkStyle, aims: readonly XY[], alpha: number): void {
  const k = m.call, r = k.aim + k.aimDense;
  for (const q of aims) {
    const s = c.project(lift(c, q));
    if (!s.isVisible) continue;
    layer.screen.disc(s, r + 1, { rgb: '0,0,0', alpha: alpha * 0.8, keep: true });
    layer.screen.disc(s, r, { rgb: k.core, alpha, keep: true });
  }
}

/** A letter of the lane's ends (A, B), 16 px type, centred on `at`, on a dark edge. */
function letter(layer: MarkLayer, at: Pt, text: string, rgb: string, alpha: number): void {
  layer.screen.text(at, text, { face: 'stencil', px: 16, align: 'centre', ink: { rgb, alpha, casing: 1.5, under: 0.8 * alpha, keep: true } });
}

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
