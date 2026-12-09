/**
 * The steel plate on a bullseye (a video game): the side-hit rule's cue, in the bullseye itself (the owner's pick of
 * 2026-12-09, "steel plate", "1, green and grey"). A hit into a vehicle's side counts double for a gun or a missile, so
 * while such a weapon is in hand each bullseye (src/ui/columnMarks.ts, src/ui/pickMarks.ts) carries a riveted steel
 * plate over its vehicle's front quarter, turned with the vehicle: the 45 degrees each side of its front where a hit
 * is a front hit. The call being drawn lights the bullseye by where it would land: into the side, a green ring that
 * glows round the whole bullseye (good for the player); into the front, a flat grey ring with no glow (dull beside the
 * green). Not under the call: the plate alone. A weapon with no side (a bomb, a shell) draws none of this.
 *
 * @module
 */
import type { Ink, MarkLayer, Pt } from '../render/marks/markLayer';

/** Where a hit lands on a vehicle: its side (the rear too), or its front (the rules' word, src/rules/armour.ts). */
export type HitSide = 'side' | 'front';

/** A bullseye's plate: its vehicle's facing (from north, clockwise, rad), where the call drawn would hit it (null: no
 * call drawn over it), and the two lights' colours, a side hit's and a front hit's ("r,g,b"). */
export interface Plate { facing: number; hit: HitSide | null; side: string; front: string }

/** The plate, in shares of the bullseye's radius: half its angle (rad: the front quarter), its point (ahead of the
 * centre, so the white dot the player aims at stays whole), its rim (a little proud of the bullseye's), its dark
 * edge's width, the bevel's light line and the three rivets (their radius from the centre, their size, their angle
 * apart, rad); the sides its curve is laid in. */
export const PLATE = { halfRad: Math.PI / 4, apex: 0.24, rim: 1.1, edge: 0.08, bevel: 0.99, bevelPx: 1.3, rivetAt: 0.77, rivet: 0.075, rivetRad: 0.47, sides: 4 } as const;
/** The steel: its dark edge, its face, the bevel's light line, the rivets. */
const STEEL = { edge: '20,22,26', face: '88,94,104', bevel: '176,184,196', rivet: '226,230,236' } as const;
/** The light round the bullseye: its radius (a share of the bullseye's), a side hit's width (px), its glow and the
 * halo laid under it (px wide, its strength: the glow seen on every ground), a front hit's width (px; no glow, no
 * halo), its dark under-stroke. */
export const LIGHT = { at: 1.27, sidePx: 3.2, glow: 1, haloPx: 11, halo: 0.3, frontPx: 2.4, casing: 1, under: 0.55 } as const;
/** The sides of a light laid on the screen (past the layer's ground: each a shape of the frame's 2048, so few, with no
 * halo and no bevel there), and when the frame runs short of shapes (`spare`: no rivets either). */
const SCREEN_RING = { sides: 12, spare: 8 } as const;

/** How a bullseye past the layer's ground is laid on the screen: a ground point's place on it (null where it is not
 * seen), and whether the frame is short of shapes (src/ui/columnMarks.ts SPARE). */
export interface OnScreen { at(p: Pt): Pt | null; isSpare: boolean }

/** The point `r` m from `at`, `angle` rad from north, clockwise. */
const polar = (at: Pt, r: number, angle: number): Pt => ({ x: at.x + r * Math.sin(angle), y: at.y + r * Math.cos(angle) });

/** The plate's outline, m: its point, then its rim from left to right, grown by `grow` (a share of the radius). */
export function plateOutline(at: Pt, radius: number, facing: number, grow = 0): Pt[] {
  const half = PLATE.halfRad + grow / PLATE.rim, rim = (PLATE.rim + grow) * radius;
  const curve = Array.from({ length: PLATE.sides + 1 }, (_, k) => polar(at, rim, facing - half + (2 * half * k) / PLATE.sides));
  return [polar(at, (PLATE.apex - grow * 1.6) * radius, facing), ...curve];
}

/** What lays the plate's shapes: a filled outline (a fan from its first point), a stroked curve round `at` (`r` m,
 * `from` to `to` rad from north), a dot (`r` m). */
interface Painter { fan(points: readonly Pt[], ink: Ink): void; curve(r: number, from: number, to: number, ink: Ink): void; dot(p: Pt, r: number, ink: Ink): void }

/** The painter on the layer's ground: the shapes lie flat, m. */
function groundPainter(layer: MarkLayer, at: Pt): Painter {
  const TURN = 2 * Math.PI;
  return {
    fan: (pts, ink) => layer.ground.fill(pts.slice(2).flatMap((p, k) => [pts[0]!, pts[k + 1]!, p]), ink),
    curve: (r, from, to, ink) => layer.ground.arc(at, r, from / TURN, to / TURN, ink),
    dot: (p, r, ink) => layer.ground.disc(p, r, ink),
  };
}

/** The painter past the layer's ground: the same shapes as the screen sees them lying flat (`on` a ground point's
 * place on the screen, null where it is not seen); a shape with a point not seen is left out. */
function screenPainter(layer: MarkLayer, at: Pt, on: OnScreen): Painter {
  const all = (pts: readonly Pt[]) => { const q = pts.map(on.at); return q.every((p): p is Pt => !!p) ? q : null; }, sides = on.isSpare ? SCREEN_RING.spare : SCREEN_RING.sides;
  return {
    fan: (pts, ink) => { const q = all(pts); if (q) layer.screen.polygon(q, ink); },
    curve: (r, from, to, ink) => { const q = all(Array.from({ length: sides + 1 }, (_, k) => polar(at, r, from + ((to - from) * k) / sides))); if (q) layer.screen.polyline(q, ink); },
    dot: (p, r, ink) => { const q = all([p, { x: p.x + r, y: p.y }]); if (q) layer.screen.disc(q[0]!, Math.max(0.8, Math.hypot(q[1]!.x - q[0]!.x, q[1]!.y - q[0]!.y)), ink); },
  };
}

/** The plate `plate` on the bullseye at `at` (`radius` m), over its rings, at strength `alpha`: the light round the
 * bullseye first (a side hit's green, glowing over its halo; a front hit's grey, flat), then the plate over it: dark edge, steel
 * face, the bevel's light line along its rim, three rivets. Whole, as the bullseye is. `on` where the bullseye lies
 * past the layer's ground: laid on the screen, plainer (no halo, no bevel; short of shapes, no rivets). */
export function steelPlate(layer: MarkLayer, at: Pt, radius: number, plate: Plate, alpha: number, on?: OnScreen): void {
  const paint = on ? screenPainter(layer, at, on) : groundPainter(layer, at), ink = (rgb: string): Ink => ({ rgb, alpha, whole: true, keep: true });
  const lit = { ...ink(plate.hit === 'side' ? plate.side : plate.front), casing: LIGHT.casing, under: LIGHT.under * alpha };
  if (plate.hit === 'side') {
    if (!on) paint.curve(radius * LIGHT.at, 0, 2 * Math.PI, { ...ink(plate.side), alpha: LIGHT.halo * alpha, width: LIGHT.haloPx });
    paint.curve(radius * LIGHT.at, 0, 2 * Math.PI, { ...lit, width: LIGHT.sidePx, glow: LIGHT.glow });
  }
  if (plate.hit === 'front') paint.curve(radius * LIGHT.at, 0, 2 * Math.PI, { ...lit, width: LIGHT.frontPx });
  paint.fan(plateOutline(at, radius, plate.facing, PLATE.edge), ink(STEEL.edge));
  paint.fan(plateOutline(at, radius, plate.facing), ink(STEEL.face));
  const bevel = PLATE.halfRad * 0.8;
  if (!on) paint.curve(radius * PLATE.bevel, plate.facing - bevel, plate.facing + bevel, { ...ink(STEEL.bevel), width: PLATE.bevelPx });
  if (!on?.isSpare) for (const side of [-1, 0, 1]) paint.dot(polar(at, radius * PLATE.rivetAt, plate.facing + side * PLATE.rivetRad), radius * PLATE.rivet, ink(STEEL.rivet));
}
