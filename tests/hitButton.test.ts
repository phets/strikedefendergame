/**
 * The video game's tests: the shared invisible presses over the 3D pictures (src/ui/hitButton.ts).
 *
 * @module
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addHitButton, addPressBlock, hitCssOf } from '../src/ui/hitButton';

// A video game's interface: the watch, the shelf, its store, the wave sign and the sand table each had their own copy
// of the invisible button. The shared one must give each the very inline style it had, so no press moves a pixel.
describe('hit button style', () => {
  it('matches the shelf and the watch buttons', () => {
    expect(hitCssOf()).toBe('position:absolute;pointer-events:auto;background:none;border:0;padding:0;margin:0;cursor:pointer;outline:none');
  });
  it('matches the store buttons', () => {
    expect(hitCssOf({ extra: 'display:none' })).toBe('position:absolute;pointer-events:auto;background:none;border:0;padding:0;margin:0;cursor:pointer;outline:none;display:none');
  });
  it('matches the sand table hit layer', () => {
    expect(hitCssOf({ isPointerAuto: false })).toBe('position:absolute;background:none;border:0;padding:0;margin:0;cursor:pointer;outline:none');
  });
  it('matches the wave sign strip', () => {
    expect(hitCssOf({ position: 'fixed', extra: 'display:none;z-index:3' })).toBe('position:fixed;pointer-events:auto;background:none;border:0;padding:0;margin:0;cursor:pointer;outline:none;display:none;z-index:3');
  });
});

/** A stand-in element: enough of the page's element for the helper (no DOM in these tests). */
function fakeElement(tag: string) {
  const listeners: { type: string; fn: (e: Event) => void; options: unknown }[] = [];
  return {
    tag, tabIndex: 0, style: { cssText: '' }, dataset: {} as Record<string, string>, children: [] as unknown[], listeners,
    appendChild<T>(c: T): T { this.children.push(c); return c; },
    addEventListener(type: string, fn: (e: Event) => void, options?: unknown) { listeners.push({ type, fn, options }); },
  };
}
type Fake = ReturnType<typeof fakeElement>;

describe('hit button presses', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const press = () => ({ preventDefault: vi.fn(), stopPropagation: vi.fn() });

  it('adds a button out of Tab’s reach, with its data, that swallows a press and acts', () => {
    vi.stubGlobal('document', { createElement: fakeElement });
    const host = fakeElement('div'), act = vi.fn();
    const b = addHitButton(host as unknown as HTMLElement, { watch: 'crown', sound: 'watch-crown' }, { onPress: act }) as unknown as Fake;
    expect(host.children).toEqual([b]);
    expect(b.tag).toBe('button');
    expect(b.tabIndex).toBe(-1);
    expect(b.dataset).toEqual({ watch: 'crown', sound: 'watch-crown' });
    expect(b.listeners.map(l => l.type)).toEqual(['pointerdown']);
    const e = press();
    b.listeners[0]!.fn(e as unknown as Event);
    expect(e.preventDefault).toHaveBeenCalledOnce();
    expect(e.stopPropagation).toHaveBeenCalledOnce();
    expect(act).toHaveBeenCalledOnce();
  });

  it('passes the signal on, keeps Tab when asked, and listens to nothing without a press', () => {
    vi.stubGlobal('document', { createElement: fakeElement });
    const host = fakeElement('div'), signal = new AbortController().signal;
    const sign = addHitButton(host as unknown as HTMLElement, {}, { onPress: () => {}, signal }) as unknown as Fake;
    expect(sign.listeners[0]!.options).toEqual({ signal });
    const table = addHitButton(host as unknown as HTMLElement, { mission: 'm1' }, { isPointerAuto: false, isTabbable: true }) as unknown as Fake;
    expect(table.tabIndex).toBe(0);
    expect(table.listeners).toEqual([]);
  });

  it('adds a block that swallows presses and does nothing else', () => {
    vi.stubGlobal('document', { createElement: fakeElement });
    const host = fakeElement('div');
    const block = addPressBlock(host as unknown as HTMLElement) as unknown as Fake;
    expect(block.tag).toBe('div');
    expect(block.style.cssText).toBe('position:absolute;pointer-events:auto');
    const e = press();
    block.listeners[0]!.fn(e as unknown as Event);
    expect(e.preventDefault).toHaveBeenCalledOnce();
    expect(e.stopPropagation).toHaveBeenCalledOnce();
  });
});
