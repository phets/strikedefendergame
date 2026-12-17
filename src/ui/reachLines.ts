/**
 * The enemy's air defence's reach drawn by the overhead projector (in the strike video game; the owner, 2026-12-17:
 * the AAA's reach a yellow line, the SAM's a purple one, thrown on the terrain at the edge of its reach): a ring of
 * felt-tip ink on the projector's sheet round each anti-aircraft vehicle running, at the rules' own reach
 * (src/rules/air.ts `reaches`: its range on the ground, a plain circle, no terrain or sight in it), in the one pen
 * (projector.ts PEN_M). It follows the vehicle as it drives and goes with it when it is lost. Ink only darkens: the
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

/** The inks, made once: a gun's a highlighter's (Ink.bright). */
const INKS = { gun: { ...thrown(REACH_INK.gun, REACH_INK.alpha), bright: true }, missile: thrown(REACH_INK.missile, REACH_INK.alpha) } as const;

/** Battle `s`'s reach lines added to `layer`'s ground: a line only, no fill or wash (the owner asked for "a yellow
 * line"; the map's filled zones are the front's). */
export function mountReachLines(layer: MarkLayer, s: Battle): void {
  eachReach(s, (at, r, kind) => layer.ground.arc(at, r, 0, 1, INKS[kind]));
}
