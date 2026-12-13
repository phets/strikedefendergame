/**
 * The opening's slides for the screen on the wall behind the table (in the strike video game; the owner, 2026-12-12:
 * "Open on the wall", FEZ GAMES and POINT ALPHA 1985 filling the view on the wall's screen, then the camera down to the
 * case). The FEZ GAMES logo is the case's own slide's art (slideArt.ts) laid onto the screen's 4 by 3 slide (src/ui/board):
 * a picture, not type. The title is a wall sheet like the others, in their two sizes (the owner, 2026-12-13: "Only two
 * font sizes"): POINT ALPHA lettered (boardLayout.ts titleSlide), and 1985 lettered under it at the same size, as the
 * board's year layer: the pen letters its figures one after another, each from its top down, as the loading goes (the
 * board's shader shows it, no slide painted again).
 *
 * @module
 */
import { newBoardSlide, paintBoardSlide, SLIDE_SIZE } from '../board/boardArt';
import { capOf, lettersAt, titleSlide } from '../board/boardLayout';
import { fillOrderOf } from './openingTimeline';
import { paintLogoSlide, SHEET_RECT } from './slideArt';
import { SLIDE_PX } from './projector';

/** The opening's pictures for the wall's screen: the logo's, the title's (its 1985 left to the year layer), and the
 * year layer (board whiteboard.ts `year`). */
export interface WallTitle { logo: HTMLCanvasElement; title: HTMLCanvasElement; year: Uint8Array }

/** The rows of the case's square slide laid onto the screen's 4 by 3 one: from this row, SLIDE_SIZE.h of them. */
const FROM_ROW = Math.round((SLIDE_PX - SLIDE_SIZE.h) / 2);

/** The case slides' sheet body's light let through (slideArt.ts PASS.body, of 255): its ink over it read as ink alone. */
const BODY = 216;

/** A blank screen slide: clear, nothing on it (its sheet is the board shader's, boardArt.ts SHEET). */
function blankSheet(): HTMLCanvasElement {
  const c = newBoardSlide();
  paintBoardSlide(c, { items: [], controls: [] });
  return c;
}

/** The case slide's own sheet edge (slideArt.ts sheetBody: its dark and bright lines round SHEET_RECT) taken off `c`,
 * painted over in the sheet's body: on the screen the board's A4 sheet is the slide (inside the light); the case's
 * square sheet's sides ran from the screen slide's top to its foot, past the light's corners. */
function edgeOff(c: HTMLCanvasElement): HTMLCanvasElement {
  const g = c.getContext('2d', { willReadFrequently: true })!, R = SHEET_RECT;
  g.lineWidth = 14; g.strokeStyle = `rgb(${BODY},${BODY},${BODY})`; g.strokeRect(R.x - 1, R.y - 1, R.w + 2, R.h + 2);
  return c;
}

/** `ink` (a case slide's layer, SLIDE_PX square, over its sheet body or over white: `over`) multiplied onto the screen's
 * slide `onto`, the square's middle rows to its rows, each channel's ink alone (its sheet's body taken out). */
function inkOnto(onto: HTMLCanvasElement, ink: HTMLCanvasElement, over: number): void {
  const W = SLIDE_SIZE.w, H = SLIDE_SIZE.h, src = ink.getContext('2d', { willReadFrequently: true })!.getImageData(0, FROM_ROW, W, H).data;
  const g = onto.getContext('2d', { willReadFrequently: true })!, img = g.getImageData(0, 0, W, H), d = img.data;
  for (let k = 0; k < W * H * 4; k += 4) for (let ch = 0; ch < 3; ch++) d[k + ch] = Math.round(d[k + ch]! * Math.min(1, src[k + ch]! / over));
  g.putImageData(img, 0, 0);
}

/** The opening's pictures for the wall (see the module's notes): the stencil face loaded first for the logo
 * (slideArt.ts stencilFaceIn), the sheets' two (boardArt.ts slideFaceIn) for the title. The title `name` lettered over
 * the year. */
export function paintWallTitle(name: string): WallTitle {
  const logo = blankSheet();
  inkOnto(logo, edgeOff(paintLogoSlide([0.5, 0.5], 0.8).ink), BODY);
  const t = titleSlide(name), title = newBoardSlide();
  paintBoardSlide(title, t.slide);
  // (The year lettered alone, its ink the year layer's second (its fill), coded by its order: each figure by its own
  // place across, down its capitals' height. No outline (the first ink stays clear): lettering is one stroke.)
  const year = newBoardSlide();
  paintBoardSlide(year, { items: [t.year], controls: [] });
  const W = SLIDE_SIZE.w, H = SLIDE_SIZE.h, ink = year.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, W, H).data, codes = new Uint8Array(W * H * 4);
  const lay = lettersAt(t.year.text, t.year.hand), x0 = t.year.u - lay.w / 2, top = (t.year.v - capOf(t.year.hand) / 2) * H, cap = capOf(t.year.hand) * H;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = (y * W + x) * 4, g = ink[k + 1]!;
    codes[k] = 255; codes[k + 1] = g; codes[k + 2] = 255;
    if (g > 252) continue;
    let n = 0;
    while (n + 1 < lay.at.length && lay.at[n + 1]! <= x / W - x0) n++;
    codes[k + 3] = 1 + Math.round(254 * fillOrderOf(n, (y - top) / cap));
  }
  return { logo, title, year: codes };
}
