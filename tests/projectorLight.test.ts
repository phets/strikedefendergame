/**
 * In the strike video game: OPTIONS' LIGHTING (src/ui/projectorLight.ts), the battle lit by the sun or by the map
 * room's projector alone: off unless turned on, kept in this browser, and `?light=` holding it for a page.
 *
 * @module
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

/** A browser's storage and address for the setting's module, `search` the page's query. */
function browser(kept: Map<string, string>, search = '') {
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
  vi.stubGlobal('location', { search });
}

describe('LIGHTING', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
  it('is the sun unless turned to the projector, and kept', async () => {
    const kept = new Map<string, string>();
    browser(kept);
    const a = await import('../src/ui/projectorLight');
    expect(a.isProjectorLit()).toBe(false);
    a.setProjectorLit(true);
    expect(a.isProjectorLit()).toBe(true);
    vi.resetModules();
    const b = await import('../src/ui/projectorLight');
    expect(b.isProjectorLit()).toBe(true);
    b.setProjectorLit(false);
    vi.resetModules();
    expect((await import('../src/ui/projectorLight')).isProjectorLit()).toBe(false);
  });
  it('is held by the page\'s ?light= without changing what is kept', async () => {
    const kept = new Map<string, string>();
    browser(kept, '?light=projector');
    expect((await import('../src/ui/projectorLight')).isProjectorLit()).toBe(true);
    expect(kept.size).toBe(0);
    vi.resetModules();
    kept.set('strikedefender.lighting.v1', 'projector');
    browser(kept, '?light=sun');
    expect((await import('../src/ui/projectorLight')).isProjectorLit()).toBe(false);
  });
});
