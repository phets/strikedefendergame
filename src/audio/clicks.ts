/**
 * The panels' clicks (a video game's audio): a press that picks latches, one that buys latches and one that cannot
 * (short of money, or the fleet full) buzzes, and an outer screen's tile clicks (or buzzes, disabled). Read in the
 * capture phase, so the panels' code is untouched; what the press does is still theirs alone.
 *
 * An element may say its sound itself with `data-sound` ("card", "buy", "refused", "tile"), the sturdy way; without it
 * the outer screens' classes are read (src/ui/outer).
 *
 * @module
 */

/** What a press sounds like: a card picked, a purchase pressed, refused, a tile or cap, or nothing. */
type Click = 'card' | 'buy' | 'refused' | 'tile' | null;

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
  const tile = el.closest<HTMLButtonElement>('.outer .tile, .outer button');
  if (tile) return tile.disabled ? 'refused' : 'tile';
  return null;
}

/** A latch's click: a short filtered tick and a thud (a card picked, a tile pressed). */
export function playLatch(ctx: BaseAudioContext, out: AudioNode, isTile: boolean, atS = ctx.currentTime): void {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'square'; o.frequency.setValueAtTime(isTile ? 2200 : 1700, atS); o.frequency.exponentialRampToValueAtTime(isTile ? 900 : 600, atS + 0.03);
  g.gain.setValueAtTime(0.08, atS); g.gain.exponentialRampToValueAtTime(0.0001, atS + 0.05);
  o.connect(g).connect(out); o.start(atS); o.stop(atS + 0.06);
  const th = ctx.createOscillator(), tg = ctx.createGain();
  th.frequency.setValueAtTime(180, atS); th.frequency.exponentialRampToValueAtTime(70, atS + 0.06);
  tg.gain.setValueAtTime(0.12, atS); tg.gain.exponentialRampToValueAtTime(0.0001, atS + 0.08);
  th.connect(tg).connect(out); th.start(atS); th.stop(atS + 0.1);
}
