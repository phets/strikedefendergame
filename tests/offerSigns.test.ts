/**
 * The upgrades' signs on the chapter screens (a video game): each comes from what the upgrade does, its figure's path
 * or another aircraft, never from a name in the chapter's file; an effect without a sign fails at once; and no two
 * offers of a chapter look alike unless they do the same thing.
 *
 * @module
 */
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SIGN_OF_PATH, signOf, type Offer } from '../src/rules/chapter';
import { ALL_CHAPTERS } from '../src/missions';

const up = (o: Partial<Offer>): Offer => ({ id: 'x', kind: 'upgrade', price: 1, asset: 'hog', ...o });

describe('an upgrade\'s sign', () => {
  it('comes from what it does: another aircraft, or the figure it sets', () => {
    expect(signOf(up({ adds: 'hog', asset: undefined }))).toBe('aircraft');
    expect(signOf(up({ set: { 'weapon.rounds': 3 } }))).toBe('rounds');
    expect(signOf(up({ set: { 'weapon.pattern.count': 60 } }))).toBe('dense');
    expect(signOf(up({ set: { 'pass.hp': 250 } }))).toBe('armour');
    expect(signOf(up({ set: { rearm: 8 } }))).toBe('rearm');
    expect(signOf({ id: 'hog', kind: 'aircraft', price: 1 })).toBeUndefined();
  });

  it('fails loudly on an effect with no sign yet, or one that sets figures of different signs', () => {
    expect(() => signOf(up({ set: { 'weapon.radius': 40 } }))).toThrow(/no single sign/);
    expect(() => signOf(up({ set: { rearm: 8, 'pass.hp': 250 } }))).toThrow(/no single sign/);
    expect(() => signOf(up({}))).toThrow(/no single sign/);
  });

  it('has a drawing for every sign (src/ui/glyphs)', () => {
    for (const sign of Object.values(SIGN_OF_PATH)) expect(existsSync(`src/ui/glyphs/${sign}.svg`), sign).toBe(true);
  });
});

describe('the chapters\' offers', () => {
  const chapters = Object.values(ALL_CHAPTERS);
  const effect = (o: Offer) => JSON.stringify(o.adds ? { adds: o.adds } : { asset: o.asset, set: o.set });

  it('never show two offers alike (the same unit and sign) unless they do the same thing', () => {
    for (const c of chapters) {
      const seen = new Map<string, Offer>();
      for (const o of c.offers.filter(q => q.kind === 'upgrade')) {
        const look = `${o.asset ?? o.adds} ${signOf(o)}`, other = seen.get(look);
        if (other) expect(effect(o), `${c.id}: ${o.id} looks like ${other.id}`).toBe(effect(other));
        seen.set(look, o);
      }
    }
  });

  it('give one upgrade one sign in every chapter it is offered in', () => {
    const signs = new Map<string, string | undefined>();
    for (const o of chapters.flatMap(c => c.offers)) {
      if (signs.has(o.id)) expect(signOf(o), o.id).toBe(signs.get(o.id));
      signs.set(o.id, signOf(o));
    }
  });
});
