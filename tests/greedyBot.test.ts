/**
 * The video game's tests: the greedy scripted player (tests/support/bot.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { balanceForLook } from '../src/rules/spec';
import { newBattle } from '../src/rules/state';
import { shopOf } from '../src/rules/shop';
import type { Balance } from '../src/rules/spec';
import { play, valueOf } from './support/bot';
import { straightRoute } from './support/battle';

// A video game's scripted player: the greedy bot saves up for the best value for money among what its own play can
// use, and never buys what it would not use (the BRIDGE trace of 2026-11-28: WEASELs bought and never flown).
const B = balanceForLook(balance as unknown as Balance), route = straightRoute(3000);
const isAaOnly = (asset: string) => B.assets.find(a => a.id === asset)?.weapon.guided?.only === 'aa';
const usable = shopOf(B).filter(i => !isAaOnly(i.asset)), aaOnly = shopOf(B).filter(i => isAaOnly(i.asset));
const best = [...usable].sort((p, q) => valueOf(B, q.asset) / q.price - valueOf(B, p.asset) / p.price)[0]!;

describe('the greedy bot', () => {
  it('has something to save for, and the table has an anti-aircraft-only missile it must not buy', () => {
    expect(best.price).toBeGreaterThan(0);
    for (const i of aaOnly) expect(valueOf(B, i.asset)).toBe(0);
    expect(aaOnly.length).toBeGreaterThan(0);
  });

  it('buys nothing while the money falls short of the best value, then that', () => {
    const s = newBattle([route], B, 1);
    s.money = best.price - 1;
    play(s, B, 'greedy');
    expect(s.arriving).toEqual([]);
    expect(s.money).toBe(best.price - 1);
    s.money = best.price;
    play(s, B, 'greedy');
    expect(s.arriving.map(r => r.asset.id.replace(/-.*/, ''))).toEqual([best.asset]);
  });

  it('never buys a missile that takes only anti-aircraft, whatever the money', () => {
    const s = newBattle([route], B, 1);
    for (let k = 0; k < 20; k++) { s.money = 50_000; play(s, B, 'greedy'); }
    for (const r of s.arriving) expect(aaOnly.map(i => i.asset)).not.toContain(r.asset.id.replace(/-.*/, ''));
    expect(s.arriving.length).toBeGreaterThan(0);
  });
});
