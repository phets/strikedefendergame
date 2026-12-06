/**
 * The video game's tests: the HUD's panel list (src/ui/panels.ts) and the battle's list (src/game/battleHud.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { mountPanels, type PanelList } from '../src/ui/panels';
import { HUD_PANELS } from '../src/game/battleHud';

// A video game's interface: every HUD panel is one entry of a list, mounted in its order.
interface Made { a: string; b: number; c: string }

describe('the panel list', () => {
  it('mounts in the list’s order, each panel seeing the ones before it, and updates them in that order', async () => {
    const log: string[] = [];
    const list: PanelList<{ tag: string }, Made, number> = [
      { id: 'a', mount: ({ tag }) => { log.push('mount a'); return { value: `${tag}-a`, update: f => { log.push(`a ${f}`); } }; } },
      { id: 'b', mount: async (_, before) => { log.push(`mount b after ${before.a}`); await Promise.resolve(); return { value: 2 }; } },
      { id: 'c', mount: (_, before) => { log.push(`mount c after ${before.b}`); return { value: 'c', update: f => { log.push(`c ${f}`); } }; } },
    ];
    const { panels, update } = await mountPanels(list, { tag: 't' }, new AbortController().signal);
    expect(panels).toEqual({ a: 't-a', b: 2, c: 'c' });
    update(7);
    expect(log).toEqual(['mount a', 'mount b after t-a', 'mount c after 2', 'a 7', 'c 7']);
  });
  it('lays the panels in the view’s overlay by their place, back to front, and disposes them in the list’s order at the end', async () => {
    const log: string[] = [], scope = new AbortController();
    const entry = (id: 'a' | 'b' | 'c', overlay?: number) => ({ id, ...(overlay === undefined ? {} : { overlay }), mount: () => ({ value: id as never, attach: () => { log.push(`lay ${id}`); }, dispose: () => { log.push(`free ${id}`); } }) });
    await mountPanels<object, Made, number>([entry('a', 2), entry('b'), entry('c', 0)], {}, scope.signal);
    expect(log).toEqual(['lay c', 'lay a']);
    scope.abort();
    expect(log.slice(2)).toEqual(['free a', 'free b', 'free c']);
  });
  it('mounts the battle’s HUD in the order its keys need: the graphics before the pause panel, the pause panel before the watch that opens it', () => {
    expect(HUD_PANELS.map(p => p.id)).toEqual(['board', 'shelf', 'stats', 'graphics', 'pause', 'watch', 'vignette', 'motions']);
    const laid = HUD_PANELS.filter(p => p.overlay !== undefined).sort((p, q) => p.overlay! - q.overlay!).map(p => p.id);
    expect(laid).toEqual(['watch', 'vignette', 'shelf']);
  });
});
