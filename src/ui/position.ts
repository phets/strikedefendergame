/**
 * The position the player holds, drawn on the ground with no label (docs/HOUSE-RULES.md 0b): a blue disc over its
 * area, its rim a ring whose lit part is the hold left. As enemy vehicles get in, the disc pulses toward red and the
 * ring drains; when it falls, the disc turns red and its rim is gone. Every point follows the terrain, projected.
 *
 * @module
 */

/** What drawing the position needs of the page. */
export interface PositionContext {
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  heightAt(x: number, y: number): number;
}

/** The position's state for one frame: centre and radius (m), the hold left (0 to 1), the enemy inside, the time (s). */
export interface PositionState { x: number; y: number; radius: number; hold: number; inside: number; time: number }

/** The position as SVG for this frame. */
export function positionSvg(c: PositionContext, s: PositionState): string {
  const on = (a: number, r: number) => { const x = s.x + Math.sin(a) * r, y = s.y + Math.cos(a) * r; return c.project({ x, y, z: c.heightAt(x, y) }); };
  const ring = (r: number, from: number, to: number) => {
    const n = Math.max(2, Math.round(64 * (to - from)));
    return Array.from({ length: n + 1 }, (_, k) => on(2 * Math.PI * (from + ((to - from) * k) / n), r));
  };
  const path = (pts: { x: number; y: number }[], close: boolean) => `M${pts.map(q => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join('L')}${close ? 'Z' : ''}`;
  if (!ring(s.radius, 0, 1).some(p => p.isVisible)) return '';
  const isLost = s.hold <= 0;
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
