/**
 * The studio's logo for the loading splash (a video game; the owner's pick of 2026-12-09, fez B of the silhouette
 * sheet): a fez and FEZ GAMES, drawn white on black as one picture the room's lamp casts as a shadow (titleShadow.ts).
 *
 * One continuous silhouette, no light details inside it (the owner: "the silhouette must be continuous"): a conical
 * fez (its top 74 % of its foot) with gently rounded top corners and a small button on the top's middle, its tassel
 * springing from the top's right corner and flaring out along the side as a wedge to past the body's middle, its wide
 * end fringed. The fez as tall as the lettering beside it (a touch taller), its foot on the GAMES baseline; the
 * lettering in the title's stencil, whose gaps are the face's own.
 *
 * @module
 */

/** How the title's picture prints: text `s` filling `widthPx` with its middle at (x, y), letter spacing `track`; the
 * size that fills that width; the face for a character at a size. */
export interface Letters {
  fill(g: CanvasRenderingContext2D, s: string, x: number, y: number, widthPx: number, track: number): void;
  sizeOf(g: CanvasRenderingContext2D, s: string, widthPx: number, track: number): number;
  fontOf(ch: string, sizePx: number): string;
}

/** The logo's layout, shares of the picture: the lettering's left and right, its two lines' middles, FEZ's width (a
 * share of the lettering's), the two lines' spacing; the fez's middle, its height over the lettering's block, its
 * foot's width over its height (the table's view squeezes the picture's height a sixth: drawn that much narrower so it
 * stands as fez B does), its top's share of its foot, its corners' rounding and the button's size (shares of its height). */
const LOGO = { left: 0.38, right: 0.96, fezY: 0.3, gamesY: 0.7, fezW: 0.56, track: [0.06, 0.08], cx: 0.17, tall: 1.12, foot: 0.92, top: 0.74, round: 0.045, button: 0.04 } as const;

/** The tassel: where its wedge ends (a share of the fez's height from its top), how far past the side it flares, its
 * fringe's points and their depth (shares of the height). */
const TASSEL = { end: 0.62, flare: 0.24, points: 5, depth: 0.055 } as const;

/** The logo drawn white into `g` (`w` x `h`, black round it), its lettering printed by `letters`. */
export function drawFezLogo(g: CanvasRenderingContext2D, w: number, h: number, letters: Letters): void {
  g.fillStyle = '#fff';
  const left = w * LOGO.left, right = w * LOGO.right, mid = (left + right) / 2, fezW = (right - left) * LOGO.fezW;
  letters.fill(g, 'FEZ', mid, h * LOGO.fezY, fezW, LOGO.track[0]);
  letters.fill(g, 'GAMES', mid, h * LOGO.gamesY, right - left, LOGO.track[1]);
  // (The lettering's block measured: the fez stands as tall, its foot on the GAMES baseline.)
  g.font = letters.fontOf('F', letters.sizeOf(g, 'FEZ', fezW, LOGO.track[0]));
  const blockTop = h * LOGO.fezY - g.measureText('F').actualBoundingBoxAscent / 2;
  g.font = letters.fontOf('G', letters.sizeOf(g, 'GAMES', right - left, LOGO.track[1]));
  const base = h * LOGO.gamesY + g.measureText('G').actualBoundingBoxDescent;
  drawFez(g, w * LOGO.cx, base, (base - blockTop) * LOGO.tall);
}

/** The fez, its foot's middle at (`cx`, `base`), `H` tall: body, button and tassel, one shape. */
function drawFez(g: CanvasRenderingContext2D, cx: number, base: number, H: number): void {
  const wb = H * LOGO.foot, wt = wb * LOGO.top, r = H * LOGO.round, top = base - H;
  g.beginPath(); g.moveTo(cx - wt / 2, top + r); g.lineTo(cx + wt / 2, top + r); g.lineTo(cx + wb / 2, base); g.lineTo(cx - wb / 2, base); g.closePath(); g.fill();
  g.beginPath(); g.roundRect(cx - wt / 2, top, wt, 2 * r + 2, r); g.fill();
  // (The foot a shallow curve.)
  g.beginPath(); g.ellipse(cx, base + H * 0.0025, wb / 2, H * 0.0325, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(cx, top - H * 0.03, H * LOGO.button, H * LOGO.button, 0, 0, Math.PI * 2); g.fill();
  drawTassel(g, (y: number) => cx + wt / 2 + ((wb - wt) / 2) * ((y - top) / H), cx + wt * 0.2, top, H);
}

/** The tassel: from the top's right corner along the side (`side(y)`, the body's right edge at height y) out to a wide,
 * fringed end; `from` where it leaves the top, `top` the fez's top, `H` its height. */
function drawTassel(g: CanvasRenderingContext2D, side: (y: number) => number, from: number, top: number, H: number): void {
  const e = top + H * TASSEL.end, s1 = side(e), xa = s1 + H * TASSEL.flare, xb = s1 - H * 0.02;
  g.beginPath();
  g.moveTo(from, top + H * 0.01); g.lineTo(side(top + H * 0.02) + H * 0.02, top); g.lineTo(xa, e - H * 0.03);
  for (let i = 1; i <= TASSEL.points; i++) g.lineTo(xa + ((xb - xa) * i) / TASSEL.points, e + (i % 2 === 0 ? H * TASSEL.depth : 0));
  g.lineTo(xb, e - H * 0.02); g.lineTo(s1 - H * 0.04, e - H * 0.06);
  g.closePath(); g.fill();
}
