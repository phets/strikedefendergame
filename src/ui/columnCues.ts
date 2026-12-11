/**
 * An arriving enemy column's cue by its kind, painted on the ground (in the strike video game; the lead's C2: "no rule
 * without an in-world cue"):
 *
 * - **join**: a column that will join the enemy's line: a dashed red curve from its lead, on along its road, bending
 *   to the enemy's line of the stretch it joins, an arrowhead at its end (the U3 turn arrow);
 * - **pincer**: two or three columns on different roads at once, each to its own stretch: solid red curves with a
 *   doubled head, one move,
 *   pulled apart where they would run close, and where two cross the one drawn later broken round the other, so
 *   they never tangle;
 * - **counter**: a column driving at the base of one of OUR bulges to cut it off: a different, more urgent mark,
 *   a broad arrow (the map's sign for a main thrust: two edges, a light red fill, a filled head) ending at its aim,
 *   and the bulge's base it would cut (`cut`) struck through, dashed, behind our line.
 *
 * Their weight in that order, at a glance: a join thin and dashed, a pincer solid with a doubled head, a counter
 * broad and filled (the lead's choice of 2026-12-09).
 *
 * The paths are `cuePathsOf`'s, pure. Ground marks only, whole (a column under trees shows its way too), their lines
 * the projector's light in the enemy's gel (src/ui/thrownKit.ts).
 *
 * @module
 */
import type { XY } from '../rules/pattern';
import type { MarkLayer, Pt } from '../render/marks/markLayer';
import { GEL_THEIRS_INK } from '../render/marks/projector';
import { thrown } from './thrownKit';

/** A column's cue as the marks read it: its kind, its lead's place and heading on its road (rad, clockwise from
 * north), where its arrow ends (`to`: a join's or a pincer's the middle of the enemy's line of the stretch it feeds; a
 * counter's its aim, at the base of our bulge), that stretch, a pincer's move (`move`: the same for the columns of
 * one move), and a counter's bulge base, its two shoulders (`cut`). */
export interface ColumnCue { kind: 'join' | 'pincer' | 'counter'; from: XY; heading: number; to: XY; stretch: number; move?: string; cut?: readonly [XY, XY] }

/** The arrows' sizes: dashes and gaps, m; how far along its road a curve runs on before it bends (a share of the
 * way); the arrowhead's half-width and length, m; points a curve; pincers' least distance apart, m, and the gap
 * round a crossing, m; widths, px (a join's, a pincer's), and a pincer's heads' size over a join's. */
const CUE = { dash: 22, gap: 14, bend: 0.5, headHalf: 14, headLong: 26, steps: 40, apart: 60, cross: 26, px: 2.5, pincerPx: 3.8, pincerHead: 2, alpha: 0.85 } as const;

/** The quadratic curve from `from` on along `heading` to `to` (its bend point `via`), as `steps` + 1 points. */
function curveOf(from: XY, via: XY, to: XY, steps = CUE.steps): Pt[] {
  return Array.from({ length: steps + 1 }, (_, k) => { const u = k / steps; return { x: (1 - u) ** 2 * from.x + 2 * (1 - u) * u * via.x + u * u * to.x, y: (1 - u) ** 2 * from.y + 2 * (1 - u) * u * via.y + u * u * to.y }; });
}

/** Where segments `a b` and `c d` cross (null: they do not). */
function crossing(a: Pt, b: Pt, c: Pt, d: Pt): Pt | null {
  const den = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / den, u = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t } : null;
}

/** A cue's path: its curve, and where it is broken round another's (crossings, m along it from its start not drawn
 * within CUE.cross). */
interface CuePath { cue: ColumnCue; pts: Pt[]; breaks: Pt[] }

/** Each cue's path (pure): the curve from its lead to its end; a pincer move's curves pulled apart where they run
 * closer than CUE.apart (each's bend point pushed off the other's), and where two still cross, the later one broken
 * there. */
export function cuePathsOf(cues: readonly ColumnCue[]): CuePath[] {
  const vias = cues.map(c => { const run = Math.hypot(c.to.x - c.from.x, c.to.y - c.from.y); return { x: c.from.x + Math.sin(c.heading) * run * CUE.bend, y: c.from.y + Math.cos(c.heading) * run * CUE.bend }; });
  const paths = cues.map((c, k) => ({ cue: c, pts: curveOf(c.from, vias[k]!, c.to), breaks: [] as Pt[] }));
  const moves = cues.map((c, k) => [c, k] as const).filter(([c]) => c.kind === 'pincer');
  for (let round = 0; round < 8; round++) {
    let moved = false;
    for (const [a, i] of moves) for (const [b, j] of moves) {
      if (j <= i || a.move !== b.move) continue;
      // (The two curves' closest points, the ends left out: columns of one move may start near each other.)
      let best = Infinity, pa: Pt | null = null, pb: Pt | null = null, ta = 0, tb = 0;
      paths[i]!.pts.forEach((p, s) => { if (s < 4 || s > CUE.steps - 4) return; paths[j]!.pts.forEach((q, r) => { if (r < 4 || r > CUE.steps - 4) return; const d = Math.hypot(p.x - q.x, p.y - q.y); if (d < best) { best = d; pa = p; pb = q; ta = s / CUE.steps; tb = r / CUE.steps; } }); });
      if (!pa || !pb || best >= CUE.apart || best < 1) continue;
      // (Push each bend point off the other curve: the curve moves 2u(1-u) of its bend point's move at u.)
      const P = pa as Pt, Q = pb as Pt, nx = (P.x - Q.x) / best, ny = (P.y - Q.y) / best, need = (CUE.apart - best) / 2 + 1;
      vias[i] = { x: vias[i]!.x + (nx * need) / (2 * ta * (1 - ta)), y: vias[i]!.y + (ny * need) / (2 * ta * (1 - ta)) };
      vias[j] = { x: vias[j]!.x - (nx * need) / (2 * tb * (1 - tb)), y: vias[j]!.y - (ny * need) / (2 * tb * (1 - tb)) };
      paths[i]!.pts = curveOf(a.from, vias[i]!, a.to);
      paths[j]!.pts = curveOf(b.from, vias[j]!, b.to);
      moved = true;
    }
    if (!moved) break;
  }
  // (Crossings left between any two arrows: the later one broken round the earlier.)
  paths.forEach((p, j) => { for (let i = 0; i < j; i++) for (let s = 0; s + 1 < p.pts.length; s++) for (let r = 0; r + 1 < paths[i]!.pts.length; r++) { const x = crossing(p.pts[s]!, p.pts[s + 1]!, paths[i]!.pts[r]!, paths[i]!.pts[r + 1]!); if (x) p.breaks.push(x); } });
  return paths;
}

/** The counter's broad arrow: its width, its head's half-width and length, m; its edges' width, px, and its fill's
 * strength (light: the tanks, bullseyes and our line under it stay readable) and its head's; the cut's dashes and
 * gaps, m. */
const HOT = { broad: 34, broadHead: 46, broadLong: 70, px: 4.5, fill: 0.16, head: 0.7, cutDash: 18, cutGap: 12 } as const;

/** Each column's cue on `layer`'s ground. */
export function mountColumnCues(layer: MarkLayer, cues: readonly ColumnCue[]): void {
  for (const path of cuePathsOf(cues)) {
    if (path.cue.kind === 'counter') drawCounter(layer, path);
    else drawArrow(layer, path, path.cue.kind === 'pincer');
  }
}

/** The way at a path's end (unit) and its end. */
function endOf(pts: readonly Pt[]): { e: Pt; r: Pt } {
  const e = pts[pts.length - 1]!, b = pts[pts.length - 2]!, l = Math.hypot(e.x - b.x, e.y - b.y) || 1;
  return { e, r: { x: (e.x - b.x) / l, y: (e.y - b.y) / l } };
}

/** The runs of `pts` drawn (dashed every `dash` m with `gap` m between when `dash` is given), broken round `breaks`. */
function runsOf(pts: readonly Pt[], breaks: readonly Pt[], dash?: number, gap = 0): Pt[][] {
  const out: Pt[][] = [];
  let run: Pt[] = [], gone = 0, on = true;
  const near = (p: Pt) => breaks.some(x => Math.hypot(p.x - x.x, p.y - x.y) < CUE.cross);
  pts.forEach((p, k) => {
    if (k) gone += Math.hypot(p.x - pts[k - 1]!.x, p.y - pts[k - 1]!.y);
    // (Dashed: a dash ends at `dash` m, the gap after it at `gap` m.)
    if (dash && gone >= (on ? dash : gap)) {
      if (on) { run.push(p); if (run.length > 1) out.push(run); run = []; }
      on = !on; gone = 0;
    }
    if (!on) return;
    if (near(p)) { if (run.length > 1) out.push(run); run = []; return; }
    run.push(p);
  });
  if (run.length > 1) out.push(run);
  return out;
}

/** A join's dashed arrow, or a pincer's solid one, broken round its crossings. */
function drawArrow(layer: MarkLayer, { pts, breaks }: CuePath, isPincer: boolean): void {
  const ink = { ...thrown(GEL_THEIRS_INK, CUE.alpha, isPincer ? CUE.pincerPx : CUE.px), whole: true };
  for (const run of runsOf(pts, breaks, isPincer ? undefined : CUE.dash, CUE.gap)) layer.ground.polyline(run, ink);
  // (Its head; a pincer's doubled, the same on each of its move's arrows: one move.)
  const { e, r } = endOf(pts);
  for (const k of isPincer ? [0, 1] : [0]) {
    const big = isPincer ? CUE.pincerHead : 1, long = CUE.headLong * big, half = CUE.headHalf * big;
    const tip = { x: e.x - r.x * k * long * 0.6, y: e.y - r.y * k * long * 0.6 }, back = { x: tip.x - r.x * long, y: tip.y - r.y * long };
    layer.ground.polyline([{ x: back.x - r.y * half, y: back.y + r.x * half }, tip, { x: back.x + r.y * half, y: back.y - r.x * half }], ink);
  }
}

/** A counter-attack's broad arrow: two edges a broad arrow's width apart, the shaft's tail open, a light fill between;
 * the head a filled triangle at its aim; the bulge's base struck through, dashed (not mistaken for our line). */
function drawCounter(layer: MarkLayer, { pts, cue }: CuePath): void {
  const { e, r } = endOf(pts), side = (p: Pt, k: number, w: number): Pt => ({ x: p.x - k * r.y * w, y: p.y + k * r.x * w });
  const ink = { ...thrown(GEL_THEIRS_INK, 1, HOT.px), whole: true };
  const shaft = pts.slice(0, -Math.ceil(CUE.steps * 0.08));
  const wayAt = (k: number): Pt => { const a = shaft[Math.max(0, k - 1)]!, b = shaft[Math.min(shaft.length - 1, k + 1)]!, l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (b.x - a.x) / l, y: (b.y - a.y) / l }; };
  const edge = (s: number) => shaft.map((p, k) => { const w = wayAt(k); return { x: p.x - (s * w.y * HOT.broad) / 2, y: p.y + (s * w.x * HOT.broad) / 2 }; });
  const left = edge(1), right = edge(-1), tris: Pt[] = [];
  for (let k = 0; k + 1 < shaft.length; k++) tris.push(left[k]!, right[k]!, right[k + 1]!, left[k]!, right[k + 1]!, left[k + 1]!);
  layer.ground.fill(tris, { rgb: GEL_THEIRS_INK, alpha: HOT.fill, whole: true, keep: true });
  layer.ground.polyline(left, ink);
  layer.ground.polyline(right, ink);
  const back = { x: e.x - r.x * HOT.broadLong, y: e.y - r.y * HOT.broadLong }, head = [side(back, 1, HOT.broadHead), e, side(back, -1, HOT.broadHead)];
  layer.ground.fill(head, { rgb: GEL_THEIRS_INK, alpha: HOT.head, whole: true, keep: true });
  layer.ground.polyline([...head, head[0]!], ink);
  if (cue.cut) for (const run of runsOf([cue.cut[0], ...Array.from({ length: 40 }, (_, k) => ({ x: cue.cut![0].x + ((cue.cut![1].x - cue.cut![0].x) * (k + 1)) / 40, y: cue.cut![0].y + ((cue.cut![1].y - cue.cut![0].y) * (k + 1)) / 40 }))], [], HOT.cutDash, HOT.cutGap)) layer.ground.polyline(run, ink);
}
