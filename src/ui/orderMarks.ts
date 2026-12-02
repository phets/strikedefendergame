/**
 * The order's marks drawn in the 3D world (a video game; src/render/marks): what src/ui/order.ts drew over the picture
 * as SVG, in the same style's look (src/ui/marks.ts), as the world's marks (the owner's rule of 2026-11-28: all
 * symbology in the three.js world). The call's lane is src/ui/callMarks.ts; these are the rest:
 *
 * - **The countdown window** (the console): an amber box with lit corners and the seconds, on a leader line to its call,
 *   the callsign over it, on the side of the call with room (`placeWindow`, pure); another ordered call's seconds alone
 *   as a small tag.
 * - **The pass** in the air while paused: its path on the ground with a chevron every CHEVRON_EVERY m, red where it is
 *   under fire, a line from each weapon that reaches it, and what it would lose on a dark plate.
 * - **The cursor:** its ring on the ground (solid when ready; hollow with a filling arc and the seconds left when not),
 *   and the chip by it: the picked weapon's glyph and its rounds in a dark box.
 * - **Our own units under a call** (a warning ring and their loss), a guided weapon's target ring and its launch mark,
 *   and the crossed ring of a vehicle under forest it can't take.
 *
 * @module
 */
import type { Ink, MarkLayer, Pt } from '../render/marks/markLayer';
import type { WeaponSpec } from '../rules/battle';
import type { XY } from '../rules/pattern';
import type { MarkStyle } from './marks';

/** What the marks need of the view: a ground point on the screen, the ground's height, the metres a px covers, the
 * screen's size (px). */
export interface OrderView {
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  heightAt(x: number, y: number): number;
  metresPerPx(p: { x: number; y: number; z: number }): number;
  view(): { w: number; h: number };
}

/** A pass as the marks draw it: its path (a point every `step` m), its stretches under fire (m along it) with the
 * vehicles that reach them, the hit points it would lose and whether it would be shot down. */
export interface PassMark { path: readonly XY[]; hot: readonly { from: number; to: number; by: readonly { at: XY }[] }[]; loss: number; isDown: boolean }

/** What a countdown window keeps clear of at the screen's edge: the consoles along the top and the rack along the
 * bottom, px; how much more room the other side must have before a window changes sides, px. */
export const EDGE = { top: 100, bottom: 150 } as const, SWAP_PX = 30;
/** The space between a pass's chevrons, m. */
export const CHEVRON_EVERY = 120;
/** The cursor ring's radius on screen, px. */
export const RING_PX = 13;

/** A countdown window laid out on the screen: its strength, its leader line, its box (middle and size, px), its type's
 * size, and whether it is the full one (a drawn call's) or the smaller (an ordered call's). */
export interface CountWindow { opacity: number; from: Pt; to: Pt; mid: Pt; w: number; h: number; size: number; isBig: boolean }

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

/** The dark under-stroke of the style, as the marks' ink takes it (every mark here kept through the pause's drain). */
const cased = (m: MarkStyle) => ({ casing: m.casing, under: m.casingAlpha, keep: true });
/** An SVG dash ("3 7") as the marks' ink takes it. */
const dashOf = (d: string): readonly [number, number] | undefined => { const [on, off] = d.split(/[ ,]+/).map(Number); return on && off ? [on, off] : undefined; };
/** The middle of a capital's height for type `px` set on baseline `y` (the SVG's text stands on its baseline). */
const midOf = (y: number, px: number) => y - 0.35 * px;
/** A ground point with its height. */
const lift = (v: OrderView, p: XY) => ({ x: p.x, y: p.y, z: v.heightAt(p.x, p.y) });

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

/** A number `text` on a dark plate, its left edge at `x`, its middle at `y` (px), edged `edge`, written `rgb`. */
export function plateMark(layer: MarkLayer, m: MarkStyle, at: Pt, text: string, edge: string, rgb: string): void {
  const w = 10 + 9.5 * text.length, mid = { x: at.x + w / 2, y: at.y };
  layer.screen.rect(mid, { x: w / 2, y: 11 }, 3, { rgb: m.plate, alpha: 0.85, keep: true });
  layer.screen.rect(mid, { x: w / 2, y: 11 }, 3, { rgb: edge, alpha: 0.9, width: 1, keep: true });
  layer.screen.text({ x: at.x + 5, y: at.y }, text, { face: 'mono', px: 15, ink: { rgb, keep: true } });
}

/** A loss as the plates write it (in the marks' faces: a plain minus and an X for shot down or destroyed). */
export const lossText = (loss: number, isDown: boolean): string => `${isDown ? 'X ' : ''}-${Math.round(loss)}`;

/** A pass on the ground: dashed and cool where safe, a chevron every CHEVRON_EVERY m of its path (the way it flies),
 * thick and red under fire, a dashed line from each vehicle that reaches it to its stretch, and the hit points it would
 * lose on a plate by its first red stretch. Its path's points are `step` m apart. */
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
      const len = Math.hypot(p.x - q.x, p.y - q.y) || 1, ux = (p.x - q.x) / len, uy = (p.y - q.y) / len, r = 6 * v.metresPerPx(lift(v, p));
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
  const q = v.project(lift(v, along((h.from + h.to) / 2)));
  if (q.isVisible) plateMark(layer, m, { x: q.x + 14, y: q.y + 19 }, lossText(pass.loss, pass.isDown), k.lossEdge, k.loss);
}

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

/** A weapon's glyph (src/ui/assets.ts glyph's drawing, 24 × 14 units shown 30 × 18 px) from its top left `o`. */
export function weaponGlyph(layer: MarkLayer, o: Pt, w: WeaponSpec, rgb: string): void {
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

/** A guided weapon's target at screen point `q`: a ring round the vehicle with four ticks across it. */
export function targetMarks(layer: MarkLayer, m: MarkStyle, q: Pt, alpha: number): void {
  const k = m.call, r = 16, tick: Ink = { rgb: k.rgb, alpha, width: 2, ...cased(m) };
  layer.screen.arc(q, r, 0, 1, { rgb: k.rgb, alpha, width: 2.5, ...cased(m) });
  for (let j = 0; j < 4; j++) {
    const ca = Math.cos((j * Math.PI) / 2), sa = Math.sin((j * Math.PI) / 2);
    layer.screen.segment({ x: q.x + ca * (r - 6), y: q.y + sa * (r - 6) }, { x: q.x + ca * (r + 6), y: q.y + sa * (r + 6) }, tick);
  }
}

/** The refusal's red, the enemy's own (a call that fires nothing). */
const REFUSED_RGB = '224,72,60';
/** The refusal mark's reticle radius, its quarters' gap from the middle and the cross's half size, px; and its reason's
 * glyph: its plate's middle off the reticle's, its size, px, and the plate's ink. */
const REFUSED = { r: 20, gap: 9, cross: 8, glyph: { x: 40, y: -20, px: 26, plate: '18,22,20', plateAlpha: 0.72 } };
/** The reasons' glyphs' inks: the hidden gray (the covered vehicle's tree, #408), the smoke's, a coin's gold, the empty
 * magazine's and the rearm arc's (the cursor ring's wait). */
const GLYPH_RGB = { tree: '185,185,180', smoke: '214,214,208', coin: '226,186,72', coinDark: '150,112,30', empty: '210,210,200', wait: '238,196,90' } as const;

/** Why a call is refused, as the mark shows it (src/rules/battle.ts Refusal, less the lost mission, whose cue is the
 * result; and the drop's roofless teams, which its own marks show). */
export type RefusedWhy = 'covered' | 'inSmoke' | 'noTarget' | 'noMoney' | 'noRounds' | 'notReady';

/** A call refused at screen point `q` (src/rules/battle.ts refusalOf; the owner's c2 of 2026-12-02, and "silent
 * refusals are bugs"): over the vehicle under forest or in smoke that refuses it, or at the press when nothing of the
 * weapon's class runs, the drop can't be paid or no round is left. The call's reticle broken into four quarters splayed
 * apart, a red cross in the middle; never words (the owner's rule: no instruction text). Its reason shows beside it
 * where the world can: the forest on the vehicle's tag and the column's band, the smoke cloud, the empty rounds chip. */
export function refusedMarks(layer: MarkLayer, m: MarkStyle, q: Pt, why?: RefusedWhy, of?: string): void {
  const { r, gap, cross } = REFUSED, arc: Ink = { rgb: m.call.rgb, alpha: 0.75, width: 3.5, ...cased(m) };
  for (let j = 0; j < 4; j++) {
    const mid = ((j + 0.5) / 4) * 2 * Math.PI, ox = Math.cos(mid) * gap, oy = Math.sin(mid) * gap;
    layer.screen.arc({ x: q.x + ox, y: q.y + oy }, r, j / 4 + 0.05, (j + 1) / 4 - 0.05, arc);
  }
  const ink: Ink = { rgb: REFUSED_RGB, alpha: 1, width: 4.5, ...cased(m) };
  layer.screen.segment({ x: q.x - cross, y: q.y - cross }, { x: q.x + cross, y: q.y + cross }, ink);
  layer.screen.segment({ x: q.x - cross, y: q.y + cross }, { x: q.x + cross, y: q.y - cross }, ink);
  if (why) reasonGlyph(layer, m, { x: q.x + REFUSED.glyph.x, y: q.y + REFUSED.glyph.y }, why, of);
}

/** The refusal's reason as a glyph on a dark plate centred at `g` (the lead, 2026-12-02: the cross says no, the glyph
 * says why; no text): a tree (under forest), a puff (in smoke), the missing class's silhouette (`of`: none of the
 * weapon's class runs), a coin (the drop can't be paid), an empty magazine (no round left), the rearm arc (not ready). */
function reasonGlyph(layer: MarkLayer, m: MarkStyle, g: Pt, why: RefusedWhy, of?: string): void {
  const s = REFUSED.glyph.px / 2, k = GLYPH_RGB, line = (rgb: string, width = 2.2): Ink => ({ rgb, alpha: 1, width, ...cased(m) });
  layer.screen.rect(g, { x: s + 5, y: s + 5 }, 6, { rgb: REFUSED.glyph.plate, alpha: REFUSED.glyph.plateAlpha, keep: true });
  if (why === 'covered') {
    // A conifer: three tiers and its trunk.
    for (const [top, base, half] of [[-s, -s * 0.35, 0.45], [-s * 0.55, s * 0.15, 0.62], [-s * 0.1, s * 0.62, 0.8]] as const) layer.screen.triangle({ x: g.x, y: g.y + top }, { x: g.x - s * half, y: g.y + base }, { x: g.x + s * half, y: g.y + base }, { rgb: k.tree, alpha: 1, keep: true });
    layer.screen.rect({ x: g.x, y: g.y + s * 0.8 }, { x: s * 0.12, y: s * 0.18 }, 0, { rgb: k.tree, alpha: 1, keep: true });
  } else if (why === 'inSmoke') {
    for (const [dx, dy, r] of [[-0.42, 0.25, 0.42], [0.38, 0.22, 0.45], [0, -0.2, 0.55]] as const) layer.screen.disc({ x: g.x + dx * s, y: g.y + dy * s }, r * s, { rgb: k.smoke, alpha: 0.95, keep: true });
  } else if (why === 'noTarget') {
    // (In the enemy's class colour, never our green: SAM violet, AAA amber, the owner's of 2026-11-28; as the ghosts draw
    // a type: a dark drop, a light rim, then the class's ink.)
    const rgb = !of ? m.enemy.rgb : of.startsWith('sa') ? m.enemy.missile : of.startsWith('zsu') ? m.enemy.gun : m.enemy.rgb, px = REFUSED.glyph.px * 1.15;
    const drawn = !!of && layer.screen.picture({ x: g.x, y: g.y + 1.5 }, of, { px, bold: 2.5, ink: { rgb: '0,0,0', alpha: 0.7, vital: true, keep: true } });
    if (drawn) { layer.screen.picture(g, of!, { px, bold: 1, ink: { rgb: '238,242,246', alpha: 0.55, vital: true, keep: true } }); layer.screen.picture(g, of!, { px, ink: { rgb, alpha: 1, vital: true, keep: true } }); }
    else layer.screen.disc(g, s * 0.6, line(rgb));
  } else if (why === 'noMoney') {
    layer.screen.disc(g, s * 0.85, { rgb: k.coin, alpha: 1, keep: true });
    layer.screen.arc(g, s * 0.62, 0, 1, line(k.coinDark, 1.8));
    layer.screen.segment({ x: g.x, y: g.y - s * 0.38 }, { x: g.x, y: g.y + s * 0.38 }, line(k.coinDark, 2));
  } else if (why === 'noRounds') {
    // A magazine's outline, its round slots empty.
    layer.screen.rect(g, { x: s * 0.42, y: s * 0.9 }, 2, { rgb: k.empty, alpha: 1, width: 2, ...cased(m) });
    for (const dy of [-0.5, 0, 0.5]) layer.screen.arc({ x: g.x, y: g.y + dy * s }, s * 0.2, 0, 1, line(k.empty, 1.4));
  } else {
    // The rearm arc, as the cursor ring fills it.
    layer.screen.arc(g, s * 0.78, 0, 1, line(k.empty, 1.4));
    layer.screen.arc(g, s * 0.78, -0.25, 0.4, line(k.wait, 3.2));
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
