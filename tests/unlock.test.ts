/**
 * The map room's unlock sound: each recorded part at its moment of the room's beat, the event's own beat followed.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { UNLOCK } from '../src/ui/table/room';
import { beatOf, unlockCuesOf, UNLOCK_BEAT } from '../src/audio/unlock';

describe('the unlock sound', () => {
  it('keeps to the room\'s beat by default', () => {
    expect(UNLOCK_BEAT).toMatchObject({ lock: UNLOCK.lock, lamp: UNLOCK.lamp, sheet: UNLOCK.sheet, board: UNLOCK.board });
  });
  it('follows the beat the event carries', () => {
    const b = beatOf({ chapter: 'c', beat: { lock: [0.2, 1], lamp: [0.4, 1.5], sheet: [1, 2], board: 3.4 } });
    expect(unlockCuesOf(b).map(c => c.at)).toEqual([0.2, 1, 0.4, 1, 3.4]);
    expect(beatOf({ chapter: 'c' })).toBe(UNLOCK_BEAT);
  });
  it('plays only recordings, quietly', () => {
    for (const c of unlockCuesOf()) expect(c.gain).toBeLessThanOrEqual(0.25);
  });
});
