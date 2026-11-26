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
 * Drawing and input only: the rules take the order (src/rules/battle.ts orderStrike).
 *
 * @module
 */
import type { WeaponSpec } from '../rules/battle';
import { aimsOf, densityOf, layPattern, offset, outlineOf, type Laid, type XY } from '../rules/pattern';
import { createRng } from '../rules/rng';
import { glyph } from './assets';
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
  /** The picked weapon's rounds left. */
  rounds(): number;
  /** The strikes ordered and not yet landed: as laid, where each hit is aimed, and the seconds to impact. */
  pending(): { laid: Laid; aims: XY[]; inS: number }[];
  /** The combined strike (src/game/chain.ts): holds a drawing instead of ordering it, sends every held one at once,
   * drops them all; whether any is held; and each held one as drawn, with its pass's forecast in the plan. */
  hold(start: XY, end: XY): void;
  release(): void;
  drop(): void;
  isChaining(): boolean;
  held(): { weapon: WeaponSpec; laid: Laid; target: XY | null; label: string; pass: PassView | null }[];
}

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
/** The colours: ready, the pattern being drawn, an ordered pattern waiting, the not-ready ring. */
const GOLD = '255,210,74', DIM = '200,200,200';

/** Seconds as m:ss. */
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

/** Listens for orders on `el`; `draw()` returns the overlay's SVG for this frame. */
export function listenOrders(el: HTMLElement, c: OrderContext, weapon: () => WeaponSpec): { draw(): string; isDrawing(): boolean } {
  let cursor: XY | null = null, start: XY | null = null;
  const toGround = (e: PointerEvent): XY | null => { const g = c.groundAt(e.clientX, e.clientY); return g ? { x: g.x, y: g.y } : null; };
  const cancel = () => { start = null; };
  el.addEventListener('pointermove', e => { cursor = toGround(e) ?? cursor; });
  el.addEventListener('pointerleave', () => { if (!start) cursor = null; });
  // Taken before the camera's own (capture): a right press during the drag cancels it and turns nothing.
  el.addEventListener('pointerdown', e => {
    if (e.button === 2 && start) { cancel(); e.stopImmediatePropagation(); e.preventDefault(); return; }
    if (e.button !== 0 || c.readiness() < 1) return;
    start = toGround(e);
    if (start) { cursor = start; el.setPointerCapture(e.pointerId); }
  }, { capture: true });
  // Shift held: each drawing is held (a combined strike), all sent on Shift's release; a release while drawing waits for
  // the drawing to be done.
  let isShift = false;
  el.addEventListener('pointerup', e => {
    if (e.button !== 0 || !start) return;
    // The order is the drawing as last shown (its forecast with it), not a point the release may have slipped to.
    const end = cursor ?? toGround(e) ?? start;
    if (isShift || e.shiftKey || c.isChaining()) { c.hold(start, end); if (!(isShift || e.shiftKey)) c.release(); }
    else c.order(start, end);
    start = null;
  });
  window.addEventListener('keydown', e => {
    if (e.code === 'Escape') { cancel(); c.drop(); }
    if (e.key === 'Shift') isShift = true;
  });
  window.addEventListener('keyup', e => {
    if (e.key !== 'Shift') return;
    isShift = false;
    if (!start && c.isChaining()) c.release();
  });
  window.addEventListener('blur', () => { isShift = false; });

  const at = (p: XY) => ({ ...p, z: c.heightAt(p.x, p.y) });
  const on = (p: XY) => c.project(at(p));
  /** An open line on the ground through `pts`, as path data: only what is in front of the camera, cut to the screen. */
  const line = (pts: XY[]) => screenLine(pts.map(at), q => c.project(q), c.view());
  /** A ring of `rPx` screen pixels on the ground round `p`, as screen points (following the terrain). */
  const ring = (p: XY, rPx: number, from = 0, to = 1) => {
    const r = rPx * c.metresPerPx(at(p)), n = 32;
    return Array.from({ length: Math.round(n * (to - from)) + 1 }, (_, k) => { const a = 2 * Math.PI * (from + k / n); return on({ x: p.x + Math.sin(a) * r, y: p.y + Math.cos(a) * r }); });
  };
  const path = (pts: { x: number; y: number }[], close: boolean) => `M${pts.map(q => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join('L')}${close ? 'Z' : ''}`;
  const small = (p: { x: number; y: number }, text: string, alpha: number) => `<text x="${p.x + 12}" y="${p.y - 10}" fill="rgba(${GOLD},${alpha})" stroke="rgba(0,0,0,${alpha})" stroke-width="3" paint-order="stroke" style="font:bold 13px monospace">${text}</text>`;

  /** A guided weapon's target: a ring round the vehicle with four ticks, and its number (the time to impact). */
  const targetRing = (p: XY, alpha: number, label: string) => {
    const q = on(p), r = 16;
    return `<circle cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="${r}" fill="none" stroke="rgba(${GOLD},${alpha})" stroke-width="2.5"/>`
      + [0, 1, 2, 3].map(k => { const a = (k * Math.PI) / 2; return `<line x1="${(q.x + Math.cos(a) * (r - 6)).toFixed(1)}" y1="${(q.y + Math.sin(a) * (r - 6)).toFixed(1)}" x2="${(q.x + Math.cos(a) * (r + 6)).toFixed(1)}" y2="${(q.y + Math.sin(a) * (r + 6)).toFixed(1)}" stroke="rgba(${GOLD},${alpha})" stroke-width="2"/>`; }).join('')
      + (label ? small(q, label, alpha) : '');
  };

  /** A laid pattern on the ground: its outline or its line, its impact marks, its number. */
  const pattern = (laid: Laid, aims: XY[], alpha: number, label: string, w: WeaponSpec = weapon()) => {
    const p = w.pattern, outline = outlineOf(p, laid), dense = densityOf(p, laid);
    let svg = '';
    if (outline) svg += `<path d="${path(outline.map(on), true)}" fill="rgba(${GOLD},${0.08 + 0.22 * dense * alpha})" stroke="rgba(${GOLD},${alpha})" stroke-width="2"/>`;
    else if (laid.length > 0) svg += `<path d="${line([laid.start, offset(laid.start, laid.heading, laid.length, 0)])}" fill="none" stroke="rgba(${GOLD},${0.5 * alpha})" stroke-width="2"/>`;
    // Closer marks brighter: the density at a glance.
    const markAlpha = alpha * (0.35 + 0.65 * dense);
    for (const q of aims) { const s = on(q); if (s.isVisible) svg += `<circle cx="${s.x.toFixed(1)}" cy="${s.y.toFixed(1)}" r="${3 + 2 * dense}" fill="rgba(${GOLD},${markAlpha})" stroke="rgba(0,0,0,${alpha * 0.8})"/>`; }
    return svg + small(on(laid.start), label, alpha);
  };

  /** A pass on the ground: thin and cool where safe, thick and red under fire, a line from each vehicle that reaches it
   * to its stretch, and the hit points it would lose on a dark plate by its first red stretch (a cross: shot down). */
  const passSvg = (pass: PassView) => {
    let svg = '';
    // A point d m along the pass (its path, every PATH_STEP m), and the points between two distances.
    const along = (d: number) => pass.path[Math.max(0, Math.min(pass.path.length - 1, Math.round(d / PATH_STEP)))]!;
    const span = (a: number, b: number) => pass.path.slice(Math.max(0, Math.round(a / PATH_STEP)), Math.min(pass.path.length, Math.round(b / PATH_STEP) + 1));
    svg += `<path d="${line(pass.path)}" fill="none" stroke="rgba(150,205,255,0.8)" stroke-width="1.5" stroke-dasharray="10 6"/>`;
    for (const h of pass.hot) {
      const mid = on(along((h.from + h.to) / 2));
      for (const v of h.by) { const q = on(v.at); svg += `<line x1="${q.x.toFixed(1)}" y1="${q.y.toFixed(1)}" x2="${mid.x.toFixed(1)}" y2="${mid.y.toFixed(1)}" stroke="rgba(240,70,50,0.55)" stroke-width="1" stroke-dasharray="3 3"/>`; }
      svg += `<path d="${line(span(h.from, Math.max(h.to, h.from + 20)))}" fill="none" stroke="rgba(240,45,35,0.95)" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
    const h = pass.hot[0];
    if (h && pass.loss > 0) {
      const q = on(along((h.from + h.to) / 2)), text = `${pass.isDown ? '✕ ' : ''}−${Math.round(pass.loss)}`, w = 10 + 9.5 * text.length;
      svg += `<rect x="${(q.x + 14).toFixed(1)}" y="${(q.y + 8).toFixed(1)}" width="${w}" height="22" rx="3" fill="rgba(10,12,16,0.85)" stroke="rgba(240,60,45,0.9)"/><text x="${(q.x + 19).toFixed(1)}" y="${(q.y + 24).toFixed(1)}" fill="#ff6a55" style="font:bold 15px monospace">${text}</text>`;
    }
    return svg;
  };

  return {
    isDrawing: () => !!start,
    draw() {
      let svg = '';
      for (const q of c.pending()) svg += pattern(q.laid, q.aims, 0.45, mmss(q.inS));
      // The combined strike's held drawings: each with its own pass, its plate and its pattern, at full strength (not
      // yet sent), numbered by the card they belong to.
      for (const h of c.held()) {
        if (h.pass) svg += passSvg(h.pass);
        svg += h.target ? targetRing(h.target, 0.9, h.label) : pattern(h.laid, aimsOf(h.weapon.pattern, h.laid, createRng(7)), 0.9, h.label, h.weapon);
      }
      if (start) {
        for (const v of c.vehiclesIn(weapon().toImpact)) {
          const a = on(v.now), z = on(v.then);
          if (!z.isVisible) continue;
          svg += `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${z.x.toFixed(1)}" y2="${z.y.toFixed(1)}" stroke="rgba(240,80,60,0.25)" stroke-width="1"/>`
            + `<circle cx="${z.x.toFixed(1)}" cy="${z.y.toFixed(1)}" r="6" fill="none" stroke="rgba(245,85,60,0.95)" stroke-width="2"/>`;
        }
        const end = cursor ?? start, laid = layPattern(weapon().pattern, start, end, c.approach());
        const pass = c.forecast(start, end);
        if (pass) svg += passSvg(pass);
        // A fixed seed for the preview: the cluster's and the salvo's marks stand still while dragging.
        const taken = weapon().guided ? c.target(start) : null;
        // A guided weapon's launch: a mark where it is let go, a line from there to its target (the aircraft's break away
        // is its pass's own path).
        if (taken && pass?.launch) {
          const l = on(pass.launch), t = on(taken);
          svg += `<line x1="${l.x.toFixed(1)}" y1="${l.y.toFixed(1)}" x2="${t.x.toFixed(1)}" y2="${t.y.toFixed(1)}" stroke="rgba(${GOLD},0.85)" stroke-width="1.5" stroke-dasharray="6 4"/>`
            + `<rect x="${(l.x - 6).toFixed(1)}" y="${(l.y - 6).toFixed(1)}" width="12" height="12" transform="rotate(45 ${l.x.toFixed(1)} ${l.y.toFixed(1)})" fill="#fffbe0" stroke="#000"/>`;
        }
        if (taken) svg += targetRing(taken, 1, mmss(pass?.impactIn ?? weapon().toImpact));
        else svg += pattern(laid, aimsOf(weapon().pattern, laid, createRng(7)), 1, mmss(pass?.impactIn ?? weapon().toImpact));
        if (laid.isAtMax) svg += `<path d="${line([offset(laid.start, laid.heading, laid.length, 0), end])}" fill="none" stroke="rgba(${GOLD},0.35)" stroke-width="1" stroke-dasharray="3 4"/>`;
        svg += `<path d="${path(ring(start, RING_PX), true)}" fill="none" stroke="rgba(${GOLD},1)" stroke-width="2.5"/>`;
        return svg;
      }
      if (!cursor) return svg;
      const ready = c.readiness();
      // The cursor carries the picked weapon and its rounds: what a click will spend, without looking at the card.
      { const q = on(cursor); svg += `<g transform="translate(${(q.x + 18).toFixed(1)},${(q.y + 10).toFixed(1)})" style="color:${ready >= 1 ? '#ffd24a' : '#bbbbbb'}"><rect x="-3" y="-2" width="56" height="22" rx="3" fill="rgba(10,12,16,0.7)"/>${glyph(weapon())}<text x="34" y="14" fill="currentColor" style="font:bold 13px monospace">${c.rounds()}</text></g>`; }
      if (ready >= 1) {
        // A guided weapon's cursor snaps to the vehicle a press would take: rung, with a thin line from the pointer.
        const taken = weapon().guided ? c.target(cursor) : null;
        if (taken) { const a = on(cursor), b = on(taken); svg += `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="rgba(${GOLD},0.6)" stroke-width="1" stroke-dasharray="3 3"/>` + targetRing(taken, 0.85, ''); }
        return svg + `<path d="${path(ring(cursor, RING_PX), true)}" fill="rgba(${GOLD},0.15)" stroke="rgba(${GOLD},1)" stroke-width="2.5"/>`;
      }
      // Not ready: hollow and dim, a thin arc filling as it rearms.
      // The seconds left, small, by the ring: the asset's state where the eye is (a number, never a sentence).
      const mid = on(cursor);
      return svg + `<path d="${path(ring(cursor, RING_PX), true)}" fill="none" stroke="rgba(${DIM},0.4)" stroke-width="1.5"/>`
        + `<path d="${path(ring(cursor, RING_PX + 4, 0, ready), false)}" fill="none" stroke="rgba(${DIM},0.85)" stroke-width="2"/>`
        // (No number when there is nothing to wait for: an aircraft already in a combined strike being built.)
        + (c.readyIn() > 0 ? `<text x="${mid.x + 20}" y="${mid.y + 5}" fill="rgba(${DIM},0.85)" stroke="rgba(0,0,0,0.6)" stroke-width="3" paint-order="stroke" style="font:bold 13px monospace">${mmss(c.readyIn())}</text>` : '');
    },
  };
}
