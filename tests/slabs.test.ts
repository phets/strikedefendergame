import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import type { AssetState, AssetView } from '../src/game/hudModel';
import type { Balance } from '../src/rules/battle';
import { slabLook } from '../src/ui/assets';

// A video game's HUD: how a flight's slab looks for a frame, as data apart from the page.
const B = balance as unknown as Balance;
const hog = B.assets.find(a => a.id === 'hog')!, light = B.assets.find(a => a.id === 'light')!;
const view = (state: AssetState, over: Partial<AssetView> = {}): AssetView => ({
  spec: hog, state, isPicked: false, weapon: { spec: hog.weapon, rounds: hog.weapon.rounds, isSpending: false }, hp: { now: 100, max: 100 }, ...over,
});

describe('a flight’s slab', () => {
  it('is lit when ready: every round a pip, the bar full, nothing on its glass', () => {
    const look = slabLook(view({ kind: 'ready' }));
    expect(look).toEqual({ state: 'ready', seconds: '', done: 0, pips: Array(hog.weapon.rounds).fill('on'), hp: { keep: 1, lose: 0 } });
  });
  it('shows the wait as a sweep with whole seconds, and m:ss from 100 s', () => {
    expect(slabLook(view({ kind: 'rearming', inS: 47.2, done: 0.4, phase: 'reloading' }))).toMatchObject({ state: 'wait', seconds: '48', done: 0.4 });
    expect(slabLook(view({ kind: 'rearming', inS: 130, done: 0.1, phase: 'reloading' })).seconds).toBe('2:10');
    expect(slabLook(view({ kind: 'arriving', inS: 3, done: 1.4 }))).toMatchObject({ state: 'arriving', seconds: '3', done: 1 });
  });
  it('shows a strike on its way by its seconds, with no sweep', () => {
    expect(slabLook(view({ kind: 'inbound', inS: 11.5 }))).toMatchObject({ state: 'in', seconds: '12', done: 0 });
  });
  it('keeps a spent round’s pip hollow, and marks the round and the hit points a pass being drawn would spend', () => {
    const look = slabLook(view({ kind: 'ready' }, { weapon: { spec: hog.weapon, rounds: 1, isSpending: true }, hp: { now: 80, max: 100, after: 50 } }));
    expect(look.pips).toEqual(['spend', ...Array(hog.weapon.rounds - 1).fill('off')]);
    expect(look.hp!.keep).toBeCloseTo(0.5);
    expect(look.hp!.lose).toBeCloseTo(0.3);
  });
  it('drops to a stub when shot down, and has no bar for the artillery', () => {
    expect(slabLook(view({ kind: 'down' }, { hp: { now: -5, max: 100 } }))).toMatchObject({ state: 'lost', hp: { keep: 0, lose: 0 } });
    expect(slabLook(view({ kind: 'ready' }, { spec: light, hp: null })).hp).toBeNull();
  });
});
