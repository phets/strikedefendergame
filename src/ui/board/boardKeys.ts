/**
 * The keys of the panels on the wall's screen (in the strike video game; boardPanels.ts), listeners of src/ui/keymap.ts,
 * and what each panel's choices act on. The pause's and the graphics' keys are the old panels' (they were in
 * src/ui/pausePanel.ts and src/ui/graphicsPanel.ts, gone with those panels): Escape opens the pause, G opens and closes
 * the graphics (modal: the owner, 2026-12-04). The result's are new (the lead's defaults, 2026-12-12): Enter again, M the
 * map, N the next mission.
 *
 * @module
 */
import type { Rung } from '../../render/core/quality';
import type { KeyListener } from '../keymap';

/** What the pause panel's choices do and read. */
export interface PauseActions {
  /** The volume, 0 to 1, and the mute (src/audio/audio.ts keeps them). */
  volume(): number;
  setVolume(v: number): void;
  isMuted(): boolean;
  setMuted(isMuted: boolean): void;
  /** Holds the game (the panel opening) and lets it run (go on). */
  hold(): void;
  resume(): void;
  /** Back to the chapter; the mission again. */
  chapter(): void;
  again(): void;
}

/** What the graphics panel's choices act on: the settings held and setting them, the stats overlay, the live numbers,
 * and holding the game while it is open. */
export interface GraphicsActions {
  get(): Rung;
  /** Puts `r` in; resolves once it is (its pipelines built). */
  set(r: Rung): Promise<void> | void;
  stats(): boolean;
  setStats(on: boolean): void;
  /** The last frame's GPU time (null without timestamps), the frames' average time, ms, and the picture's size, px. */
  live(): { gpuMs: number | null; cpuMs: number; w: number; h: number };
  hold(): void;
  release(): void;
}

/** Where the arrow key `code` moves the keyboard's focus from `focus` among `n` choices (round the end), or null for
 * another key. */
export function focusAfter(code: string, focus: number, n: number): number | null {
  if (code === 'ArrowRight' || code === 'ArrowDown') return (focus + 1) % n;
  if (code === 'ArrowLeft' || code === 'ArrowUp') return (focus + n - 1) % n;
  return null;
}

/** What the pause panel's keys move: whether it is open, its opening, the choice in focus (of `count`, in the arrow
 * keys' order), whether that is the volume's scale, the volume's step, a choice's press and release, and its redraw. */
interface PauseKeyParts {
  isOpen(): boolean;
  open(willOpen: boolean): void;
  focus(): number;
  setFocus(k: number): void;
  count: number;
  isLeverAt(k: number): boolean;
  stepVolume(by: 1 | -1): void;
  pressAt(k: number): void;
  release(): void;
  redraw(): void;
}

/** The pause panel's keys: Escape opens it when nothing before it took the key (src/ui/keymap.ts); while it is open
 * every key is its own: Escape, Space and P close it, the arrows move the focus, - and = step the volume when it is in
 * focus, Enter presses the choice in focus. */
export function pauseKeys(p: PauseKeyParts): KeyListener {
  return {
    down(e) {
      if (!p.isOpen()) { if (e.code === 'Escape') p.open(true); return false; }
      e.preventDefault();
      const at = p.focus(), moved = focusAfter(e.code, at, p.count);
      if (e.code === 'Escape' || e.code === 'Space' || e.code === 'KeyP') p.open(false);
      else if (moved !== null) p.setFocus(moved);
      else if ((e.code === 'Minus' || e.code === 'Equal') && p.isLeverAt(at)) p.stepVolume(e.code === 'Equal' ? 1 : -1);
      else if (e.code === 'Enter' && !e.repeat) p.pressAt(at);
      p.redraw();
      return true;
    },
    up(e) { if (e.code === 'Enter') p.release(); },
  };
}

/** The graphics panel's keys: G opens and closes it (not typed in a field, held or with Ctrl or Meta, and not over the
 * open pause panel: `isPauseOpen`); while it is open every key is its own, Escape closing it. */
export function graphicsKeys(p: { isOpen(): boolean; open(willOpen: boolean): void; isPauseOpen(): boolean }): KeyListener {
  return {
    down(e) {
      if (e.code === 'KeyG' && !e.repeat && !e.ctrlKey && !e.metaKey && !(e.target as HTMLElement | null)?.closest?.('input, textarea')) {
        if (!p.isOpen() && p.isPauseOpen()) return false;
        p.open(!p.isOpen());
        return true;
      }
      if (!p.isOpen()) return false;
      e.preventDefault();
      if (e.code === 'Escape') p.open(false);
      return true;
    },
  };
}

/** The result's keys while it is on the screen (`isShown`): Enter plays the mission again, M goes back to the map, N
 * plays the next mission where there is one (`press` with the word's id); taken only then, and never held or with
 * Ctrl, Meta or Alt. */
export function resultKeys(p: { isShown(): boolean; has(id: string): boolean; press(id: string): void }): KeyListener {
  const BY_CODE: Readonly<Record<string, string>> = { Enter: 'again', NumpadEnter: 'again', KeyM: 'map', KeyN: 'next' };
  return {
    down(e) {
      const id = BY_CODE[e.code];
      if (!id || !p.isShown() || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !p.has(id)) return false;
      e.preventDefault();
      p.press(id);
      return true;
    },
  };
}
