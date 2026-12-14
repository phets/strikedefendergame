/**
 * The rivers' courses on a patch (in the strike video game's terrain; the owner, 2026-12-13: the terrain "breaks and
 * does strange things in many points" all along the Ulster at Geisa). A river's map line is a few points 20 to 150 m
 * apart: drawn as it is, its water was a canal of straight reaches with sharp kinks, its bank levelled to whatever the
 * ground round each point gave, and its paint on the ground's 4 m mesh slid up and down the banks. Here each river of
 * the patch (the map's `river` lines, not its streams) becomes one course:
 *
 * - **its line:** the map's lines joined end to end, each corner rounded by an arc that strays at most `STRAY` m from the
 *   map's corner (the rules' river stays the map's: src/rules/frontRiver.ts reads the area's lines), resampled every
 *   `STEP` m;
 * - **its water's level:** under the lower of its two banks (the ground `BANK_AT` m out each side, the lowest of the
 *   samples), by `FREEBOARD`, smoothed along the course over `LEVEL_SMOOTH` m and never rising downstream (the river
 *   runs from its higher end to its lower), so the water is one surface that only falls;
 * - **its channel carved:** a bed `BED` m under the water to the water's edge, then a bank rising `BANK_SLOPE` m a metre
 *   to the ground round it, never under the water's level on the land side (no water standing above its banks).
 *
 * The courses go into patch.json (`rivers`): each its half width and its points (x, y, the water's level), which the
 * picture's water surface is laid along (src/render/ground/riverWater.ts) and the bridges over it stand on
 * (src/render/bridges). Pure.
 *
 * @module
 */

// (Types only: erased when node runs the bake, so the test's TypeScript reads this file without `.ts` imports.)
import type { Box, Raw } from './patchGrid';

/** How far a rounded corner may stray from the map's corner, m; the largest radius of a rounding, m. */
const STRAY = 4, MOST_RADIUS = 90;
/** The course's point spacing, m. */
export const STEP = 4;
/** How far out each bank's ground is read, m past the water's edge; how far under the lower bank the water lies, m. */
const BANK_AT = [3, 7, 11], FREEBOARD = 1.5;
/** Over how far along the course the level is smoothed, m. */
const LEVEL_SMOOTH = 60;
/** The bed under the water's level, m; the bank's rise, m a metre past the water's edge; the bank's lip rounded over, m. */
const BED = 0.9, BANK_SLOPE = 0.45, LIP = 1.2;
/** How far from the line the carving reaches, m past the half width (where no bank is higher than that, the ground is). */
const CARVE_REACH = 12;

/** A river's course: its half width, m, and its points every STEP m, each (x, y, level), the area's frame. */
export interface Course { half: number; pts: number[] }

/** The map's river lines in `raw` joined into chains (a line whose end lies within 3 m of another's start runs on into
 * it), as (x, y) pairs, each with its width. */
function chains(raw: Raw): { pts: number[]; width: number }[] {
  const lines = raw.tiles.flatMap(t => t.lines).filter(l => l.kind === 'river').map(l => {
    const xy: number[] = [];
    for (let k = 0; k < l.pts.length; k += 3) xy.push(l.pts[k]!, l.pts[k + 1]!);
    return { pts: xy, width: l.width === 20 ? 10 : l.width };
  });
  const near = (a: number[], ai: number, b: number[], bi: number) => Math.hypot(a[ai]! - b[bi]!, a[ai + 1]! - b[bi + 1]!) < 3;
  for (let joined = true; joined;) {
    joined = false;
    for (const a of lines) for (const b of lines) {
      if (a === b || !a.pts.length || !b.pts.length || !near(a.pts, a.pts.length - 2, b.pts, 0)) continue;
      a.pts.push(...b.pts.slice(2));
      a.width = Math.min(a.width, b.width);
      b.pts = [];
      joined = true;
    }
  }
  return lines.filter(l => l.pts.length >= 4);
}

/** Line `pts` (x, y pairs) with each inner corner rounded: an arc tangent to both legs that strays at most STRAY m from
 * the corner, its tangent points at most 45 % of either leg from it. */
export function rounded(pts: readonly number[]): number[] {
  const out = [pts[0]!, pts[1]!], n = pts.length / 2;
  for (let k = 1; k < n - 1; k++) {
    const px = pts[2 * k - 2]!, py = pts[2 * k - 1]!, cx = pts[2 * k]!, cy = pts[2 * k + 1]!, nx = pts[2 * k + 2]!, ny = pts[2 * k + 3]!;
    const l0 = Math.hypot(cx - px, cy - py), l1 = Math.hypot(nx - cx, ny - cy);
    const ax = (cx - px) / (l0 || 1), ay = (cy - py) / (l0 || 1), bx = (nx - cx) / (l1 || 1), by = (ny - cy) / (l1 || 1);
    const turn = Math.acos(Math.max(-1, Math.min(1, ax * bx + ay * by)));
    if (turn < 0.02 || !l0 || !l1) { out.push(cx, cy); continue; }
    // (An arc of radius r over a turn θ strays r (1 / cos(θ/2) − 1) from the corner; its tangent points lie r tan(θ/2) off.)
    const half = turn / 2, byStray = STRAY / (1 / Math.cos(half) - 1), r = Math.min(MOST_RADIUS, byStray, (0.45 * Math.min(l0, l1)) / Math.tan(half));
    const t = r * Math.tan(half), sx = cx - ax * t, sy = cy - ay * t;
    // (The arc's middle, from the first tangent point: its centre r to the inside.)
    const side = Math.sign(ax * by - ay * bx), ox = sx - ay * r * side, oy = sy + ax * r * side, a0 = Math.atan2(sy - oy, sx - ox);
    const steps = Math.max(2, Math.ceil((r * turn) / 2));
    for (let s = 0; s <= steps; s++) { const a = a0 + side * turn * (s / steps); out.push(ox + Math.cos(a) * r, oy + Math.sin(a) * r); }
  }
  out.push(pts[pts.length - 2]!, pts[pts.length - 1]!);
  return out;
}

/** Line `pts` (x, y pairs) resampled every STEP m. */
function resampled(pts: readonly number[]): number[] {
  const out = [pts[0]!, pts[1]!];
  let carry = STEP;
  for (let k = 2; k < pts.length; k += 2) {
    const ax = pts[k - 2]!, ay = pts[k - 1]!, bx = pts[k]!, by = pts[k + 1]!, len = Math.hypot(bx - ax, by - ay);
    let d = carry;
    for (; d <= len; d += STEP) out.push(ax + ((bx - ax) * d) / len, ay + ((by - ay) * d) / len);
    carry = d - len;
  }
  if (carry < STEP - 0.5) out.push(pts[pts.length - 2]!, pts[pts.length - 1]!);
  return out;
}

/** The river courses of `raw` that touch `box` (grown by 60 m), their lines only, each point's level 0. */
export function riverLines(raw: Raw, box: Box): Course[] {
  const grown = { x0: box.x0 - 60, y0: box.y0 - 60, x1: box.x0 + box.w + 60, y1: box.y0 + box.h + 60 };
  const isIn = (x: number, y: number) => x > grown.x0 && x < grown.x1 && y > grown.y0 && y < grown.y1;
  const out: Course[] = [];
  for (const c of chains(raw)) {
    const line = resampled(rounded(c.pts)), pts: number[] = [];
    // (Only the stretch inside the grown box, from its first point in to its last.)
    for (let k = 0; k < line.length; k += 2) if (isIn(line[k]!, line[k + 1]!)) pts.push(line[k]!, line[k + 1]!, 0);
    if (pts.length >= 6) out.push({ half: c.width / 2, pts });
  }
  return out;
}

/** Each course's level set from the ground `heightAt` (the module comment): under its lower bank by FREEBOARD, smoothed,
 * never rising downstream. */
export function setLevels(courses: readonly Course[], heightAt: (x: number, y: number) => number): void {
  for (const c of courses) {
    const n = c.pts.length / 3, raw = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1), dx = c.pts[3 * b]! - c.pts[3 * a]!, dy = c.pts[3 * b + 1]! - c.pts[3 * a + 1]!, len = Math.hypot(dx, dy) || 1;
      const ux = -dy / len, uy = dx / len, x = c.pts[3 * k]!, y = c.pts[3 * k + 1]!;
      let low = Infinity;
      for (const out of BANK_AT) for (const side of [-1, 1]) low = Math.min(low, heightAt(x + ux * side * (c.half + out), y + uy * side * (c.half + out)));
      raw[k] = low - FREEBOARD;
    }
    // (A running mean over LEVEL_SMOOTH m, then the running least from the higher end.)
    const w = Math.round(LEVEL_SMOOTH / STEP / 2), mean = new Float64Array(n);
    for (let k = 0; k < n; k++) { let s = 0, m = 0; for (let j = Math.max(0, k - w); j <= Math.min(n - 1, k + w); j++) { s += raw[j]!; m++; } mean[k] = s / m; }
    // (Then the nearest levels that never rise downstream, a least-squares fit: a dip is shared with its neighbours, not
    // carried all the way down as a running least would.)
    const isUpFirst = mean[0]! >= mean[n - 1]!, down = Array.from({ length: n }, (_, s) => mean[isUpFirst ? s : n - 1 - s]!), fit = falling(down);
    for (let s = 0; s < n; s++) c.pts[3 * (isUpFirst ? s : n - 1 - s) + 2] = Math.round(fit[s]! * 100) / 100;
  }
}

/** The non-rising sequence nearest `v` in least squares (pool adjacent violators). */
export function falling(v: readonly number[]): number[] {
  const blocks: { sum: number; n: number }[] = [];
  for (const x of v) {
    blocks.push({ sum: x, n: 1 });
    // (A block higher than the one before it breaks the fall: the two pooled.)
    while (blocks.length > 1 && blocks.at(-1)!.sum / blocks.at(-1)!.n > blocks.at(-2)!.sum / blocks.at(-2)!.n) { const b = blocks.pop()!; blocks.at(-1)!.sum += b.sum; blocks.at(-1)!.n += b.n; }
  }
  return blocks.flatMap(b => Array.from({ length: b.n }, () => b.sum / b.n));
}

/** The nearest point of the courses to (x, y): its distance, m, the water's level there, the course's half width and
 * the point itself (px, py); null past `reach` m from every course. */
export function nearestCourse(courses: readonly Course[], x: number, y: number, reach: number): { d: number; level: number; half: number; px: number; py: number } | null {
  let best: { d: number; level: number; half: number; px: number; py: number } | null = null;
  for (const c of courses) for (let k = 3; k < c.pts.length; k += 3) {
    const ax = c.pts[k - 3]!, ay = c.pts[k - 2]!, bx = c.pts[k]!, by = c.pts[k + 1]!;
    if (Math.abs(x - ax) > reach + STEP || Math.abs(y - ay) > reach + STEP) continue;
    const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    const d = Math.hypot(ax + dx * t - x, ay + dy * t - y);
    if (d <= reach && (!best || d < best.d)) best = { d, level: c.pts[k - 1]! + (c.pts[k + 2]! - c.pts[k - 1]!) * t, half: c.half, px: ax + dx * t, py: ay + dy * t };
  }
  return best;
}

/** The smooth least of `a` and `b`, rounded over `k`. */
function softMin(a: number, b: number, k: number): number {
  const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (b - a)) / k));
  return b + (a - b) * h - k * h * (1 - h);
}

/** The channels of `courses` carved into `heights` (`step` m cells, `n` a row, `ny` rows, from box's corner): the bed
 * BED m under the water to its edge, the bank rising BANK_SLOPE m a metre to the ground, the land side never under the
 * water's level. */
export function carveCourses(courses: readonly Course[], box: Box, heights: Float32Array, n: number, ny: number, step: number): void {
  // (Each cell's nearest course point: its distance, level and half width, segment by segment over the cells near it.)
  const dist = new Float32Array(n * ny).fill(Infinity), level = new Float32Array(n * ny), half = new Float32Array(n * ny);
  for (const co of courses) {
    const r = co.half + CARVE_REACH;
    for (let k = 3; k < co.pts.length; k += 3) {
      const ax = co.pts[k - 3]!, ay = co.pts[k - 2]!, bx = co.pts[k]!, by = co.pts[k + 1]!, dx = bx - ax, dy = by - ay, d2 = dx * dx + dy * dy || 1;
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - r - box.x0) / step)), i1 = Math.min(n - 1, Math.ceil((Math.max(ax, bx) + r - box.x0) / step));
      const j0 = Math.max(0, Math.floor((Math.min(ay, by) - r - box.y0) / step)), j1 = Math.min(ny - 1, Math.ceil((Math.max(ay, by) + r - box.y0) / step));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = box.x0 + i * step, y = box.y0 + j * step, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / d2));
        const d = Math.hypot(ax + dx * t - x, ay + dy * t - y), c = j * n + i;
        if (d - co.half < dist[c]! - half[c]!) { dist[c] = d; half[c] = co.half; level[c] = co.pts[k - 1]! + (co.pts[k + 2]! - co.pts[k - 1]!) * t; }
      }
    }
  }
  for (let c = 0; c < n * ny; c++) {
    const at = { d: dist[c]!, level: level[c]!, half: half[c]! };
    if (!(at.d <= at.half + CARVE_REACH)) continue;
    const edge = at.d - at.half;
    const cut = edge <= 0 ? at.level - BED : at.level - BED * Math.max(0, 1 - edge / 0.8) + BANK_SLOPE * edge;
    let h = softMin(heights[c]!, cut, LIP);
    // (Past the water's edge the land never lies under the water: it rises from the level as the bank would.)
    if (edge > 0.6) h = Math.max(h, at.level + 0.12 * Math.min(1, (edge - 0.6) / 1.5));
    heights[c] = h;
  }
}
