/**
 * The HUD's feedback motions (a video game's interface): each cue of a frame (src/game/hudCues.ts) played once as one
 * motion, in the style in use. This module only puts a class on the thing concerned, or adds a short-lived thing (the
 * slip that marks a wave beaten); what moves, and for how long, is the style's (src/ui/feedback.css, timed by the
 * --kit-t-… tokens; a class comes off when its animation ends).
 *
 * - `waveBeaten`: a slip with the wave's number comes down at the top centre, a tick is stamped on it, it leaves;
 * - `waveTick`: the wave's countdown pulses (`tick`);
 * - `over`: the HUD slides off its edges (`kit-over` on the root).
 *
 * The other cues (a flight ready, a buy, a hit, a star, money in) have no motion here.
 *
 * @module
 */
import type { HudCue } from '../game/hudCues';
import sheet from './feedback.css?inline';
import { installKit } from './kit';
import { glyphFile } from './glyphs';

/** The pictograms drawn here (src/ui/glyphs). */
const tickGlyph = glyphFile('tick');

/** Puts class `name` on `el` until the animation it starts has ended (at once if it starts none). */
function flash(el: Element | null | undefined, name: string): void {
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

/** The HUD unseen until the battle's dive has landed (startHudArrival): it was popping in over the half-dived picture. Held
 * in its place, all but transparent (feedback.css `kit-still`), so its first paint is done before play. A battle over
 * before (`kit-over`, never taken off: the next battle on the same page had no plates) is cleared here. */
export function setHudAway(): void {
  const root = document.documentElement.classList;
  root.remove('kit-arrive', 'kit-over');
  root.add('kit-still');
}

/** Whether the HUD is away: not landed yet (setHudAway) or the battle over (`kit-over`). */
export const isHudAway = (): boolean => { const root = document.documentElement.classList; return root.contains('kit-still') || root.contains('kit-over'); };

/** The HUD comes in from its edges, one unit after another (feedback.css `kit-arrive`), about half a second in all. */
export function startHudArrival(): void {
  const root = document.documentElement.classList;
  root.add('kit-arrive');
  root.remove('kit-still');
  setTimeout(() => root.remove('kit-arrive'), ARRIVE_MS);
}

/** A short-lived thing of the kit added to the page, taken out when its own animation ends. */
function passing(at: HTMLElement, className: string, html: string): HTMLElement {
  const el = at.appendChild(Object.assign(document.createElement('div'), { className, innerHTML: html }));
  installKit(el, { id: 'kit-feedback-sheet', sheet });
  el.addEventListener('animationend', e => { if (e.target === el) el.remove(); });
  return el;
}

/** The feedback's player, its short-lived things added to `host`. */
export function mountFeedback(host: HTMLElement = document.body) {
  installKit(host.appendChild(Object.assign(document.createElement('i'), { hidden: true })), { id: 'kit-feedback-sheet', sheet });
  return {
    /** Plays `cues`. */
    play(cues: readonly HudCue[]) {
      for (const c of cues) {
        if (c.is === 'waveTick') flash(document.querySelector('.wave-strip'), 'tick');
        if (c.is === 'waveBeaten') passing(host, 'wave-slip', `<div class="slip"><span>WAVE</span><b>${c.wave}</b><i class="stamp">${tickGlyph}</i></div>`);
        if (c.is === 'over') document.documentElement.classList.add('kit-over');
      }
    },
  };
}
