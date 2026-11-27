/**
 * The map room's unlock (a video game's audio): a chapter's sand table opening in the 1985 bunker map room (src/ui/table,
 * announced as the page event `strike:unlock`, its `detail.beat` the moments, else room.ts UNLOCK's). Recorded clips
 * (src/audio/clips/CREDITS.md), quiet, a moment of reward:
 * - the brass padlock's shackle springs;
 * - the lock lands on the concrete floor;
 * - the hanging lamp's switch clicks;
 * - the canvas dust sheet is pulled off;
 * - the wall board's lock clacks.
 * The paint's sweep is silent. It plays on the panel bus, under the music.
 *
 * @module
 */
import { playClip } from './clips';

/** The beat's moments, s from the event (the UI's `detail.beat`; room.ts UNLOCK). */
export interface UnlockBeat { lock: readonly [number, number]; lamp: readonly [number, number]; sheet: readonly [number, number]; board: number }

/** The beat as room.ts UNLOCK has it, when the event carries none. */
export const UNLOCK_BEAT: UnlockBeat = { lock: [0.15, 0.8], lamp: [0.35, 1.45], sheet: [0.9, 1.9], board: 3.2 };

/** What sounds when: clip, s from the event, level and playback rate. */
export function unlockCuesOf(beat: UnlockBeat = UNLOCK_BEAT): { clip: string; at: number; gain: number; rate: number }[] {
  return [
    { clip: 'unlock-shackle', at: beat.lock[0], gain: 0.22, rate: 1 },
    // The lock landing on concrete: a knock taken down, a heavy small thing.
    { clip: 'unlock-drop', at: beat.lock[1], gain: 0.2, rate: 0.7 },
    { clip: 'unlock-switch', at: beat.lamp[0], gain: 0.16, rate: 1 },
    // The sheet: the soft whoosh (a car's pass, high-passed), slowed and quiet, as canvas pulled away.
    { clip: 'whoosh', at: beat.sheet[0], gain: 0.12, rate: 0.75 },
    { clip: 'unlock-board', at: beat.board, gain: 0.2, rate: 0.9 },
  ];
}

/** The beat in an event's `detail`, else UNLOCK_BEAT. */
export function beatOf(detail: unknown): UnlockBeat {
  const b = (detail as { beat?: Partial<UnlockBeat> } | null)?.beat;
  const pair = (v: unknown, d: readonly [number, number]) => (Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) ? [v[0], v[1]] as const : d);
  return b ? { lock: pair(b.lock, UNLOCK_BEAT.lock), lamp: pair(b.lamp, UNLOCK_BEAT.lamp), sheet: pair(b.sheet, UNLOCK_BEAT.sheet), board: Number.isFinite(b.board) ? Number(b.board) : UNLOCK_BEAT.board } : UNLOCK_BEAT;
}

/** Plays the unlock's beat into `out`, from now. */
export function unlockSound(ctx: BaseAudioContext, out: AudioNode, beat: UnlockBeat = UNLOCK_BEAT): void {
  const t0 = ctx.currentTime + 0.02;
  for (const c of unlockCuesOf(beat)) playClip(ctx, out, c.clip, { t: t0 + c.at, gain: c.gain, rate: c.rate, isTight: true });
}
