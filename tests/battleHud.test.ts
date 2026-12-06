/**
 * The battle's HUD (src/game/battleHud.ts) in the strike video game: each vehicle type's kind on the wave's board.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import type { Balance } from '../src/rules/battle';
import { boardKinds } from '../src/game/battleHud';

const table = balance as unknown as Balance;

describe('boardKinds', () => {
  it('gives the air defence its kind, the carriers the infantry\'s, and leaves the armour out', () => {
    const kinds = boardKinds(table.types);
    for (const [id, t] of Object.entries(table.types)) {
      if (t.aa) expect(kinds[id]).toBe(t.aa.kind);
      else if (['btr60', 'btr70', 'btr80', 'bmp1', 'bmp2'].includes(id)) expect(kinds[id]).toBe('mech');
      else expect(kinds[id]).toBeUndefined();
    }
    expect(kinds.t72).toBeUndefined();
  });
});
