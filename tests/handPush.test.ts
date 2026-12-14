/**
 * A slide pushed onto the projector's glass by a hand (in the strike video game, src/ui/board/handPush.ts; the owner,
 * 2026-12-14: "slide it in quickly and the adjust its position to the final one. The initial error in positioning
 * should vary slightly from animation to animation."): a quick push to a firm stop off its place, a pause, one
 * correction (the owner's reference: laid on one side first, the other lifted and let fall); the errors fresh each
 * push, seeded for the tests.
 *
 * @module
 */
import { afterEach, describe, expect, it } from 'vitest';
import { FALL, HAND, handPushAt, handS, newHandError, seedHands } from '../src/ui/board/handPush';

const PUSH_S = 0.2, TRAVEL = 1.05, TURN0 = 0.014;

describe('a hand pushing a slide on', () => {
  afterEach(() => seedHands(null));
  it('draws a fresh error each push, within its ranges, the same ones from the same seed', () => {
    seedHands(7);
    const a = [newHandError(), newHandError(), newHandError()];
    seedHands(7);
    expect([newHandError(), newHandError(), newHandError()]).toEqual(a);
    expect(new Set(a.map(e => e.along)).size).toBe(3);
    for (const e of a) {
      expect(Math.abs(e.along)).toBeGreaterThanOrEqual(HAND.along[0]); expect(Math.abs(e.along)).toBeLessThanOrEqual(HAND.along[1]);
      expect(Math.abs(e.across)).toBeLessThanOrEqual(HAND.across[1]);
      expect(Math.abs(e.turn)).toBeLessThan((1 * Math.PI) / 180);
      expect(e.pauseS).toBeGreaterThanOrEqual(0.08); expect(e.pauseS).toBeLessThanOrEqual(0.15);
      expect(e.fixS).toBeGreaterThanOrEqual(0.15); expect(e.fixS).toBeLessThanOrEqual(0.25);
    }
  });
  it('pushes at full speed to a firm stop on its error, holds still, then squares it in one correction', () => {
    seedHands(3);
    for (let k = 0; k < 20; k++) {
      const e = newHandError(), frames = Array.from({ length: Math.ceil(handS(PUSH_S, e) * 240) + 2 }, (_, j) => handPushAt(j / 240, TRAVEL, TURN0, PUSH_S, e));
      // (The push: always toward its landing, never past it; its last frames' speed falling, not its first.)
      const push = frames.filter((_, j) => j / 240 < PUSH_S);
      for (let j = 1; j < push.length; j++) expect(push[j]!.x).toBeLessThan(push[j - 1]!.x);
      expect(push.every(f => f.x >= e.along - 1e-12)).toBe(true);
      expect(push[1]!.x - push[2]!.x).toBeCloseTo(push[0]!.x - push[1]!.x, 9);
      // (Landed off by the error, still through the pause.)
      // (Laid on lifted, the lifted side let fall flat by FALL.s, held still through the pause.)
      expect(push.every(f => f.lift >= FALL.to && f.lift <= FALL.from)).toBe(true);
      expect(handPushAt(PUSH_S, TRAVEL, TURN0, PUSH_S, e)).toMatchObject({ x: e.along, y: e.across, turn: e.turn, lift: FALL.to, isDone: false });
      expect(handPushAt(PUSH_S + FALL.s, TRAVEL, TURN0, PUSH_S, e)).toMatchObject({ x: e.along, lift: 0 });
      expect(handPushAt(PUSH_S + FALL.s + e.pauseS * 0.99, TRAVEL, TURN0, PUSH_S, e)).toMatchObject({ x: e.along, y: e.across, turn: e.turn, lift: 0 });
      // (One correction: each of x, y and the turn moves one way only, from the error to 0, and stays there.)
      const fix = frames.filter((_, j) => j / 240 >= PUSH_S + FALL.s);
      for (const key of ['x', 'y', 'turn'] as const) {
        const v = fix.map(f => f[key] * Math.sign(e[key === 'x' ? 'along' : key === 'y' ? 'across' : 'turn']));
        for (let j = 1; j < v.length; j++) { expect(v[j]!).toBeLessThanOrEqual(v[j - 1]! + 1e-12); expect(v[j]!).toBeGreaterThanOrEqual(0); }
      }
      expect(frames.at(-1)).toEqual({ x: 0, y: 0, turn: 0, lift: 0, isDone: true });
    }
  });
});
