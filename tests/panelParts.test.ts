/**
 * The pause and graphics panels' pure parts (a video game's menus; src/ui/pausePanel.ts, src/ui/graphicsPanel.ts, split
 * into named parts): the pause panel's arrow keys round its controls, and a graphics lever's value from a press along
 * its slot. Each is the expression the panels used inline before.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { SETTINGS, type Setting } from '../src/render/core/graphicsSettings';
import { leverValue } from '../src/ui/graphicsPanel';
import { focusAfter } from '../src/ui/pausePanel';

describe('the pause panel\'s focus', () => {
  it('moves on with right and down, back with left and up, round the ends', () => {
    expect(focusAfter('ArrowRight', 0, 5)).toBe(1);
    expect(focusAfter('ArrowDown', 4, 5)).toBe(0);
    expect(focusAfter('ArrowLeft', 0, 5)).toBe(4);
    expect(focusAfter('ArrowUp', 3, 5)).toBe(2);
    for (const code of ['Enter', 'Escape', 'Space', 'KeyP', 'Minus', 'Equal']) expect(focusAfter(code, 2, 5)).toBeNull();
  });
});

describe('a graphics lever', () => {
  const levers = SETTINGS.filter((s): s is Extract<Setting, { kind: 'lever' }> => s.kind === 'lever');
  it('takes the share of its slot pressed, held to its ends, of its range', () => {
    expect(levers.length).toBeGreaterThan(0);
    const slot = { left: 100, width: 200 };
    for (const s of levers) {
      for (const x of [40, 100, 150, 237, 300, 420]) expect(leverValue(s, x, slot)).toBe(s.min + Math.max(0, Math.min(1, (x - slot.left) / Math.max(1, slot.width))) * (s.max - s.min));
      expect(leverValue(s, 0, slot)).toBe(s.min);
      expect(leverValue(s, 999, slot)).toBe(s.max);
    }
  });
});
