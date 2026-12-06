/**
 * The pointer and keys of ordering a call (a video game; src/ui/order.ts): with the asset ready, the press pins the
 * pattern's start and the drag turns it about that start toward the pointer (never stretching it); the release orders
 * it; a click with no drag orders it as it was shown (to the right along the screen). A call that picks several
 * vehicles takes one per press, the last ordering them all. A right press, a chorded right press or Escape during the
 * drag cancels it. A press while the asset is not ready is refused (`strike:refused`) and remembered a moment for its
 * mark. What it draws is src/ui/orderView.ts's.
 *
 * @module
 */
import { offset, type XY } from '../rules/pattern';
import type { OrderContext } from './order';
import type { KeyListener } from './keymap';

/** How far the pointer moves from the press before it is a drag, px (less is a click, ordered as previewed). */
const DRAG_PX = 6;
/** How far along the screen the heading of a preview is read, px; and the end given to the rules for it, m (past
 * src/rules/pattern.ts's click, so the rules take its direction). */
const HEADING_PX = 40, AHEAD_M = 10;

/** A screen point. */
type Px = { x: number; y: number };

/** The ordering's state as the marks and the aim read it. */
export interface OrderInput {
  /** The ground under the pointer (kept while the pointer is off the ground), or null once it has left the map. */
  readonly cursor: XY | null;
  /** The press being dragged (the pattern's start), or null. */
  readonly start: XY | null;
  /** A call that picks several vehicles: the presses taken so far, before the last one orders them all. */
  readonly picked: readonly XY[];
  /** The last press refused while not ready: where, and when (the page's clock, ms). */
  readonly refusedFlash: { at: XY; t: number } | null;
  /** The end the call is laid toward now: the pointer once dragged, else the click's (pressed) or the preview's. */
  endNow(): XY | null;
}

/** A call's drag's key: Escape while a call is being drawn (`isDrawing`) cancels it and takes the key. */
export function dragKeys(p: { isDrawing(): boolean; cancel(): void }): KeyListener {
  return {
    down(e) {
      if (e.code !== 'Escape' || !p.isDrawing()) return false;
      p.cancel();
      e.preventDefault();
      return true;
    },
  };
}

/** Listens for the pointer and Escape on `el` (and the window) until `signal` aborts, ordering through `c`. */
export function listenOrderInput(el: HTMLElement, c: OrderContext, signal?: AbortSignal): OrderInput {
  let cursor: XY | null = null, start: XY | null = null;
  let refusedFlash: { at: XY; t: number } | null = null;
  /** The press on the screen, px; whether the pointer has moved off it far enough to be a drag; the end a click orders
   * (to the right along the screen, as previewed when it was pressed). */
  let pressPx: Px | null = null, isDragged = false, clickEnd: XY | null = null;
  const toGround = (e: PointerEvent): XY | null => { const g = c.groundAt(e.clientX, e.clientY); return g ? { x: g.x, y: g.y } : null; };
  let picked: XY[] = [];
  const cancel = () => { start = null; picked = []; };
  /** A point ahead of `p` on the ground, to the right along the screen (the asset's approach where the screen shows no
   * ground there). */
  const screenAhead = (p: XY): XY => {
    const q = c.project({ ...p, z: c.heightAt(p.x, p.y) }), a = q.isVisible ? c.groundAt(q.x, q.y) : null, b = a ? c.groundAt(q.x + HEADING_PX, q.y) : null;
    const heading = a && b && Math.hypot(b.x - a.x, b.y - a.y) > 0 ? Math.atan2(b.x - a.x, b.y - a.y) : c.approach();
    return offset(p, heading, AHEAD_M, 0);
  };
  const endNow = (): XY | null => (start ? (isDragged ? cursor ?? start : clickEnd ?? start) : cursor ? screenAhead(cursor) : null);
  el.addEventListener('pointermove', e => {
    // A right press while the left is held comes as a move (the Pointer Events standard's chorded press: button 2,
    // the right's bit in buttons), never as a press: it cancels the call being drawn as a right press does.
    if (start && e.button === 2 && (e.buttons & 2)) { cancel(); e.preventDefault(); return; }
    cursor = toGround(e) ?? cursor;
    if (start && pressPx && Math.hypot(e.clientX - pressPx.x, e.clientY - pressPx.y) > DRAG_PX) isDragged = true;
  }, { signal });
  el.addEventListener('pointerleave', () => { if (!start) cursor = null; }, { signal });
  // Taken before the camera's own (capture): a right press during the drag cancels it and turns nothing.
  el.addEventListener('pointerdown', e => {
    if (e.button === 2 && start) { cancel(); e.stopImmediatePropagation(); e.preventDefault(); return; }
    if (e.button !== 0) return;
    // (A press while it is not ready is refused: the refusal at the press for a moment, its rearm arc beside it.)
    if (c.readiness() < 1) { const at = toGround(e); if (at) { refusedFlash = { at, t: performance.now() }; window.dispatchEvent(new Event('strike:refused')); } return; }
    start = toGround(e);
    if (start) { cursor = start; pressPx = { x: e.clientX, y: e.clientY }; isDragged = false; clickEnd = screenAhead(start); el.setPointerCapture(e.pointerId); }
  }, { capture: true, signal });
  el.addEventListener('pointerup', e => {
    if (e.button !== 0 || !start) return;
    // The order is the drawing as last shown (its forecast with it), not a point the release may have slipped to.
    const end = endNow() ?? start, n = c.picks?.() ?? 1;
    if (n > 1) {
      // A call that picks several (the VIPER's and the WEASEL's nodes): each press picks one; the last of them, or a
      // press on one already picked, orders them all, the last drag's approach laid from the first.
      const t = c.target(start), isAgain = !!t && picked.some(p => { const q = c.target(p); return !!q && Math.hypot(q.x - t.x, q.y - t.y) < 1; });
      if (t && !isAgain && picked.length + 1 < n) { picked.push(start); start = null; return; }
      const all = isAgain ? picked : [...picked, start], first = all[0]!;
      picked = [];
      c.order(first, { x: first.x + end.x - start.x, y: first.y + end.y - start.y }, all.slice(1));
      start = null;
      return;
    }
    c.order(start, end);
    start = null;
  }, { signal });
  // Escape during the drag cancels it and nothing else: taken in the capture phase and stopped there, so the pause
  // panel's Escape (src/ui/pausePanel.ts, also capture, set up after the orders in src/game/app.ts) never sees it.
  // With no drag it passes on, and Escape opens the panel as usual.
  const keys = dragKeys({ isDrawing: () => !!start || !!picked.length, cancel });
  window.addEventListener('keydown', e => { if (keys.down!(e)) e.stopImmediatePropagation(); }, { capture: true, signal });
  return {
    get cursor() { return cursor; },
    get start() { return start; },
    get picked() { return picked; },
    get refusedFlash() { return refusedFlash; },
    endNow,
  };
}
