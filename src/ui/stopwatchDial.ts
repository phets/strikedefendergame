/**
 * The battle watch's dial painted (a video game's HUD; src/ui/stopwatch.ts; the owner's 12-hour watch of 2026-12-14,
 * the art direction's round 7 mock-up): white enamel, a minute track, the twelve hours lettered in Leroy, black. No
 * sub-dial, no window, no countdown, no speed: the hands are 3D (src/ui/stopwatchModel.ts). The model's sub-dial
 * (its recess filled flush by the model's code) wears its own share of the same face, so the dial reads as one.
 * Canvas paintings only: the model wears them.
 *
 * @module
 */
import { Pen } from './table/tableArt';

/** The hours' face (the briefings' lettered hand, src/ui/board/boardLayout.ts HANDS; loaded by stopwatchModel.ts). */
export const HOURS_FACE = 'Leroy Lettering';

/** The dial's ink and its enamel, centre to edge. */
const INK = '#141414', ENAMEL = ['#f7f5ef', '#e6e3d8'] as const;

/** The dial's fixed face, painted once per page and size (its grain reads the whole canvas back: about 200 ms off the
 * battle's first frame when done on every redraw). */
let dialFace: HTMLCanvasElement | null = null;

/** The dial's face, `px` across: the enamel, the minute track, the hours. */
function faceOf(px: number): HTMLCanvasElement {
  if (dialFace?.width === px) return dialFace;
  const canvas = Object.assign(document.createElement('canvas'), { width: px, height: px });
  const p = new Pen(canvas), c = px / 2, R = c, g = p.g;
  const grad = g.createRadialGradient(c, c * 0.85, R * 0.1, c, c, R);
  grad.addColorStop(0, ENAMEL[0]); grad.addColorStop(1, ENAMEL[1]);
  g.fillStyle = grad; g.fillRect(0, 0, px, px);
  p.grain(0.02, 3);
  const at = (a: number, r: number) => [c + Math.sin(a) * r, c - Math.cos(a) * r] as const;
  // The minute track: a fine ring, sixty ticks, the five minutes' heavier and longer.
  g.strokeStyle = INK; g.lineWidth = R * 0.006; g.beginPath(); g.arc(c, c, R * 0.93, 0, 7); g.stroke();
  for (let k = 0; k < 60; k++) {
    const a = (k / 60) * Math.PI * 2, isFive = k % 5 === 0, [x0, y0] = at(a, R * (isFive ? 0.8 : 0.855)), [x1, y1] = at(a, R * 0.93);
    p.line(x0, y0, x1, y1, INK, R * (isFive ? 0.024 : 0.009));
  }
  // The twelve hours, upright, lettered.
  for (let k = 1; k <= 12; k++) { const [x, y] = at((k / 12) * Math.PI * 2, R * 0.64); p.text(`${k}`, x, y + R * 0.012, R * 0.2, INK, HOURS_FACE, 'center'); }
  return (dialFace = canvas);
}

/** The dial painted on `p` (its face, dimmed while the clock is stopped). */
export function drawDial(p: Pen, isStopped: boolean): void {
  p.g.drawImage(faceOf(p.w), 0, 0, p.w, p.h);
  dim(p, isStopped);
}

/** The model's sub-dial painted on `p`: the face's own disc there (`at`: its centre, 0 to 1 over the dial from its top
 * left, and its radius, a share of the dial's diameter; the dial painted `dialPx` across), so the filled recess shows
 * the dial unbroken. */
export function drawSub(p: Pen, isStopped: boolean, at: { u: number; v: number; r: number }, dialPx: number): void {
  const s = at.r * 2 * dialPx;
  p.g.drawImage(faceOf(dialPx), (at.u - at.r) * dialPx, (at.v - at.r) * dialPx, s, s, 0, 0, p.w, p.h);
  dim(p, isStopped);
}

/** The stopped clock's shade over a painting. */
function dim(p: Pen, isStopped: boolean): void {
  if (!isStopped) return;
  p.g.fillStyle = 'rgba(18,20,22,.24)'; p.g.fillRect(0, 0, p.w, p.h);
}
