/**
 * The battle's readiness check (in the strike video game; src/render/core/drawReady.ts): the battle never starts while a
 * pipeline its frame draws is still being made.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { untilDrawable, type ReadyProbe } from '../../src/render/core/drawReady';

/** A stand-in GPU compiler: the pipelines asked for, each made only when `finish` is called. */
function compiler() {
  const pending: (() => void)[] = [];
  return { ask: () => new Promise<void>(done => pending.push(done)), finish: () => { for (const done of pending.splice(0)) done(); }, waiting: () => pending.length };
}

describe('untilDrawable', () => {
  it('waits while a frame passes over a draw, and settles on the first whole frame', async () => {
    const gpu = compiler();
    // The ground's pipeline made by the compiler two frames after it was asked for.
    let groundMade = false, asked = false, framesSinceAsk = 0;
    const probe: ReadyProbe = (made, skipped) => {
      if (groundMade) return;
      skipped.add('ground');
      if (!asked) { asked = true; made.push(gpu.ask().then(() => { groundMade = true; })); }
    };
    let settled = false;
    const done = untilDrawable(probe, async () => { framesSinceAsk++; }).then(r => { settled = true; return r; });
    await Promise.resolve();
    expect(settled).toBe(false);
    expect(gpu.waiting()).toBe(1);
    gpu.finish();
    const r = await done;
    expect(r).toEqual({ frames: 2, lacking: 1 });
    expect(framesSinceAsk).toBe(1);
  });

  it('keeps waiting on a pipeline made elsewhere (no promise of its own) until it is ready', async () => {
    let readyAt = 4, frame = 0;
    const probe: ReadyProbe = (_made, skipped) => { if (frame < readyAt) skipped.add('river'); };
    const r = await untilDrawable(probe, async () => { frame++; });
    expect(r.frames).toBe(readyAt + 1);
    expect(frame).toBe(readyAt);
    readyAt = 0;
  });

  it('settles at once when the warm-up left nothing to make', async () => {
    let nexts = 0;
    expect(await untilDrawable(() => {}, async () => { nexts++; })).toEqual({ frames: 1, lacking: 0 });
    expect(nexts).toBe(0);
  });

  it('stops when its signal is aborted', async () => {
    const stop = new AbortController();
    const probe: ReadyProbe = (_m, skipped) => { skipped.add('x'); };
    const r = untilDrawable(probe, async () => { stop.abort(); }, stop.signal);
    await expect(r).rejects.toThrow();
  });
});
