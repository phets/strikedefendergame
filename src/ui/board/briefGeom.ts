/**
 * Plane geometry for the mission briefing's map (in the strike video game, a 1985 tower defence on a painted sand
 * table; the owner's approved briefing slide of 2026-12-13): polylines smoothed, thinned, resampled, offset and clipped,
 * and a coverage mask in sheet millimetres that marks where the ground is cleared (under the arrow, round the courses,
 * under a label). Pure: the bake (tools/bake/briefMaps.ts) and the map's marks (briefMap.ts) share it.
 *
 * @module
 */

/** A point, x and y. */
export type P = readonly [number, number];
/** A polyline (or a ring, its last point not repeated). */
export type Line = readonly P[];

/** Chaikin's corner cutting, `n` times, its ends kept (an open line). */
export function chaikin(pts: Line, n: number): P[] {
  let q: P[] = [...pts];
  for (let k = 0; k < n && q.length > 2; k++) {
    const o: P[] = [q[0]!];
    for (let i = 0; i + 1 < q.length; i++) {
      const a = q[i]!, b = q[i + 1]!;
      o.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
    }
    o.push(q[q.length - 1]!);
    q = o;
  }
  return q;
}

/** Chaikin's corner cutting of a ring, `n` times. */
export function chaikinClosed(ring: Line, n: number): P[] {
  let q: P[] = [...ring];
  for (let k = 0; k < n && q.length > 2; k++) {
    const o: P[] = [];
    for (let i = 0; i < q.length; i++) {
      const a = q[i]!, b = q[(i + 1) % q.length]!;
      o.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
    }
    q = o;
  }
  return q;
}

/** The distance from `p` to the segment a b. */
function toSegment(p: P, a: P, b: P): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** `pts` thinned (Douglas-Peucker) to within `tol`, its ends kept. */
export function simplify(pts: Line, tol: number): P[] {
  if (pts.length < 3) return [...pts];
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop()!;
    let far = -1, at = -1;
    for (let k = i + 1; k < j; k++) { const d = toSegment(pts[k]!, pts[i]!, pts[j]!); if (d > far) { far = d; at = k; } }
    if (far > tol) { keep[at] = 1; stack.push([i, at], [at, j]); }
  }
  return pts.filter((_, k) => keep[k]);
}

/** A ring thinned to within `tol` (split at its farthest point from its first, so its shape is kept round). */
export function simplifyRing(ring: Line, tol: number): P[] {
  if (ring.length < 4) return [...ring];
  let far = 0, at = 0;
  for (let k = 1; k < ring.length; k++) { const d = Math.hypot(ring[k]![0] - ring[0]![0], ring[k]![1] - ring[0]![1]); if (d > far) { far = d; at = k; } }
  const a = simplify(ring.slice(0, at + 1), tol), b = simplify([...ring.slice(at), ring[0]!], tol);
  return [...a, ...b.slice(1, -1)];
}

/** The length of a polyline. */
export function lengthOf(pts: Line): number {
  let s = 0;
  for (let k = 1; k < pts.length; k++) s += Math.hypot(pts[k]![0] - pts[k - 1]![0], pts[k]![1] - pts[k - 1]![1]);
  return s;
}

/** Points every `step` along a polyline, its last point too. */
export function resample(pts: Line, step: number): P[] {
  if (pts.length < 2) return [...pts];
  const out: P[] = [pts[0]!];
  let carry = 0;
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1]!, b = pts[k]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let t = step - carry;
    while (t <= L) { out.push([a[0] + ((b[0] - a[0]) * t) / L, a[1] + ((b[1] - a[1]) * t) / L]); t += step; }
    carry = (carry + L) % step;
  }
  const last = pts[pts.length - 1]!, end = out[out.length - 1]!;
  if (Math.hypot(last[0] - end[0], last[1] - end[1]) > step * 0.3) out.push(last);
  return out;
}

/** The point `at` along a polyline (held to its ends). */
export function pointAlong(pts: Line, at: number): P {
  let s = 0;
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1]!, b = pts[k]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (s + L >= at && L > 0) { const t = Math.max(0, (at - s) / L); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
    s += L;
  }
  return pts[pts.length - 1]!;
}

/** The piece of a polyline from `from` to `to` along it. */
export function substring(pts: Line, from: number, to: number): P[] {
  const out: P[] = [pointAlong(pts, from)];
  let s = 0;
  for (let k = 1; k < pts.length; k++) {
    s += Math.hypot(pts[k]![0] - pts[k - 1]![0], pts[k]![1] - pts[k - 1]![1]);
    if (s > from && s < to) out.push(pts[k]!);
  }
  out.push(pointAlong(pts, to));
  return out;
}

/** How far along a polyline its nearest point to `p` lies, and how far off it `p` is. */
export function project(pts: Line, p: P): { at: number; off: number } {
  let best = Infinity, at = 0, s = 0;
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1]!, b = pts[k]!, dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
    const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (L * L))) : 0;
    const d = Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
    if (d < best) { best = d; at = s + t * L; }
    s += L;
  }
  return { at, off: best };
}

/** The unit way a polyline runs at `at` along it, from the chord `half` either side. */
export function wayAt(pts: Line, at: number, half: number): P {
  const a = pointAlong(pts, Math.max(0, at - half)), b = pointAlong(pts, Math.min(lengthOf(pts), at + half)), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
}

/** A polyline run `d` to its left (of travel, on a sheet whose y runs down: the left is (dy, -dx)), resampled every
 * `step`; a bend's inside points that came nearer the line than the offset are dropped (a round join's loop), the
 * result smoothed once. */
export function offsetLine(pts: Line, d: number, step = 0.5): P[] {
  const r = resample(pts, step), out: P[] = [];
  for (let k = 0; k < r.length; k++) {
    const a = r[Math.max(0, k - 2)]!, b = r[Math.min(r.length - 1, k + 2)]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const n: P = [(b[1] - a[1]) / L, -(b[0] - a[0]) / L], q: P = [r[k]![0] + n[0] * d, r[k]![1] + n[1] * d];
    // (Dropped where it lies nearer the line than the offset: the inside of a bend.)
    let near = Infinity;
    for (let j = Math.max(1, k - 40); j < Math.min(r.length, k + 41); j++) near = Math.min(near, toSegment(q, r[j - 1]!, r[j]!));
    if (near >= Math.abs(d) * 0.94) out.push(q);
  }
  return chaikin(out, 1);
}

/** Whether `p` is inside ring `ring` (even-odd). */
export function isInside(p: P, ring: Line): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

/** A ring's area (absolute). */
export function areaOf(ring: Line): number {
  let s = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) s += (ring[j]![0] + ring[i]![0]) * (ring[j]![1] - ring[i]![1]);
  return Math.abs(s / 2);
}

/** Where segments a b and c d cross (null: they do not). */
export function crossing(a: P, b: P, c: P, d: P): P | null {
  const r0 = b[0] - a[0], r1 = b[1] - a[1], s0 = d[0] - c[0], s1 = d[1] - c[1], den = r0 * s1 - r1 * s0;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c[0] - a[0]) * s1 - (c[1] - a[1]) * s0) / den, u = ((c[0] - a[0]) * r1 - (c[1] - a[1]) * r0) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + t * r0, a[1] + t * r1] : null;
}

/** A box: its left, top, right and bottom. */
export interface Rect { x0: number; y0: number; x1: number; y1: number }

/** A polyline cut to box `r`: the pieces inside it. */
export function clipToRect(pts: Line, r: Rect): P[][] {
  const out: P[][] = [];
  let run: P[] = [];
  for (let k = 1; k < pts.length; k++) {
    // (Liang-Barsky: the segment's part inside the box.)
    const a = pts[k - 1]!, b = pts[k]!, dx = b[0] - a[0], dy = b[1] - a[1];
    let t0 = 0, t1 = 1, isOut = false;
    for (const [p, q] of [[-dx, a[0] - r.x0], [dx, r.x1 - a[0]], [-dy, a[1] - r.y0], [dy, r.y1 - a[1]]] as const) {
      if (p === 0) { if (q < 0) isOut = true; continue; }
      const t = q / p;
      if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
    }
    if (isOut || t0 > t1) { if (run.length > 1) out.push(run); run = []; continue; }
    const s: P = [a[0] + dx * t0, a[1] + dy * t0], e: P = [a[0] + dx * t1, a[1] + dy * t1];
    if (!run.length) run.push(s);
    run.push(e);
    if (t1 < 1) { if (run.length > 1) out.push(run); run = []; }
  }
  if (run.length > 1) out.push(run);
  return out;
}

/** A coverage mask over a box in sheet millimetres, `res` mm a cell: cells set where something is (a cleared ground,
 * a stroke), tested by point and by box. */
export class Mask {
  readonly w: number;
  readonly h: number;
  readonly on: Uint8Array;
  constructor(readonly r: Rect, readonly res: number) {
    this.w = Math.ceil((r.x1 - r.x0) / res) + 1;
    this.h = Math.ceil((r.y1 - r.y0) / res) + 1;
    this.on = new Uint8Array(this.w * this.h);
  }
  /** Whether point `p` is on a set cell. */
  has(p: P): boolean {
    const i = Math.round((p[0] - this.r.x0) / this.res), j = Math.round((p[1] - this.r.y0) / this.res);
    return i >= 0 && j >= 0 && i < this.w && j < this.h && this.on[j * this.w + i] === 1;
  }
  /** Whether any cell in box `b` is set. */
  hasIn(b: Rect): boolean {
    const i0 = Math.max(0, Math.floor((b.x0 - this.r.x0) / this.res)), i1 = Math.min(this.w - 1, Math.ceil((b.x1 - this.r.x0) / this.res));
    const j0 = Math.max(0, Math.floor((b.y0 - this.r.y0) / this.res)), j1 = Math.min(this.h - 1, Math.ceil((b.y1 - this.r.y0) / this.res));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (this.on[j * this.w + i]) return true;
    return false;
  }
  /** A disc of radius `rad` round `p` set. */
  disc(p: P, rad: number): void {
    const c = rad / this.res, ci = (p[0] - this.r.x0) / this.res, cj = (p[1] - this.r.y0) / this.res;
    const i0 = Math.max(0, Math.floor(ci - c)), i1 = Math.min(this.w - 1, Math.ceil(ci + c)), j0 = Math.max(0, Math.floor(cj - c)), j1 = Math.min(this.h - 1, Math.ceil(cj + c));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if ((i - ci) ** 2 + (j - cj) ** 2 <= c * c) this.on[j * this.w + i] = 1;
  }
  /** Every cell within `rad` of the polyline set. */
  line(pts: Line, rad: number): void {
    for (const p of resample(pts, Math.max(this.res, rad * 0.5))) this.disc(p, rad);
  }
  /** Box `b` set. */
  box(b: Rect): void {
    const i0 = Math.max(0, Math.floor((b.x0 - this.r.x0) / this.res)), i1 = Math.min(this.w - 1, Math.ceil((b.x1 - this.r.x0) / this.res));
    const j0 = Math.max(0, Math.floor((b.y0 - this.r.y0) / this.res)), j1 = Math.min(this.h - 1, Math.ceil((b.y1 - this.r.y0) / this.res));
    if (i1 < i0) return;
    for (let j = j0; j <= j1; j++) this.on.fill(1, j * this.w + i0, j * this.w + i1 + 1);
  }
  /** Ring `ring` filled, and every cell within `rad` of its edge. */
  ring(ring: Line, rad: number): void {
    let y0 = Infinity, y1 = -Infinity;
    for (const p of ring) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    const j0 = Math.max(0, Math.floor((y0 - this.r.y0) / this.res)), j1 = Math.min(this.h - 1, Math.ceil((y1 - this.r.y0) / this.res));
    for (let j = j0; j <= j1; j++) {
      const y = this.r.y0 + j * this.res, xs: number[] = [];
      for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
        const p = ring[a]!, q = ring[b]!;
        if (p[1] > y !== q[1] > y) xs.push(p[0] + ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]));
      }
      xs.sort((u, v) => u - v);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const i0 = Math.max(0, Math.ceil((xs[k]! - this.r.x0) / this.res)), i1 = Math.min(this.w - 1, Math.floor((xs[k + 1]! - this.r.x0) / this.res));
        if (i1 >= i0) this.on.fill(1, j * this.w + i0, j * this.w + i1 + 1);
      }
    }
    if (rad > 0) this.line([...ring, ring[0]!], rad);
  }
  /** Polyline `pts` cut where it runs over set cells: the clear pieces, sampled every `step`, those shorter than
   * `least` dropped. */
  cut(pts: Line, least: number, step = this.res): P[][] {
    const out: P[][] = [];
    let run: P[] = [];
    const end = () => { if (run.length > 1 && lengthOf(run) >= least) out.push(simplify(run, step * 0.2)); run = []; };
    for (const p of resample(pts, step)) { if (this.has(p)) end(); else run.push(p); }
    end();
    return out;
  }
}
