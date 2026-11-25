/**
 * The area's roads as a graph the columns route on (step B): nodes where roads end or meet (ends within SNAP_M of
 * each other are one node; a road ending on another road's point splits it there), edges along the roads with their
 * length. The shortest way between two places runs from the node nearest each. Pure.
 *
 * @module
 */
import type { Road } from '../area/area';

/** Road ends closer than this are one node, m. */
const SNAP_M = 4;

/** A road graph: its nodes' places, and its edges (between two nodes, with their points and length). */
export interface RoadGraph {
  nodes: { x: number; y: number }[];
  edges: { a: number; b: number; pts: [number, number][]; length: number }[];
  /** For each node, the edges that meet there. */
  at: number[][];
}

/** The length of a polyline, m. */
const lengthOf = (pts: [number, number][]) => pts.reduce((s, p, k) => (k ? s + Math.hypot(p[0] - pts[k - 1]![0], p[1] - pts[k - 1]![1]) : 0), 0);

/** The graph of `roads`: every road's points split at each point another road starts or ends on. */
export function roadGraph(roads: readonly Road[]): RoadGraph {
  const nodes: { x: number; y: number }[] = [], grid = new Map<string, number[]>();
  const cell = (x: number, y: number) => `${Math.floor(x / SNAP_M)},${Math.floor(y / SNAP_M)}`;
  /** The node at (x, y), made if none is within SNAP_M. */
  const nodeAt = (x: number, y: number): number => {
    const cx = Math.floor(x / SNAP_M), cy = Math.floor(y / SNAP_M);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const k of grid.get(`${cx + i},${cy + j}`) ?? []) if (Math.hypot(nodes[k]!.x - x, nodes[k]!.y - y) <= SNAP_M) return k;
    nodes.push({ x, y });
    const key = cell(x, y);
    grid.set(key, [...(grid.get(key) ?? []), nodes.length - 1]);
    return nodes.length - 1;
  };
  // Every road's ends are nodes; then a road's inner point on a node splits it there.
  for (const r of roads) if (r.pts.length > 1) { nodeAt(...r.pts[0]!); nodeAt(...r.pts[r.pts.length - 1]!); }
  const isNode = (x: number, y: number) => { const cx = Math.floor(x / SNAP_M), cy = Math.floor(y / SNAP_M); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const k of grid.get(`${cx + i},${cy + j}`) ?? []) if (Math.hypot(nodes[k]!.x - x, nodes[k]!.y - y) <= SNAP_M) return true; return false; };
  const edges: RoadGraph['edges'] = [];
  for (const r of roads) {
    if (r.pts.length < 2) continue;
    let run: [number, number][] = [r.pts[0]!];
    for (let k = 1; k < r.pts.length; k++) {
      const p = r.pts[k]!;
      run.push(p);
      if (k === r.pts.length - 1 || isNode(...p)) {
        const a = nodeAt(...run[0]!), b = nodeAt(...p);
        if (a !== b) edges.push({ a, b, pts: run, length: lengthOf(run) });
        run = [p];
      }
    }
  }
  const at: number[][] = nodes.map(() => []);
  edges.forEach((e, k) => { at[e.a]!.push(k); at[e.b]!.push(k); });
  return { nodes, edges, at };
}

/** The node nearest (x, y) that has a road. */
export function nearestNode(g: RoadGraph, x: number, y: number): number {
  let best = -1, bestD = Infinity;
  g.nodes.forEach((n, k) => { const d = Math.hypot(n.x - x, n.y - y); if (d < bestD && g.at[k]!.length) { best = k; bestD = d; } });
  return best;
}

/** The shortest way along the roads from node `from` to node `to`, as points; null when they do not join. */
export function shortestWay(g: RoadGraph, from: number, to: number): [number, number][] | null {
  const dist = new Float64Array(g.nodes.length).fill(Infinity), via = new Int32Array(g.nodes.length).fill(-1), done = new Uint8Array(g.nodes.length);
  dist[from] = 0;
  // A plain search, fine for a few thousand nodes; a heap comes if the area grows.
  for (;;) {
    let u = -1;
    for (let k = 0; k < dist.length; k++) if (!done[k] && dist[k]! < Infinity && (u < 0 || dist[k]! < dist[u]!)) u = k;
    if (u < 0 || u === to) break;
    done[u] = 1;
    for (const e of g.at[u]!) {
      const ed = g.edges[e]!, v = ed.a === u ? ed.b : ed.a, d = dist[u]! + ed.length;
      if (d < dist[v]!) { dist[v] = d; via[v] = e; }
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
