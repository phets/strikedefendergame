/**
 * The chapter screen's test hook (a video game's map room, src/ui/table/tableHook.ts): the stand-in set on the window
 * before the screen is built, and the two rehearsed trips run in order on a fake screen (dive, hand-over, rebuild,
 * open), nothing after a dive that did not happen.
 *
 * @module
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Handover } from '../src/game/stage';
import { installTableHook, tripsOf } from '../src/ui/table/tableHook';

/** A screen that logs what the trip asks of it; `dives` whether its dive happens. */
function fakeScreen(dives = true) {
  const log: string[] = [];
  const camera = { at: { x: 1, y: 2 }, az: 0, el: 0.9, dist: 2000 };
  return {
    log,
    screen: {
      dive: async (id: string) => { log.push(`dive ${id}`); return dives ? ({ mission: id, camera, fov: 35, lastFrame: null } as unknown as Handover) : null; },
      handOver: (id: string) => { log.push(`hand over ${id}`); },
      open: async (from: typeof camera) => { log.push(`open from ${from.dist}`); },
      prepare: async () => { log.push('prepare'); },
      memory: () => ({ geometries: 480, textures: 130 }),
    },
  };
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('the table\'s hook', () => {
  it('sets a stand-in on the window, not ready yet', () => {
    vi.stubGlobal('window', {});
    const hook = installTableHook();
    expect(window.__table).toBe(hook);
    expect(hook).toMatchObject({ ready: false, lamp: 'dark', view: 'opening' });
  });
  it('rehearses a trip: the dive, the hand-over, the way back, and the counts after it', async () => {
    const f = fakeScreen(), got = await tripsOf(f.screen).trip('geisa-town');
    expect(f.log).toEqual(['dive geisa-town', 'hand over geisa-town', 'open from 2000']);
    expect(got).toMatchObject({ geometries: 480, textures: 130 });
    expect(got!.backMs).toBeGreaterThanOrEqual(0);
  });
  it('rehearses the rebuild behind the result, its frames timed meanwhile', async () => {
    vi.stubGlobal('requestAnimationFrame', (f: (n: number) => void) => setTimeout(() => f(performance.now()), 1));
    const f = fakeScreen(), got = await tripsOf(f.screen).prepareTrip('geisa-town');
    expect(f.log).toEqual(['dive geisa-town', 'hand over geisa-town', 'prepare', 'open from 2000']);
    expect(got).toMatchObject({ prepareMs: expect.any(Number), openMs: expect.any(Number) });
  });
  it('does nothing more when the dive does not happen', async () => {
    const f = fakeScreen(false), trips = tripsOf(f.screen);
    expect(await trips.trip('geisa-town')).toBeNull();
    expect(await trips.prepareTrip('geisa-town')).toBeNull();
    expect(f.log).toEqual(['dive geisa-town', 'dive geisa-town']);
  });
});
