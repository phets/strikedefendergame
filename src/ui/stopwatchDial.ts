/**
 * The battle stopwatch's dials painted (a video game's HUD; src/ui/stopwatch.ts): the main dial's paper and printing
 * (the decimal track, the minutes, the speed in red, the time's window, the next wave's seconds and number) and the
 * sub-dial's countdown scale. Canvas paintings only: the model wears them (src/ui/stopwatchModel.ts).
 *
 * @module
 */
import { TYPEFACE, INK, Pen } from './table/tableArt';
import type { WatchLook } from './stopwatchLook';

/** The main dial's paper and its fixed printing (the grain, the decimal track, the minutes), painted once per page: its
 * grain reads the whole canvas back, which cost the battle's first frame about 200 ms when done on every redraw. */
let dialFace: HTMLCanvasElement | null = null;

/** The dial's fixed face, `px` across (dialFace). */
function faceOf(px: number): HTMLCanvasElement {
  if (dialFace?.width === px) return dialFace;
  const canvas = Object.assign(document.createElement('canvas'), { width: px, height: px });
  // (Kept in memory, not on the GPU: the grain's read back is then a copy, not a wait on the GPU.)
  canvas.getContext('2d', { willReadFrequently: true });
  const p = new Pen(canvas);
  const c = px / 2, R = c - 6, g = p.g, ink = '#202426';
  const grad = g.createRadialGradient(c, c * 0.9, R * 0.1, c, c, R);
  grad.addColorStop(0, '#f1f2e6'); grad.addColorStop(1, '#dadccb');
  g.fillStyle = grad; g.beginPath(); g.arc(c, c, R, 0, 7); g.fill();
  p.grain(0.05, 3);
  const at = (a: number, r: number) => [c + Math.sin(a) * r, c - Math.cos(a) * r] as const;
  g.strokeStyle = ink; g.lineWidth = 2.5; g.beginPath(); g.arc(c, c, R * 0.96, 0, 7); g.stroke(); g.beginPath(); g.arc(c, c, R * 0.87, 0, 7); g.stroke();
  for (let k = 0; k < 100; k++) { const a = (k / 100) * Math.PI * 2, [x0, y0] = at(a, R * (k % 10 ? 0.9 : 0.84)), [x1, y1] = at(a, R * 0.96); p.line(x0, y0, x1, y1, ink, k % 10 ? 2 : 5); }
  // The minutes, outside the sub-dial's circle.
  for (let k = 0; k < 10; k++) { const [x, y] = at((k / 10) * Math.PI * 2, R * 0.75); p.text(`${k}`, x, y + 6, 104, ink, TYPEFACE.name, 'center'); }
  return (dialFace = canvas);
}

/** The main dial's printing for `w`: its fixed face (faceOf), the speed in red, the time's window, the mark. */
export function drawDial(p: Pen, w: WatchLook): void {
  const c = p.w / 2, R = c - 6, g = p.g;
  g.drawImage(faceOf(p.w), 0, 0);
  // The speed, large and bold in red, left of the centre; the time in its window at six; the outfit's mark.
  // (The second thing the eye finds after the hands: large, heavy, outlined in its own red.)
  const size = R * 0.4, sx = c - R * 0.36, sy = c + R * 0.1;
  g.font = `${size}px "${TYPEFACE.name}"`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const fit = Math.min(1, (R * 0.44) / Math.max(1, g.measureText(w.speed).width));
  g.font = `${size * fit}px "${TYPEFACE.name}"`;
  g.lineJoin = 'round'; g.lineWidth = R * 0.025; g.strokeStyle = INK.red; g.strokeText(w.speed, sx, sy);
  g.fillStyle = INK.red; g.fillText(w.speed, sx, sy);
  p.rect(c - R * 0.33, c + R * 0.36, R * 0.66, R * 0.22, '#1b1d1c', 8);
  p.text(w.time, c, c + R * 0.47 + 4, R * 0.17, '#efe9cf', TYPEFACE.num, 'center');
  // The seconds to the next wave, beside the sub-dial at about one o'clock (off the main hand's line in the minute it
  // spends over the sub-dial), red in the last seconds.
  if (w.toNext !== null) {
    // (In a window outlined in red, theirs: not read as one of the minutes.)
    const x = c + R * 0.42, y = c - R * 0.4;
    p.rect(x - R * 0.17, y - R * 0.12, R * 0.34, R * 0.24, w.isSoon ? INK.red : '#f4f1e2', 6);
    g.strokeStyle = INK.red; g.lineWidth = R * 0.025; g.strokeRect(x - R * 0.17, y - R * 0.12, R * 0.34, R * 0.24);
    p.text(`${Math.ceil(w.toNext)}`, x, y + 3, R * 0.19, w.isSoon ? '#fbf6e6' : INK.red, TYPEFACE.num, 'center', { most: R * 0.3 });
  }
  // The wave's number in a window at three o'clock (as a date's on a watch).
  if (w.wave) { p.rect(c + R * 0.26, c - R * 0.04, R * 0.28, R * 0.2, '#1b1d1c', 6); p.text(w.wave, c + R * 0.4, c + R * 0.06 + 3, R * 0.16, '#efe9cf', TYPEFACE.num, 'center'); }
  if (w.isStopped) { g.fillStyle = 'rgba(18,20,22,.24)'; g.beginPath(); g.arc(c, c, R, 0, 7); g.fill(); }
}

/** The sub-dial's printing for `w`, made to read at about 45 px across: bold ticks, the last five seconds in red before
 * 0 (the hand runs back to it); its figure is printed beside it on the main dial (drawDial), off the main hand's line. */
export function drawSub(p: Pen, w: WatchLook): void {
  const c = p.w / 2, R = c - 3, g = p.g, ink = '#202426';
  g.fillStyle = '#e6e8d8'; g.beginPath(); g.arc(c, c, R, 0, 7); g.fill();
  g.strokeStyle = ink; g.lineWidth = R * 0.06; g.beginPath(); g.arc(c, c, R * 0.95, 0, 7); g.stroke();
  for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; p.line(c + Math.sin(a) * R * 0.74, c - Math.cos(a) * R * 0.74, c + Math.sin(a) * R * 0.92, c - Math.cos(a) * R * 0.92, ink, k % 3 ? R * 0.035 : R * 0.07); }
  g.strokeStyle = INK.red; g.lineWidth = R * 0.16; g.beginPath(); g.arc(c, c, R * 0.82, -Math.PI / 2, -Math.PI / 2 + (5 / w.scale) * Math.PI * 2); g.stroke();
  if (w.isStopped) { g.fillStyle = 'rgba(18,20,22,.24)'; g.beginPath(); g.arc(c, c, R, 0, 7); g.fill(); }
}
