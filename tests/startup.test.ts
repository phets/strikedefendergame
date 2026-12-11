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

  it('never starts again once ready (a later table screen begins nothing)', async () => {
    const s = await fresh();
    s.beginStartup(); s.gameReady();
    s.beginStartup();
    expect(s.isStarting()).toBe(false);
  });
});

describe('the start\'s true share (the olive screen\'s bar, the opening\'s 1985 fill)', () => {
  beforeEach(() => { vi.resetModules(); });

  it('weighs each step by its usual time within its part, none done nothing, all done all', async () => {
    const s = await fresh();
    expect(s.startShareOf('world', {})).toBe(0);
    const all = Object.fromEntries(Object.keys(s.START_STEPS.world).map(k => [k, 1]));
    expect(s.startShareOf('world', all)).toBeCloseTo(1, 12);
    const total = Object.values(s.START_STEPS.world).reduce((a, b) => a + b, 0);
    expect(s.startShareOf('world', { world: 0.5 })).toBeCloseTo((s.START_STEPS.world.world * 0.5) / total, 12);
    // (A share out of range held to 0 to 1; another part's steps not counted.)
    expect(s.startShareOf('world', { table: 4, lay: -1, kit: 1 })).toBeCloseTo(s.START_STEPS.world.table / total, 12);
  });

  it('never goes back, and is whole once ready', async () => {
    const s = await fresh();
    s.beginStartup();
    s.startStep('kit'); s.startStep('world', 0.5);
    const a = s.startShare('world');
    s.startStep('world', 0.2);
    expect(s.startShare('world')).toBe(a);
    expect(s.startShare('opening')).toBeGreaterThan(0);
    s.gameReady();
    expect(s.startShare('world')).toBe(1);
  });
});
