/**
 * The moving front's marks (in the strike video game; the owner's look for U2: "2, with 3's colours on the chevrons
 * only"), drawn on the ground in the 3D world (src/render/marks), from the rules' own view of the front
 * (src/rules/front.ts frontViewOf):
 *
 * - **Our line:** one smooth curve through each stretch's centre (the owner on the first shots: "a continuous line,
 *   not stair-stepped"), a Catmull-Rom spline through the centres, run on flat to the front's two ends; as a stretch
 *   moves, the curve bends with it.
 * - **The held ground:** our side of the front, from our edge up to that curve, tinted in the style's colour for ours
 *   (the position's, src/ui/marks.ts), the curve drawn along its edge.
 * - **Each stretch's flow** (the owner: "the flow, not intentions"), off the curve at the stretch's centre, back along
 *   its normal onto the held ground (clear of our line, which wears the style's green too, and of the enemy's tanks and
 *   his columns' red marks in the gap, which a red chevron there was read among): green chevrons pointing at the
 *   enemy where the line goes forward now, amber bars along it where it stands, red chevrons pointing back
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
interface FlowMark { kind: 'chevrons' | 'bars'; toward: 1 | 0 | -1; rgb: string }

/** Which mark a stretch flowing `flow` (1 forward, 0 standing, -1 back) wears. */
export function flowMarkOf(flow: 1 | 0 | -1): FlowMark {
  if (flow > 0) return { kind: 'chevrons', toward: 1, rgb: PHOSPHOR.green };
  if (flow < 0) return { kind: 'chevrons', toward: -1, rgb: PHOSPHOR.red };
  return { kind: 'bars', toward: 0, rgb: PHOSPHOR.amber };
}

/** The marks' sizes as shares of a stretch's width: a chevron's half-span and depth, the gap between its two, the
 * bars' half-length and the gap between them; how far back onto our ground the mark stands (a share of the gap); the
 * strokes' width, m on the ground and px at the least, and their dark outline, px. */
const MARK = { span: 0.16, depth: 0.1, apart: 0.09, bar: 0.17, barGap: 0.06, out: 0.45, metres: 4, px: 3, casing: 1.5 } as const;

/** The held ground's fill strength (the position's own where that is stronger: the green style's 0.06 does not read
 * over a field), and our line's width, px; how many points the curve takes between two stretches' centres. */
const HELD = { fill: 0.15, line: 2.5, steps: 12 } as const;

/** The point a share `t` of the way along the Catmull-Rom segment from `p1` to `p2` (`p0` before, `p3` after). */
function catmull(p0: XY, p1: XY, p2: XY, p3: XY, t: number): Pt {
  const t2 = t * t, t3 = t2 * t, at = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
  return { x: at(p0.x, p1.x, p2.x, p3.x), y: at(p0.y, p1.y, p2.y, p3.y) };
}

/** Our line as one curve (HELD.steps points a span): through the stretches' centres, run on flat from the first
 * stretch's left end and to the last one's right end. */
export function lineCurveOf(stretches: FrontLook['stretches']): Pt[] {
  const first = stretches[0]!, last = stretches[stretches.length - 1]!;
  const pts: XY[] = [first.a, ...stretches.map(s => s.mid), last.b], out: Pt[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    // (Its ends' neighbours mirrored, so the curve leaves each end straight along it.)
    const p0 = pts[i - 1] ?? { x: 2 * pts[i]!.x - pts[i + 1]!.x, y: 2 * pts[i]!.y - pts[i + 1]!.y };
    const p3 = pts[i + 2] ?? { x: 2 * pts[i + 1]!.x - pts[i]!.x, y: 2 * pts[i + 1]!.y - pts[i]!.y };
    for (let k = 0; k < HELD.steps; k++) out.push(catmull(p0, pts[i]!, pts[i + 1]!, p3, k / HELD.steps));
  }
  out.push({ x: last.b.x, y: last.b.y });
  return out;
}

/** The front's marks on `layer`'s ground: the held ground up to our line's curve, the curve, then each stretch's flow
 * mark off it. */
export function mountFrontMarks(layer: MarkLayer, front: FrontLook, style: MarkStyle): void {
  const n = front.stretches.length;
  if (!n) return;
  const p = style.position, e0 = front.held[0]!, e1 = front.held[front.held.length - 1]!, curve = lineCurveOf(front.stretches);
  // (Each curve point's foot on our edge, a straight line: the tint's strip between the two.)
  const ex = e1.x - e0.x, ey = e1.y - e0.y, el = ex * ex + ey * ey || 1;
  const foot = (c: Pt): Pt => { const t = Math.min(1, Math.max(0, ((c.x - e0.x) * ex + (c.y - e0.y) * ey) / el)); return { x: e0.x + ex * t, y: e0.y + ey * t }; };
  const tris: Pt[] = [];
  for (let i = 0; i + 1 < curve.length; i++) { const c0 = curve[i]!, c1 = curve[i + 1]!, f0 = foot(c0), f1 = foot(c1); tris.push(f0, f1, c1, f0, c1, c0); }
  layer.ground.fill(tris, { rgb: p.calm, alpha: Math.max(p.fill, HELD.fill), keep: true });
  layer.ground.polyline(curve, { rgb: p.rim, width: HELD.line, alpha: 0.9, casing: 1, vital: true, keep: true });
  front.stretches.forEach((s, k) => {
    // (The curve's way at this centre, Catmull-Rom's: from the centre before to the one after; its normal toward the
    // enemy.)
    const before = k ? front.stretches[k - 1]!.mid : s.a, after = k + 1 < n ? front.stretches[k + 1]!.mid : s.b;
    const tl = Math.hypot(after.x - before.x, after.y - before.y) || 1, r = { x: (after.x - before.x) / tl, y: (after.y - before.y) / tl };
    const toward = (s.ahead.x - s.mid.x) * -r.y + (s.ahead.y - s.mid.y) * r.x >= 0 ? 1 : -1, u = { x: -r.y * toward, y: r.x * toward };
    drawFlow(layer, s, u, r, flowMarkOf(s.flow));
  });
}

/** Stretch `s`'s flow mark `m`, off the curve at its centre: MARK.out of the gap back from it against `u` (the curve's
 * normal, toward the enemy), onto our ground, laid across `r` (the curve's way there). */
function drawFlow(layer: MarkLayer, s: FrontLook['stretches'][number], u: Pt, r: Pt, m: FlowMark): void {
  const w = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) || 1, gap = Math.hypot(s.ahead.x - s.mid.x, s.ahead.y - s.mid.y) || 1;
  const o = { x: s.mid.x - u.x * gap * MARK.out, y: s.mid.y - u.y * gap * MARK.out };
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
