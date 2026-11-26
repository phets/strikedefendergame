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
import { arcPath, area, hatchDefs, INK, pencil, scaleOf, slip, ticks, warning } from './pencil';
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
  /** The strikes ordered and not yet landed: as laid, where each hit is aimed, and the seconds to impact. */
  pending(): { laid: Laid; aims: XY[]; inS: number }[];
  /** The passes ordered and still in the air, each with what it will cost (the rules' forecast), to draw as a pass being
   * drawn is: while the clock is paused, so several orders queued in one pause can each be read; none otherwise. */
  inFlight(): PassView[];
}

/** A pass as the order draws it: where it comes in and leaves, its heading, the stretches under fire (m along it from
 * where it comes in) with the vehicles that reach them, the hit points it would lose, whether it would be shot down,
 * the seconds to impact, and a guided weapon's launch point. */
export interface PassView { from: XY; to: XY; heading: number;
  /** Its path, a point every PATH_STEP m from where it comes in (straight, then its break's turn). */
  path: XY[]; hot: { from: number; to: number; by: { id: string; at: XY }[] }[]; loss: number; isDown: boolean; impactIn: number; launch?: XY }

/** The spacing of a pass's path points, m. */
export const PATH_STEP = 20;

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
  el.addEventListener('pointerup', e => {
    if (e.button !== 0 || !start) return;
    // The order is the drawing as last shown (its forecast with it), not a point the release may have slipped to.
    c.order(start, cursor ?? toGround(e) ?? start);
    start = null;
  });
  window.addEventListener('keydown', e => { if (e.code === 'Escape') cancel(); });

  const at = (p: XY) => ({ ...p, z: c.heightAt(p.x, p.y) });
  const on = (p: XY) => c.project(at(p));
  /** An open line on the ground through `pts`, as path data: only what is in front of the camera, cut to the screen. */
  const line = (pts: XY[]) => screenLine(pts.map(at), q => c.project(q), c.view());
  const path = (pts: { x: number; y: number }[], close: boolean) => `M${pts.map(q => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join('L')}${close ? 'Z' : ''}`;
  /** The marks' scale this frame (1 at 720 px high: src/ui/pencil.ts). */
  let s = 1;
  /** A screen point as SVG path data's start. */
  const xy = (q: { x: number; y: number }) => `${q.x.toFixed(1)},${q.y.toFixed(1)}`;

  /** The countdown at a point: a chalk arc round it that shortens clockwise from 12 o'clock (its share of the time
   * left, `share`), and the seconds on a paper slip. */
  const countdown = (q: { x: number; y: number }, label: string, share: number, alpha: number) => {
    const r = 15 * s;
    return pencil(arcPath(q.x, q.y, r, share), INK.chalk, 4.5, s, alpha) + slip(q.x + r + 6 * s, q.y - r, label, s);
  };

  /** A guided weapon's target: a cerise ring round the vehicle with four ticks, and its countdown. */
  const targetRing = (p: XY, alpha: number, label: string, share: number) => {
    const q = on(p), r = 16 * s;
    const ring4 = `M${(q.x - r).toFixed(1)},${q.y.toFixed(1)}a${r.toFixed(1)},${r.toFixed(1)} 0 1 0 ${(2 * r).toFixed(1)},0a${r.toFixed(1)},${r.toFixed(1)} 0 1 0 ${(-2 * r).toFixed(1)},0`;
    const tick = [0, 1, 2, 3].map(k => { const a = (k * Math.PI) / 2; return `M${(q.x + Math.cos(a) * (r - 6 * s)).toFixed(1)},${(q.y + Math.sin(a) * (r - 6 * s)).toFixed(1)}L${(q.x + Math.cos(a) * (r + 6 * s)).toFixed(1)},${(q.y + Math.sin(a) * (r + 6 * s)).toFixed(1)}`; }).join('');
    return pencil(ring4 + tick, INK.cerise, 4, s, alpha) + (label ? countdown({ x: q.x + r + 24 * s, y: q.y - r }, label, share, alpha) : '');
  };

  /** A laid pattern on the ground: its area hatched (a yellow and black edge when it would hit our own) or its call
   * line with a start ring and an open arrowhead, its impact marks, its countdown. */
  const pattern = (laid: Laid, aims: XY[], alpha: number, label: string, share: number, isHazard = false) => {
    const p = weapon().pattern, outline = outlineOf(p, laid), dense = densityOf(p, laid);
    let svg = '';
    if (outline) svg += area(path(outline.map(on), true), 'pencil-hatch', s, alpha, isHazard);
    else if (laid.length > 0) {
      const end = offset(laid.start, laid.heading, laid.length, 0), a = on(laid.start), b = on(end), back = on(offset(laid.start, laid.heading, Math.max(0, laid.length - 1), 0));
      const ang = Math.atan2(b.y - back.y, b.x - back.x), barb = 15 * s;
      const head = `M${(b.x - Math.cos(ang - 0.5) * barb).toFixed(1)},${(b.y - Math.sin(ang - 0.5) * barb).toFixed(1)}L${xy(b)}L${(b.x - Math.cos(ang + 0.5) * barb).toFixed(1)},${(b.y - Math.sin(ang + 0.5) * barb).toFixed(1)}`;
      svg += pencil(line([laid.start, end]) + head, isHazard ? INK.hazard : INK.cerise, 5, s, alpha);
      if (a.isVisible) svg += pencil(`M${(a.x - 5 * s).toFixed(1)},${a.y.toFixed(1)}a${(5 * s).toFixed(1)},${(5 * s).toFixed(1)} 0 1 0 ${(10 * s).toFixed(1)},0a${(5 * s).toFixed(1)},${(5 * s).toFixed(1)} 0 1 0 ${(-10 * s).toFixed(1)},0`, INK.cerise, 3, s, alpha);
    }
    // The impacts: small chalk dots, the closer the brighter (the density at a glance).
    const markAlpha = alpha * (0.45 + 0.55 * dense);
    for (const q of aims) { const m = on(q); if (m.isVisible) svg += `<circle cx="${m.x.toFixed(1)}" cy="${m.y.toFixed(1)}" r="${((2.5 + 1.5 * dense) * s).toFixed(1)}" fill="${INK.chalk}" fill-opacity="${markAlpha.toFixed(2)}" stroke="${INK.casing}" stroke-opacity="${(0.8 * alpha).toFixed(2)}" stroke-width="${(1.4 * s).toFixed(1)}"/>`; }
    const at0 = on(laid.start);
    return svg + (at0.isVisible ? countdown(at0, label, share, alpha) : '');
  };

  /** A pass on the ground: a thin dashed chalk line where safe, a thick red stroke under fire, a faint line from each
   * vehicle that reaches it to its stretch, and what it would lose on a slip by its first red stretch (a cross: shot
   * down). */
  const passSvg = (pass: PassView) => {
    let svg = '';
    // A point d m along the pass (its path, every PATH_STEP m), and the points between two distances.
    const along = (d: number) => pass.path[Math.max(0, Math.min(pass.path.length - 1, Math.round(d / PATH_STEP)))]!;
    const span = (a: number, b: number) => pass.path.slice(Math.max(0, Math.round(a / PATH_STEP)), Math.min(pass.path.length, Math.round(b / PATH_STEP) + 1));
    svg += pencil(line(pass.path), INK.chalk, 2, s, 0.7, 10);
    for (const h of pass.hot) {
      const mid = on(along((h.from + h.to) / 2));
      for (const v of h.by) { const q = on(v.at); svg += `<path d="M${xy(q)}L${xy(mid)}" stroke="${INK.red}" stroke-opacity="0.55" stroke-width="${(1.2 * s).toFixed(1)}" stroke-dasharray="3 3"/>`; }
      svg += pencil(line(span(h.from, Math.max(h.to, h.from + 20))), INK.red, 6, s);
    }
    const h = pass.hot[0];
    if (h && pass.loss > 0) { const q = on(along((h.from + h.to) / 2)); svg += slip(q.x + 14 * s, q.y + 16 * s, `${pass.isDown ? '✕ ' : ''}−${Math.round(pass.loss)}`, s, '#a01a10'); }
    return svg;
  };

  return {
    isDrawing: () => !!start,
    draw() {
      s = scaleOf(c.view().h);
      let svg = `<defs>${hatchDefs('pencil-hatch', INK.cerise, s)}</defs>`;
      for (const q of c.inFlight()) svg += passSvg(q);
      for (const q of c.pending()) svg += pattern(q.laid, q.aims, 0.7, mmss(q.inS), q.inS / Math.max(1, weapon().toImpact));
      if (start) {
        // Where each enemy vehicle will be when the hits land: a small red diamond, a faint line back to it now.
        for (const v of c.vehiclesIn(weapon().toImpact)) {
          const a = on(v.now), z = on(v.then);
          if (!z.isVisible) continue;
          const r = 7 * s;
          svg += `<path d="M${xy(a)}L${xy(z)}" stroke="${INK.red}" stroke-opacity="0.3" stroke-width="${(1.2 * s).toFixed(1)}"/>`
            + pencil(`M${z.x.toFixed(1)},${(z.y - r).toFixed(1)}L${(z.x + r).toFixed(1)},${z.y.toFixed(1)}L${z.x.toFixed(1)},${(z.y + r).toFixed(1)}L${(z.x - r).toFixed(1)},${z.y.toFixed(1)}Z`, INK.red, 3, s);
        }
        const end = cursor ?? start, laid = layPattern(weapon().pattern, start, end, c.approach());
        const pass = c.forecast(start, end), hurt = c.friendly(start, end);
        // Our own units under it: a blue ring round each, a warning sign over it, what it would lose on a slip in red
        // ink (a cross: destroyed); the call's edge turns to the hazard's yellow and black.
        for (const f of hurt) {
          const q = on(f.at), r = 16 * s;
          svg += pencil(`M${(q.x - r).toFixed(1)},${q.y.toFixed(1)}a${r.toFixed(1)},${r.toFixed(1)} 0 1 0 ${(2 * r).toFixed(1)},0a${r.toFixed(1)},${r.toFixed(1)} 0 1 0 ${(-2 * r).toFixed(1)},0`, INK.blue, 4, s)
            + warning(q.x, q.y - r - 4 * s, Math.max(22, 26 * s)) + slip(q.x + r + 6 * s, q.y, `${f.isDown ? '✕ ' : ''}−${Math.round(f.loss)}`, s, '#a01a10');
        }
        if (pass) svg += passSvg(pass);
        // A fixed seed for the preview: the cluster's and the salvo's marks stand still while dragging.
        const taken = weapon().guided ? c.target(start) : null;
        // A guided weapon's launch: a chalk diamond where it is let go, a dashed line from there to its target (the
        // aircraft's break away is its pass's own path).
        if (taken && pass?.launch) {
          const l = on(pass.launch), t = on(taken), r = 6 * s;
          svg += pencil(`M${xy(l)}L${xy(t)}`, INK.cerise, 2, s, 0.85, 6)
            + pencil(`M${l.x.toFixed(1)},${(l.y - r).toFixed(1)}L${(l.x + r).toFixed(1)},${l.y.toFixed(1)}L${l.x.toFixed(1)},${(l.y + r).toFixed(1)}L${(l.x - r).toFixed(1)},${l.y.toFixed(1)}Z`, INK.chalk, 3, s);
        }
        const label = mmss(pass?.impactIn ?? weapon().toImpact);
        if (taken) svg += targetRing(taken, 1, label, 1);
        else svg += pattern(laid, aimsOf(weapon().pattern, laid, createRng(7)), 1, label, 1, hurt.length > 0);
        if (laid.isAtMax) svg += pencil(line([offset(laid.start, laid.heading, laid.length, 0), end]), INK.chalk, 1.5, s, 0.5, 4);
        return svg;
      }
      if (!cursor) return svg;
      const ready = c.readiness(), mid = on(cursor);
      // The cursor carries the picked weapon and its rounds: what a click will spend, without looking at the card.
      svg += `<g transform="translate(${(mid.x + 22 * s).toFixed(1)},${(mid.y + 12 * s).toFixed(1)})" style="color:${ready >= 1 ? INK.chalk : '#9a968a'}"><rect x="-3" y="-2" width="56" height="22" rx="3" fill="${INK.casing}" fill-opacity="0.7"/>${glyph(weapon())}<text x="34" y="14" fill="currentColor" style="font:bold 13px Kit, monospace">${c.rounds()}</text></g>`;
      if (ready >= 1) {
        // A guided weapon's cursor snaps to the vehicle a press would take: ringed, with a thin line from the pointer.
        const taken = weapon().guided ? c.target(cursor) : null;
        if (taken) svg += `<path d="M${xy(mid)}L${xy(on(taken))}" stroke="${INK.chalk}" stroke-opacity="0.6" stroke-width="${(1.2 * s).toFixed(1)}" stroke-dasharray="3 3"/>` + targetRing(taken, 0.85, '', 1);
        return svg + ticks(mid.x, mid.y, s);
      }
      // Not ready: dim ticks, a chalk arc filling as it rearms, the seconds left on a slip (a number, never a sentence).
      return svg + ticks(mid.x, mid.y, s, 0.45) + pencil(arcPath(mid.x, mid.y, 17 * s, ready), INK.chalk, 3, s, 0.85)
        + slip(mid.x + 22 * s, mid.y - 18 * s, mmss(c.readyIn()), s);
    },
  };
}
