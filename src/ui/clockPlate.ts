/**
 * The clock (bottom right; a video game's HUD, of the field kit, src/ui/kit.ts): the game time and speed on glass in
 * a metal frame, turned toward the screen's centre, and three square rubber caps in symbols only (docs/HOUSE-RULES.md
 * 0b): slower, pause, faster, and a fourth for the pause panel (also Escape). The keys do the same: P or Space, [ and ]. Paused, the pause cap stays pressed, lit
 * cerise, and the glass is lit: the kit's own sign of the pause (the world's dimming is the picture's).
 *
 * @module
 */
import { nextSpeed, type Clock } from '../rules/clock';
import sheet from './gauges.css?inline';
import fasterGlyph from './glyphs/faster.svg?raw';
import menuGlyph from './glyphs/menu.svg?raw';
import pauseGlyph from './glyphs/pause.svg?raw';
import { useKit } from './kit';

/** The game time as m:ss. */
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

/** Makes the clock in `host` acting on `clock`, and listens for its keys; `menu` is called when its menu cap is
 * pressed (the pause panel, src/ui/pausePanel.ts). Returns its update for each frame. */
export function clockPlate(host: HTMLElement, clock: Clock, menu?: () => void, signal?: AbortSignal): { update(time: number, isLost: boolean): void } {
  host.className = 'hud';
  useKit(host, { id: 'kit-gauges-sheet', sheet });
  host.innerHTML = '<div class="clock"><div class="glass kit-frame kit-glass"><span class="time"></span></div>'
    + `<button class="slower" tabindex="-1">${fasterGlyph}</button><button class="play" tabindex="-1">${pauseGlyph}</button><button class="faster" tabindex="-1">${fasterGlyph}</button>${menu ? `<button class="menu" tabindex="-1">${menuGlyph}</button>` : ''}</div>`;
  const time = host.querySelector<HTMLElement>('.time')!;
  const act = (what: string) => {
    if (what === 'play') clock.isPaused = !clock.isPaused;
    if (what === 'slower') clock.speed = nextSpeed(clock.speed, -1);
    if (what === 'faster') clock.speed = nextSpeed(clock.speed, 1);
    if (what === 'menu') menu?.();
  };
  // A press, not a click: at once, and never taking the keyboard's focus (Space stays the pause, not the button's).
  host.addEventListener('pointerdown', e => {
    e.preventDefault();
    e.stopPropagation();
    const b = (e.target as HTMLElement).closest('button');
    if (b) act(b.className);
  });
  window.addEventListener('keydown', e => {
    if (e.code === 'KeyP' || e.code === 'Space') { e.preventDefault(); act('play'); }
    if (e.code === 'BracketLeft') act('slower');
    if (e.code === 'BracketRight') act('faster');
  }, { signal });
  let isShownPaused: boolean | null = null;
  return {
    update(t, isLost) {
      // Written only when it changes (a second, a speed, a pause): no style or layout work on the other frames.
      const shown = `${mmss(t)} ×${clock.speed}`, isPaused = clock.isPaused && !isLost;
      if (time.textContent !== shown) time.textContent = shown;
      if (isPaused !== isShownPaused) { isShownPaused = isPaused; host.classList.toggle('paused', isPaused); }
    },
  };
}
