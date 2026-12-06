/**
 * The video game's pictograms loaded in one place (src/ui/glyphs.ts): each by its file name, as written, its drawing
 * alone without the wrapper, and a name with no file refused.
 *
 * @module
 */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { glyphBody, glyphFile } from '../src/ui/glyphs';

const DIR = new URL('../src/ui/glyphs/', import.meta.url);
const NAMES = readdirSync(DIR).filter(f => f.endsWith('.svg')).map(f => f.slice(0, -4));

describe('pictograms', () => {
  it('loads every file in src/ui/glyphs as written, by its name', () => {
    expect(NAMES.length).toBeGreaterThan(20);
    for (const name of NAMES) expect(glyphFile(name)).toBe(readFileSync(new URL(`${name}.svg`, DIR), 'utf8'));
  });

  it('has the ones the panels and the outer screens ask for', () => {
    for (const name of ['tick', 'picture', 'again', 'chapter', 'mute', 'play', 'sound', 'cond-position', 'cond-town', 'cross', 'currency', 'lock', 'next']) expect(NAMES).toContain(name);
  });

  it('takes the <svg> wrapper off for a page that wraps the drawing itself', () => {
    for (const name of NAMES) {
      const body = glyphBody(name);
      expect(body).not.toMatch(/<svg|<\/svg>/);
      expect(glyphFile(name)).toContain(body);
    }
  });

  it('refuses a name with no file', () => {
    expect(() => glyphFile('no-such-pictogram')).toThrow(/no-such-pictogram/);
    expect(() => glyphBody('no-such-pictogram')).toThrow();
  });
});
