/**
 * The video game's tests: the panels' model and the shop's price tags (src/game/hudModel.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { hudModel } from '../src/game/hudModel';
import { buy } from '../src/rules/shop';
import { newBattle } from '../src/rules/state';
import { stepBattle } from '../src/rules/step';
import { chargesOf, type Balance } from '../src/rules/spec';
import { earlyBonus, isCallOpen } from '../src/rules/earlyCall';
import { routeOf } from '../src/rules/road';
import { runFor, straightRoute } from './support/battle';

// A video game: what the panels show, as data apart from how it is drawn.
const B = balance as unknown as Balance;
const route = straightRoute(3000);
const clock = { speed: 1, isPaused: false };

describe('the panels’ model', () => {
  it('lists the fleet with its one weapon and its rounds, the picked one, and the shop by what the money covers', () => {
    const s = newBattle([route], B, 1);
    const m = hudModel(s, B, { picked: 0, isDrawing: false, forecastLoss: null }, clock);
    expect(m.assets.map(a => a.spec.id)).toEqual(['hog', 'light']);
    expect(m.assets[0]!.isPicked).toBe(true);
    expect(m.assets[0]!.state.kind).toBe('ready');
    expect(m.assets[0]!.weapon.rounds).toBe(chargesOf(B.assets.find(a => a.id === 'hog')!));
    expect(m.shop.every(i => i.isAffordable === s.money >= i.price)).toBe(true);
    expect(m.next?.mix).toEqual(B.waves!.mixes[0]);
  });
  it('shows the round and the hit points a pass being drawn would spend', () => {
    const s = newBattle([route], B, 1);
    const m = hudModel(s, B, { picked: 0, isDrawing: true, forecastLoss: 30 }, clock);
    expect(m.assets[0]!.weapon.isSpending).toBe(true);
    expect(m.assets[0]!.hp).toEqual({ now: 100, max: 100, after: 70 });
  });
  it('tells the wave card whether the next wave may be called early and what it would pay (src/rules/earlyCall.ts)', () => {
    const s = newBattle([route], B, 1), picks = { picked: 0, isDrawing: false, forecastLoss: null };
    const open = hudModel(s, B, picks, clock).next!;
    expect(open.canCall).toBe(isCallOpen(s, B));
    expect(open.canCall).toBe(true);
    expect(open.callBonus).toBe(earlyBonus(s, B));
    expect(open.callBonus).toBeGreaterThan(0);
    // A wave on the field: no call, nothing to pay.
    runFor(s, B, B.waves!.first + 2);
    const shut = hudModel(s, B, picks, clock).next!;
    expect(shut.canCall).toBe(false);
    expect(shut.callBonus).toBe(0);
  });
  it('shows a bought asset arriving, then in the fleet', () => {
    const s = newBattle([route], B, 1);
    s.money = 5000;
    buy(s, 'buy-light');
    const before = hudModel(s, B, { picked: 0, isDrawing: false, forecastLoss: null }, clock);
    expect(before.assets[2]!.state.kind).toBe('arriving');
    runFor(s, B, 25);
    const after = hudModel(s, B, { picked: 0, isDrawing: false, forecastLoss: null }, clock);
    expect(after.assets[2]!.state.kind).toBe('ready');
  });
  it('holds a wave in play on its foremost running vehicle until it is beaten, on whichever road it came', () => {
    const two: Balance = { ...B, waves: { ...B.waves!, first: 1, every: 5, mixes: [['t72', 't72'], ['t72']], growth: [] } };
    const west = routeOf([[0, 3000], [0, 0]]);
    const s = newBattle([route, west], two, 1);
    runFor(s, two, 8);
    const m = hudModel(s, two, { picked: 0, isDrawing: false, forecastLoss: null }, clock);
    // Both waves sent, neither beaten: each has its chip, the second on the west road; the next wave's is the south's.
    expect(m.inPlay.map(p => [p.wave, p.left])).toEqual([[0, 2], [1, 1]]);
    expect(m.inPlay[1]!.at.x).toBeCloseTo(0, 3);
    const lead = s.vehicles.filter(v => v.wave === 0).reduce((a, v) => (v.along > a.along ? v : a));
    expect(m.inPlay[0]!.at.y).toBeCloseTo(0, 3);
    expect(m.inPlay[0]!.at.x).toBeCloseTo(3000 - lead.along, 1);
    // The second wave knocked out: beaten, its chip gone.
    for (const v of s.vehicles.filter(v => v.wave === 1)) v.hp = 0;
    stepBattle(s, two);
    expect(hudModel(s, two, { picked: 0, isDrawing: false, forecastLoss: null }, clock).inPlay.map(p => p.wave)).toEqual([0]);
  });
});

describe('the shop’s price tags', () => {
  it('knows the money missing for each item of the shop', () => {
    const s = newBattle([route], B, 1);
    s.money = 650;
    for (const i of hudModel(s, B, { picked: 0, isDrawing: false, forecastLoss: null }, clock).shop) expect(i.short).toBe(Math.max(0, i.price - 650));
  });
});
