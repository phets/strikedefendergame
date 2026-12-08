/**
 * The flood's water as the picture lays it (in the strike video game; the owner's approval of 2026-12-02): the rules'
 * own flood table (src/rules/dam.ts FloodFile, baked from Rendering's dam-break solver) turned into a grid of vertices
 * at its cells' corners, each with the four cells round it (their bed, when the water comes, how deep it gets and when
 * it is dry again) and the way the water runs there. The water's surface is then worked out on the GPU from the time
 * since the breach (floodWater.ts), so the picture's front is the rules' front, cell for cell.
 *
 * The bed: the drawn ground, but under the dam's footprint, cut to the breach's floor as the solver cut it
 * (tools/flood/damBreak.py on branch proto/flood: the footprint padded by `pad` m down to `floor` m NN).
 *
 * Pure arithmetic, no three: tests/render/floodGrid.test.ts.
 *
 * @module
 */
import type { FloodFile } from '../../rules/dam';

/** A dam's drawn footprint (the area's frame, m), as the solver cut it at the breach. */
export interface DamCut { footprint: readonly (readonly [number, number])[]; pad: number; floor: number }

/** The flood's grid: its first cell's row and column in the table, its vertices across and up, the corner of its first
 * vertex (m), the cell (m), and per vertex: its place (east, north, m), the drawn ground there (m), its four cells
 * (each bed m, arrival s, deepest m, dry s; a dry cell's arrival is NEVER) and the water's run (east, north, m/s). */
export interface FloodGrid {
  row0: number; col0: number; across: number; up: number; x0: number; y0: number; cell: number;
  place: Float32Array; ground: Float32Array; cells: Float32Array[]; run: Float32Array;
  /** Per vertex, 1 in the breach's gap (isGap), else 0. */
  gap: Float32Array;
  /** The cells by arrival (each row, col and arrival, s), first to last: the front's spray reads them in order. */
  byArrival: readonly (readonly [row: number, col: number, arrive: number])[];
}

/** A cell the water never reaches: its arrival, s. */
export const NEVER = 1e6;
/** The fastest the drawn water runs, m/s. */
const RUN_MOST = 14;

/** Distance from (x, y) to the closed outline `ring`, m (0 inside it). */
export function toFootprint(ring: readonly (readonly [number, number])[], x: number, y: number): number {
  let inside = false, d = Infinity;
  for (let k = 0, j = ring.length - 1; k < ring.length; j = k++) {
    const [ax, ay] = ring[j]!, [bx, by] = ring[k]!;
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay || 1e-9) + ax) inside = !inside;
    const dx = bx - ax, dy = by - ay, u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    d = Math.min(d, Math.hypot(x - ax - u * dx, y - ay - u * dy));
  }
  return inside ? 0 : d;
}

/** The flood grid of table `f` over the drawn ground `groundAt`, with the dam's cut `cut` (none: the bed is the ground)
 * and its gap `isGap` (where the breach's sheet of water runs over the drawn bank; none: nowhere). */
export function floodGrid(f: FloodFile, groundAt: (x: number, y: number) => number, cut?: DamCut, isGap?: (x: number, y: number) => boolean): FloodGrid {
  let row0 = Infinity, col0 = Infinity, row1 = -Infinity, col1 = -Infinity;
  for (const [r, c] of f.cells) { row0 = Math.min(row0, r); col0 = Math.min(col0, c); row1 = Math.max(row1, r); col1 = Math.max(col1, c); }
  // (A cell's margin round the wetted cells: the shore's vertices.)
  row0 -= 1; col0 -= 1; row1 += 1; col1 += 1;
  const rows = row1 - row0 + 1, cols = col1 - col0 + 1, across = cols + 1, up = rows + 1, n = across * up;
  const arrive = new Float32Array(rows * cols).fill(NEVER), deepest = new Float32Array(rows * cols), dry = new Float32Array(rows * cols), bed = new Float32Array(rows * cols);
  for (const [r, c, a, d, w] of f.cells) { const k = (r - row0) * cols + (c - col0); arrive[k] = a; deepest[k] = d / 100; dry[k] = w; }
  const middleOf = (r: number, c: number) => [f.x0 + (c + 0.5) * f.cell, f.y0 + (r + 0.5) * f.cell] as const;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const [x, y] = middleOf(r + row0, c + col0), g = groundAt(x, y);
    bed[r * cols + c] = cut && toFootprint(cut.footprint, x, y) <= cut.pad ? Math.min(g, cut.floor) : g;
  }
  // The water's run per cell: down the arrival's slope (the front goes from the early cells to the late), as fast as
  // the front moves there.
  const runE = new Float32Array(rows * cols), runN = new Float32Array(rows * cols);
  const at = (r: number, c: number) => (r < 0 || c < 0 || r >= rows || c >= cols ? NEVER : arrive[r * cols + c]!);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const a = at(r, c);
    if (a >= NEVER) continue;
    const slope = (p: number, q: number) => (p < NEVER && q < NEVER ? (q - p) / (2 * f.cell) : p < NEVER ? (a - p) / f.cell : q < NEVER ? (q - a) / f.cell : 0);
    const ge = slope(at(r, c - 1), at(r, c + 1)), gn = slope(at(r - 1, c), at(r + 1, c)), g2 = ge * ge + gn * gn;
    // (The front's speed is 1 / |grad arrival|; the water runs that way.)
    const speed = g2 > 1e-6 ? Math.min(RUN_MOST, 1 / Math.sqrt(g2)) : 0, k = r * cols + c;
    runE[k] = g2 > 1e-6 ? (ge / Math.sqrt(g2)) * speed : 0;
    runN[k] = g2 > 1e-6 ? (gn / Math.sqrt(g2)) * speed : 0;
  }
  const x0 = f.x0 + col0 * f.cell, y0 = f.y0 + row0 * f.cell;
  const place = new Float32Array(n * 2), ground = new Float32Array(n), run = new Float32Array(n * 2), gap = new Float32Array(n);
  const cells = [0, 1, 2, 3].map(() => new Float32Array(n * 4));
  for (let j = 0; j < up; j++) for (let i = 0; i < across; i++) {
    const v = j * across + i, x = x0 + i * f.cell, y = y0 + j * f.cell;
    place[v * 2] = x; place[v * 2 + 1] = y; ground[v] = groundAt(x, y);
    gap[v] = isGap?.(x, y) ? 1 : 0;
    let wet = 0, runE0 = 0, runN0 = 0;
    // (Its four cells: south-west, south-east, north-west, north-east.)
    for (let q = 0; q < 4; q++) {
      const r = j - 1 + (q >> 1), c = i - 1 + (q & 1), inside = r >= 0 && c >= 0 && r < rows && c < cols, k = r * cols + c, o = cells[q]!;
      o[v * 4] = inside ? bed[k]! : ground[v]!; o[v * 4 + 1] = inside ? arrive[k]! : NEVER; o[v * 4 + 2] = inside ? deepest[k]! : 0; o[v * 4 + 3] = inside ? dry[k]! : 0;
      if (inside && arrive[k]! < NEVER) { runE0 += runE[k]!; runN0 += runN[k]!; wet++; }
    }
    if (wet) { run[v * 2] = runE0 / wet; run[v * 2 + 1] = runN0 / wet; }
  }
  const byArrival = f.cells.map(([r, c, a]) => [r, c, a] as const).sort((p, q) => p[2] - q[2] || p[0] - q[0] || p[1] - q[1]);
  return { row0, col0, across, up, x0, y0, cell: f.cell, place, ground, cells, run, gap, byArrival };
}

/** How long a cell's water takes to rise to its deepest, s. */
const riseOf = (deepest: number): number => Math.min(25, Math.max(2, deepest * 0.8));

/** A cell's water at `since` s after the breach, m: none before it comes, rising over its rise time (the deeper, the
 * longer the wave takes to build), then falling back to nothing as it dries. The shader's own (floodWater.ts), here for
 * the CPU's checks and spray. */
export function depthAt(arrive: number, deepest: number, dry: number, since: number): number {
  if (arrive >= NEVER || since < arrive - 0.5) return 0;
  const rise = riseOf(deepest), up = smooth(arrive - 0.5, arrive + rise, since), fallFrom = arrive + rise + (dry - arrive - rise) * 0.35;
  return deepest * up * (1 - smooth(fallFrom, Math.max(fallFrom + 1, dry), since));
}


/** Hermite step from `a` to `b`. */
const smooth = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The grid's vertex at the north-east corner of the cell holding (x, y), whose south-west cell (cells[0]) it is; -1
 * outside the grid. */
function cornerOf(g: FloodGrid, x: number, y: number): number {
  const i = Math.floor((x - g.x0) / g.cell) + 1, j = Math.floor((y - g.y0) / g.cell) + 1;
  return i < 1 || j < 1 || i >= g.across || j >= g.up ? -1 : j * g.across + i;
}

/** The water's surface at (x, y) `since` s after the breach, m (its cell's bed plus its depth), and its depth there;
 * null outside the flood's cells. */
export function surfaceAt(g: FloodGrid, x: number, y: number, since: number): { z: number; depth: number } | null {
  const v = cornerOf(g, x, y), c = g.cells[0]!;
  if (v < 0 || c[v * 4 + 1]! >= NEVER) return null;
  const depth = depthAt(c[v * 4 + 1]!, c[v * 4 + 2]!, c[v * 4 + 3]!, since);
  return { z: c[v * 4]! + depth, depth };
}

/** The water's run at (x, y), m/s (east, north), from the vertices round it (bilinear); none outside the grid. */
export function runAt(g: FloodGrid, x: number, y: number): [number, number] {
  const fx = (x - g.x0) / g.cell, fy = (y - g.y0) / g.cell, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, w = fy - j;
  if (i < 0 || j < 0 || i + 1 >= g.across || j + 1 >= g.up) return [0, 0];
  const at = (a: number, b: number, k: number) => g.run[((j + b) * g.across + i + a) * 2 + k]!;
  const lerp = (k: number) => (at(0, 0, k) * (1 - u) + at(1, 0, k) * u) * (1 - w) + (at(0, 1, k) * (1 - u) + at(1, 1, k) * u) * w;
  return [lerp(0), lerp(1)];
}
