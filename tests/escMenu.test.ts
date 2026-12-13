/**
 * In the strike video game: the ESC menu's QUIT GAME, shown only in the desktop build (src/game/desktop.ts), and AIM
 * PREDICTION kept in this browser (src/ui/aimPrediction.ts).
 *
 * @module
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { desktopQuit } from '../src/game/desktop';

describe('QUIT GAME and the desktop wrapper', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it('is off in the browser build: no hook, no flag', () => {
    vi.stubGlobal('window', {});
    expect(desktopQuit()).toBeNull();
  });
  it('calls the wrapper\'s hook where it set one', () => {
    const quit = vi.fn();
    vi.stubGlobal('window', { __strikeQuit: quit });
    desktopQuit()!();
    expect(quit).toHaveBeenCalledOnce();
  });
  it('closes the window where only the desktop flag is set', () => {
    const close = vi.fn();
    vi.stubGlobal('window', { __strikeDesktop: true, close });
    desktopQuit()!();
    expect(close).toHaveBeenCalledOnce();
  });
});

describe('AIM PREDICTION', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
  it('is on unless turned off, and kept', async () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
    const a = await import('../src/ui/aimPrediction');
    expect(a.isAimPredicted()).toBe(true);
    a.setAimPredicted(false);
    expect(a.isAimPredicted()).toBe(false);
    vi.resetModules();
    const b = await import('../src/ui/aimPrediction');
    expect(b.isAimPredicted()).toBe(false);
  });
});
