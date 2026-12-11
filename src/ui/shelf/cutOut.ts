/**
 * A unit's cut-out in the shelf's foam, as numbers (in the strike video game; the owner's decision of 2026-12-11: "olive
 * rail, foam, DYMO", each unit lying in its own cut-out, the time it is away or reloading drawn by the overhead
 * projector as light round the cut-out's edge). Pure: the cut-out's measures, the path round its edge (the projector's
 * timer runs along it), and how large a unit's model may lie in it. The meshes are foamBed.ts's.
 *
 * @module
 */

/** A cut-out: its half width along the shelf and its half depth across it, m, its corners' radius, m, and its middle's
 * place across the shelf (z, toward the viewer), m. */
export const CUT = { halfW: 0.138, halfD: 0.112, r: 0.026, z: -0.008 } as const;

/** A point on a cut-out's edge: its place from the cut-out's middle (x along the shelf, z toward the viewer), m, its
 * outward normal, and how far round the edge it is, as a share of the whole (0 at the back edge's middle, rising
 * clockwise as seen from above: right, then the front, then left). */
interface EdgePoint { x: number; z: number; nx: number; nz: number; s: number }

/** The edge of a cut-out `halfW` by `halfD`, m, its corners of radius `r` drawn in `perCorner` steps: from the back
 * edge's middle clockwise (seen from above) round to it again, the last point the first's place at s = 1. */
export function edgePath(halfW: number, halfD: number, r: number, perCorner = 8): EdgePoint[] {
  const ax = halfW - r, az = halfD - r, out: { x: number; z: number; nx: number; nz: number }[] = [{ x: 0, z: -halfD, nx: 0, nz: -1 }];
  // (The corners' middles in order, each turned through a quarter from where the last left off: back right, front
  // right, front left, back left; x right, z toward the viewer, so a turn from -z toward +x is clockwise from above.)
  const corners = [[ax, -az], [ax, az], [-ax, az], [-ax, -az]] as const;
  corners.forEach(([cx, cz], k) => {
    for (let j = 0; j <= perCorner; j++) {
      const a = -Math.PI / 2 + (k + j / perCorner) * (Math.PI / 2), nx = Math.cos(a), nz = Math.sin(a);
      out.push({ x: cx + r * nx, z: cz + r * nz, nx, nz });
    }
  });
  out.push({ x: 0, z: -halfD, nx: 0, nz: -1 });
  const run = [0];
  for (let k = 1; k < out.length; k++) run.push(run[k - 1]! + Math.hypot(out[k]!.x - out[k - 1]!.x, out[k]!.z - out[k - 1]!.z));
  const whole = run[run.length - 1]!;
  return out.map((p, k) => ({ ...p, s: run[k]! / whole }));
}

/** How a model `sizeX` across and `sizeZ` long (its nose along -z, m) is scaled to lie in a cut-out with its nose along
 * the shelf, `margin` m clear of the edge all round: never larger than it is. */
export function fitScale(sizeX: number, sizeZ: number, margin = 0.006): number {
  const along = 2 * CUT.halfW - 2 * margin, across = 2 * CUT.halfD - 2 * margin;
  return Math.min(1, along / Math.max(1e-6, sizeZ), across / Math.max(1e-6, sizeX));
}

/** How the projector draws a timer round a cut-out: in `ticks` dashes (0: one unbroken line), the part still to come
 * shown faint as a `track` (0: not at all), the light's leading edge soft over `soft` of the edge. */
export interface TimerLook { ticks: number; track: number; soft: number }

/** The projector's timer round a cut-out, `fill` (0 to 1) of the whole edge lit from the back edge's middle clockwise:
 * how much light point `s` of the edge gets, 0 to 1. Nothing at all while `fill` is 0 (no timer running). */
export function timerLight(s: number, fill: number, look: TimerLook): number {
  if (fill <= 0) return 0;
  const lit = fill >= 1 ? 1 : Math.min(1, Math.max(0, (fill - s) / look.soft + 0.5));
  const on = look.ticks > 0 ? dashOf(s, look.ticks) : 1;
  return on * Math.max(look.track, lit);
}

/** How much point `s` of the edge is on one of `ticks` dashes (each 65 % of its step, the gap after it), its ends
 * softened a little (the lens): 0 to 1. */
function dashOf(s: number, ticks: number): number {
  const f = (s * ticks) % 1, edge = 0.08;
  return Math.min(1, Math.max(0, Math.min(f / edge, (0.65 - f) / edge)));
}

/** The timer's light written for `fill` into `out` (one texel a step round the edge, 0 to 255), for the cut-out's
 * edge to read. */
export function writeTimer(out: Uint8Array, fill: number, look: TimerLook): void {
  const n = out.length;
  for (let k = 0; k < n; k++) out[k] = Math.round(255 * timerLight((k + 0.5) / n, fill, look));
}
