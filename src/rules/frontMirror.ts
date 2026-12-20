/**
 * The enemy's line at the start kept back from the border as far as ours (a video game's rules; src/rules/front.ts;
 * the owner, 2026-12-20, of ULSTER's start: "look at how several red units start across the border. They shouldn't.
 * In mission 1 we held the border. They should be as far away from the border as the blue units are"): on a front
 * whose mission says so (`front.theirs.back` `mirror`) and whose ground has a border (`front.fence`), each tank of the
 * enemy's line, and each vehicle that stands with it, takes its first place at least as far beyond the border, on his
 * side, as our tanks on its stretch stand short of it on ours, on average (`backOf`). Our zones and his then meet
 * on the border, or on his side of it. From then on the front's rules move both lines as ever (his attack comes over
 * the border; ours goes on into his ground).
 *
 * Pure; no dice.
 *
 * @module
 */
import { pointOf, type FrontSpec } from './frontFrame';

/** A line of points, m (the area's border.json lines). */
type Line = readonly (readonly [number, number])[];

/** How far the point (x, y) is from the border's lines `fence`, m, and on which side (written into GAP: `side` 1 on the
 * left of the nearest segment's way, -1 on its right). */
function gapOf(fence: readonly Line[], x: number, y: number): typeof GAP {
  GAP.m = Infinity; GAP.side = 1;
  for (const l of fence) for (let i = 1; i < l.length; i++) {
    const a = l[i - 1]!, b = l[i]!, dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    const d = Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y);
    if (d < GAP.m) { GAP.m = d; GAP.side = dx * (y - a[1]) - dy * (x - a[0]) >= 0 ? 1 : -1; }
  }
  return GAP;
}
const GAP = { m: 0, side: 1 as 1 | -1 };

/** How far the point (x, y) stands on our side of front `f`'s border, m (under 0: on the enemy's side); our side is
 * the side of our edge's middle. Infinity on a ground without a border. */
export function oursSideOf(f: FrontSpec, x: number, y: number): number {
  const fence = f.fence;
  if (!fence?.length) return Infinity;
  const edge = pointOf(f, 0, 0), ours = gapOf(fence, edge.x, edge.y).side, at = gapOf(fence, x, y);
  return at.m * (at.side === ours ? 1 : -1);
}

/** How far beyond the border the enemy's line keeps on each stretch at the start, m (the module's note): our tanks'
 * average distance short of it on that stretch (`ours`: their stretch and place), or of the whole line on a stretch
 * with none of ours. Undefined on a front that does not mirror, or on a ground without a border. */
export function backOf(f: FrontSpec, ours: readonly { stretch: number; x: number; y: number }[]): number[] | undefined {
  if (f.theirs.back !== 'mirror' || !f.fence?.length || !ours.length) return undefined;
  const sum = Array.from({ length: f.stretches }, () => 0), n = sum.map(() => 0);
  let all = 0;
  for (const t of ours) { const d = Math.max(0, oursSideOf(f, t.x, t.y)); sum[t.stretch]! += d; n[t.stretch]!++; all += d; }
  return sum.map((s, k) => (n[k] ? s / n[k]! : all / ours.length));
}

/** How far apart along the border its points are read for the zones' meeting (borderReach), m. */
const ALONG_M = 10;

/** The border's points near front `f`'s strip (every ALONG_M along its lines, within `reach` m of one of `ours`), each
 * with the distance to the nearest of our tanks `ours` (x, y, m): where his zone would first cross the border. */
export function borderReach(f: FrontSpec, ours: readonly { x: number; y: number }[], reach: number): number[] {
  const out: number[] = [];
  for (const l of f.fence ?? []) for (let i = 1; i < l.length; i++) {
    const a = l[i - 1]!, b = l[i]!, n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / ALONG_M));
    for (let j = 0; j < n; j++) {
      const x = a[0] + ((b[0] - a[0]) * j) / n, y = a[1] + ((b[1] - a[1]) * j) / n;
      let near = Infinity;
      for (const t of ours) near = Math.min(near, Math.hypot(t.x - x, t.y - y));
      if (near < reach * 4) out.push(x, y, near);
    }
  }
  return out;
}

/** Whether the enemy's tank may take the place (x, y) at the start on a front that keeps him back `back` m (backOf):
 * at least so far on his side of the border, and no nearer any point of the border within his zone's radius
 * (`radius`, m) than our nearest tank is (`reach`, borderReach): his zone (src/render/marks/frontZones.ts: each side's
 * nearer circle holds the ground) stops on the border or on his side of it. */
export function isBackFrom(f: FrontSpec, back: number, reach: readonly number[], radius: number, x: number, y: number): boolean {
  if (-oursSideOf(f, x, y) < back) return false;
  for (let i = 0; i < reach.length; i += 3) { const d = Math.hypot(reach[i]! - x, reach[i + 1]! - y); if (d < radius && d < reach[i + 2]!) return false; }
  return true;
}
