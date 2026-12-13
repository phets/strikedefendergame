/**
 * The missions' areas on the map (a video game's mission chooser, the owner's 2026-12-11: each mission drawn as the
 * area it is fought over, its border following natural features, the 1985 border, the roads, the rivers): pure. Each
 * area grows out from its mission's place over a grid of the map, every cell's crossing cost raised where a feature
 * runs (crossing the border, a river or a main road is dear), so where two areas meet, their border settles on those
 * lines. A Dijkstra over the grid's eight neighbours.
 *
 * @module
 */

/** A grid of the map: its cells across and down, and each cell's crossing cost (1 for open ground). */
export interface CostGrid { w: number; h: number; cost: Float32Array }

/** The eight neighbours and their step lengths. */
const STEPS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]] as const;

/** A binary heap of cells by their distance (dist kept as float64: as float32 the sums stalled and it never ended). */
class Heap {
  private cells: number[] = [];
  private keys: number[] = [];
  get size(): number { return this.cells.length; }
  push(cell: number, key: number): void {
    const c = this.cells, k = this.keys;
    c.push(cell); k.push(key);
    let i = c.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p]! <= k[i]!) break;
      [c[p], c[i]] = [c[i]!, c[p]!]; [k[p], k[i]] = [k[i]!, k[p]!];
      i = p;
    }
  }
  /** The nearest cell and its key, taken off. */
  pop(out: { cell: number; key: number }): void {
    const c = this.cells, k = this.keys;
    out.cell = c[0]!; out.key = k[0]!;
    const lc = c.pop()!, lk = k.pop()!;
    if (!c.length) return;
    c[0] = lc; k[0] = lk;
    let i = 0;
    for (;;) {
      const l = i * 2 + 1, r = l + 1;
      let m = i;
      if (l < c.length && k[l]! < k[m]!) m = l;
      if (r < c.length && k[r]! < k[m]!) m = r;
      if (m === i) break;
      [c[m], c[i]] = [c[i]!, c[m]!]; [k[m], k[i]] = [k[i]!, k[m]!];
      i = m;
    }
  }
}

/** The areas of `seeds` (cells: [i across, j down]) over `grid`: each cell's area (the seed's index; -1 none reached),
 * by the cheapest way from the seeds, a step's cost its length times the two cells' mean cost. */
export function areasOf(grid: CostGrid, seeds: readonly (readonly [number, number])[]): Int16Array {
  const { w, h, cost } = grid, n = w * h, id = new Int16Array(n).fill(-1), dist = new Float64Array(n).fill(Infinity), heap = new Heap();
  seeds.forEach(([si, sj], k) => {
    const i = Math.min(w - 1, Math.max(0, Math.round(si))), j = Math.min(h - 1, Math.max(0, Math.round(sj))), c = j * w + i;
    if (dist[c] === 0) return;
    dist[c] = 0; id[c] = k; heap.push(c, 0);
  });
  const top = { cell: 0, key: 0 };
  while (heap.size) {
    heap.pop(top);
    const c = top.cell, d = top.key;
    if (d > dist[c]!) continue;
    const i = c % w, j = (c - i) / w;
    for (const [di, dj, len] of STEPS) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= w || nj >= h) continue;
      const m = nj * w + ni, nd = d + (len * (cost[c]! + cost[m]!)) / 2;
      if (nd < dist[m]!) { dist[m] = nd; id[m] = id[c]!; heap.push(m, nd); }
    }
  }
  return id;
}

/** Whether cell (i, j) of `ids` (`w` across, `h` down) lies on its area's border: a neighbour (right or below) in
 * another area. */
export function isBorder(ids: Int16Array, w: number, h: number, i: number, j: number): boolean {
  const a = ids[j * w + i];
  return (i + 1 < w && ids[j * w + i + 1] !== a) || (j + 1 < h && ids[(j + 1) * w + i] !== a);
}

/** The cells of area `k` in `ids`: their count and their mean place (i, j). */
export function areaMiddle(ids: Int16Array, w: number, k: number): { n: number; i: number; j: number } {
  let n = 0, si = 0, sj = 0;
  for (let c = 0; c < ids.length; c++) if (ids[c] === k) { n++; si += c % w; sj += Math.floor(c / w); }
  return { n, i: n ? si / n : 0, j: n ? sj / n : 0 };
}

/** Where a box lies wholly inside area `k` of `ids` (`w` across, `h` down), its cells from `c0` to `c1` across and `r0`
 * to `r1` down of its anchor's cell: the anchor's cell (i, j) nearest `near` (cells) of all such, or null where none
 * fits. A summed table of the area's cells, so each place is four reads. */
export function boxIn(ids: Int16Array, w: number, h: number, k: number, box: readonly [number, number, number, number], near: readonly [number, number]): [number, number] | null {
  const [c0, c1, r0, r1] = box.map(Math.round) as [number, number, number, number], sw = w + 1, sum = new Int32Array(sw * (h + 1));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) sum[(j + 1) * sw + i + 1] = (ids[j * w + i] === k ? 1 : 0) + sum[j * sw + i + 1]! + sum[(j + 1) * sw + i]! - sum[j * sw + i]!;
  const full = (c1 - c0 + 1) * (r1 - r0 + 1);
  let best: [number, number] | null = null, bestD = Infinity;
  for (let j = -r0; j < h - r1; j++) for (let i = -c0; i < w - c1; i++) {
    const d = (i - near[0]) ** 2 + (j - near[1]) ** 2;
    if (d >= bestD) continue;
    const a = j + r0, b = j + r1 + 1, l = i + c0, r = i + c1 + 1;
    if (sum[b * sw + r]! - sum[a * sw + r]! - sum[b * sw + l]! + sum[a * sw + l]! === full) { best = [i, j]; bestD = d; }
  }
  return best;
}
