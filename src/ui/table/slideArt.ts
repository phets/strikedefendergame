/**
 * The case's acetate slides' common parts (a video game; the owner, 2026-12-11): a slide's layers and codes for the
 * projector (projector.ts: its channels there), the sheet's body (the film darkening the light a touch, its edge a
 * thin dark line with the bent light's bright one beside it), a seeded draw and a canvas. (The opening's FEZ GAMES
 * and POINT ALPHA 1985 are wall sheets now, in the sheets' two sizes, the owner's of 2026-12-13:
 * src/ui/table/wallSlides.ts.)
 *
 * @module
 */
import { SLIDE_PX } from './projector';

/** The slide's stored light: a byte is that much light let through over 1.15 (projector.ts reads ×1.15), so the
 * sheet's bent-light rim can be brighter than the bare light. Clear (no sheet), the sheet's body (the owner,
 * 2026-12-13: clear film, a very slight neutral darkening, 0.973 of the clear; projector.ts SHEET_BODY and
 * wallSlides.ts BODY follow it), its rim's bright and dark lines. */
const PASS = { clear: 222, body: 216, bright: 246, dark: 128 } as const;

/** A seeded random draw (the same slide every page). */
export function seeded(seed: number): () => number {
  let s = seed % 2147483647; if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** A canvas `w` x `h`. */
export const canvasOf = (w: number, h: number): HTMLCanvasElement => Object.assign(document.createElement('canvas'), { width: w, height: h });
const ctxOf = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!;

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

/** The sheet's place on the slide (px): a little inside the light's frame, square to it. */
export const SHEET_RECT = { x: SLIDE_PX * 0.05, y: SLIDE_PX * 0.05, w: SLIDE_PX * 0.9, h: SLIDE_PX * 0.9 } as const;
