/**
 * The houses' plots (the look trial's step 6b; the lead on step 6: houses stood on bare mown lawn with a pale kerb, like
 * a model railway). On the patch's 2 m grid, the open ground round the houses is shared out among them, and each share
 * is used as a village of 1985 used it:
 *
 * - **the plots:** each open cell (meadow, not road, water, field or wood) within PLOT m of a house goes to the nearest
 *   house (a breadth-first growth from every footprint at once, stopped by roads, water, fields and woods);
 * - **their use:** in the old town (a plot under OLD_TOWN m², or a house within OLD_TOWN_RADIUS of the church) a yard of
 *   paving or packed earth by the house (YARD_DEPTH m), a garden behind; elsewhere the front (the cells nearer the road
 *   than the house is) a lawn; the back an orchard's grass, with a patch of vegetable beds in some gardens;
 * - **hedges** along every boundary between two plots and along the road side (a bush on each boundary edge between two
 *   cells, a little off its middle), **fruit trees** in the backs of the gardens (one to three).
 *
 * Out: plots.bin, RGBA8 per cell: R the plot's use (0 none, 1 lawn, 2 yard, 3 vegetable beds, 4 orchard grass), G the
 * plot's hash (its beds' direction, its paving's tone), B the distance to the plot's edge (0.1 m, to 25.5), A the distance
 * to its house (0.1 m);
 * the hedges (x, y, turn per bush) and the fruit trees (x, y per tree). Pure.
 *
 * @module
 */

/** How far a plot reaches from its house, m; the old town's plots (under OLD_TOWN m²) and its radius round the
 * church, m. */
const PLOT = 22, OLD_TOWN = 180, OLD_TOWN_RADIUS = 260;
/** The uses. */
export const USE = { none: 0, lawn: 1, yard: 2, beds: 3, orchard: 4 } as const;
/** How deep an old-town yard reaches from its house, m (the shader's cut: gardens.ts YARD_DEPTH). */
export const YARD_DEPTH = 8;

/** What the plots read: the grid, its open cells, the roads' edge distance and the houses' cells (house index + 1, 0
 * none), the church's place. */
export interface PlotInputs {
  n: number; step: number; x0: number; y0: number;
  /** Whether a cell is open ground a plot may take. */
  open: (c: number) => boolean;
  /** Each cell's distance to the nearest road's edge, m. */
  roadEdge: Float32Array;
  /** Each cell's house (index + 1), 0 where none. */
  houseOf: Int32Array;
  church: { x: number; y: number };
}

/** The plots (the module comment). */
export function plots(t: PlotInputs, rnd: () => number): { cells: Uint8Array; hedges: number[]; fruit: number[]; counts: Record<string, number> } {
  const N = t.n * t.n, owner = new Int32Array(N), dist = new Float32Array(N).fill(Infinity), queue: number[] = [];
  for (let c = 0; c < N; c++) if (t.houseOf[c]) { owner[c] = t.houseOf[c]!; dist[c] = 0; queue.push(c); }
  // Breadth-first growth (in rings of a cell; the distance counted in cells is enough to share the ground fairly).
  const reach = PLOT / t.step;
  for (let q = 0; q < queue.length; q++) {
    const c = queue[q]!, i = c % t.n, j = (c - i) / t.n;
    if (dist[c]! >= reach) continue;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= t.n || nj >= t.n) continue;
      const d = nj * t.n + ni;
      if (owner[d] || !t.open(d) || t.roadEdge[d]! < 0.5) continue;
      owner[d] = owner[c]!;
      dist[d] = dist[c]! + 1;
      queue.push(d);
    }
  }
  // Each plot: its area, its house's middle and road distance, the old town or not.
  const plotsOf = new Map<number, { area: number; hx: number; hy: number; hn: number; road: number; old: boolean; hash: number; use: number }>();
  for (let c = 0; c < N; c++) {
    const o = owner[c]!;
    if (!o) continue;
    let p = plotsOf.get(o);
    if (!p) plotsOf.set(o, (p = { area: 0, hx: 0, hy: 0, hn: 0, road: Infinity, old: false, hash: Math.floor(rnd() * 256), use: 0 }));
    if (t.houseOf[c]) { p.hx += c % t.n; p.hy += Math.floor(c / t.n); p.hn++; p.road = Math.min(p.road, t.roadEdge[c]!); } else p.area += t.step * t.step;
  }
  const counts: Record<string, number> = { plots: plotsOf.size };
  for (const p of plotsOf.values()) {
    p.hx = t.x0 + (p.hx / Math.max(1, p.hn)) * t.step;
    p.hy = t.y0 + (p.hy / Math.max(1, p.hn)) * t.step;
    p.old = p.area < OLD_TOWN || Math.hypot(p.hx - t.church.x, p.hy - t.church.y) < OLD_TOWN_RADIUS;
    p.use = p.old ? USE.yard : rnd() < 0.55 ? USE.beds : USE.orchard;
    counts[p.old ? 'yards' : p.use === USE.beds ? 'vegetables' : 'orchards'] = (counts[p.old ? 'yards' : p.use === USE.beds ? 'vegetables' : 'orchards'] ?? 0) + 1;
  }
  const cells = new Uint8Array(N * 4), edge = edgeDistance(owner, t.n, t.step);
  for (let c = 0; c < N; c++) {
    const o = owner[c]!;
    if (!o || t.houseOf[c]) continue;
    const p = plotsOf.get(o)!, front = t.roadEdge[c]! < p.road;
    // The old town: a yard by the house, a garden behind it; elsewhere a lawn in front. A garden's beds are a patch of
    // it (a few metres, by noise), the rest orchard grass or lawn.
    const back = p.use === USE.beds && !inBeds(c % t.n, Math.floor(c / t.n), p.hash) ? USE.orchard : p.use;
    // (An old-town garden behind its yard is grass, rarely beds.)
    // (The old town's plots are marked yard throughout: the shader cuts the yard at YARD_DEPTH by the smooth distance
    // to the house in A, so its edge follows the walls; behind it, a garden.)
    const use = p.old ? USE.yard : front ? USE.lawn : back;
    cells.set([use, p.hash, Math.min(255, Math.round(edge[c]! * 10)), Math.min(255, Math.round(dist[c]! * t.step * 10))], 4 * c);
  }
  return { cells, hedges: hedgesOf(t, owner, rnd, plotsOf, c => dist[c]! * t.step), fruit: fruitOf(t, owner, cells, plotsOf, rnd), counts };
}


/** Whether cell (i, j) of a plot with `hash` lies in its vegetable beds: patches about 8 m across, a third of the
 * garden. */
function inBeds(i: number, j: number, hash: number): boolean {
  const f = (x: number, y: number) => { const v = Math.sin(x * 127.1 + y * 311.7 + hash * 0.37) * 43758.5453; return v - Math.floor(v); };
  const x = i / 4, y = j / 4, a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  return (f(a, b) * (1 - su) + f(a + 1, b) * su) * (1 - sv) + (f(a, b + 1) * (1 - su) + f(a + 1, b + 1) * su) * sv < 0.38;
}

/** Each plot cell's distance to its plot's edge (another owner, or none), m: a chamfer pass each way. */
function edgeDistance(owner: Int32Array, n: number, step: number): Float32Array {
  const d = new Float32Array(n * n).fill(1e9);
  for (let c = 0; c < n * n; c++) {
    if (!owner[c]) { d[c] = 0; continue; }
    const i = c % n, j = (c - i) / n;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= n || nj >= n || owner[nj * n + ni] !== owner[c]) { d[c] = step / 2; break; }
    }
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const c = j * n + i; if (i) d[c] = Math.min(d[c]!, d[c - 1]! + step); if (j) d[c] = Math.min(d[c]!, d[c - n]! + step); }
  for (let j = n - 1; j >= 0; j--) for (let i = n - 1; i >= 0; i--) { const c = j * n + i; if (i < n - 1) d[c] = Math.min(d[c]!, d[c + 1]! + step); if (j < n - 1) d[c] = Math.min(d[c]!, d[c + n]! + step); }
  return d;
}

/** A hedge's bushes: one on each edge between a garden cell and a cell of another plot or a road (not the house, not
 * the open field beyond, which a plot meets without a hedge), jittered off the edge's middle; the old town's yards are
 * walled by their houses, so only the gardens get hedges. */
function hedgesOf(t: PlotInputs, owner: Int32Array, rnd: () => number, plotsOf: Map<number, { old: boolean }>, near: (c: number) => number): number[] {
  const out: number[] = [];
  for (let c = 0; c < t.n * t.n; c++) {
    const o = owner[c]!;
    // The old town's yards are walled by their houses; the gardens behind them are hedged as any.
    if (!o || t.houseOf[c] || (plotsOf.get(o)!.old && near(c) <= YARD_DEPTH + 1)) continue;
    const i = c % t.n, j = (c - i) / t.n;
    for (const [di, dj] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= t.n || nj >= t.n) continue;
      const d = nj * t.n + ni, other = owner[d]!, isRoad = t.roadEdge[d]! < 0.5;
      // Between two plots: once (from the lower owner); towards a road: always.
      // Between two plots once (from the lower owner), and only where the pair keeps a hedge (two in three: the rest a
      // fence or nothing); towards a road always.
      const pair = other && other !== o && !t.houseOf[d] && o < other && ((o * 7919 + other * 104729) % 3) !== 0;
      if (!(isRoad || pair)) continue;
      const x = t.x0 + (i + di / 2) * t.step + (rnd() - 0.5) * 0.4, y = t.y0 + (j + dj / 2) * t.step + (rnd() - 0.5) * 0.4;
      out.push(x, y, di !== 0 ? Math.PI / 2 : 0);
    }
  }
  return out;
}

/** Fruit trees: one to three in each orchard's and vegetable garden's back, on cells at least 3 m inside the plot. */
function fruitOf(t: PlotInputs, owner: Int32Array, cells: Uint8Array, plotsOf: Map<number, { old: boolean }>, rnd: () => number): number[] {
  const byPlot = new Map<number, number[]>();
  for (let c = 0; c < t.n * t.n; c++) {
    const use = cells[4 * c]!;
    const old = plotsOf.get(owner[c]!)?.old, behind = old && cells[4 * c + 3]! >= (YARD_DEPTH + 3) * 10;
    if ((use === USE.orchard || use === USE.beds || behind) && cells[4 * c + 2]! >= 30) {
      let l = byPlot.get(owner[c]!);
      if (!l) byPlot.set(owner[c]!, (l = []));
      l.push(c);
    }
  }
  const out: number[] = [];
  for (const list of byPlot.values()) {
    const n = Math.min(list.length, 1 + Math.floor(rnd() * 3));
    for (let k = 0; k < n; k++) {
      const c = list[Math.floor(rnd() * list.length)]!, i = c % t.n, j = (c - i) / t.n;
      out.push(t.x0 + (i + rnd() - 0.5) * t.step, t.y0 + (j + rnd() - 0.5) * t.step);
    }
  }
  return out;
}
