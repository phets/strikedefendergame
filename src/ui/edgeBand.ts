/**
 * The roads' stretch our ground units cannot fight on, drawn (in the strike video game; Gameplay's rules-must-show audit,
 * row 26): a vehicle is in play, to fight or be fought by our paratroopers and guns, only once it is the table's edge
 * (column.edge, else src/rules/ground.ts EDGE_M, 150 m) down its road from where it enters. While a drop is being
 * called (the C-130 picked), each entry road's first stretch that long is laid with a grey hatched band: what stands
 * there our teams will not shoot at.
 *
 * @module
 */
import { placeAlong, type Route } from '../rules/road';
import { EDGE_M } from '../rules/ground';
import type { Balance } from '../rules/spec';
import type { Battle } from '../rules/state';
import type { MarkLayer, Pt } from '../render/marks/markLayer';

/** The band's look: its colour, its width on the ground (m), its strength, how much it shows under the world, its
 * hatch, and how often its line is sampled along the road (m). */
const BAND = { rgb: '40,42,46', widthM: 18, alpha: 0.8, under: 0.75, hatch: { spacing: 7, width: 2, slant: 45 }, stepM: 10 } as const;

/** Each entry road's stretch not yet in play (m, the area's frame): its first column.edge (else EDGE_M) metres. */
export function edgeStretches(s: Battle, b: Balance): Pt[][] {
  const edge = b.column.edge ?? EDGE_M, entries = s.routes.slice(0, b.waveRoutes ?? s.routes.length);
  return entries.map((r: Route) => {
    const to = Math.min(edge, r.length), pts: Pt[] = [];
    for (let d = 0; d < to; d += BAND.stepM) { const p = placeAlong(r, d); pts.push({ x: p.x, y: p.y }); }
    const end = placeAlong(r, to);
    pts.push({ x: end.x, y: end.y });
    return pts;
  });
}

/** A stretch as drawn: its strip's triangles and its two edges (m, the area's frame). */
interface BandShape { strip: Pt[]; edges: Pt[][] }

/** Each battle's band shapes, worked out once: its roads do not move, so the frame allocates nothing for them. */
const shapes = new WeakMap<Battle, BandShape[]>();

/** Battle `s`'s band shapes (edgeStretches), from the memo or worked out now. */
function shapesOf(s: Battle, b: Balance): BandShape[] {
  let out = shapes.get(s);
  if (!out) {
    out = edgeStretches(s, b).map(bandShapeOf);
    shapes.set(s, out);
  }
  return out;
}

/** The stretch along `pts` as drawn: its strip and its two edges. */
export const bandShapeOf = (pts: readonly Pt[]): BandShape => ({ strip: stripOf(pts, BAND.widthM / 2), edges: [1, -1].map(side => offsetOf(pts, (side * BAND.widthM) / 2)) });

/** The fill's and the edges' inks. */
const FILL_INK = { rgb: BAND.rgb, alpha: BAND.alpha, under: BAND.under, hatch: BAND.hatch, whole: true, keep: true } as const;
/** (The edges thrown as the projector's line, Ink.thrown: a dark ink, so a soft line of shadow; whole lines, the hatch
 * between them says what the band is, and dashes counted in px along them came out uneven.) */
const EDGE_INK = { rgb: BAND.rgb, width: 3, alpha: BAND.alpha, thrown: true } as const;

/** The stretches drawn on `layer`'s ground (edgeStretches): each a hatched strip BAND.widthM wide along its road, in
 * triangles (the layer's fills: only fills take a hatch), and its two edges, which read at the battle camera
 * where the hatch is a tone. */
export function mountEdgeBand(layer: MarkLayer, s: Battle, b: Balance): void {
  for (const shape of shapesOf(s, b)) layBand(layer, shape);
}

/** One stretch's band laid on `layer`'s ground. */
export function layBand(layer: MarkLayer, shape: BandShape): void {
  layer.ground.fill(shape.strip, FILL_INK);
  for (const edge of shape.edges) layer.ground.polyline(edge, EDGE_INK);
}

/** `pts` moved `by` m to their left (negative: to the right), each along its local normal. */
function offsetOf(pts: readonly Pt[], by: number): Pt[] {
  return pts.map((p, k) => { const a = pts[Math.max(0, k - 1)]!, c = pts[Math.min(pts.length - 1, k + 1)]!, l = Math.hypot(c.x - a.x, c.y - a.y) || 1; return { x: p.x - ((c.y - a.y) / l) * by, y: p.y + ((c.x - a.x) / l) * by }; });
}

/** The strip `half` m either side of `pts` as triangles (two a stretch). */
export function stripOf(pts: readonly Pt[], half: number): Pt[] {
  const out: Pt[] = [];
  const side = (k: number) => { const a = pts[Math.max(0, k - 1)]!, c = pts[Math.min(pts.length - 1, k + 1)]!, l = Math.hypot(c.x - a.x, c.y - a.y) || 1; return { x: -(c.y - a.y) / l, y: (c.x - a.x) / l }; };
  for (let k = 0; k + 1 < pts.length; k++) {
    const p = pts[k]!, q = pts[k + 1]!, n = side(k), m = side(k + 1);
    const pl = { x: p.x + n.x * half, y: p.y + n.y * half }, pr = { x: p.x - n.x * half, y: p.y - n.y * half }, ql = { x: q.x + m.x * half, y: q.y + m.y * half }, qr = { x: q.x - m.x * half, y: q.y - m.y * half };
    out.push(pl, pr, ql, ql, pr, qr);
  }
  return out;
}
