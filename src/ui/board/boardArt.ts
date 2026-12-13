/**
 * The projection board's acetate painted (in the strike video game; a draft behind `?panels=whiteboard`): a laid-out
 * slide (boardLayout.ts) on clear film: its text typed in the slides' one face (boardLayout.ts SLIDE_FACE, the owner's
 * worn typewriter face), the rules, ticks, rings and stars in felt tip as the mission slide's borders are
 * (src/ui/table/missionSlide.ts, feltStroke.ts); the sheet's body and its cut edge. The picture is the light the sheet
 * lets through (white clear, the inks' colours where they hold the rest back), multiplied over the board's light by
 * whiteboard.ts.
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
import { ASPECT, FIGURE, SLIDE_FACE, scaleU, type Box, type Ink, type Item, type Slide } from './boardLayout';

/** The slide's texels high (and ASPECT times as many across). */
const SLIDE_H = 1536;
const SLIDE_W = Math.round(SLIDE_H * ASPECT);
/** The slide's size, texels (a picture painted for the screen is this size). */
export const SLIDE_SIZE = { w: SLIDE_W, h: SLIDE_H } as const;


/** The felt tips' light let through (RGB 0-255): STABILO OHPen black; the red and ours the battle's friendly blue
 * (src/render/marks/projector.ts GEL.ours's hue) laid dense: the projector's own let-through read salmon and sky blue on
 * the white board once the picture's tone map had it. */
const PEN: Readonly<Record<Ink, readonly [number, number, number]>> = { black: [3, 3, 4], red: [44, 2, 1], blue: [Math.round(GEL.ours[0] * 60), Math.round(GEL.ours[1] * 60), Math.round(GEL.ours[2] * 105)] };

/** The sheet's body's light let through (clear film, the owner, 2026-12-13: "visible by a thin edge and a VERY VERY
 * VERY SLIGHT darkening": neutral, about 0.985 of the light), its cut edge's dark line and the bent light's bright one beside it (of 255), its edge's inset from the board's
 * (u, v), and its corners cut inside the projector pool's (whiteboard.ts LIGHT.cut: the pool is inside |2u-1| + |2v-1|
 * < 2 - 0.14 and a hair less for its soft edge; the sheet's corners within `corner` of that sum, so no part of the
 * sheet lies outside the light). */
const SHEET = { body: 251, dark: 120, bright: 255, insetU: 0.03, insetV: 0.045, corner: 1.76 } as const;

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

/** Whether the slides' face is in (a mark painted before it would be kept in the fallback face). */
let faceReady = false;

/** The slides' face (Special Elite, Apache 2.0) made ready from `url`, before any slide is painted. */
export async function slideFaceIn(url: string): Promise<void> {
  const name = SLIDE_FACE.family.split(',')[0]!.replace(/"/g, '').trim();
  if (![...document.fonts].some(f => f.family.replace(/["']/g, '') === name && f.status === 'loaded')) document.fonts.add(await new FontFace(name, `url(${url})`).load());
  await document.fonts.load(`100px "${name}"`, 'ABC 0123');
  faceReady = true;
}

/** Whether the slides' face is ready to paint with. */
export const isFaceReady = (): boolean => faceReady;

/** The slides' face at `px` (boardLayout.ts SLIDE_FACE: the one setting). */
const fontAt = (px: number) => `${SLIDE_FACE.weight} ${Math.round(px)}px ${SLIDE_FACE.family}`;

/** Text `text` at `px` in `ink` painted (its origin the middle line's left end): typed in the slides' face, its wear
 * the face's own; no felt pass (type on a slide is the face's, not a pen's). */
function paintText(typed: string, px: number, ink: Ink): Painted & { w: number } {
  // (Capitals only, as the owner's sample: a figure's unit too, "124 S".)
  const text = typed.toUpperCase(), key = `t ${text} ${px} ${ink}`, had = kept.get(key) as (Painted & { w: number }) | undefined;
  if (had) return had;
  const probe = ctxOf(canvasOf(4, 4));
  probe.font = fontAt(px);
  const w = Math.ceil(probe.measureText(text).width), pad = Math.ceil(px * 0.3), c = canvasOf(w + pad * 2, Math.ceil(px * 1.7)), g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.font = fontAt(px); g.textBaseline = 'middle'; g.textAlign = 'left'; g.lineJoin = 'round';
  g.fillStyle = g.strokeStyle = `rgb(${PEN[ink].join(',')})`;
  // (The signs the face has no glyph for (the sample's ↑ and →, ≤ and ≥) drawn by hand in its stem's weight, each in
  // a character's cell; the rest typed.)
  const chars = [...text], cell = g.measureText('0').width, y0 = c.height / 2;
  chars.forEach((ch, k) => {
    const x0 = pad + g.measureText(chars.slice(0, k).join('')).width;
    if (!DRAWN.has(ch)) { g.fillText(ch, x0, y0); return; }
    drawSign(g, ch, x0, y0, cell, px);
  });
  // (The sample's slashed zero, where the face's own is plain: a stroke across each zero's oval, foot left to head
  // right, inside it, the face's stem weight; a zero stays a zero, never an O.)
  if (SLIDE_FACE.slashedZero) {
    g.lineWidth = px * 0.075; g.lineCap = 'butt';
    chars.forEach((ch, k) => {
      if (ch !== '0') return;
      const x0 = pad + g.measureText(chars.slice(0, k).join('')).width, cw = cell, y = y0;
      g.beginPath(); g.moveTo(x0 + cw * 0.28, y + px * 0.27); g.lineTo(x0 + cw * 0.72, y - px * 0.27); g.stroke();
    });
  }
  const made = { c, ox: pad, oy: c.height / 2, w };
  kept.set(key, made);
  return made;
}

/** The signs the face lacks, drawn by hand (drawSign). */
const DRAWN = new Set(['↑', '→', '≤', '≥']);

/** Sign `ch` drawn by hand in a character's cell from (x0, middle line y), `cell` wide, at `px`: strokes of the face's
 * stem weight, slightly rough-ended as its type is. */
function drawSign(g: CanvasRenderingContext2D, ch: string, x0: number, y: number, cell: number, px: number): void {
  const w = px * 0.085, m = x0 + cell / 2, h = px * 0.32;
  g.save(); g.lineWidth = w; g.lineCap = 'square'; g.lineJoin = 'miter'; g.beginPath();
  if (ch === '↑') { g.moveTo(m, y + h); g.lineTo(m, y - h); g.moveTo(m - cell * 0.32, y - h + cell * 0.32); g.lineTo(m, y - h); g.lineTo(m + cell * 0.32, y - h + cell * 0.32); }
  else if (ch === '→') { g.moveTo(x0 + cell * 0.08, y); g.lineTo(x0 + cell * 0.92, y); g.moveTo(x0 + cell * 0.6, y - cell * 0.3); g.lineTo(x0 + cell * 0.92, y); g.lineTo(x0 + cell * 0.6, y + cell * 0.3); }
  else {
    // (≤ and ≥: the face's < or > and a bar under it.)
    const l = x0 + cell * 0.15, r = x0 + cell * 0.85, t = y - h * 0.85, b = y + h * 0.35, mid = (t + b) / 2;
    if (ch === '≤') { g.moveTo(r, t); g.lineTo(l, mid); g.lineTo(r, b); } else { g.moveTo(l, t); g.lineTo(r, mid); g.lineTo(l, b); }
    g.moveTo(l, y + h * 0.75); g.lineTo(r, y + h * 0.75);
  }
  g.stroke(); g.restore();
}

/** Figures `text` at `px` in `ink` (a scale's figure, the live numbers: they change as a tick is dragged and four times
 * a second): laid from each character's own kept felt picture, so a new figure costs no felt pass, only image draws.
 * Kept by the text too (the slide's redraws lay the same figure again). */
function paintFigures(typed: string, px: number, ink: Ink): Painted & { w: number } {
  const text = typed.toUpperCase(), key = `f ${text} ${px} ${ink}`, had = kept.get(key) as (Painted & { w: number }) | undefined;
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

/** The one felt tip's stroke, px on the slide (the owner, 2026-12-12: "All strokes on the map have the same width (the
 * stabilo felt tip pens)"): every ring, rule, scale, graduation, tick, star and cross is drawn with it. The typed text
 * is the typewriter's face, not a pen. */
const PEN_TIP = Math.round(SLIDE_H * 0.0062);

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
    g.strokeStyle = `rgba(${PEN[ink].join(',')},${a.toFixed(3)})`; g.lineWidth = tip;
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
  const x = SLIDE_W * SHEET.insetU, y = SLIDE_H * SHEET.insetV, w = SLIDE_W - 2 * x, h = SLIDE_H - 2 * y, rnd = seeded(seed);
  // (Its outline: the rectangle, each corner cut where |2u-1| + |2v-1| = SHEET.corner.)
  const a = 1 - 2 * SHEET.insetU, b = 1 - 2 * SHEET.insetV, cu = (SHEET.corner - b) / 2, cv = (SHEET.corner - a) / 2;
  const pts: [number, number][] = [[0.5 - cu, SHEET.insetV], [0.5 + cu, SHEET.insetV], [1 - SHEET.insetU, 0.5 - cv], [1 - SHEET.insetU, 0.5 + cv], [0.5 + cu, 1 - SHEET.insetV], [0.5 - cu, 1 - SHEET.insetV], [SHEET.insetU, 0.5 + cv], [SHEET.insetU, 0.5 - cv]];
  const outline = () => { g.beginPath(); pts.forEach(([u, v], k) => (k ? g.lineTo(u * SLIDE_W, v * SLIDE_H) : g.moveTo(u * SLIDE_W, v * SLIDE_H))); g.closePath(); };
  outline(); g.lineWidth = 8; g.strokeStyle = `rgb(${SHEET.bright},${SHEET.bright},${SHEET.bright})`; g.stroke();
  g.fillStyle = `rgb(${SHEET.body},${SHEET.body},${SHEET.body})`; g.fill();
  g.lineWidth = 3; g.strokeStyle = `rgb(${SHEET.dark},${SHEET.dark},${SHEET.dark})`; g.stroke();
  // (A faint fingerprint near a corner, as the case's slides carry.)
  const fx = x + w * (0.8 + rnd() * 0.1), fy = y + h * (0.78 + rnd() * 0.12);
  g.save(); g.globalCompositeOperation = 'multiply'; g.lineWidth = 2; g.strokeStyle = 'rgba(150,150,150,0.16)';
  for (let k = 0; k < 9; k++) { g.beginPath(); g.ellipse(fx, fy, 14 + k * 6, 20 + k * 8, 0.6, 0, Math.PI * 2); g.stroke(); }
  g.restore();
}

/** Item `it` (the `k`th of its slide) laid onto `g` (multiplied; none: its marks only painted and kept, the warming),
 * each word's written box put in `boxes`. */
function drawItem(g: CanvasRenderingContext2D | null, it: Item, k: number, boxes: Map<string, Box>): void {
  const H = SLIDE_H, W = SLIDE_W;
  const lay = (p: Painted, x: number, y: number) => g?.drawImage(p.c, Math.round(x - p.ox), Math.round(y - p.oy));
  if (it.kind === 'text' || it.kind === 'word') {
    const px = it.size * H, t = it.kind === 'text' && it.isFigure ? paintFigures(it.text, px, it.ink) : paintText(it.text, px, it.ink), x = it.u * W - (it.align === 'center' ? t.w / 2 : it.align === 'right' ? t.w : 0), y = it.v * H;
    lay(t, x, y);
    if (it.kind === 'word') {
      boxes.set(it.id, { u0: x / W, v0: (y - px * 0.55) / H, u1: (x + t.w) / W, v1: (y + px * 0.55) / H });
      // (On: the word ringed, a loose felt-tip loop round it, its start running past its end.)
      if (it.ring) {
        const rw = t.w + px * 0.9, rh = px * 1.35;
        lay(paintShape(`ring ${Math.round(rw)} ${Math.round(rh)}`, rw, rh, PEN_TIP, 'black', (q, w, h) => {
          q.beginPath(); q.ellipse(w / 2, h / 2, w / 2, h / 2, -0.03, 0.4, Math.PI * 2 + 0.75); q.stroke();
        }), x + t.w / 2, y + px * 0.03);
      }
    }
  } else if (it.kind === 'rule') {
    const x0 = it.u0 * W, y0 = it.v0 * H, x1 = it.u1 * W, y1 = it.v1 * H, len = Math.hypot(x1 - x0, y1 - y0), p = paintRuled(len, PEN_TIP, it.ink, k + 3);
    if (g) { g.save(); g.translate(x0, y0); g.rotate(Math.atan2(y1 - y0, x1 - x0)); g.drawImage(p.c, -p.ox, -p.oy); g.restore(); }
  } else if (it.kind === 'scale') {
    const x0 = it.u0 * W, x1 = it.u1 * W, y = it.v * H, line = paintRuled(x1 - x0, PEN_TIP, 'black', 11);
    lay(line, x0, y);
    // (Its graduations: a short mark under the line at each value marked, the ends longer.)
    for (const m of it.marks) {
      const isEnd = m === it.min || m === it.max, mh = H * (isEnd ? 0.034 : 0.02);
      lay(paintShape(`grad ${Math.round(mh)}`, 2, mh, PEN_TIP, 'black', (q, w, h) => { q.beginPath(); q.moveTo(w / 2, 0); q.lineTo(w / 2, h); q.stroke(); }), scaleU(it, m) * W, y + mh / 2);
    }
    // (The tick: ours, in blue, a bold stroke across the line with a little head, as a hand marks a value.)
    const th = H * 0.07;
    lay(paintShape(`tick ${Math.round(th)}`, th * 0.36, th, PEN_TIP, 'blue', (q, w, h) => {
      q.beginPath(); q.moveTo(w / 2, h * 0.08); q.lineTo(w / 2, h); q.stroke();
      q.beginPath(); q.moveTo(w * 0.05, h * 0.02); q.lineTo(w / 2, h * 0.3); q.lineTo(w * 0.95, h * 0.02); q.stroke();
    }), scaleU(it, it.value) * W, y - th * 0.3);
    const fig = paintFigures(it.figure, H * FIGURE.size, 'black');
    lay(fig, x1 + FIGURE.gap * W, y);
  } else if (it.kind === 'star') {
    const r = (it.size * H) / 2;
    lay(paintShape(`star ${Math.round(r)} ${it.isFilled}`, r * 2, r * 2, PEN_TIP, it.ink, (q, w, h) => {
      starPath(q, w / 2, h / 2 + r * 0.08, r); q.stroke();
      if (it.isFilled) { starPath(q, w / 2, h / 2 + r * 0.08, r * 0.92); q.fill(); }
    }), it.u * W, it.v * H);
  } else {
    const s = it.size * H;
    lay(paintShape(`${it.kind} ${Math.round(s)}`, s, s, PEN_TIP, it.ink, (q, w, h) => {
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
