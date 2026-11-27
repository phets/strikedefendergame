/**
 * The area's roads as a graph the columns route on (step B): nodes where roads end or meet (ends within SNAP_M of
 * each other are one node; a road ending on another road's point splits it there), edges along the roads with their
 * length. The shortest way between two places runs from the node nearest each. Pure.
 *
 * @module
 */
import type { Road } from '../area/area';

/** How much longer a road of each kind counts when a column picks its way (balance before realism: columns keep to the
 * bigger roads, and take a field track only when it saves a lot). */
const KIND_COST: Record<Road['kind'], number> = { major: 1, minor: 1.4, track: 3 };

/** Road ends closer than this are one node, m. */
const SNAP_M = 4;

/** A road graph: its nodes' places, and its edges (between two nodes, with their points and length). */
export interface RoadGraph {
  nodes: { x: number; y: number }[];
  edges: { a: number; b: number; pts: [number, number][]; length: number; cost: number }[];
  /** For each node, the edges that meet there. */
  at: number[][];
}

/** The length of a polyline, m. */
const lengthOf = (pts: [number, number][]) => pts.reduce((s, p, k) => (k ? s + Math.hypot(p[0] - pts[k - 1]![0], p[1] - pts[k - 1]![1]) : 0), 0);

/** The graph of `roads`: every road's points split at each point another road starts or ends on. */
export function roadGraph(roads: readonly Road[]): RoadGraph {
  const g = roadGraphInPieces(roads);
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}

/** The roads taken between two yields of `roadGraphInPieces` (well under a millisecond each). */
const ROADS_PIECE = 200;

/** A grid cell's key, a number (cell coordinates within ±2^20 of the origin, about ±4000 km at SNAP_M: exact). */
const cellKey = (cx: number, cy: number) => (cx + 1048576) * 2097152 + (cy + 1048576);

/** `roadGraph` in pieces, a yield every ROADS_PIECE roads (the world built behind the sand table makes the battle's
 * graph so: src/game/roadGraphs.ts). The same graph. */
export function* roadGraphInPieces(roads: readonly Road[]): Generator<void, RoadGraph, void> {
  const nodes: { x: number; y: number }[] = [], grid = new Map<number, number[]>();
  /** The node at (x, y), made if none is within SNAP_M. */
  const nodeAt = (x: number, y: number): number => {
    const cx = Math.floor(x / SNAP_M), cy = Math.floor(y / SNAP_M);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const k of grid.get(cellKey(cx + i, cy + j)) ?? []) if (Math.hypot(nodes[k]!.x - x, nodes[k]!.y - y) <= SNAP_M) return k;
    nodes.push({ x, y });
    const key = cellKey(cx, cy), here = grid.get(key);
    if (here) here.push(nodes.length - 1); else grid.set(key, [nodes.length - 1]);
    return nodes.length - 1;
  };
  // Every road's ends are nodes; then a road's inner point on a node splits it there.
  for (const [n, r] of roads.entries()) { if (r.pts.length > 1) { nodeAt(...r.pts[0]!); nodeAt(...r.pts[r.pts.length - 1]!); } if (n % ROADS_PIECE === ROADS_PIECE - 1) yield; }
  const isNode = (x: number, y: number) => {
    const cx = Math.floor(x / SNAP_M), cy = Math.floor(y / SNAP_M);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const k of grid.get(cellKey(cx + i, cy + j)) ?? []) if (Math.hypot(nodes[k]!.x - x, nodes[k]!.y - y) <= SNAP_M) return true;
    return false;
  };
  const edges: RoadGraph['edges'] = [];
  for (const [n, r] of roads.entries()) {
    if (n % ROADS_PIECE === ROADS_PIECE - 1) yield;
    if (r.pts.length < 2) continue;
    let run: [number, number][] = [r.pts[0]!];
    for (let k = 1; k < r.pts.length; k++) {
      const p = r.pts[k]!;
      run.push(p);
      if (k === r.pts.length - 1 || isNode(...p)) {
        const a = nodeAt(...run[0]!), b = nodeAt(...p);
        if (a !== b) { const length = lengthOf(run); edges.push({ a, b, pts: run, length, cost: length * (KIND_COST[r.kind] ?? 1) }); }
        run = [p];
      }
    }
  }
  const at: number[][] = nodes.map(() => []);
  edges.forEach((e, k) => { at[e.a]!.push(k); at[e.b]!.push(k); });
  return { nodes, edges, at };
}

/** The node nearest (x, y) that has a road, and, given `within`, one of those nodes only. */
export function nearestNode(g: RoadGraph, x: number, y: number, within?: Uint8Array): number {
  let best = -1, bestD = Infinity;
  g.nodes.forEach((n, k) => { const d = Math.hypot(n.x - x, n.y - y); if (d < bestD && g.at[k]!.length && (!within || within[k])) { best = k; bestD = d; } });
  return best;
}

/** The nodes joined by road to node `from` (1 for each such node): an entry snaps to one of them, never to a field
 * track that leads nowhere. */
export function joinedTo(g: RoadGraph, from: number): Uint8Array {
  const seen = new Uint8Array(g.nodes.length), todo = [from];
  seen[from] = 1;
  while (todo.length) {
    const u = todo.pop()!;
    for (const e of g.at[u]!) { const ed = g.edges[e]!, v = ed.a === u ? ed.b : ed.a; if (!seen[v]) { seen[v] = 1; todo.push(v); } }
  }
  return seen;
}

/** The cheapest way along the roads from node `from` to node `to` (each road's length weighed by its kind), as
 * points; null when they do not join. */
export function shortestWay(g: RoadGraph, from: number, to: number): [number, number][] | null {
  const dist = new Float64Array(g.nodes.length).fill(Infinity), via = new Int32Array(g.nodes.length).fill(-1);
  dist[from] = 0;
  // A binary heap of [cost, node]; a node may sit in it more than once, the stale ones skipped.
  const heap: [number, number][] = [[0, from]];
  const push = (e: [number, number]) => { heap.push(e); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p]![0] <= heap[k]![0]) break; [heap[p], heap[k]] = [heap[k]!, heap[p]!]; k = p; } };
  const pop = (): [number, number] => {
    const top = heap[0]!, last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let k = 0; ;) {
        const l = 2 * k + 1, r = l + 1;
        let m = k;
        if (l < heap.length && heap[l]![0] < heap[m]![0]) m = l;
        if (r < heap.length && heap[r]![0] < heap[m]![0]) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k]!, heap[m]!]; k = m;
      }
    }
    return top;
  };
  while (heap.length) {
    const [d, u] = pop();
    if (d > dist[u]!) continue;
    if (u === to) break;
    for (const e of g.at[u]!) {
      const ed = g.edges[e]!, v = ed.a === u ? ed.b : ed.a, nd = d + ed.cost;
      if (nd < dist[v]!) { dist[v] = nd; via[v] = e; push([nd, v]); }
    }
  }
  if (dist[to] === Infinity) return null;
  const pts: [number, number][] = [];
  for (let v = to; v !== from;) {
    const ed = g.edges[via[v]!]!, seg = ed.b === v ? ed.pts : [...ed.pts].reverse();
    pts.unshift(...(pts.length ? seg.slice(0, -1) : seg));
    v = ed.a === v ? ed.b : ed.a;
  }
  return pts;
}
