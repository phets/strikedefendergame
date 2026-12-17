/**
 * The enemy's air defence drawn by the overhead projector (in the strike video game; the owner, 2026-12-17: the AAA's
 * reach a yellow line, the SAM's a purple one; then his pick of the art director's concept I, "22 m"): felt-tip ink on
 * the projector's sheet for each anti-aircraft vehicle running, in its kind's colour (amber a gun's, purple a
 * launcher's: a nest is a launcher):
 *
 * - **its ring** (UNIT_RING): a ring of 22 m round the vehicle, hatched on its inner side with short strokes at 45
 *   degrees to it, all leaning the same way, so the unit itself is picked out on the map;
 * - **its reach**: one solid line at the rules' own reach (src/rules/air.ts `reaches`: its range on the ground, a plain
 *   circle, no terrain or sight in it), and just inside it a faint shading as the front's zones have (WASH: deepest at
 *   the line, fading inward, a very light tint over the rest), light enough that four or five overlapping stay clear.
 *
 * Every stroke the same weight: the one pen (projector.ts PEN_M) close up, held to LINE.px on the screen farther off
 * (at the pen's width a line under a px was lost at 2 km), in steps (`lineWidth`) so it holds still as the camera
 * moves. It follows the vehicle and goes with it when it is lost. Ink only darkens: the amber and the purple are what
 * the inks let through (feltTip.ts inkOf); the amber a highlighter's (Ink.bright: held to the darker inks' INK_MOST,
 * a yellow came out olive on the meadows).
 *
 * It draws the rules' state; it decides nothing (docs/HOUSE-RULES.md 1). The guns' fire is src/render/units/aaFire.ts.
 *
 * @module
 */
import type { Ink, MarkLayer, Pt } from '../render/marks/markLayer';
import { typeOf, vehiclePlace } from '../rules/vehicles';
import type { Battle } from '../rules/state';
import { thrown } from './thrownKit';
import { PEN_M } from '../render/marks/projector';

/** The inks, "r,g,b": a gun's amber-yellow (the marks' AAA amber, 255,170,40, deepened) and a launcher's purple (the
 * marks' SAM violet, 190,110,255, deeper and redder: the paler violet read as our blue on the meadows), and their
 * strength. */
export const REACH_INK = { gun: '255,155,0', missile: '200,30,255', alpha: 1 } as const;

/** The unit's ring (concept I): its radius, m; its hatched band's depth, a share of the radius with a floor, m; the
 * hatches' spacing along the ring, m (about 5 px at 2 km, held to the map). */
export const UNIT_RING = { radius: 22, band: 0.18, bandLeast: 4.5, spacing: 8 } as const;

/** The reach's shading inside its line, as the front's zones' (frontZones.ts LINE): bands of the line's ink, each
 * ending at the line, `metres` wide and `alpha` strong, so they add up to about 0.15 at the line, fading over some
 * 30 m (20 px at 2 km); and a tint over the whole inside, `inside`. */
export const WASH = { metres: [10, 22, 45, 90], alpha: [0.06, 0.045, 0.03, 0.015], inside: 0.02 } as const;

/** The strokes' least width on the screen at the camera's target, px, and its steps (a square root of 2, changed only
 * past `hold` of a step: no flicker at a step's edge). */
export const LINE = { px: 2, step: Math.SQRT2, hold: 0.75 } as const;

/** The strokes' width, m, for metres a px `mpp` at the camera's target, held from the last step `held` (null at
 * first): the one pen close up, LINE.px wide on the screen farther off; its width and step. */
export function lineWidth(mpp: number, held: number | null): { width: number; level: number } {
  const exact = Math.log(Math.max(1e-6, (LINE.px * mpp) / PEN_M)) / Math.log(LINE.step);
  const level = held !== null && Math.abs(exact - held) < LINE.hold ? held : Math.round(exact);
  return { width: Math.max(PEN_M, PEN_M * LINE.step ** level), level };
}

/** One air defence unit's marks: its middle, its reach, m, and its kind. */
interface ReachLine { at: Pt; r: number; kind: 'gun' | 'missile' }

/** The reach of every anti-aircraft vehicle running in battle `s` (alive and on the map), at the rules' range. */
export function reachLinesOf(s: Battle): ReachLine[] {
  const out: ReachLine[] = [];
  eachReach(s, (at, r, kind) => out.push({ at: { x: at.x, y: at.y }, r, kind }));
  return out;
}

/** `fn` called for every anti-aircraft vehicle running in battle `s` with its place, reach, m, and kind (nothing kept:
 * called every frame). */
function eachReach(s: Battle, fn: (at: Pt, r: number, kind: ReachLine['kind']) => void): void {
  for (const v of s.vehicles) {
    const aa = typeOf(s.cfg, v).aa;
    if (aa && v.hp > 0 && v.along >= 0) fn(vehiclePlace(s, v), aa.range, aa.kind);
  }
}

/** The unit ring's hatches round `at`: each from the ring inward at 45 degrees to it, all leaning the same way (toward
 * the way round of rising bearing), reaching the band's depth; as many as fit UNIT_RING.spacing apart. */
export function hatchesOf(at: Pt, r = UNIT_RING.radius): [Pt, Pt][] {
  const band = Math.max(UNIT_RING.band * r, UNIT_RING.bandLeast), n = Math.max(8, Math.round((2 * Math.PI * r) / UNIT_RING.spacing)), out: [Pt, Pt][] = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * 2 * Math.PI, ox = Math.sin(a), oy = Math.cos(a);
    // (Inward, plus along the ring by as much: 45 degrees to it, its depth the band's.)
    const p = { x: at.x + ox * r, y: at.y + oy * r }, dx = -ox + oy, dy = -oy - ox;
    out.push([p, { x: p.x + dx * band, y: p.y + dy * band }]);
  }
  return out;
}

/** The marks, keeping their width's step from frame to frame. */
export function createReachLines() {
  let level: number | null = null;
  const inks = (kind: ReachLine['kind'], width: number) => {
    const rgb = REACH_INK[kind], bright = kind === 'gun';
    const line: Ink = { ...thrown(rgb, REACH_INK.alpha, 0), pen: false, metres: width, bright, solid: true };
    const wash = WASH.metres.map((metres, k): Ink => ({ ...thrown(rgb, WASH.alpha[k]!, 0), pen: false, metres, bright }));
    return { line, wash, inside: { ...thrown(rgb, WASH.inside, 0), pen: false, bright } as Ink };
  };
  let made = { width: -1, gun: inks('gun', PEN_M), missile: inks('missile', PEN_M) };
  return {
    /** Battle `s`'s air defence marks added to `layer`'s ground, `mpp` the metres a px at the camera's target. */
    draw(layer: MarkLayer, s: Battle, mpp: number): void {
      const size = lineWidth(mpp, level);
      level = size.level;
      if (made.width !== size.width) made = { width: size.width, gun: inks('gun', size.width), missile: inks('missile', size.width) };
      eachReach(s, (at, r, kind) => {
        const ink = made[kind];
        // The reach: its light tint inside, its shading just inside the line, the line.
        layer.ground.disc(at, r, ink.inside);
        WASH.metres.forEach((w, k) => layer.ground.arc(at, r - w / 2, 0, 1, ink.wash[k]!));
        layer.ground.arc(at, r, 0, 1, ink.line);
        // The unit's ring and its hatches.
        layer.ground.arc(at, UNIT_RING.radius, 0, 1, ink.line);
        for (const [a, b] of hatchesOf(at)) layer.ground.segment(a, b, ink.line);
      });
    },
  };
}
