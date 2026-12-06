/**
 * @module
 * A building's outline worked as geometry (houseShapes.ts): its area and oriented box, the wings of an outline that is
 * not one rectangle, which other building a point is in, and an outline's triangles.
 */

import type { Footprint } from './houseTypes';

/** An outline's area (positive) and whether it runs anticlockwise. */
export function ringArea(r: ArrayLike<number>): { area: number; ccw: boolean } {
  let a = 0;
  for (let k = 0, m = r.length / 2, p = m - 1; k < m; p = k++) a += r[2 * p]! * r[2 * k + 1]! - r[2 * k]! * r[2 * p + 1]!;
  return { area: Math.abs(a / 2), ccw: a > 0 };
}

/** An outline's oriented box (the least area over its edges' directions): its middle, long axis, length and width,
 * and how much of it the outline fills. */
export function orientedBox(r: ArrayLike<number>): { cx: number; cy: number; ux: number; uy: number; length: number; width: number; fill: number } {
  const m = r.length / 2;
  let best = { area: Infinity, cx: 0, cy: 0, ux: 1, uy: 0, length: 0, width: 0 };
  for (let k = 0; k < m; k++) {
    const dx = r[2 * ((k + 1) % m)]! - r[2 * k]!, dy = r[2 * ((k + 1) % m) + 1]! - r[2 * k + 1]!, d = Math.hypot(dx, dy);
    if (d < 1e-6) continue;
    const ux = dx / d, uy = dy / d;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (let j = 0; j < m; j++) { const a = r[2 * j]! * ux + r[2 * j + 1]! * uy, b = -r[2 * j]! * uy + r[2 * j + 1]! * ux; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    const area = (a1 - a0) * (b1 - b0);
    if (area < best.area) {
      const ca = (a0 + a1) / 2, cb = (b0 + b1) / 2, long = a1 - a0 >= b1 - b0;
      best = { area, cx: ca * ux - cb * uy, cy: ca * uy + cb * ux, ux: long ? ux : -uy, uy: long ? uy : ux, length: Math.max(a1 - a0, b1 - b0), width: Math.min(a1 - a0, b1 - b0) };
    }
  }
  return { cx: best.cx, cy: best.cy, ux: best.ux, uy: best.uy, length: best.length, width: best.width, fill: ringArea(r).area / Math.max(best.area, 1e-6) };
}

/** Whether a point is inside one of the buildings but `self` (a grid of 16 m cells over their outlines' bounds). */
export function othersIndex(list: readonly Footprint[]): (x: number, y: number, self: number) => boolean {
  const cells = new Map<number, number[]>(), key = (i: number, j: number) => (i + 50000) * 100000 + j + 50000, SIZE = 16;
  list.forEach((f, n) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let k = 0; k < f.ring.length; k += 2) { x0 = Math.min(x0, f.ring[k]!); x1 = Math.max(x1, f.ring[k]!); y0 = Math.min(y0, f.ring[k + 1]!); y1 = Math.max(y1, f.ring[k + 1]!); }
    for (let i = Math.floor(x0 / SIZE); i <= Math.floor(x1 / SIZE); i++) for (let j = Math.floor(y0 / SIZE); j <= Math.floor(y1 / SIZE); j++) {
      const c = cells.get(key(i, j));
      if (c) c.push(n); else cells.set(key(i, j), [n]);
    }
  });
  return (x, y, self) => (cells.get(key(Math.floor(x / SIZE), Math.floor(y / SIZE))) ?? []).some(n => n !== self && inRing(list[n]!.ring, x, y));
}

/** Whether (x, y) is inside the ring (x, y pairs). */
function inRing(r: ArrayLike<number>, x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = r.length / 2 - 1; i < r.length / 2; j = i++) {
    const xi = r[2 * i]!, yi = r[2 * i + 1]!, xj = r[2 * j]!, yj = r[2 * j + 1]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** The cell of the wings' cover, m; the least a wing covers, m²; how much of the outline the wings must cover. */
const CELL_M = 0.5, WING_MIN_M2 = 12, WING_COVER = 0.88;

/** An outline that is not one rectangle (an L, a T, a farm's U) as up to four rectangles, each built as its own wing
 * with its own roof (their roofs meet as real wings' do): the outline rasterised in its oriented box's frame, the
 * largest rectangle of inside cells taken, then the next, while they add WING_MIN_M2 m²; null if they cover less than
 * WING_COVER of it (then it keeps its outline under a flat roof). */
export function wings(r: ArrayLike<number>, box: ReturnType<typeof orientedBox>): ReturnType<typeof orientedBox>[] | null {
  const { cx, cy, ux, uy } = box, nx = Math.max(1, Math.round(box.length / CELL_M)), ny = Math.max(1, Math.round(box.width / CELL_M));
  if (nx * ny > 40000) return null;
  const sx = box.length / nx, sy = box.width / ny, m = r.length / 2, inside = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = -box.length / 2 + (i + 0.5) * sx, b = -box.width / 2 + (j + 0.5) * sy, x = cx + ux * a - uy * b, y = cy + uy * a + ux * b;
    let ins = false;
    for (let k = 0, p = m - 1; k < m; p = k++) {
      const ax = r[2 * p]!, ay = r[2 * p + 1]!, bx = r[2 * k]!, by = r[2 * k + 1]!;
      if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) ins = !ins;
    }
    inside[j * nx + i] = ins ? 1 : 0;
  }
  const total = inside.reduce((t, v) => t + v, 0), out: ReturnType<typeof orientedBox>[] = [];
  let covered = 0;
  while (out.length < 4) {
    const best = largestRect(inside, nx, ny);
    if (best.area * sx * sy < WING_MIN_M2) break;
    for (let j = best.j0; j <= best.j1; j++) for (let i = best.i0; i <= best.i1; i++) inside[j * nx + i] = 2;
    covered += best.area;
    const a = -box.length / 2 + ((best.i0 + best.i1 + 1) / 2) * sx, b = -box.width / 2 + ((best.j0 + best.j1 + 1) / 2) * sy;
    const L = (best.i1 - best.i0 + 1) * sx, Wd = (best.j1 - best.j0 + 1) * sy, long = L >= Wd;
    out.push({ cx: cx + ux * a - uy * b, cy: cy + uy * a + ux * b, ux: long ? ux : -uy, uy: long ? uy : ux, length: Math.max(L, Wd), width: Math.min(L, Wd), fill: 1 });
  }
  return covered >= WING_COVER * total && out.length ? out : null;
}

/** The largest rectangle of cells equal to 1 in a grid (the histogram method). */
function largestRect(g: Uint8Array, nx: number, ny: number): { area: number; i0: number; i1: number; j0: number; j1: number } {
  const h = new Int32Array(nx);
  let best = { area: 0, i0: 0, i1: -1, j0: 0, j1: -1 };
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) h[i] = g[j * nx + i] === 1 ? h[i]! + 1 : 0;
    const stack: number[] = [];
    for (let i = 0; i <= nx; i++) {
      const hi = i < nx ? h[i]! : 0;
      while (stack.length && h[stack.at(-1)!]! >= hi) {
        const top = stack.pop()!, height = h[top]!, left = stack.length ? stack.at(-1)! + 1 : 0, area = height * (i - left);
        if (area > best.area) best = { area, i0: left, i1: i - 1, j0: j - height + 1, j1: j };
      }
      stack.push(i);
    }
  }
  return best;
}

/** a × b. */
export function cross(a: number[], b: number[]): number[] {
  return [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
}

/** A simple polygon's triangles by ear clipping (indices into its points). */
export function earcut(r: ArrayLike<number>): number[] {
  const m = r.length / 2, { ccw } = ringArea(r), index = [...Array(m).keys()];
  if (!ccw) index.reverse();
  const out: number[] = [], X = (i: number) => r[2 * i]!, Y = (i: number) => r[2 * i + 1]!;
  const convex = (a: number, b: number, c: number) => (X(b) - X(a)) * (Y(c) - Y(a)) - (X(c) - X(a)) * (Y(b) - Y(a)) > 1e-9;
  const inside = (p: number, a: number, b: number, c: number) => {
    const d = (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) => (x1 - x3) * (y2 - y3) - (x2 - x3) * (y1 - y3);
    const d1 = d(X(p), Y(p), X(a), Y(a), X(b), Y(b)), d2 = d(X(p), Y(p), X(b), Y(b), X(c), Y(c)), d3 = d(X(p), Y(p), X(c), Y(c), X(a), Y(a));
    return d1 >= 0 && d2 >= 0 && d3 >= 0;
  };
  let guard = 0;
  while (index.length > 3 && guard++ < m * m) {
    let cut = false;
    for (let k = 0; k < index.length; k++) {
      const a = index[(k + index.length - 1) % index.length]!, b = index[k]!, c = index[(k + 1) % index.length]!;
      if (!convex(a, b, c) || index.some(p => p !== a && p !== b && p !== c && inside(p, a, b, c))) continue;
      out.push(a, b, c);
      index.splice(k, 1);
      cut = true;
      break;
    }
    if (!cut) break;
  }
  if (index.length === 3) out.push(index[0]!, index[1]!, index[2]!);
  return out;
}
