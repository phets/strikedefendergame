/**
 * The threat to the player's aircraft, shown in the world with no words (docs/HOUSE-RULES.md 0b): each anti-aircraft
 * vehicle marked where it stands and its reach as a faint ring on the ground (amber a gun, violet a missile), dimmed while the player draws a pass
 * for an aircraft flying above its ceiling; tracer from a gun to the aircraft it is firing at; a missile's trail from
 * its launcher to its aircraft, fading; and smoke trailing an aircraft below half its hit points. All drawn from the
 * rules' own state (src/rules/battle.ts gunsOn and shots), so what is seen is what is happening.
 *
 * @module
 */
import { appear, ink, label, line, marksNow, stroke, type MarkStyle } from './marks';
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
  /** The enemy's groups on the roads (drawn by a style that marks them: src/ui/marks.ts). */
  groups?: EnemyGroup[];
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

/** A group of enemy vehicles on a road, for the style that marks it (src/ui/marks.ts enemy.group): its id, its middle
 * and the way it drives (a unit vector), half its length (m), how many still run, and points along its route ahead of
 * its lead, nearest first. */
export interface EnemyGroup { id: string; at: XY; along: XY; half: number; count: number; ahead: XY[] }

/** The threat as SVG for this frame, in the look of the style in use (src/ui/marks.ts). */
export function threatSvg(c: ThreatContext, s: ThreatState): string {
  const m = marksNow(), e = m.enemy, air = m.air;
  const on = (p: XY, z?: number) => c.project({ x: p.x, y: p.y, z: z ?? c.heightAt(p.x, p.y) + 4 });
  const path = (pts: { x: number; y: number }[]) => `M${pts.map(q => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join('L')}`;
  let svg = '';
  for (const { at, aa } of s.ringsWhileDrawing && s.drawingHeight === null ? [] : s.aa) {
    const ground = (a: number) => { const x = at.x + Math.sin(a) * aa.range, y = at.y + Math.cos(a) * aa.range; return on({ x, y }, c.heightAt(x, y)); };
    const ring = clipToBox(frontArc(ground, RING_STEPS), margined(s.view));
    if (ring.length < 3) continue;
    const isOut = s.drawingHeight !== null && s.drawingHeight > aa.ceiling, colour = aa.kind === 'gun' ? e.gun : e.missile;
    // While a pass is drawn, every ring that can reach that aircraft is plain: filled, its edge solid.
    const isThreat = s.drawingHeight !== null && !isOut;
    svg += stroke(m, `path d="${path(ring)}Z"`, { rgb: colour, alpha: isOut ? 0.2 : isThreat ? 1 : 0.85, width: isThreat ? e.ringThreat : e.ring, dash: isThreat ? undefined : aa.kind === 'gun' ? '2 5' : '10 5', fill: ink(colour, isOut ? 0.02 : isThreat ? e.reachThreat : e.reach), cap: 'butt' });
  }
  if (e.group) for (const g of s.groups ?? []) svg += groupSvg(m, c, g);
  // Each anti-aircraft vehicle marked where it stands, in its ring's colour: which box it is reads close up, where its
  // ring is bigger than the view.
  for (const { at, aa } of s.aa) {
    const q = on(at, c.heightAt(at.x, at.y) + 30);
    if (!q.isVisible) continue;
    svg += `<path d="M${q.x},${q.y - 9}L${q.x + 7},${q.y}L${q.x},${q.y + 9}L${q.x - 7},${q.y}Z" fill="${ink(aa.kind === 'gun' ? e.gun : e.missile)}" stroke="${ink(e.markEdge)}" stroke-width="1.5"/>`;
  }
  // Tracer: a dashed bright line that crawls toward the aircraft with the game time.
  for (const t of s.tracers) {
    const a = on(t.from), b = on(t.to, t.toZ);
    if (a.isVisible || b.isVisible) svg += `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${ink(air.tracer, 0.9)}" stroke-width="2" stroke-dasharray="3 9" stroke-dashoffset="${(-s.time * 120).toFixed(0)}"/>`;
  }
  for (const t of s.missiles) {
    const a = on(t.from), b = on(t.to, t.toZ), fade = Math.max(0, 1 - t.age / TRAIL_S);
    if (a.isVisible || b.isVisible) svg += `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${ink(air.trail, 0.85 * fade)}" stroke-width="${(1 + 2 * fade).toFixed(1)}"/>`;
  }
  for (const sm of s.smoke) {
    const pts = sm.track.map(p => c.project(p)).filter(p => p.isVisible);
    if (pts.length > 1) svg += `<path d="${path(pts)}" fill="none" stroke="${ink(air.smoke, 0.55)}" stroke-width="5" stroke-linecap="round"/>`;
  }
  // The player's missiles: a smoke trail that lingers (each piece fading with its age), a bright head while it flies,
  // and a flash where it hits.
  for (const t of s.outgoing) {
    const pts = t.track.map(p => ({ q: c.project(p), age: p.age })).filter(p => p.q.isVisible);
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1]!, b = pts[k]!, fade = Math.max(0, 1 - b.age / TRAIL_S);
      svg += `<line x1="${a.q.x.toFixed(1)}" y1="${a.q.y.toFixed(1)}" x2="${b.q.x.toFixed(1)}" y2="${b.q.y.toFixed(1)}" stroke="${ink(air.ownTrail, 0.75 * fade)}" stroke-width="${(3 + 5 * (1 - fade)).toFixed(1)}" stroke-linecap="round"/>`;
    }
    if (t.head) {
      const h = c.project(t.head);
      if (h.isVisible) svg += `<circle cx="${h.x.toFixed(1)}" cy="${h.y.toFixed(1)}" r="9" fill="${ink(air.headEdge, 0.35)}"/><circle cx="${h.x.toFixed(1)}" cy="${h.y.toFixed(1)}" r="5" fill="${ink(air.head)}" stroke="${ink(air.headEdge)}" stroke-width="2"/>`;
    }
    if (t.flash && t.flash.age < 0.7) {
      const f = c.project(t.flash), r = 10 + 50 * (t.flash.age / 0.7);
      if (f.isVisible) svg += `<circle cx="${f.x.toFixed(1)}" cy="${f.y.toFixed(1)}" r="${r.toFixed(1)}" fill="${ink(air.flash, 0.9 * (1 - t.flash.age / 0.7))}"/>`;
    }
  }
  // An aircraft out of view: a chip at the screen's edge pointing to it (as the position's), in its own colour.
  for (const pl of s.planes) {
    const q = c.project(pl), { w, h } = s.view;
    if (q.isVisible && q.x >= 0 && q.x <= w && q.y >= 0 && q.y <= h) continue;
    let dx = q.x - w / 2, dy = q.y - h / 2;
    if (!q.isVisible) { dx = -dx; dy = -dy; }
    const edge = 34, k = Math.min((w / 2 - edge) / Math.max(1e-6, Math.abs(dx)), (h / 2 - edge) / Math.max(1e-6, Math.abs(dy)));
    const x = w / 2 + dx * k, y = h / 2 + dy * k, a = Math.atan2(dy, dx), r = 13;
    svg += `<g class="pane">${catchBox(x, y, r + 10)}<polygon points="${x + Math.cos(a) * (r + 10)},${y + Math.sin(a) * (r + 10)} ${x + Math.cos(a + 0.5) * r},${y + Math.sin(a + 0.5) * r} ${x + Math.cos(a - 0.5) * r},${y + Math.sin(a - 0.5) * r}" fill="${ink(m.chip.plane)}"/>`
      + `<circle cx="${x}" cy="${y}" r="${r}" fill="${ink(m.chip.planeDark)}" stroke="${ink(m.chip.plane)}" stroke-width="2"/><path d="M${x},${y - 8}L${x + 7},${y + 6}L${x},${y + 2}L${x - 7},${y + 6}Z" fill="${ink(m.chip.planeInk)}"/></g>`;
  }
  return svg;
}

/** A group's diamond over it (a fixed size on the screen: its half-width and its height over its ellipse, px), and the
 * chevrons on its route (their size and the least space between two, px; how many). */
const GROUP = { half: 20, lift: 14, chevron: 7, spacing: 17, chevrons: 3 } as const;

/** An enemy group: an ellipse on the ground under it with ticks round it, a diamond over it on a dashed drop line with
 * its count inside, and chevrons on its route ahead of its lead, pointing the way it drives. */
function groupSvg(m: MarkStyle, c: ThreatContext, g: EnemyGroup): string {
  const e = m.enemy, ground = (p: XY) => c.project({ x: p.x, y: p.y, z: c.heightAt(p.x, p.y) + 1 }), q = ground(g.at);
  if (!q.isVisible) return '';
  const a = appear(m, `group ${g.id}`), side = { x: g.along.y, y: -g.along.x };
  // The metres a pixel covers at the group (for what keeps its size on the screen).
  const ten = ground({ x: g.at.x + side.x * 10, y: g.at.y + side.y * 10 }), mpp = 10 / Math.max(1, Math.hypot(ten.x - q.x, ten.y - q.y));
  const minor = Math.max(16, 12 * mpp), major = Math.max(g.half + 18, minor * 1.5);
  const round = (t: number, grow: number) => ground({ x: g.at.x + g.along.x * Math.cos(t) * (major + grow) + side.x * Math.sin(t) * (minor + grow), y: g.at.y + g.along.y * Math.cos(t) * (major + grow) + side.y * Math.sin(t) * (minor + grow) });
  const f = (p: { x: number; y: number }) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
  const edge = Array.from({ length: 40 }, (_, k) => round((k / 40) * 2 * Math.PI, 0));
  let svg = stroke(m, `path d="M${edge.map(f).join('L')}Z"`, { rgb: e.rgb, width: 2.2, fill: ink('46,0,0', 0.42) })
    + stroke(m, `path d="${Array.from({ length: 12 }, (_, k) => { const t = (k / 12) * 2 * Math.PI; return `M${f(round(t, 0))}L${f(round(t, (k % 3 === 0 ? 8 : 3.5) * mpp))}`; }).join('')}"`, { rgb: e.rgb, width: 1.4 });
  // The chevrons: on the route's points ahead, no closer than their spacing on the screen.
  let last = ground(g.ahead[0] ?? g.at), drawn = 0;
  for (let k = 1; k + 1 < g.ahead.length && drawn < GROUP.chevrons; k++) {
    const p = g.ahead[k]!, next = g.ahead[k + 1]!, s = ground(p);
    if (!s.isVisible || Math.hypot(s.x - last.x, s.y - last.y) < GROUP.spacing) continue;
    const len = Math.hypot(next.x - p.x, next.y - p.y) || 1, d = { x: (next.x - p.x) / len, y: (next.y - p.y) / len }, r = GROUP.chevron * mpp;
    const arm = (v: number) => ground({ x: p.x - d.x * r + d.y * v * r, y: p.y - d.y * r - d.x * v * r });
    svg += stroke(m, `path d="M${f(arm(1))}L${f(s)}L${f(arm(-1))}"`, { rgb: e.rgb, alpha: 1 - 0.22 * drawn, width: 2.2 });
    last = s; drawn++;
  }
  // The diamond: it drops onto its line as it appears.
  const x = q.x, y = Math.min(q.y, ...edge.map(p => p.y)) - GROUP.lift - 10 * (1 - a), h = GROUP.half;
  svg += line(m, q, { x, y }, { rgb: e.rgb, width: 1.6, dash: '5 4' })
    + stroke(m, `path d="M${x},${y - 2 * h}l${h},${h}l${-h},${h}l${-h},${-h}z"`, { rgb: e.rgb, width: 2.8, fill: ink('46,0,0', 0.72) })
    + label(m, x, y - h + 7, String(g.count), { rgb: e.core, size: 20, anchor: 'middle', under: 0.8 });
  return `<g opacity="${a.toFixed(2)}">${svg}</g>`;
}
