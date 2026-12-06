/**
 * The open-data area baker's frame and rasters (a video game's terrain, tools/bake/openArea.ts): the area's
 * equirectangular frame round its centre, rasters of class bytes, areas painted into them even-odd (holes kept out),
 * the sea flooded from a coastline's sides, and the map's areas as closed rings in the frame.
 *
 * @module
 */

import type { El, LatLon } from './fetchOsm.ts';

/** Metres in a degree of latitude (the old game's equirectangular frame: 6,378,137 m × π / 180). */
const KY = 111319.49079327357;

// ---------------------------------------------------------------------------------------------------------------
// The frame.

/** The area's frame: equirectangular round its centre, as the old game's (x m east, y m north). */
export function frameOf(c: LatLon) {
  const kx = KY * Math.cos((c.lat * Math.PI) / 180);
  return {
    centre: c, kx, ky: KY,
    to: (p: LatLon): [number, number] => [(p.lon - c.lon) * kx, (p.lat - c.lat) * KY],
    from: (x: number, y: number): LatLon => ({ lat: c.lat + y / KY, lon: c.lon + x / kx }),
  };
}
/** The area's frame (frameOf). */
export type Frame = ReturnType<typeof frameOf>;

// ---------------------------------------------------------------------------------------------------------------
// Rasters.

/** A raster of class bytes: nx × ny cells `step` m apart, cell (i, j) centred on (x0 + i·step, y0 + j·step). */
export interface Raster { x0: number; y0: number; step: number; nx: number; ny: number; ids: Uint8Array }

/** A raster filled with `fill`. */
export const raster = (x0: number, y0: number, step: number, nx: number, ny: number, fill: number): Raster => ({ x0, y0, step, nx, ny, ids: new Uint8Array(nx * ny).fill(fill) });

/** Paints `value` into the cells whose centre lies inside the rings (even-odd over all of them, so holes stay out). */
export function fillRings(r: Raster, rings: readonly (readonly [number, number])[][], value: number): void {
  const edges: [number, number, number, number][] = [];
  let ylo = Infinity, yhi = -Infinity;
  for (const ring of rings) for (let k = 0; k < ring.length; k++) {
    const a = ring[k]!, b = ring[(k + 1) % ring.length]!;
    if (a[1] === b[1]) continue;
    edges.push([a[0], a[1], b[0], b[1]]); ylo = Math.min(ylo, a[1], b[1]); yhi = Math.max(yhi, a[1], b[1]);
  }
  if (!edges.length) return;
  const j0 = Math.max(0, Math.ceil((ylo - r.y0) / r.step)), j1 = Math.min(r.ny - 1, Math.floor((yhi - r.y0) / r.step));
  const xs: number[] = [];
  for (let j = j0; j <= j1; j++) {
    const y = r.y0 + j * r.step;
    xs.length = 0;
    for (const [ax, ay, bx, by] of edges) if ((ay > y) !== (by > y)) xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i0 = Math.max(0, Math.ceil((xs[k]! - r.x0) / r.step)), i1 = Math.min(r.nx - 1, Math.floor((xs[k + 1]! - r.x0) / r.step));
      for (let i = i0; i <= i1; i++) r.ids[j * r.nx + i] = value;
    }
  }
}

/** The cells a line passes through, 4-connected (so a flood cannot slip between two diagonal cells): their indices. */
function lineCells(r: Raster, pts: readonly (readonly [number, number])[]): number[] {
  const out: number[] = [];
  for (let k = 1; k < pts.length; k++) {
    let x = (pts[k - 1]![0] - r.x0) / r.step, y = (pts[k - 1]![1] - r.y0) / r.step;
    const ex = (pts[k]![0] - r.x0) / r.step, ey = (pts[k]![1] - r.y0) / r.step;
    const n = Math.max(1, Math.ceil(Math.hypot(ex - x, ey - y) * 3)), dx = (ex - x) / n, dy = (ey - y) * (1 / n);
    let pi = Math.round(x), pj = Math.round(y);
    for (let s = 0; s <= n; s++, x += dx, y += dy) {
      const i = Math.round(x), j = Math.round(y);
      if (i !== pi && j !== pj && pi >= 0 && pj >= 0 && pi < r.nx && j >= 0 && j < r.ny) out.push(j * r.nx + pi);
      if (i >= 0 && j >= 0 && i < r.nx && j < r.ny) out.push(j * r.nx + i);
      pi = i; pj = j;
    }
  }
  return out;
}

/** The sea's cells: a flood from both sides of the coastlines at once (water on a line's right, land on its left),
 * each cell the side that reaches it first; the lines' own cells land. */
export function seaMask(r: Raster, coast: readonly (readonly [number, number])[][]): Uint8Array {
  const N = r.nx * r.ny, side = new Uint8Array(N), wall = new Uint8Array(N), queue = new Int32Array(N);
  for (const l of coast) for (const c of lineCells(r, l)) wall[c] = 1;
  let head = 0, tail = 0;
  const seed = (x: number, y: number, s: number) => {
    const i = Math.round((x - r.x0) / r.step), j = Math.round((y - r.y0) / r.step);
    if (i < 0 || j < 0 || i >= r.nx || j >= r.ny) return;
    const c = j * r.nx + i;
    if (wall[c] || side[c]) return;
    side[c] = s; queue[tail++] = c;
  };
  const off = 1.5 * r.step;
  for (const l of coast) for (let k = 1; k < l.length; k++) {
    const [ax, ay] = l[k - 1]!, [bx, by] = l[k]!, len = Math.hypot(bx - ax, by - ay);
    if (!len) continue;
    const nx = (by - ay) / len, ny = -(bx - ax) / len;
    for (let t = 0.25; t < 1; t += Math.max(0.25, r.step / len)) {
      const mx = ax + (bx - ax) * t, my = ay + (by - ay) * t;
      seed(mx + nx * off, my + ny * off, 1); seed(mx - nx * off, my - ny * off, 2);
    }
  }
  while (head < tail) {
    const c = queue[head++]!, i = c % r.nx, j = (c - i) / r.nx;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= r.nx || jj >= r.ny) continue;
      const d = jj * r.nx + ii;
      if (wall[d] || side[d]) continue;
      side[d] = side[c]!; queue[tail++] = d;
    }
  }
  const sea = new Uint8Array(N);
  for (let c = 0; c < N; c++) sea[c] = side[c] === 1 ? 1 : 0;
  return sea;
}

/** An element's closed rings in the frame: a closed way's ring, or a multipolygon's member ways joined end to end into
 * rings (a ring may be several ways), its member ways in `skip` left out; a way or chain that does not close is left
 * out (filled, it would paint a band across the map). */
export function ringsOf(e: El, f: Frame, skip: ReadonlySet<number>): [number, number][][] {
  const closed = (g: LatLon[]) => g.length >= 4 && g[0]!.lat === g.at(-1)!.lat && g[0]!.lon === g.at(-1)!.lon;
  if (e.type === 'way' && e.geometry) return closed(e.geometry) ? [e.geometry.map(f.to)] : [];
  if (e.type !== 'relation') return [];
  const key = (p: LatLon) => `${p.lat},${p.lon}`, open = (e.members ?? []).filter(m => m.type === 'way' && m.geometry && m.geometry.length >= 2 && m.role !== 'subarea' && !skip.has(m.ref ?? -1)).map(m => m.geometry!);
  const rings: [number, number][][] = [];
  while (open.length) {
    const ring = [...open.shift()!];
    for (let joined = true; joined && !closed(ring);) {
      joined = false;
      for (let k = 0; k < open.length; k++) {
        const w = open[k]!, end = key(ring.at(-1)!);
        if (key(w[0]!) === end) ring.push(...w.slice(1));
        else if (key(w.at(-1)!) === end) ring.push(...[...w].reverse().slice(1));
        else continue;
        open.splice(k, 1); joined = true; break;
      }
    }
    if (closed(ring)) rings.push(ring.map(f.to));
  }
  return rings;
}
