/**
 * The objectives (a video game's battle HUD, top left under the wave; of the kit, src/ui/kit.ts): what the mission's
 * three stars ask, live, so the player knows during the mission what he is playing for. One row a star (the win
 * first): a star lamp (dark while open, lit when met, dark with a red bar when failed), the condition's pictogram, its
 * one- or two-word label, its target in a small window, and the live figure beside it. A row that has just failed
 * flashes once and dims; one that has just been met lights once (the cues `starMet` and `starFailed`,
 * src/game/cues.ts, played by src/ui/feedback.ts). It is small (at most 20 % of the screen's width and 17 % of its
 * height) and, while a call is being drawn near it, it shrinks to its lamps and figures, out of the drawing's way. A
 * battle with no stars (the endless one) shows no unit. No sentence (docs/HOUSE-RULES.md 0b).
 *
 * Drawing only: the stars and their figures are the model's (`stars`, src/game/hudModel.ts).
 *
 * @module
 */
import type { StarView } from '../game/cues';
import { useKit } from './kit';
import sheet from './objectives.css?inline';

/** The pictograms' drawings (src/ui/glyphs), by name. */
const GLYPHS = Object.fromEntries(Object.entries(import.meta.glob<string>('./glyphs/*.svg', { query: '?raw', import: 'default', eager: true })).map(([path, text]) => [path.replace(/^.*\/|\.svg$/g, ''), text]));

/** How near the unit a drawing's pointer makes it shrink, as a share of the screen's height. */
export const NEAR = 0.14;

/** Whether point `p` is within `margin` px of box `r`. */
export function isNear(r: { left: number; top: number; right: number; bottom: number }, p: { x: number; y: number }, margin: number): boolean {
  return p.x >= r.left - margin && p.x <= r.right + margin && p.y >= r.top - margin && p.y <= r.bottom + margin;
}

/** Whether a figure is a plain number (set in the seven-segment face by a style that has one): digits, with a point,
 * a colon, a stroke ("2/5") or a sign. */
export const isPlain = (text: string): boolean => /^[-+−]?[\d.:/]+$/.test(text.trim());

/** One row's markup for star `s`. */
function row(s: StarView): string {
  return `<div class="row ${s.state}" data-id="${s.id}"><i class="star"></i><span class="picto">${GLYPHS[s.picto] ?? ''}</span><span class="label">${s.label}</span>`
    + `<span class="target">${s.target}</span><b class="now${isPlain(s.now) ? ' plain' : ''}">${s.now}</b></div>`;
}

/** The unit in `host`; returns its update for each frame. */
export function objectives(host: HTMLElement, signal?: AbortSignal) {
  host.className = 'objectives none';
  useKit(host, { id: 'kit-objectives-sheet', sheet });
  host.innerHTML = '<div class="unit"></div>';
  const unit = host.querySelector<HTMLElement>('.unit')!;
  // Every press on the unit is the unit's (none reaches the map).
  host.addEventListener('pointerdown', e => e.stopPropagation());
  /** Where the pointer last was. */
  const pointer = { x: -1e6, y: -1e6 };
  window.addEventListener('pointermove', e => { pointer.x = e.clientX; pointer.y = e.clientY; }, { signal });
  let shown = '', isSlim = false;
  return {
    /** The unit for this frame: its rows written only when a star changes; slim while a call is drawn near it. */
    update(stars: readonly StarView[], isDrawing: boolean) {
      const key = stars.map(s => `${s.id} ${s.picto} ${s.label} ${s.target} ${s.now} ${s.state}`).join('|');
      if (key !== shown) {
        const ids = (text: string) => text.split('|').map(part => part.split(' ')[0]).join(' ');
        // (The same stars: only what changed is written, so a row's own motion is not cut short.)
        if (shown && ids(shown) === ids(key)) {
          stars.forEach((s, k) => {
            const el = unit.children[k]!, now = el.querySelector('.now')!, target = el.querySelector('.target')!;
            for (const state of ['open', 'met', 'failed']) el.classList.toggle(state, s.state === state);
            if (now.textContent !== s.now) { now.textContent = s.now; now.classList.toggle('plain', isPlain(s.now)); }
            if (target.textContent !== s.target) target.textContent = s.target;
          });
        } else unit.innerHTML = stars.map(row).join('');
        shown = key;
        host.classList.toggle('none', !stars.length);
      }
      const slim = isDrawing && stars.length > 0 && isNear(host.getBoundingClientRect(), pointer, innerHeight * NEAR);
      if (slim !== isSlim) { isSlim = slim; host.classList.toggle('slim', slim); }
    },
  };
}
