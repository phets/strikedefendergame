/**
 * A world built behind the page's frames (a video game; src/game/worldBuild.ts): its work yields once a frame's slice
 * is spent, its parts are built in order and freed last first, and a pick moving on stops it with everything built
 * freed.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { createFrameSlicer, buildWorld, type WorldPart } from '../src/game/worldBuild';

const place = { area: 'geisa', patch: 'patch-geisa' };

/** A fake clock and frames: `work(ms)` spends time, each frame waited for is counted. */
function fakePage() {
  const page = { t: 0, frames: 0 };
  return { page, now: () => page.t, wait: async () => { page.frames += 1; }, work: (ms: number) => { page.t += ms; } };
}

describe('the slicer', () => {
  it('yields a frame once the slice is spent, and not before', async () => {
    const f = fakePage(), s = createFrameSlicer(new AbortController().signal, 4, f.now, f.wait);
    for (let k = 0; k < 10; k += 1) { f.work(1); await s.step(); }
    expect(f.page.frames).toBe(2);
    expect(s.longest()).toBe(4);
  });

  it('rejects once stopped', async () => {
    const scope = new AbortController(), s = createFrameSlicer(scope.signal);
    scope.abort();
    await expect(s.step()).rejects.toThrow();
  });
});

/** A part that spends `pieces` ms in 1 ms pieces, logging what is built and freed. */
const part = (name: string, log: string[], pieces = 3, weight = 1): WorldPart<string, Record<string, string>> => ({
  weight,
  async build(s) { for (let k = 0; k < pieces; k += 1) { clock.work(1); await s.step(); } log.push(`+${name}`); return name; },
  dispose: made => { log.push(`-${made}`); },
});
let clock = fakePage();

describe('a world of parts', () => {
  it('builds its parts in order, hands each the ones before, and reports its progress', async () => {
    clock = fakePage();
    const log: string[] = [], seen: string[][] = [];
    const ground = part('ground', log, 3, 1), trees = part('trees', log, 3, 3);
    const w = buildWorld(place, { ground, trees: { ...trees, build: async (s, before) => { seen.push(Object.keys(before)); return trees.build(s, before); } } }, new AbortController().signal, { now: clock.now, wait: clock.wait });
    expect(w.isReady()).toBe(false);
    await w.ready;
    expect(log).toEqual(['+ground', '+trees']);
    expect(seen).toEqual([['ground']]);
    expect(w.isReady()).toBe(true);
    expect(w.progress()).toBe(1);
    expect(w.parts()).toEqual({ ground: 'ground', trees: 'trees' });
    w.dispose();
    expect(log.slice(2)).toEqual(['-trees', '-ground']);
    expect(w.isReady()).toBe(false);
  });

  it('stops when the pick moves on, freeing what was built, and its ready rejects', async () => {
    clock = fakePage();
    const log: string[] = [], scope = new AbortController();
    const w = buildWorld(place, { ground: part('ground', log, 1), trees: part('trees', log, 40), houses: part('houses', log) }, scope.signal, { budgetMs: 4, now: clock.now, wait: async () => { clock.page.frames += 1; if (clock.page.frames === 3) scope.abort(); } });
    await expect(w.ready).rejects.toThrow();
    expect(log).toEqual(['+ground', '-ground']);
    expect(w.isReady()).toBe(false);
    expect(w.progress()).toBe(0);
  });

  it('frees the parts built when one fails', async () => {
    clock = fakePage();
    const log: string[] = [];
    const broken: WorldPart<string, Record<string, string>> = { weight: 1, build: () => Promise.reject(new Error('no trees')), dispose: () => {} };
    const w = buildWorld(place, { ground: part('ground', log), trees: broken }, new AbortController().signal, { now: clock.now, wait: clock.wait });
    await expect(w.ready).rejects.toThrow('no trees');
    expect(log).toEqual(['+ground', '-ground']);
  });
});
