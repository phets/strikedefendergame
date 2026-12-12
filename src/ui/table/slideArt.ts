/**
 * The acetate slides' painting (a video game's opening; the owner, 2026-12-11): the FEZ GAMES logo and the year,
 * drawn on bare acetate with STABILO OHPen felt tips through a lettering stencil, and the case's POINT ALPHA sprayed
 * through the same stencil's face (Saira Stencil One, OFL: src/ui/fonts/saira-stencil.woff2).
 *
 * The ink, as the owner asked of round 2: stencil-traced lines are straight (no wobble); the hand shows in the
 * pressure (a line a little darker and lighter along its length), round darker rest spots where the pen paused (at
 * the stencil's corners), an occasional hiccup along a line, small smears from little hairs on the felt tip; the
 * fill is quick parallel strokes, darker where they overlap. Fez red, letters black. Every stroke's ink is a felt
 * tip's (feltStroke.ts, the battle's marks' grain): streaky along it, slightly broken, heavier at its rims.
 *
 * Every picture is written into the projector's slide (projector.ts: its channels there); the sheet's own body
 * darkens the light a touch, its edge a thin dark line with the bent light's bright one beside it.
 *
 * @module
 */
import { fillOrderOf } from './openingTimeline';
import { SLIDE_PX } from './projector';
import { drawFezLogo, type Letters } from './fezLogo';
import { feltOn } from './feltStroke';

/** The stencil's face (the whole Saira Stencil One, figures too: POINT ALPHA and 1985 in one face). */
const STENCIL_FACE = 'saira-stencil';

/** The slide's stored light: a byte is that much light let through over 1.15 (projector.ts reads ×1.15), so the
 * sheet's bent-light rim can be brighter than the bare light. Clear (no sheet), the sheet's body, its rim's bright
 * and dark lines. */
const PASS = { clear: 222, body: 209, bright: 246, dark: 128 } as const;

/** The felt tips' light let through (RGB 0-255, over the clear's 222): STABILO OHPen red, black. */
const PEN = { red: [124, 2, 2], black: [3, 3, 4] } as const;

/** A seeded random draw (the same slide every page). */
export function seeded(seed: number): () => number {
  let s = seed % 2147483647; if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** A canvas `w` x `h`. */
export const canvasOf = (w: number, h: number): HTMLCanvasElement => Object.assign(document.createElement('canvas'), { width: w, height: h });
const ctxOf = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!;

/** The stencil face for any character, at `sizePx`. */
const fontOf = (_ch: string, sizePx: number) => `${sizePx}px "${STENCIL_FACE}"`;
/** `s`'s width at `sizePx` with letter spacing `track`, px. */
function widthOf(g: CanvasRenderingContext2D, s: string, sizePx: number, track: number): number {
  g.font = fontOf('', sizePx);
  let w = 0;
  for (const ch of s) w += g.measureText(ch).width;
  return w + track * sizePx * (s.length - 1);
}
/** Text `s` filling `widthPx`, its middle at (x, y), spaced `track`; each character's left and right edge returned. */
function fillText(g: CanvasRenderingContext2D, s: string, x: number, y: number, widthPx: number, track: number): [number, number][] {
  const size = (widthPx / widthOf(g, s, 100, track)) * 100, spans: [number, number][] = [];
  let at = x - widthPx / 2;
  g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = fontOf('', size);
  for (const ch of s) { const cw = g.measureText(ch).width; g.fillText(ch, at, y); spans.push([at, at + cw]); at += cw + track * size; }
  return spans;
}
/** The stencil's printing (fezLogo.ts's lettering). */
const STENCIL: Letters = { fill: (g, s, x, y, w, t) => { fillText(g, s, x, y, w, t); }, fontOf, sizeOf: (g, s, w, t) => (w / widthOf(g, s, 100, t)) * 100 };

/** The slide being painted: the light let through by its ink (RGB, the logo's in colour), its second ink (G: the year's
 * fill, the hover's bolder border) and third (B: a won star's fill), and its codes (A: projector.ts). */
export interface SlidePaint { ink: HTMLCanvasElement; second: HTMLCanvasElement; third: HTMLCanvasElement; code: Uint8Array }

/** A fresh slide: clear everywhere, no codes. */
export function newSlide(): SlidePaint {
  const make = () => { const c = canvasOf(SLIDE_PX, SLIDE_PX), g = ctxOf(c); g.fillStyle = `rgb(${PASS.clear},${PASS.clear},${PASS.clear})`; g.fillRect(0, 0, SLIDE_PX, SLIDE_PX); return c; };
  return { ink: make(), second: make(), third: make(), code: new Uint8Array(SLIDE_PX * SLIDE_PX) };
}

/** The slide's bytes for the projector (RGBA, SLIDE_PX square): the logo's in colour; else R its ink, G its second, B
 * its third, A its codes. */
export function slideBytes(s: SlidePaint, colour: boolean): Uint8Array {
  const n = SLIDE_PX * SLIDE_PX, data = new Uint8Array(n * 4), a = ctxOf(s.ink).getImageData(0, 0, SLIDE_PX, SLIDE_PX).data;
  const b = colour ? null : ctxOf(s.second).getImageData(0, 0, SLIDE_PX, SLIDE_PX).data, c = colour ? null : ctxOf(s.third).getImageData(0, 0, SLIDE_PX, SLIDE_PX).data;
  for (let i = 0; i < n; i++) {
    const k = i * 4;
    data[k] = a[k]!; data[k + 1] = b ? b[k]! : a[k + 1]!; data[k + 2] = c ? c[k]! : a[k + 2]!; data[k + 3] = s.code[i]!;
  }
  return data;
}

/** The sheet's body over (x, y, w, h) px of every layer: the film darkening the light a touch, its edge a thin dark
 * line with the bent light's bright one just outside, a faint fingerprint near a corner. */
export function sheetBody(s: SlidePaint, x: number, y: number, w: number, h: number, seed: number): void {
  const rnd = seeded(seed);
  for (const c of [s.ink, s.second, s.third]) {
    const g = ctxOf(c);
    g.fillStyle = `rgb(${PASS.body},${PASS.body},${PASS.body})`; g.fillRect(x, y, w, h);
    g.lineWidth = 2.5; g.strokeStyle = `rgb(${PASS.bright},${PASS.bright},${PASS.bright})`; g.strokeRect(x - 2.5, y - 2.5, w + 5, h + 5);
    g.lineWidth = 3; g.strokeStyle = `rgb(${PASS.dark},${PASS.dark},${PASS.dark})`; g.strokeRect(x, y, w, h);
  }
  const g = ctxOf(s.ink), fx = x + w * (0.72 + rnd() * 0.12), fy = y + h * (0.12 + rnd() * 0.12);
  g.save(); g.globalCompositeOperation = 'multiply'; g.lineWidth = 2; g.strokeStyle = 'rgba(150,150,150,0.2)';
  for (let k = 0; k < 10; k++) { g.beginPath(); g.ellipse(fx, fy, 16 + k * 7, 24 + k * 9, 0.5, 0, Math.PI * 2); g.stroke(); }
  g.restore();
}

/** A smooth noise field `w` x `h` px, values `lo` to `hi` (white's alpha), varying over `cellPx`: the pen's pressure. */
function pressureField(w: number, h: number, cellPx: number, lo: number, hi: number, rnd: () => number): HTMLCanvasElement {
  const nx = Math.max(2, Math.ceil(w / cellPx) + 1), ny = Math.max(2, Math.ceil(h / cellPx) + 1), small = canvasOf(nx, ny), sg = ctxOf(small), img = sg.createImageData(nx, ny);
  for (let i = 0; i < nx * ny; i++) { img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255; img.data[i * 4 + 3] = Math.round(255 * (lo + (hi - lo) * rnd())); }
  sg.putImageData(img, 0, 0);
  const out = canvasOf(w, h), og = ctxOf(out);
  og.imageSmoothingEnabled = true; og.imageSmoothingQuality = 'high'; og.drawImage(small, 0, 0, w, h);
  return out;
}

/** Mask `m` (white where inked) grown by `r` px (drawn round a circle of offsets). */
function grown(m: HTMLCanvasElement, r: number): HTMLCanvasElement {
  const out = canvasOf(m.width, m.height), g = ctxOf(out), steps = Math.max(12, Math.ceil(r * 3));
  g.drawImage(m, 0, 0);
  for (let a = 0; a < steps; a++) g.drawImage(m, Math.cos((a / steps) * Math.PI * 2) * r, Math.sin((a / steps) * Math.PI * 2) * r);
  return out;
}

/** The mask's inverse (white where `m` is clear). */
function inverse(m: HTMLCanvasElement): HTMLCanvasElement {
  const out = canvasOf(m.width, m.height), g = ctxOf(out);
  g.fillStyle = '#fff'; g.fillRect(0, 0, m.width, m.height); g.globalCompositeOperation = 'destination-out'; g.drawImage(m, 0, 0);
  return out;
}

/** The felt tip's ink: an RGB light let through and how strongly it holds the rest back. */
interface Ink { rgb: readonly [number, number, number]; alpha: number }

/** The traced outline of mask `m` (white where the stencil is open) in ink `ink`, a felt tip `tip` px wide, onto `g`
 * (multiplied): a band straddling the stencil's edge, straight as the stencil is; its pressure varying along it; round
 * darker rest spots at the stencil's corners; a hiccup here and there; little hairs' smears off it. */
function tracedOutline(g: CanvasRenderingContext2D, m: HTMLCanvasElement, ink: Ink, tip: number, seed: number): void {
  const w = m.width, h = m.height, rnd = seeded(seed), r = tip / 2;
  // (The band: the mask grown by half the tip, less the mask shrunk by half: the shrunk mask is the grown inverse's
  // inverse.)
  const band = grown(m, r), bg = ctxOf(band);
  bg.globalCompositeOperation = 'destination-out'; bg.drawImage(inverse(grown(inverse(m), r)), 0, 0);
  // (Its colour, its alpha the pen's pressure along it.)
  bg.globalCompositeOperation = 'source-in'; bg.fillStyle = `rgb(${ink.rgb.join(',')})`; bg.fillRect(0, 0, w, h);
  bg.globalCompositeOperation = 'destination-in'; bg.drawImage(pressureField(w, h, tip * 9, ink.alpha * 0.74, ink.alpha, rnd), 0, 0);
  // (The mask read once: the corners, hiccups and hairs are found on its edge.)
  const md = ctxOf(m).getImageData(0, 0, w, h).data, at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : md[(Math.round(y) * w + Math.round(x)) * 4 + 3]! > 127 ? 1 : 0);
  /** The mask's share inside a disc of radius `rr` round (x, y), and its slope. */
  const coverAt = (x: number, y: number, rr: number) => {
    let n = 0, inside = 0, gx = 0, gy = 0;
    for (let a = 0; a < 16; a++) for (const f of [0.35, 0.7, 1]) {
      const dx = Math.cos((a / 16) * Math.PI * 2) * rr * f, dy = Math.sin((a / 16) * Math.PI * 2) * rr * f, v = at(x + dx, y + dy);
      n++; inside += v; gx += v * dx; gy += v * dy;
    }
    return { share: inside / n, gx, gy };
  };
  const dots = ctxOf(band);
  dots.globalCompositeOperation = 'source-over';
  // (Edge points found by chance: on the mask's edge, a pixel in and its neighbour out.)
  const edgeTries = Math.round((w * h) / 90), rest: [number, number][] = [];
  for (let k = 0; k < edgeTries; k++) {
    const x = rnd() * w, y = rnd() * h;
    if (at(x, y) !== 1 || (at(x + 1.5, y) === 1 && at(x - 1.5, y) === 1 && at(x, y + 1.5) === 1 && at(x, y - 1.5) === 1)) continue;
    const c = coverAt(x, y, tip * 1.6), corner = Math.abs(c.share - 0.5) > 0.17;
    // (A corner: the pen paused and the ink pooled, a round darker spot; a few, not every one.)
    if (corner && rnd() < 0.5 && !rest.some(([px, py]) => Math.hypot(px - x, py - y) < tip * 3)) {
      rest.push([x, y]);
      dots.fillStyle = `rgba(${ink.rgb.join(',')},${Math.min(1, ink.alpha * 1.15)})`;
      dots.beginPath(); dots.arc(x, y, r * (1.05 + rnd() * 0.3), 0, Math.PI * 2); dots.fill();
      continue;
    }
    if (corner) continue;
    const tx = -c.gy, ty = c.gx, tl = Math.hypot(tx, ty) || 1, ux = tx / tl, uy = ty / tl;
    const roll = rnd();
    if (roll < 0.035) {
      // (A hiccup: the tip caught, a short darker blot along the line.)
      dots.fillStyle = `rgba(${ink.rgb.join(',')},${Math.min(1, ink.alpha * 1.1)})`;
      dots.beginPath(); dots.ellipse(x, y, r * (1.4 + rnd()), r * 0.85, Math.atan2(uy, ux), 0, Math.PI * 2); dots.fill();
    } else if (roll < 0.06) {
      // (A skip: the tip lifted a hair, a short paler gap.)
      dots.save(); dots.globalCompositeOperation = 'destination-out'; dots.fillStyle = 'rgba(0,0,0,0.55)';
      dots.beginPath(); dots.ellipse(x, y, r * (0.8 + rnd() * 0.8), r * 1.3, Math.atan2(uy, ux), 0, Math.PI * 2); dots.fill(); dots.restore();
    } else if (roll < 0.09) {
      // (A hair on the tip: a thin faint smear running on beside the line.)
      const side = (rnd() < 0.5 ? -1 : 1) * r * (1.1 + rnd() * 0.6), len = tip * (3 + rnd() * 6), ox = x - uy * side, oy = y + ux * side;
      dots.strokeStyle = `rgba(${ink.rgb.join(',')},${ink.alpha * (0.25 + rnd() * 0.2)})`; dots.lineWidth = Math.max(1, tip * 0.12); dots.lineCap = 'round';
      dots.beginPath(); dots.moveTo(ox, oy); dots.lineTo(ox + ux * len, oy + uy * len); dots.stroke();
    }
  }
  feltOn(band, 'alpha', tip);
  g.save(); g.globalCompositeOperation = 'multiply'; g.drawImage(band, 0, 0); g.restore();
}

/** Mask `m` filled by hand in ink `ink` onto `g` (multiplied): quick straight strokes of a `tip` px felt tip at a
 * slant, each its own pressure, darker where two overlap (streaks); `share` of the strokes laid (left to right). */
function filledByHand(g: CanvasRenderingContext2D, m: HTMLCanvasElement, ink: Ink, tip: number, seed: number, share = 1): void {
  const w = m.width, h = m.height, rnd = seeded(seed), c = canvasOf(w, h), cg = ctxOf(c);
  cg.fillStyle = '#fff'; cg.fillRect(0, 0, w, h);
  // (Felt tip on acetate is nearly opaque: a dense coat, the strokes over it only its small unevenness.)
  if (share >= 1) { cg.fillStyle = `rgba(${ink.rgb.join(',')},${ink.alpha})`; cg.fillRect(0, 0, w, h); }
  cg.globalCompositeOperation = 'multiply'; cg.lineCap = 'round';
  // (The strokes at about 62 degrees, a felt tip's width apart give or take, straight.)
  const slant = h * 0.53, end = -slant + (w + slant) * share;
  for (let x = -slant; x < end; x += tip * (0.45 + rnd() * 0.3)) {
    const a = share >= 1 ? 0.05 + rnd() * 0.1 : ink.alpha * (0.28 + rnd() * 0.3), jitter = (rnd() - 0.5) * tip * 0.6;
    cg.strokeStyle = `rgba(${ink.rgb.join(',')},${a})`; cg.lineWidth = tip * (0.92 + rnd() * 0.2);
    cg.beginPath(); cg.moveTo(x + jitter, h + tip); cg.lineTo(x + slant + jitter, -tip); cg.stroke();
  }
  // (Only inside the stencil's opening: what passed the mask.)
  const cut = canvasOf(w, h), kg = ctxOf(cut);
  kg.drawImage(c, 0, 0); kg.globalCompositeOperation = 'destination-in'; kg.drawImage(m, 0, 0);
  // (The felt along the strokes' slant.)
  feltOn(cut, 'white', tip, Math.atan2(-(h + 2 * tip), slant));
  g.save(); g.globalCompositeOperation = 'multiply'; g.drawImage(cut, 0, 0); g.restore();
}

/** The logo's mask split at its first empty band of rows under the fez: the fez above, the letters below (white on
 * clear, `w` x `h`). */
function logoMasks(w: number, h: number): { fez: HTMLCanvasElement; words: HTMLCanvasElement } {
  const m = canvasOf(w, h), g = ctxOf(m);
  drawFezLogo(g, w, h, STENCIL);
  const d = g.getImageData(0, 0, w, h).data, rowHas = (y: number) => { for (let x = 0; x < w; x += 2) if (d[(y * w + x) * 4 + 3]! > 128) return true; return false; };
  let y = 0; while (y < h && !rowHas(y)) y++; while (y < h && rowHas(y)) y++;
  const part = (from: number, to: number) => { const c = canvasOf(w, h), cg = ctxOf(c); cg.drawImage(m, 0, 0); cg.globalCompositeOperation = 'destination-in'; cg.fillRect(0, from, w, to - from); return c; };
  return { fez: part(0, y), words: part(y, h) };
}

/** The sheet's place on the slide (px): a little inside the light's frame, square to it. */
export const SHEET_RECT = { x: SLIDE_PX * 0.05, y: SLIDE_PX * 0.05, w: SLIDE_PX * 0.9, h: SLIDE_PX * 0.9 } as const;

/** The logo's slide: the sheet, and the logo in its middle (`at`: its middle on the slide, u v; `size`: its width, a
 * share of the slide), traced and filled: the fez red, the letters black. */
export function paintLogoSlide(at: readonly [number, number] = [0.5, 0.5], size = 0.5): SlidePaint {
  const s = newSlide(), R = SHEET_RECT;
  sheetBody(s, R.x, R.y, R.w, R.h, 7);
  const lw = Math.round(SLIDE_PX * size), lh = Math.round(lw * 0.78), masks = logoMasks(lw, lh), tip = Math.max(7, lw / 70);
  const g = ctxOf(s.ink), x = Math.round(at[0] * SLIDE_PX - lw / 2), y = Math.round(at[1] * SLIDE_PX - lh / 2);
  const layer = canvasOf(lw, lh), lg = ctxOf(layer);
  lg.fillStyle = '#fff'; lg.fillRect(0, 0, lw, lh);
  filledByHand(lg, masks.fez, { rgb: PEN.red, alpha: 0.95 }, tip * 1.15, 3);
  tracedOutline(lg, masks.fez, { rgb: PEN.red, alpha: 1 }, tip * 0.75, 5);
  filledByHand(lg, masks.words, { rgb: PEN.black, alpha: 0.97 }, tip * 1.15, 9);
  tracedOutline(lg, masks.words, { rgb: PEN.black, alpha: 1 }, tip * 0.75, 11);
  g.save(); g.globalCompositeOperation = 'multiply'; g.drawImage(layer, x, y); g.restore();
  return s;
}

/** The year's slide: the sheet, and 1985 in the stencil's face, its middle at `at` (u v on the slide) and `width` wide
 * (a share of the slide), its outline traced in full (black, always shown); its fill (G) and each fill point's order
 * (A: the digits one after another, each from its top down). */
export function paintYearSlide(at: readonly [number, number], width: number, name?: SlideName): SlidePaint {
  const s = newSlide(), R = SHEET_RECT;
  sheetBody(s, R.x, R.y, R.w, R.h, 13);
  if (name) paintName(s, name);
  const yw = Math.round(SLIDE_PX * width), yh = Math.round(yw * 0.42), x0 = Math.round(at[0] * SLIDE_PX - yw / 2), y0 = Math.round(at[1] * SLIDE_PX - yh / 2);
  const m = canvasOf(yw, yh), mg = ctxOf(m);
  mg.fillStyle = '#fff';
  const spans = fillText(mg, '1985', yw / 2, yh / 2, yw * 0.96, 0.16);
  const tip = Math.max(6, yw / 60);
  // (The outline, on the ink: always shown.)
  const out = canvasOf(yw, yh), og = ctxOf(out);
  og.fillStyle = '#fff'; og.fillRect(0, 0, yw, yh);
  tracedOutline(og, m, { rgb: PEN.black, alpha: 0.9 }, tip * 0.8, 21);
  const g = ctxOf(s.ink);
  g.save(); g.globalCompositeOperation = 'multiply'; g.drawImage(out, x0, y0); g.restore();
  // (The fill, on the second ink: shown where the fill has reached.)
  const fill = canvasOf(yw, yh), fg = ctxOf(fill);
  fg.fillStyle = '#fff'; fg.fillRect(0, 0, yw, yh);
  filledByHand(fg, m, { rgb: PEN.black, alpha: 0.97 }, tip * 1.2, 23);
  const g2 = ctxOf(s.second);
  g2.save(); g2.globalCompositeOperation = 'multiply'; g2.drawImage(fill, x0, y0); g2.restore();
  // (Each point of the digits' openings and a felt tip round them: its order. Digit k by its own span across; down its
  // own height, top to foot.)
  const md = mg.getImageData(0, 0, yw, yh).data, near = ctxOf(grown(m, tip)).getImageData(0, 0, yw, yh).data;
  const tops = spans.map(() => [Infinity, -Infinity]);
  for (let y = 0; y < yh; y++) for (let x = 0; x < yw; x++) {
    if (md[(y * yw + x) * 4 + 3]! < 128) continue;
    const k = spans.findIndex(([a, b]) => x >= a - 1 && x <= b + 1);
    if (k >= 0) { tops[k]![0] = Math.min(tops[k]![0]!, y); tops[k]![1] = Math.max(tops[k]![1]!, y); }
  }
  for (let y = 0; y < yh; y++) for (let x = 0; x < yw; x++) {
    if (near[(y * yw + x) * 4 + 3]! < 40) continue;
    const k = Math.max(0, spans.findIndex(([, b]) => x <= b + tip)), [top, foot] = tops[k]!, sx = x0 + x, sy = y0 + y;
    if (sx < 0 || sy < 0 || sx >= SLIDE_PX || sy >= SLIDE_PX || !Number.isFinite(top!)) continue;
    s.code[sy * SLIDE_PX + sx] = 1 + Math.round(254 * fillOrderOf(k, (y - top!) / Math.max(1, foot! - top!)));
  }
  return s;
}

/** A name on the shut case's lid from a slide (the game's title on the year's, a chapter's on its own): its text, its middle (u v on the slide) and the width it may take (a share of
 * the slide). */
interface SlideName { text: string; at: readonly [number, number]; width: number }

/** A chapter's name slide (a map's switch, on the shut case): the sheet and the name as the year's slide writes the
 * game's title (paintName), nothing else. */
export function paintNameSlide(n: SlideName): SlidePaint {
  const s = newSlide(), R = SHEET_RECT;
  sheetBody(s, R.x, R.y, R.w, R.h, 17);
  paintName(s, n);
  return s;
}

/** The case's name `n` on slide `s` (the owner, 2026-12-12: projected like the 1985): the stencil's face, POINT ALPHA's
 * size on its width (a longer name narrowed to the width), traced and filled by hand in the year's black felt tip, all
 * on the first ink from the start (no codes: never traced or filled as the loading goes). */
function paintName(s: SlidePaint, n: SlideName): void {
  const nw = Math.round(SLIDE_PX * n.width), probe = ctxOf(canvasOf(8, 8));
  const size = Math.min(STENCIL.sizeOf(probe, 'POINT ALPHA', nw, NAME_TRACK), STENCIL.sizeOf(probe, n.text, nw, NAME_TRACK));
  const textW = Math.min(nw, widthOf(probe, n.text, size, NAME_TRACK)), nh = Math.round(size * 1.5);
  const m = canvasOf(nw, nh), mg = ctxOf(m);
  mg.fillStyle = '#fff';
  fillText(mg, n.text, nw / 2, nh / 2, textW, NAME_TRACK);
  const tip = Math.max(6, size / 16), x0 = Math.round(n.at[0] * SLIDE_PX - nw / 2), y0 = Math.round(n.at[1] * SLIDE_PX - nh / 2);
  const ink = canvasOf(nw, nh), ig = ctxOf(ink);
  ig.fillStyle = '#fff'; ig.fillRect(0, 0, nw, nh);
  filledByHand(ig, m, { rgb: PEN.black, alpha: 0.97 }, tip * 1.2, 27);
  tracedOutline(ig, m, { rgb: PEN.black, alpha: 0.9 }, tip * 0.8, 29);
  // (On the third ink, alone there (the sheet's body is the first's): the projector lays it only on the lid's top, so a
  // name crossing the lid's edge as its slide moves is cut there, not thrown on down to the table beside it.)
  const g = ctxOf(s.third);
  g.save(); g.fillStyle = '#fff'; g.fillRect(0, 0, SLIDE_PX, SLIDE_PX); g.globalCompositeOperation = 'multiply'; g.drawImage(ink, x0, y0); g.restore();
}
/** The name's letter spacing (a share of its size: the spray's). */
const NAME_TRACK = 0.07;

/** The stencil's face made ready (before any picture is painted: else the fallback face is drawn). */
export async function stencilFaceIn(url: string): Promise<void> {
  if ([...document.fonts].some(f => f.family.replace(/["']/g, '') === STENCIL_FACE && f.status === 'loaded')) return;
  document.fonts.add(await new FontFace(STENCIL_FACE, `url(${url})`).load());
  await document.fonts.load(`100px "${STENCIL_FACE}"`, 'POINT ALPHA FEZ GAMES 1985');
}
