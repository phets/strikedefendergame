/**
 * The screens between missions in the style "console" (a video game's interface): its sheet touches no other style,
 * and the chapter's baked map has what the situation screen draws.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('the console style of the screens between missions', () => {
  it('scopes every rule to the style', () => {
    const sheet = readFileSync('src/ui/styles/console.outer.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, '');
    const selectors = sheet.split('}').map(r => r.split('{')[0]!.trim()).filter(Boolean);
    expect(selectors.length).toBeGreaterThan(50);
    expect(selectors.filter(sel => !sel.split(/,(?![^(]*\))/).every(part => part.trim().startsWith(':root[data-style="console"]')))).toEqual([]);
  });
  it('spends no backdrop filter and stacks no drop shadows', () => {
    const sheet = readFileSync('src/ui/styles/console.outer.css', 'utf8');
    expect(sheet).not.toMatch(/backdrop-filter/);
    expect(sheet).not.toMatch(/drop-shadow\([^)]*\)\s*drop-shadow/);
  });
  it('has the chapter’s map baked from its area: contours, water, roads, the built-up ground', () => {
    const map = readFileSync('src/ui/outer/maps/geisa.svg', 'utf8');
    for (const cls of ['contour', 'contour index', 'town', 'water river', 'road major']) expect(map).toMatch(new RegExp(`class="${cls}"[^>]* d="M`));
    expect(map.length).toBeLessThan(60000);
  });
});
