/**
 * The call being drawn, as the world's marks read it (a video game; src/ui/columnMarks.ts, src/ui/threatSign.ts):
 * whether a point is under it as the rules would hit it, and the threat to its pass by kind of shooter.
 *
 * @module
 */
import { typeOf, type Balance, type Battle } from '../rules/battle';
import { offset, type XY } from '../rules/pattern';
import type { Aim } from '../ui/order';
import type { ColumnAim } from '../ui/columnMarks';
import type { SignThreat } from '../ui/threatSign';

/** Whether `p` is inside the polygon `poly` (even-odd). */
export function isInside(poly: readonly XY[], p: XY): boolean {
  let isIn = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!, b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) isIn = !isIn;
  }
  return isIn;
}

/** How far `p` is from the segment a to b. */
const toSegment = (p: XY, a: XY, b: XY) => {
  const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
};

/** The call as the columns' marks read it: a guided weapon's hit round its vehicle, a pattern's area by its outline,
 * else its line widened by a hit's reach. */
export function columnAimOf(aim: Aim): ColumnAim {
  const end = offset(aim.laid.start, aim.laid.heading, aim.laid.length, 0), centre = { x: (aim.laid.start.x + end.x) / 2, y: (aim.laid.start.y + end.y) / 2 };
  const inside = aim.target ? (p: XY) => Math.hypot(p.x - aim.target!.x, p.y - aim.target!.y) <= aim.radius
    : aim.outline ? (p: XY) => isInside(aim.outline!, p) : (p: XY) => toSegment(p, aim.laid.start, end) <= aim.radius;
  return { inside, centre: aim.target ?? centre, length: aim.laid.length, inS: aim.inS };
}

/** The threat to the call's pass: the loss by kind of shooter (the rules' forecast, `lossBy`; where a forecast has none,
 * its shooters counted by kind), and whether the aircraft would be lost; null when it would lose nothing. */
export function signThreatOf(aim: Aim, s: Battle, b: Balance): SignThreat | null {
  const pass = aim.pass;
  if (!pass || pass.loss <= 0) return null;
  if (pass.lossBy && pass.lossBy.gun + pass.lossBy.missile > 0) return { centre: columnAimOf(aim).centre, guns: pass.lossBy.gun, missiles: pass.lossBy.missile, isLost: pass.isDown };
  const ids = new Set(pass.hot.flatMap(h => h.by.map(v => v.id)));
  let guns = 0, missiles = 0;
  for (const id of ids) { const v = s.vehicles.find(w => w.id === id), aa = v ? typeOf(b, v).aa : undefined; if (aa?.kind === 'gun') guns++; else if (aa) missiles++; }
  if (guns + missiles === 0) guns = 1;
  return { centre: columnAimOf(aim).centre, guns, missiles, isLost: pass.isDown };
}

/** The watch's box on the screen from its parts' points (px), padded by `pad`; null when it is not shown. */
export function watchBox(parts: Record<string, XY> | null, pad = 40): { x0: number; y0: number; x1: number; y1: number } | null {
  const pts = parts ? Object.values(parts) : [];
  if (!pts.length) return null;
  return { x0: Math.min(...pts.map(p => p.x)) - pad, y0: Math.min(...pts.map(p => p.y)) - pad, x1: Math.max(...pts.map(p => p.x)) + pad, y1: Math.max(...pts.map(p => p.y)) + pad };
}
