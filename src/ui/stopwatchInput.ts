/**
 * The battle stopwatch's presses (a video game's HUD; src/ui/stopwatch.ts): the crown pauses and resumes (P, Space);
 * the pusher at two toggles normal and fast (] sets fast, [ normal, sinking the pushers at two and four); the pusher at
 * ten opens the pause panel (Escape is the panel's own key: the pusher only sinks with it). Each press is told to the
 * page (`strike:watch`, for Sound) and stamped, so the watch sinks the part.
 *
 * The presses land on plain buttons laid over the parts' places on the screen (the sound's `data-sound`, the checks'
 * `data-watch`), in a host whose block keeps every press on the watch from the map.
 *
 * @module
 */
import { nextSpeed, toggledSpeed, type Clock } from '../rules/clock';
import { PARTS, type Part } from './stopwatchModel';
import type { KeyListener } from './keymap';

/** What a key does to the watch: the part it sinks, and whether it acts (`act`: as the part's button does), sets fast
 * (`faster`) or only sinks the part (`sink`); `isTaken`: the page's default for the key is stopped. */
interface WatchKey { part: Part; does: 'act' | 'faster' | 'sink'; isTaken?: boolean }

/** The watch's keys by their code. */
const KEYS: Readonly<Record<string, WatchKey>> = {
  KeyP: { part: 'crown', does: 'act', isTaken: true },
  Space: { part: 'crown', does: 'act', isTaken: true },
  BracketLeft: { part: 'slower', does: 'act' },
  BracketRight: { part: 'faster', does: 'faster' },
  Escape: { part: 'menu', does: 'sink' },
};

/** What the key `code` does to the watch, or null. */
export const watchKeyOf = (code: string): WatchKey | null => KEYS[code] ?? null;

/** What pressing `part` does to `clock` (`menu` opens the pause panel): the crown pauses or resumes, the pusher at two
 * toggles normal and fast, the one at four sets normal. */
export function actOn(clock: Clock, part: Part, menu: () => void): void {
  if (part === 'crown') clock.isPaused = !clock.isPaused;
  // (Normal and fast only, one toggle: the pusher at two; ] sets fast and [ normal, whatever was set.)
  if (part === 'faster') clock.speed = toggledSpeed(clock.speed);
  if (part === 'slower') clock.speed = nextSpeed(clock.speed, -1);
  if (part === 'menu') menu();
}

/** The watch's keys (`watchKeyOf`): a key that acts presses its part as its button does (`act`), ] sets fast
 * (`faster`), Escape only sinks the menu pusher (`press`); P and Space keep the page's default from happening. */
export function watchKeys(p: { act(part: Part): void; press(part: Part): void; faster(part: Part): void }): KeyListener {
  return {
    down(e) {
      const k = watchKeyOf(e.code);
      if (!k) return;
      if (k.isTaken) e.preventDefault();
      if (k.does === 'act') p.act(k.part);
      else if (k.does === 'faster') p.faster(k.part);
      else p.press(k.part);
    },
  };
}

/** The watch's presses in `host`, acting on `clock` (`menu` opens the pause panel), its keys listened for until
 * `signal` aborts; each press's time stamped in `pressedAt` (ms, the page's clock). Returns the block over the watch
 * and the buttons over its parts, for the watch to lay over its picture. */
export function watchPresses(host: HTMLElement, clock: Clock, menu: () => void, signal: AbortSignal, pressedAt: Partial<Record<Part, number>>) {
  const press = (part: Part) => { pressedAt[part] = performance.now(); dispatchEvent(new CustomEvent('strike:watch', { detail: { part } })); };
  const act = (part: Part) => { press(part); actOn(clock, part, menu); };
  const block = host.appendChild(document.createElement('div'));
  block.style.cssText = 'position:absolute;pointer-events:auto';
  block.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); });
  // (No button over the pusher at four: one toggle, the pusher at two; [ still sinks it.)
  const buttons = (Object.keys(PARTS) as Part[]).filter(part => part !== 'slower').map(part => {
    const b = host.appendChild(Object.assign(document.createElement('button'), { tabIndex: -1 }));
    b.style.cssText = 'position:absolute;pointer-events:auto;background:none;border:0;padding:0;margin:0;cursor:pointer;outline:none';
    Object.assign(b.dataset, { watch: part, sound: part === 'crown' ? 'watch-crown' : 'watch-pusher' });
    b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); act(part); });
    return { b, part };
  });
  const keys = watchKeys({ act, press, faster: part => { press(part); clock.speed = nextSpeed(clock.speed, 1); } });
  addEventListener('keydown', e => keys.down!(e), { signal });
  return { block, buttons };
}
