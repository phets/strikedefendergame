/**
 * The position the player holds, drawn on the ground with no label (docs/HOUSE-RULES.md 0b), in the look of the style
 * in use (src/ui/marks.ts):
 *
 * - as a disc (the kit): a blue disc over its area, its rim a ring whose lit part is the hold left. As enemy vehicles
 *   get in, the disc pulses toward red and the ring drains; when it falls, the disc turns red and its rim is gone;
 * - as a reticle (the console): a ring with tick marks round it, lit as far as the hold left, a cross-hair at its
 *   centre and a flag tag on a dashed drop line, at every distance, over a faint tint; a quarter of the ring dims as
 *   its share of the hold goes; it pulses toward amber under pressure and turns red when it falls.
 *
 * Every point follows the terrain, projected. When the position is off the screen, a marker at the screen's edge
 * points to it with its rim's state, and becomes the mark again once it is in view (no words).
 *
 * @module
 */
import { edgePoint } from './edgeChip';
import { appearedShare, inkRgba, strokeLine, marksNow, mixRgb, strokeShape, tintRgba, type MarkStyle } from './marks';
import { catchBox } from './pane';
import { LINE_MARGIN, screenLine } from './screenLine';
import { clipToBox, frontArc } from './threat';

/** What drawing the position needs of the page. */
export interface PositionContext {
  /** The screen's size, CSS px. */
  view(): { w: number; h: number };
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  heightAt(x: number, y: number): number;
}

/** The position's state for one frame: centre and radius (m), the hold left (0 to 1), the enemy inside, the time (s),
 * and whether the picture draws it in the world itself (the look: src/render/units/commandPost.ts), leaving only the
 * chip at the screen's edge here (and the reticle, for a style that draws it over the world). */
export interface PositionState { x: number; y: number; radius: number; hold: number; inside: number; time: number; isInWorld?: boolean }

/** A screen point. */
type Px = { x: number; y: number };
/** The points round a reticle's ring. */
const RING_STEPS = 64;
const path = (pts: Px[], close: boolean) => `M${pts.map(q => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join('L')}${close ? 'Z' : ''}`;

/** The position as SVG for this frame. */
export function positionSvg(c: PositionContext, s: PositionState): string {
  const m = marksNow(), p = m.position;
  const on = (a: number, r: number) => { const x = s.x + Math.sin(a) * r, y = s.y + Math.cos(a) * r; return c.project({ x, y, z: c.heightAt(x, y) }); };
  const ring = (r: number, from: number, to: number) => {
    const n = Math.max(2, Math.round(64 * (to - from)));
    return Array.from({ length: n + 1 }, (_, k) => on(2 * Math.PI * (from + ((to - from) * k) / n), r));
  };
  const isLost = s.hold <= 0, { w, h } = c.view(), centre = c.project({ x: s.x, y: s.y, z: c.heightAt(s.x, s.y) });
  const isInView = centre.isVisible && centre.x >= 0 && centre.x <= w && centre.y >= 0 && centre.y <= h;
  if (!isInView) return edgeMarker(m, centre, w, h, s.hold, isLost);
  if (s.isInWorld && !p.overWorld) return '';
  // Under pressure the mark pulses toward its pressed colour, faster the more are inside.
  const pulse = s.inside > 0 ? 0.5 + 0.5 * Math.sin(s.time * (3 + s.inside)) : 0;
  if (p.shape === 'reticle') return reticleSvg(m, c, s, centre, isLost ? p.lost : mixRgb(p.calm, p.pressed, pulse));
  const fill = isLost ? inkRgba(p.lost, 0.35) : inkRgba(mixRgb(p.calm, p.pressed, pulse), p.fill);
  let svg = strokeShape(m, `path d="${path(ring(s.radius, 0, 1), true)}"`, { rgb: p.rim, alpha: p.rimAlpha, width: p.rimWidth, fill });
  if (!isLost) svg += strokeShape(m, `path d="${path(ring(s.radius, 0, s.hold), false)}"`, { rgb: p.arc, alpha: 0.95, width: p.arcWidth, cap: 'round' });
  // A small flag post at the centre: where it is from far off.
  if (centre.isVisible) svg += strokeLine(m, centre, { x: centre.x, y: centre.y - 26 }, { rgb: p.post, width: 2 }) + `<path d="M${centre.x},${centre.y - 26}L${centre.x + 14},${centre.y - 21}L${centre.x},${centre.y - 16}Z" fill="${inkRgba(isLost ? p.lost : p.flag)}"/>`;
  return svg;
}

/** The reticle, drawn at every distance: a faint tint over the position's area, its ring in four quarters (each
 * brighter while its quarter of the hold is left), a dashed ring inside it, tick marks round it (lit with their
 * quarter), a cross-hair at the centre and a flag tag on a dashed drop line, all in `rgb`. How strong each part is (the
 * tint, the ring lit and dim, the dashed ring, the dark under-stroke) is the style's (src/ui/marks.ts position). Its
 * lines are cut to the screen, so seen from close inside it draws nothing far off the screen. */
function reticleSvg(m: MarkStyle, c: PositionContext, s: PositionState, centre: Px, rgb: string): string {
  const p = m.position, isLost = s.hold <= 0, hold = Math.max(0, Math.min(1, s.hold)), a = appearedShare(m, `position ${s.x} ${s.y}`), view = c.view();
  // The metres a pixel covers at the centre, across the view (for the ticks' length on the screen).
  const east = c.project({ x: s.x + 10, y: s.y, z: c.heightAt(s.x, s.y) }), mpp = 10 / Math.max(1, Math.hypot(east.x - centre.x, east.y - centre.y));
  // It closes in as it appears.
  const r = s.radius * (1 + 0.25 * (1 - a));
  const round = (turn: number, far: number) => { const x = s.x + Math.sin(2 * Math.PI * turn) * far, y = s.y + Math.cos(2 * Math.PI * turn) * far; return { x, y, z: c.heightAt(x, y) }; };
  const arc = (far: number, from: number, to: number) => screenLine(Array.from({ length: RING_STEPS * (to - from) + 1 }, (_, k) => round(from + k / RING_STEPS, far)), q => c.project(q), view);
  const edge = Math.max(view.w, view.h) * LINE_MARGIN, area = clipToBox(frontArc(t => c.project(round(t / (2 * Math.PI), r)), RING_STEPS), { x0: -edge, y0: -edge, x1: view.w + edge, y1: view.h + edge });
  let svg = area.length > 2 && p.fill > 0 ? `<path d="${path(area, true)}" fill="${tintRgba(m, rgb, p.fill)}"/>` : '';
  // The ring, a quarter at a time: lit while that quarter of the hold is left (all of it, once fallen, in its red).
  const isLit = (quarter: number) => isLost || hold > quarter / 4, ticks: [string, string] = ['', ''];
  for (let quarter = 0; quarter < 4; quarter++) { const d = arc(r, quarter / 4, (quarter + 1) / 4); if (d) svg += strokeShape(m, `path d="${d}"`, { rgb, alpha: isLit(quarter) ? p.rimAlpha : p.rimDim, width: p.rimWidth, under: p.under }); }
  const inner = arc(r * 0.75, 0, 1);
  if (inner) svg += strokeShape(m, `path d="${inner}"`, { rgb, alpha: p.innerAlpha, width: 1.2, dash: '2 7', under: p.under });
  // The ticks: every ninth long; those on the screen only, lit with their quarter of the ring.
  for (let k = 0; k < p.ticks; k++) {
    const q0 = c.project(round(k / p.ticks, r)), q1 = c.project(round(k / p.ticks, r + (k % 9 === 0 ? 9 : 4) * mpp));
    if (q0.isVisible && q1.isVisible && q0.x > -edge && q0.x < view.w + edge && q0.y > -edge && q0.y < view.h + edge) ticks[isLit(Math.floor((4 * k) / p.ticks)) ? 0 : 1] += `M${q0.x.toFixed(1)},${q0.y.toFixed(1)}L${q1.x.toFixed(1)},${q1.y.toFixed(1)}`;
  }
  if (ticks[0]) svg += strokeShape(m, `path d="${ticks[0]}"`, { rgb, alpha: p.rimAlpha, width: 1.3, under: p.under });
  if (ticks[1]) svg += strokeShape(m, `path d="${ticks[1]}"`, { rgb, alpha: p.rimDim, width: 1.3, under: p.under });
  // The cross-hair, the drop line and the flag tag over it (a fixed size on the screen), with its corner brackets.
  const x = centre.x, y = centre.y, top = y - 58;
  svg += strokeShape(m, `path d="M${x - 6},${y}h12M${x},${y - 4}v8"`, { rgb, width: 2 })
    + strokeLine(m, { x, y: y - 6 }, { x, y: top }, { rgb, width: 1.6, dash: '5 4' })
    + strokeShape(m, `rect x="${x - 22}" y="${top - 32}" width="44" height="32" rx="3"`, { rgb, width: 2.4, fill: inkRgba('0,26,10', 0.62) })
    + strokeShape(m, `path d="M${x - 8},${top - 6}v-21l17,5.5l-17,5.5"`, { rgb, width: 2.4, fill: inkRgba(rgb, 0.7), join: true })
    + strokeShape(m, `path d="M${x - 28},${top - 31}v-6h7M${x + 28},${top - 31}v-6h-7M${x - 28},${top - 1}v6h7M${x + 28},${top - 1}v6h-7"`, { rgb, width: 1.4 });
  return `<g opacity="${a.toFixed(2)}">${svg}</g>`;
}

/** The marker at the screen's edge for a position out of view: a chip with its rim's state, pointing to it. */
function edgeMarker(m: MarkStyle, p: { x: number; y: number; isVisible: boolean }, w: number, h: number, hold: number, isLost: boolean): string {
  // Behind the camera the projection mirrors: the direction is turned round.
  let dx = p.x - w / 2, dy = p.y - h / 2;
  if (!p.isVisible) { dx = -dx; dy = -dy; }
  // (Out of the stopwatch's box: src/ui/edgeChip.ts.)
  const { x, y } = edgePoint(dx, dy, w, h, 34), a = Math.atan2(dy, dx), r = 15;
  const tip = `${x + Math.cos(a) * (r + 11)},${y + Math.sin(a) * (r + 11)} ${x + Math.cos(a + 0.5) * r},${y + Math.sin(a + 0.5) * r} ${x + Math.cos(a - 0.5) * r},${y + Math.sin(a - 0.5) * r}`;
  const colour = inkRgba(isLost ? m.chip.lost : m.chip.ours), pen = inkRgba(m.chip.ink);
  // The rim's state: an arc round the chip, as long as the hold left.
  const end = -Math.PI / 2 + 2 * Math.PI * Math.max(0, Math.min(0.9999, hold));
  const arc = hold > 0 && !isLost ? strokeShape(m, `path d="M${x},${y - r - 4} A${r + 4},${r + 4} 0 ${hold > 0.5 ? 1 : 0} 1 ${x + Math.cos(end) * (r + 4)},${y + Math.sin(end) * (r + 4)}"`, { rgb: m.chip.arc, alpha: 0.95, width: 3 }) : '';
  return `<g class="pane">${catchBox(x, y, r + 11)}<polygon points="${tip}" fill="${colour}"/><circle cx="${x}" cy="${y}" r="${r}" fill="${colour}" fill-opacity="0.85" stroke="${pen}" stroke-width="1.5"/>`
    + `<line x1="${x - 3}" y1="${y + 7}" x2="${x - 3}" y2="${y - 8}" stroke="${pen}" stroke-width="2"/><path d="M${x - 3},${y - 8}L${x + 6},${y - 5}L${x - 3},${y - 2}Z" fill="${pen}"/>` + arc + '</g>';
}
