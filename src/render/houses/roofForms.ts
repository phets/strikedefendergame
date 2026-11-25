/**
 * The roofs' forms beyond the plain gable (the owner on the look trial, with marked pictures of Geisa: "Many buildings
 * in Geisa area have non-trivial roofs"): the map gives an outline and no roof, so the forms come by rule and seed, by
 * quarter (houseShapes.ts picks them):
 *
 * - **ends**: a gable, a hip (the ends slope as the sides do), or a half-hip (a gable to two thirds of the rise, a small
 *   hip above it);
 * - **wall dormers** (on the old town's street fronts): a gabled bay standing on the eaves line, its front wall flush
 *   with the house's, its own small ridge running back into the main roof; **roof dormers**: the same set back up the
 *   slope;
 * - **a cross gable** (on detached houses): a wide gable at right angles over one long side, its ridge lower than the
 *   main one;
 * - **roof windows**: flat panes on the slope.
 *
 * Every part is planes: each one's normal, its strip's direction (level along the plane) and its place in tiles come
 * from its points, so the trim sheet's strips lie on it as on the main roof.
 *
 * @module
 */

import type { Opening, Strip } from './houseShapes';

/** What the forms draw with: a planar polygon (points in the area's frame, z up) on a strip, its normal, its direction
 * along the strip and each point's metres along and up it. */
export interface Drawer {
  poly(points: number[][], normal: number[], along: number[], strip: Strip | Opening, sh: number[][], isRoof: boolean, isOpening?: boolean): void;
}

/** a − b, a × b, a · b, |a|. */
const sub = (a: number[], b: number[]) => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const cross = (a: number[], b: number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const dot = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const unit = (a: number[]) => { const l = Math.hypot(a[0]!, a[1]!, a[2]!) || 1; return a.map(v => v / l); };

/** A planar polygon drawn on `strip`: a roof facing up, a wall facing `outward`; its strip level along the plane and
 * running up it (each point's place: metres along, metres up from the plane's lowest point, plus `up0`). */
export function plane(d: Drawer, pts: number[][], strip: Strip, isRoof: boolean, outward?: number[], up0 = 0): void {
  let n = unit(cross(sub(pts[1]!, pts[0]!), sub(pts[2]!, pts[0]!)));
  if ((isRoof && n[2]! < 0) || (!isRoof && outward && dot(n, outward) < 0)) n = n.map(v => -v);
  // Level along the plane (horizontal), and up it.
  let along = unit(cross(n, [0, 0, 1]));
  if (!isFinite(along[0]!) || Math.hypot(along[0]!, along[1]!) < 1e-6) along = [1, 0, 0];
  let up = unit(cross(along, n));
  if (up[2]! < 0) { up = up.map(v => -v); }
  // The strip's direction must make a right-handed frame with the normal and up, so the picture is not mirrored.
  if (dot(cross(along, up), n) < 0) along = along.map(v => -v);
  const z0 = Math.min(...pts.map(p => dot(p, up))), s0 = Math.min(...pts.map(p => dot(p, along)));
  d.poly(pts, n, along, strip, pts.map(p => [dot(p, along) - s0, dot(p, up) - z0 + up0]), isRoof);
}

/** The box's frame: a point at `s` along its length, `t` across, height `z`. */
export type Frame = (s: number, t: number, z?: number) => number[];

/** A roof over a box with hipped or half-hipped ends (instead of roofOf's gable): eaves at `eaves` over the box's
 * length `L` and width `W`, ridge `rise` over them, overhanging `out` m; `half` the share of the rise the gable keeps
 * below a half-hip (0: a full hip). Returns the ridge's ends along the box, for the ridge cap. */
export function hippedRoof(d: Drawer, roof: Strip, G: Frame, L: number, W: number, eaves: number, rise: number, out: number, half: number): [number, number] {
  const tanP = rise / (W / 2), Lo = L / 2 + out, Wo = W / 2 + out, zE = eaves - out * tanP, top = eaves + rise;
  // The hip's horizontal run at the ends: the slope's own (a pitch like the sides') over the share of the rise above the
  // gable; the gable's top at the ends' line.
  const run = (W / 2) * (1 - half), zh = eaves + rise * half, tw = Math.max(0.01, (W / 2) * (1 - half));
  const sr = Math.max(0, Lo - out - run);
  for (const side of [-1, 1]) {
    // A long slope: the eaves, up to the half-hip's corners (or the hip's), to the ridge's ends.
    const pts = half > 0
      ? [G(-Lo, side * Wo, zE), G(Lo, side * Wo, zE), G(Lo, side * tw, zh), G(sr, 0, top), G(-sr, 0, top), G(-Lo, side * tw, zh)]
      : [G(-Lo, side * Wo, zE), G(Lo, side * Wo, zE), G(sr, 0, top), G(-sr, 0, top)];
    plane(d, pts, roof, true);
    // An end: the hip's triangle (from the eaves, or from the gable's top at a half-hip).
    const end = half > 0 ? [G(side * Lo, -tw, zh), G(side * Lo, tw, zh), G(side * sr, 0, top)] : [G(side * Lo, -Wo, zE), G(side * Lo, Wo, zE), G(side * sr, 0, top)];
    plane(d, end, roof, true);
  }
  return [-sr, sr];
}

/** A dormer at `s` along a box's long side `side` (−1 or 1: t = side × W/2), `width` wide: its front wall `t0` m in from
 * the wall (0: a wall dormer, on the eaves line), standing `wallUp` m over the main roof there, its own gable roof at
 * `pitch`° whose ridge and eaves run back into the main roof (rising `tanP` a metre inwards from `eaves` at the wall).
 * A cross gable is a wide one with no wall over the eaves. A window in its front (`win`, when given; `fill`: the
 * window fills the front). The main roof is cut where a wall dormer stands (houseShapes.ts roofOf). Returns its
 * ridge's height. */
export function dormer(d: Drawer, wall: Strip, roof: Strip, G: Frame, o: { s: number; side: number; W: number; width: number; t0: number; wallUp: number; pitch: number; eaves: number; tanP: number; base: number; win?: Opening; fill?: boolean }): number {
  const { s, side, W, width, t0, wallUp, eaves, tanP } = o, h = width / 2, tDir = -side;
  // Main roof height at distance u in from the wall (u ≥ 0).
  const mainAt = (u: number) => eaves + u * tanP;
  const tWall = side * (W / 2) + tDir * t0, zFoot = mainAt(t0), zEave = zFoot + wallUp, zRidge = zEave + h * Math.tan((o.pitch * Math.PI) / 180);
  // Where its eaves and ridge meet the main roof (in from the wall).
  const uE = (zEave - eaves) / tanP, uR = (zRidge - eaves) / tanP;
  const T = (u: number) => side * (W / 2) + tDir * u;
  const outward = [G(0, side, 0)[0]! - G(0, 0, 0)[0]!, G(0, side, 0)[1]! - G(0, 0, 0)[1]!, 0];
  // Its front: the wall over the main roof's line (from the eaves at a wall dormer), and its gable.
  const front = wallUp > 0 ? [G(s - h, tWall, zFoot), G(s + h, tWall, zFoot), G(s + h, tWall, zEave), G(s, tWall, zRidge), G(s - h, tWall, zEave)] : [G(s - h, tWall, zFoot), G(s + h, tWall, zFoot), G(s, tWall, zRidge)];
  plane(d, front, wall, false, outward, Math.max(0, zFoot - o.base));
  // Its sides: from the front's foot up to its eaves, back to where its eaves meet the main roof.
  if (wallUp > 0) for (const e of [-1, 1]) {
    const tri = [G(s + e * h, tWall, zFoot), G(s + e * h, tWall, zEave), G(s + e * h, T(uE), zEave)];
    plane(d, tri, wall, false, [G(e, 0, 0)[0]! - G(0, 0, 0)[0]!, G(e, 0, 0)[1]! - G(0, 0, 0)[1]!, 0]);
  }
  // Its roof: each slope from the front (overhanging 0.25 m) back to the main roof.
  const ov = 0.25;
  for (const e of [-1, 1]) {
    const pts = [G(s + e * (h + ov), T(t0 - ov), zEave - ov * Math.tan((o.pitch * Math.PI) / 180)), G(s, T(t0 - ov), zRidge), G(s, T(uR), zRidge), G(s + e * h, T(uE), zEave)];
    plane(d, pts, roof, true);
  }
  // Its window, centred in the front's wall part (or low in a cross gable's), 3 cm proud.
  if (o.win) {
    // A roof dormer's window fills its front (the lead: "a window that fills the front"); a wall dormer's and a cross
    // gable's is the opening's own size.
    const w = o.fill ? width - 0.3 : Math.min(o.win.widthMetres, width - 0.6), hw = o.fill ? wallUp - 0.2 : o.win.heightMetres;
    const sill = o.fill ? zFoot + 0.1 : wallUp > 0 ? zFoot + Math.max(0.2, (wallUp - hw) / 2) : zFoot + 0.5;
    if (w > 0.4 && sill + hw < zRidge - 0.15) {
      const n = unit(outward), c = G(s, tWall, sill).map((v, k) => v + n[k]! * 0.03);
      pane(d, o.win, c, n, w, hw);
    }
  }
  return zRidge;
}

/** An opening's picture as a pane `w` × `h` m centred at the foot `c` (its bottom edge's middle), facing `n`: upright on a
 * wall, along the slope on a roof. */
export function pane(d: Drawer, picture: Opening, c: number[], n: number[], w: number, h: number): void {
  let along = unit(cross([0, 0, 1], n));
  if (Math.hypot(along[0]!, along[1]!) < 1e-6) along = [1, 0, 0];
  const up = cross(n, along), P = (a: number, b: number) => c.map((v, k) => v + along[k]! * a + up[k]! * b);
  d.poly([P(-w / 2, 0), P(w / 2, 0), P(w / 2, h), P(-w / 2, h)], n, along, picture, [[0, 0], [1, 0], [1, 1], [0, 1]], false, true);
}

/** A roof window: a pane `w` × `l` m lying on the slope of side `side` at `s` along, `u` m in from the wall, 4 cm over the
 * roof. */
export function roofWindow(d: Drawer, picture: Opening, G: Frame, o: { s: number; side: number; W: number; u: number; w: number; l: number; eaves: number; tanP: number }): void {
  const { s, side, W, u, w, l, eaves, tanP } = o, T = (v: number) => side * (W / 2) - side * v;
  const a = G(s, T(u), eaves + u * tanP), b = G(s, T(u + 1), eaves + (u + 1) * tanP), across = sub(G(s + 1, T(u), 0), G(s, T(u), 0));
  let n = unit(cross(across, sub(b, a)));
  if (n[2]! < 0) n = n.map(v => -v);
  pane(d, picture, a.map((v, k) => v + n[k]! * 0.04), n, w, l);
}
