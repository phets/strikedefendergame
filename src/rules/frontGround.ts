/**
 * The moving front's ground as a tank crew reads it (a video game's rules; src/rules/front.ts, "Where a tank stands"
 * and "How a tank drives"): the strip and a margin round it cut into square cells, each with what it is worth to stand
 * on (a wood's edge, beside a house, a wood's inside, an open field with cover near) and what it costs to drive over
 * (never water, never a house), read once from the area's land classes and the battle's buildings; and the way a tank
 * drives from one place to another over it (`wayOn`: the cheapest over the cells, so it bends round a wood, a house
 * and a pond, and each tank's own taste bends it a little differently). Pure; no dice.
 *
 * @module
 */
import type { XY } from './pattern';
import type { Structure } from './buildings';
import { LAND } from '../area/area';
import type { River, Road } from '../area/area';
import { acrossOf, depthOf, frameOf, gapToPoint, pointOf, type FrontPlan, type FrontRules } from './frontFrame';
import { riverCells, type Bridge, type Water } from './frontRiver';

/** The front's ground in cells (`cell` m square), from `d0` m along the strip's axis and `a0` m across it, `nd` cells
 * along and `na` across (cell (i, j) is `worth[i * na + j]`): what each is worth to stand on (NO_STAND where no tank
 * may stand: water, a marsh, a house, off the area's data), and what a metre over it costs to drive (0: never; water,
 * a house, a river); the area's rivers near it and the bridges over them (src/rules/frontRiver.ts; none without a
 * river); and the cells of the streets between houses (1; openStreets: a place there is the cell's middle,
 * src/rules/frontSpots.ts; absent with none). */
export interface FrontGround { d0: number; a0: number; cell: number; nd: number; na: number; worth: Float32Array; pass: Float32Array; bridges?: Bridge[]; rivers?: River[]; streets?: Uint8Array;
  /** The cells past a holding stretch's hold line (1; src/rules/frontObjective.ts heldCells): our tanks' ways never
   * enter them, as a house. Absent on a front whose mission names no hold. */
  held?: Uint8Array;
  /** The cells beyond the limit of advance (1; src/rules/frontLimit.ts limitCells): our tanks neither stand on them nor
   * drive over them, as a house. Absent on a front without a limit. */
  limit?: Uint8Array }

/** A cell no tank may stand on (its `worth`). */
const NO_STAND = -1e9;
/** How far round the strip the cells reach, m: along its axis (the tanks that join leave their roads there) and
 * across it. */
const MARGIN = { depth: 260, across: 130 } as const;
/** What a cell is, as the crews read it. */
const KIND = { open: 0, wood: 1, water: 2, wet: 3, house: 4, built: 5, bridge: 6, wall: 7 } as const; // (wall: a street's cell inside a house's walls)
/** What a metre over a marsh and through a built-up place costs a tank on its way, against open ground's 1; how many times its ground's cost a cell ahead of the enemy's line costs his ways (src/rules/front.ts "The stand-off"); and how
 * much dearer than any way round it a cell is that no tank may enter (it is entered only to leave such a place). */
const COST = { wet: 4, built: 1.4, ahead: 40, never: 400 } as const;
/** How far from a house's clear room a tank still stands "beside" it, m. */
const BESIDE_M = 30;

/** How much further along the strip than across it a house's or a street's reach is looked for, as a share of it (a bent
 * strip's cells lean with the bend: src/rules/frontFrame.ts bendAt). */
const SLANT = 1.5;

/** What the land class `c` is to a tank (null: off the area's data, as water). */
function kindOf(c: number | null): number {
  if (c === null || c === LAND.lake || c === LAND.sea || c === LAND.pond) return KIND.water;
  if (c === LAND.forest || c === LAND.shrub) return KIND.wood;
  if (c === LAND.wetland) return KIND.wet;
  return c === LAND.urban ? KIND.built : KIND.open;
}

/** The front's ground for strip `f` with the battle's buildings `structures`: each cell's kind from `classAt` (the
 * area's land class at a point; all open ground without one), then its worth and its cost by the rules' numbers. With
 * the area's roads and rivers (`water`), a street between houses stays open to a tank (openStreets), its river's cells
 * are water and its bridges' cells a bridge (src/rules/frontRiver.ts). */
export function groundMade(f: FrontPlan & Pick<FrontRules, 'spots' | 'bound' | 'clear'>, structures: readonly Structure[], classAt?: (x: number, y: number) => number | null, water?: Water): FrontGround {
  const q = frameOf(f), cell = f.spots.cell, d0 = -MARGIN.depth, a0 = -q.width / 2 - MARGIN.across;
  const nd = Math.ceil((q.length + 2 * MARGIN.depth) / cell), na = Math.ceil((q.width + 2 * MARGIN.across) / cell);
  const kind = new Uint8Array(nd * na), beside = new Uint8Array(nd * na), body = new Uint8Array(nd * na);
  for (let i = 0; i < nd; i++) for (let j = 0; j < na; j++) {
    const p = pointOf(f, d0 + (i + 0.5) * cell, a0 + (j + 0.5) * cell);
    kind[i * na + j] = classAt ? kindOf(classAt(p.x, p.y)) : KIND.open;
  }
  const g: FrontGround = { d0, a0, cell, nd, na, worth: new Float32Array(nd * na), pass: new Float32Array(nd * na) };
  for (const st of structures) markHouse(f, g, kind, beside, body, st, st.reach + f.clear + cell / 2);
  if (water) openStreets(f, g, kind, body, water.roads);
  if (water?.rivers.length) {
    const river = riverCells(f, g, water);
    for (const n of river.wet) kind[n] = KIND.water;
    for (const n of river.span) kind[n] = KIND.bridge;
    if (river.rivers.length) g.rivers = river.rivers;
    if (river.bridges.length) g.bridges = river.bridges;
  }
  rateCells(f, g, kind, beside);
  return g;
}

/** The cells of building `st` marked in `kind` (those whose middle is within `room` m of its middle: no tank enters),
 * in `beside` those a little further out, where a tank stands beside it, and in `body` those of the house itself
 * (within BODY of its reach: never a place, even on a street). */
function markHouse(f: FrontPlan, g: FrontGround, kind: Uint8Array, beside: Uint8Array, body: Uint8Array, st: Structure, room: number): void {
  const q = frameOf(f), depth = depthOf(f, q, st.x, st.y), across = acrossOf(f, q, st.x, st.y);
  // (Along a bent strip a cell's depth leans with the bend: SLANT of the reach more each way, and the gap measured on
  // the ground.)
  const reach = room + BESIDE_M, i0 = Math.max(0, Math.floor((depth - reach * SLANT - g.d0) / g.cell)), i1 = Math.min(g.nd - 1, Math.floor((depth + reach * SLANT - g.d0) / g.cell));
  const j0 = Math.max(0, Math.floor((across - reach - g.a0) / g.cell)), j1 = Math.min(g.na - 1, Math.floor((across + reach - g.a0) / g.cell));
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const d = gapToPoint(f, q, st.x, st.y, g.d0 + (i + 0.5) * g.cell, g.a0 + (j + 0.5) * g.cell);
    if (d < st.reach * BODY) body[i * g.na + j] = 1;
    if (d < room) kind[i * g.na + j] = KIND.house;
    else if (d < reach) beside[i * g.na + j] = 1;
  }
}

/** The cells of a building that lie on one of the area's `roads` given back to the tanks as a built-up place: a
 * street between houses is driven along and stood in (a town is not one block to a tank). A cell is on a road when
 * its middle is within STREET of a cell of the road's line. Such a cell within a house's `body` (the road drawn
 * through its walls) is driven over but never stood on: no tank stands inside a house. Each is marked in `streets`. */
function openStreets(f: FrontPlan, g: FrontGround, kind: Uint8Array, body: Uint8Array, roads: readonly Road[]): void {
  const q = frameOf(f), d1 = g.d0 + g.nd * g.cell, a1 = g.a0 + g.na * g.cell, reach = STREET * g.cell;
  for (const road of roads) for (let k = 1; k < road.pts.length; k++) {
    const a = road.pts[k - 1]!, b = road.pts[k]!, depth = depthOf(f, q, a[0], a[1]), across = acrossOf(f, q, a[0], a[1]);
    if (depth < g.d0 - g.cell || depth > d1 + g.cell || across < g.a0 - g.cell || across > a1 + g.cell) continue;
    const far = Math.hypot(b[0] - a[0], b[1] - a[1]), steps = Math.max(1, Math.ceil(far / (g.cell / 3)));
    for (let n = 0; n <= steps; n++) {
      const x = a[0] + ((b[0] - a[0]) * n) / steps, y = a[1] + ((b[1] - a[1]) * n) / steps, pd = depthOf(f, q, x, y), pa = acrossOf(f, q, x, y);
      for (let i = Math.floor((pd - reach * SLANT - g.d0) / g.cell); i <= Math.floor((pd + reach * SLANT - g.d0) / g.cell); i++) for (let j = Math.floor((pa - reach - g.a0) / g.cell); j <= Math.floor((pa + reach - g.a0) / g.cell); j++) {
        if (i < 0 || j < 0 || i >= g.nd || j >= g.na || kind[i * g.na + j] !== KIND.house) continue;
        if (gapToPoint(f, q, x, y, g.d0 + (i + 0.5) * g.cell, g.a0 + (j + 0.5) * g.cell) <= reach) { kind[i * g.na + j] = body[i * g.na + j] ? KIND.wall : KIND.built; (g.streets ??= new Uint8Array(g.nd * g.na))[i * g.na + j] = 1; }
      }
    }
  }
}

/** How near a house's middle a cell's middle is for the cell to be the house itself, never opened as a street, a
 * share of the house's reach (its half-diagonal: about the walls of a square house). */
const BODY = 0.71;

/** How near a road's line a cell's middle is for the cell to be on the road, cells (openStreets). */
const STREET = 0.71;

/** Whether any cell within `r` cells of (i, j) is of `want` (a kind; the cell itself is not asked). */
function isNear(g: FrontGround, kind: Uint8Array, i: number, j: number, r: number, want: number): boolean {
  for (let a = Math.max(0, i - r); a <= Math.min(g.nd - 1, i + r); a++) for (let b = Math.max(0, j - r); b <= Math.min(g.na - 1, j + r); b++) {
    if ((a !== i || b !== j) && kind[a * g.na + b] === want) return true;
  }
  return false;
}

/** Every cell's worth and cost, from its kind and its neighbours' (the module's note; the numbers are `spots.worth`
 * and `bound.wood`). */
function rateCells(f: Pick<FrontRules, 'spots' | 'bound'>, g: FrontGround, kind: Uint8Array, beside: Uint8Array): void {
  const w = f.spots.worth, seek = Math.max(1, Math.round(f.spots.seek / g.cell));
  for (let i = 0; i < g.nd; i++) for (let j = 0; j < g.na; j++) {
    const n = i * g.na + j, k = kind[n]!;
    g.pass[n] = k === KIND.water || k === KIND.house ? 0 : k === KIND.wood ? f.bound.wood : k === KIND.wet ? COST.wet : k === KIND.built || k === KIND.wall ? COST.built : 1;
    if (k === KIND.water || k === KIND.house || k === KIND.wet || k === KIND.bridge || k === KIND.wall) { g.worth[n] = NO_STAND; continue; }
    const isWood = k === KIND.wood, isEdge = isWood ? isNear(g, kind, i, j, 1, KIND.open) || isNear(g, kind, i, j, 1, KIND.built) : isNear(g, kind, i, j, 1, KIND.wood);
    let worth = isEdge ? w.edge : isWood ? w.wood : 0;
    if (beside[n] || k === KIND.built) worth = Math.max(worth, w.house);
    else if (!isEdge && !isWood && (isNear(g, kind, i, j, seek, KIND.wood) || isNear(g, kind, i, j, seek, KIND.house))) worth = w.open;
    g.worth[n] = worth;
  }
}

/** The cell of ground `g` that holds the place `depth` m along the strip and `across` m across it; -1 off the cells. */
export function cellAt(g: FrontGround, depth: number, across: number): number {
  const i = Math.floor((depth - g.d0) / g.cell), j = Math.floor((across - g.a0) / g.cell);
  return i < 0 || j < 0 || i >= g.nd || j >= g.na ? -1 : i * g.na + j;
}

/** Whether a tank may stand `depth` m along the strip and `across` m across it: on the cells, on no water, marsh or
 * house. */
export const canStand = (g: FrontGround, depth: number, across: number): boolean => { const n = cellAt(g, depth, across); return n >= 0 && g.worth[n]! > NO_STAND / 2; };

/** A number from three (0 to 1, the same every time: the front's stand-in for dice; a tank's own taste in ground, its
 * own delay, its own speed are each one of these, of its key and what is asked). */
export function noise(a: number, b: number, c: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15) ^ b, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 13) ^ c, 0x27d4eb2f);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** A tank's key for `noise`: its id and the battle's seed as one whole number. */
export function keyOf(seed: number, id: string): number {
  let h = 0x811c9dc5 ^ seed;
  for (let k = 0; k < id.length; k++) h = Math.imul(h ^ id.charCodeAt(k), 0x01000193);
  return h | 0;
}

/** wayOn's working lists for one ground (kept between calls): each cell's cost so far, the cell it was reached from,
 * the search that last wrote it, and the open cells as a heap by their cost with the straight rest. */
interface Search { cost: Float64Array; rank: Float64Array; from: Int32Array; mark: Int32Array; heap: number[]; run: number }
const SEARCHES = new WeakMap<FrontGround, Search>();

/** The heap's least cell taken out. */
function popLeast(q: Search): number {
  const heap = q.heap, top = heap[0]!, last = heap.pop()!;
  if (!heap.length) return top;
  let n = 0;
  for (;;) {
    const l = 2 * n + 1, r = l + 1, small = r < heap.length && q.rank[heap[r]!]! < q.rank[heap[l]!]! ? r : l;
    if (l >= heap.length || q.rank[heap[small]!]! >= q.rank[last]!) break;
    heap[n] = heap[small]!;
    n = small;
  }
  heap[n] = last;
  return top;
}

/** Cell `c` put into the heap. */
function pushCell(q: Search, c: number): void {
  const heap = q.heap;
  let n = heap.length;
  heap.push(c);
  while (n > 0) {
    const up = (n - 1) >> 1;
    if (q.rank[heap[up]!]! <= q.rank[c]!) break;
    heap[n] = heap[up]!;
    n = up;
  }
  heap[n] = c;
}

/** How far round the two ends' box a way is looked for, cells. */
const ROUND = 12;
/** A cell's eight neighbours: the step along, the step across, and the step's length in cells. */
const STEPS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]] as const;

/** The ground the enemy's ways keep out of (src/rules/front.ts "The stand-off"): on each stretch, the cells nearer our
 * edge than row `rows[k]` (his line's front, src/rules/frontBound.ts aheadOf), read across from `left` (the strip's
 * left, m) a stretch every `width` m. */
export interface Ahead { rows: Int32Array; n: number; left: number; width: number }

/** The way a tank drives over ground `g` of strip `f` from `from` to `to` (m, the area's frame): the places it passes
 * in order, x then y, the last `to` itself; the cheapest over the cells by their cost, each a little dearer or cheaper
 * to this tank (`key`, by `wander`: no two tanks take quite the same way). It never enters water or a house (nor, one
 * of ours, `isOurs`, a cell past a hold line, `held`, or beyond the limit of advance, `limit`); one of the enemy's keeps out of the cells ahead of his line's
 * front (`ahead`) wherever another way leads; a tank that starts in such a cell leaves it by the shortest way. Null when no such way is (the place is cut off). */
export function wayOn(g: FrontGround, f: FrontPlan, from: XY, to: XY, key: number, wander: number, isOurs = false, ahead?: Ahead): number[] | null {
  const q = frameOf(f), cellOf = (p: XY): number => {
    const i = Math.max(0, Math.min(g.nd - 1, Math.floor((depthOf(f, q, p.x, p.y) - g.d0) / g.cell)));
    return i * g.na + Math.max(0, Math.min(g.na - 1, Math.floor((acrossOf(f, q, p.x, p.y) - g.a0) / g.cell)));
  };
  const start = cellOf(from), goal = cellOf(to);
  if (start === goal) return [to.x, to.y];
  // (Near the two ends first; where that finds none, the whole ground: a way round a river's bend may lead far back.)
  // (Only from open ground: a tank in a cell no tank may enter leaves it by the near search's shortest way.)
  const held = isOurs ? closedOf(g) : undefined, isOpen = g.pass[start]! > 0 && !held?.[start];
  const found = searchWay(g, start, goal, key, wander, held, ahead) ?? (isOpen ? searchWay(g, start, goal, key, wander, held, ahead, true) : null);
  return found ? wayPlaces(g, f, found, to) : null;
}

/** The cells of ground `g` our tanks' ways never enter: those past a hold line (`held`) and those beyond the limit of
 * advance (`limit`), one list made once for each pair. */
function closedOf(g: FrontGround): Uint8Array | undefined {
  if (!g.limit) return g.held;
  if (!g.held) return g.limit;
  let both = CLOSED.get(g.held)?.get(g.limit);
  if (!both) {
    both = g.held.map((v, n) => v | g.limit![n]!);
    let row = CLOSED.get(g.held);
    if (!row) CLOSED.set(g.held, (row = new WeakMap()));
    row.set(g.limit, both);
  }
  return both;
}

/** closedOf's lists, by the held cells and the limit's. */
const CLOSED = new WeakMap<Uint8Array, WeakMap<Uint8Array, Uint8Array>>();

/** Whether cell (`i` along, `j` across) of ground `g` is one `ahead` closes: nearer our edge than its stretch's row. */
function isAhead(g: FrontGround, ahead: Ahead, i: number, j: number): boolean {
  const k = Math.max(0, Math.min(ahead.n - 1, Math.floor((g.a0 + (j + 0.5) * g.cell - ahead.left) / ahead.width)));
  return i < ahead.rows[k]!;
}

/** The search's lists for ground `g`, ready for a new search. */
function searchOf(g: FrontGround): Search {
  let s = SEARCHES.get(g);
  if (!s) SEARCHES.set(g, (s = { cost: new Float64Array(g.nd * g.na), rank: new Float64Array(g.nd * g.na), from: new Int32Array(g.nd * g.na), mark: new Int32Array(g.nd * g.na), heap: [], run: 0 }));
  s.run++;
  s.heap.length = 0;
  return s;
}

/** The cheapest way over ground `g` from cell `start` to cell `goal` for the tank `key` (wayOn): its cells from the
 * goal back to the start; null when the goal cannot be reached without entering water or a house once out of one.
 * The cells of `held` (our tanks' ways: past a hold line) are as a house; those `ahead` closes (the enemy's: ahead
 * of his line) cost `COST.ahead` times as much, dearer than any ground he may cross but never as a house or the water,
 * so he drives round in front of us only where nothing else leads to his place. Looked for within ROUND cells of the
 * two ends' box; `isWide` (from a cell a tank may enter), over the whole ground and never into a cell it may not (so a
 * dear way over the water never hides the long way round to a bridge). */
function searchWay(g: FrontGround, start: number, goal: number, key: number, wander: number, held?: Uint8Array, ahead?: Ahead, isWide = false): number[] | null {
  const s = searchOf(g), na = g.na, si = Math.floor(start / na), sj = start % na, gi = Math.floor(goal / na), gj = goal % na, round = isWide ? Math.max(g.nd, na) : ROUND;
  const i0 = Math.max(0, Math.min(si, gi) - round), i1 = Math.min(g.nd - 1, Math.max(si, gi) + round), j0 = Math.max(0, Math.min(sj, gj) - round), j1 = Math.min(na - 1, Math.max(sj, gj) + round);
  s.cost[start] = 0; s.rank[start] = 0; s.from[start] = -1; s.mark[start] = s.run;
  pushCell(s, start);
  while (s.heap.length) {
    const c = popLeast(s), ci = Math.floor(c / na), cj = c % na;
    if (c === goal) break;
    for (const [di, dj, far] of STEPS) {
      const i = ci + di, j = cj + dj, n = i * na + j;
      if (i < i0 || i > i1 || j < j0 || j > j1) continue;
      // (No corner is cut past a cell no tank may enter.)
      if (di && dj && (!g.pass[ci * na + j] || !g.pass[i * na + cj])) continue;
      const pass = held?.[n] ? 0 : g.pass[n]! * (ahead && isAhead(g, ahead, i, j) ? COST.ahead : 1);
      if (isWide && !pass) continue;
      const cost = s.cost[c]! + far * (pass ? pass * (1 + wander * (noise(key, i >> 1, j >> 1) - 0.5)) : COST.never);
      if (s.mark[n] === s.run && s.cost[n]! <= cost) continue;
      s.cost[n] = cost; s.from[n] = c; s.mark[n] = s.run;
      s.rank[n] = cost + Math.hypot(i - gi, j - gj) * (1 - wander / 2);
      pushCell(s, n);
    }
  }
  if (s.mark[goal] !== s.run) return null;
  const cells: number[] = [];
  for (let c = goal; c >= 0; c = s.from[c]!) cells.push(c);
  // (Out of a cell no tank may enter, never into one: such cells only at the way's start.)
  let isOut = false;
  for (let k = cells.length - 1; k >= 0; k--) { const isOpen = g.pass[cells[k]!]! > 0; if (isOut && !isOpen) return null; isOut ||= isOpen; }
  return cells;
}

/** The places of a way from its cells (`cells`, from the goal back to the start, searchWay): each corner cell's
 * middle, the corners rounded once (each cut a quarter of the way to its neighbours), then `to` itself. */
function wayPlaces(g: FrontGround, f: FrontPlan, cells: readonly number[], to: XY): number[] {
  const corners: XY[] = [];
  for (let k = cells.length - 2; k >= 1; k--) {
    const a = cells[k + 1]!, c = cells[k]!, b = cells[k - 1]!;
    if (c - a === b - c) continue;
    corners.push(pointOf(f, g.d0 + (Math.floor(c / g.na) + 0.5) * g.cell, g.a0 + ((c % g.na) + 0.5) * g.cell));
  }
  const first = cells[cells.length - 1]!, start = pointOf(f, g.d0 + (Math.floor(first / g.na) + 0.5) * g.cell, g.a0 + ((first % g.na) + 0.5) * g.cell), out: number[] = [];
  for (let k = 0; k < corners.length; k++) {
    const p = corners[k]!, a = corners[k - 1] ?? start, b = corners[k + 1] ?? to;
    out.push(p.x + (a.x - p.x) / 4, p.y + (a.y - p.y) / 4, p.x + (b.x - p.x) / 4, p.y + (b.y - p.y) / 4);
  }
  out.push(to.x, to.y);
  return out;
}
