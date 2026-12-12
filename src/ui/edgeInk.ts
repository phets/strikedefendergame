/**
 * What is off the screen, drawn on the ground at its edge (in the strike video game; the owner, 2026-12-12: no symbol
 * over the table that is not in the world): where the chips at the screen's edge stood (the position, our aircraft, an
 * enemy column in play), a felt-tip arrow on the projector's sheet just inside the view, on the ground between the
 * view's middle and the thing, pointing at it; an enemy column's count written behind its arrow. It keeps out from
 * under the stopwatch and the shelf (src/ui/edgeChip.ts isUnderHud).
 *
 * @module
 */
import type { MarkLayer, Pt } from '../render/marks/markLayer';
import { isUnderHud } from './edgeChip';
import { writeOn, writtenWidth } from './inkWriting';
import { spotOf, thrown } from './thrownKit';

/** What an edge arrow needs of the view: a ground point on the screen, the ground's height, the metres a px covers,
 * the screen's size (px). */
interface EdgeView {
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  heightAt(x: number, y: number): number;
  metresPerPx(p: { x: number; y: number; z: number }): number;
  view(): { w: number; h: number };
}

/** The arrow: how far inside the screen's edge it stands, its length, its head's length and half width, its line, px;
 * a count's height, px; the steps its place is sought in. */
const ARROW = { inset: 56, len: 46, head: 17, wing: 0.62, line: 4.2, countPx: 15, steps: 16 } as const;

/** Whether ground point `p` is on the screen at least `inset` px inside its edge and clear of the HUD. */
function isInside(v: EdgeView, p: Pt, inset: number): boolean {
  const q = v.project({ ...p, z: v.heightAt(p.x, p.y) }), { w, h } = v.view();
  return q.isVisible && q.x >= inset && q.x <= w - inset && q.y >= inset && q.y <= h - inset && !isUnderHud(q, inset * 0.5);
}

/** Whether ground point `p` is on the screen at all. */
function isOnScreen(v: EdgeView, p: Pt): boolean { return isInside(v, p, 0); }

/** The place on the ground for the arrow toward `to` from the view's middle `from` (both ground points, m): the last
 * point of the line between them still ARROW.inset px inside the screen; null when `to` is on the screen or `from`
 * is not. */
function edgePlace(v: EdgeView, from: Pt, to: Pt): Pt | null {
  if (isOnScreen(v, to) || !isInside(v, from, ARROW.inset)) return null;
  let lo = 0, hi = 1;
  const at = (t: number): Pt => ({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
  for (let k = 0; k < ARROW.steps; k++) { const mid = (lo + hi) / 2; if (isInside(v, at(mid), ARROW.inset)) lo = mid; else hi = mid; }
  return at(lo);
}

/** An arrow of `rgb` ink on the ground at the screen's edge pointing from the view's middle `from` toward `to` (off the
 * screen), with `count` written behind it where given; nothing when `to` is on the screen. */
export function edgeArrow(layer: MarkLayer, v: EdgeView, from: Pt, to: Pt, rgb: string, count?: number): void {
  const tip = edgePlace(v, from, to), s = tip && spotOf(layer, v, tip, ARROW.len + ARROW.countPx * 3);
  if (!tip || !s) return;
  const len = Math.hypot(to.x - from.x, to.y - from.y) || 1, d = { x: (to.x - from.x) / len, y: (to.y - from.y) / len }, n = { x: -d.y, y: d.x };
  const m = s.mpp, back = (k: number, side = 0): Pt => ({ x: tip.x - d.x * k * m + n.x * side * m, y: tip.y - d.y * k * m + n.y * side * m });
  const ink = { ...thrown(rgb, 1, ARROW.line), whole: true };
  layer.ground.segment(back(ARROW.len), tip, ink);
  layer.ground.polyline([back(ARROW.head, ARROW.head * ARROW.wing), tip, back(ARROW.head, -ARROW.head * ARROW.wing)], ink);
  if (count === undefined) return;
  // (Behind the arrow's tail, on the screen's own axes: the tail's px from the spot, then half the figure's width back.)
  const text = String(count), tail = back(ARROW.len + ARROW.countPx * 0.9), px = toPx(s, tail), w = writtenWidth(text, ARROW.countPx);
  writeOn(layer, s, px.x - w / 2, px.y, text, rgb, { px: ARROW.countPx, line: 2.2 });
}

/** Ground point `p` as px to the screen's right and down from spot `s` (put's inverse). */
function toPx(s: { at: Pt; mpp: number; right: Pt; down: Pt }, p: Pt): Pt {
  const ex = (p.x - s.at.x) / s.mpp, ey = (p.y - s.at.y) / s.mpp, det = s.right.x * s.down.y - s.right.y * s.down.x || 1e-9;
  return { x: (ex * s.down.y - ey * s.down.x) / det, y: (s.right.x * ey - s.right.y * ex) / det };
}
