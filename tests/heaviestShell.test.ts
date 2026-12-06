/**
 * The video game's tests: the heaviest shell, and its sound (src/rules/spec.ts heaviestShellM, src/audio/blast.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { blastClassOf } from '../src/audio/blast';
import { heaviestShellM } from '../src/rules/spec';
import type { Balance } from '../src/rules/spec';

// A video game's presentation follows its balance table: "the biggest blast" is the heaviest shell's radius, so a
// change to the 203 mm (60 -> 40 m, 2026-11-28) keeps it sounding and throwing like the biggest.
const B = balance as unknown as Balance;

describe('the heaviest shell', () => {
  it('is the largest radius among the artillery (the assets that fly no pass)', () => {
    const heavy = B.assets.find(a => a.id === 'heavy')!;
    expect(heaviestShellM(B)).toBe(heavy.weapon.radius);
    expect(heaviestShellM({ assets: [{ ...heavy, weapon: { ...heavy.weapon, radius: 55 } }] })).toBe(55);
  });

  it('sounds large, and the blast just under it medium', () => {
    const m = heaviestShellM(B);
    expect(blastClassOf(m)).toBe('large');
    expect(blastClassOf(m - 1)).toBe('medium');
    expect(blastClassOf(10)).toBe('small');
  });
});
