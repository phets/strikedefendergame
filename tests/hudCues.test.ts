/**
 * The video game's tests: the feedback's cues (src/game/hudCues.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { cuesOf, HOLD_PIPS, storesLamp } from '../src/game/hudCues';
import { hudModel, type HudModel } from '../src/game/hudModel';
import { buy } from '../src/rules/shop';
import { newBattle } from '../src/rules/state';
import { stepBattle } from '../src/rules/step';
import type { Balance } from '../src/rules/spec';
import { straightRoute } from './support/battle';

// A video game's feedback: the moments the HUD answers with a motion, found between two frames' models.
const B = balance as unknown as Balance;
const route = straightRoute(3000);
const picks = { picked: 0, isDrawing: false, forecastLoss: null }, clock = { speed: 1, isPaused: false };
const model = (over: Partial<HudModel> = {}): HudModel => ({ ...hudModel(newBattle([route], B, 1), B, picks, clock), ...over });

describe('the feedback’s cues', () => {
  it('draws the eye once to each flight and battery standing ready at the start, and never again for that', () => {
    const met = new Set<string>(), m = model();
    expect(cuesOf(null, m, met)).toEqual(m.assets.map(a => ({ is: 'ready', id: a.spec.id, isFirst: true })));
    expect(cuesOf(m, m, met)).toEqual([]);
  });
  it('says a flight is ready again after its wait, not as a first', () => {
    const m = model(), id = m.assets[0]!.spec.id, met = new Set([id, m.assets[1]!.spec.id]);
    const waiting = { ...m, assets: [{ ...m.assets[0]!, state: { kind: 'rearming' as const, inS: 3, done: 0.9, phase: 'reloading' as const } }, ...m.assets.slice(1)] };
    expect(cuesOf(waiting, m, met)).toEqual([{ is: 'ready', id, isFirst: false }]);
  });
  it('says what was bought as it sets off, and lights it up as a first when it arrives', () => {
    const s = newBattle([route], B, 1), met = new Set<string>();
    s.money = 5000;
    const before = hudModel(s, B, picks, clock);
    cuesOf(null, before, met);
    expect(buy(s, 'buy-viper')).toBe(true);
    const after = hudModel(s, B, picks, clock), id = after.assets[after.assets.length - 1]!.spec.id;
    expect(cuesOf(before, after, met)).toEqual([{ is: 'bought', id }]);
    for (let k = 0; k < 50 * 60 && s.arriving.length; k++) stepBattle(s, B);
    expect(cuesOf(after, hudModel(s, B, picks, clock), met)).toContainEqual({ is: 'ready', id, isFirst: true });
  });
  it('says money came in by its sum, a pip of the hold lost, a wave beaten, the battle over', () => {
    const m = model({ money: 300, hold: 1, beaten: 0, isOver: false }), met = new Set(m.assets.map(a => a.spec.id));
    expect(cuesOf(m, { ...m, money: 450.6 }, met)).toEqual([{ is: 'moneyIn', amount: 150 }]);
    expect(cuesOf(m, { ...m, money: 100 }, met)).toEqual([]);
    expect(cuesOf(m, { ...m, hold: 1 - 0.5 / HOLD_PIPS }, met)).toEqual([{ is: 'hit' }]);
    expect(cuesOf({ ...m, hold: 0.95 }, { ...m, hold: 0.9 }, met)).toEqual([]);
    expect(cuesOf(m, { ...m, beaten: 1 }, met)).toEqual([{ is: 'waveBeaten', wave: 1 }]);
    expect(cuesOf(m, { ...m, isOver: true }, met)).toEqual([{ is: 'over' }]);
  });
  it('ticks each second of the last ten before a wave, and not before', () => {
    const m = model(), met = new Set(m.assets.map(a => a.spec.id)), at = { x: 0, y: 0 }, next = (inS: number) => ({ ...m, next: { at, inS, mix: [], canCall: false, callBonus: 0 } });
    expect(cuesOf(next(9.02), next(8.98), met)).toEqual([{ is: 'waveTick', inS: 9 }]);
    expect(cuesOf(next(8.98), next(8.96), met)).toEqual([]);
    expect(cuesOf(next(12.02), next(11.98), met)).toEqual([]);
  });
});

describe('the stores’ lamp for a newcomer', () => {
  const shop = (money: number) => [{ id: 'buy-hog', short: Math.max(0, 600 - money) }, { id: 'buy-viper', short: Math.max(0, 800 - money) }];
  it('lights when the money first covers an item, stays lit, and goes out when the stores are opened', () => {
    const covered = new Set<string>();
    expect(storesLamp(covered, shop(300), false, false)).toBe(false);
    expect(storesLamp(covered, shop(650), false, false)).toBe(true);
    expect(storesLamp(covered, shop(100), true, false)).toBe(true);
    expect(storesLamp(covered, shop(650), true, true)).toBe(false);
    expect(storesLamp(covered, shop(650), false, false)).toBe(false);
  });
  it('lights again only for an item the money had not covered before', () => {
    const covered = new Set(['buy-hog']);
    expect(storesLamp(covered, shop(700), false, false)).toBe(false);
    expect(storesLamp(covered, shop(900), false, false)).toBe(true);
  });
});
