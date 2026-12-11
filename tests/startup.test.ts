/**
 * The page's start behind the splash (src/game/startup.ts): idle until begun, starting until ready, ready once.
 *
 * @module
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

/** A fresh copy of the module (its phase is the page's). */
const fresh = async () => { vi.resetModules(); return import('../src/game/startup'); };

describe('the page\'s start', () => {
  beforeEach(() => { vi.resetModules(); });

  it('is not starting until begun, so the tests and a page opened on a battle keep their warm-ups spread', async () => {
    const s = await fresh();
    expect(s.isStarting()).toBe(false);
  });

  it('is starting once begun, and ready (no longer starting) once the start is done', async () => {
    const s = await fresh();
    s.beginStartup();
    expect(s.isStarting()).toBe(true);
    let isReady = false;
    void s.whenGameReady().then(() => { isReady = true; });
    await Promise.resolve();
    expect(isReady).toBe(false);
    s.gameReady();
    await s.whenGameReady();
    expect(isReady).toBe(true);
    expect(s.isStarting()).toBe(false);
  });

  it('reads its progress from what it was given while starting: 0 before, 1 once ready, held to 0..1', async () => {
    const s = await fresh();
    s.setStartProgress(() => 0.3);
    expect(s.startProgress()).toBe(0);
    s.beginStartup();
    expect(s.startProgress()).toBe(0.3);
    s.setStartProgress(() => 1.4);
    expect(s.startProgress()).toBe(1);
    s.gameReady();
    s.setStartProgress(() => 0.2);
    expect(s.startProgress()).toBe(1);
  });

  it('spreads a world\'s progress over the time its parts take, rising and ending at 1', async () => {
    const s = await fresh();
    expect(s.startShare(0)).toBe(0);
    expect(s.startShare(0.4)).toBeCloseTo(0.29);
    expect(s.startShare(0.45)).toBeCloseTo(0.465);
    expect(s.startShare(0.5)).toBeCloseTo(0.64);
    expect(s.startShare(1)).toBe(1);
    const steps = Array.from({ length: 101 }, (_, k) => s.startShare(k / 100));
    expect(steps.every((v, k) => k === 0 || v >= steps[k - 1]!)).toBe(true);
  });

  it('never starts again once ready (a later table screen begins nothing)', async () => {
    const s = await fresh();
    s.beginStartup(); s.gameReady();
    s.beginStartup();
    expect(s.isStarting()).toBe(false);
  });
});
