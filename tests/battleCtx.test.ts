/**
 * One battle as its parts see it (src/game/battleCtx.ts) in the strike video game: the asset picked is the fleet's
 * picked one, else its first, else the table's first.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { newBattle, type Balance } from '../src/rules/battle';
import { routeOf } from '../src/rules/road';
import { pickedAsset, type BattleUi } from '../src/game/battleCtx';

const table: Balance = { ...(balance as unknown as Balance), waves: undefined, fleet: undefined };
const ui = (picked: number): BattleUi => ({ picked, stagedLoss: null, stagedStars: null });
const battleOf = () => newBattle([routeOf([[300, 0], [0, 0]])], table, 1);

describe('pickedAsset', () => {
  it('is the fleet\'s picked asset', () => {
    const battle = battleOf();
    battle.fleet = [table.assets[0]!, table.assets[1]!];
    expect(pickedAsset({ battle, table, ui: ui(1) })).toBe(table.assets[1]);
  });
  it('falls back on the fleet\'s first when the picked one is gone', () => {
    const battle = battleOf();
    battle.fleet = [table.assets[2]!];
    expect(pickedAsset({ battle, table, ui: ui(3) })).toBe(table.assets[2]);
  });
  it('falls back on the table\'s first with no fleet', () => {
    const battle = battleOf();
    battle.fleet = [];
    expect(pickedAsset({ battle, table, ui: ui(0) })).toBe(table.assets[0]);
  });
});
