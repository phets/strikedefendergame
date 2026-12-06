/**
 * The stopwatch's sounds (a video game's audio): the 3D pocket stopwatch that keeps the battle's clock (the UI's,
 * branch feat/stopwatch). Its escapement ticks quietly while the clock runs, once per second of battle time, so a faster
 * speed quickens it (at most 4 ticks a real second). It is silent while paused. The crown clicks firmly (pause or
 * resume) and the pushers lightly (faster, slower, the panel). The last 5 s of the next-wave countdown tick softly and a
 * little higher. Presses arrive as the page event `strike:watch`, so neither side calls the other. The sounds are
 * recorded clips (src/audio/clips/CREDITS.md), all well under the radio and the explosions. With no watch on the page
 * (no hit area `data-sound="watch-…"`, no event yet) the escapement is silent: no ticking clock without a watch.
 *
 * @module
 */
import { playClip } from './clips';
import { onStrike, type StrikeEvents } from '../contract/events';

/** A stopwatch event's part, as the page event `strike:watch` names it. */
export type WatchPart = 'crown' | 'faster' | 'slower' | 'menu' | 'countdown';

/** The clip and level a part sounds as, or null for a part with no sound. */
export function watchSoundOf(part: string, seconds?: number): { clip: string; gain: number; rate: number } | null {
  switch (part) {
    case 'crown': return { clip: 'watch-crown', gain: 0.22, rate: 0.85 };
    case 'faster': case 'slower': case 'menu': return { clip: 'watch-pusher', gain: 0.14, rate: 1.1 };
    // Each second nearer the wave a little higher: 5 s at 1.2, 1 s at 1.4.
    case 'countdown': return { clip: 'watch-tick', gain: 0.16, rate: 1.2 + 0.05 * (5 - Math.max(1, Math.min(5, Number(seconds) || 5))) };
    default: return null;
  }
}

/** The running tick's level. */
export const TICK_GAIN = 0.07;

/** The least real time between two running ticks, s (at ×8 the escapement would chatter). */
export const TICK_GAP_S = 0.25;

/** Whether the escapement ticks between battle times `fromT` and `toT`: a whole battle second crossed while running. */
export function ticksBetween(fromT: number, toT: number, isPaused: boolean): boolean {
  return !isPaused && toT > fromT && Math.floor(toT) > Math.floor(fromT);
}

/** The stopwatch's sound: the page event heard, the escapement ticked each frame. */
export class WatchSound {
  private lastTickAt = -Infinity;
  private take = 0;
  private hasWatch = false;

  /** Listens to the page's `strike:watch` events on `target`; `out` gives the context and the bus once started. */
  constructor(private readonly out: () => { ctx: BaseAudioContext; bus: AudioNode } | null, target: EventTarget = window, private readonly note: (name: string) => void = () => {}, private readonly isWatchShown: () => boolean = () => typeof document !== 'undefined' && document.querySelector('[data-sound^="watch-"]') !== null) {
    onStrike('strike:watch', detail => {
      this.hasWatch = true;
      const d: Partial<StrikeEvents['strike:watch']> = detail ?? {};
      this.press(String(d.part ?? ''), d.seconds);
    }, { target });
  }

  /** Plays part `part`'s sound (`seconds` left, for the countdown). */
  press(part: string, seconds?: number): void {
    const o = this.out(), s = watchSoundOf(part, seconds);
    if (!o || !s) return;
    if (playClip(o.ctx, o.bus, s.clip, { gain: s.gain, rate: s.rate, isTight: true })) this.note(`watch:${part}`);
  }

  /** Hears a frame: ticks if a battle second passed from `fromT` to `toT` while running. */
  hear(fromT: number, toT: number, isPaused: boolean): void {
    const o = this.out();
    if (!o || !ticksBetween(fromT, toT, isPaused) || o.ctx.currentTime - this.lastTickAt < TICK_GAP_S) return;
    if (!this.hasWatch && !this.isWatchShown()) return;
    this.lastTickAt = o.ctx.currentTime;
    // The escapement's tick and tock: alternate takes, the tock a shade lower.
    this.take = (this.take + 1) % 2;
    if (playClip(o.ctx, o.bus, 'watch-tick', { gain: TICK_GAIN, rate: this.take ? 1 : 0.94, isTight: true })) this.note('watch:tick');
  }
}
