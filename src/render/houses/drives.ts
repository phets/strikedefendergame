/**
 * The yards' drives and the hedges' openings (in the strike video game; the owner on #422: "how are the cars ... supposed
 * to get onto the road if they're fenced in by hedges?"): each house within reach of a road gets a drive from its wall
 * to the road's edge, the shortest way; every hedge (hedges.bin's runs) is opened where a drive crosses it, a gate's
 * width, and where a road or a farm track runs through it (a field's gate). The cars park on the drives (propPlan.ts),
 * so each has its way out.
 *
 * @module
 */

/** A drive: from the house's wall (a, on its road-facing side) to the road's edge (b), m. */
export interface Drive { ax: number; ay: number; bx: number; by: number }

/** How far a road may be for a house to have a drive, m; a drive's opening's width through a hedge, m; how near a road's
 * edge a hedge is opened (a track or a lane through it), m; a hedge run's points resampled every, m. */
const DRIVE = { reach: 30, gap: 3.6, road: 0.6, every: 1 } as const;

/** The drives of `houses` (their outlines, x and y pairs, m) to the roads whose edges' distance is `roadAt` (m, less than 0
 * on a road): from the wall point nearest a road straight down the distance field's slope to its edge. */
export function drivesOf(houses: readonly { ring: ArrayLike<number> }[], roadAt: (x: number, y: number) => number): Drive[] {
  const out: Drive[] = [];
  for (const h of houses) {
    const n = h.ring.length / 2;
    let best = { x: 0, y: 0, d: Infinity };
    // (Its walls' middles and its corners: the one nearest a road, a wall's middle where they tie, a drive leaving a
    // corner along a wall.)
    for (let k = 0; k < n; k++) {
      const ax = h.ring[2 * k]!, ay = h.ring[2 * k + 1]!, bx = h.ring[2 * ((k + 1) % n)]!, by = h.ring[2 * ((k + 1) % n) + 1]!;
      for (const [x, y, tie] of [[(ax + bx) / 2, (ay + by) / 2, 0], [ax, ay, 0.05]] as const) { const d = roadAt(x, y); if (d + tie < best.d) best = { x, y, d: d + tie }; }
    }
    best.d = roadAt(best.x, best.y);
    if (best.d > DRIVE.reach || best.d < 0) continue;
    // (Down the field's slope, a metre at a time, to the road's edge.)
    let x = best.x, y = best.y;
    for (let k = 0; k < DRIVE.reach * 2 && roadAt(x, y) > 0.2; k++) {
      const gx = roadAt(x + 1, y) - roadAt(x - 1, y), gy = roadAt(x, y + 1) - roadAt(x, y - 1), l = Math.hypot(gx, gy);
      if (l < 1e-6) break;
      const step = Math.min(1, Math.max(0.2, roadAt(x, y)));
      x -= (gx / l) * step; y -= (gy / l) * step;
    }
    if (roadAt(x, y) <= 0.5) out.push({ ax: best.x, ay: best.y, bx: x, by: y });
  }
  return out;
}

/** The distance from (x, y) to drive `d`'s line, m. */
export function toDrive(d: Drive, x: number, y: number): number {
  const dx = d.bx - d.ax, dy = d.by - d.ay, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - d.ax) * dx + (y - d.ay) * dy) / l2));
  return Math.hypot(x - d.ax - dx * t, y - d.ay - dy * t);
}

/** hedges.bin's runs (each its point count, then its points' x, y, z) opened: resampled every metre, cut where a drive
 * passes (within half a gate's width of its line) or a road or track runs (its edge within DRIVE.road m), each run split
 * at its openings; in the same layout. */
export function openHedges(bin: Float32Array, drives: readonly Drive[], roadAt: (x: number, y: number) => number): Float32Array {
  const out: number[] = [], CELL = 40, grid = new Map<string, Drive[]>();
  for (const d of drives) for (let i = Math.floor(Math.min(d.ax, d.bx) / CELL) - 1; i <= Math.floor(Math.max(d.ax, d.bx) / CELL) + 1; i++) for (let j = Math.floor(Math.min(d.ay, d.by) / CELL) - 1; j <= Math.floor(Math.max(d.ay, d.by) / CELL) + 1; j++) (grid.get(`${i},${j}`) ?? grid.set(`${i},${j}`, []).get(`${i},${j}`)!).push(d);
  const isOpen = (x: number, y: number) => roadAt(x, y) < DRIVE.road || (grid.get(`${Math.floor(x / CELL)},${Math.floor(y / CELL)}`) ?? []).some(d => toDrive(d, x, y) < DRIVE.gap / 2);
  const flush = (run: number[]) => { if (run.length >= 6) out.push(run.length / 3, ...run); };
  for (let k = 0; k < bin.length;) {
    const count = bin[k++]!, pts: number[][] = [];
    for (let j = 0; j < count; j++, k += 3) pts.push([bin[k]!, bin[k + 1]!, bin[k + 2]!]);
    let run: number[] = [];
    for (let j = 0; j + 1 < pts.length; j++) {
      const [ax, ay, az] = pts[j]!, [bx, by, bz] = pts[j + 1]!, n = Math.max(1, Math.ceil(Math.hypot(bx! - ax!, by! - ay!) / DRIVE.every));
      for (let t = j === 0 ? 0 : 1; t <= n; t++) {
        const f = t / n, x = ax! + (bx! - ax!) * f, y = ay! + (by! - ay!) * f, z = az! + (bz! - az!) * f;
        if (isOpen(x, y)) { flush(run); run = []; } else run.push(x, y, z);
      }
    }
    flush(run);
  }
  return new Float32Array(out);
}
