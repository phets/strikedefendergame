/**
 * The cards' portraits (src/render/cards/portraits.ts): every asset the player flies or fires, and our ground units,
 * has its picture.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { PORTRAITS, portraitOf } from '../src/render/cards/portraits';

describe('portraits', () => {
  it('draws every asset of the balance, and the Abrams and the Bradley', () => {
    for (const id of [...balance.assets.map(a => a.id), 'm1', 'm3']) expect(portraitOf(id), id).toBeTruthy();
  });
  it('finds a copy by its template', () => {
    expect(portraitOf('hog-2')).toBe(PORTRAITS.a10);
    expect(portraitOf('heavy')).toBe(PORTRAITS.m110);
  });
  it('says none for what is not drawn', () => {
    expect(portraitOf('t72')).toBeUndefined();
  });
});
