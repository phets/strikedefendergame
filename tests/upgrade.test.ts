/**
 * The shop under a mission and the upgrades between missions (a video game; OL3): a locked type is never sold, a full
 * fleet buys no more, and an upgrade the player has changes its row for the mission and nothing else.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { buy, newBattle, shopOf, type Balance } from '../src/rules/battle';
import { missionBalance } from '../src/rules/mission';
import { withUpgrades } from '../src/rules/upgrade';
import type { Offer } from '../src/rules/chapter';
import { CHAPTERS, MISSIONS } from '../src/missions';

const B = balance as unknown as Balance, m = MISSIONS['geisa-1']!;
/** Upgrade offers made up for the tests: the chapters sell unit types only now (the owner, 2026-11-30: "Upgrades ONLY
 * UPGRADE VEHICLES"; the units' trees hold the upgrades), and the offer machinery goes once the screens drop it. */
const UPS: Offer[] = [{ id: 'hog-rounds', kind: 'upgrade', price: 400, asset: 'hog', set: { 'weapon.rounds': 3 } }, { id: 'second-hog', kind: 'upgrade', price: 500, adds: 'hog' }];
const c = { ...CHAPTERS[0]!, offers: [...CHAPTERS[0]!.offers, ...UPS] };
const route = { pts: [[0, -200], [0, 0]] as [number, number][], length: 200 } as never;

describe('the shop in a mission', () => {
  it('refuses a type the player has not unlocked', () => {
    const b = missionBalance(B, m, ['hog', 'light']), s = newBattle([route], b, 1);
    s.money = 1e6;
    expect(buy(s, 'buy-viper')).toBe(false);
    expect(buy(s, 'buy-hog')).toBe(true);
  });

  it('refuses an aircraft when the flight slots or the shelf’s stands are full', () => {
    // Without the most of a type (below), so the slots and the stands are what fill.
    const b = missionBalance({ ...B, fleet: { ...B.fleet!, perType: undefined } }, m, ['hog', 'light']), s = newBattle([route], b, 1);
    s.money = 1e6;
    let bought = 0;
    while (buy(s, 'buy-hog')) bought++;
    // The starting HOG takes a slot and a stand, the battery a stand: whichever fills first.
    expect(bought).toBe(Math.min(b.fleet!.slots! - 1, b.fleet!.stands! - 2));
    expect(shopOf(b).map(i => i.asset)).toEqual(['hog', 'light']);
  });

  it('sells at most 2 of every type, artillery included, those on their way and those shot down counted', () => {
    const b = missionBalance(B, m, ['hog', 'light']), s = newBattle([route], b, 1);
    s.money = 1e6;
    expect(b.fleet!.perType).toBe(2);
    // The start has one HOG and one battery: one more of each, then none.
    expect([buy(s, 'buy-hog'), buy(s, 'buy-hog'), buy(s, 'buy-light'), buy(s, 'buy-light')]).toEqual([true, false, true, false]);
    // A HOG shot down still counts: its stand is dark, not free.
    s.airHp[s.fleet.find(a => a.template === 'hog')!.id] = 0;
    expect(buy(s, 'buy-hog')).toBe(false);
  });
});

describe('the upgrades', () => {
  const rounds = (b: Balance) => b.assets.find(a => a.id === 'hog')!.weapon.rounds;

  it('change their row only when the player has them, and never the table', () => {
    const before = JSON.stringify(B);
    expect(rounds(missionBalance(B, m, ['hog', 'light'], c.offers))).toBe(rounds(B));
    const up = missionBalance(B, m, ['hog', 'light', 'hog-rounds'], c.offers);
    expect(rounds(up)).toBe(c.offers.find(o => o.id === 'hog-rounds')!.set!['weapon.rounds']);
    expect(up.assets.find(a => a.id === 'viper')).toEqual(B.assets.find(a => a.id === 'viper'));
    expect(JSON.stringify(B)).toBe(before);
  });

  it('every upgrade offered names a figure its row has', () => {
    for (const o of c.offers.filter(q => q.kind === 'upgrade')) expect(() => withUpgrades(B, [o], [o.id]), o.id).not.toThrow();
    expect(() => withUpgrades(B, [{ id: 'x', kind: 'upgrade', price: 1, asset: 'hog', set: { 'weapon.nope': 1 } }], ['x'])).toThrow(/nope/);
  });
});

describe('an upgrade that adds to the flight line', () => {
  it('puts another of its asset at every mission’s start, only when had', () => {
    const route = { pts: [[0, -200], [0, 0]] as [number, number][], cum: [0, 200], length: 200 };
    const count = (had: string[]) => newBattle([route], missionBalance(B, m, had, c.offers), 1).fleet.filter(a => a.template === 'hog').length;
    expect(count(['hog', 'light'])).toBe(1);
    expect(count(['hog', 'light', 'second-hog'])).toBe(2);
  });
});
