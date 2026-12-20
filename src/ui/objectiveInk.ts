/**
 * A mission's objectives marked on the projector's acetate (in the strike video game; the owner's pick of 2026-12-20,
 * round 2 at the regular line: "I like the red and blue arrows from B but not the hatched ground ... I like the words
 * hold, flatten (change it with destroy), reach, take. I like the custom shapes on the ground"): drawn from the
 * mission's file (`objectives`, src/rules/objectives.ts) in broad felt tip, light thrown through the sheet that only
 * darkens and tints what it falls on.
 *
 * - **Arrows:** broad hollow arrows, our blue for our intended advance, red for the enemy's push the briefing expects;
 *   one tied to an objective goes once that objective is done.
 * - **Shapes:** each objective's own outline, hand-rounded through its points so it follows the ground it names (the
 *   band along the border, the depot, the river bank, the bridgehead), with a very faint, uneven felt-tip tint inside
 *   (the fill's felt, heavier at its rim) and no hatching.
 * - **Tags:** stencil capitals, the objective's name over its verb (HOLD, DESTROY, REACH, TAKE), written upright to
 *   the opening camera. Done (the rules' state): the verb turns HELD, DESTROYED, REACHED or TAKEN and a felt-tip tick
 *   is drawn. Threatened: red zigzag over-scoring along the hold line of each stretch pushed back.
 *
 * Every shape is worked out once a battle (the stretches' zigzags at their first threat); a frame only lays them. It
 * draws the rules' state; it decides nothing (docs/HOUSE-RULES.md 1).
 *
 * @module
 */
import type { Ink, MarkLayer, Pt } from '../render/marks/markLayer';
import { CAP } from '../render/marks/faces';
import { GEL_OURS_INK, GEL_THEIRS_INK } from '../render/marks/projector';
import { earcut } from '../render/houses/footprintGeometry';
import { leftOf, pointOf } from '../rules/frontFrame';
import { startOf } from '../rules/frontObjective';
import { VERB_TEXT, isObjectiveDone, threatenedOf, type ObjectiveArrow, type ObjectiveMark, type ObjectivesPlan } from '../rules/objectives';
import type { Battle } from '../rules/state';
import { thrown } from './thrownKit';

/** The black felt tip, "r,g,b" (src/ui/sourceInk.ts's), and how much deeper it is laid to read black. */
const BLACK_INK = '22,20,18', BLACK_DEEP = 2.2;

/** The pen, the owner's "regular" weight of round 2, m wide on the map: an outline's, an arrow's (a broad one's and a
 * narrow one's), the over-scoring's, the tick's; each ink's strength (our blue laid deeper to keep its hue on the pale
 * fields: the old bridge ring's 1.6); the tint inside a shape (the mock's 34 of 255); the zigzag's amplitude and step, m; a
 * tag's capitals' height when the mission gives none, m, and the gap between its two lines, of that height. */
const PEN = { outlineM: 18, arrowM: 15, thinArrowM: 13, scoreM: 14, tickM: 30, alpha: 1.6, tint: 0.13, zigM: 45, zigStepM: 55, tagM: 120, lineGap: 0.62 } as const;

/** How many points a hand-rounded line lays between two of its given points (a closed outline's, an arrow's path's). */
const SMOOTH_STEPS = 6;

/** The ink's colour by its name. */
const RGB = { ours: GEL_OURS_INK, theirs: GEL_THEIRS_INK, black: BLACK_INK } as const;

/** A felt-tip stroke of `metres` m in ink `rgb` (thrown light: it only darkens, its felt uneven). */
const stroke = (rgb: string, metres: number): Ink => ({ ...thrown(rgb, rgb === BLACK_INK ? BLACK_DEEP : PEN.alpha, 0), pen: false, metres });

/** The points of a centripetal Catmull-Rom line through `pts` (closed when `isClosed`), SMOOTH_STEPS a span: the
 * hand's rounding of the points the mission gives. */
export function roundedLine(pts: readonly (readonly [number, number])[], isClosed: boolean): Pt[] {
  const n = pts.length, out: Pt[] = [], at = (k: number) => pts[isClosed ? (k + n) % n : Math.max(0, Math.min(n - 1, k))]!;
  for (let k = 0; k < (isClosed ? n : n - 1); k++) {
    const p0 = at(k - 1), p1 = at(k), p2 = at(k + 1), p3 = at(k + 2);
    const d = (a: readonly number[], b: readonly number[]) => Math.max(1e-6, Math.sqrt(Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!)));
    const t1 = d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
    for (let j = 0; j < SMOOTH_STEPS; j++) {
      const t = t1 + ((t2 - t1) * j) / SMOOTH_STEPS;
      const lerp = (a: readonly number[], b: readonly number[], ta: number, tb: number, c: number) => (tb - ta < 1e-9 ? a[c]! : (a[c]! * (tb - t) + b[c]! * (t - ta)) / (tb - ta));
      const xy = [0, 1].map(c => {
        const a1 = lerp(p0, p1, 0, t1, c), a2 = lerp(p1, p2, t1, t2, c), a3 = lerp(p2, p3, t2, t3, c);
        const b1 = (a1 * (t2 - t) + a2 * (t - 0)) / t2, b2 = (a2 * (t3 - t) + a3 * (t - t1)) / (t3 - t1);
        return (b1 * (t2 - t) + b2 * (t - t1)) / (t2 - t1);
      });
      out.push({ x: xy[0]!, y: xy[1]! });
    }
  }
  if (isClosed) out.push(out[0]!);
  else out.push({ x: pts[n - 1]![0], y: pts[n - 1]![1] });
  return out;
}

/** The triangles filling the closed line `ring` (its last point its first), three points each. */
function trianglesOf(ring: readonly Pt[]): Pt[] {
  const pts = ring.slice(0, -1), flat = pts.flatMap(p => [p.x, p.y]);
  return earcut(flat).map(i => pts[i]!);
}

/** `line` moved `d` m to its left (looking along it). */
function offsetLine(line: readonly Pt[], d: number): Pt[] {
  return line.map((p, k) => {
    const a = line[Math.max(0, k - 1)]!, b = line[Math.min(line.length - 1, k + 1)]!, l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: p.x - ((b.y - a.y) / l) * d, y: p.y + ((b.x - a.x) / l) * d };
  });
}

/** The outline of arrow `a`, closed: its two sides along its rounded path, its open head, its tail closed. */
export function arrowOutline(a: Pick<ObjectiveArrow, 'path' | 'half' | 'head'>): Pt[] {
  const path = roundedLine(a.path, false), [headM, headHalf] = a.head, tip = path[path.length - 1]!;
  // (The body ends where the head's length back from the tip begins.)
  let cut = path.length - 1, run = 0;
  for (let k = path.length - 1; k > 0; k--) { run += Math.hypot(path[k]!.x - path[k - 1]!.x, path[k]!.y - path[k - 1]!.y); if (run >= headM) { cut = k - 1; break; } }
  const body = path.slice(0, Math.max(2, cut + 1)), base = body[body.length - 1]!, l = Math.hypot(tip.x - base.x, tip.y - base.y) || 1, ux = (tip.x - base.x) / l, uy = (tip.y - base.y) / l;
  const left = offsetLine(body, a.half), right = offsetLine(body, -a.half);
  return [...left, { x: base.x - uy * headHalf, y: base.y + ux * headHalf }, tip, { x: base.x + uy * headHalf, y: base.y - ux * headHalf }, ...right.reverse(), left[0]!];
}

/** A zigzag over the line from `a` to `b`: teeth `amp` m out to each side, `step` m apart along it. */
export function zigzagOf(a: Pt, b: Pt, amp: number, step: number): Pt[] {
  const l = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(2, Math.round(l / step)), nx = -(b.y - a.y) / (l || 1), ny = (b.x - a.x) / (l || 1), out: Pt[] = [];
  for (let k = 0; k <= n; k++) { const t = k / n, s = k === 0 || k === n ? 0 : k % 2 ? amp : -amp; out.push({ x: a.x + (b.x - a.x) * t + nx * s, y: a.y + (b.y - a.y) * t + ny * s }); }
  return out;
}

/** One objective's shapes, worked out once: its outline and tint, its ink, its tag's two points, its tick. */
interface MarkShapes { mark: ObjectiveMark; outline: Pt[]; tint: Pt[]; ink: Ink; fill: Ink; nameAt: Pt; verbAt: Pt; px: number; nameInk: Ink; verbInk: Ink; tick: Pt[]; tickInk: Ink }

/** Objective `o`'s shapes, its tag upright to a camera turned `az` (rad: written once for the opening view). */
function markShapes(o: ObjectiveMark, az: number): MarkShapes {
  const rgb = RGB[o.ink ?? 'ours'], outline = roundedLine(o.ring, true), h = o.size ?? PEN.tagM;
  const rx = Math.cos(az), ry = -Math.sin(az), ux = -ry, uy = rx, gap = h * PEN.lineGap;
  const local = (u: number, v: number, c: readonly [number, number], s: number): Pt => ({ x: c[0] + (rx * u + ux * v) * s, y: c[1] + (ry * u + uy * v) * s });
  // (The tick as a hand draws it: down to its foot, then the long stroke up to the right.)
  const tick = roundedLine([[-0.45, 0.02], [-0.12, -0.36], [0.55, 0.5]].map(([u, v]) => { const p = local(u!, v!, o.tick, 2 * h); return [p.x, p.y] as [number, number]; }), false);
  const letters = (c: string): Ink => ({ ...thrown(c, c === BLACK_INK ? BLACK_DEEP : PEN.alpha, 2), whole: true });
  return {
    mark: o, outline, tint: trianglesOf(outline), ink: stroke(rgb, PEN.outlineM), fill: { rgb, alpha: PEN.tint, whole: true, keep: true },
    nameAt: local(0, 1, o.tag, gap), verbAt: local(0, -1, o.tag, gap), px: h / CAP, nameInk: letters(BLACK_INK), verbInk: letters(rgb), tick, tickInk: stroke(rgb, PEN.tickM),
  };
}

/** The objectives' ink of a battle on `plan` (none: it draws nothing), its tags upright to a camera turned `az`. */
export function createObjectiveInk(plan: ObjectivesPlan | undefined, az: number) {
  const marks = (plan?.marks ?? []).map(o => markShapes(o, az));
  const arrows = (plan?.arrows ?? []).map(a => ({ arrow: a, outline: arrowOutline(a), ink: stroke(RGB[a.side], a.half >= 65 ? PEN.arrowM : PEN.thinArrowM) }));
  const turn = -az, score = stroke(GEL_THEIRS_INK, PEN.scoreM), done: boolean[] = marks.map(() => false), threatened: number[] = [];
  /** Each stretch's over-scoring, by stretch (made at its first threat: the hold lines never move). */
  const zigzags = new Map<number, Pt[]>();
  const zigzagAt = (s: Battle, k: number): Pt[] | null => {
    const f = s.cfg.front;
    if (!f) return null;
    let z = zigzags.get(k);
    if (!z) { const d = startOf(f, k), l = leftOf(f, k); z = zigzagOf(pointOf(f, d, l), pointOf(f, d, l + f.width), PEN.zigM, PEN.zigStepM); zigzags.set(k, z); }
    return z;
  };
  return {
    /** Battle `s`'s objectives laid on `layer` (the module's note), each staged done or not by `staged` where it
     * gives one (the shot tools' pictures, window.__strike.stageObjectives), else by the rules' state. */
    draw(layer: MarkLayer, s: Battle, staged: readonly boolean[] | null): void {
      if (!marks.length && !arrows.length) return;
      for (let k = 0; k < marks.length; k++) done[k] = staged?.[k] ?? isObjectiveDone(s, marks[k]!.mark);
      // (The tints first, under every stroke; then the arrows, the outlines, the over-scoring, the tags and ticks.)
      for (const m of marks) layer.ground.fill(m.tint, m.fill);
      for (const a of arrows) if (a.arrow.until === undefined || !done[a.arrow.until]) layer.ground.polyline(a.outline, a.ink);
      for (let k = 0; k < marks.length; k++) {
        const m = marks[k]!;
        layer.ground.polyline(m.outline, m.ink);
        for (const j of threatenedOf(s, m.mark, done[k]!, threatened)) { const z = zigzagAt(s, j); if (z) layer.ground.polyline(z, score); }
        layer.ground.text(m.nameAt, m.mark.name, { face: 'stencil', px: m.px, align: 'centre', ink: m.nameInk }, 1, turn);
        layer.ground.text(m.verbAt, VERB_TEXT[m.mark.verb][done[k] ? 1 : 0], { face: 'stencil', px: m.px, align: 'centre', ink: m.verbInk }, 1, turn);
        if (done[k]) layer.ground.polyline(m.tick, m.tickInk);
      }
    },
  };
}
