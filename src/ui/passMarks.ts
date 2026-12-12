/**
 * A pass in the air drawn on the ground while paused (a video game; src/render/marks; src/ui/order.ts): its path with a
 * chevron every CHEVRON_EVERY m, red where it is under fire, a line from each vehicle that reaches it, and what it would
 * lose written in red beside it.
 *
 * @module
 */
import type { MarkLayer } from '../render/marks/markLayer';
import type { XY } from '../rules/pattern';
import type { MarkStyle } from './marks';
import { cased, dashOf, lift, lossText, plateMark, type OrderView } from './orderMarkKit';
import { writeOn, writtenWidth } from './inkWriting';
import { spotOf } from './thrownKit';
import { MAP_MPP } from '../render/marks/projector';

/** A pass as the marks draw it: its path (a point every `step` m), its stretches under fire (m along it) with the
 * vehicles that reach them, the hit points it would lose and whether it would be shot down. */
interface PassMark { path: readonly XY[]; hot: readonly { from: number; to: number; by: readonly { at: XY }[] }[]; loss: number; isDown: boolean }
/** The space between a pass's chevrons, m. */
const CHEVRON_EVERY = 120;

/** A pass on the ground: dashed and cool where safe, a chevron every CHEVRON_EVERY m of its path (the way it flies),
 * thick and red under fire, a dashed line from each vehicle that reaches it to its stretch, and the hit points it would
 * lose written in red by its first red stretch. Its path's points are `step` m apart. */
export function passMarks(layer: MarkLayer, v: OrderView, m: MarkStyle, pass: PassMark, step: number): void {
  const k = m.pass, path = pass.path, n = path.length;
  if (n < 2) return;
  const along = (d: number) => path[Math.max(0, Math.min(n - 1, Math.round(d / step)))]!;
  const dash = dashOf(k.dash);
  layer.ground.polyline(path, { rgb: k.rgb, alpha: 0.8, width: k.width, ...(dash ? { dash } : {}), ...cased(m) });
  if (k.chevrons) {
    const every = Math.max(1, Math.round(CHEVRON_EVERY / step)) * Math.max(1, Math.ceil(n / (CHEVRON_EVERY / step) / 16)), view = v.view();
    for (let j = every; j < n; j += every) {
      const p = path[j]!, q = path[j - 1]!, s = v.project(lift(v, p));
      if (!s.isVisible || s.x < -40 || s.y < -40 || s.x > view.w + 40 || s.y > view.h + 40) continue;
      const len = Math.hypot(p.x - q.x, p.y - q.y) || 1, ux = (p.x - q.x) / len, uy = (p.y - q.y) / len, r = 6 * MAP_MPP;
      const ink = { rgb: k.rgb, alpha: 0.9, width: 1.8, ...cased(m) };
      layer.ground.segment({ x: p.x - ux * r + uy * r, y: p.y - uy * r - ux * r }, p, ink);
      layer.ground.segment(p, { x: p.x - ux * r - uy * r, y: p.y - uy * r + ux * r }, ink);
    }
  }
  for (const h of pass.hot) {
    const mid = along((h.from + h.to) / 2);
    for (const b of h.by) layer.ground.segment(b.at, mid, { rgb: k.link, alpha: 0.55, width: 1, dash: [3, 3], keep: true });
    const span = path.slice(Math.max(0, Math.round(h.from / step)), Math.min(n, Math.round(Math.max(h.to, h.from + 20) / step) + 1));
    if (span.length > 1) layer.ground.polyline(span, { rgb: k.hot, alpha: 0.95, width: k.hotWidth, ...cased(m) });
  }
  const h = pass.hot[0];
  if (!h || pass.loss <= 0) return;
  // What it would lose, written in the red of its stretch on the sheet beside it (on a plate on the screen only past the
  // marks' ground).
  const at = along((h.from + h.to) / 2), text = lossText(pass.loss, pass.isDown), s = spotOf(layer, v, at, 24 + writtenWidth(text, LOSS_HAND.px));
  if (s) { writeOn(layer, s, 14, 19, text, k.hot, LOSS_HAND); return; }
  const q = v.project(lift(v, at));
  if (q.isVisible) plateMark(layer, m, { x: q.x + 14, y: q.y + 19 }, text, k.lossEdge, k.loss);
}

/** A pass's loss written beside it: its height and its line, px. */
const LOSS_HAND = { px: 15, line: 2.2 } as const;
