/**
 * The map room's unlock sound: each part keeps to its moment of the room's beat.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { UNLOCK } from '../src/ui/table/room';
import { UNLOCK_SOUND_S } from '../src/audio/unlock';

describe('the unlock sound', () => {
  it('sounds each part inside its moment of the beat', () => {
    for (const at of UNLOCK_SOUND_S.lock) expect(at >= UNLOCK.lock[0] && at <= UNLOCK.lock[1]).toBe(true);
    expect(UNLOCK_SOUND_S.lamp).toBe(UNLOCK.lamp[0]);
    expect(UNLOCK_SOUND_S.sheet).toBe(UNLOCK.sheet[0]);
    expect(UNLOCK_SOUND_S.paint).toBe(UNLOCK.paint[0]);
    expect(UNLOCK_SOUND_S.board).toBe(UNLOCK.board);
  });
});
