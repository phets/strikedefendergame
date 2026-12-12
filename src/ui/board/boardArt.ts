/**
 * The whiteboard's acetate painted (in the strike video game; a draft behind `?panels=whiteboard`): a laid-out slide
 * (boardLayout.ts) drawn in the slides' own hand, felt tip on clear film: the mission names' bold felt-tip writing
 * (src/ui/table/missionSlide.ts), every stroke's ink thinned and thickened as a felt tip lays it
 * (src/ui/table/feltStroke.ts), the sheet's body and its cut edge. The picture is the light the sheet lets through
 * (white clear, the inks' colours where they hold the rest back), multiplied over the board's light by whiteboard.ts.
 *
 * Each mark (a word, a rule, a tick, a figure) is painted once into a small canvas of its own, its felt laid there, and
 * kept by what it is: a slide redrawn (a tick dragged, a figure changed, a setting rung) only lays the kept marks
 * again, so a drag's redraw costs a few image draws, not the felt's passes over the whole sheet.
 *
 * @module
 */
import { feltOn } from '../table/feltStroke';
import { canvasOf, seeded } from '../table/slideArt';
import { GEL } from '../../render/marks/projector';
import { ASPECT, scaleU, type Box, type Ink, type Item, type Slide } from './boardLayout';

/** The slide's texels high (and ASPECT times as many across). */
const SLIDE_H = 1536;
const SLIDE_W = Math.round(SLIDE_H * ASPECT);

/** The handwriting's face (the mission slide's: Windows' own felt-tip hand), and its fallbacks. */
const HAND = '"Ink Free", "Segoe Print", "Comic Sans MS", cursive';

/** The felt tips' light let through (RGB 0-255): STABILO OHPen black; the red and ours the battle's friendly blue
 * (src/render/marks/projector.ts GEL.ours's hue) laid dense: the projector's own let-through read salmon and sky blue on
 * the white board once the picture's tone map had it. */
const PEN: Readonly<Record<Ink, readonly [number, number, number]>> = { black: [3, 3, 4], red: [44, 2, 1], blue: [Math.round(GEL.ours[0] * 60), Math.round(GEL.ours[1] * 60), Math.round(GEL.ours[2] * 105)] };

/** The sheet's body's light let through, its cut edge's dark line and the bent light's bright one beside it (of 255). */
const SHEET = { body: 243, dark: 150, bright: 255, inset: 0.022 } as const;

/** A mark painted: its picture (the felt laid, held in white: multiplied on) and where its origin lies in it, px. */
interface Painted { c: HTMLCanvasElement; ox: number; oy: number }

/** The marks painted, by what they are (a page's worth: the three panels' words, the figures a drag passes). */
const kept = new Map<string, Painted>();

/** A 2D context that reads back (the felt's passes read the pixels). */
const ctxOf = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!;

/** `src`, its felt laid on the CPU, copied into a canvas the page can draw from on the GPU (a read-back canvas drawn
 * into the slide each redraw was read from the CPU each time). */
function onGpu(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = canvasOf(src.width, src.height);
  c.getContext('2d')!.drawImage(src, 0, 0);
  return c;
}

/** The writing's font at `px`. */
const fontAt = (px: number) => `bold ${Math.round(px)}px ${HAND}`;

/** The largest writing the felt is laid on at its own size, px: larger writing (WON, GO ON) is painted at this size
 * and its picture scaled up, so no word's felt takes more than a few ms (WON's own took some 40 ms, a frame dropped
 * when it was painted ahead in play). */
const FELT_MOST_PX = 84;

/** Text `text` at `px` in `ink` painted (its origin the middle line's left end), as the mission slide writes: filled,
 * then gone over once more (bold felt tip), the felt laid. */
function paintText(text: string, px: number, ink: Ink): Painted & { w: number } {
  const key = `t ${text} ${px} ${ink}`, had = kept.get(key) as (Painted & { w: number }) | undefined;
  if (had) return had;
  const k = Math.min(1, FELT_MOST_PX / px), at = px * k, probe = ctxOf(canvasOf(4, 4));
  probe.font = fontAt(at);
  const w = Math.ceil(probe.measureText(text).width), pad = Math.ceil(at * 0.3), c = canvasOf(w + pad * 2, Math.ceil(at * 1.7)), g = ctxOf(c);
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.font = fontAt(at); g.textBaseline = 'middle'; g.textAlign = 'left'; g.lineJoin = 'round';
  g.fillStyle = g.strokeStyle = `rgb(${PEN[ink].join(',')})`; g.lineWidth = at * 0.05;
  g.fillText(text, pad, c.height / 2); g.strokeText(text, pad, c.height / 2);
  feltOn(c, 'white', Math.max(4, at * 0.11));
  // (Scaled up to the writing's size where it was painted smaller.)
  const big = k < 1 ? canvasOf(Math.round(c.width / k), Math.round(c.height / k)) : null;
  if (big) { const bg = big.getContext('2d')!; bg.imageSmoothingQuality = 'high'; bg.drawImage(c, 0, 0, big.width, big.height); }
  const made = { c: big ?? onGpu(c), ox: pad / k, oy: (big ?? c).height / 2, w: w / k };
  kept.set(key, made);
  return made;
}

/** Figures `text` at `px` in `ink` (a scale's figure, the live numbers: they change as a tick is dragged and four times
 * a second): laid from each character's own kept felt picture, so a new figure costs no felt pass, only image draws.
 * Kept by the text too (the slide's redraws lay the same figure again). */
function paintFigures(text: string, px: number, ink: Ink): Painted & { w: number } {
  const key = `f ${text} ${px} ${ink}`, had = kept.get(key) as (Painted & { w: number }) | undefined;
  if (had) return had;
  const probe = ctxOf(canvasOf(4, 4));
  probe.font = fontAt(px);
  const glyphs = [...text].map(ch => ({ ch, adv: probe.measureText(ch).width, p: ch === ' ' ? null : paintText(ch, px, ink) }));
  const w = Math.ceil(glyphs.reduce((a, q) => a + q.adv, 0)), pad = Math.ceil(px * 0.3), c = canvasOf(w + pad * 2, Math.ceil(px * 1.7)), g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'multiply';
  let x = pad;
  for (const q of glyphs) { if (q.p) g.drawImage(q.p.c, Math.round(x - q.p.ox), Math.round(c.height / 2 - q.p.oy)); x += q.adv; }
  const made = { c, ox: pad, oy: c.height / 2, w };
  // (Kept a page at most a few hundred: the live numbers' every reading would grow it without end.)
  if (kept.size > 600) for (const k of kept.keys()) if (k.startsWith('f ')) { kept.delete(k); break; }
  kept.set(key, made);
  return made;
}

/** A ruled line `len` px long, `tip` px wide, in `ink`, along x (origin its left end's middle): a ruler's straight line,
 * its pressure swelling slowly along it (`seed`). */
function paintRuled(len: number, tip: number, ink: Ink, seed: number): Painted {
  const key = `r ${Math.round(len)} ${tip} ${ink} ${seed}`, had = kept.get(key);
  if (had) return had;
  const pad = Math.ceil(tip * 1.5), c = canvasOf(Math.ceil(len) + pad * 2, Math.ceil(tip) + pad * 2), g = ctxOf(c), rnd = seeded(seed);
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'multiply'; g.lineCap = 'round';
  // (Short overlapping pieces, each its own pressure: the pen's swell along the ruler.)
  const n = Math.max(2, Math.round(len / (tip * 6))), y = c.height / 2;
  for (let k = 0; k < n; k++) {
    const a = 0.82 + 0.18 * Math.sin(k * 0.7 + rnd() * 2) * rnd();
    g.strokeStyle = `rgba(${PEN[ink].join(',')},${a.toFixed(3)})`; g.lineWidth = tip * (0.94 + rnd() * 0.1);
    g.beginPath(); g.moveTo(pad + (k / n) * len, y); g.lineTo(pad + ((k + 1) / n) * len, y); g.stroke();
  }
  feltOn(c, 'white', tip);
  const made = { c: onGpu(c), ox: pad, oy: y };
  kept.set(key, made);
  return made;
}

/** A free stroke shape painted by `draw` into a box `w` x `h` px (origin its middle), in `ink`, a `tip` px felt tip,
 * kept by `key`. */
function paintShape(key: string, w: number, h: number, tip: number, ink: Ink, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): Painted {
  const had = kept.get(key);
  if (had) return had;
  const pad = Math.ceil(tip * 2), c = canvasOf(Math.ceil(w) + pad * 2, Math.ceil(h) + pad * 2), g = ctxOf(c);
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.save(); g.translate(pad, pad);
  g.fillStyle = g.strokeStyle = `rgb(${PEN[ink].join(',')})`; g.lineWidth = tip; g.lineCap = 'round'; g.lineJoin = 'round';
  draw(g, w, h);
  g.restore();
  feltOn(c, 'white', tip);
  const made = { c: onGpu(c), ox: pad + w / 2, oy: pad + h / 2 };
  kept.set(key, made);
  return made;
}

/** A star's outline round (x, y), outer radius `r`. */
function starPath(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.beginPath();
  for (let a = 0; a < 10; a++) { const rr = a % 2 ? r * 0.42 : r, t = -Math.PI / 2 + (a * Math.PI) / 5; g.lineTo(x + Math.cos(t) * rr, y + Math.sin(t) * rr); }
  g.closePath();
}

/** The slide painted: its picture, and each word's written box (u, v) by its id (where a press lands). */
interface PaintedSlide { canvas: HTMLCanvasElement; boxes: Map<string, Box> }

/** A fresh slide's canvas: clear, the sheet's body over it a little inside the board, its cut edge drawn. */
export function newBoardSlide(): HTMLCanvasElement {
  const c = canvasOf(SLIDE_W, SLIDE_H), g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, SLIDE_W, SLIDE_H);
  return c;
}

/** The sheet's body and cut edge on `g` (`seed`: its fingerprint's place). */
function sheetOn(g: CanvasRenderingContext2D, seed: number): void {
  const x = SLIDE_W * SHEET.inset / ASPECT, y = SLIDE_H * SHEET.inset, w = SLIDE_W - 2 * x, h = SLIDE_H - 2 * y, rnd = seeded(seed);
  g.fillStyle = `rgb(${SHEET.body},${SHEET.body},${SHEET.body})`; g.fillRect(x, y, w, h);
  g.lineWidth = 2.5; g.strokeStyle = `rgb(${SHEET.bright},${SHEET.bright},${SHEET.bright})`; g.strokeRect(x - 2.5, y - 2.5, w + 5, h + 5);
  g.lineWidth = 3; g.strokeStyle = `rgb(${SHEET.dark},${SHEET.dark},${SHEET.dark})`; g.strokeRect(x, y, w, h);
  // (A faint fingerprint near a corner, as the case's slides carry.)
  const fx = x + w * (0.8 + rnd() * 0.1), fy = y + h * (0.78 + rnd() * 0.12);
  g.save(); g.globalCompositeOperation = 'multiply'; g.lineWidth = 2; g.strokeStyle = 'rgba(150,150,150,0.16)';
  for (let k = 0; k < 9; k++) { g.beginPath(); g.ellipse(fx, fy, 14 + k * 6, 20 + k * 8, 0.6, 0, Math.PI * 2); g.stroke(); }
  g.restore();
}

/** Item `it` (the `k`th of its slide) laid onto `g` (multiplied; none: its marks only painted and kept, the warming),
 * each word's written box put in `boxes`. */
function drawItem(g: CanvasRenderingContext2D | null, it: Item, k: number, boxes: Map<string, Box>): void {
  const H = SLIDE_H, W = SLIDE_W, tip = H * 0.0062;
  const lay = (p: Painted, x: number, y: number) => g?.drawImage(p.c, Math.round(x - p.ox), Math.round(y - p.oy));
  if (it.kind === 'text' || it.kind === 'word') {
    const px = it.size * H, t = it.kind === 'text' && it.isFigure ? paintFigures(it.text, px, it.ink) : paintText(it.text, px, it.ink), x = it.u * W - (it.align === 'center' ? t.w / 2 : it.align === 'right' ? t.w : 0), y = it.v * H;
    lay(t, x, y);
    if (it.kind === 'word') {
      boxes.set(it.id, { u0: x / W, v0: (y - px * 0.55) / H, u1: (x + t.w) / W, v1: (y + px * 0.55) / H });
      // (On: the word ringed, a loose felt-tip loop round it, its start running past its end.)
      if (it.ring) {
        const rw = t.w + px * 0.9, rh = px * 1.35;
        lay(paintShape(`ring ${Math.round(rw)} ${Math.round(rh)}`, rw, rh, tip * 0.9, 'black', (q, w, h) => {
          q.beginPath(); q.ellipse(w / 2, h / 2, w / 2, h / 2, -0.03, 0.4, Math.PI * 2 + 0.75); q.stroke();
        }), x + t.w / 2, y + px * 0.03);
      }
    }
  } else if (it.kind === 'rule') {
    const x0 = it.u0 * W, y0 = it.v0 * H, x1 = it.u1 * W, y1 = it.v1 * H, len = Math.hypot(x1 - x0, y1 - y0), p = paintRuled(len, tip * 0.75, it.ink, k + 3);
    if (g) { g.save(); g.translate(x0, y0); g.rotate(Math.atan2(y1 - y0, x1 - x0)); g.drawImage(p.c, -p.ox, -p.oy); g.restore(); }
  } else if (it.kind === 'scale') {
    const x0 = it.u0 * W, x1 = it.u1 * W, y = it.v * H, line = paintRuled(x1 - x0, tip, 'black', 11);
    lay(line, x0, y);
    // (Its graduations: a short mark under the line at each value marked, the ends longer.)
    for (const m of it.marks) {
      const isEnd = m === it.min || m === it.max, mh = H * (isEnd ? 0.034 : 0.02);
      lay(paintShape(`grad ${Math.round(mh)}`, 2, mh, tip * 0.6, 'black', (q, w, h) => { q.beginPath(); q.moveTo(w / 2, 0); q.lineTo(w / 2, h); q.stroke(); }), scaleU(it, m) * W, y + mh / 2);
    }
    // (The tick: ours, in blue, a bold stroke across the line with a little head, as a hand marks a value.)
    const th = H * 0.07;
    lay(paintShape(`tick ${Math.round(th)}`, th * 0.36, th, tip * 1.35, 'blue', (q, w, h) => {
      q.beginPath(); q.moveTo(w / 2, h * 0.08); q.lineTo(w / 2, h); q.stroke();
      q.beginPath(); q.moveTo(w * 0.05, h * 0.02); q.lineTo(w / 2, h * 0.3); q.lineTo(w * 0.95, h * 0.02); q.stroke();
    }), scaleU(it, it.value) * W, y - th * 0.3);
    const fig = paintFigures(it.figure, H * 0.05, 'black');
    lay(fig, x1 + H * 0.045, y);
  } else if (it.kind === 'star') {
    const r = (it.size * H) / 2;
    lay(paintShape(`star ${Math.round(r)} ${it.isFilled}`, r * 2, r * 2, tip * 0.8, it.ink, (q, w, h) => {
      starPath(q, w / 2, h / 2 + r * 0.08, r); q.stroke();
      if (it.isFilled) { starPath(q, w / 2, h / 2 + r * 0.08, r * 0.92); q.fill(); }
    }), it.u * W, it.v * H);
  } else {
    const s = it.size * H;
    lay(paintShape(`${it.kind} ${Math.round(s)}`, s, s, tip * 1.3, it.ink, (q, w, h) => {
      q.beginPath();
      if (it.kind === 'tick') { q.moveTo(w * 0.05, h * 0.55); q.lineTo(w * 0.38, h * 0.92); q.lineTo(w * 0.98, h * 0.05); }
      else { q.moveTo(w * 0.08, h * 0.08); q.lineTo(w * 0.92, h * 0.92); q.moveTo(w * 0.9, h * 0.1); q.lineTo(w * 0.1, h * 0.94); }
      q.stroke();
    }), it.u * W, it.v * H);
  }
}

/** `slide` painted onto `canvas` (laid afresh: the sheet, then every mark multiplied on); the words' boxes returned. */
export function paintBoardSlide(canvas: HTMLCanvasElement, slide: Slide, seed = 41): PaintedSlide {
  const g = canvas.getContext('2d')!, boxes = new Map<string, Box>();
  g.save();
  g.globalCompositeOperation = 'source-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, SLIDE_W, SLIDE_H);
  sheetOn(g, seed);
  g.globalCompositeOperation = 'multiply';
  slide.items.forEach((it, k) => drawItem(g, it, k, boxes));
  g.restore();
  return { canvas, boxes };
}

/** The marks of `slides` painted and kept ahead, one item a step (`steps`: each a few ms of the main thread), so a
 * panel's first showing lays kept marks only: the felt's passes over the graphics panel's words took a 230 ms frame. */
export function warmSteps(slides: readonly Slide[]): (() => void)[] {
  const scratch = new Map<string, Box>();
  return slides.flatMap(s => s.items.map((it, k) => () => drawItem(null, it, k, scratch)));
}
