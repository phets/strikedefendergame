/**
 * The chapter screen's dive and its way back as curves of the move's share `u` (a video game's map room of sand tables,
 * tableScreen.ts): the relief's raise easing to the real ground's, the flags fading, the lamp's light giving way to the
 * world's sun and the tilt-shift closing to the battle's as it lands; and the same undone on the way up. Pure: each
 * step writes into the caller's object, nothing made a frame.
 *
 * @module
 */
import { EXAGGERATION } from './relief';
import { ease } from './tableShots';
import { TILT } from './tableUniforms';

/** How long the dive and the way back take, s. */
export const DIVE_S = 1.8;
/** The dive's share after which the heights ease to the real ground's, and the share in which the flags fade. */
const FLATTEN_FROM = 0.6, FADE_TO = 0.5;
/** The landing's length at the dive's end, s. */
const LANDING_S = 0.8;
/** The share of the dive after which the world's woods are chosen once more, from (nearly) where it lands, and no more:
 * the camera there within a few metres of its end (the ease), inside what the woods choose again for (forest.ts). */
export const WOODS_FINAL = 0.92;

/** One frame of the dive or the way back: the relief's raise (the model's EXAGGERATION to 1, the real ground's), how
 * much of the flags shows (0 to 1), the lamp's share of the world's light (1 on the table, 0 landed), and the
 * tilt-shift's blur (px at 720 p). */
interface DiveStep { exaggeration: number; flags: number; lamp: number; blurPx: number }

/** A step to write into. */
export const diveStepOf = (): DiveStep => ({ exaggeration: EXAGGERATION, flags: 1, lamp: 1, blurPx: TILT.table });

/** The dive at share `u` (0 to 1) into `into`: the heights eased to the real ground's after FLATTEN_FROM, the flags
 * faded by FADE_TO, and over the last LANDING_S the lamp's light giving way to the world's own sun and the table's
 * tilt-shift closing to the battle's. */
export function diveStep(u: number, into: DiveStep): DiveStep {
  into.exaggeration = EXAGGERATION + (1 - EXAGGERATION) * ease((u - FLATTEN_FROM) / (1 - FLATTEN_FROM));
  into.flags = 1 - ease(u / FADE_TO);
  const landing = ease((u - (1 - LANDING_S / DIVE_S)) / (LANDING_S / DIVE_S));
  into.lamp = 1 - landing;
  into.blurPx = TILT.table + (TILT.battle - TILT.table) * landing;
  return into;
}

/** The way back up at share `u` (0 to 1) into `into`: the dive undone, the landing over the first LANDING_S (the lamp's
 * light back, the table's tilt-shift), the heights raised before 1 - FLATTEN_FROM, the flags back after FADE_TO. */
export function riseStep(u: number, into: DiveStep): DiveStep {
  into.exaggeration = 1 + (EXAGGERATION - 1) * ease(u / (1 - FLATTEN_FROM));
  into.flags = ease((u - FADE_TO) / (1 - FADE_TO));
  const up = ease(u / (LANDING_S / DIVE_S));
  into.lamp = up;
  into.blurPx = TILT.battle + (TILT.table - TILT.battle) * up;
  return into;
}
