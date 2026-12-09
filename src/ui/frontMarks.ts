/**
 * The moving front's marks (in the strike video game; the owner's look for U2: "2, with 3's colours on the chevrons
 * only"), drawn on the ground in the 3D world (src/render/marks), from the rules' own view of the front
 * (src/rules/front.ts frontViewOf):
 *
 * - **The held ground:** our side of the front, from our edge to our line stretch by stretch, tinted in the style's
 *   colour for ours (the position's, src/ui/marks.ts), our line drawn along its edge.
 * - **Each stretch's flow** (the owner: "the flow, not intentions"), on its middle out in the gap between the two
 *   lines (clear of our line, which wears the style's green too): green chevrons pointing
 *   at the enemy where the line goes forward now, amber bars along it where it stands, red chevrons pointing back
 *   where it is pushed back now. Drawn whole, in a dark outline, so a stretch under forest reads as well as
 *   one in the open.
 *
 * No starting line and no flag. They draw the rules' state; they decide nothing (docs/HOUSE-RULES.md 1).
 *
 * @module
 */
import type { XY } from '../rules/pattern';
import type { MarkLayer, Pt } from '../render/marks/markLayer';
import type { MarkStyle } from './marks';
import { PHOSPHOR } from './styles/console';

/** The front as the marks read it (src/rules/front.ts frontViewOf). */
interface FrontLook { held: readonly XY[]; stretches: readonly { a: XY; b: XY; mid: XY; ahead: XY; flow: 1 | 0 | -1 }[] }

/** A stretch's flow mark: chevrons pointing forward (toward the enemy) or back, or bars along the line; its colour. */
export interface FlowMark { kind: 'chevrons' | 'bars'; toward: 1 | 0 | -1; rgb: string }

/** Which mark a stretch flowing `flow` (1 forward, 0 standing, -1 back) wears. */
export function flowMarkOf(flow: 1 | 0 | -1): FlowMark {
  if (flow > 0) return { kind: 'chevrons', toward: 1, rgb: PHOSPHOR.green };
  if (flow < 0) return { kind: 'chevrons', toward: -1, rgb: PHOSPHOR.red };
  return { kind: 'bars', toward: 0, rgb: PHOSPHOR.amber };
}

/** The marks' sizes as shares of a stretch's width: a chevron's half-span and depth, the gap between its two, the
 * bars' half-length and the gap between them; how far out into the gap the mark stands (a share of the gap); the
 * strokes' width, m on the ground and px at the least, and their dark outline, px. */
const MARK = { span: 0.16, depth: 0.1, apart: 0.09, bar: 0.17, barGap: 0.06, out: 0.45, metres: 4, px: 3, casing: 1.5 } as const;

/** The held ground's fill strength (the position's own where that is stronger: the green style's 0.06 does not read
 * over a field), and our line's width, px. */
const HELD = { fill: 0.15, line: 2.5 } as const;

/** The front's marks on `layer`'s ground: the held ground, then each stretch's flow mark over it. */
export function mountFrontMarks(layer: MarkLayer, front: FrontLook, style: MarkStyle): void {
  const n = front.stretches.length;
  if (!n) return;
  const p = style.position, first = front.held[0]!, last = front.held[front.held.length - 1]!;
  // (Stretch k's ground: from its stretch of our edge (a straight line, cut evenly) to its line's two ends.)
  const edge = (t: number): Pt => ({ x: first.x + (last.x - first.x) * t, y: first.y + (last.y - first.y) * t });
  const tris: Pt[] = [];
  front.stretches.forEach((s, k) => { const e0 = edge(k / n), e1 = edge((k + 1) / n); tris.push(e0, e1, s.b, e0, s.b, s.a); });
  layer.ground.fill(tris, { rgb: p.calm, alpha: Math.max(p.fill, HELD.fill), keep: true });
  // Our line: along each stretch, and across from one to the next where they stand apart.
  layer.ground.polyline(front.stretches.flatMap(s => [s.a, s.b]), { rgb: p.rim, width: HELD.line, alpha: 0.9, casing: 1, vital: true, keep: true });
  for (const s of front.stretches) drawFlow(layer, s, flowMarkOf(s.flow));
}

/** Stretch `s`'s flow mark `m`, on its middle, MARK.out of the way across the gap. */
function drawFlow(layer: MarkLayer, s: FrontLook['stretches'][number], m: FlowMark): void {
  const w = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) || 1, gap = Math.hypot(s.ahead.x - s.mid.x, s.ahead.y - s.mid.y) || 1;
  // (u: toward the enemy; r: along the line.)
  const u = { x: (s.ahead.x - s.mid.x) / gap, y: (s.ahead.y - s.mid.y) / gap }, r = { x: (s.b.x - s.a.x) / w, y: (s.b.y - s.a.y) / w };
  const o = { x: s.mid.x + u.x * gap * MARK.out, y: s.mid.y + u.y * gap * MARK.out };
  const at = (along: number, across: number): Pt => ({ x: o.x + u.x * along * w + r.x * across * w, y: o.y + u.y * along * w + r.y * across * w });
  const ink = { rgb: m.rgb, metres: MARK.metres, width: MARK.px, casing: MARK.casing, whole: true, keep: true };
  if (m.kind === 'bars') {
    for (const side of [-1, 1]) layer.ground.segment(at((side * MARK.barGap) / 2, -MARK.bar), at((side * MARK.barGap) / 2, MARK.bar), ink);
    return;
  }
  // Two chevrons nested, their points the way the line flows.
  for (const k of [-0.5, 0.5]) {
    const tip = (k * MARK.apart + MARK.depth / 2) * m.toward, foot = tip - MARK.depth * m.toward;
    layer.ground.polyline([at(foot, -MARK.span), at(tip, 0), at(foot, MARK.span)], ink);
  }
}
