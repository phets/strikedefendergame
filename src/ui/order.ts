/**
 * Ordering the asset, with no instruction text: the ground and the cursor say it (the owner's rule of 2026-11-25,
 * "think AAA, diegetic, spatial"). Everything here is drawn ON the ground (its points follow the terrain, projected):
 *
 * - The cursor carries a ring on the ground: solid when the asset is ready ("you can strike here"); hollow and dim
 *   with a thin arc that fills as it rearms when it is not.
 * - On the press the ring locks as the pattern's start and the tightest pattern shows at once (a click's meaning is
 *   seen before the release). Dragging spreads the impact marks from the press to the cursor (src/rules/pattern.ts);
 *   the denser the pattern, the brighter its marks. Past the weapon's greatest length the pattern's end stops and a
 *   faint tether runs on to the cursor.
 * - The time to impact is a small number at the pattern. Once ordered, the pattern stays on the ground, dimmer, its
 *   number counting down, until the impacts.
 * - While drawing, a small hollow red mark on the ground where each enemy vehicle will be when the hits land, a faint
 *   line back to where it is now (the lead the player must give, seen, never told).
 * - For an aircraft, the whole pass it would fly, drawn on the ground from where it comes in to where it leaves: thin
 *   and cool where it is safe, thick and red where an anti-aircraft weapon that can hit it reaches it (each red stretch
 *   starts where its ring is crossed), a thin line from each such vehicle to its stretch, and on a dark plate by the
 *   first red stretch the hit points it would lose (a cross when it would be shot down). The drag's direction decides
 *   which rings it crosses on the way in and out.
 * - A right-click or Escape during the drag cancels it.
 *
 * How each mark looks (its colours, widths, dashes, and in the console's style the call as a lane from A to B with range
 * ticks, its area hatched, its countdown in an amber window on the side with room; of several ordered calls one shows
 * its window, the others their seconds alone) is the style's: src/ui/marks.ts.
 *
 * Drawing and input only: the rules take the order (src/rules/battle.ts orderStrike).
 *
 * @module
 */
import type { WeaponSpec } from '../rules/battle';
import { aimsOf, densityOf, layPattern, offset, outlineOf, type Laid, type XY } from '../rules/pattern';
import { createRng } from '../rules/rng';
import { glyph } from './assets';
import type { MarkLayer } from '../render/marks/markLayer';
import { callMarks, laneArea } from './callMarks';
import { appear, faint, ink, label, line as seg, marksNow, plate, stroke, tint, type MarkStyle } from './marks';
import { screenLine } from './screenLine';

/** What ordering needs of the page. */
export interface OrderContext {
  /** The ground under a screen point (CSS px), or null. */
  groundAt(px: number, py: number): { x: number; y: number; z: number } | null;
  /** A point of the area on the screen (CSS px). */
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  /** The screen's size, CSS px (open lines are cut to it: src/ui/screenLine.ts). */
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
  /** Orders the strike drawn from `start` to `end`. */
  order(start: XY, end: XY): void;
  /** For a guided weapon, the vehicle a press at `at` would take (where it is), else null. */
  target(at: XY): XY | null;
  /** Where each enemy vehicle running now will be in `dt` s if nothing stops it, and where it is now. */
  vehiclesIn(dt: number): { now: XY; then: XY }[];
  /** For an aircraft asset, the pass a drawing from `start` to `end` would fly and what it would cost (the rules' own
   * forecast, src/rules/battle.ts forecastPass): where it comes in and leaves, its heading, the stretches under fire
   * (m along it from where it comes in), the hit points it would lose, and whether it would be shot down. */
  forecast(start: XY, end: XY): PassView | null;
  /** Our own units the drawing's hits would hurt (the rules' forecast, src/rules/battle.ts forecastFriendly): where,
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
  /** The time to impact and the threat to the pass are drawn in the world (src/ui/columnMarks.ts, threatSign.ts): no
   * lead marks and no pass line here while a call is drawn; and the calls' patterns are drawn in the world too
   * (`world`, src/ui/callMarks.ts), the overlay keeping only their countdowns. */
  inWorld?: boolean;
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
  /** Its path, a point every PATH_STEP m from where it comes in (straight, then its break's turn). */
  path: XY[]; hot: { from: number; to: number; by: { id: string; at: XY }[] }[]; loss: number; isDown: boolean; impactIn: number; launch?: XY }

/** The spacing of a pass's path points, m. */
export const PATH_STEP = 20;
/** The cursor ring's radius on screen, px. */
const RING_PX = 13;
/** The space between a pass's chevrons, where the style draws them, m. */
const CHEVRON_EVERY = 120;
/** What a countdown window keeps clear of at the screen's edge: the consoles along the top and the rack along the
 * bottom, px; how much more room the other side must have before a window changes sides, px; and how near the pointer
 * an ordered call is under it, px. */
const EDGE = { top: 100, bottom: 150 } as const, SWAP_PX = 30, TOUCH_PX = 18;

/** The distance from `p` to the segment from `a` to `b` (screen px). */
function toSegment(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}

/** Seconds as m:ss. */
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

/** A screen point. */
type Px = { x: number; y: number };

/** Listens for orders on `el`; `draw()` returns the overlay's SVG for this frame, in the look of the style in use
 * (src/ui/marks.ts); where the marks are in the world, `world(layer)` adds the calls' patterns to them first (before
 * the enemy's ghosts, which lie over them). */
export function listenOrders(el: HTMLElement, c: OrderContext, weapon: () => WeaponSpec, signal?: AbortSignal): { draw(): string; world(layer: MarkLayer): void; isDrawing(): boolean; aim(): Aim | null } {
  let cursor: XY | null = null, start: XY | null = null;
  const toGround = (e: PointerEvent): XY | null => { const g = c.groundAt(e.clientX, e.clientY); return g ? { x: g.x, y: g.y } : null; };
  const cancel = () => { start = null; };
  el.addEventListener('pointermove', e => {
    // A right press while the left is held comes as a move (the Pointer Events standard's chorded press: button 2,
    // the right's bit in buttons), never as a press: it cancels the call being drawn as a right press does.
    if (start && e.button === 2 && (e.buttons & 2)) { cancel(); e.preventDefault(); return; }
    cursor = toGround(e) ?? cursor;
  }, { signal });
  el.addEventListener('pointerleave', () => { if (!start) cursor = null; }, { signal });
  // Taken before the camera's own (capture): a right press during the drag cancels it and turns nothing.
  el.addEventListener('pointerdown', e => {
    if (e.button === 2 && start) { cancel(); e.stopImmediatePropagation(); e.preventDefault(); return; }
    if (e.button !== 0 || c.readiness() < 1) return;
    start = toGround(e);
    if (start) { cursor = start; el.setPointerCapture(e.pointerId); }
  }, { capture: true, signal });
  el.addEventListener('pointerup', e => {
    if (e.button !== 0 || !start) return;
    // The order is the drawing as last shown (its forecast with it), not a point the release may have slipped to.
    c.order(start, cursor ?? toGround(e) ?? start);
    start = null;
  }, { signal });
  // Escape during the drag cancels it and nothing else: taken in the capture phase and stopped there, so the pause
  // panel's Escape (src/ui/pausePanel.ts, also capture, set up after the orders in src/game/app.ts) never sees it.
  // With no drag it passes on, and Escape opens the panel as usual.
  window.addEventListener('keydown', e => {
    if (e.code !== 'Escape' || !start) return;
    cancel();
    e.stopImmediatePropagation();
    e.preventDefault();
  }, { capture: true, signal });

  /** The marks of the style in use, taken at each drawing. */
  let m: MarkStyle = marksNow();
  const at = (p: XY) => ({ ...p, z: c.heightAt(p.x, p.y) });
  const on = (p: XY) => c.project(at(p));
  /** An open line on the ground through `pts`, as path data: only what is in front of the camera, cut to the screen. */
  const line = (pts: XY[]) => screenLine(pts.map(at), q => c.project(q), c.view());
  /** A ring of `rPx` screen pixels on the ground round `p`, as screen points (following the terrain). */
  const ring = (p: XY, rPx: number, from = 0, to = 1) => {
    const r = rPx * c.metresPerPx(at(p)), n = 32;
    return Array.from({ length: Math.round(n * (to - from)) + 1 }, (_, k) => { const a = 2 * Math.PI * (from + k / n); return on({ x: p.x + Math.sin(a) * r, y: p.y + Math.cos(a) * r }); });
  };
  const path = (pts: Px[], close: boolean) => `M${pts.map(q => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join('L')}${close ? 'Z' : ''}`;
  /** The countdown as the style writes it: m:ss, or whole seconds. */
  const time = (s: number) => (m.count.format === 'clock' || s >= 100 ? mmss(s) : `${Math.max(0, Math.ceil(s))} s`);

  /** Which side of its call each countdown window stands on (by its key), kept from frame to frame so it does not flit. */
  const sides = new Map<string, number>();
  /** The screen points of the other marks a window should keep clear of (the page's, and the other calls' middles). */
  let crowd: Px[] = [];

  /** The countdown `inS` of a call at screen point `p`, at strength `alpha`: small by it, or (the console) in a window
   * on a leader line with the callsign `name` over it, sliding out as it appears (`key`). The window stands to the side
   * of the call, which runs along `dir` on the screen (a unit vector), `clear` px off `p`: the side away from the nearest
   * other mark and from the screen's edge. As a `tag` (another ordered call's): its seconds alone, small, in amber. */
  const count = (p: Px, inS: number, alpha: number, name: string, key: string, dir: Px = { x: 0, y: 1 }, clear = 0, tag = false) => {
    const k = m.count, text = time(inS);
    if (k.shape === 'text') return label(m, p.x + 12, p.y - 10, text, { rgb: k.rgb, alpha, size: k.size });
    if (tag) return label(m, p.x + dir.y * 16, p.y - dir.x * 16 + 5, text, { rgb: k.rgb, size: k.tag, anchor: 'middle', under: 0.8 });
    const a = appear(m, `count ${key}`), big = alpha >= 1, size = big ? k.size : Math.round(k.size * 0.6), w = Math.round(text.length * size * 0.56 + (big ? 20 : 12)), h = Math.round(size * 1.3);
    // The two sides: either side of the call, or over and under it where it runs across the screen.
    const across = Math.abs(dir.y) < 0.35, one = across ? { x: 0, y: -1 } : dir.y > 0 ? { x: dir.y, y: -dir.x } : { x: -dir.y, y: dir.x };
    const reach = clear + (big ? 46 : 28), view = c.view();
    // The window's middle on side `sign`, its near edge `far` px off the call.
    const middle = (sign: number, far: number) => ({ x: p.x + sign * one.x * (far + (Math.abs(one.x) * w) / 2), y: p.y + sign * one.y * (far + (Math.abs(one.y) * h) / 2) });
    // A side's room: how far its window's middle is from the nearest other mark, and from the screen's edge (the
    // consoles along the top and the rack along the bottom counted in).
    const room = (sign: number) => { const q = middle(sign, reach); return Math.min(...crowd.filter(o => Math.hypot(o.x - p.x, o.y - p.y) > 4).map(o => Math.hypot(o.x - q.x, o.y - q.y)), 2 * Math.min(q.x - w / 2, view.w - q.x - w / 2, q.y - h / 2 - EDGE.top, view.h - q.y - h / 2 - EDGE.bottom)); };
    const kept = sides.get(key) ?? 1, sign = room(-kept) > room(kept) + SWAP_PX ? -kept : kept;
    sides.set(key, sign);
    if (sides.size > 64) sides.delete(sides.keys().next().value!);
    const side = { x: sign * one.x, y: sign * one.y }, out = clear + (reach - clear) * a, e = { x: p.x + side.x * out, y: p.y + side.y * out };
    const mid = middle(sign, out), x = mid.x - w / 2, y = mid.y - h / 2;
    return `<g opacity="${(a * Math.min(1, alpha + 0.25)).toFixed(2)}">`
      + seg(m, { x: p.x + side.x * clear, y: p.y + side.y * clear }, e, { rgb: m.call.rgb, width: 1.6 })
      + stroke(m, `rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w}" height="${h}" rx="3"`, { rgb: k.rgb, width: 1.6, fill: ink('20,10,0', 0.66) })
      // Its lit corners, the seconds, and the callsign over it.
      + stroke(m, `path d="M${x.toFixed(1)},${(y + h * 0.36).toFixed(1)}V${y.toFixed(1)}h${(h * 0.36).toFixed(1)}M${(x + w).toFixed(1)},${(y + h * 0.64).toFixed(1)}V${(y + h).toFixed(1)}h${(-h * 0.36).toFixed(1)}"`, { rgb: k.core, width: 2.4 })
      + `<text x="${(x + w / 2).toFixed(1)}" y="${(y + h / 2 + size * 0.35).toFixed(1)}" text-anchor="middle" fill="${ink(k.core)}" style="font:${m.weight} ${size}px ${m.face}">${text}</text>`
      + (name ? label(m, x + 1, y - 7, name, { rgb: m.call.core, size: big ? 14 : 12, under: 0.7 }) : '') + '</g>';
  };

  /** A guided weapon's target: a ring round the vehicle with four ticks, and its number (the time to impact). */
  const targetRing = (p: XY, alpha: number, inS: number | null, name: string) => {
    const q = on(p), r = 16, k = m.call;
    return stroke(m, `circle cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="${r}"`, { rgb: k.rgb, alpha, width: 2.5 })
      + stroke(m, `path d="${[0, 1, 2, 3].map(j => { const a = (j * Math.PI) / 2; return `M${(q.x + Math.cos(a) * (r - 6)).toFixed(1)},${(q.y + Math.sin(a) * (r - 6)).toFixed(1)}L${(q.x + Math.cos(a) * (r + 6)).toFixed(1)},${(q.y + Math.sin(a) * (r + 6)).toFixed(1)}`; }).join('')}"`, { rgb: k.rgb, alpha, width: 2 })
      + (inS === null ? '' : count(q, inS, alpha, name, 'target', { x: 0, y: 1 }, r + 8));
  };

  /** The impact marks of a pattern: closer marks brighter and bigger (the density at a glance). */
  const aimMarks = (aims: XY[], dense: number, alpha: number) => {
    const k = m.call, markAlpha = alpha * (0.35 + 0.65 * dense);
    let svg = '';
    for (const q of aims) { const s = on(q); if (s.isVisible) svg += `<circle cx="${s.x.toFixed(1)}" cy="${s.y.toFixed(1)}" r="${k.aim + k.aimDense * dense}" fill="${ink(k.core, markAlpha)}" stroke="${ink('0,0,0', alpha * 0.8)}"/>`; }
    return svg;
  };

  /** A laid pattern of weapon `w` on the ground: its outline or its line, its impact marks, its number. */
  const pattern = (laid: Laid, aims: XY[], alpha: number, inS: number, name: string, key: string, tag = false, w: WeaponSpec = weapon()) => {
    if (m.call.shape === 'lane') return c.inWorld ? laneCount(laid, alpha, inS, name, key, tag, w) : lane(laid, aims, alpha, inS, name, key, tag, w);
    if (c.inWorld) return count(on(laid.start), inS, alpha, name, key);
    const p = w.pattern, outline = outlineOf(p, laid), dense = densityOf(p, laid), k = m.call;
    let svg = '';
    if (outline) svg += stroke(m, `path d="${path(outline.map(on), true)}"`, { rgb: k.rgb, alpha, width: k.edge, fill: ink(k.rgb, k.fill + k.fillDense * dense * alpha) });
    else if (laid.length > 0) svg += stroke(m, `path d="${line([laid.start, offset(laid.start, laid.heading, laid.length, 0)])}"`, { rgb: k.rgb, alpha: 0.5 * alpha, width: k.line });
    return svg + aimMarks(aims, dense, alpha) + count(on(laid.start), inS, alpha, name, key);
  };

  /** A laid pattern as a lane (the console): the area it lands in softly filled and hatched, a bright line from A to B
   * with range ticks across it, the letters, a ring-and-cross at the aim point, its countdown in its window (or as a
   * `tag`). */
  const lane = (laid: Laid, aims: XY[], alpha: number, inS: number, name: string, key: string, tag: boolean, w: WeaponSpec) => {
    const p = w.pattern, k = m.call, dense = densityOf(p, laid), a = appear(m, `lane ${key}`), mpp = c.metresPerPx(at(laid.start));
    const end = offset(laid.start, laid.heading, laid.length, 0), isDrawn = laid.length > 0 && p.shape !== 'salvo';
    // The area: the pattern's own outline, else a band as wide as a hit's reach (never thinner than it reads).
    const area = path(laneArea(w, laid, Math.max(w.radius, 11 * mpp)).map(on), true);
    let svg = `<path d="${area}" fill="${tint(m, k.rgb, k.area * alpha)}"/><path d="${area}" fill="url(#marks-hatch)" fill-opacity="${faint(m, (k.fill + k.fillDense * dense) * alpha * a).toFixed(3)}"/>`
      + stroke(m, `path d="${area}"`, { rgb: k.rgb, alpha, width: k.edge });
    if (isDrawn) {
      // The range ticks: one every `ticks` m (fewer on a long call or from far), every other one long.
      const step = k.ticks * Math.max(1, Math.ceil(laid.length / k.ticks / 14), Math.ceil((14 * mpp) / k.ticks)), across = (d: number, px: number) => `M${fx(on(offset(laid.start, laid.heading, d, -px * mpp)))}L${fx(on(offset(laid.start, laid.heading, d, px * mpp)))}`;
      const ticks = Array.from({ length: Math.max(0, Math.ceil(laid.length / step) - 1) }, (_, j) => across((j + 1) * step, j % 2 ? 8 : 4)).join('');
      svg += stroke(m, `path d="${line([laid.start, end])}"`, { rgb: k.core, alpha, width: k.line }) + (ticks ? stroke(m, `path d="${ticks}"`, { rgb: k.rgb, alpha, width: 1.6 }) : '');
    }
    svg += aimMarks(aims, dense, alpha * 0.9);
    const from = on(laid.start), to = on(end);
    if (isDrawn) {
      // A and B, each on the far side of its end from the other.
      const len = Math.hypot(to.x - from.x, to.y - from.y) || 1, ux = (to.x - from.x) / len, uy = (to.y - from.y) / len;
      svg += stroke(m, `circle cx="${from.x.toFixed(1)}" cy="${from.y.toFixed(1)}" r="5"`, { rgb: k.core, alpha, width: 2.4, fill: ink('4,20,10', alpha) })
        + label(m, from.x - ux * 18, from.y - uy * 18 + 5, 'A', { rgb: k.core, alpha, size: 16, anchor: 'middle', under: 0.8 * alpha })
        + label(m, to.x + ux * 22, to.y + uy * 22 + 5, 'B', { rgb: k.core, alpha, size: 16, anchor: 'middle', under: 0.8 * alpha });
    }
    // The aim point: a ring-and-cross, closing in as it appears.
    const r = 9 + 12 * (1 - a);
    svg += stroke(m, `circle cx="${to.x.toFixed(1)}" cy="${to.y.toFixed(1)}" r="${r.toFixed(1)}"`, { rgb: k.core, alpha, width: 1.8 })
      + stroke(m, `path d="M${(to.x - 7).toFixed(1)},${to.y.toFixed(1)}h14M${to.x.toFixed(1)},${(to.y - 7).toFixed(1)}v14"`, { rgb: k.core, alpha, width: 2.4 });
    return svg + laneCount(laid, alpha, inS, name, key, tag, w);
  };

  /** A lane's countdown, in its window by the lane's middle on the side with room (or as a `tag`). */
  const laneCount = (laid: Laid, alpha: number, inS: number, name: string, key: string, tag: boolean, w: WeaponSpec) => {
    const isDrawn = laid.length > 0 && w.pattern.shape !== 'salvo', from = on(laid.start), to = on(offset(laid.start, laid.heading, laid.length, 0));
    const mid = on(offset(laid.start, laid.heading, isDrawn ? laid.length / 2 : 0, 0)), run = Math.hypot(to.x - from.x, to.y - from.y);
    return count(mid, inS, alpha, name, key, run > 1 && isDrawn ? { x: (to.x - from.x) / run, y: (to.y - from.y) / run } : { x: 0, y: 1 }, isDrawn ? 0 : 14, tag);
  };
  const fx = (q: Px) => `${q.x.toFixed(1)},${q.y.toFixed(1)}`;

  /** A pass on the ground: thin and cool where safe, thick and red under fire, a line from each vehicle that reaches it
   * to its stretch, and the hit points it would lose on a dark plate by its first red stretch (a cross: shot down). */
  const passSvg = (pass: PassView) => {
    const k = m.pass;
    let svg = '';
    // A point d m along the pass (its path, every PATH_STEP m), and the points between two distances.
    const along = (d: number) => pass.path[Math.max(0, Math.min(pass.path.length - 1, Math.round(d / PATH_STEP)))]!;
    const span = (a: number, b: number) => pass.path.slice(Math.max(0, Math.round(a / PATH_STEP)), Math.min(pass.path.length, Math.round(b / PATH_STEP) + 1));
    svg += stroke(m, `path d="${line(pass.path)}"`, { rgb: k.rgb, alpha: 0.8, width: k.width, dash: k.dash });
    if (k.chevrons) {
      // The way it flies: a chevron every CHEVRON_EVERY m of its path (as many as fit the eye).
      const every = Math.max(1, Math.round(CHEVRON_EVERY / PATH_STEP)) * Math.max(1, Math.ceil(pass.path.length / (CHEVRON_EVERY / PATH_STEP) / 16));
      let d = '';
      for (let j = every; j < pass.path.length; j += every) {
        const p = pass.path[j]!, q = pass.path[j - 1]!, s = on(p), len = Math.hypot(p.x - q.x, p.y - q.y) || 1, u = { x: (p.x - q.x) / len, y: (p.y - q.y) / len }, r = 6 * c.metresPerPx(at(p));
        if (s.isVisible && s.x > -40 && s.y > -40 && s.x < c.view().w + 40 && s.y < c.view().h + 40) d += `M${fx(on({ x: p.x - u.x * r + u.y * r, y: p.y - u.y * r - u.x * r }))}L${fx(s)}L${fx(on({ x: p.x - u.x * r - u.y * r, y: p.y - u.y * r + u.x * r }))}`;
      }
      if (d) svg += stroke(m, `path d="${d}"`, { rgb: k.rgb, alpha: 0.9, width: 1.8 });
    }
    for (const h of pass.hot) {
      const mid = on(along((h.from + h.to) / 2));
      for (const v of h.by) svg += seg(m, on(v.at), mid, { rgb: k.link, alpha: 0.55, width: 1, dash: '3 3' });
      svg += stroke(m, `path d="${line(span(h.from, Math.max(h.to, h.from + 20)))}"`, { rgb: k.hot, alpha: 0.95, width: k.hotWidth, cap: 'round', join: true });
    }
    const h = pass.hot[0];
    if (h && pass.loss > 0) { const q = on(along((h.from + h.to) / 2)); svg += plate(m, q.x + 14, q.y + 19, `${pass.isDown ? '✕ ' : ''}−${Math.round(pass.loss)}`, k.lossEdge, k.loss); }
    return svg;
  };

  /** Our own unit at `q` under the call: a ring round it (the console: amber, with a hazard edge of stripes, closing
   * in as it appears), and what it would lose on a plate (a cross: destroyed). */
  const warning = (q: Px, text: string, key: string) => {
    const k = m.warn, a = appear(m, `warn ${key}`), r = 16 + 14 * (1 - a), circle = (grow: number) => `circle cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="${(r + grow).toFixed(1)}"`;
    return stroke(m, circle(0), { rgb: k.rgb, alpha: 0.95, width: k.width })
      + (k.shape === 'hazard' ? `<${circle(6.5)} fill="none" stroke="${ink('0,0,0', 0.75)}" stroke-width="6"/><${circle(6.5)} fill="none" stroke="${ink(k.rgb)}" stroke-width="4.5" stroke-dasharray="5 5"/>` : '')
      + plate(m, q.x + (k.shape === 'hazard' ? 28 : 18), q.y, text, k.edge, k.ink);
  };

  return {
    isDrawing: () => !!start,
    world(layer) {
      if (!c.inWorld) return;
      m = marksNow();
      const ctx = { project: c.project, heightAt: c.heightAt, metresPerPx: c.metresPerPx };
      for (const q of c.pending()) callMarks(layer, ctx, m, { laid: q.laid, aims: q.aims, weapon: q.weapon ?? weapon(), alpha: m.call.pending, key: `${q.laid.start.x} ${q.laid.start.y}` });
      if (!start || (weapon().guided && c.target(start))) return;
      // (The same fixed seed as the overlay's: the cluster's and the salvo's marks stand still while dragging.)
      const laid = layPattern(weapon().pattern, start, cursor ?? start, c.approach());
      callMarks(layer, ctx, m, { laid, aims: aimsOf(weapon().pattern, laid, createRng(7)), weapon: weapon(), alpha: 1, key: 'drawn' });
    },
    aim() {
      const from = start ?? (cursor && c.readiness() >= 1 ? cursor : null);
      if (!from) return null;
      const w = weapon(), end = start ? cursor ?? start : from, laid = layPattern(w.pattern, from, end, c.approach()), pass = c.forecast(from, end);
      return { laid, outline: outlineOf(w.pattern, laid), target: w.guided ? c.target(from) : null, inS: pass?.impactIn ?? w.toImpact, pass, radius: w.radius, start: from, end };
    },
    draw() {
      m = marksNow();
      const k = m.call, e = m.enemy;
      let svg = '';
      for (const q of c.inFlight()) svg += passSvg(q);
      // The ordered calls: one shows its countdown's window (the one under the pointer, else the newest; none while
      // another call is drawn), the others a tag. The windows keep clear of the other marks and of each other's calls.
      const pending = c.pending(), ends = pending.map(q => [on(q.laid.start), on(offset(q.laid.start, q.laid.heading, q.laid.length, 0))] as const), pointer = cursor ? on(cursor) : null;
      crowd = [...(c.others?.() ?? []).map(on), ...ends.map(([a, b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })), ...(c.crowdPx?.() ?? [])];
      const touched = pointer ? ends.findIndex(([a, b]) => toSegment(pointer, a, b) < TOUCH_PX) : -1, shown = start ? -1 : touched >= 0 ? touched : pending.length - 1;
      pending.forEach((q, j) => { svg += pattern(q.laid, q.aims, k.pending, q.inS, q.name ?? '', `${q.laid.start.x} ${q.laid.start.y}`, j !== shown, q.weapon); });
      if (start) {
        if (!c.inWorld) for (const v of c.vehiclesIn(weapon().toImpact)) {
          const a = on(v.now), z = on(v.then);
          if (!z.isVisible) continue;
          svg += seg(m, a, z, { rgb: e.leadLine, alpha: 0.25, width: 1 }) + stroke(m, `circle cx="${z.x.toFixed(1)}" cy="${z.y.toFixed(1)}" r="6"`, { rgb: e.lead, alpha: 0.95, width: 2 });
        }
        const end = cursor ?? start, laid = layPattern(weapon().pattern, start, end, c.approach());
        const pass = c.forecast(start, end);
        // Our own units under it: a warning ring round each, and what it would lose on a plate (a cross: destroyed).
        for (const f of c.friendly(start, end)) svg += warning(on(f.at), `${f.isDown ? '✕ ' : ''}−${Math.round(f.loss)}`, `${f.at.x} ${f.at.y}`);
        if (pass && !c.inWorld) svg += passSvg(pass);
        // A fixed seed for the preview: the cluster's and the salvo's marks stand still while dragging.
        const taken = weapon().guided ? c.target(start) : null, inS = pass?.impactIn ?? weapon().toImpact, name = c.callsign?.() ?? '';
        // A guided weapon's launch: a mark where it is let go, a line from there to its target (the aircraft's break away
        // is its pass's own path).
        if (taken && pass?.launch) {
          const l = on(pass.launch), t = on(taken);
          svg += seg(m, l, t, { rgb: k.rgb, alpha: 0.85, width: 1.5, dash: '6 4' })
            + `<rect x="${(l.x - 6).toFixed(1)}" y="${(l.y - 6).toFixed(1)}" width="12" height="12" transform="rotate(45 ${l.x.toFixed(1)} ${l.y.toFixed(1)})" fill="${ink(k.launch)}" stroke="#000"/>`;
        }
        if (taken) svg += targetRing(taken, 1, inS, name);
        else svg += pattern(laid, aimsOf(weapon().pattern, laid, createRng(7)), 1, inS, name, 'drawn');
        if (laid.isAtMax) svg += stroke(m, `path d="${line([offset(laid.start, laid.heading, laid.length, 0), end])}"`, { rgb: k.rgb, alpha: 0.35, width: 1, dash: k.tether });
        // The press, locked as the pattern's start (the lane has its own A there).
        if (k.shape !== 'lane') svg += stroke(m, `path d="${path(ring(start, RING_PX), true)}"`, { rgb: k.rgb, width: k.ring });
        return svg;
      }
      if (!cursor) return svg;
      const ready = c.readiness();
      // The cursor carries the picked weapon and its rounds: what a click will spend, without looking at the card.
      { const q = on(cursor); svg += `<g transform="translate(${(q.x + 18).toFixed(1)},${(q.y + 10).toFixed(1)})" style="color:${ink(ready >= 1 ? k.rgb : k.chipIdle)}"><rect x="-3" y="-2" width="56" height="22" rx="3" fill="${ink(m.plate, 0.7)}"/>${glyph(weapon())}<text x="34" y="14" fill="currentColor" style="font:${m.weight} 13px ${m.face}">${c.rounds()}</text></g>`; }
      if (ready >= 1) {
        // A guided weapon's cursor snaps to the vehicle a press would take: rung, with a thin line from the pointer.
        const taken = weapon().guided ? c.target(cursor) : null;
        if (taken) svg += seg(m, on(cursor), on(taken), { rgb: k.rgb, alpha: 0.6, width: 1, dash: '3 3' }) + targetRing(taken, 0.85, null, '');
        // (The ring eases in as the asset comes ready.)
        return svg + stroke(m, `path d="${path(ring(cursor, RING_PX + 8 * (1 - appear(m, 'cursor ready'))), true)}"`, { rgb: k.rgb, width: k.ring, fill: ink(k.rgb, 0.15) });
      }
      // Not ready: hollow and dim, a thin arc filling as it rearms.
      // The seconds left, small, by the ring: the asset's state where the eye is (a number, never a sentence).
      const mid = on(cursor);
      return svg + stroke(m, `path d="${path(ring(cursor, RING_PX), true)}"`, { rgb: k.idle, alpha: 0.4, width: 1.5 })
        + stroke(m, `path d="${path(ring(cursor, RING_PX + 4, 0, ready), false)}"`, { rgb: k.wait, alpha: 0.85, width: 2 })
        + label(m, mid.x + 20, mid.y + 5, time(c.readyIn()), { rgb: k.wait, alpha: 0.85, size: 13, under: 0.6 });
    },
  };
}
