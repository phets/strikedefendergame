/**
 * The chapter card at the shelf's left end (a video game's chapter screen; the owner's pick "E1 gate", 2026-12-07):
 * the chapter's name, every star it has to give in one row, a gate post after the stars that open the
 * next chapter with a padlock tag naming it (a tick once passed), and the money in the shelf prices' own face and ink.
 * No year. The layout is pure numbers (`cardLayout`, tested); `drawChapterCard` paints it.
 *
 * The way back (the owner's pick C1, 2026-12-08): a manila index tab standing up from the card's top edge, like the
 * chooser's dossiers' tabs, an arrow up over the six folders on it (`drawCardTab`): a press on it sinks the map back
 * to the chooser (tableInput.ts).
 *
 * @module
 */
import type { ChapterModel } from '../../game/outerModel';
import { INK, TYPEFACE, type Pen } from './tableArt';

/** The card's painting size, px, and its size, m (the same aspect; scaled to its section of the display case:
 * displayCase.ts). */
export const CHAPTER_CARD = { w: 1024, h: 724, wM: 0.4, hM: 0.283 } as const;

/** The index tab on the card's top edge, m at the card's own size: its width and height (how far it stands up over the
 * edge), its middle's place along the edge from the card's middle; its painting's size, px. */
export const CARD_TAB = { wM: 0.16, hM: 0.075, xM: -0.08, w: 416, h: 195 } as const;
/** The tab's manila and its ink. */
const TAB_INK = { manila: '#93703a', ink: '#2a1f12' } as const;

/** The card's grid, px: the inner margin; the name line's middle and print size; the star row's middle, star radius
 * and the gate's extra gap; the gate post's reach above and below the row; the tag's top, height and print size; the
 * rule's height; the money line's middle and print sizes (the money in the prices' face, the size they read at). */
const GRID = { margin: 56, nameY: 104, namePx: 124, rowY: 296, starR: 31, gateGap: 48, postUp: 60, postDown: 72, tagY: 388, tagH: 96, tagPx: 66, ruleY: 534, moneyY: 628, moneyPx: 176, markPx: 120 } as const;

/** The ink of the gate once passed, and the tag's paper (passed: warm gold paper). */
const GATE = { passed: INK.gold, tag: '#d8ccaa', tagPassed: '#ecd394' } as const;

/** Where everything on the card goes: each star's centre x (all on `rowY`), the gate post's x (null: no next chapter,
 * no gate), the right margin every figure ends on, and whether the gate is passed. */
interface CardLayout { starX: number[]; rowY: number; gateX: number | null; right: number; isPassed: boolean }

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
  // The name (no count: the row of stars and its gate say it, the owner, 2026-12-07).
  p.text(m.name, GRID.margin, GRID.nameY, GRID.namePx, INK.dark, TYPEFACE.name, 'left', { most: L.right - GRID.margin });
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

/** The card's index tab: manila, a bold arrow up over a row of six small folders, each with its own stepped tab (the
 * chooser above the map). */
export function drawCardTab(p: Pen): void {
  p.ground(TAB_INK.manila, 0.1, 7);
  const g = p.g, ink = TAB_INK.ink, n = 6, fw = p.w * 0.1, gap = p.w * 0.045, x0 = (p.w - (n * fw + (n - 1) * gap)) / 2, y0 = p.h * 0.66, fh = p.h * 0.22;
  g.fillStyle = ink;
  for (let k = 0; k < n; k++) {
    const x = x0 + k * (fw + gap), tx = x + (k * (fw - fw * 0.4)) / (n - 1);
    g.fillRect(x, y0, fw, fh); g.fillRect(tx, y0 - fh * 0.28, fw * 0.4, fh * 0.32);
  }
  // The arrow: a shaft and a broad head, up from over the folders.
  const cx = p.w / 2, top = p.h * 0.05, head = p.h * 0.3, base = y0 - p.h * 0.12;
  g.beginPath(); g.moveTo(cx, top); g.lineTo(cx + head * 1.05, top + head); g.lineTo(cx + head * 0.36, top + head); g.lineTo(cx + head * 0.36, base);
  g.lineTo(cx - head * 0.36, base); g.lineTo(cx - head * 0.36, top + head); g.lineTo(cx - head * 1.05, top + head); g.closePath(); g.fill();
}
