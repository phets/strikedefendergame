/**
 * What the pause panel's controls do (a video game's menu in play, src/ui/pausePanel.ts): the sound's volume and mute
 * are the audio's own (src/audio/audio.ts keeps them in this browser); the picture's settings are the graphics
 * panel's (G, src/ui/graphicsPanel.ts). Leaving for the chapter and
 * playing the mission again load the page again where the page was opened on a mission (`?mission`); from the sand
 * table they go back to it on the same page (src/game/outerLoop.ts).
 *
 * @module
 */
import type { Clock } from '../rules/clock';
import type { PauseActions } from '../ui/board/boardKeys';

/** The page's address with parameter `name` set to `value` (taken out when null). */
export function addressWith(href: string, name: string, value: string | null): string {
  const u = new URL(href);
  if (value === null) u.searchParams.delete(name); else u.searchParams.set(name, value);
  return u.href;
}

/** The panel's actions over the game's sound and clock; leaving for the chapter and playing again by `leave` where the
 * battle runs on the sand table's page (src/game/outerLoop.ts), else by loading the page again. */
export function pauseActionsOf(sound: { readonly volume: number; setVolume(v: number): void; readonly isMuted: boolean; setMuted(m: boolean): void }, clock: Clock, leave?: { chapter(): void; again(): void }): PauseActions {
  return {
    volume: () => sound.volume, setVolume: v => sound.setVolume(v), isMuted: () => sound.isMuted, setMuted: m => sound.setMuted(m),
    hold: () => { clock.isPaused = true; },
    resume: () => { clock.isPaused = false; },
    chapter: () => { if (leave) leave.chapter(); else location.href = addressWith(location.href, 'mission', null); },
    again: () => { if (leave) leave.again(); else location.reload(); },
  };
}
