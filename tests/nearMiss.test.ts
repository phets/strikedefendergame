/**
 * The video game's tests: the near miss announcement (src/render/nearMiss.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { announceNearMiss, onNearMiss, type NearMiss } from '../src/render/nearMiss';

// A video game: the debris's near miss told to the sound's whoosh (agreed with the sound expert, 2026-11-27).
describe('the near miss announcement', () => {
  it('tells each listener until it unsubscribes', () => {
    const heard: NearMiss[] = [], stop = onNearMiss(e => heard.push(e)), e: NearMiss = { passAt: 12.5, side: -1, from: { x: 1, y: 2, z: 3 } };
    announceNearMiss(e);
    stop();
    announceNearMiss({ ...e, passAt: 40 });
    expect(heard).toEqual([e]);
  });
});
