/**
 * The moving front's river (a video game's rules; src/rules/front.ts, "The river"; the Geisa campaign plan's G7 and
 * G10): a river of the area (src/area/area.ts River: the Ulster, not its streams and ditches) is an obstacle to both
 * sides' tanks at the front.
 *
 * - **No tank enters it:** the river's cells of the front's ground (src/rules/frontGround.ts) can neither be stood on
 *   nor driven over. Where a road of the area crosses it by a bridge (the network's `bridge`), the bridge's cells can
 *   be driven over (never stood on), so a tank whose place lies on the other bank drives there over a bridge, the
 *   nearest by its way: the tanks of both sides funnel to the bridges (`wayOver`, src/rules/frontGround.ts).
 * - **A line stops on the bank:** on a stretch the river crosses, our line goes no further than the near bank
 *   (`Bank.near`, `ROOM_M` short of the water along the stretch's middle), and the enemy's line no nearer us than the
 *   far bank, unless a bridge crosses the river within that stretch: there the line goes on, its tanks over the
 *   bridge.
 * - **A foothold widens** (the Geisa campaign's mission 4): once a stretch's line stands across the river (on its far
 *   bank, over its bridge), a stretch beside it without a bridge may cross too: its line goes on over the water and
 *   its tanks drive over their neighbour's bridge to their places on the far bank (`isWidened`). So the line widens
 *   from a bridgehead stretch by stretch, never over the water where no stretch beside stands across.
 * - **A far edge that follows the bank** (a mission's `front.edge: "river"`): every stretch's far edge is the near
 *   bank where the river crosses it (the strip's own far edge where it does not), bridge or no bridge. The mission is
 *   won when our line stands on the bank along its length. Named one a stretch (`isRiverEdge`), a `strip` stretch
 *   keeps the strip's far edge and crosses by its bridge, while its `river` neighbours stop on their banks and are
 *   never widened (ULSTER's bridgehead on the northern road).
 *
 * - **The arrivals:** a tank on its road never drives over a bridge its line has not crossed (it leaves the road at
 *   the bridge's end, `isBridgeAhead`); every tank's place is on its own line's bank (`bankOf`); the enemy's columns
 *   no longer feed a stretch where our line already stands on the bank with no way on (`isOnBank`).
 * - **A bridge a call has brought down** (a mission's destructible `bridges`, src/rules/bridges.ts) re-routes the
 *   columns on their roads as before. The front's ground is read once at the battle's start, so the line's tanks
 *   would still cross where it stood: no front mission names a destructible bridge yet, and the two rules are to be
 *   joined when one does.
 *
 * The cue is the world's own: the water, the bridge, and the units converging on it and crossing in file (the
 * enemy's columns by their road, his line's tanks falling back). No unit crosses the water anywhere else. The zones
 * stop at their units' own bank, over a bridge by its width (the picture's view of these rivers and bridges:
 * src/ui/zoneBanks.ts). No dice. Pure.
 *
 * @module
 */
import type { River, Road } from '../area/area';
import type { XY } from './pattern';
import { acrossOf, depthOf, frameOf, leftOf, pointOf, type FrontPlan, type FrontSpec } from './frontFrame';

/** The area's water as the front reads it: its rivers, and its roads (those flagged `bridge` cross water). */
export interface Water { rivers: readonly River[]; roads: readonly Road[] }

/** A bridge over a river on the front's ground: its two ends on the road, each on its bank clear of the river's
 * cells, m (`a` the end nearer our edge), and its road's width, m. */
export interface Bridge { a: XY; b: XY; width: number }

/** Where the river crosses a stretch along its middle: the near bank and the far bank, m along the strip (each
 * `ROOM_M` clear of the water), and whether a bridge crosses the river within the stretch. */
export interface Bank { near: number; far: number; isBridged: boolean }

/** The cells of a front's ground (src/rules/frontGround.ts FrontGround's frame). */
interface Cells { d0: number; a0: number; cell: number; nd: number; na: number }

/** How far from the water's edge a line stands on its bank, m. */
const ROOM_M = 15;
/** How far apart a stretch's middle and a bridge's road are read, m. */
const STEP_M = 5;
/** How near a river's edge a bridge's road must come to be a bridge over it, m. */
const NEAR_M = 5;
/** A cell is the river's when its middle is within this many cells of the water (so no way leaks between two of its
 * cells), and a bridge's when within this many of the bridge's road. */
const REACH = { wet: 0.71, span: 0.75 } as const;

/** How far (x, y) is from the line through `pts`, m. */
function gapToLine(pts: readonly (readonly [number, number])[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!, b = pts[i]!, dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y));
  }
  return best;
}

/** How far (x, y) is from the nearest river's edge, m (under 0: in the water; Infinity with no river). */
function riverGap(rivers: readonly River[], x: number, y: number): number {
  let best = Infinity;
  for (const r of rivers) best = Math.min(best, gapToLine(r.pts, x, y) - r.width / 2);
  return best;
}

/** Which bank of the nearest river (x, y) is on: 1 to the left of the way the river's line runs there, -1 to its
 * right (0 with no river). Two places with different answers have the river between them. */
export function bankOf(rivers: readonly River[], x: number, y: number): 1 | 0 | -1 {
  let best = Infinity, side: 1 | 0 | -1 = 0;
  for (const r of rivers) for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1]!, b = r.pts[i]!, dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    const gap = Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y);
    if (gap < best) { best = gap; side = dx * (y - a[1]) - dy * (x - a[0]) >= 0 ? 1 : -1; }
  }
  return side;
}

/** Whether (x, y) is on the water of one of `rivers` or within `room` m of it (on a bridge, or at its very end): no
 * tank leaves its road there (src/rules/frontArrive.ts joinFront), so it never drives off a bridge into the river. */
export function isByWater(rivers: readonly River[] | undefined, x: number, y: number, room: number): boolean {
  return !!rivers?.length && riverGap(rivers, x, y) <= room;
}

/** Whether the straight way from `a` to `b` crosses the water of one of `rivers` (read every STEP_M; a bridge's road
 * of `bridges` within its width is dry): a tank never drives it (src/rules/frontBound.ts takeSpot). */
export function isOverWater(rivers: readonly River[] | undefined, bridges: readonly Bridge[] | undefined, a: XY, b: XY): boolean {
  if (!rivers?.length) return false;
  const far = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.ceil(far / STEP_M));
  for (let k = 0; k <= n; k++) {
    const x = a.x + ((b.x - a.x) * k) / n, y = a.y + ((b.y - a.y) * k) / n;
    if (riverGap(rivers, x, y) > 0) continue;
    if (!bridges?.some(br => gapToLine([[br.a.x, br.a.y], [br.b.x, br.b.y]], x, y) <= br.width)) return true;
  }
  return bankOf(rivers, a.x, a.y) !== bankOf(rivers, b.x, b.y);
}

/** Whether a tank on its road at `p`, bound for a line `line` m along strip `f`, must leave the road here: it has
 * come to the end of a bridge (within `reach` m of it) and its line lies on this side of the river. So no arrival
 * drives over a bridge its line has not crossed. */
export function isBridgeAhead(f: FrontPlan, bridges: readonly Bridge[] | undefined, p: XY, line: number, reach: number): boolean {
  if (!bridges) return false;
  const q = frameOf(f), depth = depthOf(f, q, p.x, p.y);
  for (const br of bridges) {
    const mid = depthOf(f, q, (br.a.x + br.b.x) / 2, (br.a.y + br.b.y) / 2), end = depth < mid ? br.a : br.b;
    if (Math.hypot(end.x - p.x, end.y - p.y) <= reach && (line < mid) === (depth < mid)) return true;
  }
  return false;
}

/** The rivers' parts near strip `f`'s cells `g` (each river cut to the points within `reach` m of the cells' box and
 * their neighbours: a long river costs nothing far from the front). */
function riversNear(f: FrontPlan, g: Cells, rivers: readonly River[], reach: number): River[] {
  const q = frameOf(f), d1 = g.d0 + g.nd * g.cell, a1 = g.a0 + g.na * g.cell;
  const isNear = (p: readonly [number, number]): boolean => { const d = depthOf(f, q, p[0], p[1]), a = acrossOf(f, q, p[0], p[1]); return d > g.d0 - reach && d < d1 + reach && a > g.a0 - reach && a < a1 + reach; };
  const out: River[] = [];
  for (const r of rivers) {
    let run: [number, number][] = [];
    r.pts.forEach((p, i) => {
      if (isNear(p) || (i > 0 && isNear(r.pts[i - 1]!)) || (i < r.pts.length - 1 && isNear(r.pts[i + 1]!))) run.push(p);
      else if (run.length) { if (run.length > 1) out.push({ width: r.width, pts: run }); run = []; }
    });
    if (run.length > 1) out.push({ width: r.width, pts: run });
  }
  return out;
}

/** Where road `road` crosses a river of `rivers` (the place on it nearest the water, read every STEP_M), and the way
 * it runs there (a unit vector); null when it comes no nearer a river than NEAR_M. */
function crossingOf(road: Road, rivers: readonly River[]): { at: XY; ux: number; uy: number } | null {
  let best: { at: XY; ux: number; uy: number } | null = null, least = NEAR_M;
  for (let i = 1; i < road.pts.length; i++) {
    const a = road.pts[i - 1]!, b = road.pts[i]!, far = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = Math.ceil(far / STEP_M);
    for (let k = 0; k <= n; k++) {
      const x = a[0] + ((b[0] - a[0]) * k) / n, y = a[1] + ((b[1] - a[1]) * k) / n, gap = riverGap(rivers, x, y);
      if (gap < least) { least = gap; best = { at: { x, y }, ux: (b[0] - a[0]) / far, uy: (b[1] - a[1]) / far }; }
    }
  }
  return best;
}

/** The river on the cells `g` of strip `f`'s ground: the cells that are its water (`wet`), those of the bridges over
 * it (`span`: over the water and a cell onto each bank), the bridges, and the rivers' parts near the cells. */
export function riverCells(f: FrontPlan, g: Cells, water: Water): { wet: number[]; span: number[]; bridges: Bridge[]; rivers: River[] } {
  const q = frameOf(f), rivers = riversNear(f, g, water.rivers, 2 * g.cell), wet: number[] = [], span: number[] = [], bridges: Bridge[] = [];
  if (!rivers.length) return { wet, span, bridges, rivers };
  const widest = Math.max(...rivers.map(r => r.width));
  for (const road of water.roads) {
    const c = road.bridge ? crossingOf(road, rivers) : null;
    if (!c || bridges.some(b => Math.hypot((b.a.x + b.b.x) / 2 - c.at.x, (b.a.y + b.b.y) / 2 - c.at.y) < g.cell)) continue;
    const half = widest / 2 + (REACH.wet + 1.5) * g.cell, a = { x: c.at.x - c.ux * half, y: c.at.y - c.uy * half }, b = { x: c.at.x + c.ux * half, y: c.at.y + c.uy * half };
    bridges.push(depthOf(f, q, a.x, a.y) <= depthOf(f, q, b.x, b.y) ? { a, b, width: road.width } : { a: b, b: a, width: road.width });
  }
  for (let i = 0; i < g.nd; i++) for (let j = 0; j < g.na; j++) {
    const p = pointOf(f, g.d0 + (i + 0.5) * g.cell, g.a0 + (j + 0.5) * g.cell);
    if (bridges.some(b => gapToLine([[b.a.x, b.a.y], [b.b.x, b.b.y]], p.x, p.y) <= REACH.span * g.cell)) span.push(i * g.na + j);
    else if (riverGap(rivers, p.x, p.y) <= REACH.wet * g.cell) wet.push(i * g.na + j);
  }
  return { wet, span, bridges, rivers };
}

/** Where the river crosses each stretch of strip `f` (null: it does not): along the stretch's middle, the first water
 * from our edge; `bridges` are the front's ground's. */
export function banksOf(f: FrontPlan, water: Water, bridges: readonly Bridge[]): (Bank | null)[] {
  const q = frameOf(f);
  return Array.from({ length: f.stretches }, (_, k) => {
    const left = leftOf(f, k);
    let near = -1, far = -1;
    for (let d = 0; d <= q.length && (near < 0 || far === d - STEP_M); d += STEP_M) {
      const p = pointOf(f, d, left + f.width / 2);
      if (riverGap(water.rivers, p.x, p.y) > 0) continue;
      if (near < 0) near = d;
      far = d;
    }
    if (near < 0) return null;
    const isBridged = bridges.some(b => { const a = acrossOf(f, q, (b.a.x + b.b.x) / 2, (b.a.y + b.b.y) / 2); return a >= left && a < left + f.width; });
    return { near: Math.max(0, near - ROOM_M), far: far + ROOM_M, isBridged };
  });
}

/** Whether stretch `k` (no bridge within it) is widened: a stretch beside it already stands across the river (its
 * line, of `lines`, on its own far bank), so this one's tanks cross by that stretch's bridge and its line may go on
 * over the water. A foothold beyond a bridge so widens stretch by stretch. False without the lines. */
function isWidened(f: FrontSpec, k: number, lines?: readonly number[]): boolean {
  if (!lines || (Array.isArray(f.edge) && isRiverEdge(f, k))) return false;
  for (let j = k - 1; j <= k + 1; j += 2) { const bank = f.banks?.[j]; if (bank && lines[j]! >= bank.far) return true; }
  return false;
}

/** How far along the strip stretch `k`'s line may go, m: the strip's far edge less `won` (and no further than the
 * limit of advance, src/rules/frontLimit.ts limitsOf); the near bank where the
 * river crosses the stretch and either the mission's far edge follows the river, or no bridge crosses there and no
 * stretch beside it stands across (isWidened, of the lines `lines`). */
export function topOf(f: FrontSpec, k: number, lines?: readonly number[]): number {
  const top = Math.min(frameOf(f).length - f.won, f.limits?.[k] ?? Infinity), bank = f.banks?.[k];
  return bank && (isRiverEdge(f, k) || (!bank.isBridged && !isWidened(f, k, lines))) ? Math.min(top, bank.near) : top;
}

/** Whether stretch `k`'s far edge follows the river (the mission's `front.edge`: for the whole front, or one a
 * stretch). */
export function isRiverEdge(f: Pick<FrontPlan, 'edge'>, k: number): boolean {
  return Array.isArray(f.edge) ? f.edge[k] === 'river' : f.edge === 'river';
}

/** Whether our line on stretch `k` stands on the river's near bank with no way on (its top is the bank, topOf, of
 * the lines `lines`): the fight for that stretch is over, the water between the two lines. The enemy's columns feed
 * the other stretches. */
export function isOnBank(f: FrontSpec, k: number, lines: readonly number[]): boolean {
  const top = topOf(f, k, lines);
  return top < frameOf(f).length - f.won && lines[k]! >= top - 1;
}

/** Stretch `k`'s line moved from `was` toward `next`, m along the strip, as the river lets it (the module's note):
 * our line never past its top (of the lines `lines`, as they stood before the step's moves), and where no bridge
 * crosses the river within the stretch and it is not widened, the enemy's line (a gap beyond ours) never back over
 * the water from the far bank. */
export function atRiver(f: FrontSpec, k: number, was: number, next: number, lines?: readonly number[]): number {
  const bank = f.banks?.[k], to = Math.min(next, Math.max(was, topOf(f, k, lines)));
  return bank && !bank.isBridged && !isWidened(f, k, lines) && was + f.theirs.gap >= bank.far ? Math.max(to, Math.min(was, bank.far - f.theirs.gap)) : to;
}
