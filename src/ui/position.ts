/**
 * The position the player holds, drawn on the ground with no label (docs/HOUSE-RULES.md 0b), in the look of the style
 * in use (src/ui/marks.ts):
 *
 * - as a disc (the kit): a blue disc over its area, its rim a ring whose lit part is the hold left. As enemy vehicles
 *   get in, the disc pulses toward red and the ring drains; when it falls, the disc turns red and its rim is gone;
 * - as a reticle (the console): a ring with tick marks round it, lit as far as the hold left, a cross-hair at its
 *   centre and a flag tag on a dashed drop line, with no fill; it pulses toward amber under pressure and turns red when
 *   it falls. Seen from near, where the ring would fill the view, only the tag and four corner ticks round the post.
 *
 * Every point follows the terrain, projected. When the position is off the screen, a marker at the screen's edge
 * points to it with its rim's state, and becomes the mark again once it is in view (no words).
 *
 * @module
 */
import { appear, ink, line, marksNow, mix, stroke, type MarkStyle } from './marks';
import { catchBox } from './pane';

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
  if (p.shape === 'reticle') return reticleSvg(m, c, s, centre, ring, on, isLost ? p.lost : mix(p.calm, p.pressed, pulse), h);
  const fill = isLost ? ink(p.lost, 0.35) : ink(mix(p.calm, p.pressed, pulse), 0.22);
  let svg = stroke(m, `path d="${path(ring(s.radius, 0, 1), true)}"`, { rgb: p.rim, alpha: 0.35, width: p.rimWidth, fill });
  if (!isLost) svg += stroke(m, `path d="${path(ring(s.radius, 0, s.hold), false)}"`, { rgb: p.arc, alpha: 0.95, width: p.arcWidth, cap: 'round' });
  // A small flag post at the centre: where it is from far off.
  if (centre.isVisible) svg += line(m, centre, { x: centre.x, y: centre.y - 26 }, { rgb: p.post, width: 2 }) + `<path d="M${centre.x},${centre.y - 26}L${centre.x + 14},${centre.y - 21}L${centre.x},${centre.y - 16}Z" fill="${ink(isLost ? p.lost : p.flag)}"/>`;
  return svg;
}

/** The reticle: the ring (lit as far as the hold left), a dotted ring inside it, tick marks round it, a cross-hair at
 * the centre and a flag tag on a dashed drop line, all in `rgb`, with no fill (the ground under it stays as it is).
 * Seen from near, where the ring would be wider than the style's share of the view's height `viewH`, only the tag and
 * four corner ticks round the post are drawn (lit by quarters of the hold left). */
function reticleSvg(m: MarkStyle, c: PositionContext, s: PositionState, centre: Px, ring: (r: number, from: number, to: number) => Px[], on: (a: number, r: number) => Px, rgb: string, viewH: number): string {
  const p = m.position, isLost = s.hold <= 0, hold = Math.max(0, Math.min(1, s.hold));
  const whole = ring(s.radius, 0, 1), xs = whole.map(q => q.x), ys = whole.map(q => q.y);
  const isNear = p.maxRing > 0 && Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) > p.maxRing * viewH;
  // (Appearing, and changing between the ring and the post alone, it eases in.)
  const shown = appear(m, `position ${s.x} ${s.y}`), a = appear(m, `position ${s.x} ${s.y} ${isNear}`), x = centre.x, y = centre.y, top = y - 58;
  let svg = '';
  if (isNear) {
    // Four corner ticks round the post, each lit while its quarter of the hold is left.
    const reach = 20 + 10 * (1 - a), arm = 8;
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([u, v], k) => {
      const cx = x + u! * reach, cy = y + v! * reach * 0.6;
      svg += stroke(m, `path d="M${(cx - u! * arm).toFixed(1)},${cy.toFixed(1)}H${cx.toFixed(1)}V${(cy - v! * arm * 0.6).toFixed(1)}"`, { rgb, alpha: isLost || hold > k / 4 ? 1 : 0.35, width: 2.2 });
    });
  } else {
    // The metres a pixel covers at the centre, across the view (for the ticks' length on the screen).
    const east = c.project({ x: s.x + 10, y: s.y, z: c.heightAt(s.x, s.y) }), mpp = 10 / Math.max(1, Math.hypot(east.x - centre.x, east.y - centre.y));
    // It closes in as it appears.
    const r = s.radius * (1 + 0.25 * (1 - a));
    svg += stroke(m, `path d="${path(ring(r, 0, 1), true)}"`, { rgb, alpha: isLost ? 0.9 : 0.4, width: p.rimWidth });
    if (!isLost) svg += stroke(m, `path d="${path(ring(r, 0, hold), false)}"`, { rgb, width: p.rimWidth });
    svg += stroke(m, `path d="${path(ring(r * 0.75, 0, 1), true)}"`, { rgb, alpha: 0.8, width: 1.4, dash: '2 7' });
    // The ticks: every ninth long; lit as far round as the hold left.
    const tick = (k: number) => { const t = (2 * Math.PI * k) / p.ticks, q0 = on(t, r), q1 = on(t, r + (k % 9 === 0 ? 9 : 4) * mpp); return `M${q0.x.toFixed(1)},${q0.y.toFixed(1)}L${q1.x.toFixed(1)},${q1.y.toFixed(1)}`; };
    const ticks = Array.from({ length: p.ticks }, (_, k) => k), lit = ticks.filter(k => k / p.ticks <= hold && !isLost), dim = ticks.filter(k => !lit.includes(k));
    if (lit.length) svg += stroke(m, `path d="${lit.map(tick).join('')}"`, { rgb, width: 1.5 });
    if (dim.length) svg += stroke(m, `path d="${dim.map(tick).join('')}"`, { rgb, alpha: 0.35, width: 1.5 });
  }
  // The cross-hair, the drop line and the flag tag over it (a fixed size on the screen), with its corner brackets.
  svg = `<g opacity="${a.toFixed(2)}">${svg}</g>`;
  svg += stroke(m, `path d="M${x - 6},${y}h12M${x},${y - 4}v8"`, { rgb, width: 2 })
    + line(m, { x, y: y - 6 }, { x, y: top }, { rgb, width: 1.6, dash: '5 4' })
    + stroke(m, `rect x="${x - 22}" y="${top - 32}" width="44" height="32" rx="3"`, { rgb, width: 2.4, fill: ink('0,26,10', 0.62) })
    + stroke(m, `path d="M${x - 8},${top - 6}v-21l17,5.5l-17,5.5"`, { rgb, width: 2.4, fill: ink(rgb, 0.7), join: true })
    + stroke(m, `path d="M${x - 28},${top - 31}v-6h7M${x + 28},${top - 31}v-6h-7M${x - 28},${top - 1}v6h7M${x + 28},${top - 1}v6h-7"`, { rgb, width: 1.4 });
  return `<g opacity="${shown.toFixed(2)}">${svg}</g>`;
}

/** The marker at the screen's edge for a position out of view: a chip with its rim's state, pointing to it. */
function edgeMarker(m: MarkStyle, p: { x: number; y: number; isVisible: boolean }, w: number, h: number, hold: number, isLost: boolean): string {
  // Behind the camera the projection mirrors: the direction is turned round.
  let dx = p.x - w / 2, dy = p.y - h / 2;
  if (!p.isVisible) { dx = -dx; dy = -dy; }
  const edge = 34, k = Math.min((w / 2 - edge) / Math.max(1e-6, Math.abs(dx)), (h / 2 - edge) / Math.max(1e-6, Math.abs(dy)));
  const x = w / 2 + dx * k, y = h / 2 + dy * k, a = Math.atan2(dy, dx), r = 15;
  const tip = `${x + Math.cos(a) * (r + 11)},${y + Math.sin(a) * (r + 11)} ${x + Math.cos(a + 0.5) * r},${y + Math.sin(a + 0.5) * r} ${x + Math.cos(a - 0.5) * r},${y + Math.sin(a - 0.5) * r}`;
  const colour = ink(isLost ? m.chip.lost : m.chip.ours), pen = ink(m.chip.ink);
  // The rim's state: an arc round the chip, as long as the hold left.
  const end = -Math.PI / 2 + 2 * Math.PI * Math.max(0, Math.min(0.9999, hold));
  const arc = hold > 0 && !isLost ? stroke(m, `path d="M${x},${y - r - 4} A${r + 4},${r + 4} 0 ${hold > 0.5 ? 1 : 0} 1 ${x + Math.cos(end) * (r + 4)},${y + Math.sin(end) * (r + 4)}"`, { rgb: m.chip.arc, alpha: 0.95, width: 3 }) : '';
  return `<g class="pane">${catchBox(x, y, r + 11)}<polygon points="${tip}" fill="${colour}"/><circle cx="${x}" cy="${y}" r="${r}" fill="${colour}" fill-opacity="0.85" stroke="${pen}" stroke-width="1.5"/>`
    + `<line x1="${x - 3}" y1="${y + 7}" x2="${x - 3}" y2="${y - 8}" stroke="${pen}" stroke-width="2"/><path d="M${x - 3},${y - 8}L${x + 6},${y - 5}L${x - 3},${y - 2}Z" fill="${pen}"/>` + arc + '</g>';
}
