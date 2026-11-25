/**
 * Ordering the asset (step A): a left press on the ground puts the line's centre there, a drag turns it, the release
 * orders it. While dragging, the overlay shows the line, where each bomb is aimed and the time to impact. Drawing and
 * input only: the rules take the order (src/rules/battle.ts orderStrike).
 *
 * @module
 */
import type { Balance } from '../rules/battle';
import { isDirected, previewOf } from '../rules/pattern';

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
  /** Orders the strike on the line through `at` along `heading` (rad, clockwise from north). */
  order(at: { x: number; y: number }, heading: number): void;
}

/** The drag under way: where it began and where the pointer is, on the ground. */
type Drag = { at: { x: number; y: number }; to: { x: number; y: number } } | null;

/** The heading of a drag (rad, clockwise from north); 0 for a drag too short to say. */
const headingOf = (d: NonNullable<Drag>): number => (Math.hypot(d.to.x - d.at.x, d.to.y - d.at.y) > 5 ? Math.atan2(d.to.x - d.at.x, d.to.y - d.at.y) : 0);

/** Minutes and seconds. */
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Listens for orders on `el`; `draw()` returns the overlay's SVG for this frame. */
export function listenOrders(el: HTMLElement, c: OrderContext, b: Balance): { draw(): string } {
  let drag: Drag = null;
  el.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !c.isReady()) return;
    const g = c.groundAt(e.clientX, e.clientY);
    if (!g) return;
    drag = { at: { x: g.x, y: g.y }, to: { x: g.x, y: g.y } };
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener('pointermove', e => { if (drag) { const g = c.groundAt(e.clientX, e.clientY); if (g) drag.to = { x: g.x, y: g.y }; } });
  el.addEventListener('pointerup', e => {
    if (e.button !== 0 || !drag) return;
    c.order(drag.at, headingOf(drag));
    drag = null;
  });
  window.addEventListener('keydown', e => { if (e.code === 'Escape') drag = null; });
  const on = (x: number, y: number) => c.project({ x, y, z: c.heightAt(x, y) });
  return {
    draw() {
      if (!drag) return '';
      const pat = b.asset.pattern, heading = isDirected(pat) ? headingOf(drag) : 0;
      const pts = previewOf(pat, drag.at, heading).map(p => on(p.x, p.y)).filter(p => p.isVisible), mid = on(drag.at.x, drag.at.y);
      const isOutline = pat.shape === 'cluster' || pat.shape === 'salvo';
      const shape = isOutline
        ? `<polygon points="${pts.map(p => `${p.x},${p.y}`).join(' ')}" fill="rgba(255,210,74,.15)" stroke="#ffd24a" stroke-width="2"/>`
        : (pts.length > 1 ? `<line x1="${pts[0]!.x}" y1="${pts[0]!.y}" x2="${pts[pts.length - 1]!.x}" y2="${pts[pts.length - 1]!.y}" stroke="#ffd24a" stroke-width="3" stroke-dasharray="8 5"/>` : '')
          + pts.map(p => `<circle cx="${p.x}" cy="${p.y}" r="4" fill="#ffd24a" stroke="#000"/>`).join('');
      return shape
        + `<text x="${mid.x + 14}" y="${mid.y - 14}" fill="#ffd24a" stroke="#000" stroke-width="3" paint-order="stroke" style="font:bold 14px monospace">IMPACT IN ${mmss(b.asset.toImpact)}</text>`;
    },
  };
}
