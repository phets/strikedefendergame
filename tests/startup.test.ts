/**
 * The game's start-up phase (a video game's loading, src/game/startup.ts): begun, starting until ready, then those
 * waiting told.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { beginStartup, gameReady, isStarting, whenGameReady } from '../src/game/startup';

describe('the start-up phase', () => {
  it('starts, holds those waiting until the game is ready, then lets them go', async () => {
    beginStartup();
    expect(isStarting()).toBe(true);
    let isTold = false;
    const told = whenGameReady().then(() => { isTold = true; });
    await Promise.resolve();
    expect(isTold).toBe(false);
    gameReady();
    await told;
    expect(isTold).toBe(true);
    expect(isStarting()).toBe(false);
    await whenGameReady();
  });
});
