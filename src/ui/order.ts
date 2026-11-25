/**
 * Ordering the asset, drawn on the ground as a line is drawn (the owner's correction of 2026-11-25): the left press is
 * where the pattern STARTS (its first impact), the drag gives its direction away from the press, and the pattern keeps
 * the weapon's own length (it never stretches to the pointer). The whole pattern shows from the drag's first few
 * pixels, its first impact brighter and an arrowhead at its far end, with the time to impact. A salvo or a point weapon
 * is centred on the press and ignores the drag: a click orders it. A line weapon released without a drag orders
 * nothing and says "drag to set the direction" (a direction is never guessed). Drawing and input only: the rules take
 * the order (src/rules/battle.ts orderStrike).
 *
 * @module
 */
import type { Balance } from '../rules/battle';
import { isDirected, previewOf, reachOf } from '../rules/pattern';

/** What ordering needs of the page. */
export interface OrderContext {
  /** The ground under a screen point (CSS px), or null. */
  groundAt(px: number, py: number): { x: number; y: number; z: number } | null;
  /** A point of the area on the screen (CSS px). */
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  /** The ground's height at a point. */
  heightAt(x: number, y: number): number;
  /** Whether the asset can be ordered now. */
  isReady(): boolean;
  /** Orders the strike from `at` along `heading` (rad, clockwise from north). */
  order(at: { x: number; y: number }, heading: number): void;
}

/** How far the pointer must move, px, before a press is a drag (and a line weapon's direction is set). */
const DRAG_PX = 6;
/** How long the "drag to set the direction" note shows, ms. */
const NOTE_MS = 2500;

/** The press under way: where on the ground and on the screen it began, and where the pointer is now. */
interface Press { at: { x: number; y: number }; sx: number; sy: number; to: { x: number; y: number }; px: number; py: number }

/** Minutes and seconds. */
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Whether a press has moved far enough on the screen to be a drag. */
const isDrag = (p: Press): boolean => Math.hypot(p.px - p.sx, p.py - p.sy) >= DRAG_PX;

/** The drag's heading on the ground (rad, clockwise from north): from the press toward the pointer. */
const headingOf = (p: Press): number => Math.atan2(p.to.x - p.at.x, p.to.y - p.at.y);

/** Listens for orders on `el`; `draw()` returns the overlay's SVG for this frame. */
export function listenOrders(el: HTMLElement, c: OrderContext, b: Balance): { draw(): string } {
  let press: Press | null = null, note: { x: number; y: number; until: number } | null = null;
  const pat = () => b.asset.pattern;
  el.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !c.isReady()) return;
    const g = c.groundAt(e.clientX, e.clientY);
    if (!g) return;
    press = { at: { x: g.x, y: g.y }, sx: e.clientX, sy: e.clientY, to: { x: g.x, y: g.y }, px: e.clientX, py: e.clientY };
    note = null;
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener('pointermove', e => {
    if (!press) return;
    press.px = e.clientX; press.py = e.clientY;
    const g = c.groundAt(e.clientX, e.clientY);
    if (g) press.to = { x: g.x, y: g.y };
  });
  el.addEventListener('pointerup', e => {
    if (e.button !== 0 || !press) return;
    const p = press;
    press = null;
    if (!isDirected(pat())) { c.order(p.at, 0); return; }
    if (!isDrag(p)) { note = { x: p.sx, y: p.sy, until: performance.now() + NOTE_MS }; return; }
    c.order(p.at, headingOf(p));
  });
  window.addEventListener('keydown', e => { if (e.code === 'Escape') press = null; });
  const on = (x: number, y: number) => c.project({ x, y, z: c.heightAt(x, y) });
  /** A label by a screen point, outlined so it reads on any ground. */
  const label = (x: number, y: number, text: string) => `<text x="${x + 16}" y="${y - 16}" fill="#ffd24a" stroke="#000" stroke-width="4" paint-order="stroke" style="font:bold 16px monospace">${text}</text>`;
  return {
    draw() {
      let svg = note && performance.now() < note.until ? label(note.x, note.y, 'DRAG TO SET THE DIRECTION') : '';
      if (!press) return svg;
      const p = pat(), isLine = isDirected(p);
      if (isLine && !isDrag(press)) return svg + `<circle cx="${press.sx}" cy="${press.sy}" r="7" fill="#fff36a" stroke="#000" stroke-width="2"/>`;
      const heading = isLine ? headingOf(press) : 0;
      const pts = previewOf(p, press.at, heading).map(q => on(q.x, q.y)), start = on(press.at.x, press.at.y);
      if (p.shape === 'cluster' || p.shape === 'salvo') {
        svg += `<polygon points="${pts.map(q => `${q.x},${q.y}`).join(' ')}" fill="rgba(255,210,74,.18)" stroke="#ffd24a" stroke-width="2"/>`;
      } else if (pts.length > 1) {
        const end = pts[pts.length - 1]!;
        svg += `<line x1="${start.x}" y1="${start.y}" x2="${end.x}" y2="${end.y}" stroke="#ffd24a" stroke-width="3" stroke-dasharray="8 5"/>`;
        svg += pts.slice(1).map(q => `<circle cx="${q.x}" cy="${q.y}" r="4" fill="#ffd24a" stroke="#000"/>`).join('');
      }
      // The far end's arrowhead: the direction at a glance.
      if (isLine && reachOf(p) > 0) {
        const tip = on(press.at.x + Math.sin(heading) * reachOf(p), press.at.y + Math.cos(heading) * reachOf(p));
        const ang = Math.atan2(tip.y - start.y, tip.x - start.x), w = 0.45, l = 16;
        svg += `<polygon points="${tip.x},${tip.y} ${tip.x - l * Math.cos(ang - w)},${tip.y - l * Math.sin(ang - w)} ${tip.x - l * Math.cos(ang + w)},${tip.y - l * Math.sin(ang + w)}" fill="#ffd24a" stroke="#000"/>`;
      }
      // The first impact (or the centre), brighter.
      svg += `<circle cx="${start.x}" cy="${start.y}" r="7" fill="#fff36a" stroke="#000" stroke-width="2"/>`;
      return svg + label(start.x, start.y, `IMPACT IN ${mmss(b.asset.toImpact)}`);
    },
  };
}
