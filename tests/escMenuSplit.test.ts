/**
 * In the strike video game: the ESC menu split between the ops room's two screens (src/ui/board/escMenu.ts `split`,
 * the composition variants `?room=ops&comp=`): UNITS comes down on the right screen under the list, OPTIONS takes the
 * list's place on the left screen, BACK brings the list again; the sheet on is what the room's camera frames.
 *
 * @module
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoardInput, Whiteboard } from '../src/ui/board/whiteboard';
import type { Slide } from '../src/ui/board/boardLayout';

/** A board that keeps what it was told: its kind, its slide's title words, its input. */
function fakeBoard() {
  const b = {
    kind: null as string | null, slide: null as Slide | null, input: null as BoardInput | null, isLive: true, light: { on: 1, rgb: [1, 1, 1] }, lift: 0,
    show(kind: string, slide: Slide, input?: BoardInput) { b.kind = kind; b.slide = slide; b.input = input ?? null; },
    change(slide: Slide, input?: BoardInput) { b.slide = slide; b.input = input ?? null; },
    redraw(slide: Slide) { b.slide = slide; },
    hide(kind?: string) { if (!kind || kind === b.kind) { b.kind = null; b.slide = null; } },
    hover() {}, warmSoon() {},
  };
  return b;
}

/** The words of a slide (its presses' ids). */
const words = (s: Slide | null) => s?.controls ?? [];

describe('the split ESC menu', () => {
  beforeEach(() => { vi.stubGlobal('window', new EventTarget()); vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} }); });
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

  const mount = async () => {
    const { mountEscMenu } = await import('../src/ui/board/escMenu');
    const left = fakeBoard(), right = fakeBoard(), unitsSlide: Slide = { items: [], controls: ['unit:hog', 'back'] } as unknown as Slide;
    const menu = mountEscMenu({
      where: 'map', head: () => ({ left: 'POINT ALPHA', right: 'CHAPTER 1' }), sound: { volume: () => 1, setVolume: () => {}, isMuted: () => false, setMuted: () => {} },
      hold: () => {}, resume: () => {}, canOpen: () => true, graphics: { get: () => ({}) as never, set: () => {}, stats: () => false, setStats: () => {}, live: () => ({ gpuMs: null, cpuMs: 0, w: 1, h: 1 }) },
      reset: () => {}, quit: null, units: { slide: () => unitsSlide, focus: () => 'back', press: () => {} },
      sheet: right as unknown as Whiteboard, split: true,
    }, left as unknown as Whiteboard);
    menu.update();
    return { menu, left, right };
  };

  it('brings UNITS down on the right screen, the list kept on the left', async () => {
    const { menu, left, right } = await mount();
    expect(words(left.slide)).toContain('units');
    left.input!.press('units', -1);
    expect(right.kind).toBe('pause'); expect(words(right.slide)).toContain('unit:hog');
    expect(words(left.slide)).toContain('units');
    expect(menu.sheet()).toBe('units');
  });
  it('puts OPTIONS in the list\'s place on the left screen, the right one rolled up; BACK brings the list again', async () => {
    const { menu, left, right } = await mount();
    left.input!.press('units', -1);
    left.input!.press('options', -1);
    expect(right.kind).toBeNull();
    expect(words(left.slide)).toContain('back'); expect(words(left.slide)).not.toContain('units');
    expect(menu.sheet()).toBe('options');
    left.input!.press('back', -1);
    expect(words(left.slide)).toContain('units');
    expect(menu.sheet()).toBeNull();
  });
});
