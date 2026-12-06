/**
 * The call's countdown drawn in the 3D world (a video game; src/render/marks; src/ui/order.ts): in the console's style an
 * amber window with lit corners and the seconds, on a leader line to its call, the callsign over it, on the side of the
 * call with room (`placeWindow`, pure); another ordered call's seconds alone as a small tag; in the kit's a bare number.
 *
 * @module
 */
import type { MarkLayer, Pt } from '../render/marks/markLayer';
import type { MarkStyle } from './marks';
import { cased, midOf } from './orderMarkKit';

/** What a countdown window keeps clear of at the screen's edge: the consoles along the top and the rack along the
 * bottom, px; how much more room the other side must have before a window changes sides, px. */
export const EDGE = { top: 100, bottom: 150 } as const, SWAP_PX = 30;

/** A countdown window laid out on the screen: its strength, its leader line, its box (middle and size, px), its type's
 * size, and whether it is the full one (a drawn call's) or the smaller (an ordered call's). */
interface CountWindow { opacity: number; from: Pt; to: Pt; mid: Pt; w: number; h: number; size: number; isBig: boolean }

/** Where the countdown `text` of a call at screen point `p` stands: by its call, which runs along `dir` on the screen (a
 * unit vector), its leader `clear` px off `p`, on the side away from the nearest of `crowd` and from the screen's edge
 * (kept by `key` in `sides` from frame to frame, so it does not flit), sliding out as it appears (`appearing`, 0 to 1).
 * `size` is the style's type size, `alpha` the call's strength (1: being drawn). */
export function placeWindow(sides: Map<string, number>, crowd: readonly Pt[], view: { w: number; h: number }, call: { p: Pt; dir: Pt; clear: number; key: string; text: string; size: number; alpha: number; appearing: number }): CountWindow {
  const { p, dir, clear, alpha, appearing: a } = call, isBig = alpha >= 1, size = isBig ? call.size : Math.round(call.size * 0.6);
  const w = Math.round(call.text.length * size * 0.56 + (isBig ? 20 : 12)), h = Math.round(size * 1.3);
  // The two sides: either side of the call, or over and under it where it runs across the screen.
  const across = Math.abs(dir.y) < 0.35, one = across ? { x: 0, y: -1 } : dir.y > 0 ? { x: dir.y, y: -dir.x } : { x: -dir.y, y: dir.x };
  const reach = clear + (isBig ? 46 : 28);
  // The window's middle on side `sign`, its near edge `far` px off the call.
  const middle = (sign: number, far: number) => ({ x: p.x + sign * one.x * (far + (Math.abs(one.x) * w) / 2), y: p.y + sign * one.y * (far + (Math.abs(one.y) * h) / 2) });
  // A side's room: how far its window's middle is from the nearest other mark, and from the screen's edge.
  const room = (sign: number) => {
    const q = middle(sign, reach), edge = 2 * Math.min(q.x - w / 2, view.w - q.x - w / 2, q.y - h / 2 - EDGE.top, view.h - q.y - h / 2 - EDGE.bottom);
    return Math.min(...crowd.filter(o => Math.hypot(o.x - p.x, o.y - p.y) > 4).map(o => Math.hypot(o.x - q.x, o.y - q.y)), edge);
  };
  const kept = sides.get(call.key) ?? 1, sign = room(-kept) > room(kept) + SWAP_PX ? -kept : kept;
  sides.set(call.key, sign);
  if (sides.size > 64) sides.delete(sides.keys().next().value!);
  const side = { x: sign * one.x, y: sign * one.y }, out = clear + (reach - clear) * a;
  return { opacity: a * Math.min(1, alpha + 0.25), from: { x: p.x + side.x * clear, y: p.y + side.y * clear }, to: { x: p.x + side.x * out, y: p.y + side.y * out }, mid: middle(sign, out), w, h, size, isBig };
}

/** A countdown window `win` with the seconds `text` and the callsign `name` over it. */
export function windowMarks(layer: MarkLayer, m: MarkStyle, win: CountWindow, text: string, name: string): void {
  const k = m.count, o = win.opacity, x = win.mid.x - win.w / 2, y = win.mid.y - win.h / 2, h = win.h, c = h * 0.36;
  if (o <= 0.01) return;
  layer.screen.segment(win.from, win.to, { rgb: m.call.rgb, alpha: o, width: 1.6, ...cased(m) });
  layer.screen.rect(win.mid, { x: win.w / 2, y: h / 2 }, 3, { rgb: '20,10,0', alpha: 0.66 * o, keep: true });
  layer.screen.rect(win.mid, { x: win.w / 2, y: h / 2 }, 3, { rgb: k.rgb, alpha: o, width: 1.6, ...cased(m) });
  // Its lit corners, the seconds, and the callsign over it.
  layer.screen.polyline([{ x, y: y + c }, { x, y }, { x: x + c, y }], { rgb: k.core, alpha: o, width: 2.4, ...cased(m) });
  layer.screen.polyline([{ x: x + win.w, y: y + h - c }, { x: x + win.w, y: y + h }, { x: x + win.w - c, y: y + h }], { rgb: k.core, alpha: o, width: 2.4, ...cased(m) });
  layer.screen.text(win.mid, text, { face: 'mono', px: win.size, align: 'centre', ink: { rgb: k.core, alpha: o, keep: true } });
  const namePx = win.isBig ? 14 : 12;
  if (name) layer.screen.text({ x: x + 1, y: midOf(y - 7, namePx) }, name, { face: 'mono', px: namePx, ink: { rgb: m.call.core, alpha: o, casing: 1.5, under: 0.7 * o, keep: true } });
}

/** Another ordered call's countdown: its seconds `text` alone, small, in amber, beside its middle `p` (the call runs
 * along `dir` on the screen). */
export function tagMark(layer: MarkLayer, m: MarkStyle, p: Pt, dir: Pt, text: string): void {
  layer.screen.text({ x: p.x + dir.y * 16, y: p.y - dir.x * 16 }, text, { face: 'mono', px: m.count.tag, align: 'centre', ink: { rgb: m.count.rgb, casing: 1.5, under: 0.8, keep: true } });
}

/** The countdown as a bare number by `p` (the kit's style). */
export function countText(layer: MarkLayer, m: MarkStyle, p: Pt, text: string, alpha: number): void {
  layer.screen.text({ x: p.x + 12, y: midOf(p.y - 10, m.count.size) }, text, { face: 'mono', px: m.count.size, ink: { rgb: m.count.rgb, alpha, casing: 1.5, under: alpha, keep: true } });
}
