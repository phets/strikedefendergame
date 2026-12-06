/**
 * @module
 * A building's walls (houseShapes.ts): each wall face with its plinth, its terrace on a slope and its openings, and
 * a gable wall's triangle (or a half-hip's trapezoid) with its attic window.
 */

import { PLINTH, SKIRT, STOREY, type Ctx } from './houseBuilder';
import { pick } from './houseLooks';
import type { Opening } from './houseTypes';

/** The plinth's band over the ground beside the wall, m (stepping with it): the trim sheet's plinths are 0.8 m, damp and
 * splash at their foot. */
const PLINTH_BAND = 0.8;

/** How far an opening stands off its wall, m. */
const OFF_WALL = 0.03;

/** A wall from ground point a to b (the area's frame), outward to the right of a→b, up to `top(s)` (its height at s
 * metres along, linear between its ends), with its plinth and its openings. */
export function wallFace(c: Ctx, a: number[], b: number[], topA: number, topB: number, openings: boolean, door: boolean): void {
  const dx = b[0]! - a[0]!, dy = b[1]! - a[1]!, len = Math.hypot(dx, dy);
  if (len < 0.05) return;
  // The plinth's top over the highest ground under the house (on a slope it shows taller on the low side).
  const along = [dx / len, dy / len, 0], out = [dy / len, -dx / len, 0], z0 = c.f.base - SKIRT, zp = c.high + (c.look.plinth ? PLINTH : 0);
  const P = (s: number, z: number) => [a[0]! + along[0]! * s, a[1]! + along[1]! * s, z];
  // The plinth: a band PLINTH_BAND tall over the ground at each end of the wall, stepping with it (the lead on the roof
  // fix: a plinth to the highest ground stood half a storey tall on the downhill side); the wall's own colour runs down
  // to it there. Without the drawn ground, the band stands on the house's highest ground as before.
  const gA = c.groundAt ? c.groundAt(a[0]!, a[1]!) : zp - PLINTH, gB = c.groundAt ? c.groundAt(b[0]!, b[1]!) : zp - PLINTH;
  const pA = c.look.plinth ? Math.min(zp, gA + PLINTH_BAND) : gA, pB = c.look.plinth ? Math.min(zp, gB + PLINTH_BAND) : gB;
  // The far level: the wall one quad from the skirt to its top, in the wall's strip; the rest made muted.
  if (c.far) c.B.poly([P(0, z0), P(len, z0), P(len, topB), P(0, topA)], out, along, c.wall, [[0, z0 - zp], [len, z0 - zp], [len, topB - zp], [0, topA - zp]], false);
  if (c.far) c.B.muted++;
  if (c.look.plinth) {
    // Standing PROUD m out of the wall (past the corners by as much, so they close), the strip's bottom row at the
    // ground (its damp and splash there), repeated below it down the skirt; on top a drip ledge sloping out.
    const top = (v: number) => Math.min(v, c.plinth.heightMetres - 0.001), o = out.map(v => v * PROUD);
    const Q = (s: number, z: number) => P(s, z).map((v, k) => v + o[k]!), s0 = -PROUD, s1 = len + PROUD;
    c.B.poly([Q(s0, z0), Q(s1, z0), Q(s1, gB), Q(s0, gA)], out, along, c.plinth, [[0, 0.0005], [len, 0.0005], [len, 0.001], [0, 0.001]], false);
    c.B.poly([Q(s0, gA), Q(s1, gB), Q(s1, pB - DRIP), Q(s0, pA - DRIP)], out, along, c.plinth, [[0, 0.001], [len, 0.001], [len, top(pB - gB)], [0, top(pA - gA)]], false);
    const ledge = [P(s1, pB), P(s0, pA), Q(s0, pA - DRIP), Q(s1, pB - DRIP)], ln = Math.hypot(PROUD, DRIP), up = [out[0]! * DRIP / ln, out[1]! * DRIP / ln, PROUD / ln];
    c.B.poly(ledge, up, along, c.plinth, [[len, 0.78], [0, 0.78], [0, 0.79], [len, 0.79]], false);
  } else c.B.poly([P(0, z0), P(len, z0), P(len, pB), P(0, pA)], out, along, c.wall, [[0, z0 - zp], [len, z0 - zp], [len, pB - zp], [0, pA - zp]], false);
  // On a steep slope, below a storey under the ground floor the downhill wall is the house's terrace, a retaining wall
  // of concrete block (a house on its cut pad): its plain wall ran from the lowest ground under it to the highest and
  // its storeys over that, a blank tower on the downhill side (the Ecker dam's foot house, 2026-12-01). (Block, a wall's
  // strip, repeats up a wall; a plinth's, a damp band at its foot, striped it.)
  const tA = Math.max(pA, Math.min(topA, zp - TERRACE_BELOW)), tB = Math.max(pB, Math.min(topB, zp - TERRACE_BELOW));
  if (tA > pA + 0.05 || tB > pB + 0.05) c.B.poly([P(0, pA), P(len, pB), P(len, tB), P(0, tA)], out, along, c.terrace, [[0, pA - zp], [len, pB - zp], [len, tB - zp], [0, tA - zp]], false);
  c.B.poly([P(0, tA), P(len, tB), P(len, topB), P(0, topA)], out, along, c.wall, [[0, tA - zp], [len, tB - zp], [len, topB - zp], [0, topA - zp]], false);
  const doorZ = openings ? wallOpenings(c, P, along, out, len, zp, Math.min(topA, topB), door) : null;
  if (c.far) c.B.muted--;
  const mid = P(len / 2, 0), street = !!c.roadAt && c.roadAt(mid[0]! + out[0]!, mid[1]! + out[1]!) < STREET_FOOT;
  c.B.feet.push({ a: [a[0]!, a[1]!], b: [b[0]!, b[1]!], ground: [gA, gB], out: [out[0]!, out[1]!], street, door: doorZ === null ? null : { s: len / 2, z: doorZ }, look: c.look.name, oldTown: !!c.f.oldTown, house: c.B.house.n });
}

/** How far below the ground floor the house's own wall runs down a slope before its terrace, m (a basement storey's). */
const TERRACE_BELOW = STOREY;

/** How far the plinth stands out of the wall, and its drip ledge's fall, m; a wall faces a street within, m. */
const PROUD = 0.035, DRIP = 0.012, STREET_FOOT = 6;

/** The openings of one wall: on every storey, windows spaced along it; on the ground storey, the door at its middle
 * when `door`. Returns the door's sill height, or null without a door. */
function wallOpenings(c: Ctx, P: (s: number, z: number) => number[], along: number[], out: number[], len: number, zp: number, top: number, door: boolean): number | null {
  const storeys = Math.max(1, Math.floor((top - zp + 0.4) / STOREY));
  const put = (o: Opening, s: number, z: number) => {
    const w = o.widthMetres / 2, h = o.heightMetres, off = out.map(v => v * OFF_WALL);
    const Q = (ds: number, dz: number) => P(s + ds, z + dz).map((v, k) => v + off[k]!);
    c.B.poly([Q(-w, 0), Q(w, 0), Q(w, h), Q(-w, h)], out, along, o, [[0, 0], [1, 0], [1, 1], [0, 1]], false, true);
  };
  const win = c.look.windows.length ? c.opening(pick(c.look.windows, c.random)) : null;
  for (let st = 0; st < storeys; st++) {
    const sill = zp + st * STOREY + (c.look.name === 'barn' ? 1.6 : 0.9);
    if (!win || sill + win.heightMetres > top - 0.2) break;
    const n = Math.floor((len - 1.2) / (win.widthMetres + 1.6));
    for (let k = 0; k < n; k++) {
      const s = ((k + 0.5) * len) / n;
      if (st === 0 && door && Math.abs(s - len / 2) < 1.6) continue;
      put(win, s, sill);
    }
  }
  if (door) {
    const d = c.opening(c.look.door), z = c.look.plinth ? zp - 0.4 : zp;
    if (d.widthMetres < len - 0.6 && zp + d.heightMetres < top) { put(d, len / 2, z); return z; }
  }
  return null;
}

/** A gable wall at s across the box's width: its plinth and wall to the roof's profile (a pentagon for a gable), its
 * windows (and a barn's door). */
export function gableWall(c: Ctx, a: number[], b: number[], s: number, W: number, at: (t: number) => number, side: number, G: (s: number, t: number, z?: number) => number[], half = -1): void {
  // a → b runs across the width; t at a and b.
  const ta = side > 0 ? -W / 2 : W / 2, tb = -ta;
  wallFace(c, a, b, at(ta), at(tb), true, c.look.name === 'barn');
  if (c.look.form !== 'gable') return;
  // The triangle over the eaves to the ridge.
  const dx = b[0]! - a[0]!, dy = b[1]! - a[1]!, len = Math.hypot(dx, dy), along = [dx / len, dy / len, 0], out = [dy / len, -dx / len, 0];
  const zp = c.high + (c.look.plinth ? PLINTH : 0), e = at(ta);
  const ridge = G(s, 0, at(0));
  // A hip: no gable; a half-hip: the gable to `half` of the rise, a trapezoid under the small hip.
  if (half === 0) return;
  if (half > 0) {
    const zh = e + (at(0) - e) * half, tw = (W / 2) * (1 - half), m = [(a[0]! + b[0]!) / 2, (a[1]! + b[1]!) / 2];
    c.B.poly([[a[0]!, a[1]!, e], [b[0]!, b[1]!, e], [m[0]! + along[0]! * tw, m[1]! + along[1]! * tw, zh], [m[0]! - along[0]! * tw, m[1]! - along[1]! * tw, zh]], out, along, c.wall, [[0, e - zp], [len, e - zp], [len / 2 + tw, zh - zp], [len / 2 - tw, zh - zp]], false);
  } else c.B.poly([[a[0]!, a[1]!, e], [b[0]!, b[1]!, e], ridge], out, along, c.wall, [[0, e - zp], [len, e - zp], [len / 2, at(0) - zp]], false);
  const roofTop = half > 0 ? e + (at(0) - e) * half : at(0);
  // An attic window in a house's gable, where the triangle has room (the lead on step 6: blank gable ends).
  const attic = c.opening(c.look.name === 'barn' ? 'vent_barn' : 'window_small'), sill = e + 0.5;
  if (!c.far && c.look.name !== 'shed' && sill + attic.heightMetres + 0.3 < roofTop - (attic.widthMetres / 2) * ((at(0) - e) / (W / 2))) {
    const w = attic.widthMetres / 2, off = out.map(v => v * OFF_WALL), mid = [a[0]! + along[0]! * len / 2, a[1]! + along[1]! * len / 2];
    const Q = (ds: number, z: number) => [mid[0]! + along[0]! * ds + off[0]!, mid[1]! + along[1]! * ds + off[1]!, z];
    c.B.poly([Q(-w, sill), Q(w, sill), Q(w, sill + attic.heightMetres), Q(-w, sill + attic.heightMetres)], out, along, attic, [[0, 0], [1, 0], [1, 1], [0, 1]], false, true);
  }
}
