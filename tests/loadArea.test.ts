/**
 * An area read once on the page (a video game; src/game/loadArea.ts): the world behind the sand table and every battle
 * on it share one read, and a read that failed is forgotten, so the next asks again.
 *
 * @module
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadArea } from '../src/game/loadArea';

afterEach(() => { vi.unstubAllGlobals(); });

describe('an area on the page', () => {
  it('is read once for all who ask at once, and again after a failed read', async () => {
    const fetch = vi.fn(() => Promise.reject(new Error('offline')));
    vi.stubGlobal('fetch', fetch);
    const a = loadArea(), b = loadArea();
    expect(a).toBe(b);
    await expect(a).rejects.toThrow('offline');
    expect(fetch).toHaveBeenCalledTimes(1);
    await expect(loadArea()).rejects.toThrow('offline');
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
