/**
 * Where a chip at the screen's edge stands (a video game's HUD): the position's, an aircraft's out of view, the next
 * wave's plate. Toward the thing off the screen from the screen's middle, held `inset` px inside the edge, and slid
 * along that edge out of the box a HUD piece standing over the corner keeps (the stopwatch, src/ui/stopwatch.ts), so
 * no chip sits under it; a board standing in the scene is pushed out of that box the same way (pushOut).
 *
 * @module
 */

/** A box on the screen, CSS px. */
export interface Box { left: number; top: number; right: number; bottom: number }

/** The box the chips keep out of (none: nothing over the edges). */
let keepOut: Box | null = null;

/** Sets the box the chips keep out of (null: none). */
export function setKeepOut(box: Box | null): void { keepOut = box; }

/** The box the chips keep out of now (null: none): the boards standing in the scene keep out of it too
 * (src/ui/waveEntry.ts). */
export function keptOut(): Box | null { return keepOut; }

/** How far to move a box `b` on the screen (CSS px) to stand `gap` px clear of the box kept out of (by default the one
 * set), inside a `w` × `h` screen: left of it or below it (the kept box stands in the top-right corner), the shorter
 * of the two that stays on the screen, held in from the screen's edges; none if it is clear already. */
export function pushOut(b: Box, gap: number, w: number, h: number, box: Box | null = keepOut): { dx: number; dy: number } {
  if (!box || b.right <= box.left - gap || b.left >= box.right + gap || b.bottom <= box.top - gap || b.top >= box.bottom + gap) return { dx: 0, dy: 0 };
  // Left: as far as clears the box, then down if it would leave the screen's left; below: as far as clears the box, then
  // left if it would leave the screen's right.
  const left = { dx: box.left - gap - b.right, dy: 0 }, below = { dx: Math.min(0, w - gap - b.right), dy: box.bottom + gap - b.top };
  const fits = (m: { dx: number; dy: number }) => b.left + m.dx >= gap && b.bottom + m.dy <= h - gap;
  const options = [left, below].filter(fits);
  const pick = (options.length ? options : [below]).reduce((a, m) => (Math.hypot(m.dx, m.dy) < Math.hypot(a.dx, a.dy) ? m : a));
  return pick;
}

/** The chip's place for a thing at (dx, dy) from the screen's middle (a `w` × `h` screen), `inset` px inside the edge,
 * out of `box` (by default the one set): slid along its edge to the nearer side of the box that stays on the screen. */
export function edgePoint(dx: number, dy: number, w: number, h: number, inset: number, box: Box | null = keepOut): { x: number; y: number } {
  const k = Math.min((w / 2 - inset) / Math.max(1e-6, Math.abs(dx)), (h / 2 - inset) / Math.max(1e-6, Math.abs(dy)));
  let x = w / 2 + dx * k, y = h / 2 + dy * k;
  if (box) {
    const l = box.left - inset, r = box.right + inset, t = box.top - inset, b = box.bottom + inset;
    if (x > l && x < r && y > t && y < b) {
      // On a side edge it slides up or down; on the top or bottom edge, left or right.
      const isSide = x <= inset + 0.5 || x >= w - inset - 0.5;
      if (isSide) y = t >= inset && (y - t <= b - y || b > h - inset) ? t : Math.min(h - inset, b);
      else x = l >= inset && (x - l <= r - x || r > w - inset) ? l : Math.min(w - inset, r);
    }
  }
  return { x, y };
}
