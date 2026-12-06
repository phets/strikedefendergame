/**
 * The chapter screen's dive curves (a video game's map room, src/ui/table/tableDive.ts): the dive starts as the table
 * and lands as the battle (the real ground's heights, no flags, the world's own sun, the battle's tilt-shift), the way
 * back starts where the dive ends and ends where it began, each eased, the landing only in the dive's last part, and
 * nothing made a step.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { EXAGGERATION } from '../src/ui/table/relief';
import { DIVE_S, diveStep, diveStepOf, riseStep, WOODS_FINAL } from '../src/ui/table/tableDive';
import { TILT } from '../src/ui/table/tableUniforms';

const table = { exaggeration: EXAGGERATION, flags: 1, lamp: 1, blurPx: TILT.table };
const battle = { exaggeration: 1, flags: 0, lamp: 0, blurPx: TILT.battle };

describe('the dive', () => {
  it('starts as the table and lands as the battle; the way back the other way round', () => {
    const s = diveStepOf();
    expect(s).toEqual(table);
    expect({ ...diveStep(0, s) }).toEqual(table);
    // (Within a rounding: the landing's share at u = 1 comes out a hair under 1, as it always has.)
    diveStep(1, s);
    for (const k of ['exaggeration', 'flags', 'lamp', 'blurPx'] as const) expect(s[k]).toBeCloseTo(battle[k], 12);
    expect({ ...riseStep(0, s) }).toEqual(battle);
    expect({ ...riseStep(1, s) }).toEqual(table);
  });
  it('flattens only after its first part, hides the flags in its first half, and lands only over its last 0.8 s', () => {
    const s = diveStepOf();
    diveStep(0.55, s);
    expect(s.exaggeration).toBe(EXAGGERATION);
    expect(s.flags).toBe(0);
    expect(s.lamp).toBe(1);
    diveStep(1 - 0.8 / DIVE_S, s);
    expect(s.lamp).toBe(1);
    diveStep(1 - 0.4 / DIVE_S, s);
    expect(s.lamp).toBeCloseTo(0.5, 12);
    expect(s.blurPx).toBeCloseTo((TILT.table + TILT.battle) / 2, 12);
  });
  it('moves the same way all through, writing into the step it is given', () => {
    const s = diveStepOf();
    let last = { ...s };
    for (let k = 1; k <= 100; k++) {
      expect(diveStep(k / 100, s)).toBe(s);
      expect(s.exaggeration).toBeLessThanOrEqual(last.exaggeration);
      expect(s.flags).toBeLessThanOrEqual(last.flags);
      expect(s.lamp).toBeLessThanOrEqual(last.lamp);
      last = { ...s };
    }
    expect(WOODS_FINAL).toBeGreaterThan(1 - 0.8 / DIVE_S);
  });
});
