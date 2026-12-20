/**
 * The border and the enemy's sources in black felt tip on the projector's sheet (in the strike video game; the owner's
 * mission 1 drawing of 2026-12-12): where a front is lost at the border (`front.lose`, src/rules/frontObjective.ts
 * isBorderCrossed), the border itself as a dashed black line; and each zone of big buildings the enemy's columns roll
 * out of (`front.sources`, src/rules/frontSources.ts) outlined round its big buildings, its letter written beside it,
 * the letter struck through once the zone is flattened (its columns stop). Black ink, like all the sheet's marks,
 * only darkens what it falls on. It draws the rules' state; it decides nothing (docs/HOUSE-RULES.md 1).
 *
 * @module
 */
import type { Ink, MarkLayer, Pt } from '../render/marks/markLayer';
import { isFlattened, zoneOf, type SourcePlan } from '../rules/frontSources';
import { acrossOf, depthOf, frameOf, type FrontSpec } from '../rules/frontFrame';
import type { Battle } from '../rules/state';
import { thrown } from './thrownKit';

/** The black felt tip, "r,g,b": what it lets through (nearly nothing: a dark grey-brown on any ground). */
const BLACK_INK = '22,20,18';

/** The border's dashes and gaps, m (its line the one pen, projector.ts PEN_M: the owner, 2026-12-12); the zones' outline: how far it stands off the buildings' farthest corners, m,
 * its line, px; a letter's height, m (an off-table source's, by its road, smaller), an arrow's head, m, its line, px, and how far it stands off the outline's corner, m. */
const INK = { dash: 34, gap: 22, off: 6, outlinePx: 5, letterM: 110, edgeLetterM: 70, headM: 28, letterPx: 5.5, letterOff: 30 } as const;

/** How deep each stroke is laid: one pass of felt tip lets about half the light through (its streaks,
 * src/render/marks/feltGrain.ts), so a black line read grey and its fringes tinted it blue from afar; laid this much
 * deeper (the ink's density is held at its whole) it reads black, and a polyline's joins, one run, take no more. */
const DEEP = 2.2;

/** The inks (made once). */
const BORDER: Ink = { ...thrown(BLACK_INK, DEEP), pen: true }, OUTLINE: Ink = thrown(BLACK_INK, DEEP, INK.outlinePx), LETTER: Ink = { ...thrown(BLACK_INK, DEEP, INK.letterPx), whole: true };

/** The strokes of the zones' letters in a box one unit tall and 0.6 wide (y down), as src/ui/inkWriting.ts writes. */
const LETTERS: Record<string, [number, number][][]> = {
  A: [[[0, 1], [0.3, 0], [0.6, 1]], [[0.12, 0.62], [0.48, 0.62]]],
  B: [[[0, 1], [0, 0], [0.42, 0.02], [0.56, 0.14], [0.54, 0.34], [0.4, 0.47], [0, 0.48]], [[0.4, 0.47], [0.58, 0.6], [0.6, 0.8], [0.46, 0.97], [0, 1]]],
  C: [[[0.58, 0.12], [0.4, 0], [0.16, 0.04], [0, 0.3], [0, 0.7], [0.16, 0.96], [0.4, 1], [0.58, 0.88]]],
};

/** No source marked by an objective. */
const NONE: ReadonlySet<string> = new Set();

/** The dashes of each border line, by the lines' list (made once: the border never moves). */
const DASHES = new WeakMap<object, [Pt, Pt][]>();

/** The dashes along `lines` (each a polyline, m): INK.dash on, INK.gap off, running on across the corners. */
function dashesOf(lines: readonly (readonly (readonly [number, number])[])[]): [Pt, Pt][] {
  let out = DASHES.get(lines);
  if (out) return out;
  out = [];
  for (const l of lines) {
    let on = true, left: number = INK.dash, from: Pt | null = { x: l[0]![0], y: l[0]![1] };
    for (let i = 1; i < l.length; i++) {
      let ax = l[i - 1]![0], ay = l[i - 1]![1];
      const bx = l[i]![0], by = l[i]![1];
      let seg = Math.hypot(bx - ax, by - ay);
      while (seg > 1e-6) {
        const step = Math.min(seg, left), t = step / seg, x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
        if (on && from) out.push([from, { x, y }]);
        ax = x; ay = y; seg -= step; left -= step;
        if (left <= 1e-6) { on = !on; left = on ? INK.dash : INK.gap; from = on ? { x, y } : null; } else if (on) from = { x, y };
      }
    }
  }
  DASHES.set(lines, out);
  return out;
}

/** Of `dashes`, those whose middle lies within NEAR_M of front `f`'s strip (the border runs 65 km over the area: the
 * layer holds a few thousand shapes a frame), made once a front. */
function dashesNear(f: FrontSpec, dashes: readonly [Pt, Pt][]): [Pt, Pt][] {
  let out = NEAR.get(f);
  if (out) return out;
  const q = frameOf(f);
  out = dashes.filter(([a, b]) => { const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, d = depthOf(f, q, x, y); return d > -NEAR_M && d < q.length + NEAR_M && Math.abs(acrossOf(f, q, x, y)) < q.width / 2 + NEAR_M; });
  NEAR.set(f, out);
  return out;
}

/** How far past the strip the border is drawn, m. */
const NEAR_M = 600;

/** The border's dashes near each front. */
const NEAR = new WeakMap<object, [Pt, Pt][]>();

/** The outline round source `z`'s big buildings in battle `s`: the convex hull of their walls, INK.off m off them, closed
 * (empty without buildings); made once a zone. */
function outlineOf(s: Battle, z: SourcePlan): Pt[] {
  const zone = zoneOf(s.cfg, z);
  let out = HULLS.get(zone);
  if (out) return out;
  const pts: Pt[] = [];
  // (Round each building's farthest corner, its reach: round its walls only, a long hall's ends stood out of it.)
  for (const st of zone) for (let k = 0; k < HULL_STEPS; k++) { const r = st.reach + INK.off, a = (2 * Math.PI * k) / HULL_STEPS; pts.push({ x: st.x + r * Math.sin(a), y: st.y + r * Math.cos(a) }); }
  out = hullOf(pts);
  if (out.length) out.push(out[0]!);
  HULLS.set(zone, out);
  return out;
}

/** The points round each building's walls the hull is made of. */
const HULL_STEPS = 12;

/** Each zone's outline, by its buildings' list. */
const HULLS = new WeakMap<object, Pt[]>();

/** The convex hull of `pts`, counter-clockwise (Andrew's monotone chain). */
function hullOf(pts: Pt[]): Pt[] {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y), cross = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Pt[] = [], upper: Pt[] = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, q) <= 0) lower.pop(); lower.push(q); }
  for (const q of p.reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, q) <= 0) upper.pop(); upper.push(q); }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/** Letter `ch` written on the ground round its middle `at`, `h` m tall (INK.letterM when not given), upright to a camera
 * turned `az` (rad: written once for the opening view, src/ui/camera.ts); struck through when `isStruck`. */
function letterAt(layer: MarkLayer, ch: string, at: Pt, az: number, isStruck: boolean, h: number = INK.letterM): void {
  const rx = Math.cos(az), ry = -Math.sin(az), dx = -Math.sin(az), dy = -Math.cos(az);
  const put = ([u, v]: [number, number]): Pt => ({ x: at.x + ((u - 0.3) * rx + (v - 0.5) * dx) * h, y: at.y + ((u - 0.3) * ry + (v - 0.5) * dy) * h });
  for (const stroke of LETTERS[ch] ?? []) layer.ground.polyline(stroke.map(put), LETTER);
  if (isStruck) { layer.ground.segment(put([-0.15, 1.1]), put([0.75, -0.1]), LETTER); layer.ground.segment(put([-0.15, -0.1]), put([0.75, 1.1]), LETTER); }
}

/** An arrow of the black ink on the ground from `tail` to `head` (m), its head INK.headM long. */
function arrowAt(layer: MarkLayer, tail: Pt, head: Pt): void {
  const len = Math.hypot(head.x - tail.x, head.y - tail.y) || 1, ux = (head.x - tail.x) / len, uy = (head.y - tail.y) / len, h = INK.headM;
  layer.ground.segment(tail, head, LETTER);
  layer.ground.polyline([{ x: head.x - ux * h - uy * h * 0.6, y: head.y - uy * h + ux * h * 0.6 }, head, { x: head.x - ux * h + uy * h * 0.6, y: head.y - uy * h - ux * h * 0.6 }], LETTER);
}

/** Battle `s`'s border and sources added to `layer` (the module's note), the border's lines `border`, the letters
 * upright to a camera turned `az`: nothing in a battle without a front, the border only where the front is lost at it.
 * A source in `marked` is left to its objective's own outline and tag (src/ui/objectiveInk.ts). */
export function mountSourceInk(layer: MarkLayer, s: Battle, border: readonly (readonly (readonly [number, number])[])[], az: number, marked: ReadonlySet<string> = NONE): void {
  const f = s.cfg.front;
  if (!f || !s.front) return;
  if (f.lose === 'border') { const near = dashesNear(f, dashesOf(border)); for (const [a, b] of near) layer.ground.segment(a, b, BORDER); }
  for (const z of f.sources ?? []) {
    if (marked.has(z.id)) continue;
    const at = z.at ? { x: z.at[0], y: z.at[1] } : null;
    // (A source with no buildings zone: only its letter and its arrow in along the road its columns come in on; it is never
    // flattened.)
    if (!z.box) {
      if (at) letterAt(layer, z.id.slice(0, 1), at, az, false, INK.edgeLetterM);
      if (z.arrow) arrowAt(layer, { x: z.arrow[0][0], y: z.arrow[0][1] }, { x: z.arrow[1][0], y: z.arrow[1][1] });
      continue;
    }
    const hull = outlineOf(s, z);
    if (!hull.length) continue;
    layer.ground.polyline(hull, OUTLINE);
    // (Its letter where the mission writes it, beside its outline; else just north of the outline's middle.)
    let x = 0, top = -Infinity;
    for (const q of hull) { x += q.x / hull.length; top = Math.max(top, q.y); }
    letterAt(layer, z.id.slice(0, 1), at ?? { x, y: top + INK.letterOff + INK.letterM / 2 }, az, isFlattened(s, z));
  }
}
