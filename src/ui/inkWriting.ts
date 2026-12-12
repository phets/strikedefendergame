/**
 * Figures written on the projector's acetate (in the strike video game; the owner, 2026-12-12: no symbol over the table
 * that is not in the world): the few marks that must carry a number (a loss, how many a ghost holds) or a sign (the
 * pass's "!") written in felt tip on the sheet, so they land on the ground as ink, as the rings beside them do. Each
 * character is a hand's strokes in a box one unit tall and 0.6 wide (y down), drawn as lines of the projector's ink
 * (src/ui/thrownKit.ts) at a spot on the ground sized in px.
 *
 * @module
 */
import type { MarkLayer, Pt } from '../render/marks/markLayer';
import { put, thrown, type Spot } from './thrownKit';

/** An ellipse's points in the box, centre (x, y), half sizes (rx, ry), `n` steps, closed. */
const loop = (x: number, y: number, rx: number, ry: number, n = 10): [number, number][] => Array.from({ length: n + 1 }, (_, k) => [x + rx * Math.sin((2 * Math.PI * k) / n), y - ry * Math.cos((2 * Math.PI * k) / n)]);

/** The strokes of each character the sheet is written with: each a polyline in the box. */
const STROKES: Record<string, [number, number][][]> = {
  '0': [loop(0.3, 0.5, 0.3, 0.5, 12)],
  '1': [[[0.12, 0.22], [0.34, 0], [0.34, 1]]],
  '2': [[[0.02, 0.22], [0.16, 0.02], [0.42, 0], [0.58, 0.18], [0.56, 0.38], [0, 1], [0.6, 1]]],
  '3': [[[0.02, 0.06], [0.55, 0], [0.24, 0.42], [0.5, 0.46], [0.6, 0.7], [0.46, 0.96], [0.02, 0.94]]],
  '4': [[[0.46, 1], [0.46, 0], [0, 0.68], [0.6, 0.68]]],
  '5': [[[0.58, 0], [0.06, 0], [0.02, 0.44], [0.38, 0.4], [0.6, 0.6], [0.54, 0.9], [0.28, 1], [0, 0.92]]],
  '6': [[[0.54, 0.02], [0.2, 0.2], [0.02, 0.6], [0.1, 0.94], [0.4, 1], [0.6, 0.8], [0.5, 0.54], [0.2, 0.5], [0.02, 0.64]]],
  '7': [[[0, 0], [0.6, 0], [0.18, 1]]],
  '8': [loop(0.3, 0.26, 0.24, 0.26, 10), loop(0.3, 0.74, 0.3, 0.26, 10)],
  '9': [[[0.58, 0.36], [0.38, 0.5], [0.1, 0.46], [0, 0.24], [0.16, 0.02], [0.44, 0], [0.6, 0.24], [0.54, 0.66], [0.26, 1]]],
  '-': [[[0.06, 0.52], [0.5, 0.52]]],
  X: [[[0, 0], [0.6, 1]], [[0.6, 0], [0, 1]]],
  '!': [[[0.3, 0], [0.3, 0.66]], [[0.29, 0.9], [0.31, 0.92]]],
};

/** How a figure is written: its height and its line, px, its strength, and the gap between characters (of the height). */
interface Hand { px: number; line: number; alpha?: number; pulse?: boolean }
/** The gap between characters, of a character's height (its width is 0.6 of it). */
const GAP = 0.22;

/** How wide `text` is written at height `px`, px (a character it has no strokes for is a space). */
export const writtenWidth = (text: string, px: number): number => (text.length ? (text.length * (0.6 + GAP) - GAP) * px : 0);

/** `text` written in `rgb` ink on the ground at spot `s`, its left edge `x` px to the screen's right of the spot and
 * its middle `y` px down from it, in hand `hand`. Characters it has no strokes for are left as spaces. */
export function writeOn(layer: MarkLayer, s: Spot, x: number, y: number, text: string, rgb: string, hand: Hand): void {
  const ink = { ...thrown(rgb, hand.alpha ?? 1, hand.line), whole: true, ...(hand.pulse ? { pulse: true } : {}) }, h = hand.px, top = y - h / 2;
  [...text].forEach((ch, k) => {
    const left = x + k * (0.6 + GAP) * h;
    for (const stroke of STROKES[ch] ?? []) {
      const pts: Pt[] = stroke.map(([u, v]) => put(s, left + u * h, top + v * h));
      if (pts.length === 2) layer.ground.segment(pts[0]!, pts[1]!, ink); else layer.ground.polyline(pts, ink);
    }
  });
}
