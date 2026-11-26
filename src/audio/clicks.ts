/**
 * The panels' clicks (a video game's audio): a press on an aircraft's card (or its number key) latches it, a press on
 * the shop's item buys it or, dimmed, buzzes that the money is not there, and a press on an outer screen's tile clicks
 * it (or buzzes, disabled). Read from the panels' own marks (their classes), in the capture phase, so the panels' code
 * is untouched; what the press does is still theirs alone.
 *
 * @module
 */

/** What a press on `el` sounds like: a card picked, a purchase pressed, refused, an outer tile, or nothing. */
export type Click = 'card' | 'buy' | 'refused' | 'tile' | null;

/** The click of a press on element `el` (the panels' classes: src/ui/assets.ts, src/ui/economy.ts, src/ui/outer). */
export function clickOf(el: Element | null): Click {
  if (!el) return null;
  if (el.closest('.assets .slab')) return 'card';
  const item = el.closest('.economy .item');
  if (item) return item.classList.contains('dim') ? 'refused' : 'buy';
  const tile = el.closest<HTMLButtonElement>('.outer .tile');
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
