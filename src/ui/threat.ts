/**
 * The threat to the player's aircraft, shown in the world with no words (docs/HOUSE-RULES.md 0b): each anti-aircraft
 * vehicle marked where it stands and its reach as a faint ring on the ground (amber a gun, violet a missile), dimmed while the player draws a pass
 * for an aircraft flying above its ceiling; tracer from a gun to the aircraft it is firing at; a missile's trail from
 * its launcher to its aircraft, fading; and smoke trailing an aircraft below half its hit points. All drawn from the
 * rules' own state (src/rules/battle.ts gunsOn and shots), so what is seen is what is happening.
 *
 * @module
 */
import { catchBox } from './pane';
import type { AaSpec } from '../rules/air';
import type { XY } from '../rules/pattern';

/** What drawing the threat needs of the page. */
export interface ThreatContext {
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  heightAt(x: number, y: number): number;
}

/** The threat for one frame: each anti-aircraft vehicle (where, its weapon), each gun's line of fire and each missile
 * in flight (from, to, with heights), each aircraft's recent track if it is smoking, and the height of the aircraft
 * the player is drawing a pass for (null when none). */
export interface ThreatState {
  aa: { at: XY; aa: AaSpec }[];
  tracers: { from: XY; to: XY; toZ: number }[];
  missiles: { from: XY; to: XY; toZ: number; age: number }[];
  smoke: { track: { x: number; y: number; z: number }[] }[];
  drawingHeight: number | null;
  /** The picture shows the reach in the world (the look: src/render/units/aaReach.ts): the rings only while a pass is
   * drawn (the exact edge for the decision), else none. */
  ringsWhileDrawing?: boolean;
  time: number;
  /** The aircraft in the air (where, m: z its height above sea level), for the chip at the screen's edge when one is
   * out of view; and the screen's size, px. */
  planes: { x: number; y: number; z: number }[];
  view: { w: number; h: number };
  /** The player's guided missiles in the air: where each is (z its height above sea level) and the vehicle it follows. */
  outgoing: { track: { x: number; y: number; z: number; age: number }[]; head: { x: number; y: number; z: number } | null; flash: { x: number; y: number; z: number; age: number } | null }[];
}

/** How long a missile's trail shows after its hit, s. */
export const TRAIL_S = 2.5;

/** The points round a reach ring. */
const RING_STEPS = 48;
/** How far beyond the screen a ring is still drawn, as a share of the screen's larger side (its cut edge unseen). */
const RING_MARGIN = 0.25;

/** A screen point and whether it lies in front of the camera. */
type Projected = { x: number; y: number; isVisible: boolean };

/** The ring `at(angle)` (angle in rad round it) in `steps` points, only where it lies in front of the camera: where it
 * passes behind, the crossing is found by halving (a point behind the camera projects mirrored, anywhere). */
export function frontArc(at: (angle: number) => Projected, steps: number): { x: number; y: number }[] {
  const angle = (k: number) => (k / steps) * 2 * Math.PI, pts = Array.from({ length: steps }, (_, k) => at(angle(k)));
  const start = pts.findIndex((p, k) => !p.isVisible && pts[(k + 1) % steps]!.isVisible);
  if (start < 0) return pts.every(p => p.isVisible) ? pts : [];
  // From the first point in front after one behind, round to it again.
  const out: { x: number; y: number }[] = [];
  const crossing = (a: number, b: number) => { let lo = a, hi = b; const isFront = at(hi).isVisible; for (let k = 0; k < 12; k++) { const mid = (lo + hi) / 2; if (at(mid).isVisible === isFront) hi = mid; else lo = mid; } return at(hi); };
  for (let j = 0; j < steps; j++) {
    const k = (start + 1 + j) % steps, prev = (k + steps - 1) % steps, p = pts[k]!, q = pts[prev]!;
    const a = angle(prev), b = angle(k) + (k === 0 ? 2 * Math.PI : 0);
    if (p.isVisible && !q.isVisible) out.push(crossing(a, b));
    if (p.isVisible) out.push(p);
    else if (q.isVisible) out.push(crossing(b, a));
  }
  return out;
}

/** The screen of `view` (w × h px) widened by RING_MARGIN of its larger side all round. */
const margined = (view: { w: number; h: number }) => { const m = RING_MARGIN * Math.max(view.w, view.h); return { x0: -m, y0: -m, x1: view.w + m, y1: view.h + m }; };

/** `poly` cut to `box` (Sutherland–Hodgman): seen from close inside a ring its points run to hundreds of thousands of
 * px beside the screen, and the browser drew a dashed edge that long every frame (the Architect: about 2 s of slow
 * frames after the camera's jump to the aircraft under fire). */
export function clipToBox(poly: { x: number; y: number }[], box: { x0: number; y0: number; x1: number; y1: number }): { x: number; y: number }[] {
  const edges: [(p: { x: number; y: number }) => number][] = [[p => p.x - box.x0], [p => box.x1 - p.x], [p => p.y - box.y0], [p => box.y1 - p.y]];
  let out = poly;
  for (const [inside] of edges) {
    const src = out;
    out = [];
    for (let k = 0; k < src.length; k++) {
      const a = src[k]!, b = src[(k + 1) % src.length]!, da = inside(a), db = inside(b);
      if (da >= 0) out.push(a);
      if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }); }
    }
  }
  return out;
}

/** The threat as SVG for this frame. */
export function threatSvg(c: ThreatContext, s: ThreatState): string {
  const on = (p: XY, z?: number) => c.project({ x: p.x, y: p.y, z: z ?? c.heightAt(p.x, p.y) + 4 });
  const path = (pts: { x: number; y: number }[]) => `M${pts.map(q => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join('L')}`;
  let svg = '';
  for (const { at, aa } of s.ringsWhileDrawing && s.drawingHeight === null ? [] : s.aa) {
    const ground = (a: number) => { const x = at.x + Math.sin(a) * aa.range, y = at.y + Math.cos(a) * aa.range; return on({ x, y }, c.heightAt(x, y)); };
    const ring = clipToBox(frontArc(ground, RING_STEPS), margined(s.view));
    if (ring.length < 3) continue;
    const isOut = s.drawingHeight !== null && s.drawingHeight > aa.ceiling, colour = aa.kind === 'gun' ? '255,170,40' : '190,110,255';
    // While a pass is drawn, every ring that can reach that aircraft is plain: filled, its edge solid.
    const isThreat = s.drawingHeight !== null && !isOut;
    svg += `<path d="${path(ring)}Z" fill="rgba(${colour},${isOut ? 0.02 : isThreat ? 0.16 : 0.08})" stroke="rgba(${colour},${isOut ? 0.2 : isThreat ? 1 : 0.85})" stroke-width="${isThreat ? 3.5 : 2.5}" stroke-dasharray="${isThreat ? 'none' : aa.kind === 'gun' ? '2 5' : '10 5'}"/>`;
  }
  // Each anti-aircraft vehicle marked where it stands, in its ring's colour: which box it is reads close up, where its
  // ring is bigger than the view.
  for (const { at, aa } of s.aa) {
    const q = on(at, c.heightAt(at.x, at.y) + 30);
    if (!q.isVisible) continue;
    const colour = aa.kind === 'gun' ? '#ffaa28' : '#be6eff';
    svg += `<path d="M${q.x},${q.y - 9}L${q.x + 7},${q.y}L${q.x},${q.y + 9}L${q.x - 7},${q.y}Z" fill="${colour}" stroke="#000" stroke-width="1.5"/>`;
  }
  // Tracer: a dashed bright line that crawls toward the aircraft with the game time.
  for (const t of s.tracers) {
    const a = on(t.from), b = on(t.to, t.toZ);
    if (a.isVisible || b.isVisible) svg += `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="rgba(255,220,90,0.9)" stroke-width="2" stroke-dasharray="3 9" stroke-dashoffset="${(-s.time * 120).toFixed(0)}"/>`;
  }
  for (const m of s.missiles) {
    const a = on(m.from), b = on(m.to, m.toZ), fade = Math.max(0, 1 - m.age / TRAIL_S);
    if (a.isVisible || b.isVisible) svg += `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="rgba(240,240,240,${(0.85 * fade).toFixed(2)})" stroke-width="${(1 + 2 * fade).toFixed(1)}"/>`;
  }
  for (const sm of s.smoke) {
    const pts = sm.track.map(p => c.project(p)).filter(p => p.isVisible);
    if (pts.length > 1) svg += `<path d="${path(pts)}" fill="none" stroke="rgba(60,60,60,0.55)" stroke-width="5" stroke-linecap="round"/>`;
  }
  // The player's missiles: a smoke trail that lingers (each piece fading with its age), a bright head while it flies,
  // and a flash where it hits.
  for (const m of s.outgoing) {
    const pts = m.track.map(p => ({ q: c.project(p), age: p.age })).filter(p => p.q.isVisible);
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1]!, b = pts[k]!, fade = Math.max(0, 1 - b.age / TRAIL_S);
      svg += `<line x1="${a.q.x.toFixed(1)}" y1="${a.q.y.toFixed(1)}" x2="${b.q.x.toFixed(1)}" y2="${b.q.y.toFixed(1)}" stroke="rgba(225,225,225,${(0.75 * fade).toFixed(2)})" stroke-width="${(3 + 5 * (1 - fade)).toFixed(1)}" stroke-linecap="round"/>`;
    }
    if (m.head) {
      const h = c.project(m.head);
      if (h.isVisible) svg += `<circle cx="${h.x.toFixed(1)}" cy="${h.y.toFixed(1)}" r="9" fill="rgba(255,190,80,0.35)"/><circle cx="${h.x.toFixed(1)}" cy="${h.y.toFixed(1)}" r="5" fill="#fffbe0" stroke="#ffb040" stroke-width="2"/>`;
    }
    if (m.flash && m.flash.age < 0.7) {
      const f = c.project(m.flash), r = 10 + 50 * (m.flash.age / 0.7);
      if (f.isVisible) svg += `<circle cx="${f.x.toFixed(1)}" cy="${f.y.toFixed(1)}" r="${r.toFixed(1)}" fill="rgba(255,240,190,${(0.9 * (1 - m.flash.age / 0.7)).toFixed(2)})"/>`;
    }
  }
  // An aircraft out of view: a chip at the screen's edge pointing to it (as the position's), in its own pale blue.
  for (const pl of s.planes) {
    const q = c.project(pl), { w, h } = s.view;
    if (q.isVisible && q.x >= 0 && q.x <= w && q.y >= 0 && q.y <= h) continue;
    let dx = q.x - w / 2, dy = q.y - h / 2;
    if (!q.isVisible) { dx = -dx; dy = -dy; }
    const m = 34, k = Math.min((w / 2 - m) / Math.max(1e-6, Math.abs(dx)), (h / 2 - m) / Math.max(1e-6, Math.abs(dy)));
    const x = w / 2 + dx * k, y = h / 2 + dy * k, a = Math.atan2(dy, dx), r = 13;
    svg += `<g class="pane">${catchBox(x, y, r + 10)}<polygon points="${x + Math.cos(a) * (r + 10)},${y + Math.sin(a) * (r + 10)} ${x + Math.cos(a + 0.5) * r},${y + Math.sin(a + 0.5) * r} ${x + Math.cos(a - 0.5) * r},${y + Math.sin(a - 0.5) * r}" fill="#9cc8f0"/>`
      + `<circle cx="${x}" cy="${y}" r="${r}" fill="#1c2a38" stroke="#9cc8f0" stroke-width="2"/><path d="M${x},${y - 8}L${x + 7},${y + 6}L${x},${y + 2}L${x - 7},${y + 6}Z" fill="#c9d6e6"/></g>`;
  }
  return svg;
}
