/**
 * The moving front's marks besides its zones (in the strike video game; the zones round every unit are
 * src/ui/frontZones.ts): the white cloth over each vehicle that gave up, cut off (src/rules/front.ts
 * FrontState.gaveUp). They draw the rules' state; they decide nothing (docs/HOUSE-RULES.md 1).
 *
 * @module
 */
import type { MarkLayer } from '../render/marks/markLayer';

/** The white cloth's mast and cloth, px, the cloth's sag, its time to open, s, and its inks (as the drop's pennant,
 * dropMarks.ts: a dark mast, the cloth with a dark edge). */
const CLOTH = { mast: 24, wide: 15, high: 10, sag: 2, open: 0.35, white: '246,246,240', edge: '20,26,34', lift: 3 } as const;

/** A white cloth over each enemy vehicle that gave up (the lead's U3: "a group that gives up shows a white cloth";
 * src/rules/front.ts FrontState.gaveUp: where it stood and when): a dark mast standing over its wreck, a white cloth
 * flying from its top, opening as it gives up. */
export function mountWhiteCloths(layer: MarkLayer, gaveUp: readonly { x: number; y: number; t: number }[], heightAt: (x: number, y: number) => number, time: number): void {
  for (const g of gaveUp) {
    const k = Math.min(1, Math.max(0, (time - g.t) / CLOTH.open));
    if (k <= 0) continue;
    const anchor = layer.anchorAt({ x: g.x, y: g.y, z: heightAt(g.x, g.y) + CLOTH.lift });
    if (anchor < 0) continue;
    const top = { x: 0, y: -CLOTH.mast }, w = CLOTH.wide * k, foot = { x: 0, y: -CLOTH.mast + CLOTH.high };
    const tip = { x: w, y: -CLOTH.mast + CLOTH.sag }, tipFoot = { x: w, y: -CLOTH.mast + CLOTH.high + CLOTH.sag };
    const keep = { keep: true } as const;
    layer.screen.segment({ x: 0, y: 0 }, top, { rgb: CLOTH.edge, width: 2.5, ...keep }, anchor);
    layer.screen.polygon([top, tip, tipFoot, foot], { rgb: CLOTH.white, ...keep }, anchor);
    layer.screen.polyline([top, tip, tipFoot, foot], { rgb: CLOTH.edge, width: 1.2, ...keep }, anchor);
  }
}
