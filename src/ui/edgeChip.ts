/**
 * Where a chip at the screen's edge stands (a video game's HUD): the position's, an aircraft's out of view, the next
 * wave's plate. Toward the thing off the screen from the screen's middle, held `inset` px inside the edge, and slid
 * along that edge out of the box a HUD piece standing over the corner keeps (the stopwatch, src/ui/stopwatch.ts), so
 * no chip sits under it.
 *
 * @module
 */

/** A box on the screen, CSS px. */
interface Box { left: number; top: number; right: number; bottom: number }

/** The box the chips keep out of (none: nothing over the edges). */
let keepOut: Box | null = null;

/** Sets the box the chips keep out of (null: none). */
export function setKeepOut(box: Box | null): void { keepOut = box; }

/** The box the chips keep out of now (null: none): the next wave's sign keeps out of it too
 * (src/ui/waveSign.ts). */
export function keptOut(): Box | null { return keepOut; }

/** The HUD pieces standing on the screen's bottom edge (the unit shelf), by name: a chip over one stands on its top
 * instead, never on its labels (the lead, 2026-12-11: "a label must never be covered"). */
const floors = new Map<string, Box>();

/** Sets the box of HUD piece `name` standing on the screen's bottom edge (null: gone). */
export function setFloor(name: string, box: Box | null): void { if (box) floors.set(name, box); else floors.delete(name); }

/** Chip place `p` (`inset` px inside the edge) lifted onto the top of any of `list` it would stand over. */
function overFloors(p: { x: number; y: number }, inset: number, list: Iterable<Box> = floors.values()): { x: number; y: number } {
  for (const f of list) if (p.x > f.left - inset && p.x < f.right + inset && p.y > f.top - inset) p.y = f.top - inset;
  return p;
}

/** The chip's place for a thing at (dx, dy) from the screen's middle (a `w` × `h` screen), `inset` px inside the edge,
 * out of `box` (by default the one set): slid along its edge to the nearer side of the box that stays on the screen;
 * lifted onto the top of a HUD piece on the bottom edge (setFloor). */
export function edgePoint(dx: number, dy: number, w: number, h: number, inset: number, box: Box | null = keepOut): { x: number; y: number } {
  return overFloors(edgeOf(dx, dy, w, h, inset, box), inset);
}

/** edgePoint's place before the floors. */
function edgeOf(dx: number, dy: number, w: number, h: number, inset: number, box: Box | null): { x: number; y: number } {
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

/** Whether screen point `p` lies under a HUD piece or within `inset` px of one (the stopwatch's box, the shelf): a mark
 * at the screen's edge on the ground keeps out from under them (src/ui/edgeInk.ts). */
export function isUnderHud(p: { x: number; y: number }, inset: number): boolean {
  const k = keepOut;
  if (k && p.x > k.left - inset && p.x < k.right + inset && p.y > k.top - inset && p.y < k.bottom + inset) return true;
  for (const f of floors.values()) if (p.x > f.left - inset && p.x < f.right + inset && p.y > f.top - inset) return true;
  return false;
}
