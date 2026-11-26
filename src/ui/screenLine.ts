/**
 * Open lines of the overlay drawn safely (a video game's HUD): a line through world points, kept to the part in front
 * of the camera and cut to the screen with a margin. Seen from close, the far end of a pass line or the near end of a
 * stretch projects to hundreds of thousands of pixels beside the screen, or mirrored when it is behind the camera, and
 * the browser rasterised such a dashed line every frame (the Rendering expert found the same with the reach rings: about
 * 2 s of slow frames after the camera's jump to the aircraft). Closed rings are src/ui/threat.ts's frontArc and
 * clipToBox; this is their open-line kin.
 *
 * @module
 */

/** A screen point (CSS px) and whether its world point lies in front of the camera. */
export interface Projected { x: number; y: number; isVisible: boolean }
/** A world point (m, the area's frame, z its height). */
export interface Xyz { x: number; y: number; z: number }

/** How far beyond the screen a line is still drawn, as a share of the screen's larger side (its cut ends unseen). */
export const LINE_MARGIN = 0.25;

/** The SVG path data of the line through `pts`, its parts behind the camera left out (where a segment passes behind,
 * its crossing found by halving along it) and the rest cut to the screen `view` widened by LINE_MARGIN; '' when none
 * of it shows. A gap starts a new subpath. */
export function screenLine(pts: readonly Xyz[], project: (p: Xyz) => Projected, view: { w: number; h: number }): string {
  const m = LINE_MARGIN * Math.max(view.w, view.h), box = { x0: -m, y0: -m, x1: view.w + m, y1: view.h + m };
  const lerp = (a: Xyz, b: Xyz, t: number): Xyz => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
  /** The last point from `from` toward `to` still in front of the camera (`from` in front, `to` behind). */
  const edge = (from: Xyz, to: Xyz) => { let lo = 0, hi = 1; for (let k = 0; k < 14; k++) { const t = (lo + hi) / 2; if (project(lerp(from, to, t)).isVisible) lo = t; else hi = t; } return project(lerp(from, to, lo)); };
  let d = '', last: { x: number; y: number } | null = null;
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1]!, b = pts[k]!;
    let pa = project(a), pb = project(b);
    if (!pa.isVisible && !pb.isVisible) { last = null; continue; }
    if (!pa.isVisible) pa = edge(b, a);
    if (!pb.isVisible) pb = edge(a, b);
    const cut = clipSegment(pa, pb, box);
    if (!cut) { last = null; continue; }
    const [p, q] = cut, f = (n: number) => n.toFixed(1);
    if (!last || Math.abs(last.x - p.x) > 0.5 || Math.abs(last.y - p.y) > 0.5) d += `M${f(p.x)},${f(p.y)}`;
    d += `L${f(q.x)},${f(q.y)}`;
    last = q;
  }
  return d;
}

/** The segment from `a` to `b` cut to `box` (Liang–Barsky), or null when it lies wholly outside. */
export function clipSegment(a: { x: number; y: number }, b: { x: number; y: number }, box: { x0: number; y0: number; x1: number; y1: number }): [{ x: number; y: number }, { x: number; y: number }] | null {
  const dx = b.x - a.x, dy = b.y - a.y;
  let t0 = 0, t1 = 1;
  for (const [p, q] of [[-dx, a.x - box.x0], [dx, box.x1 - a.x], [-dy, a.y - box.y0], [dy, box.y1 - a.y]] as const) {
    if (p === 0) { if (q < 0) return null; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; }
  }
  return [{ x: a.x + dx * t0, y: a.y + dy * t0 }, { x: a.x + dx * t1, y: a.y + dy * t1 }];
}
