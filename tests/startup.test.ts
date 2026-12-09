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
