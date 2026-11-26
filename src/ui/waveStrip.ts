/**
 * The wave's strip (top left; a video game's HUD, of the field kit, src/ui/kit.ts): a slim strip of acetate turned
 * toward the centre, with the wave's number and the seconds to the next one in red grease pencil (theirs), and nothing else: where
 * the wave comes in and what it brings are shown in the world (src/ui/economy.ts economySvg). Its last ten seconds
 * blink. No sentence (docs/HOUSE-RULES.md 0b).
 *
 * @module
 */
import type { HudModel } from '../game/hudModel';
import sheet from './gauges.css?inline';
import timeGlyph from './glyphs/cond-time.svg?raw';
import { useKit } from './kit';

/** Seconds as m:ss. */
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

/** How the strip looks for one frame, as plain data: the wave's name (none before the first), the time to the next
 * (none once the battle is lost), and whether that is within its last ten seconds. */
export interface StripLook { wave: string; to: string; isSoon: boolean }

/** The seconds from which the countdown blinks. */
const SOON_S = 10;

/** The strip's look for the panels' model `m` (src/game/hudModel.ts). */
export function stripLook(m: Pick<HudModel, 'wave' | 'next'>): StripLook {
  return { wave: m.wave > 0 ? `WAVE ${m.wave}` : '', to: m.next ? mmss(m.next.inS) : '', isSoon: !!m.next && m.next.inS <= SOON_S };
}

/** The strip in `host`; returns its update for each frame. */
export function waveStrip(host: HTMLElement) {
  host.className = 'wave-strip';
  useKit(host, { id: 'kit-gauges-sheet', sheet });
  host.innerHTML = `<div class="acetate"><b></b>${timeGlyph}<span class="to"></span></div>`;
  // Every press on the strip is the strip's (none reaches the map).
  host.addEventListener('pointerdown', e => e.stopPropagation());
  const wave = host.querySelector<HTMLElement>('b')!, to = host.querySelector<HTMLElement>('.to')!;
  let shown = '';
  return {
    /** The strip for this frame: written only when it changes. */
    update(m: Pick<HudModel, 'wave' | 'next'>) {
      const look = stripLook(m), key = `${look.wave} ${look.to} ${look.isSoon}`;
      if (key === shown) return;
      shown = key;
      // (The word and the number apart, so a style can set each its own way.)
      wave.innerHTML = look.wave.replace(/^(\D+)(\d+)$/, '<span>$1</span><i>$2</i>');
      to.textContent = look.to;
      host.classList.toggle('soon', look.isSoon);
      host.classList.toggle('none', !look.wave && !look.to);
    },
  };
}
