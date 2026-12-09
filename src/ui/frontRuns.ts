/**
 * The moving front's line beyond the battle (in the strike video game; the owner on the try-outs: "I have no idea why
 * the green front line starts and ends where it does", then: "Make the frontline extend as far as the eye can see").
 * The battle's stretches are one sector of a long front: past the last stretch at each end the line runs on the way
 * it runs there, to the edge of the area, with our side's ground tinted behind it (src/ui/frontMarks.ts draws both,
 * calmer than the fought stretches: no flow marks out there).
 *
 * - **One curve with the battle's line:** the run leaves the end stretch's end the way the line runs there (no
 *   corner). Out there the front stands where it stood at the start; as the end stretch goes forward or back, the run
 *   swings from the stretch's end back onto that standing line over `blend` m (longer for a long way: `slope` m a
 *   metre), an S with no corner at either end. So it follows the battle's line as that moves, with nothing to snap.
 * - **Ground sense:** over the sea or a lake neither line nor tint is drawn: the line stops at the shore and takes
 *   up again on the land beyond; water narrower than `bridge` m (a river, a pond) is crossed, land narrower than
 *   `islet` m (a mole, an islet) is left out. The tint reaches back from the line to our edge's own line, or to the water before it.
 * - **Cheap:** `frontRunner` keeps each end's run and works it out again only when that end has moved; a run is a few
 *   segments and triangles in the marks' own upload.
 *
 * It draws the rules' state and decides nothing (docs/HOUSE-RULES.md 1): no tank stands out there and no rule reads it.
 *
 * @module
 */
import { LAND } from '../area/area';
import { depthOf, frameOf, leftOf, onStretch, pointOf, type FrontPlan } from '../rules/frontFrame';
import type { XY } from '../rules/pattern';
import type { Pt } from '../render/marks/markLayer';

/** The runs' numbers: the step along a run at which its ground is read, m; the length over which a run swings back
 * onto the standing line, m, and how many metres of it a metre of the end's way takes at the least; the widest water
 * crossed and the narrowest land drawn, m; the step between the swing's points, m; the step along a run and back from
 * it at which the tint reads its ground, m; and a shore found to this, m. */
export const RUN = { step: 10, blend: 300, slope: 3, bridge: 110, islet: 150, curve: 25, tint: 30, back: 10, shore: 1, shy: 25 } as const;

/** A rectangle of the area's frame, m (Area.extent). */
interface Box { x0: number; y0: number; x1: number; y1: number }

/** One end's run: its line's pieces (one a stretch of land), how many points of the first make its join with the
 * battle's line's end (the swing's; 0 when water parts the two), and the tint's triangles behind them. */
export interface FrontRun { lines: Pt[][]; join: number; tint: Pt[] }

/** What a run is worked out from: the battle's line's end, the way the line runs on from it and the way to the enemy
 * (unit vectors, square to each other), how far toward the enemy the end stands past the standing line, m (negative:
 * pushed back), and how far behind the standing line our edge's line lies, m. */
export interface RunFrom { end: XY; way: Pt; toward: Pt; past: number; depth: number }

/** Whether the land class `land` is open water: sea, lake or pond (null, off the ground's data: not). */
export const isOpenWater = (land: number | null): boolean => land === LAND.sea || land === LAND.lake || land === LAND.pond;

/** The S's share at `t` of its length (0 to 1): flat and unbent at both ends. */
const eased = (t: number): number => (t >= 1 ? 1 : t * t * t * (t * (6 * t - 15) + 10));

/** The run's point `s` m along it: on from the end, swung back onto the standing line over the swing's length. */
function runPoint(from: RunFrom, s: number): Pt {
  const back = from.past * eased(s / swingOf(from));
  return { x: from.end.x + from.way.x * s - from.toward.x * back, y: from.end.y + from.way.y * s - from.toward.y * back };
}

/** The length of the run's swing back onto the standing line, m. */
const swingOf = (from: RunFrom): number => Math.max(RUN.blend, Math.abs(from.past) * RUN.slope);

/** The stretches of the run over land, each from and to, m along it: read every `RUN.step` out to the edge of
 * `extent`, each shore found to `RUN.shore`, narrow water crossed and narrow land left out. */
function landOf(from: RunFrom, isWater: (x: number, y: number) => boolean, extent: Box): [number, number][] {
  const wet = (s: number): boolean => { const p = runPoint(from, s); return isWater(p.x, p.y); };
  const inside = (s: number): boolean => { const p = runPoint(from, s); return p.x >= extent.x0 && p.x <= extent.x1 && p.y >= extent.y0 && p.y <= extent.y1; };
  /** The shore between `dry` and `water`, m along the run. */
  const shore = (dry: number, water: number): number => { let a = dry, b = water; while (Math.abs(b - a) > RUN.shore) { const m = (a + b) / 2; if (wet(m)) b = m; else a = m; } return a; };
  const runs: [number, number][] = [];
  let start = wet(0) ? -1 : 0, s = 0;
  for (; inside(s + RUN.step); s += RUN.step) {
    const isWet = wet(s + RUN.step);
    if (start < 0 && !isWet) start = shore(s + RUN.step, s);
    else if (start >= 0 && isWet) { runs.push([start, shore(s, s + RUN.step)]); start = -1; }
  }
  if (start >= 0) runs.push([start, s]);
  const joined: [number, number][] = [];
  for (const r of runs) { const last = joined[joined.length - 1]; if (last && r[0] - last[1] < RUN.bridge) last[1] = r[1]; else joined.push(r); }
  // (The land the battle's line itself ends on is never left out, however short its way to the shore.)
  return joined.filter(r => r[0] === 0 || r[1] - r[0] >= RUN.islet);
}

/** The places `a` to `b` along a run, every `step` m out to `fine` m along it and only `b` after. */
function placesOf(a: number, b: number, step: number, fine: number): number[] {
  const out = [a];
  for (let s = (Math.floor(a / step) + 1) * step; s < Math.min(b, fine); s += step) out.push(s);
  out.push(b);
  return out;
}

/** The tint behind the land stretch `a` to `b` of the run, as triangles into `out`: at each place from the line back
 * to our edge's line, or to the first water on the way; where it reaches all the way on a straight run, one quad. */
function tintOf(from: RunFrom, a: number, b: number, isWater: (x: number, y: number) => boolean, out: Pt[]): void {
  const swing = swingOf(from), rows: { front: Pt; back: Pt; isWhole: boolean }[] = [];
  for (const s of placesOf(a, b, RUN.tint, Infinity)) {
    const front = runPoint(from, s), most = Math.max(0, from.depth + from.past * (1 - eased(s / swing)));
    let d = 0;
    while (d < most && !isWater(front.x - from.toward.x * Math.min(most, d + RUN.back), front.y - from.toward.y * Math.min(most, d + RUN.back))) d = Math.min(most, d + RUN.back);
    rows.push({ front, back: { x: front.x - from.toward.x * d, y: front.y - from.toward.y * d }, isWhole: d >= most && s >= swing });
  }
  for (let i = 0; i + 1 < rows.length;) {
    let j = i + 1;
    while (rows[i]!.isWhole && rows[j]!.isWhole && j + 1 < rows.length && rows[j + 1]!.isWhole) j++;
    const p = rows[i]!, q = rows[j]!;
    out.push(p.back, q.back, q.front, p.back, q.front, p.front);
    i = j;
  }
}

/** The run from `from` to the edge of `extent`, over the ground `isWater` reads (the module's note). */
export function frontRunOf(from: RunFrom, isWater: (x: number, y: number) => boolean, extent: Box): FrontRun {
  const land = landOf(from, isWater, extent), swing = swingOf(from), tint: Pt[] = [];
  for (const [a, b] of land) tintOf(from, a, b, isWater, tint);
  const places = land.map(([a, b]) => placesOf(a, b, RUN.curve, swing + RUN.curve));
  return { lines: places.map(row => row.map(s => runPoint(from, s))), join: land[0]?.[0] === 0 ? places[0]!.filter(s => s <= swing).length : 0, tint };
}

/** The eight ways round a point the shore is looked for (nearWater). */
const ROUND: readonly (readonly [number, number])[] = [[1, 0], [0.7, 0.7], [0, 1], [-0.7, 0.7], [-1, 0], [-0.7, -0.7], [0, -1], [0.7, -0.7]];

/** Whether (x, y) is open water or within `RUN.shy` m of it, by the land classes `classAt` reads: the classes are 30 m
 * cells, so the drawn shore may lie up to a cell's width inside the classes' own; the runs keep that far back, to end
 * on the beach rather than on the water. */
export function nearWater(classAt: (x: number, y: number) => number | null): (x: number, y: number) => boolean {
  return (x, y) => isOpenWater(classAt(x, y)) || ROUND.some(([dx, dy]) => isOpenWater(classAt(x + dx * RUN.shy, y + dy * RUN.shy)));
}

/** The battle's line's two ends as the runs read them: its stretches' first `a` and last `b`. */
interface Ends { stretches: readonly { a: XY; b: XY }[] }

/** The runs' maker for one battle on front `f`: `(view)` gives the two ends' runs (the left's, the right's) over the
 * ground `classAt` reads, to the edge of `extent`; each kept until its end moves. */
export function frontRunner(f: FrontPlan, classAt: (x: number, y: number) => number | null, extent: Box): (view: Ends) => FrontRun[] {
  const q = frameOf(f), isWater = nearWater(classAt), kept: ({ end: XY; run: FrontRun } | undefined)[] = [];
  // (A front still forming has no line yet, src/rules/frontMeet.ts: no runs either.)
  return view => (view.stretches.length ? [0, 1] : []).map(side => {
    const k = side ? f.stretches - 1 : 0, end = side ? view.stretches[view.stretches.length - 1]!.b : view.stretches[0]!.a, was = kept[side];
    if (was && was.end.x === end.x && was.end.y === end.y) return was.run;
    const depth = onStretch(f.ours.at, k), base = pointOf(f, depth, leftOf(f, k + side)), sign = side ? 1 : -1;
    const run = frontRunOf({ end: { x: end.x, y: end.y }, way: { x: q.rx * sign, y: q.ry * sign }, toward: { x: q.ux, y: q.uy }, past: depthOf(f, q, end.x, end.y) - depthOf(f, q, base.x, base.y), depth }, isWater, extent);
    kept[side] = { end: { x: end.x, y: end.y }, run };
    return run;
  });
}
