/**
 * Ordering the asset, with no instruction text: the ground and the cursor say it (the owner's rule of 2026-11-25,
 * "think AAA, diegetic, spatial"). Everything here is drawn ON the ground (its points follow the terrain, projected):
 *
 * - The cursor carries a ring on the ground: solid when the asset is ready ("you can strike here"); hollow and dim
 *   with a thin arc that fills as it rearms when it is not.
 * - Every footprint is fixed (src/rules/pattern.ts; the owner's option A, 2026-12-01). Before any press, with the asset
 *   ready, it follows the pointer, muted: its start under the pointer, running to the right along the screen (the
 *   screen is wider than tall). The press pins the start; dragging turns the footprint about it toward the pointer,
 *   never stretching it; the release orders it. A click with no drag orders it as it was shown.
 * - The time to impact is a small number at the pattern. Once ordered, the pattern stays on the ground, dimmer, its
 *   number counting down, until the impacts.
 * - While drawing, where each enemy vehicle will be when the hits land, and the threat to the pass, are the columns'
 *   and the sign's (src/ui/columnMarks.ts, threatSign.ts); our own units under the call are rung, with what they would
 *   lose on a plate.
 * - While paused, each pass ordered and still in the air on the ground from where it comes in to where it leaves:
 *   thin and cool where it is safe, thick and red where an anti-aircraft weapon that can hit it reaches it, a thin line
 *   from each such vehicle to its stretch, and on a dark plate by the first red stretch the hit points it would lose.
 * - A right-click or Escape during the drag cancels it.
 *
 * How each mark looks (its colours, widths, dashes, and in the console's style the call as a lane from A to B with range
 * ticks, its area hatched, its countdown in an amber window on the side with room; of several ordered calls one shows
 * its window, the others their seconds alone) is the style's: src/ui/marks.ts.
 *
 * Every mark is drawn in the three.js world (the owner's rule of 2026-11-28), its shapes in src/ui/callMarks.ts and
 * src/ui/orderMarks.ts. Drawing and input only: the rules take the order (src/rules/battle.ts orderStrike).
 *
 * @module
 */
import type { WeaponSpec } from '../rules/battle';
import { aimsOf, layPattern, offset, outlineOf, type Laid, type XY } from '../rules/pattern';
import { createRng } from '../rules/rng';
import type { MarkLayer } from '../render/marks/markLayer';
import { callMarks } from './callMarks';
import { appear, marksNow, type MarkStyle } from './marks';
import { chipMarks, countText, cursorRing, launchMarks, lossText, passMarks, placeWindow, pressRing, snapLine, tagMark, refusedMarks, slotMarks, targetMarks, warningMarks, windowMarks, type RefusedWhy } from './orderMarks';

/** What ordering needs of the page. */
export interface OrderContext {
  /** The ground under a screen point (CSS px), or null. */
  groundAt(px: number, py: number): { x: number; y: number; z: number } | null;
  /** A point of the area on the screen (CSS px). */
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  /** The screen's size, CSS px (a countdown window keeps inside it). */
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
  /** Orders the strike drawn from `start` to `end`, with `more` presses for a call that picks several vehicles. */
  order(start: XY, end: XY, more?: readonly XY[]): void;
  /** How many vehicles a call of the weapon picks now (src/rules/battle.ts picksOf: its picks, at most the rounds left). */
  picks?(): number;
  /** For a guided weapon, the vehicle a press at `at` would take (where it is), else null. */
  target(at: XY): XY | null;
  /** A press at `at` refused (src/rules/battle.ts refusalOf): where to mark it (the covered or smoked vehicle, or the
   * press itself), why, and for none of its class the missing class's picture; else null. */
  hidden?(at: XY): { at: XY; why: RefusedWhy; of?: string } | null;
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
}

/** How long a press refused while not ready shows its refusal, ms. */
const REFUSED_FLASH_MS = 1200;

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
  path: XY[]; hot: { from: number; to: number; by: { id: string; at: XY }[] }[]; loss: number; isDown: boolean; impactIn: number; launch?: XY;
  /** The loss by kind of shooter, hit points (the rules' forecast: the guns' fire and the missiles', summing to `loss`). */
  lossBy?: { gun: number; missile: number } }

/** The spacing of a pass's path points, m. */
export const PATH_STEP = 20;
/** How near the pointer an ordered call is under it, px. */
const TOUCH_PX = 18;
/** How far the pointer moves from the press before it is a drag, px (less is a click, ordered as previewed). */
const DRAG_PX = 6;
/** How far along the screen the heading of a preview is read, px; and the end given to the rules for it, m (past
 * src/rules/pattern.ts's click, so the rules take its direction). */
const HEADING_PX = 40, AHEAD_M = 10;

/** The distance from `p` to the segment from `a` to `b` (screen px). */
function toSegment(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}

/** Seconds as m:ss. */
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

/** A screen point. */
type Px = { x: number; y: number };

/** Listens for orders on `el`. Its marks are drawn in the world (src/render/marks), in the look of the style in use
 * (src/ui/marks.ts), in two parts each frame: `world(layer)` the calls' patterns and the passes in the air, first
 * (before the enemy's ghosts, which lie over them), and `over(layer)` last, over the rest: the countdowns, the cursor's
 * ring and chip, our own units under the call drawn, a guided weapon's target. */
export function listenOrders(el: HTMLElement, c: OrderContext, weapon: () => WeaponSpec, signal?: AbortSignal): { world(layer: MarkLayer): void; over(layer: MarkLayer): void; isDrawing(): boolean; aim(): Aim | null } {
  let cursor: XY | null = null, start: XY | null = null;
  // (The last press refused while not ready: where and when, for its moment of refusal mark.)
  let refusedFlash: { at: XY; t: number } | null = null;
  /** The press on the screen, px; whether the pointer has moved off it far enough to be a drag; the end a click orders
   * (to the right along the screen, as previewed when it was pressed). */
  let pressPx: Px | null = null, isDragged = false, clickEnd: XY | null = null;
  const toGround = (e: PointerEvent): XY | null => { const g = c.groundAt(e.clientX, e.clientY); return g ? { x: g.x, y: g.y } : null; };
  // (A call that picks several vehicles: the presses taken so far, before the last one orders them all.)
  let picked: XY[] = [];
  const cancel = () => { start = null; picked = []; };
  /** A point ahead of `p` on the ground, to the right along the screen (the asset's approach where the screen shows no
   * ground there). */
  const screenAhead = (p: XY): XY => {
    const q = c.project({ ...p, z: c.heightAt(p.x, p.y) }), a = q.isVisible ? c.groundAt(q.x, q.y) : null, b = a ? c.groundAt(q.x + HEADING_PX, q.y) : null;
    const heading = a && b && Math.hypot(b.x - a.x, b.y - a.y) > 0 ? Math.atan2(b.x - a.x, b.y - a.y) : c.approach();
    return offset(p, heading, AHEAD_M, 0);
  };
  /** The end the call is laid toward now: the pointer once dragged, else the click's (pressed) or the preview's. */
  const endNow = (): XY | null => (start ? (isDragged ? cursor ?? start : clickEnd ?? start) : cursor ? screenAhead(cursor) : null);
  el.addEventListener('pointermove', e => {
    // A right press while the left is held comes as a move (the Pointer Events standard's chorded press: button 2,
    // the right's bit in buttons), never as a press: it cancels the call being drawn as a right press does.
    if (start && e.button === 2 && (e.buttons & 2)) { cancel(); e.preventDefault(); return; }
    cursor = toGround(e) ?? cursor;
    if (start && pressPx && Math.hypot(e.clientX - pressPx.x, e.clientY - pressPx.y) > DRAG_PX) isDragged = true;
  }, { signal });
  el.addEventListener('pointerleave', () => { if (!start) cursor = null; }, { signal });
  // Taken before the camera's own (capture): a right press during the drag cancels it and turns nothing.
  el.addEventListener('pointerdown', e => {
    if (e.button === 2 && start) { cancel(); e.stopImmediatePropagation(); e.preventDefault(); return; }
    if (e.button !== 0) return;
    // (A press while it is not ready is refused: the refusal at the press for a moment, its rearm arc beside it.)
    if (c.readiness() < 1) { const at = toGround(e); if (at) { refusedFlash = { at, t: performance.now() }; window.dispatchEvent(new Event('strike:refused')); } return; }
    start = toGround(e);
    if (start) { cursor = start; pressPx = { x: e.clientX, y: e.clientY }; isDragged = false; clickEnd = screenAhead(start); el.setPointerCapture(e.pointerId); }
  }, { capture: true, signal });
  el.addEventListener('pointerup', e => {
    if (e.button !== 0 || !start) return;
    // The order is the drawing as last shown (its forecast with it), not a point the release may have slipped to.
    const end = endNow() ?? start, n = c.picks?.() ?? 1;
    if (n > 1) {
      // A call that picks several (the VIPER's and the WEASEL's nodes): each press picks one; the last of them, or a
      // press on one already picked, orders them all, the last drag's approach laid from the first.
      const t = c.target(start), isAgain = !!t && picked.some(p => { const q = c.target(p); return !!q && Math.hypot(q.x - t.x, q.y - t.y) < 1; });
      if (t && !isAgain && picked.length + 1 < n) { picked.push(start); start = null; return; }
      const all = isAgain ? picked : [...picked, start], first = all[0]!;
      picked = [];
      c.order(first, { x: first.x + end.x - start.x, y: first.y + end.y - start.y }, all.slice(1));
      start = null;
      return;
    }
    c.order(start, end);
    start = null;
  }, { signal });
  // Escape during the drag cancels it and nothing else: taken in the capture phase and stopped there, so the pause
  // panel's Escape (src/ui/pausePanel.ts, also capture, set up after the orders in src/game/app.ts) never sees it.
  // With no drag it passes on, and Escape opens the panel as usual.
  window.addEventListener('keydown', e => {
    if (e.code !== 'Escape' || (!start && !picked.length)) return;
    cancel();
    e.stopImmediatePropagation();
    e.preventDefault();
  }, { capture: true, signal });

  /** The marks of the style in use, taken at each drawing. */
  let m: MarkStyle = marksNow();
  const at = (p: XY) => ({ ...p, z: c.heightAt(p.x, p.y) });
  const on = (p: XY) => c.project(at(p));
  /** What the marks need of the view. */
  const v = { project: (p: { x: number; y: number; z: number }) => c.project(p), heightAt: (x: number, y: number) => c.heightAt(x, y), metresPerPx: (p: { x: number; y: number; z: number }) => c.metresPerPx(p), view: () => c.view() };
  /** The countdown as the style writes it: m:ss, or whole seconds. */
  const time = (s: number) => (m.count.format === 'clock' || s >= 100 ? mmss(s) : `${Math.max(0, Math.ceil(s))} s`);

  /** Which side of its call each countdown window stands on (by its key), kept from frame to frame so it does not flit. */
  const sides = new Map<string, number>();
  /** The screen points of the other marks a window should keep clear of (the page's, and the other calls' middles). */
  let crowd: Px[] = [];

  /** The countdown `inS` of a call at screen point `p`, at strength `alpha`: small by it, or (the console) in a window
   * on a leader line with the callsign `name` over it, sliding out as it appears (`key`). The window stands to the side
   * of the call, which runs along `dir` on the screen (a unit vector), `clear` px off `p`: the side away from the nearest
   * other mark and from the screen's edge (src/ui/orderMarks.ts placeWindow). As a `tag` (another ordered call's): its
   * seconds alone, small, in amber. */
  const count = (layer: MarkLayer, p: Px & { isVisible: boolean }, inS: number, alpha: number, name: string, key: string, dir: Px = { x: 0, y: 1 }, clear = 0, tag = false) => {
    if (!p.isVisible) return;
    const k = m.count, text = time(inS);
    if (k.shape === 'text') { countText(layer, m, p, text, alpha); return; }
    if (tag) { tagMark(layer, m, p, dir, text); return; }
    windowMarks(layer, m, placeWindow(sides, crowd, c.view(), { p, dir, clear, key, text, size: k.size, alpha, appearing: appear(m, `count ${key}`) }), text, name);
  };

  /** A guided weapon's target: a ring round the vehicle with four ticks, and its number (the time to impact). */
  const targetRing = (layer: MarkLayer, p: XY, alpha: number, inS: number | null, name: string) => {
    const q = on(p);
    if (!q.isVisible) return;
    targetMarks(layer, m, q, alpha);
    if (inS !== null) count(layer, q, inS, alpha, name, 'target', { x: 0, y: 1 }, 24);
  };

  /** The vehicles a call that picks several has taken so far: a target ring round each. */
  const pickedRings = (layer: MarkLayer) => {
    let last: XY | null = null;
    for (const p of picked) { const t = c.target(p); if (t) { targetRing(layer, t, 1, null, ''); last = t; } }
    // (Under the latest: the call's slots, taken and still open.)
    const q = last ? on(last) : null;
    if (q?.isVisible) slotMarks(layer, m, q, picked.length, c.picks?.() ?? 1);
  };

  /** The vehicle under forest that refuses a call pressed at `at`: the refusal mark on it. */
  const hiddenRing = (layer: MarkLayer, at: XY) => {
    const h = c.hidden?.(at), q = h ? on(h.at) : null;
    if (q?.isVisible) refusedMarks(layer, m, q, h!.why, h!.of);
  };

  /** A laid call's countdown: by its start (the kit), or in its window by the lane's middle on the side with room (the
   * console; or as a `tag`). */
  const callCount = (layer: MarkLayer, laid: Laid, alpha: number, inS: number, name: string, key: string, tag: boolean, w: WeaponSpec) => {
    if (m.call.shape !== 'lane') { count(layer, on(laid.start), inS, alpha, name, key); return; }
    const isDrawn = laid.length > 0 && w.pattern.shape !== 'salvo', from = on(laid.start), to = on(offset(laid.start, laid.heading, laid.length, 0));
    const mid = on(offset(laid.start, laid.heading, isDrawn ? laid.length / 2 : 0, 0)), run = Math.hypot(to.x - from.x, to.y - from.y);
    count(layer, mid, inS, alpha, name, key, run > 1 && isDrawn ? { x: (to.x - from.x) / run, y: (to.y - from.y) / run } : { x: 0, y: 1 }, isDrawn ? 0 : 14, tag);
  };

  /** The call being drawn from `from`: our own units under it, a guided weapon's launch and target, its countdown and
   * the press locked as its start (the lane has its own A there). */
  const drawnMarks = (layer: MarkLayer, from: XY) => {
    pickedRings(layer);
    const w = weapon(), end = endNow() ?? from, laid = layPattern(w.pattern, from, end, c.approach()), pass = c.forecast(from, end);
    // Our own units under it: a warning ring round each, and what it would lose on a plate (an X: destroyed).
    for (const f of c.friendly(from, end)) { const q = on(f.at); if (q.isVisible) warningMarks(layer, m, q, lossText(f.loss, f.isDown), appear(m, `warn ${f.at.x} ${f.at.y}`)); }
    const taken = w.guided ? c.target(from) : null, inS = pass?.impactIn ?? w.toImpact, name = c.callsign?.() ?? '';
    // A guided weapon's launch: a mark where it is let go, a line from there to its target (the aircraft's break away
    // is its pass's own path).
    if (taken && pass?.launch) { const l = on(pass.launch), t = on(taken); if (l.isVisible && t.isVisible) launchMarks(layer, m, l, t); }
    hiddenRing(layer, from);
    if (taken) targetRing(layer, taken, 1, inS, name);
    // (A guided weapon with nothing to take draws no call: the refusal mark says why, src/rules/battle.ts refusalOf.)
    else if (!w.guided) callCount(layer, laid, 1, inS, name, 'drawn', false, w);
    if (m.call.shape !== 'lane') pressRing(layer, v, m, from);
  };

  /** The cursor at `p` with nothing drawn: the picked weapon and its rounds (what a click will spend, without looking at
   * the card), and its ring: solid when ready (a guided weapon's snapped to the vehicle a press would take), else hollow
   * with an arc filling as it rearms and the seconds left by it (a number, never a sentence). */
  const cursorMarks = (layer: MarkLayer, p: XY) => {
    pickedRings(layer);
    const ready = c.readiness(), q = on(p);
    if (q.isVisible) chipMarks(layer, m, q, weapon(), c.rounds(), ready >= 1);
    if (ready < 1) {
      cursorRing(layer, v, m, p, ready, 0, time(c.readyIn()));
      const f = refusedFlash, q2 = f && performance.now() - f.t < REFUSED_FLASH_MS ? on(f.at) : null;
      if (q2?.isVisible) refusedMarks(layer, m, q2, 'notReady');
      return;
    }
    const taken = weapon().guided ? c.target(p) : null, t = taken ? on(taken) : null;
    hiddenRing(layer, p);
    if (taken && t?.isVisible && q.isVisible) { snapLine(layer, m, q, t); targetRing(layer, taken, 0.85, null, ''); }
    // (The ring eases in as the asset comes ready.)
    cursorRing(layer, v, m, p, 1, 8 * (1 - appear(m, 'cursor ready')), '');
  };

  return {
    isDrawing: () => !!start,
    world(layer) {
      m = marksNow();
      for (const q of c.inFlight()) passMarks(layer, v, m, q, PATH_STEP);
      for (const q of c.pending()) callMarks(layer, v, m, { laid: q.laid, aims: q.aims, weapon: q.weapon ?? weapon(), alpha: m.call.pending, key: `${q.laid.start.x} ${q.laid.start.y}` });
      // The call drawn from the press, or before any press its preview under the pointer, muted (a guided weapon's
      // target ring and a point weapon's ring say all instead).
      const from = start ?? (cursor && c.readiness() >= 1 ? cursor : null), w = weapon();
      if (!from || (w.guided && c.target(from)) || (!start && (w.guided || w.pattern.shape === 'point'))) return;
      // (A fixed seed for the preview: the cluster's and the salvo's marks stand still while dragging.)
      const laid = layPattern(w.pattern, from, endNow() ?? from, c.approach());
      callMarks(layer, v, m, { laid, aims: aimsOf(w.pattern, laid, createRng(7)), weapon: w, alpha: start ? 1 : m.call.preview, key: 'drawn', isMuted: !start });
    },
    over(layer) {
      m = marksNow();
      // The ordered calls: one shows its countdown's window (the one under the pointer, else the newest; none while
      // another call is drawn), the others a tag. The windows keep clear of the other marks and of each other's calls.
      const pending = c.pending(), ends = pending.map(q => [on(q.laid.start), on(offset(q.laid.start, q.laid.heading, q.laid.length, 0))] as const), pointer = cursor ? on(cursor) : null;
      crowd = [...(c.others?.() ?? []).map(on), ...ends.map(([a, b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })), ...(c.crowdPx?.() ?? [])];
      const touched = pointer ? ends.findIndex(([a, b]) => toSegment(pointer, a, b) < TOUCH_PX) : -1, shown = start ? -1 : touched >= 0 ? touched : pending.length - 1;
      pending.forEach((q, j) => { callCount(layer, q.laid, m.call.pending, q.inS, q.name ?? '', `${q.laid.start.x} ${q.laid.start.y}`, j !== shown, q.weapon ?? weapon()); });
      if (start) drawnMarks(layer, start);
      else if (cursor) cursorMarks(layer, cursor);
      // (The vehicles a call that picks several has taken, while the pointer is away too.)
      else pickedRings(layer);
    },
    aim() {
      const from = start ?? (cursor && c.readiness() >= 1 ? cursor : null);
      if (!from) return null;
      const w = weapon(), end = endNow() ?? from, laid = layPattern(w.pattern, from, end, c.approach()), pass = c.forecast(from, end);
      return { laid, outline: outlineOf(w.pattern, laid), target: w.guided ? c.target(from) : null, inS: pass?.impactIn ?? w.toImpact, pass, radius: w.radius, start: from, end };
    },
  };
}
