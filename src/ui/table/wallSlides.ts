/**
 * The opening's slides for the screen on the wall behind the table (in the strike video game; the owner, 2026-12-12:
 * "Open on the wall", FEZ GAMES and POINT ALPHA 1985 on the wall's screen, then the camera down to the case). Both are
 * wall sheets like the others, in their two sizes and the one black felt tip (the owner's picks of 2026-12-13):
 *
 * - **FEZ GAMES** ("A, outlined fez"): the studio's fez in one felt-tip outline as a hat over FEZ, GAMES under it,
 *   lettered (boardLayout.ts logoSlide).
 * - **POINT ALPHA 1985** ("A, briefing head"): a typed head line, the title and 1985 lettered on two lines, and a typed
 *   line under them (boardLayout.ts titleSlide). That line is the board's year layer ("Yes, typed out"): it is typed out
 *   character by character as the loading goes, the board's shader showing it (no slide painted again).
 *
 * @module
 */
import { newBoardSlide, paintBoardSlide, SLIDE_SIZE } from '../board/boardArt';
import { lettersAt, logoSlide, titleSlide } from '../board/boardLayout';
import { typedOrderOf } from './openingTimeline';

/** The opening's pictures for the wall's screen: the logo's, the title's (its typed line left to the year layer), and
 * the year layer (board whiteboard.ts `year`: its first ink clear, its second the typed line, its codes each
 * character's order). */
export interface WallTitle { logo: HTMLCanvasElement; title: HTMLCanvasElement; year: Uint8Array }

/** The wall's pictures painted, by their title: once a page (the room is built again behind each battle's result,
 * and painting them there held a task some 178 ms on the RTX 3070 laptop, 2026-12-14). Only read: the board copies
 * the year's codes and draws the pictures into its own. */
const PAINTED = new Map<string, WallTitle>();

/** The opening's pictures for the wall (see the module's notes; the sheets' faces loaded first, boardArt.ts
 * slideFaceIn). The title `name` lettered over 1985; painted once a page. */
export function paintWallTitle(name: string): WallTitle {
  let w = PAINTED.get(name);
  if (!w) { w = paintTitle(name); PAINTED.set(name, w); }
  return w;
}

/** The wall's pictures for title `name`, painted now. */
function paintTitle(name: string): WallTitle {
  const logo = newBoardSlide();
  paintBoardSlide(logo, logoSlide());
  const t = titleSlide(name), title = newBoardSlide();
  paintBoardSlide(title, t.slide);
  // (The typed line alone, its ink the year layer's second, each pixel coded by its character's order across the line.)
  const typed = newBoardSlide();
  paintBoardSlide(typed, { items: [t.line], controls: [] });
  const W = SLIDE_SIZE.w, H = SLIDE_SIZE.h, ink = typed.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, W, H).data, codes = new Uint8Array(W * H * 4);
  const lay = lettersAt(t.line.text, t.line.hand), x0 = t.line.u - lay.w / 2, n = lay.at.length, pitch = lay.w / Math.max(1, n);
  for (let k = 0; k < W * H * 4; k += 4) {
    const g = ink[k + 1]!, x = (k / 4) % W;
    codes[k] = 255; codes[k + 1] = g; codes[k + 2] = 255;
    if (g > 252) continue;
    const c = Math.max(0, Math.min(n - 1, Math.floor((x / W - x0) / pitch)));
    codes[k + 3] = 1 + Math.round(254 * typedOrderOf(c, n));
  }
  return { logo, title, year: codes };
}
