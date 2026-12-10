/**
 * The hard edges as distance fields (the look trial's step 3, the lead's finding on step 1: "every boundary is a soft
 * blur"). A road's, a river's and a house's edge are lines on the map, not cells: so the bake stores, on the patch's
 * grid, how far each spot lies from them, and the shader cuts each edge at its true line, about a pixel wide at any
 * distance. A distance interpolates between cells as a straight line does, so a 2 m grid draws a straight edge.
 *
 * - lines (roads, rivers, streams): each spot's distance to the nearest line's centre, that line's half-width and its
 *   kind (the shader's edge is distance − half-width: 0 on the edge, negative on the line);
 * - footprints (houses): each spot's signed distance to the nearest footprint's outline, negative inside.
 *
 * Measured out to `reach` m (past it, the spot is far from all of them). Pure.
 *
 * @module
 */

/** The grid: `n` cells a row, `ny` rows (n when not given: a square), of `step` m from (x0, y0). */
export interface Grid { n: number; ny?: number; step: number; x0: number; y0: number }
/** A line on the map: its points (x, y, z triples), its full width, m, and a kind (the caller's code, 0–255). */
export interface EdgeLine { pts: readonly number[]; width: number; kind: number }

/** Each spot's distance to the nearest line's centre (m; `reach` past it), that line's half-width (m) and kind. */
export function lineDistance(lines: readonly EdgeLine[], g: Grid, reach: number): { dist: Float32Array; half: Float32Array; kind: Uint8Array } {
  const N = g.n * (g.ny ?? g.n), dist = new Float32Array(N).fill(reach), half = new Float32Array(N), kind = new Uint8Array(N);
  for (const l of lines) {
    const h = l.width / 2, r = reach + h;
    for (let k = 3; k < l.pts.length; k += 3) {
      const ax = l.pts[k - 3]!, ay = l.pts[k - 2]!, bx = l.pts[k]!, by = l.pts[k + 1]!;
      const [i0, i1, j0, j1] = cellBox(g, Math.min(ax, bx) - r, Math.max(ax, bx) + r, Math.min(ay, by) - r, Math.max(ay, by) + r);
      const dx = bx - ax, dy = by - ay, d2 = dx * dx + dy * dy || 1;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = g.x0 + i * g.step, y = g.y0 + j * g.step, t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / d2));
        const d = Math.hypot(x - ax - t * dx, y - ay - t * dy), c = j * g.n + i;
        // The nearest edge wins (distance less half-width), so a wide road beside a narrow one keeps its own edge.
        if (d - h < dist[c]! - half[c]!) { dist[c] = d; half[c] = h; kind[c] = l.kind; }
      }
    }
  }
  return { dist, half, kind };
}

/** Each spot's signed distance to the nearest footprint's outline (m; negative inside, ±`reach` past it). Footprints
 * are rings of x, y pairs. */
export function footprintDistance(rings: readonly (readonly number[])[], g: Grid, reach: number): Float32Array {
  const out = new Float32Array(g.n * (g.ny ?? g.n)).fill(reach);
  for (const ring of rings) {
    const m = ring.length / 2;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let k = 0; k < m; k++) { x0 = Math.min(x0, ring[2 * k]!); x1 = Math.max(x1, ring[2 * k]!); y0 = Math.min(y0, ring[2 * k + 1]!); y1 = Math.max(y1, ring[2 * k + 1]!); }
    const [i0, i1, j0, j1] = cellBox(g, x0 - reach, x1 + reach, y0 - reach, y1 + reach);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = g.x0 + i * g.step, y = g.y0 + j * g.step;
      let d = Infinity, inside = false;
      for (let k = 0, p = m - 1; k < m; p = k++) {
        const ax = ring[2 * p]!, ay = ring[2 * p + 1]!, bx = ring[2 * k]!, by = ring[2 * k + 1]!;
        const dx = bx - ax, dy = by - ay, t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
        d = Math.min(d, Math.hypot(x - ax - t * dx, y - ay - t * dy));
        if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
      }
      const s = inside ? -d : d, c = j * g.n + i;
      if (Math.abs(s) < Math.abs(out[c]!) || (inside && out[c]! > 0)) out[c] = Math.max(-reach, Math.min(reach, s));
    }
  }
  return out;
}

/** The cells (inclusive) of grid `g` covering the box (x0..x1, y0..y1). */
function cellBox(g: Grid, x0: number, x1: number, y0: number, y1: number): [number, number, number, number] {
  const c = (v: number, most: number) => Math.min(most - 1, Math.max(0, v)), ny = g.ny ?? g.n;
  return [c(Math.floor((x0 - g.x0) / g.step), g.n), c(Math.ceil((x1 - g.x0) / g.step), g.n), c(Math.floor((y0 - g.y0) / g.step), ny), c(Math.ceil((y1 - g.y0) / g.step), ny)];
}
