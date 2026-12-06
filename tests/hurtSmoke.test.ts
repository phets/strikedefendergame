/**
 * The video game's tests: the smoke of a hurt vehicle (src/render/units/hurtSmoke.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { deckAt, HURT, HURT_CUTS, hurtStageOf, layHurtStream } from '../src/render/units/hurtSmoke';
import { WIND } from '../src/render/units/smokeTuning';
import { sineHash } from '../src/render/hash';
import type { UnitPose } from '../src/contract/snapshot';

describe('hurtStageOf', () => {
  it('smokes once hurt and burns when nearly dead', () => {
    expect(hurtStageOf(1, 'theirs')).toBe('none');
    expect(hurtStageOf(0.995, 'theirs')).toBe('none');
    expect(hurtStageOf(0.8, 'theirs')).toBe('smoking');
    expect(hurtStageOf(0.6, 'theirs')).toBe('smoking');
    expect(hurtStageOf(0.2, undefined)).toBe('burning');
  });
  it('leaves wrecks to their own fire and ours alone', () => {
    expect(hurtStageOf(0, 'theirs')).toBe('none');
    expect(hurtStageOf(0.2, 'ours')).toBe('none');
  });
  it('takes its cut points from the balance', () => {
    const cuts = balance.column.hurt;
    expect(cuts.burnBelow).toBeLessThan(cuts.smokeBelow);
    expect(hurtStageOf(cuts.smokeBelow - 0.01, 'theirs', cuts)).toBe('smoking');
    expect(hurtStageOf(cuts.burnBelow - 0.01, 'theirs', cuts)).toBe('burning');
    expect(HURT_CUTS).toEqual({ smokeBelow: cuts.smokeBelow, burnBelow: cuts.burnBelow });
  });
});

describe('deckAt', () => {
  it('puts a puff behind the vehicle, further the longer ago it drove past', () => {
    const u = { x: 0, y: 0, heading: 0, speed: 10, body: 10 }, out = [0, 0];
    deckAt(u, 0, out);
    expect(out[0]).toBeCloseTo(0);
    expect(out[1]).toBeCloseTo(-3.5);
    deckAt(u, 2, out);
    expect(out[1]).toBeCloseTo(-3.5 - 10 * HURT.trail * 2);
    deckAt({ ...u, heading: Math.PI / 2 }, 0, out);
    expect(out[0]).toBeCloseTo(-3.5);
  });
});

/** smoke.ts's hurt stream as it was inline (before layHurtStream moved here): the puffs it laid, in order. */
function oldStream(u: UnitPose, time: number, heightAt: (x: number, y: number) => number): number[][] {
  const out: number[][] = [], deck = [0, 0], stage = hurtStageOf(u.health, u.side, HURT_CUTS);
  if (stage === 'none') return out;
  const look = HURT[stage], id = sineHash(u.number, 7);
  for (let k = 0; k < look.puffs; k++) {
    const phase = (time / look.life + k / look.puffs + id) % 1, a = phase * look.life;
    deckAt(u, a, deck);
    const ground = heightAt(deck[0]!, deck[1]!), size = (look.from + (look.to - look.from) * Math.sqrt(phase)) * (0.8 + 0.4 * sineHash(id, k));
    out.push([deck[0]! + WIND[0] * a, deck[1]! + WIND[1] * a, ground + 1.5 + look.rise * a * (1 - phase * 0.35), size, phase * HURT.fade, ...look.colour, look.density, sineHash(id, k + 50), ground]);
  }
  return out;
}

describe('layHurtStream', () => {
  it('lays the very puffs, in the same order, smoke.ts laid inline', () => {
    const heightAt = (x: number, y: number) => 300 + 0.01 * x - 0.02 * y;
    for (const health of [1, 0.8, 0.2]) for (const time of [0, 3.7, 61.25]) {
      const u = { id: 'v1', number: 17, x: 512.5, y: -4830, z: 0, heading: 0.7, speed: 8, body: 7, health, side: 'theirs' } as unknown as UnitPose;
      const now: number[][] = [];
      const stage = layHurtStream(u, time, HURT_CUTS, heightAt, [0, 0], (x, y, z, size, f, c, density, seed, ground) => { now.push([x, y, z, size, f, ...c, density, seed, ground]); });
      expect(stage).toBe(hurtStageOf(health, 'theirs'));
      expect(now).toEqual(oldStream(u, time, heightAt));
    }
  });
});
