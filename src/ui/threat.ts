/**
 * The threat to the player's aircraft, shown in the world with no words (docs/HOUSE-RULES.md 0b): each anti-aircraft
 * vehicle marked where it stands and its reach as a faint ring on the ground (amber a gun, violet a missile), dimmed while the player draws a pass
 * for an aircraft flying above its ceiling; tracer from a gun to the aircraft it is firing at; a missile's trail from
 * its launcher to its aircraft, fading; and smoke trailing an aircraft below half its hit points. All drawn from the
 * rules' own state (src/rules/state.ts Battle gunsOn and shots), so what is seen is what is happening.
 *
 * @module
 */
import { edgePoint } from './edgeChip';
import { appearedShare, inkRgba, isLowGfx, labelMark, strokeLine, marksNow, strokeShape, tintRgba, type MarkStyle, type Paint } from './marks';
import { catchBox } from './pane';
import type { AaSpec } from '../rules/air';
import type { XY } from '../rules/pattern';

/** What drawing the threat needs of the page. */
interface ThreatContext {
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  heightAt(x: number, y: number): number;
}

/** The threat for one frame: each anti-aircraft vehicle (where, its weapon), each gun's line of fire and each missile
 * in flight (from, to, with heights), each aircraft's recent track if it is smoking, and the height of the aircraft
 * the player is drawing a pass for (null when none). */
interface ThreatState {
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
  /** The columns' chevrons, strips and ghosts, the pass's "!" and the groups' bands and diamonds are drawn in the world
   * (src/ui/columnMarks.ts, src/ui/threatSign.ts, src/ui/groupMarks.ts): none of them here, and no reach rings (the "!"
   * says it). */
  inWorld?: { isDrawing: boolean };
  /** Whether the weapon in hand picks one vehicle (guided, or a point weapon): then a group's stretches under forest,
   * where such a call is refused, are drawn as cover (groupSvg). */
  picks?: boolean;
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
 * and the way it drives there (a unit vector), its road's points from just behind its last vehicle to just ahead of
 * its first, how many still run, and points along its route ahead of its lead, nearest first. */
export interface EnemyGroup { id: string; at: XY; along: XY; path: XY[]; count: number; ahead: XY[];
  /** For each point of `path`, whether it lies under forest (src/rules/cover.ts); none where cover is off. */
  covered?: boolean[] }

/** The threat as SVG for this frame, in the look of the style in use (src/ui/marks.ts). */
export function threatSvg(c: ThreatContext, s: ThreatState): string {
  const m = marksNow(), e = m.enemy, air = m.air;
  const on = (p: XY, z?: number) => c.project({ x: p.x, y: p.y, z: z ?? c.heightAt(p.x, p.y) + 4 });
  const path = (pts: { x: number; y: number }[]) => `M${pts.map(q => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join('L')}`;
  let svg = '';
  for (const { at, aa } of s.inWorld || (s.ringsWhileDrawing && s.drawingHeight === null) ? [] : s.aa) {
    const ground = (a: number) => { const x = at.x + Math.sin(a) * aa.range, y = at.y + Math.cos(a) * aa.range; return on({ x, y }, c.heightAt(x, y)); };
    const ring = clipToBox(frontArc(ground, RING_STEPS), margined(s.view));
    if (ring.length < 3) continue;
    const isOut = s.drawingHeight !== null && s.drawingHeight > aa.ceiling, colour = aa.kind === 'gun' ? e.gun : e.missile;
    // While a pass is drawn, every ring that can reach that aircraft is plain: filled, its edge solid.
    const isThreat = s.drawingHeight !== null && !isOut;
    svg += strokeShape(m, `path d="${path(ring)}Z"`, { rgb: colour, alpha: isOut ? 0.2 : isThreat ? 1 : 0.85, width: isThreat ? e.ringThreat : e.ring, dash: isThreat ? undefined : aa.kind === 'gun' ? '2 5' : '10 5', fill: tintRgba(m, colour, isOut ? 0.02 : isThreat ? e.reachThreat : e.reach), cap: 'butt' });
  }
  // (Where the view has the world's marks, the groups are drawn there: src/ui/groupMarks.ts.)
  if (e.group && !s.inWorld) { const now = performance.now(); for (const g of s.groups ?? []) svg += groupSvg(m, c, g, now, !!s.picks); }
  // Each anti-aircraft vehicle marked where it stands, in its ring's colour: which box it is reads close up, where its
  // ring is bigger than the view.
  for (const { at, aa } of s.aa) {
    const q = on(at, c.heightAt(at.x, at.y) + 30);
    if (!q.isVisible) continue;
    svg += `<path d="M${q.x},${q.y - 9}L${q.x + 7},${q.y}L${q.x},${q.y + 9}L${q.x - 7},${q.y}Z" fill="${inkRgba(aa.kind === 'gun' ? e.gun : e.missile)}" stroke="${inkRgba(e.markEdge)}" stroke-width="1.5"/>`;
  }
  // Tracer: a dashed bright line that crawls toward the aircraft with the game time.
  for (const t of s.tracers) {
    const a = on(t.from), b = on(t.to, t.toZ);
    if (a.isVisible || b.isVisible) svg += `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${inkRgba(air.tracer, 0.9)}" stroke-width="2" stroke-dasharray="3 9" stroke-dashoffset="${(-s.time * 120).toFixed(0)}"/>`;
  }
  for (const t of s.missiles) {
    const a = on(t.from), b = on(t.to, t.toZ), fade = Math.max(0, 1 - t.age / TRAIL_S);
    if (a.isVisible || b.isVisible) svg += `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${inkRgba(air.trail, 0.85 * fade)}" stroke-width="${(1 + 2 * fade).toFixed(1)}"/>`;
  }
  for (const sm of s.smoke) {
    const pts = sm.track.map(p => c.project(p)).filter(p => p.isVisible);
    if (pts.length > 1) svg += `<path d="${path(pts)}" fill="none" stroke="${inkRgba(air.smoke, 0.55)}" stroke-width="5" stroke-linecap="round"/>`;
  }
  // The player's missiles: a smoke trail that lingers (each piece fading with its age), a bright head while it flies,
  // and a flash where it hits.
  for (const t of s.outgoing) {
    const pts = t.track.map(p => ({ q: c.project(p), age: p.age })).filter(p => p.q.isVisible);
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1]!, b = pts[k]!, fade = Math.max(0, 1 - b.age / TRAIL_S);
      svg += `<line x1="${a.q.x.toFixed(1)}" y1="${a.q.y.toFixed(1)}" x2="${b.q.x.toFixed(1)}" y2="${b.q.y.toFixed(1)}" stroke="${inkRgba(air.ownTrail, 0.75 * fade)}" stroke-width="${(3 + 5 * (1 - fade)).toFixed(1)}" stroke-linecap="round"/>`;
    }
    if (t.head) {
      const h = c.project(t.head);
      if (h.isVisible) svg += `<circle cx="${h.x.toFixed(1)}" cy="${h.y.toFixed(1)}" r="9" fill="${inkRgba(air.headEdge, 0.35)}"/><circle cx="${h.x.toFixed(1)}" cy="${h.y.toFixed(1)}" r="5" fill="${inkRgba(air.head)}" stroke="${inkRgba(air.headEdge)}" stroke-width="2"/>`;
    }
    if (t.flash && t.flash.age < 0.7) {
      const f = c.project(t.flash), r = 10 + 50 * (t.flash.age / 0.7);
      if (f.isVisible) svg += `<circle cx="${f.x.toFixed(1)}" cy="${f.y.toFixed(1)}" r="${r.toFixed(1)}" fill="${inkRgba(air.flash, 0.9 * (1 - t.flash.age / 0.7))}"/>`;
    }
  }
  // An aircraft out of view: a chip at the screen's edge pointing to it (as the position's), in its own colour.
  for (const pl of s.planes) {
    const q = c.project(pl), { w, h } = s.view;
    if (q.isVisible && q.x >= 0 && q.x <= w && q.y >= 0 && q.y <= h) continue;
    let dx = q.x - w / 2, dy = q.y - h / 2;
    if (!q.isVisible) { dx = -dx; dy = -dy; }
    const { x, y } = edgePoint(dx, dy, w, h, 34), a = Math.atan2(dy, dx), r = 13;
    svg += `<g class="pane">${catchBox(x, y, r + 10)}<polygon points="${x + Math.cos(a) * (r + 10)},${y + Math.sin(a) * (r + 10)} ${x + Math.cos(a + 0.5) * r},${y + Math.sin(a + 0.5) * r} ${x + Math.cos(a - 0.5) * r},${y + Math.sin(a - 0.5) * r}" fill="${inkRgba(m.chip.plane)}"/>`
      + `<circle cx="${x}" cy="${y}" r="${r}" fill="${inkRgba(m.chip.planeDark)}" stroke="${inkRgba(m.chip.plane)}" stroke-width="2"/><path d="M${x},${y - 8}L${x + 7},${y + 6}L${x},${y + 2}L${x - 7},${y + 6}Z" fill="${inkRgba(m.chip.planeInk)}"/></g>`;
  }
  return svg;
}

/** A group's diamond over it (a fixed size on the screen: its half-width and its height over its band, px), the band's
 * least half-width on the screen, px, and on the ground, m, and the chevrons on its route (their size and the space
 * between two, px; how many at most). */
const GROUP = { half: 20, lift: 14, bandPx: 10, bandM: 14, chevron: 7, spacing: 22, chevrons: 4 } as const;
/** A band's stretch under forest while the weapon in hand picks a vehicle (the owner's c2 in gray, 2026-12-02): its
 * edges dashed (px), and hatched gray, the colour of hidden (green would read as good): the hatch's ink, spacing, px,
 * slant, degrees, and strength. */
const COVER = { dash: '8 6', hatch: '185,185,180', spacing: 8, slant: 35, alpha: 0.8 } as const;

/** A point on the screen, px. */
type Px = { x: number; y: number };

/** A group's band with its stretches under forest drawn as cover: its fill under all of it, its edges solid in the open
 * and dashed under forest, the forest's stretches hatched gray; `left` and `right` its edges' points, one per road point,
 * `edge` its whole outline (left, the head's round end, right back, the tail's), `isHid` whether the road from point k to
 * k + 1 lies under forest. */
function coveredBand(m: MarkStyle, id: string, left: Px[], right: Px[], edge: Px[], isHid: (k: number) => boolean, band: Paint, fill: string): string {
  const f = (p: Px) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`, n = left.length, hatch = `cover-${id.replace(/\W/g, '-')}`;
  let svg = `<defs><pattern id="${hatch}" width="${COVER.spacing}" height="${COVER.spacing}" patternUnits="userSpaceOnUse" patternTransform="rotate(${COVER.slant})">`
    + `<line x1="0" y1="0" x2="0" y2="${COVER.spacing}" stroke="${inkRgba(COVER.hatch, COVER.alpha)}" stroke-width="2.4"/></pattern></defs>`
    + `<path d="M${edge.map(f).join('L')}Z" fill="${fill}" stroke="none"/>`;
  // (The runs of road points between which it is all open, or all under forest.)
  for (let a = 0; a < n - 1;) {
    let b = a + 1;
    while (b < n - 1 && isHid(b) === isHid(a)) b++;
    const l = left.slice(a, b + 1), r = right.slice(a, b + 1), hid = isHid(a);
    if (hid) svg += `<path d="M${[...l, ...[...r].reverse()].map(f).join('L')}Z" fill="url(#${hatch})" stroke="none"/>`;
    for (const side of [l, r]) svg += strokeShape(m, `polyline points="${side.map(f).join(' ')}"`, { ...band, ...(hid ? { dash: COVER.dash } : {}) });
    a = b;
  }
  // (Its two round ends, always solid.)
  for (const end of [edge.slice(n - 1, n + 4), [...edge.slice(2 * n + 2), edge[0]!]]) svg += strokeShape(m, `polyline points="${end.map(f).join(' ')}"`, band);
  return svg;
}

/** An enemy group: a band on the ground along its road from its last vehicle to its first, a diamond over it on a
 * dashed drop line with its count inside (the style's numerals), and chevrons on its route ahead of its lead, marching
 * the way it drives (standing still on low graphics); the stand-in's (the look draws them in the world: groupMarks.ts). `now` the
 * page's clock, ms. */
function groupSvg(m: MarkStyle, c: ThreatContext, g: EnemyGroup, now: number, picks = false): string {
  const e = m.enemy, ground = (p: XY) => c.project({ x: p.x, y: p.y, z: c.heightAt(p.x, p.y) + 1 }), q = ground(g.at);
  if (!q.isVisible || g.path.length < 2) return '';
  const a = appearedShare(m, `group ${g.id}`), f = (p: { x: number; y: number }) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
  // The metres a pixel covers at the group (for what keeps its size on the screen).
  const ten = ground({ x: g.at.x + g.along.y * 10, y: g.at.y - g.along.x * 10 }), mpp = 10 / Math.max(1, Math.hypot(ten.x - q.x, ten.y - q.y));
  // The band: the road's points pushed out to either side, a round end at its head and at its tail.
  const half = Math.max(GROUP.bandM, GROUP.bandPx * mpp), last = g.path.length - 1;
  const way = (k: number) => { const p = g.path[Math.max(0, k - 1)]!, n = g.path[Math.min(last, k + 1)]!, len = Math.hypot(n.x - p.x, n.y - p.y) || 1; return { x: (n.x - p.x) / len, y: (n.y - p.y) / len }; };
  const out = (k: number, turn: number) => { const d = way(k), p = g.path[k]!, cos = Math.cos(turn), sin = Math.sin(turn); return ground({ x: p.x + (d.x * cos + d.y * sin) * half, y: p.y + (d.y * cos - d.x * sin) * half }); };
  const sides = g.path.map((_, k) => k), quarter = Math.PI / 2;
  const edge = [...sides.map(k => out(k, quarter)), out(last, quarter / 2), out(last, 0), out(last, -quarter / 2), ...sides.reverse().map(k => out(k, -quarter)), out(0, -1.5 * quarter), out(0, 2 * quarter), out(0, 1.5 * quarter)];
  const band = { rgb: e.rgb, alpha: e.bandAlpha, width: e.bandWidth, join: true, under: e.bandUnder };
  const isHid = (k: number) => picks && !!g.covered?.[k] && !!g.covered[k + 1];
  let svg = g.path.some((_, k) => isHid(k)) ? coveredBand(m, g.id, g.path.map((_, k) => out(k, quarter)), g.path.map((_, k) => out(k, -quarter)), edge, isHid, band, tintRgba(m, e.rgb, e.bandFill))
    : strokeShape(m, `path d="M${edge.map(f).join('L')}Z"`, { ...band, fill: tintRgba(m, e.rgb, e.bandFill) });
  // The chevrons: along the route ahead on the screen, a spacing apart, each pointing the way the route runs there;
  // they march a spacing in 1 / `march` s, fading in at the lead and out at the far end.
  const route = g.ahead.map(ground).filter(p => p.isVisible), lengths = route.map((p, k) => (k ? Math.hypot(p.x - route[k - 1]!.x, p.y - route[k - 1]!.y) : 0));
  const total = lengths.reduce((s, l) => s + l, 0), n = Math.min(GROUP.chevrons, Math.floor(total / GROUP.spacing));
  const phase = e.march > 0 && !isLowGfx() ? ((now / 1000) * e.march) % 1 : 0.5;
  for (let k = 0; k < n; k++) {
    let s = (k + phase) * GROUP.spacing, j = 1;
    while (j < route.length - 1 && s > lengths[j]!) s -= lengths[j++]!;
    const p0 = route[j - 1]!, p1 = route[j]!, len = lengths[j] || 1, ux = (p1.x - p0.x) / len, uy = (p1.y - p0.y) / len, x = p0.x + ux * s, y = p0.y + uy * s, r = GROUP.chevron;
    svg += strokeShape(m, `path d="M${(x - ux * r - uy * r).toFixed(1)},${(y - uy * r + ux * r).toFixed(1)}L${x.toFixed(1)},${y.toFixed(1)}L${(x - ux * r + uy * r).toFixed(1)},${(y - uy * r - ux * r).toFixed(1)}"`, { rgb: e.rgb, alpha: Math.min(1, (k + phase) * 1.5, n - k - phase), width: 2.2 });
  }
  // The diamond: over the band at the group's middle, dropping onto its line as it appears.
  const x = q.x, y = q.y - half / mpp - GROUP.lift - 10 * (1 - a), h = GROUP.half;
  svg += strokeLine(m, q, { x, y }, { rgb: e.rgb, width: 1.6, dash: '5 4' })
    + strokeShape(m, `path d="M${x.toFixed(1)},${(y - 2 * h).toFixed(1)}l${h},${h}l${-h},${h}l${-h},${-h}z"`, { rgb: e.rgb, width: 2.8, fill: inkRgba('46,0,0', 0.72) })
    + labelMark(m, x, y - h + 8, String(g.count), { rgb: e.core, size: 23, anchor: 'middle', under: 0.8, digits: true });
  return `<g opacity="${a.toFixed(2)}">${svg}</g>`;
}
