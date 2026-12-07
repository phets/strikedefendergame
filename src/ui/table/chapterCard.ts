/**
 * The chapter card at the shelf's left end (a video game's chapter screen; the owner's pick "E1 gate", 2026-12-07):
 * the chapter's name, every star it has to give in one row with the count, a gate post after the stars that open the
 * next chapter with a padlock tag naming it (a tick once passed), and the money in the shelf prices' own face and ink.
 * No year. The layout is pure numbers (`cardLayout`, tested); `drawChapterCard` paints it.
 *
 * @module
 */
import type { ChapterModel } from '../../game/outerModel';
import { INK, TYPEFACE, type Pen } from './tableArt';

/** The card's painting size, px; its size on the shelf, m (the same aspect); its lean back, rad (more upright than the
 * price tags', so its stars read from the table's camera). */
export const CHAPTER_CARD = { w: 1024, h: 724, wM: 0.4, hM: 0.283, tilt: 0.72 } as const;

/** The card's grid, px: the inner margin; the name line's middle and print size; the star row's middle, star radius
 * and the gate's extra gap; the gate post's reach above and below the row; the tag's top, height and print size; the
 * rule's height; the money line's middle and print sizes (the money in the prices' face, the size they read at). */
const GRID = { margin: 56, nameY: 104, namePx: 124, countPx: 108, rowY: 296, starR: 31, gateGap: 48, postUp: 60, postDown: 72, tagY: 388, tagH: 96, tagPx: 66, ruleY: 534, moneyY: 628, moneyPx: 176, markPx: 120 } as const;

/** The ink of the gate once passed, and the tag's paper (passed: warm gold paper). */
const GATE = { passed: INK.gold, tag: '#d8ccaa', tagPassed: '#ecd394' } as const;

/** Where everything on the card goes: each star's centre x (all on `rowY`), the gate post's x (null: no next chapter,
 * no gate), the right margin every figure ends on, and whether the gate is passed. */
export interface CardLayout { starX: number[]; rowY: number; gateX: number | null; right: number; isPassed: boolean }

/** The layout of model `m`'s card `w` px wide: the stars spread evenly from margin to margin, a gap opened after the
 * `m.gate`th for the post when there is a next chapter. */
export function cardLayout(m: Pick<ChapterModel, 'slots' | 'gate' | 'next' | 'stars'>, w: number = CHAPTER_CARD.w): CardLayout {
  const hasGate = !!m.next && m.gate > 0 && m.gate < m.slots, gap = hasGate ? GRID.gateGap : 0, r = GRID.starR;
  const left = GRID.margin + r, right = w - GRID.margin - r, step = m.slots > 1 ? (right - left - gap) / (m.slots - 1) : 0;
  const starX = Array.from({ length: m.slots }, (_, k) => left + k * step + (hasGate && k >= m.gate ? gap : 0));
  const gateX = hasGate ? (starX[m.gate - 1]! + starX[m.gate]!) / 2 : null;
  return { starX, rowY: GRID.rowY, gateX, right: w - GRID.margin, isPassed: !!m.next && (m.next.isOpen || m.stars >= m.next.need) };
}

/** Paints model `m`'s chapter card on `p`. */
export function drawChapterCard(p: Pen, m: ChapterModel): void {
  const L = cardLayout(m, p.w);
  p.ground('#e3d9bc', 0.08, 5);
  // The name, then the count on the same line, ending on the right margin.
  const count = `${m.stars}/${m.slots}`, countW = p.measure(count, GRID.countPx, TYPEFACE.num);
  p.text(m.name, GRID.margin, GRID.nameY, GRID.namePx, INK.dark, TYPEFACE.name, 'left', { most: L.right - GRID.margin - countW - 40 });
  p.text(count, L.right, GRID.nameY, GRID.countPx, INK.dark, TYPEFACE.num, 'right');
  // Every star the chapter has to give, in one row.
  L.starX.forEach((x, k) => p.star(x, L.rowY, GRID.starR, k < m.stars, INK.gold, 'rgba(35,32,26,.38)'));
  if (L.gateX !== null && m.next) {
    const ink = L.isPassed ? GATE.passed : INK.dark;
    p.line(L.gateX, L.rowY - GRID.postUp, L.gateX, L.rowY + GRID.postDown, ink, 8);
    // The tag under the post: a padlock (a tick once passed) and the chapter the gate opens, kept inside the margins.
    const tw = p.measure(m.next.name, GRID.tagPx, TYPEFACE.name) + GRID.tagH + 30, tx = Math.min(Math.max(L.gateX - tw / 2, GRID.margin), L.right - tw);
    p.rect(tx, GRID.tagY, tw, GRID.tagH, L.isPassed ? GATE.tagPassed : GATE.tag, 12);
    p.glyph(L.isPassed ? 'tick' : 'lock', tx + GRID.tagH * 0.55, GRID.tagY + GRID.tagH / 2, GRID.tagH * 0.62, L.isPassed ? INK.green : INK.dark);
    p.text(m.next.name, tx + GRID.tagH, GRID.tagY + GRID.tagH / 2, GRID.tagPx, INK.dark, TYPEFACE.name, 'left');
  }
  p.line(GRID.margin, GRID.ruleY, L.right, GRID.ruleY, 'rgba(35,32,26,.28)', 4);
  // The money: the shelf prices' face and ink (tableShelf.ts drawOfferTag), the money mark before it.
  p.glyph('currency', GRID.margin + GRID.markPx * 0.6, GRID.moneyY, GRID.markPx, INK.dark);
  p.text(`${m.currency}`, L.right, GRID.moneyY, GRID.moneyPx, INK.dark, TYPEFACE.num, 'right');
}
