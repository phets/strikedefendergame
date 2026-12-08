/**
 * The chooser's dossiers' paintings (a video game's chapter screen, the owner's picks A1 and B1): a manila cover with
 * its typed label (the chapter's name and its stars in one row, the gate after the stars that open the next chapter, as
 * on the chapter card), a chapter to come's stencilled number, the index tab's number, the need tag on a locked
 * dossier's string (a padlock, a star and the stars still needed) and the wax seal's stamp. No sentence: names and
 * figures only.
 *
 * @module
 */
import type { ChapterModel } from '../../game/outerModel';
import { cardLayout } from './chapterCard';
import { INK, TYPEFACE, type Pen } from './tableArt';
import type { Seat } from './room';

/** The cover's painting size, px (a dossier's width over its depth). */
export const COVER = { w: 512, h: 666 } as const;
/** The typed label on the cover, a share of the cover's width and height: its left, top, width and height. */
const LABEL = { x: 0.09, y: 0.6, w: 0.82, h: 0.3 } as const;
/** The label's grid at the chapter card's own width (1024 px, so the card's star row is laid out the same): the name's
 * line and size, the star row's middle and star radius, the gate's tick or padlock's middle and size. */
const LABEL_GRID = { w: 1024, nameY: 104, namePx: 130, rowY: 276, starR: 31, markY: 392, markPx: 84 } as const;
/** The manila's colours: the cover, its stains; the label's paper; a sealed number's ink. */
const MANILA = { cover: '#93703a', stain: 'rgba(90,55,18,0.16)', label: '#bfb79f', number: 'rgba(70,42,16,0.6)' } as const;

/** The manila ground with a few soft stains, the same for the same `seed`. */
function manila(p: Pen, seed: number): void {
  p.ground(MANILA.cover, 0.1, seed + 11);
  for (let k = 0; k < 7; k++) {
    const x = ((seed * 97 + k * 151) % 100) / 100 * p.w, y = ((seed * 53 + k * 89) % 100) / 100 * p.h, r = 30 + ((k * 37 + seed * 13) % 70);
    const g = p.g.createRadialGradient(x, y, r * 0.2, x, y, r);
    g.addColorStop(0, MANILA.stain); g.addColorStop(1, 'rgba(120,80,30,0)');
    p.g.fillStyle = g; p.g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
}

/** Seat `s`'s cover: manila, its typed label for a chapter (`m` its model: its name and stars; dimmed while locked), or
 * a chapter to come's big stencilled number. */
export function drawCover(p: Pen, s: Seat, m: ChapterModel | null): void {
  manila(p, s.n);
  if (s.state === 'coming' || !m) { p.text(`${s.n}`, p.w / 2, p.h * 0.52, 260, MANILA.number, TYPEFACE.num, 'center'); return; }
  const x = LABEL.x * p.w, y = LABEL.y * p.h, w = LABEL.w * p.w, h = LABEL.h * p.h;
  p.g.save();
  p.g.shadowColor = 'rgba(40,25,10,0.35)'; p.g.shadowBlur = 6; p.g.shadowOffsetY = 2;
  p.rect(x, y, w, h, MANILA.label, 4);
  p.g.restore();
  // (Drawn at the card's own width, scaled onto the label: its star row laid out by the card's own layout.)
  p.g.save();
  p.g.translate(x, y); p.g.scale(w / LABEL_GRID.w, w / LABEL_GRID.w);
  drawLabel(p, m, s.state === 'open');
  p.g.restore();
}

/** The label's name, stars and gate at the card's width (the pen's transform puts it on the label); `isOpen` full ink. */
function drawLabel(p: Pen, m: ChapterModel, isOpen: boolean): void {
  const L = cardLayout(m, LABEL_GRID.w), ink = isOpen ? INK.dark : 'rgba(35,32,26,.45)', margin = L.starX[0]! - LABEL_GRID.starR;
  p.text(m.name, margin, LABEL_GRID.nameY, LABEL_GRID.namePx, ink, TYPEFACE.name, 'left', { most: L.right - margin });
  L.starX.forEach((x, k) => p.star(x, LABEL_GRID.rowY, LABEL_GRID.starR, isOpen && k < m.stars, INK.gold, isOpen ? 'rgba(35,32,26,.38)' : 'rgba(35,32,26,.25)'));
  if (L.gateX === null) return;
  p.line(L.gateX, LABEL_GRID.rowY - 56, L.gateX, LABEL_GRID.rowY + 56, L.isPassed ? INK.gold : ink, 8);
  p.glyph(L.isPassed ? 'tick' : 'lock', L.gateX, LABEL_GRID.markY, LABEL_GRID.markPx, L.isPassed ? INK.green : ink);
}

/** An index tab's number `n`. */
export function drawTab(p: Pen, n: number): void {
  p.ground(MANILA.cover, 0.1, n + 3);
  p.text(`${n}`, p.w / 2, p.h / 2 + 2, p.h * 0.62, INK.dark, TYPEFACE.num, 'center');
}

/** A locked dossier's need tag: a punched hole, a padlock, a star and the stars still needed (`still`). */
export function drawNeedTag(p: Pen, still: number): void {
  p.ground('#c4bca4', 0.12, still + 5);
  p.g.fillStyle = '#7d7462'; p.g.beginPath(); p.g.arc(p.h * 0.36, p.h / 2, p.h * 0.1, 0, 7); p.g.fill();
  p.glyph('lock', p.w * 0.38, p.h / 2, p.h * 0.56, INK.dark);
  p.star(p.w * 0.6, p.h / 2, p.h * 0.24, true, INK.gold);
  p.text(`${still}`, p.w * 0.88, p.h / 2 + 2, p.h * 0.6, INK.dark, TYPEFACE.num, 'center');
}

/** The wax seal's stamp: a padlock pressed into the wax, its edges a darker red. */
export function drawSealStamp(p: Pen): void {
  p.g.clearRect(0, 0, p.w, p.h);
  p.g.strokeStyle = 'rgba(60,0,0,0.55)'; p.g.lineWidth = p.w * 0.04; p.g.beginPath(); p.g.arc(p.w / 2, p.h / 2, p.w * 0.32, 0, 7); p.g.stroke();
  p.glyph('lock', p.w / 2, p.h / 2, p.w * 0.4, 'rgba(70,0,0,0.75)');
}
