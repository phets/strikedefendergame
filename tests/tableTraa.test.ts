/**
 * The operations room's TRAA switch (a video game's map room, src/ui/table/tableTraa.ts): on at rest, held off (FXAA)
 * while the camera moves over a laid world, through the dive's landing, or by the graphics panel.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { isHeldOff } from '../src/ui/table/tableTraa';

/** The room at rest: TRAA on, no world laid in, the lamp's full share. */
const REST = { isOn: true, worldFade: 0, isWorldDue: false, lampShare: 1 } as const;

describe('the ops room\'s TRAA switch', () => {
  it('is on at rest, and while the camera moves over the room with no world laid in', () => {
    expect(isHeldOff(REST)).toBe(false);
    expect(isHeldOff({ ...REST, isWorldDue: true })).toBe(false);
  });
  it('keeps on over a laid world while the camera stands still', () => {
    expect(isHeldOff({ ...REST, worldFade: 1 })).toBe(false);
  });
  it('is held off while the camera moves over a laid world, through the landing, or by the panel', () => {
    expect(isHeldOff({ ...REST, worldFade: 0.3, isWorldDue: true })).toBe(true);
    expect(isHeldOff({ ...REST, lampShare: 0.6 })).toBe(true);
    expect(isHeldOff({ ...REST, isOn: false })).toBe(true);
  });
});
