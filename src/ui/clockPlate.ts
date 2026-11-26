/**
 * The clock's plate (bottom left): the game time and speed, and three controls in symbols only (docs/HOUSE-RULES.md
 * 0b): pause or play, slower, faster. The keys do the same: P or Space, [ and ]. A placeholder like the rest of the
 * HUD, plain.
 *
 * @module
 */
import { nextSpeed, type Clock } from '../rules/clock';

/** The game time as m:ss. */
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

/** Makes the plate in `host` acting on `clock`, and listens for its keys; returns its update for each frame. */
export function clockPlate(host: HTMLElement, clock: Clock): { update(time: number, isLost: boolean): void } {
  host.innerHTML = '<span class="time"></span><button class="play" tabindex="-1"></button><button class="slower" tabindex="-1">«</button><button class="faster" tabindex="-1">»</button>';
  const time = host.querySelector<HTMLElement>('.time')!, play = host.querySelector<HTMLElement>('.play')!;
  const act = (what: string) => {
    if (what === 'play') clock.isPaused = !clock.isPaused;
    if (what === 'slower') clock.speed = nextSpeed(clock.speed, -1);
    if (what === 'faster') clock.speed = nextSpeed(clock.speed, 1);
  };
  // A press, not a click: at once, and never taking the keyboard's focus (Space stays the pause, not the button's).
  host.addEventListener('pointerdown', e => {
    e.preventDefault();
    const b = (e.target as HTMLElement).closest('button');
    if (b) act(b.className);
  });
  window.addEventListener('keydown', e => {
    if (e.code === 'KeyP' || e.code === 'Space') { e.preventDefault(); act('play'); }
    if (e.code === 'BracketLeft') act('slower');
    if (e.code === 'BracketRight') act('faster');
  });
  return {
    update(t, isLost) {
      // Written only when it changes (a second, a speed, a pause): no style or layout work on the other frames.
      const shown = `${mmss(t)}  ×${clock.speed}`, symbol = clock.isPaused && !isLost ? '▶' : '❚❚';
      if (time.textContent !== shown) time.textContent = shown;
      if (play.textContent !== symbol) play.textContent = symbol;
    },
  };
}
