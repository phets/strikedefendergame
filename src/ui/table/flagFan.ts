/**
 * How the sand table's flags stand (a video game's chapter screen): sites close together fan out so every pennant's
 * name reads. Each flag takes its pennant to the right or the left of its pole, on a pole of one of a few heights: the
 * first way that crosses nothing already standing, as the table's camera sees them (from the front and above, a flag
 * further back stands higher on the screen: FAN.lift of its depth). Nothing may cross a pennant: neither another
 * pennant, nor another flag's pole (HARBOUR's tall pole cut SURF's pennant), nor its own pole through another's.
 *
 * Pure (no three.js): the table's scene places the flags (tableScene.ts).
 *
 * @module
 */

/** The fan's measures, m on the table: a pennant's reach from its pole and its height, how much a picked flag grows
 * (from its foot: tableScene.ts), how much higher on the screen a flag stands for each m further back (the overview
 * camera's tilt), the lowest pole's height and each step up, the steps there are. */
export const FAN = { cloth: 0.265, clothH: 0.1, picked: 1.35, lift: 0.83, pole: 0.2, step: 0.11, levels: 5 } as const;

/** A flag as stood: its pennant to the right (1) or the left (-1), its pole's height step (0 the lowest). */
export interface Stance { side: 1 | -1; level: number }

/** A flag stood, as the camera sees it (x across; y up the screen, its depth's lift added): its pole from its foot to
 * its top, its pennant's span. */
export interface Stood { x: number; foot: number; top: number; x0: number; x1: number; y0: number; y1: number }

/** Flag `s`'s shape as the camera sees it, standing at (x, z) with that stance: as large as it is when picked (any flag
 * may be: SPIT picked hid SURF's pennant), its pennant's foot where it is when not. */
export function shapeOf(x: number, z: number, s: Stance): Stood {
  const foot = -z * FAN.lift, h = FAN.pole + s.level * FAN.step, reach = FAN.cloth * FAN.picked;
  return { x, foot, top: foot + h * FAN.picked, x0: s.side > 0 ? x : x - reach, x1: s.side > 0 ? x + reach : x, y0: foot + (h - FAN.clothH) * FAN.picked - FAN.clothH * (FAN.picked - 1), y1: foot + h * FAN.picked };
}

/** Whether `a` and `o` cross: their pennants overlap, or either's pole runs through the other's pennant. */
export function crosses(a: Stood, o: Stood): boolean {
  const pole = (p: Stood, q: Stood) => p.x > q.x0 && p.x < q.x1 && p.top > q.y0 && p.foot < q.y1;
  return (a.x0 < o.x1 && o.x0 < a.x1 && a.y0 < o.y1 && o.y0 < a.y1) || pole(a, o) || pole(o, a);
}

/** Every stance a flag may take, in the order tried: low poles first, the pennant to the right first. */
const STANCES: readonly Stance[] = Array.from({ length: 2 * FAN.levels }, (_, k) => ({ side: k % 2 ? -1 : 1, level: Math.floor(k / 2) }));

/** The stances of flags at `sites` (each its pole's place, x across the table and z in depth, m): together, so that no
 * two cross (a flag behind another, inside its pennant's span, can only be cleared by turning the front one's pennant):
 * a search over every flag's stance, low poles and right-hand pennants first, a branch dropped as soon as it crosses.
 * A chapter has a handful of flags. Where no way crosses nothing, each flag in turn takes the way that crosses fewest. */
export function fanOut(sites: readonly { x: number; z: number }[]): Stance[] {
  const chosen: Stance[] = [], shapes: Stood[] = [];
  const place = (k: number): boolean => {
    if (k === sites.length) return true;
    const { x, z } = sites[k]!;
    for (const s of STANCES) {
      const a = shapeOf(x, z, s);
      if (shapes.some(o => crosses(a, o))) continue;
      chosen.push(s); shapes.push(a);
      if (place(k + 1)) return true;
      chosen.pop(); shapes.pop();
    }
    return false;
  };
  if (place(0)) return chosen;
  // (None clear: the fewest crossings, flag by flag.)
  const stood: Stood[] = [];
  return sites.map(({ x, z }) => {
    let best = STANCES[0]!, fewest = Infinity;
    for (const s of STANCES) { const n = stood.filter(o => crosses(shapeOf(x, z, s), o)).length; if (n < fewest) { best = s; fewest = n; } }
    stood.push(shapeOf(x, z, best));
    return best;
  });
}
