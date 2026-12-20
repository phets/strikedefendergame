/**
 * A mission's objectives marked on the projector's acetate (in the strike video game; the owner's pick of 2026-12-20,
 * round 2 at the regular line: "I like the red and blue arrows from B but not the hatched ground ... I like the words
 * hold, flatten (change it with destroy), reach, take. I like the custom shapes on the ground"): drawn from the
 * mission's file (`objectives`, src/rules/objectives.ts) in felt tip, light thrown through the sheet that only
 * darkens and tints what it falls on.
 *
 * - **Arrows:** trains of small chevrons cut out of the acetate sliding calmly along each push, our blue toward our
 *   objective, red along the enemy's push the briefing expects, fading in at its start and out at its end (the owner,
 *   2026-12-20, after the round 2 build: "absolutely tooooooo heavy ... a series of cutout arrows that slide across the
 *   battlefield"); `?objInk=heavy` brings round 2's broad hollow arrows and pens back to compare. One tied to an
 *   objective goes once that objective is done.
 * - **Pens:** every stroke twice the tanks' one pen (projector.ts PEN_M), held to the map as theirs; the tags small,
 *   in their shape's middle.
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
import { GEL_OURS_INK, GEL_THEIRS_INK, PEN_M } from '../render/marks/projector';
import { earcut } from '../render/houses/footprintGeometry';
import { leftOf, pointOf } from '../rules/frontFrame';
import { startOf } from '../rules/frontObjective';
import { VERB_TEXT, isObjectiveDone, threatenedOf, type ObjectiveArrow, type ObjectiveMark, type ObjectivesPlan } from '../rules/objectives';
import type { Battle } from '../rules/state';
import { thrown } from './thrownKit';

/** The black felt tip, "r,g,b" (src/ui/sourceInk.ts's). */
const BLACK_INK = '22,20,18';

/** A look of the marks: its pen, m wide on the map (held to the map as the tanks' lines are), an outline's, an arrow's (a
 * broad one's and a narrow one's), the over-scoring's, the tick's; each ink's strength (our blue's and red's; the black
 * name's); the tint inside a shape; the zigzag's amplitude and step, m; a tag's capitals' height, as a share of the
 * mission's `size` (120 m when absent), and the gap between its two lines, of that height; whether the tag stands in
 * the middle of its shape (else at the mission's tag point); whether the arrows are trains of sliding chevrons; whether
 * the chevrons, the shapes' tint and the tags are acetate cutouts as the aim's are (markTypes.ts Ink.film: a clear piece
 * of film cut round them, flat, with no felt seams between a fill's triangles). */
interface Look { outlineM: number; arrowM: number; thinArrowM: number; scoreM: number; tickM: number; alpha: number; black: number; tint: number; zigM: number; zigStepM: number; tagShare: number; lineGap: number; isTagInside: boolean; isTrain: boolean; isFilm: boolean }

/** The owner's "regular" weight of round 2 (2026-12-20), the mock's sizes: `?objInk=heavy`, to compare. */
const HEAVY: Look = { outlineM: 18, arrowM: 15, thinArrowM: 13, scoreM: 14, tickM: 30, alpha: 1.6, black: 2.2, tint: 0.13, zigM: 45, zigStepM: 55, tagShare: 1, lineGap: 0.62, isTagInside: false, isTrain: false, isFilm: false };

/** The default since the owner's verdict on the heavy one (2026-12-20: "absolutely tooooooo heavy ... start with a
 * stroke width 2x that of the tanks' lines ... a series of cutout arrows that slide across the battlefield"): every
 * stroke twice the one pen (projector.ts PEN_M, the tanks' zones' and cues' lines), held to the map as theirs; the tags
 * a quarter as tall, in the shape's middle; a thin zigzag; the arrows as chevron trains (CHEVRON). And (the owner,
 * the same day: "they should be acetate cutouts like the aiming aids") the chevrons, the shapes and
 * the tags cut out of film. */
const LIGHT: Look = { outlineM: 2 * PEN_M, arrowM: 2 * PEN_M, thinArrowM: 2 * PEN_M, scoreM: 2 * PEN_M, tickM: 3 * PEN_M, alpha: 1, black: 1.3, tint: 0.06, zigM: 16, zigStepM: 28, tagShare: 0.25, lineGap: 0.62, isTagInside: true, isTrain: true, isFilm: true };

/** The look in use: `?objInk=heavy` the round 2 mock's, else the light one. */
const LOOK: Look = typeof location !== 'undefined' && new URLSearchParams(location.search).get('objInk') === 'heavy' ? HEAVY : LIGHT;

/** A tag's letters' strength on film (a fill there is laid at its own alpha, flat: at 1 the stencil read as heavy as
 * round 2's). */
const FILM_LETTERS = 0.55;

/** A train's chevrons, cut out of the acetate (the owner's "cutout arrows"): each one's length along the way and half
 * width (its centre line's, m), its arms' thickness square across them, m, the gap from one to the next, m, how fast they slide, m/s (calm: a 1.5 km push in
 * about a minute), how far they fade in at the start and out at the end, m, and their ink's strength. */
export const CHEVRON = { lengthM: 48, halfM: 34, armM: 9, everyM: 150, speedMps: 24, fadeM: 180, alpha: 0.8 } as const;

/** How many points a hand-rounded line lays between two of its given points (a closed outline's, an arrow's path's). */
const SMOOTH_STEPS = 6;

/** The ink's colour by its name. */
const RGB = { ours: GEL_OURS_INK, theirs: GEL_THEIRS_INK, black: BLACK_INK } as const;

/** A felt-tip stroke of `metres` m in ink `rgb` (thrown light: it only darkens, its felt uneven). */
const stroke = (rgb: string, metres: number, look: Look): Ink => ({ ...thrown(rgb, rgb === BLACK_INK ? look.black : look.alpha, 0), pen: false, metres });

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

/** Objective `o`'s shapes in look `look`, its tag upright to a camera turned `az` (rad: written once for the opening
 * view). */
function markShapes(o: ObjectiveMark, az: number, look: Look): MarkShapes {
  const rgb = RGB[o.ink ?? 'ours'], outline = roundedLine(o.ring, true), h = (o.size ?? 120) * look.tagShare;
  const rx = Math.cos(az), ry = -Math.sin(az), ux = -ry, uy = rx, gap = h * look.lineGap;
  // (A light tag stands in its shape's middle, its tick just right of it; the heavy one where the mission puts them.)
  const mid: [number, number] = [o.ring.reduce((a, p) => a + p[0], 0) / o.ring.length, o.ring.reduce((a, p) => a + p[1], 0) / o.ring.length];
  const tag = look.isTagInside ? mid : o.tag, tickAt: [number, number] = look.isTagInside ? [mid[0] + rx * h * 4, mid[1] + ry * h * 4] : o.tick;
  const local = (u: number, v: number, c: readonly [number, number], s: number): Pt => ({ x: c[0] + (rx * u + ux * v) * s, y: c[1] + (ry * u + uy * v) * s });
  // (The tick as a hand draws it: down to its foot, then the long stroke up to the right.)
  const tick = roundedLine([[-0.45, 0.02], [-0.12, -0.36], [0.55, 0.5]].map(([u, v]) => { const p = local(u!, v!, tickAt, 2 * h); return [p.x, p.y] as [number, number]; }), false);
  // (On film a fill keeps its own alpha, laid whole: the letters held to FILM_LETTERS so they stay light.)
  const letters = (c: string): Ink => ({ ...thrown(c, look.isFilm ? FILM_LETTERS : c === BLACK_INK ? look.black : look.alpha, 2), whole: true, ...(look.isFilm ? { film: true } : {}) });
  return {
    mark: o, outline, tint: trianglesOf(outline), ink: stroke(rgb, look.outlineM, look), fill: { rgb, alpha: look.tint, whole: true, keep: true, ...(look.isFilm ? { film: true } : {}) },
    nameAt: local(0, 1, tag, gap), verbAt: local(0, -1, tag, gap), px: h / CAP, nameInk: letters(BLACK_INK), verbInk: letters(rgb), tick, tickInk: stroke(rgb, look.tickM, look),
  };
}

/** A way along a rounded path: its points and how far along it each lies, m. */
interface Way { pts: Pt[]; at: Float64Array; length: number }

/** The way along `path` (the hand's rounding of its points). */
function wayOf(path: readonly (readonly [number, number])[]): Way {
  const pts = roundedLine(path, false), at = new Float64Array(pts.length);
  for (let k = 1; k < pts.length; k++) at[k] = at[k - 1]! + Math.hypot(pts[k]!.x - pts[k - 1]!.x, pts[k]!.y - pts[k - 1]!.y);
  return { pts, at, length: at[pts.length - 1] ?? 0 };
}

/** The place `d` m along way `w` and its heading there (a unit vector), into `out` (x, y, ux, uy). */
function placeOn(w: Way, d: number, out: Float64Array): void {
  let k = 1;
  while (k < w.pts.length - 1 && w.at[k]! < d) k++;
  const a = w.pts[k - 1]!, b = w.pts[k]!, span = w.at[k]! - w.at[k - 1]! || 1, t = Math.max(0, Math.min(1, (d - w.at[k - 1]!) / span)), l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  out[0] = a.x + (b.x - a.x) * t; out[1] = a.y + (b.y - a.y) * t; out[2] = (b.x - a.x) / l; out[3] = (b.y - a.y) / l;
}

/** How far along a way `length` m long the chevron `k` of its train lies at time `tS` (s), m (it slides on, CHEVRON's
 * pace, and wraps round to the start), and its strength there (0 to 1: faded in at the start, out at the end), into
 * `out` (d, strength). */
export function chevronAt(length: number, k: number, tS: number, out: Float64Array): Float64Array {
  const span = Math.max(CHEVRON.everyM, Math.ceil(length / CHEVRON.everyM) * CHEVRON.everyM), d = (((k * CHEVRON.everyM + tS * CHEVRON.speedMps) % span) + span) % span;
  const fade = Math.min(CHEVRON.fadeM, length / 3), strength = d > length ? 0 : Math.max(0, Math.min(1, d / fade, (length - d) / fade));
  out[0] = d; out[1] = strength;
  return out;
}

/** A chevron's six corners in its own frame (u along its way, v to its left), m: its centre line from the back of one
 * arm to the tip and back to the other's, each arm offset CHEVRON.armM / 2 square to either side, so both edges of an
 * arm run parallel (an even width all along it) and meet their twins at the tip on a mitre (the outer tip and the inner
 * corner crisp). In order: outer back, outer tip, outer back; inner back, inner corner, inner back. Made once. */
export const CHEVRON_CORNERS: readonly (readonly [number, number])[] = (() => {
  const h = CHEVRON.lengthM / 2, w = CHEVRON.halfM, d = CHEVRON.armM / 2, len = Math.hypot(2 * h, w);
  // (The top arm's way from its back (-h, w) to the tip (h, 0), and its outward normal; the bottom arm mirrors it.)
  const ux = (2 * h) / len, uy = -w / len, nx = -uy, ny = ux;
  // (Where an offset of the top arm's line by `o` crosses the axis v = 0: the tip's mitre.)
  const tipAt = (o: number) => -h + o * nx - ((w + o * ny) / uy) * ux;
  const outer = tipAt(d), inner = tipAt(-d);
  return [[-h + nx * d, w + ny * d], [outer, 0], [-h + nx * d, -w - ny * d], [-h - nx * d, -w + ny * d], [inner, 0], [-h - nx * d, w - ny * d]];
})();

/** The six corners of a chevron at (x, y) heading (ux, uy) (CHEVRON_CORNERS), into `out`. */
function chevronCorners(x: number, y: number, ux: number, uy: number, out: Pt[]): void {
  for (let k = 0; k < 6; k++) { const [u, v] = CHEVRON_CORNERS[k]!, p = out[k]!; p.x = x + ux * u - uy * v; p.y = y + uy * u + ux * v; }
}

/** How a chevron keeps clear of the buildings (the coordinator's ruling, 2026-12-20: a cutout must never sit on a roof,
 * drop down a wall or shift sideways, as a piece of film over the model houses did): the way's clearance read every
 * `stepM` m; a piece fades out once a building's reach comes within `fromM` m of its middle (its corners' reach and its
 * film's margin) and is whole again `rampM` m further off. */
const CLEAR = { stepM: 5, fromM: Math.hypot(CHEVRON.lengthM / 2, CHEVRON.halfM) + 8, rampM: 25 } as const;

/** Along the rounded way through `path`, every CLEAR.stepM m, how far the nearest of `buildings` lies, m (from its
 * middle less its reach). */
export function wayClearance(path: readonly (readonly [number, number])[], buildings: readonly { x: number; y: number; reach: number }[]): Float32Array {
  const w = wayOf(path), n = Math.floor(w.length / CLEAR.stepM) + 1, out = new Float32Array(n).fill(Infinity), at = new Float64Array(4);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of w.pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  const near = buildings.filter(b => b.x > x0 - 200 && b.x < x1 + 200 && b.y > y0 - 200 && b.y < y1 + 200);
  for (let k = 0; k < n; k++) {
    placeOn(w, k * CLEAR.stepM, at);
    for (const b of near) out[k] = Math.min(out[k]!, Math.hypot(b.x - at[0]!, b.y - at[1]!) - b.reach);
  }
  return out;
}

/** The share of a chevron's strength `d` m along a way whose clearance is `clear` (wayClearance): 0 over a building, 1
 * clear of every one. */
export function clearShare(clear: Float32Array, d: number): number {
  const c = clear[Math.max(0, Math.min(clear.length - 1, Math.round(d / CLEAR.stepM)))]!;
  return Math.max(0, Math.min(1, (c - CLEAR.fromM) / CLEAR.rampM));
}

/** The objectives' ink of a battle on `plan` (none: it draws nothing), its tags upright to a camera turned `az`, in look
 * `look` (`?objInk=heavy` the round 2 mock's; else the light one). */
export function createObjectiveInk(plan: ObjectivesPlan | undefined, az: number, look: Look = LOOK) {
  const marks = (plan?.marks ?? []).map(o => markShapes(o, az, look));
  const arrows = (plan?.arrows ?? []).map(a => ({ arrow: a, outline: look.isTrain ? [] : arrowOutline(a), ink: stroke(RGB[a.side], a.half >= 65 ? look.arrowM : look.thinArrowM, look), way: wayOf(a.path), rgb: RGB[a.side] }));
  const turn = -az, score = stroke(GEL_THEIRS_INK, look.scoreM, look), done: boolean[] = marks.map(() => false), threatened: number[] = [];
  /** A chevron's corners and its two arms' triangles, and its place on its way (written in place each chevron). */
  const corners: Pt[] = Array.from({ length: 6 }, () => ({ x: 0, y: 0 })), c = corners;
  const arms: Pt[] = [c[0]!, c[1]!, c[4]!, c[0]!, c[4]!, c[5]!, c[1]!, c[2]!, c[3]!, c[1]!, c[3]!, c[4]!], place = new Float64Array(4), slot = new Float64Array(2);
  /** Each chevron's ink by its strength's step (made once: a fade in ten steps). */
  const chevronInks = new Map<string, Ink[]>();
  const chevronInk = (rgb: string, strength: number): Ink => {
    let row = chevronInks.get(rgb);
    if (!row) { row = Array.from({ length: 11 }, (_, k) => ({ rgb, alpha: (CHEVRON.alpha * k) / 10, whole: true, keep: true, ...(look.isFilm ? { film: true } : {}) })); chevronInks.set(rgb, row); }
    return row[Math.round(strength * 10)]!;
  };
  /** Each stretch's over-scoring, by stretch (made at its first threat: the hold lines never move). */
  const zigzags = new Map<number, Pt[]>();
  const zigzagAt = (s: Battle, k: number): Pt[] | null => {
    const f = s.cfg.front;
    if (!f) return null;
    let z = zigzags.get(k);
    if (!z) { const d = startOf(f, k), l = leftOf(f, k); z = zigzagOf(pointOf(f, d, l), pointOf(f, d, l + f.width), look.zigM, look.zigStepM); zigzags.set(k, z); }
    return z;
  };
  /** Each arrow's clearance along its way (by its index; made at its first draw: the buildings never move). */
  const clearances = new Map<number, Float32Array>();
  /** Arrow `a`'s (the `k`-th) train in battle `s` at time `tS`, s: each chevron on its way, faded at the ends, and faded
   * out while it would lie over a building (wayClearance). */
  const train = (layer: MarkLayer, s: Battle, a: (typeof arrows)[number], index: number, tS: number) => {
    let clear = clearances.get(index);
    if (!clear) { clear = wayClearance(a.arrow.path, s.cfg.structures ?? []); clearances.set(index, clear); }
    const n = Math.max(1, Math.ceil(a.way.length / CHEVRON.everyM));
    for (let k = 0; k < n; k++) {
      chevronAt(a.way.length, k, tS, slot);
      const strength = slot[1]! * clearShare(clear, slot[0]!);
      if (strength < 0.05) continue;
      placeOn(a.way, slot[0]!, place);
      chevronCorners(place[0]!, place[1]!, place[2]!, place[3]!, corners);
      layer.ground.fill(arms, chevronInk(a.rgb, strength));
    }
  };
  return {
    /** Battle `s`'s objectives laid on `layer` (the module's note) at the page's time `nowMs` (the trains' slide: the
     * picture's own clock, so they slide on while the battle is paused), each staged done or not by `staged` where it
     * gives one (the shot tools' pictures, window.__strike.stageObjectives), else by the rules' state. */
    draw(layer: MarkLayer, s: Battle, staged: readonly boolean[] | null, nowMs: number): void {
      if (!marks.length && !arrows.length) return;
      for (let k = 0; k < marks.length; k++) done[k] = staged?.[k] ?? isObjectiveDone(s, marks[k]!.mark);
      // (The tints first, under every stroke; then the arrows, the outlines, the over-scoring, the tags and ticks.)
      for (const m of marks) layer.ground.fill(m.tint, m.fill);
      for (const a of arrows) {
        if (a.arrow.until !== undefined && done[a.arrow.until]) continue;
        if (look.isTrain) train(layer, s, a, arrows.indexOf(a), nowMs / 1000);
        else layer.ground.polyline(a.outline, a.ink);
      }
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
