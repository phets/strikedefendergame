/**
 * DYMO embossed labels (a video game's chapter screen; the owner's case, 2026-12-11): glossy black tape with raised
 * letters, the plastic gone whitish where it was pressed, stuck in the foam by each unit's cut-out (its name and its
 * price; a tick once owned; the price dim when too dear) and at the row's left end (the money, the chapter's stars).
 *
 * @module
 */
import { TYPEFACE, type Pen } from './tableArt';

/** The tape: its colour, the raised letters' white (and dimmed), its sheen. */
const TAPE = { color: '#15171a', letter: 'rgba(236,238,236,0.94)', dim: 'rgba(236,238,236,0.3)', sheen: 'rgba(255,255,255,0.07)' } as const;

/** The tape's ground on `p`: black plastic, a faint sheen along its middle, its cut ends a little rough, a fine
 * grain. */
function tape(p: Pen, seed: number): void {
  const g = p.g, w = p.w, h = p.h;
  g.clearRect(0, 0, w, h);
  g.fillStyle = TAPE.color;
  g.beginPath(); g.roundRect(h * 0.06, 0, w - h * 0.12, h, h * 0.08); g.fill();
  const sheen = g.createLinearGradient(0, 0, 0, h);
  sheen.addColorStop(0, 'rgba(255,255,255,0)'); sheen.addColorStop(0.35, TAPE.sheen); sheen.addColorStop(0.55, 'rgba(255,255,255,0.02)'); sheen.addColorStop(1, 'rgba(0,0,0,0.2)');
  g.fillStyle = sheen; g.fillRect(h * 0.06, 0, w - h * 0.12, h);
  p.grain(0.05, seed);
}

/** Embossed text `s` on the tape, its left at `x` (or right, `align`), in `ink`: each letter raised, a dark lip under
 * it and a bright one over it. */
function emboss(p: Pen, s: string, x: number, size: number, ink: string, align: CanvasTextAlign = 'left'): void {
  const y = p.h * 0.54;
  p.text(s, x, y + size * 0.035, size, 'rgba(0,0,0,0.65)', TYPEFACE.num, align);
  p.text(s, x, y - size * 0.03, size, 'rgba(255,255,255,0.25)', TYPEFACE.num, align);
  p.text(s, x, y, size, ink, TYPEFACE.num, align);
}

/** A unit's label: its name, and its price (dim when too dear, `canPay` false) or a tick once owned. */
export function drawUnitLabel(p: Pen, name: string, price: number, owned: boolean, canPay: boolean, seed: number): void {
  tape(p, seed);
  const size = p.h * 0.62;
  emboss(p, name, p.h * 0.28, size, TAPE.letter);
  if (owned) {
    p.glyph('tick', p.w - p.h * 0.62, p.h * 0.52, p.h * 0.6, TAPE.letter);
  } else emboss(p, `${price}`, p.w - p.h * 0.28, size, canPay ? TAPE.letter : TAPE.dim, 'right');
}

/** The money's strip: the money's mark and the money. */
export function drawMoneyLabel(p: Pen, money: number): void {
  tape(p, 3);
  p.glyph('currency', p.h * 0.62, p.h * 0.52, p.h * 0.62, TAPE.letter);
  emboss(p, `${money}`, p.w - p.h * 0.3, p.h * 0.62, TAPE.letter, 'right');
}

/** The chapter's stars' strip: one star a slot, filled once won. */
export function drawStarsLabel(p: Pen, won: number, slots: number): void {
  tape(p, 5);
  const r = p.h * 0.27, step = Math.min(r * 2.5, (p.w - p.h * 0.6) / Math.max(1, slots));
  for (let k = 0; k < slots; k++) p.star(p.h * 0.3 + r + k * step, p.h * 0.52, r, k < won, TAPE.letter, 'rgba(236,238,236,0.34)');
}
