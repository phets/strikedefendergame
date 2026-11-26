import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { hudModel } from '../src/game/hudModel';
import { buy, newBattle, step, type Balance } from '../src/rules/battle';
import { routeOf } from '../src/rules/road';

// A video game: what the panels show, as data apart from how it is drawn.
const B = balance as unknown as Balance;
const route = routeOf([[3000, 0], [0, 0]]);
const clock = { speed: 1, isPaused: false };

describe('the panels’ model', () => {
  it('lists the fleet with its weapons and rounds, the picked one, and the shop by what the money covers', () => {
    const s = newBattle([route], B, 1);
    const m = hudModel(s, B, { picked: 0, weapon: {}, isDrawing: false, forecastLoss: null }, clock);
    expect(m.assets.map(a => a.spec.id)).toEqual(['hog', 'guns']);
    expect(m.assets[0]!.isPicked).toBe(true);
    expect(m.assets[0]!.state.kind).toBe('ready');
    expect(m.assets[0]!.weapons.map(w => w.rounds)).toEqual(B.assets.find(a => a.id === 'hog')!.weapons.map(w => w.rounds));
    expect(m.shop.every(i => i.isAffordable === s.money >= i.price)).toBe(true);
    expect(m.next?.mix).toEqual(B.waves!.mixes[0]);
  });
  it('shows the round and the hit points a pass being drawn would spend', () => {
    const s = newBattle([route], B, 1);
    const m = hudModel(s, B, { picked: 0, weapon: { hog: 1 }, isDrawing: true, forecastLoss: 30 }, clock);
    expect(m.assets[0]!.weapons.map(w => w.isSpending)).toEqual([false, true, false]);
    expect(m.assets[0]!.hp).toEqual({ now: 100, max: 100, after: 70 });
  });
  it('shows a bought asset arriving, then in the fleet', () => {
    const s = newBattle([route], B, 1);
    s.money = 5000;
    buy(s, 'buy-guns');
    const before = hudModel(s, B, { picked: 0, weapon: {}, isDrawing: false, forecastLoss: null }, clock);
    expect(before.assets[2]!.state.kind).toBe('arriving');
    for (let k = 0; k < 25 * 50; k++) step(s, B);
    const after = hudModel(s, B, { picked: 0, weapon: {}, isDrawing: false, forecastLoss: null }, clock);
    expect(after.assets[2]!.state.kind).toBe('ready');
  });
});
