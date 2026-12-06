/**
 * The video game's tests: the HUD's styles (src/ui/style.ts).
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_STYLE, nextStyle, styleFrom, STYLES } from '../src/ui/style';

// A video game's interface: which named style the HUD wears, and that a style is tokens over the first one's.
const names = Object.keys(STYLES);

describe('the HUD’s styles', () => {
  it('gives a new player the console, over the kit, the first style', () => {
    expect(names[0]).toBe('kit');
    expect(DEFAULT_STYLE).toBe('console');
    expect(styleFrom('?mission=free', null)).toBe('console');
    expect(styleFrom('?mission=free', null, ['kit', 'glass'])).toBe('kit');
  });
  it('takes the address’s style over the one remembered, and the one remembered over the first', () => {
    expect(styleFrom('?style=glass', 'kit')).toBe('glass');
    expect(styleFrom('?mission=free', 'glass')).toBe('glass');
  });
  it('keeps to the styles there are', () => {
    expect(styleFrom('?style=chrome', 'neon')).toBe('console');
    expect(styleFrom('?style=chrome', 'glass')).toBe('glass');
  });
  it('finds each style by its sheets’ names, the kit first', () => {
    expect(names.slice(0, 1)).toEqual(['kit']);
    expect(names).toContain('glass');
    expect(names).toContain('console');
  });
  it('goes round the styles with F4', () => {
    expect(names.reduce(n => nextStyle(n), 'kit')).toBe('kit');
    expect(nextStyle('kit')).toBe(names[1]);
  });
  it('sets every token a sheet reads in the first style, so another style may set only what it changes', () => {
    const read = (path: string) => readFileSync(path, 'utf8');
    const sheets = ['kit.css', 'pause.css', 'outer/outer.css', 'styles/kit.css'].map(f => read(`src/ui/${f}`)).join('\n');
    const set = new Set([...read('src/ui/styles/kit.css').matchAll(/(--kit-[\w-]+|--loop-[\w-]+)\s*:/g)].map(m => m[1]));
    // (The screens' own plates are set on their element by src/ui/outer/outerScreens.ts.)
    const onElement = /^--loop-(map|paper|table|pin-\w+|star|star-empty)$/;
    const unset = [...new Set([...sheets.matchAll(/var\((--(?:kit|loop)-[\w-]+)\s*[,)]/g)].map(m => m[1]!))].filter(n => !set.has(n) && !onElement.test(n));
    expect(unset).toEqual([]);
  });
  it('scopes every rule of another style to that style', () => {
    // (Read from the file: the test runner hands sheets over empty.)
    const rules = readFileSync('src/ui/styles/glass.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').split('}').map(r => r.split('{')[0]!.trim()).filter(sel => sel && !sel.startsWith('--') && !/^(content|background|linear)/.test(sel));
    // (Each selector of a list, the lists inside :is(...) apart.)
    const flat = (sel: string) => { let s = sel; while (/\([^()]*\)/.test(s)) s = s.replace(/\([^()]*\)/g, ''); return s; };
    expect(rules.filter(sel => !flat(sel).split(',').every(part => part.trim().startsWith(':root[data-style="glass"]')))).toEqual([]);
  });
});
