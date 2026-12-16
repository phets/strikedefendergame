/**
 * The opening's slides for the screen on the wall behind the table (in the strike video game; the owner, 2026-12-12:
 * "Open on the wall", FEZ GAMES and POINT ALPHA 1985 on the wall's screen, then the camera down to the case). All are
 * wall sheets like the others, in their two sizes and the one black felt tip (the owner's picks of 2026-12-13):
 *
 * - **FEZ GAMES** ("A, outlined fez"): the studio's fez in one felt-tip outline as a hat over FEZ, GAMES under it,
 *   lettered (boardLayout.ts logoSlide).
 * - **POINT ALPHA 1985** ("A, briefing head"): a typed head line, the title and 1985 lettered on two lines, and a typed
 *   line under them, whole (boardLayout.ts titleSlide; no longer typed out with the load: the owner, 2026-12-15).
 * - **The loading sheet** ("H, ticked down sheet", 2026-12-15: loadingSheet.ts): the typed routing sheet, and its six
 *   ticks in the board's ink layer (whiteboard.ts `year`): each pixel coded by its order along its tick, the board's
 *   shader showing as much as is drawn (no slide painted again as the load goes).
 *
 * @module
 */
import { newBoardSlide, paintBoardSlide, SLIDE_SIZE } from '../board/boardArt';
import { logoSlide, titleSlide, uOfMm, vOfMm } from '../board/boardLayout';
import { loadingSlide, shareAlongTick, tickOrderOf, TICKS } from './loadingSheet';

/** The opening's pictures for the wall's screen: the logo's, the title's, the loading sheet's, and the sheet's ticks
 * (the board's ink layer, whiteboard.ts `year`: its first ink clear, its second the ticks, its codes each pixel's order
 * along its tick, loadingSheet.ts tickOrderOf). */
export interface WallTitle { logo: HTMLCanvasElement; title: HTMLCanvasElement; sheet: HTMLCanvasElement; ticks: Uint8Array }

/** The wall's pictures painted, by their title: once a page (the room is built again behind each battle's result,
 * and painting them there held a task some 178 ms on the RTX 3070 laptop, 2026-12-14). Only read: the board copies
 * the ticks' codes and draws the pictures into its own. */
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
  paintBoardSlide(title, { items: [...t.slide.items, t.line], controls: [] });
  const sheet = newBoardSlide();
  paintBoardSlide(sheet, loadingSlide());
  return { logo, title, sheet, ticks: tickCodes() };
}

/** The linear light an sRGB value (0 to 255) stands for, 0 to 255 (the ink layer is read as linear). */
const linear = (c: number) => { const v = c / 255; return Math.round(255 * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); };

/** The ticks' ink layer: each tick painted in felt (boardArt.ts, a stroke each), its ink in the second channel and each
 * inked pixel's order along its tick in the fourth (1 + order x 254; 0: none); the first channel clear. */
function tickCodes(): Uint8Array {
  const W = SLIDE_SIZE.w, H = SLIDE_SIZE.h, c = newBoardSlide();
  paintBoardSlide(c, { items: TICKS.map((pts, k) => ({ kind: 'stroke' as const, key: `loading tick ${k}`, pts: pts.map(([x, y]) => [uOfMm(x), vOfMm(y)] as const), ink: 'black' as const })), controls: [] });
  const codes = new Uint8Array(W * H * 4).fill(255);
  for (let k = 3; k < codes.length; k += 4) codes[k] = 0;
  const g = c.getContext('2d', { willReadFrequently: true })!, mmU = uOfMm(1) - uOfMm(0), mmV = vOfMm(1) - vOfMm(0);
  // (Only round each tick: the rest is clear film.)
  TICKS.forEach((pts, k) => {
    const pad = 4, xs = pts.map(p => uOfMm(p[0]) * W), ys = pts.map(p => vOfMm(p[1]) * H);
    const x0 = Math.max(0, Math.floor(Math.min(...xs) - pad * mmU * W)), y0 = Math.max(0, Math.floor(Math.min(...ys) - pad * mmV * H));
    const x1 = Math.min(W, Math.ceil(Math.max(...xs) + pad * mmU * W)), y1 = Math.min(H, Math.ceil(Math.max(...ys) + pad * mmV * H));
    const ink = g.getImageData(x0, y0, x1 - x0, y1 - y0).data;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const gv = ink[((y - y0) * (x1 - x0) + (x - x0)) * 4 + 1]!;
      if (gv > 252) continue;
      const at = (y * W + x) * 4, along = shareAlongTick(k, ((x + 0.5) / W - uOfMm(0)) / mmU, ((y + 0.5) / H - vOfMm(0)) / mmV);
      codes[at + 1] = linear(gv); codes[at + 3] = 1 + Math.round(254 * tickOrderOf(k, along));
    }
  });
  return codes;
}
