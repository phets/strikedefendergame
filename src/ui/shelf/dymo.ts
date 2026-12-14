/**
 * The ruler's prints' bookkeeping (in the strike video game): how many of its prints have been made again (a slot's
 * call sign, the leaf's prices, the counter's drums: the ruler's picture is drawn again after one, shelf.ts), and the
 * old shelf's DYMO strip's length rule, kept for its check.
 *
 * @module
 */

/** A label's canvas's width, px, its letters' size and their advance and its margins at either end, of its height, and
 * the least share of the card a strip is cut to. */
const TAPE = { w: 1024, size: 0.7, advance: 0.66, margin: 0.26, least: 0.3 } as const;

/** The ruler's prints made so far (a print shows on the ruler's next whole draw: shelf.ts). */
export const LABEL_PRINTS = { count: 0 };

/** The share of the card's length `n` letters need on a tape `h` px high (its canvas TAPE.w wide): more than 1 when
 * they must be squeezed. */
const tapeNeed = (n: number, h: number): number => (n * TAPE.size * TAPE.advance * h + 2 * TAPE.margin * h) / TAPE.w;
/** The share of the card's length a strip of `n` letters is cut to (tape `h` px high): their need, never under the
 * least, never over the card. */
export const tapeShare = (n: number, h: number): number => Math.min(1, Math.max(TAPE.least, tapeNeed(n, h)));
