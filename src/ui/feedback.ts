/**
 * The HUD's feedback motions (a video game's interface): each cue of a frame (src/game/cues.ts) played once as one
 * motion, in the style in use. This module only puts a class on the thing concerned, or adds a short-lived thing (the
 * chit that carries a sum to the funds, the slip that marks a wave beaten); what moves, and for how long, is the
 * style's (src/ui/feedback.css, timed by the --kit-t-… tokens; a class comes off when its animation ends).
 *
 * - `ready`: the flight's slab hops (`hop`), or the first time lights up once (`fresh`);
 * - `bought`: the stores' item's price is cut (`snip`); the new slab comes into its slot by itself (src/ui/assets.ts);
 * - `moneyIn`: a chit flies from where the money was made to the funds (which flash and count up by themselves,
 *   src/ui/economy.ts);
 * - `hit`: every HUD thing jolts once (`jolt`); the world's shake and red edge are the picture's;
 * - `waveBeaten`: a slip with the wave's number comes down at the top centre, a tick is stamped on it, it leaves;
 * - `waveTick`: the wave's countdown pulses (`tick`);
 * - `starMet`, `starFailed`: the star's row in the objectives lights once (`lit`), or flashes red once (`fail`), and
 *   a small tag of the row (its label and figure) shows for a moment at the top centre;
 * - `over`: the HUD slides off its edges (`kit-over` on the root).
 *
 * @module
 */
import type { Cue } from '../game/cues';
import sheet from './feedback.css?inline';
import tickGlyph from './glyphs/tick.svg?raw';
import { useKit } from './kit';

/** Puts class `name` on `el` until the animation it starts has ended (at once if it starts none). */
export function flash(el: Element | null | undefined, name: string): void {
  if (!el) return;
  el.classList.remove(name);
  // (Read back, so a class put on again starts its animation again.)
  void (el as HTMLElement).offsetWidth;
  el.classList.add(name);
  const off = () => { el.classList.remove(name); el.removeEventListener('animationend', off); };
  el.addEventListener('animationend', off);
  // (A style that gives the class no animation: off on the next frame but one.)
  requestAnimationFrame(() => requestAnimationFrame(() => { if (!el.getAnimations({ subtree: true }).length) off(); }));
}

/** How long after the battle's end the HUD has left, ms (feedback.css `kit-over`: the wait, the last unit's delay and
 * its move): the result screen comes then, not over the plates still leaving. */
export const HUD_LEAVE_MS = 750;

/** How long the HUD's arrival takes in all, ms (feedback.css: the last unit's delay and its move, a little over). */
const ARRIVE_MS = 600;

/** The HUD unseen until the battle's dive has landed (hudArrive): it was popping in over the half-dived picture. Held
 * in its place, all but transparent (feedback.css `kit-still`), so its first paint is done before play. A battle over
 * before (`kit-over`, never taken off: the next battle on the same page had no plates) is cleared here. */
export function hudAway(): void {
  const root = document.documentElement.classList;
  root.remove('kit-arrive', 'kit-over');
  root.add('kit-still');
}

/** Whether the HUD is away: not landed yet (hudAway) or the battle over (`kit-over`). */
export const isHudAway = (): boolean => { const root = document.documentElement.classList; return root.contains('kit-still') || root.contains('kit-over'); };

/** The HUD comes in from its edges, one unit after another (feedback.css `kit-arrive`), about half a second in all. */
export function hudArrive(): void {
  const root = document.documentElement.classList;
  root.add('kit-arrive');
  root.remove('kit-still');
  setTimeout(() => root.remove('kit-arrive'), ARRIVE_MS);
}

/** A short-lived thing of the kit added to the page, taken out when its own animation ends. */
function passing(at: HTMLElement, className: string, html: string): HTMLElement {
  const el = at.appendChild(Object.assign(document.createElement('div'), { className, innerHTML: html }));
  useKit(el, { id: 'kit-feedback-sheet', sheet });
  el.addEventListener('animationend', e => { if (e.target === el) el.remove(); });
  return el;
}

/** The feedback's player: `at()` is where on the screen the newest money was made, if it is in view. */
export function feedback(at: () => { x: number; y: number } | null, host: HTMLElement = document.body) {
  useKit(host.appendChild(Object.assign(document.createElement('i'), { hidden: true })), { id: 'kit-feedback-sheet', sheet });
  const slab = (id: string) => document.querySelector(`.assets .slab[data-id="${CSS.escape(id)}"]`);
  return {
    /** Plays `cues`. */
    play(cues: readonly Cue[]) {
      for (const c of cues) {
        if (c.is === 'ready') flash(slab(c.id), c.isFirst ? 'fresh' : 'hop');
        if (c.is === 'bought') flash(document.querySelector(`.tray .item[data-id="buy-${CSS.escape(c.id.replace(/-\d+$/, ''))}"]`), 'snip');
        if (c.is === 'hit') for (const el of document.querySelectorAll('.assets, .economy, .request')) flash(el, 'jolt');
        if (c.is === 'waveTick') flash(document.querySelector('.wave-strip'), 'tick');
        if (c.is === 'waveBeaten') passing(host, 'wave-slip', `<div class="slip"><span>WAVE</span><b>${c.wave}</b><i class="stamp">${tickGlyph}</i></div>`);
        if (c.is === 'starMet' || c.is === 'starFailed') {
          // The star's row flashes; and a small tag of it (its label and figure) shows once at the top centre.
          const row = document.querySelector(`.objectives .row[data-id="${CSS.escape(c.id)}"]`);
          flash(row, c.is === 'starMet' ? 'lit' : 'fail');
          if (row) passing(host, `star-tag ${c.is === 'starMet' ? 'met' : 'failed'}`, `<span>${row.querySelector('.label')?.textContent ?? ''}</span><b>${row.querySelector('.now')?.textContent ?? ''}</b>`);
        }
        if (c.is === 'over') document.documentElement.classList.add('kit-over');
        if (c.is === 'moneyIn') {
          const from = at(), to = document.querySelector('.economy .counter')?.getBoundingClientRect();
          if (!from || !to) continue;
          // The chit: it pops where the money was made, then flies to the funds on an arc, shrinking.
          const chit = passing(host, 'kit-chit', `<b>+${c.amount}</b>`);
          chit.style.left = `${from.x}px`;
          chit.style.top = `${from.y}px`;
          chit.style.setProperty('--dx', `${to.left + to.width / 2 - from.x}px`);
          chit.style.setProperty('--dy', `${to.top + to.height / 2 - from.y}px`);
        }
      }
    },
  };
}
