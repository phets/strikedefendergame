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
import { WALL_SHARE } from '../rules/buildings';
import { acrossOf, depthOf, frameOf, type FrontSpec } from '../rules/frontFrame';
import type { Battle } from '../rules/state';
import { thrown } from './thrownKit';

/** The black felt tip, "r,g,b": what it lets through (nearly nothing: a dark grey-brown on any ground). */
const BLACK_INK = '22,20,18';

/** The border's dashes and gaps, m, its line, px; the zones' outline: how far it stands off the buildings' walls, m,
 * its line, px; a letter's height, m (an off-table source's, by its road, smaller), its line, px, and how far it stands off the outline's corner, m. */
const INK = { dash: 34, gap: 22, borderPx: 3.6, off: 6, outlinePx: 5, letterM: 110, edgeLetterM: 70, letterPx: 5.5, letterOff: 30 } as const;

/** How deep each stroke is laid: one pass of felt tip lets about half the light through (its streaks,
 * src/render/marks/feltGrain.ts), so a black line read grey and its fringes tinted it blue from afar; laid this much
 * deeper (the ink's density is held at its whole) it reads black, and a polyline's joins, one run, take no more. */
const DEEP = 2.2;

/** The inks (made once). */
const BORDER: Ink = thrown(BLACK_INK, DEEP, INK.borderPx), OUTLINE: Ink = thrown(BLACK_INK, DEEP, INK.outlinePx), LETTER: Ink = { ...thrown(BLACK_INK, DEEP, INK.letterPx), whole: true };

/** The strokes of the zones' letters in a box one unit tall and 0.6 wide (y down), as src/ui/inkWriting.ts writes. */
const LETTERS: Record<string, [number, number][][]> = {
  A: [[[0, 1], [0.3, 0], [0.6, 1]], [[0.12, 0.62], [0.48, 0.62]]],
  B: [[[0, 1], [0, 0], [0.42, 0.02], [0.56, 0.14], [0.54, 0.34], [0.4, 0.47], [0, 0.48]], [[0.4, 0.47], [0.58, 0.6], [0.6, 0.8], [0.46, 0.97], [0, 1]]],
  C: [[[0.58, 0.12], [0.4, 0], [0.16, 0.04], [0, 0.3], [0, 0.7], [0.16, 0.96], [0.4, 1], [0.58, 0.88]]],
};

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
  for (const st of zone) for (let k = 0; k < HULL_STEPS; k++) { const r = st.reach * WALL_SHARE + INK.off, a = (2 * Math.PI * k) / HULL_STEPS; pts.push({ x: st.x + r * Math.sin(a), y: st.y + r * Math.cos(a) }); }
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

/** Letter `ch` written on the ground with its top-left corner at `at`, INK.letterM tall, upright to a camera turned
 * `az` (rad: written once for the opening view, src/ui/camera.ts); struck through when `isStruck`. */
function letterAt(layer: MarkLayer, ch: string, at: Pt, az: number, isStruck: boolean, h: number = INK.letterM): void {
  const rx = Math.cos(az), ry = -Math.sin(az), dx = -Math.sin(az), dy = -Math.cos(az);
  const put = ([u, v]: [number, number]): Pt => ({ x: at.x + (u * rx + v * dx) * h, y: at.y + (u * ry + v * dy) * h });
  for (const stroke of LETTERS[ch] ?? []) layer.ground.polyline(stroke.map(put), LETTER);
  if (isStruck) { layer.ground.segment(put([-0.15, 1.1]), put([0.75, -0.1]), LETTER); layer.ground.segment(put([-0.15, -0.1]), put([0.75, 1.1]), LETTER); }
}

/** Battle `s`'s border and sources added to `layer` (the module's note), the border's lines `border`, the letters
 * upright to a camera turned `az`: nothing in a battle without a front, the border only where the front is lost at it. */
export function mountSourceInk(layer: MarkLayer, s: Battle, border: readonly (readonly (readonly [number, number])[])[], az: number): void {
  const f = s.cfg.front;
  if (!f || !s.front) return;
  if (f.lose === 'border') { const near = dashesNear(f, dashesOf(border)); for (const [a, b] of near) layer.ground.segment(a, b, BORDER); }
  for (const z of f.sources ?? []) {
    // (A source off the table: only its letter, by the road its columns come in on, upright; it is never flattened.)
    if (!z.box) { if (z.at) letterAt(layer, z.id.slice(0, 1), { x: z.at[0], y: z.at[1] }, az, false, INK.edgeLetterM); continue; }
    const hull = outlineOf(s, z);
    if (!hull.length) continue;
    layer.ground.polyline(hull, OUTLINE);
    // (Its letter beyond the outline's left side as the camera looks, level with its middle: out of the buildings and
    // clear of the other zone, which lies ahead of or behind it in the opening view.)
    const lx = -Math.cos(az), ly = Math.sin(az), h = INK.letterM;
    let x = 0, y = 0, far = -Infinity;
    for (const q of hull) { x += q.x / hull.length; y += q.y / hull.length; far = Math.max(far, q.x * lx + q.y * ly); }
    const reach = far - (x * lx + y * ly) + INK.letterOff + 0.6 * h, ux = Math.sin(az) * 0.5 * h, uy = Math.cos(az) * 0.5 * h;
    letterAt(layer, z.id.slice(0, 1), { x: x + lx * reach + ux, y: y + ly * reach + uy }, az, isFlattened(s, z));
  }
}
