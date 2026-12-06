/**
 * The upgrade tree's paintings (a video game's chapter table, treeStand.ts): a lens's face (its pictogram, the desk
 * lamp's glint on the glass, its badge), a tag (its path's chip, its name, its price large), the refit cap's legend and
 * its price, the shutter's metal. Drawn from the game's data with the table's kit (tableArt.ts); no text baked into an
 * image file.
 *
 * @module
 */
import { TYPEFACE, hasGlyph, INK, type Pen } from './tableArt';
import type { LensLook } from './treeLook';

/** The paths' colours (their chips). */
const PATH_INK = { a: INK.gold, b: '#7fb6e6' } as const;

/** A lens's face: its node's pictogram in the glass's ink, the lamp's glint at its top left, its badge (a tick, a
 * padlock). */
export function drawLens(p: Pen, sign: string, look: LensLook): void {
  const ink = look.glass === 'amber' ? INK.dark : look.glass === 'clear' ? '#f4fff6' : '#8a8b82', g = p.g, c = p.w / 2;
  g.clearRect(0, 0, p.w, p.h);
  p.glyph(hasGlyph(sign) ? sign : 'next', c, c, p.w * 0.58, ink, look.rim ? 8 : 0);
  // (The desk lamp caught on the glass: a soft crescent at the top left.)
  const glint = g.createRadialGradient(c * 0.62, c * 0.52, 2, c * 0.62, c * 0.52, c * 0.5);
  glint.addColorStop(0, 'rgba(255,248,225,0.75)'); glint.addColorStop(0.45, 'rgba(255,248,225,0.18)'); glint.addColorStop(1, 'rgba(255,248,225,0)');
  g.fillStyle = glint; g.beginPath(); g.ellipse(c * 0.66, c * 0.56, c * 0.42, c * 0.24, -0.7, 0, 7); g.fill();
  if (look.badge === 'tick') { g.fillStyle = INK.green; g.beginPath(); g.arc(p.w * 0.76, p.h * 0.76, p.w * 0.21, 0, 7); g.fill(); p.glyph('tick', p.w * 0.76, p.h * 0.76, p.w * 0.32, '#ffffff'); }
  if (look.badge === 'lock') p.glyph('lock', p.w * 0.76, p.h * 0.74, p.w * 0.36, INK.light);
}

/** A tag: its path's chip and the node's name on the first line, its price large on the second (green, red or grey)
 * with "+N" when it raises the fielding price; a tag with neither (owned, or on the path closed) has the first line
 * only. Returns the width it took (px) and its lines, to size its card to its content. */
export function drawLensTag(p: Pen, path: 'std' | 'a' | 'b', name: string, price: number, fielding: number, look: LensLook): { w: number; lines: 1 | 2 } {
  const isDim = look.shutter || look.badge === 'lock', pad = 16;
  p.ground(isDim ? '#a9a28c' : '#e6dcbf', 0.08, path === 'b' ? 3 : 7);
  let x = pad;
  if (path !== 'std') { p.rect(12, 12, 50, 50, PATH_INK[path], 7); p.text(path.toUpperCase(), 37, 39, 44, INK.dark, TYPEFACE.num, 'center'); x = 72; }
  const nameW = Math.min(p.w - x - pad, p.measure(name, 46, TYPEFACE.name));
  p.text(name, x, 40, 46, INK.dark, TYPEFACE.name, 'left', { most: p.w - x - pad });
  let w = x + nameW + pad;
  const ink = look.price === 'green' ? INK.green : look.price === 'red' ? INK.red : '#6d6a5e', second = !!look.price || (!!fielding && !look.shutter);
  let after = x;
  if (look.price) {
    p.glyph('currency', 38, 118, 54, ink);
    const priceW = Math.min(fielding ? 130 : 196, p.measure(`${price}`, 66, TYPEFACE.num));
    p.text(`${price}`, 72, 122, 66, ink, TYPEFACE.num, 'left', { most: fielding ? 130 : 196 });
    w = Math.max(w, 72 + priceW + pad); after = 72 + priceW + 22;
  }
  if (fielding && second) {
    const at = after;
    p.text(`+${fielding}`, at, 122, 44, INK.dark, TYPEFACE.num, 'left');
    w = Math.max(w, at + p.measure(`+${fielding}`, 44, TYPEFACE.num) + pad);
  }
  return { w: Math.min(p.w, Math.max(120, w)), lines: second ? 2 : 1 };
}

/** The refit cap's legend: the chosen path's chip, an arrow, the other's. */
export function drawRefit(p: Pen, from: 'a' | 'b', to: 'a' | 'b'): void {
  p.g.clearRect(0, 0, p.w, p.h);
  p.rect(10, 18, 42, 42, PATH_INK[from], 6); p.text(from.toUpperCase(), 31, 41, 34, INK.dark, TYPEFACE.num, 'center');
  p.rect(76, 18, 42, 42, PATH_INK[to], 6); p.text(to.toUpperCase(), 97, 41, 34, INK.dark, TYPEFACE.num, 'center');
  p.line(28, 92, 100, 92, INK.light, 8); p.line(84, 80, 100, 92, INK.light, 8); p.line(84, 104, 100, 92, INK.light, 8);
}

/** The refit's price tag: the currency and the figure, green when it can be paid, red when not. */
export function drawRefitPrice(p: Pen, price: number, canPay: boolean): void {
  const ink = canPay ? INK.green : INK.red;
  p.ground('#e6dcbf', 0.08, 2);
  p.glyph('currency', 36, p.h / 2, 48, ink);
  p.text(`${price}`, 66, p.h / 2 + 3, 58, ink, TYPEFACE.num, 'left', { most: p.w - 76 });
}

/** The shutter's metal face: brushed grey, two screws. */
export function drawShutter(p: Pen): void {
  p.ground('#6f7274', 0.18, 5);
  for (let y = 18; y < p.h; y += 22) p.line(10, y, p.w - 10, y, 'rgba(0,0,0,.22)', 3);
  for (const x of [p.w * 0.26, p.w * 0.74]) { p.g.fillStyle = '#2b2c2d'; p.g.beginPath(); p.g.arc(x, p.h / 2, 9, 0, 7); p.g.fill(); p.line(x - 6, p.h / 2 - 6, x + 6, p.h / 2 + 6, '#9a9c9e', 3); }
}

