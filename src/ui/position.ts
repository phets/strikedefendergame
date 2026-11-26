/**
 * The position the player holds, drawn on the ground with no label (docs/HOUSE-RULES.md 0b): a blue disc over its
 * area, its rim a ring whose lit part is the hold left. As enemy vehicles get in, the disc pulses toward red and the
 * ring drains; when it falls, the disc turns red and its rim is gone. Every point follows the terrain, projected. When
 * the position is off the screen, a marker at the screen's edge points to it, in the same blue with its rim's state,
 * and becomes the disc again once it is in view (no words).
 *
 * @module
 */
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
 * chip at the screen's edge here. */
export interface PositionState { x: number; y: number; radius: number; hold: number; inside: number; time: number; isInWorld?: boolean }

/** The position as SVG for this frame. */
export function positionSvg(c: PositionContext, s: PositionState): string {
  const on = (a: number, r: number) => { const x = s.x + Math.sin(a) * r, y = s.y + Math.cos(a) * r; return c.project({ x, y, z: c.heightAt(x, y) }); };
  const ring = (r: number, from: number, to: number) => {
    const n = Math.max(2, Math.round(64 * (to - from)));
    return Array.from({ length: n + 1 }, (_, k) => on(2 * Math.PI * (from + ((to - from) * k) / n), r));
  };
  const path = (pts: { x: number; y: number }[], close: boolean) => `M${pts.map(q => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join('L')}${close ? 'Z' : ''}`;
  const isLost = s.hold <= 0, { w, h } = c.view(), centre = c.project({ x: s.x, y: s.y, z: c.heightAt(s.x, s.y) });
  const isInView = centre.isVisible && centre.x >= 0 && centre.x <= w && centre.y >= 0 && centre.y <= h;
  if (!isInView) return edgeMarker(centre, w, h, s.hold, isLost);
  if (s.isInWorld) return '';
  // Under pressure the disc pulses toward red, faster the more are inside.
  const pulse = s.inside > 0 ? 0.5 + 0.5 * Math.sin(s.time * (3 + s.inside)) : 0;
  const fill = isLost ? 'rgba(200,40,30,0.35)' : `rgba(${Math.round(60 + 160 * pulse * 0.6)},${Math.round(130 - 60 * pulse)},${Math.round(230 - 150 * pulse)},0.22)`;
  let svg = `<path d="${path(ring(s.radius, 0, 1), true)}" fill="${fill}" stroke="rgba(120,180,255,0.35)" stroke-width="1.5"/>`;
  if (!isLost) svg += `<path d="${path(ring(s.radius, 0, s.hold), false)}" fill="none" stroke="rgba(140,200,255,0.95)" stroke-width="5" stroke-linecap="round"/>`;
  // A small flag post at the centre: where it is from far off.
  const base = c.project({ x: s.x, y: s.y, z: c.heightAt(s.x, s.y) });
  if (base.isVisible) svg += `<line x1="${base.x}" y1="${base.y}" x2="${base.x}" y2="${base.y - 26}" stroke="#dfe9f5" stroke-width="2"/><path d="M${base.x},${base.y - 26}L${base.x + 14},${base.y - 21}L${base.x},${base.y - 16}Z" fill="${isLost ? '#c8281e' : '#4a8ad8'}"/>`;
  return svg;
}

/** The marker at the screen's edge for a position out of view: a blue chip with its rim's state, pointing to it. */
function edgeMarker(p: { x: number; y: number; isVisible: boolean }, w: number, h: number, hold: number, isLost: boolean): string {
  // Behind the camera the projection mirrors: the direction is turned round.
  let dx = p.x - w / 2, dy = p.y - h / 2;
  if (!p.isVisible) { dx = -dx; dy = -dy; }
  const m = 34, k = Math.min((w / 2 - m) / Math.max(1e-6, Math.abs(dx)), (h / 2 - m) / Math.max(1e-6, Math.abs(dy)));
  const x = w / 2 + dx * k, y = h / 2 + dy * k, a = Math.atan2(dy, dx), r = 15;
  const tip = `${x + Math.cos(a) * (r + 11)},${y + Math.sin(a) * (r + 11)} ${x + Math.cos(a + 0.5) * r},${y + Math.sin(a + 0.5) * r} ${x + Math.cos(a - 0.5) * r},${y + Math.sin(a - 0.5) * r}`;
  const colour = isLost ? '#c8281e' : '#4a8ad8';
  // The rim's state: an arc round the chip, as long as the hold left.
  const end = -Math.PI / 2 + 2 * Math.PI * Math.max(0, Math.min(0.9999, hold));
  const arc = hold > 0 && !isLost ? `<path d="M${x},${y - r - 4} A${r + 4},${r + 4} 0 ${hold > 0.5 ? 1 : 0} 1 ${x + Math.cos(end) * (r + 4)},${y + Math.sin(end) * (r + 4)}" fill="none" stroke="rgba(140,200,255,0.95)" stroke-width="3"/>` : '';
  return `<g class="pane">${catchBox(x, y, r + 11)}<polygon points="${tip}" fill="${colour}"/><circle cx="${x}" cy="${y}" r="${r}" fill="${colour}" fill-opacity="0.85" stroke="#dfe9f5" stroke-width="1.5"/>`
    + `<line x1="${x - 3}" y1="${y + 7}" x2="${x - 3}" y2="${y - 8}" stroke="#dfe9f5" stroke-width="2"/><path d="M${x - 3},${y - 8}L${x + 6},${y - 5}L${x - 3},${y - 2}Z" fill="#dfe9f5"/>` + arc + '</g>';
}
