/**
 * @module
 * A building's roofs (houseShapes.ts): the slopes over its box with their overhangs, verges and fascias, cut round its
 * wall dormers; the ridge cap; and the dormers and roof windows laid out from the roof's plan (roofRules.ts).
 */

import { EAVES_OUT, GABLE_OUT, nearOnly, PLINTH, type Ctx } from './houseBuilder';
import { cross } from './footprintGeometry';
import type { dormer, roofWindow } from './roofForms';
import type { DormerPlan } from './roofRules';
import type { Opening } from './houseTypes';

/** A dormer or a roof window laid out (its drawing's options). */
type Placed = { kind: 'dormer'; o: Parameters<typeof dormer>[4] } | { kind: 'window'; picture: Opening; o: Parameters<typeof roofWindow>[3] };

/** A roof dormer's front, in from the wall, m: one tile course above the wall line. */
const ROOF_DORMER_IN = 0.4;

/** A dormer group of the plan (roofRules.ts) laid out on its long side: wall dormers rising from the wall through the
 * eaves, roof dormers low on the slope (a tile course above the wall line, a window filling the front), both on the
 * walls' window axes; a cross gable; or roof windows. */
export function layDormers(c: Ctx, L: number, W: number, eaves: number, rise: number, pitch: number, d: DormerPlan): Placed[] {
  const { kind, side, n } = d, tanP = rise / (W / 2), top = eaves + rise, win = c.opening('window_small'), out: Placed[] = [];
  // The walls' window axes (wallOpenings: windows about 1.2 m wide, 1.6 m apart), and n of them spread from the middle.
  const m = Math.max(1, Math.floor((L - 1.2) / 2.8)), axis = (j: number) => ((Math.min(m - 1, Math.round(((j + 0.5) * m) / n - 0.5)) + 0.5) * L) / m - L / 2;
  if (kind === 'windows') {
    for (let k = 0; k < n; k++) out.push({ kind: 'window', picture: win, o: { s: axis(k), side, W, u: Math.min(W / 2 - 1.5, 1.6 + c.random()), w: 0.78, l: 1.1, eaves, tanP } });
    return out;
  }
  if (kind === 'cross') {
    // A cross gable: a third to a half of the length, its ridge at least 0.6 m under the main one.
    const width = Math.min(L * (0.36 + c.random() * 0.14), W * 0.85, (2 * (rise - 0.6)) / tanP);
    if (width > 3) out.push({ kind: 'dormer', o: { s: (c.random() - 0.5) * (L - width) * 0.6, side, W, width, t0: 0, wallUp: 0, pitch, eaves, tanP, base: c.high + PLINTH, win: c.opening('window_shutters') } });
    return out;
  }
  const wall = kind === 'wall', width = wall ? 2.6 + c.random() * 0.5 : 1.7 + c.random() * 0.3;
  const wallUp = wall ? 1.5 + c.random() * 0.3 : 1.25, t0 = wall ? 0 : ROOF_DORMER_IN;
  for (let k = 0; k < n; k++) {
    if (eaves + t0 * tanP + wallUp + width / 2 > top - 0.35) continue;
    out.push({ kind: 'dormer', o: { s: axis(k), side, W, width, t0, wallUp, pitch: 45, eaves, tanP, base: c.high + PLINTH, win: wall ? c.opening('window_shutters') : win, fill: !wall } });
  }
  return out;
}

/** Notes a dormer's ridge over the main ridge `top` (for the rules' test). */
export function over(c: Ctx, top: number, ridge: number): void {
  c.worst.dormerOverRidge = Math.max(c.worst.dormerOverRidge, ridge - top);
}

/** A cut in a slope (a wall dormer's opening): on the long side `side`, from s0 to s1 along, from the eaves up to u m in
 * from the wall. */
interface Cut { side: number; s0: number; s1: number; u: number }

/** The roof over the box: each slope of the profile as a plane overhanging at the eaves and gables, the ridge cap, the
 * fascia under each eave. */

export function roofOf(c: Ctx, G: (s: number, t: number, z?: number) => number[], L: number, W: number, at: (t: number) => number, eaves: number, cuts: readonly Cut[] = []): void {
  const s0 = -L / 2 - GABLE_OUT, s1 = L / 2 + GABLE_OUT;
  const slopes = c.look.form === 'gable' ? [[-W / 2, 0], [W / 2, 0]] : [[-W / 2, W / 2]];
  for (const [tA, tB] of slopes) {
    // Out past the eaves along the slope.
    const dir = Math.sign(tA! - tB!) || 1, run = Math.abs(tB! - tA!), drop = at(tA!) - at(tB!), slopeLen = Math.hypot(run, drop);
    const k = EAVES_OUT / Math.max(slopeLen, 1e-6), tE = tA! + dir * run * k, zE = at(tA!) + drop * k;
    const p = [G(s0, tE, zE), G(s1, tE, zE), G(s1, tB!, at(tB!)), G(s0, tB!, at(tB!))];
    const u = [p[1]![0]! - p[0]![0]!, p[1]![1]! - p[0]![1]!, 0].map(v => v / (s1 - s0)), upS = [p[3]![0]! - p[0]![0]!, p[3]![1]! - p[0]![1]!, p[3]![2]! - p[0]![2]!];
    let n = cross(u, upS);
    if (n[2]! < 0) n = n.map(v => -v);
    const nl = Math.hypot(...n), len = Math.hypot(...upS), flip = cross(upS, u)[2]! > 0;
    // The quad's winding must face its normal.
    // The slope in pieces round its wall dormers' cuts: above the highest cut whole, below it between the cuts (and over
    // each cut from its own top). Each piece: s from a to b, from tLo (towards the eaves) to tHi, its place in tiles from
    // the slope's outer eave.
    const piece = (a: number, b: number, tLo: number, tHi: number) => {
      const q = [G(a, tLo, at(tLo)), G(b, tLo, at(tLo)), G(b, tHi, at(tHi)), G(a, tHi, at(tHi))];
      const vLo = (Math.abs(tE - tLo) / run) * slopeLen, vHi = (Math.abs(tE - tHi) / run) * slopeLen;
      const h = [[a - s0, vLo], [b - s0, vLo], [b - s0, vHi], [a - s0, vHi]];
      c.B.poly(flip ? [q[1]!, q[0]!, q[3]!, q[2]!] : q, n.map(v => v / nl), u, c.roof, flip ? [h[1]!, h[0]!, h[3]!, h[2]!] : h, true);
    };
    const mine = cuts.filter(k => c.look.form === 'gable' && Math.sign(k.side) === Math.sign(tA!)).sort((x, y) => x.s0 - y.s0);
    const tAt = (uIn: number) => tA! - Math.sign(tA!) * uIn;
    const uMax = mine.length ? Math.max(...mine.map(k => k.u)) : 0;
    if (!mine.length) piece(s0, s1, tE, tB!);
    else {
      piece(s0, s1, tAt(uMax), tB!);
      let from = s0;
      for (const k of mine) {
        if (k.s0 > from) piece(from, k.s0, tE, tAt(uMax));
        if (k.u < uMax) piece(k.s0, k.s1, tAt(k.u), tAt(uMax));
        from = Math.max(from, k.s1);
      }
      if (from < s1) piece(from, s1, tE, tAt(uMax));
    }
    void len;
    // The verges: the sheet's verge strip along each gable end, 0.31 m wide on the slope, its top edge outward, 2 cm
    // over the tiles.
    if (c.look.form === 'gable') nearOnly(c, () => {
      const verge = c.strip('roof_verge'), vw = Math.min(0.31, verge.heightMetres - 0.002), nn = n.map(v => v / nl), lift = (q: number[]) => q.map((v, k) => v + nn[k]! * 0.02);
      const up = upS.map(v => v / len);
      for (const [edge, inward] of [[s0, 1], [s1, -1]] as const) {
        const q = [G(edge, tE, zE), G(edge + inward * vw, tE, zE), G(edge + inward * vw, tB!, at(tB!)), G(edge, tB!, at(tB!))].map(lift);
        c.B.poly(q, nn, up, verge, [[0, vw], [0, 0.001], [len, 0.001], [len, vw]], true);
      }
    });
    // The fascia under the eave: a vertical band 0.25 m.
    if (c.look.form !== 'flat') {
      const outv = [-(p[3]![0]! - p[0]![0]!), -(p[3]![1]! - p[0]![1]!), 0], ol = Math.hypot(outv[0]!, outv[1]!) || 1, o = outv.map(v => v / ol);
      // Between the wall dormers' cuts only.
      const spans: number[][] = [];
      let from = s0;
      for (const k of mine) { if (k.s0 > from) spans.push([from, k.s0]); from = Math.max(from, k.s1); }
      if (from < s1) spans.push([from, s1]);
      const fl = cross(u, [0, 0, 1])[0]! * o[0]! + cross(u, [0, 0, 1])[1]! * o[1]! > 0;
      for (const [a, b] of spans) {
        const A = G(a!, tE, zE), Bp = G(b!, tE, zE), l = b! - a!;
        const fq = [[A[0]!, A[1]!, zE - 0.25], [Bp[0]!, Bp[1]!, zE - 0.25], [Bp[0]!, Bp[1]!, zE], [A[0]!, A[1]!, zE]];
        c.B.poly(fl ? fq : [fq[1]!, fq[0]!, fq[3]!, fq[2]!], o, u, c.strip('eaves'), fl ? [[0, 0], [l, 0], [l, 0.25], [0, 0.25]] : [[l, 0], [0, 0], [0, 0.25], [l, 0.25]], false);
      }
    }
  }
  if (c.look.form === 'gable') nearOnly(c, () => ridgeCap(c, G, s0, s1, at(0)));
  void eaves;
}

/** The ridge cap: two narrow strips leaning off the ridge, 0.13 m each side, 0.08 m proud. */
export function ridgeCap(c: Ctx, G: (s: number, t: number, z?: number) => number[], s0: number, s1: number, z: number): void {
  // Clay ridge tiles on clay and corrugated roofs; a slate roof's ridge in its own slates.
  const ridge = c.roof.name === 'roof_slate' ? c.roof : c.strip('roof_ridge');
  for (const side of [-1, 1]) {
    const a = G(s0, 0, z + 0.08), b = G(s1, 0, z + 0.08), a2 = G(s0, side * 0.13, z), b2 = G(s1, side * 0.13, z);
    const u = [b[0]! - a[0]!, b[1]! - a[1]!, 0].map(v => v / (s1 - s0)), d = [a2[0]! - a[0]!, a2[1]! - a[1]!, a2[2]! - a[2]!];
    let n = cross(u, d);
    if (n[2]! < 0) n = n.map(v => -v);
    const nl = Math.hypot(...n), flip = cross(d, u)[2]! > 0;
    c.B.poly(flip ? [b, a, a2, b2] : [a, b, b2, a2], n.map(v => v / nl), u, ridge, flip ? [[s1 - s0, 0.5], [0, 0.5], [0, 0.25], [s1 - s0, 0.25]] : [[0, 0.5], [s1 - s0, 0.5], [s1 - s0, 0.25], [0, 0.25]], true);
  }
}
