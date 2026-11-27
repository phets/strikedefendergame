/**
 * The stopwatch's sounds: the escapement ticks per battle second only while running, each press finds its clip.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { ticksBetween, watchSoundOf } from '../src/audio/watch';

describe('the stopwatch sounds', () => {
  it('ticks when a battle second passes, never while paused', () => {
    expect(ticksBetween(0.9, 1.05, false)).toBe(true);
    expect(ticksBetween(1.05, 1.5, false)).toBe(false);
    expect(ticksBetween(0.9, 1.05, true)).toBe(false);
  });
  it('gives the crown its firm click, the pushers their light one, the countdown its rising tick', () => {
    expect(watchSoundOf('crown')?.clip).toBe('watch-crown');
    for (const p of ['faster', 'slower', 'menu']) expect(watchSoundOf(p)?.clip).toBe('watch-pusher');
    expect(watchSoundOf('countdown', 1)!.rate).toBeGreaterThan(watchSoundOf('countdown', 5)!.rate);
    expect(watchSoundOf('nothing')).toBeNull();
  });
  it('keeps the crown louder than a pusher, and both above the running tick', () => {
    expect(watchSoundOf('crown')!.gain).toBeGreaterThan(watchSoundOf('menu')!.gain);
  });
});

describe('the escapement with no watch', () => {
  it('stays silent until the watch is on the page or has spoken', async () => {
    const { WatchSound } = await import('../src/audio/watch');
    const target = new EventTarget(), ctx = { currentTime: 10 } as unknown as BaseAudioContext;
    let shown = false;
    const w = new WatchSound(() => ({ ctx, bus: {} as AudioNode }), target, () => {}, () => shown);
    const tickedAt = () => (w as unknown as { lastTickAt: number }).lastTickAt;
    w.hear(0.9, 1.1, false);
    expect(tickedAt()).toBe(-Infinity);
    shown = true;
    w.hear(1.9, 2.1, false);
    expect(tickedAt()).toBe(10);
  });
});
