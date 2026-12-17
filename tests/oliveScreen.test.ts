/**
 * The olive screen, the game's only loading screen (in the strike video game; the owner, 2026-12-17: the old green LED
 * meter gone everywhere, src/ui/oliveScreen.ts): the same block in both pages, no old screen left in them, and a battle
 * page's line following its load's stages.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { stageShare } from '../src/ui/oliveScreen';

const PAGES = ['index.html', 'look/game.html'];
/** A page's olive block: its CSS (the font's path aside, relative to each page) and its markup and script. */
const oliveOf = (html: string) => ({
  css: html.slice(html.indexOf('/* The olive screen'), html.indexOf('</style>')).replace(/url\([^)]*leroy-lettering\.woff\)/, 'url(font)'),
  markup: html.slice(html.indexOf('<!-- The olive screen'), html.indexOf('<script type="module"')),
});

describe('the olive screen', () => {
  it('is the same in every page, and taken away only for ?splash or without WebGPU', () => {
    const [a, b] = PAGES.map(p => oliveOf(readFileSync(p, 'utf8')));
    expect(a!.css.length).toBeGreaterThan(100);
    expect(b).toEqual(a);
    expect(a!.markup).toContain('<div id="splash"><b>POINT ALPHA 1985</b><i></i></div>');
    expect(a!.markup).not.toMatch(/has\('mission'\)|has\('table'\)/);
  });

  it('is the only loading screen: no old LED meter in any page', () => {
    for (const p of PAGES) {
      const html = readFileSync(p, 'utf8');
      expect(html).not.toMatch(/id="loading"|#loading|Loading Segments|class="cells"|class="meter"/);
    }
  });

  it("follows a battle page's load to its first frame", () => {
    expect(stageShare({})).toBe(0);
    expect(stageShare({ payload: 120 })).toBe(0.08);
    expect(stageShare({ payload: 120, ground: 900, 'payload-harz': 3, trees: 4000 })).toBe(0.35);
    expect(stageShare({ warm: 1, firstFrame: 2 })).toBe(1);
  });
});
