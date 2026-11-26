/**
 * The panels' clicks (a video game's audio): a press on an aircraft's card (or its number key) latches it, the request
 * tray's cap (or R) opens and closes with a latch, a tray item that can be had latches as it is bought and one that
 * cannot (short of money, or the fleet full) buzzes, and an outer screen's tile clicks (or buzzes, disabled). Read in
 * the capture phase, so the panels' code is untouched; what the press does is still theirs alone.
 *
 * An element may say its sound itself with `data-sound` ("card", "buy", "refused", "tile"), the sturdy way; without it
 * the panels' classes are read (src/ui/assets.ts, src/ui/tray.ts, src/ui/outer).
 *
 * @module
 */

/** What a press sounds like: a card picked, a purchase pressed, refused, a tile or cap, or nothing. */
export type Click = 'card' | 'buy' | 'refused' | 'tile' | null;

const SOUNDS: readonly string[] = ['card', 'buy', 'refused', 'tile'];

/** The click of a press on element `el`. */
export function clickOf(el: Element | null): Click {
  if (!el) return null;
  const said = el.closest<HTMLElement>('[data-sound]');
  if (said) {
    const s = said.dataset.sound ?? '';
    if ((said as HTMLButtonElement).disabled) return 'refused';
    return SOUNDS.includes(s) ? (s as Click) : null;
  }
  if (el.closest('.assets .slab')) return 'card';
  if (el.closest('.request')) return 'tile';
  const item = el.closest('.tray .item, .economy .item');
  if (item) return ['dim', 'short', 'full'].some(c => item.classList.contains(c)) ? 'refused' : 'buy';
  const tile = el.closest<HTMLButtonElement>('.outer .tile, .outer button');
  if (tile) return tile.disabled ? 'refused' : 'tile';
  return null;
}

/** A latch's click: a short filtered tick and a thud (a card picked, a tile pressed). */
export function latch(ctx: BaseAudioContext, out: AudioNode, isTile: boolean, t = ctx.currentTime): void {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'square'; o.frequency.setValueAtTime(isTile ? 2200 : 1700, t); o.frequency.exponentialRampToValueAtTime(isTile ? 900 : 600, t + 0.03);
  g.gain.setValueAtTime(0.08, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  o.connect(g).connect(out); o.start(t); o.stop(t + 0.06);
  const th = ctx.createOscillator(), tg = ctx.createGain();
  th.frequency.setValueAtTime(180, t); th.frequency.exponentialRampToValueAtTime(70, t + 0.06);
  tg.gain.setValueAtTime(0.12, t); tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
  th.connect(tg).connect(out); th.start(t); th.stop(t + 0.1);
}
