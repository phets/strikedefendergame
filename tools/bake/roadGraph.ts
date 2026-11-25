/**
 * The road graph the rules route vehicles on (the area package's `roads.json`): the map's road lines joined into
 * nodes and edges. The map hands roads as lines cut at tile edges and at changes of class or surface; a side road
 * often ends on another road's middle; and two roads crossing share a point in their middles. So:
 *
 * 1. every line is cut where another line's end touches it (within SNAP m, at one of its points or on a segment), and
 *    where two lines share a middle point (within SHARED m; never on a bridge, which passes over);
 * 2. the pieces' ends within SNAP m of each other become one node, and each end is moved onto its node, so roads
 *    meeting share an end point exactly (src/area/area.ts `Road`);
 * 3. a node joining exactly two pieces with the same attributes is dissolved and the two become one edge, so an
 *    edge runs from a junction or an end to a junction or an end.
 *
 * Pure; plain arrays in and out (x, y, z triples in the area's frame). Run by the baker in Node.
 *
 * @module
 */

/** How close two ends, or an end and a road, must be to be joined, m. */
export const SNAP = 2;
/** How close two roads' middle points must be to be one crossing (the map's shared point), m: tight, so roads that
 * only pass near each other stay apart. */
export const SHARED = 0.5;
/** The size of the grid cells segments are found by, m. */
const CELL = 50;

/** A road line as the map gives it: its points (x, y, z triples) and its attributes. */
export interface Line { kind: string; cls: string; width: number; bridge: boolean; surface?: string; pts: number[] }
/** A node: a junction or an end. */
export interface GraphNode { x: number; y: number }
/** An edge: a road from node `from` to node `to`, its length, m, its points and attributes. */
export interface Edge extends Line { from: number; to: number; length: number }
/** The graph. */
export interface Graph { nodes: GraphNode[]; edges: Edge[] }

/** A place along a line: segment `k`, share `t` along it. */
interface Cut { k: number; t: number }

/** The attributes that make two touching pieces one edge when they agree. */
const keyOf = (l: Line) => [l.kind, l.cls, l.width, l.surface ?? '', l.bridge].join('|');

/** The road graph of `lines`. */
export function roadGraph(lines: readonly Line[], snap = SNAP): Graph {
  const ls = lines.filter(l => l.pts.length >= 6), cuts = cutsOfAll(ls, snap);
  const pieces = ls.flatMap((l, i) => splitAt(l, cuts[i]!));
  const { nodes, ends } = joinEnds(pieces, snap);
  const edges = pieces.map((p, i) => ({ ...p, from: ends[2 * i]!, to: ends[2 * i + 1]!, length: 0 }))
    .filter(e => !(e.from === e.to && lengthOf(e.pts) < 4 * snap));
  return compact(nodes, mergeChains(edges));
}

/** The metres along polyline `pts` (x, y, z triples), on the map. */
export function lengthOf(pts: readonly number[]): number {
  let m = 0;
  for (let k = 3; k < pts.length; k += 3) m += Math.hypot(pts[k]! - pts[k - 3]!, pts[k + 1]! - pts[k - 2]!);
  return m;
}

/** Each line's cuts (the module comment, step 1), sorted along it. A grid of segments keeps it near linear. */
function cutsOfAll(lines: readonly Line[], snap: number): Cut[][] {
  const grid = segmentGrid(lines, snap), cuts: Cut[][] = lines.map(() => []);
  lines.forEach((o, oi) => {
    for (const e of [0, o.pts.length - 3]) {
      const ex = o.pts[e]!, ey = o.pts[e + 1]!, seen = new Set<number>();
      for (const [li, k] of grid.get(`${Math.floor(ex / CELL)},${Math.floor(ey / CELL)}`) ?? []) {
        if (li === oi || seen.has(li)) continue;
        const c = cutAt(lines[li]!.pts, k, ex, ey, snap);
        if (c === null) continue;
        seen.add(li);
        if (c) cuts[li]!.push(c);
      }
    }
  });
  crossings(lines, cuts);
  return cuts.map(c => c.sort((a, b) => a.k - b.k || a.t - b.t));
}

/** Every line's segments by the grid cells they pass within `snap` of: [line, segment] pairs per cell key. */
function segmentGrid(lines: readonly Line[], snap: number): Map<string, [number, number][]> {
  const grid = new Map<string, [number, number][]>();
  lines.forEach((l, li) => {
    const p = l.pts;
    for (let k = 0; k < p.length / 3 - 1; k++) {
      const x0 = Math.min(p[3 * k]!, p[3 * k + 3]!) - snap, x1 = Math.max(p[3 * k]!, p[3 * k + 3]!) + snap;
      const y0 = Math.min(p[3 * k + 1]!, p[3 * k + 4]!) - snap, y1 = Math.max(p[3 * k + 1]!, p[3 * k + 4]!) + snap;
      for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) {
        for (let j = Math.floor(y0 / CELL); j <= Math.floor(y1 / CELL); j++) {
          const key = `${i},${j}`;
          (grid.get(key) ?? grid.set(key, []).get(key)!).push([li, k]);
        }
      }
    }
  });
  return grid;
}

/** Where on segment `k` of `p` the end (x, y) touches it: a cut; false when it touches at `p`'s own end (the ends are
 * joined as nodes instead); null when it is further than `snap`. */
function cutAt(p: readonly number[], k: number, x: number, y: number, snap: number): Cut | false | null {
  const n = p.length / 3, t = along(p, k, x, y);
  const qx = p[3 * k]! + t * (p[3 * k + 3]! - p[3 * k]!), qy = p[3 * k + 1]! + t * (p[3 * k + 4]! - p[3 * k + 1]!);
  if (Math.hypot(qx - x, qy - y) > snap) return null;
  const atEnd = (k === 0 && t * segLen(p, 0) <= snap) || (k === n - 2 && (1 - t) * segLen(p, k) <= snap);
  return atEnd ? false : { k, t };
}

/** Cuts added where two lines share a middle point (a crossroads with no road ending there); never on a bridge. */
function crossings(lines: readonly Line[], cuts: Cut[][]): void {
  const at = new Map<string, [number, number][]>();
  lines.forEach((l, li) => {
    if (l.bridge) return;
    for (let k = 1; k < l.pts.length / 3 - 1; k++) {
      const key = `${Math.round(l.pts[3 * k]! / SHARED)},${Math.round(l.pts[3 * k + 1]! / SHARED)}`;
      (at.get(key) ?? at.set(key, []).get(key)!).push([li, k]);
    }
  });
  for (const here of at.values()) {
    if (new Set(here.map(h => h[0])).size < 2) continue;
    for (const [li, k] of here) cuts[li]!.push({ k, t: 0 });
  }
}

/** The share (0 to 1) along segment `k` of `p` nearest (x, y). */
function along(p: readonly number[], k: number, x: number, y: number): number {
  const ax = p[3 * k]!, ay = p[3 * k + 1]!, dx = p[3 * k + 3]! - ax, dy = p[3 * k + 4]! - ay, d2 = dx * dx + dy * dy;
  return d2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / d2)) : 0;
}
const segLen = (p: readonly number[], k: number) => Math.hypot(p[3 * k + 3]! - p[3 * k]!, p[3 * k + 4]! - p[3 * k + 1]!);

/** Line `l` cut at `cuts`: its pieces, each with `l`'s attributes. */
function splitAt(l: Line, cuts: readonly Cut[]): Line[] {
  const { pts, ...attrs } = l, out: Line[] = [];
  let cur = [pts[0]!, pts[1]!, pts[2]!], k0 = 0;
  for (const c of cuts) {
    for (let k = k0 + 1; k <= c.k; k++) cur.push(pts[3 * k]!, pts[3 * k + 1]!, pts[3 * k + 2]!);
    k0 = c.k;
    const q = [0, 1, 2].map(d => pts[3 * c.k + d]! + c.t * (pts[3 * c.k + 3 + d]! - pts[3 * c.k + d]!));
    cur.push(...q);
    if (lengthOf(cur) > 0) out.push({ ...attrs, pts: cur });
    cur = [...q];
  }
  for (let k = k0 + 1; k < pts.length / 3; k++) cur.push(pts[3 * k]!, pts[3 * k + 1]!, pts[3 * k + 2]!);
  if (lengthOf(cur) > 0) out.push({ ...attrs, pts: cur });
  return out;
}

/** The pieces' ends gathered into nodes (an end within `snap` of a node joins it): the nodes, and each piece's two
 * node ids (`ends[2i]`, `ends[2i + 1]`). */
function joinEnds(pieces: readonly Line[], snap: number): { nodes: GraphNode[]; ends: number[] } {
  const nodes: GraphNode[] = [], ends: number[] = [], grid = new Map<string, number[]>();
  const find = (x: number, y: number): number => {
    const ci = Math.floor(x / snap), cj = Math.floor(y / snap);
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        for (const id of grid.get(`${ci + di},${cj + dj}`) ?? []) if (Math.hypot(nodes[id]!.x - x, nodes[id]!.y - y) <= snap) return id;
      }
    }
    const id = nodes.length, key = `${ci},${cj}`;
    nodes.push({ x, y });
    (grid.get(key) ?? grid.set(key, []).get(key)!).push(id);
    return id;
  };
  for (const p of pieces) { const n = p.pts.length; ends.push(find(p.pts[0]!, p.pts[1]!), find(p.pts[n - 3]!, p.pts[n - 2]!)); }
  return { nodes, ends };
}

/** Edges joined through every node that only two edges with the same attributes meet at. */
function mergeChains(edges: Edge[]): Edge[] {
  const live = new Set(edges.map((_, i) => i)), at = new Map<number, Set<number>>();
  const touch = (n: number, i: number) => (at.get(n) ?? at.set(n, new Set()).get(n)!).add(i);
  edges.forEach((e, i) => { touch(e.from, i); touch(e.to, i); });
  for (const [n, set] of at) {
    if (set.size !== 2) continue;
    const [i, j] = [...set] as [number, number], a = edges[i]!, b = edges[j]!;
    if (keyOf(a) !== keyOf(b) || a.from === a.to || b.from === b.to) continue;
    const pa = a.to === n ? a.pts : reverse(a.pts), pb = b.from === n ? b.pts : reverse(b.pts);
    const from = a.to === n ? a.from : a.to, to = b.from === n ? b.to : b.from;
    edges[i] = { ...a, from, to, pts: [...pa, ...pb.slice(3)] };
    live.delete(j);
    at.get(to)!.delete(j);
    at.get(to)!.add(i);
    set.clear();
  }
  return [...live].map(i => edges[i]!);
}

/** Polyline `p` the other way round. */
function reverse(p: readonly number[]): number[] {
  const o: number[] = [];
  for (let k = p.length - 3; k >= 0; k -= 3) o.push(p[k]!, p[k + 1]!, p[k + 2]!);
  return o;
}

/** The graph with only the nodes its edges use, numbered from 0; each edge's ends moved onto its nodes (so roads
 * meeting share an end point exactly) and its length worked out. */
function compact(nodes: readonly GraphNode[], edges: readonly Edge[]): Graph {
  const id = new Map<number, number>(), out: GraphNode[] = [];
  const use = (n: number) => { if (!id.has(n)) { id.set(n, out.length); out.push(nodes[n]!); } return id.get(n)!; };
  return {
    nodes: out,
    edges: edges.map(e => {
      const a = nodes[e.from]!, b = nodes[e.to]!, pts = [...e.pts], m = pts.length;
      pts[0] = a.x; pts[1] = a.y; pts[m - 3] = b.x; pts[m - 2] = b.y;
      return { ...e, from: use(e.from), to: use(e.to), pts, length: lengthOf(pts) };
    }),
  };
}
