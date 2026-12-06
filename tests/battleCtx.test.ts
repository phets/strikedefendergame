/**
 * One battle as its parts see it (src/game/battleCtx.ts) in the strike video game: the asset picked is the fleet's
 * picked one, else its first, else the table's first; the cards are the fleet, then the assets on their way; a pick
 * takes only an asset of the fleet not shot down.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { newBattle } from '../src/rules/battle';
import type { Balance } from '../src/rules/spec';
import { routeOf } from '../src/rules/road';
import { cardsIn, pickedAsset, pickIn, type BattleUi } from '../src/game/battleCtx';

const table: Balance = { ...(balance as unknown as Balance), waves: undefined, fleet: undefined };
const ui = (picked: number): BattleUi => ({ picked, stagedLoss: null, stagedStars: null, frames: 0 });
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

describe('cardsIn', () => {
  it('lists the fleet, then the assets on their way', () => {
    const battle = battleOf();
    battle.fleet = [table.assets[0]!];
    battle.arriving = [{ asset: table.assets[1]!, at: 9 }] as typeof battle.arriving;
    expect(cardsIn(battle)).toEqual([table.assets[0], table.assets[1]]);
  });
});

describe('pickIn', () => {
  it('picks an asset of the fleet, and none past it', () => {
    const battle = battleOf(), u = ui(0);
    battle.fleet = [table.assets[0]!, table.assets[1]!];
    pickIn({ battle, ui: u }, 1);
    expect(u.picked).toBe(1);
    pickIn({ battle, ui: u }, 5);
    expect(u.picked).toBe(1);
  });
  it('does not pick an aircraft shot down', () => {
    const battle = battleOf(), u = ui(0), hog = table.assets.find(a => a.id === 'hog')!;
    battle.fleet = [table.assets[2]!, hog];
    battle.airHp[hog.id] = 0;
    pickIn({ battle, ui: u }, 1);
    expect(u.picked).toBe(0);
  });
});
