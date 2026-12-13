/**
 * The opening's slides for the screen on the wall behind the table (in the strike video game; the owner, 2026-12-12:
 * "Open on the wall", FEZ GAMES and POINT ALPHA 1985 filling the view on the wall's screen, then the camera down to the
 * case). The case's own slides' art (slideArt.ts: the FEZ GAMES logo, the year in the stencil face, the game's title)
 * painted as before and laid onto the screen's 4 by 3 slide (src/ui/board): the logo's picture; the title's (POINT
 * ALPHA, always inked) and its 1985 as the board's year layer (outline and fill inks and each point's order: traced and
 * filled by the board's shader as the loading goes, no slide painted again).
 *
 * @module
 */
import { newBoardSlide, paintBoardSlide, SLIDE_SIZE } from '../board/boardArt';
import { paintLogoSlide, paintYearSlide, SHEET_RECT } from './slideArt';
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

/** The opening's pictures for the wall (see the module's notes): the stencil face loaded first (slideArt.ts
 * stencilFaceIn). The title `name` in its stencil over the year. */
export function paintWallTitle(name: string): WallTitle {
  const logo = blankSheet();
  inkOnto(logo, edgeOff(paintLogoSlide([0.5, 0.5], 0.8).ink), BODY);
  // (The title over the year, both in the middle rows the screen takes.)
  const year = paintYearSlide([0.5, 0.64], 0.7, { text: name, at: [0.5, 0.39], width: 0.84 }), title = blankSheet();
  inkOnto(title, year.third, 255);
  const W = SLIDE_SIZE.w, H = SLIDE_SIZE.h, codes = new Uint8Array(W * H * 4);
  const outline = year.ink.getContext('2d', { willReadFrequently: true })!.getImageData(0, FROM_ROW, W, H).data;
  const fill = year.second.getContext('2d', { willReadFrequently: true })!.getImageData(0, FROM_ROW, W, H).data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = (y * W + x) * 4, code = year.code[(y + FROM_ROW) * SLIDE_PX + x]!;
    codes[k] = Math.round(255 * Math.min(1, outline[k]! / BODY)); codes[k + 1] = Math.round(255 * Math.min(1, fill[k]! / BODY)); codes[k + 2] = 255; codes[k + 3] = code;
  }
  return { logo, title, year: codes };
}
