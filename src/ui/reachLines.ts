/**
 * The enemy's air defence's reach drawn by the overhead projector (in the strike video game; the owner, 2026-12-17:
 * the AAA's reach a yellow line, the SAM's a purple one, thrown on the terrain at the edge of its reach): a ring of
 * felt-tip ink on the projector's sheet round each anti-aircraft vehicle running, at the rules' own reach
 * (src/rules/air.ts `reaches`: its range on the ground, a plain circle, no terrain or sight in it), drawn in Morse (the
 * owner, 2026-12-17): `.- .- .-` (AAA) round a gun's, `... .- --` (SAM) round a launcher's (morse.ts). It follows the vehicle as it drives and goes with it when it is lost. Ink only darkens: the
 * yellow and the purple are what the inks let through (feltTip.ts inkOf); the yellow a highlighter's (Ink.bright: held
 * to the darker inks' INK_MOST, a yellow came out olive on the meadows).
 *
 * It draws the rules' state; it decides nothing (docs/HOUSE-RULES.md 1). The guns' fire is src/render/units/aaFire.ts.
 *
 * @module
 */
import type { MarkLayer, Pt } from '../render/marks/markLayer';
import { typeOf, vehiclePlace } from '../rules/vehicles';
import type { Battle } from '../rules/state';
import { thrown } from './thrownKit';
import { MORSE } from '../render/marks/morse';
import { PEN_M } from '../render/marks/projector';

/** The inks, "r,g,b": a gun's yellow (the marks' AAA amber, 255,170,40, pushed to yellow, the owner's colour) and a
 * launcher's purple (the marks' SAM violet, 190,110,255, deeper and redder: the paler violet read as our blue on the
 * meadows), and their strength. */
export const REACH_INK = { gun: '255,155,0', missile: '200,30,255', alpha: 1 } as const;

/** One reach line: its middle, its radius, m, and whose (a gun's, a missile's). */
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

/** The Morse pattern's size (the owner, 2026-12-17: "AAA" and "SAM" in Morse round the rings): a dot as wide as the
 * stroke and the stroke `px` px wide on the screen at the camera's target, never under the one pen (PEN_M; only very
 * close up is it the pen: at the pen's width a dot of two or three px did not read, so from about 350 m out it widens); its width in steps of `step` (a
 * square root of 2: between steps the pattern holds still on the ground as the camera moves) changed only when the view
 * has moved `hold` of a step past one (no flicker at a step's edge). */
export const MORSE_SIZE = { px: 4.5, step: Math.SQRT2, hold: 0.75 } as const;

/** The Morse stroke's width, m, for metres a px `mpp` at the camera's target, in steps of MORSE_SIZE.step held from the
 * last step `held` (null at first): its width and step. */
export function morseWidth(mpp: number, held: number | null): { width: number; level: number } {
  const exact = Math.log(Math.max(1e-6, (MORSE_SIZE.px * mpp) / PEN_M)) / Math.log(MORSE_SIZE.step);
  const level = held !== null && Math.abs(exact - held) < MORSE_SIZE.hold ? held : Math.round(exact);
  return { width: Math.max(PEN_M, PEN_M * MORSE_SIZE.step ** level), level };
}

/** The unit of a ring of radius `r`, m, its pattern `period` units long, for a stroke `width` m wide: the stroke's width
 * (a dot round), stretched so a whole number of repeats goes round (its ends join). */
export function morseUnit(r: number, period: number, width: number): number {
  const round = 2 * Math.PI * r, repeats = Math.max(1, Math.round(round / (period * width)));
  return round / (repeats * period);
}

/** The reach lines, keeping their Morse step from frame to frame. */
export function createReachLines() {
  let level: number | null = null;
  return {
    /** Battle `s`'s reach lines added to `layer`'s ground, `mpp` the metres a px at the camera's target: a line only,
     * no fill or wash; "AAA" round a gun's reach in Morse, "SAM" round a launcher's. */
    draw(layer: MarkLayer, s: Battle, mpp: number): void {
      const size = morseWidth(mpp, level);
      level = size.level;
      eachReach(s, (at, r, kind) => {
        const code = kind === 'gun' ? 1 : 2, period = (code === 1 ? MORSE.aaa : MORSE.sam).period;
        layer.ground.arc(at, r, 0, 1, { ...thrown(REACH_INK[kind], REACH_INK.alpha, 0), pen: false, metres: size.width, bright: kind === 'gun', morse: { unit: morseUnit(r, period, size.width), code } });
      });
    },
  };
}
