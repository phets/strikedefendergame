/**
 * Figures written on the projector's acetate (in the strike video game; the owner, 2026-12-12: no symbol over the table
 * that is not in the world): the few marks that must carry a number (a loss, how many a ghost holds) or a sign (the
 * pass's "!") written on the sheet, so they land on the ground as light, as the rings beside them do. Typed in the
 * wall sheets' typed face (the owner, 2026-12-13: "Keep all text on proctor slides in one of the two accepted fonts";
 * Special Elite, the marks' atlas's `typed` face, src/render/marks/faces.ts), lying on the ground along the screen's
 * right at a spot sized in px (src/ui/thrownKit.ts).
 *
 * @module
 */
import type { MarkLayer } from '../render/marks/markLayer';
import { CAP, sharedAtlas, textWidth } from '../render/marks/faces';
import { put, thrown, type Spot } from './thrownKit';

/** How a figure is written: its capitals' height, px, the width its marks are binned by (px past the marks' ground),
 * its strength, and whether it pulses. */
interface Hand { px: number; line: number; alpha?: number; pulse?: boolean }

/** How much bolder the figures are typed than the face, px: its stems are thin for light thrown on the ground (a
 * coloured figure read paler than the felt strokes it replaced at the battle's distance). */
const BOLD_PX = 0.75;

/** The typed face set for capitals `px` tall. */
const typedAt = (px: number) => ({ face: 'typed', px: px / CAP }) as const;

/** How wide `text` is written with capitals `px` tall, px. */
export const writtenWidth = (text: string, px: number): number => textWidth(sharedAtlas(), text, typedAt(px));

/** `text` typed in `rgb` light on the ground at spot `s`, its left edge `x` px to the screen's right of the spot and
 * its capitals' middle `y` px down from it, in hand `hand`. */
export function writeOn(layer: MarkLayer, s: Spot, x: number, y: number, text: string, rgb: string, hand: Hand): void {
  const ink = { ...thrown(rgb, hand.alpha ?? 1, hand.line), whole: true, ...(hand.pulse ? { pulse: true } : {}) };
  layer.ground.text(put(s, x, y), text, { ...typedAt(hand.px), ink, bold: BOLD_PX }, s.mpp, Math.atan2(s.right.y, s.right.x));
}
