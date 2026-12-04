/**
 * What the pause panel's controls do (a video game's menu in play, src/ui/pausePanel.ts): the sound's volume and mute
 * are the audio's own (src/audio/audio.ts keeps them in this browser); the picture's level is one of three rungs of
 * the look's settings (src/render/look/quality.ts), held by the page's `rung` parameter, which the look reads
 * when it starts: so choosing a level loads the page again, and with it the mission; leaving for the chapter and
 * playing the mission again load the page too where the page was opened on a mission (`?mission`); from the sand
 * table they go back to it on the same page (src/game/outerLoop.ts).
 *
 * @module
 */
import type { Clock } from '../rules/clock';
import type { PauseActions } from '../ui/pausePanel';

/** The rung for each of the panel's levels (low, medium, high): a laptop's integrated graphics', the middle (no
 * shadows, the plain ground), the full look. */
export const LEVEL_RUNGS: readonly number[] = [5, 3, 0];

/** The panel's level (0 low, 1 medium, 2 high) held by the page's address `search`: the level whose rung is nearest the
 * address's, the full look (high) while it holds none (nothing chooses by itself: the owner, 2026-12-04). */
export function levelOf(search: string): number {
  const held = new URLSearchParams(search).get('rung');
  if (held === null || !Number.isFinite(Number(held))) return LEVEL_RUNGS.length - 1;
  return LEVEL_RUNGS.reduce((best, r, k) => (Math.abs(r - Number(held)) < Math.abs(LEVEL_RUNGS[best]! - Number(held)) ? k : best), 0);
}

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
    level: () => levelOf(location.search),
    setLevel: k => { location.href = addressWith(location.href, 'rung', String(LEVEL_RUNGS[k] ?? 0)); },
    hold: () => { clock.isPaused = true; },
    resume: () => { clock.isPaused = false; },
    chapter: () => { if (leave) leave.chapter(); else location.href = addressWith(location.href, 'mission', null); },
    again: () => { if (leave) leave.again(); else location.reload(); },
  };
}
