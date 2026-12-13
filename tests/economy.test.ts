/**
 * The video game's tests: the waves, the money and the shop (src/rules/state.ts, step.ts).
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { buy, shopOf, standsTaken } from '../src/rules/shop';
import { isLost } from '../src/rules/refusal';
import { newBattle, routesOf, waveMix } from '../src/rules/state';
import { orderStrike } from '../src/rules/order';
import { placeAfter } from '../src/rules/vehicles';
import { stepBattle } from '../src/rules/step';
import type { Balance } from '../src/rules/spec';
import { play } from './support/bot';
import { roadGraph } from '../src/rules/roadGraph';
import { runFor, STEPS_PER_SECOND, straightRoute } from './support/battle';

// A video game's rules: waves, money, the shop.
const B = balance as unknown as Balance;
const route = straightRoute(3000);

describe('waves, money and the shop', () => {
  it('starts with one flight and the light artillery, and the start money', () => {
    const s = newBattle([route], B, 1);
    expect(s.fleet.map(a => a.id)).toEqual(B.fleet!.start);
    expect(s.money).toBe(B.economy!.start);
  });
  it('sends each wave stronger, and the waves past the table grow', () => {
    const w = B.waves!, sizes = Array.from({ length: 8 }, (_, n) => waveMix(w, n).length);
    for (let n = 1; n < sizes.length; n++) expect(sizes[n]).toBeGreaterThanOrEqual(sizes[n - 1]!);
    expect(sizes[7]).toBeGreaterThan(sizes[3]!);
  });
  it('pays each kill by its type, and the wave’s bonus once all of it is knocked out', () => {
    const one: Balance = { ...B, waves: { ...B.waves!, mixes: [['t72']], growth: [], every: 1e9 } };
    const s = newBattle([route], one, 1), arty = s.fleet.find(a => a.id === 'light')!;
    runFor(s, one, 30);
    // Where it will be when the salvo lands, at its wave's pace (the rules' own prediction).
    const v = s.vehicles[0]!, p = placeAfter(s, one, v, arty.weapon.toImpact);
    const before = s.money;
    orderStrike(s, arty, arty.weapon, p, { x: p.x + 1, y: p.y });
    runFor(s, one, arty.weapon.toImpact + 1);
    expect(v.hp).toBe(0);
    expect(s.money - before).toBe(one.types.t72!.reward! + one.waves!.bonus);
    expect(s.earned.map(e => e.amount)).toEqual([one.types.t72!.reward, one.waves!.bonus]);
  });
  it('sells every type with a price, one item each; buys only what the money pays for; a bought asset arrives after its delay', () => {
    expect(shopOf(B).map(i => i.asset)).toEqual(B.assets.filter(a => a.price !== undefined).map(a => a.id));
    const s = newBattle([route], B, 1), hog = shopOf(B).find(i => i.id === 'buy-hog')!;
    expect(buy(s, 'buy-hog')).toBe(false);
    s.money = 2000;
    expect(buy(s, 'buy-hog')).toBe(true);
    expect(s.money).toBe(2000 - hog.price);
    expect(s.fleet.length).toBe(2);
    runFor(s, B, hog.delay + 0.1);
    expect(s.fleet.length).toBe(3);
    const second = s.fleet[2]!;
    expect(second.id).not.toBe('hog');
    expect(second.template).toBe('hog');
    expect(buy(s, 'agm-reload')).toBe(false);
  });
  it('a lost aircraft leaves the fleet and can be bought again', () => {
    const s = newBattle([route], B, 1);
    s.airHp.hog = 0;
    s.flights.push({ id: 'fx', asset: 'hog', from: { x: 0, y: 0 }, heading: 0, speed: 100, height: 100, t0: 0, releaseAt: 5, endAt: 50, side: 1 });
    runFor(s, B, 0.1);
    expect(s.fleet.some(a => a.template === 'hog')).toBe(false);
    s.money = 1000;
    expect(buy(s, 'buy-hog')).toBe(true);
    runFor(s, B, 31);
    expect(s.fleet.some(a => a.template === 'hog' && (s.airHp[a.id] ?? 0) > 0)).toBe(true);
  });
  it('prioritising pays: anti-aircraft first, then bomb at once, clearly outlasts greedy, and loses fewer aircraft', () => {
    const net = JSON.parse(readFileSync('areas/pointalpha-1985/network.json', 'utf8')), routes = routesOf(roadGraph(net.roads), B);
    const play20 = (how: 'greedy' | 'aaFirst', seed: number, until = 20 * 60) => {
      const s = newBattle(routes, B, seed);
      for (let k = 0; k < until * STEPS_PER_SECOND && !isLost(s); k++) { stepBattle(s, B); if (k % STEPS_PER_SECOND === 0) play(s, B, how); }
      return { held: s.time, lost: s.lost };
    };
    const seeds = [21, 22, 23], greedy = seeds.map(n => play20('greedy', n));
    const mean = (r: { held: number }[]) => r.reduce((a, q) => a + q.held, 0) / r.length;
    // aaFirst is played only a little past the mark it must beat: a fleet that keeps growing makes its bot's forecasts
    // the test's whole cost.
    // (By 5 %: since every card lays its tightest footprint, 2026-11-29, the greedy player's strikes all land dense too,
    // which narrowed the gap from the 10 % it was. By 2 % since the HOG's one charge, 2026-12-13: over seeds 21 to 28 the
    // gap is 3.3 % with it and was 2.8 % with its two charges; these three seeds had stood at 7.6 %.)
    const mark = 1.02 * mean(greedy), first = seeds.map(n => play20('aaFirst', n, mark + 30));
    expect(mean(first)).toBeGreaterThan(mark);
    expect(first.reduce((a, q) => a + q.lost, 0)).toBeLessThan(greedy.reduce((a, q) => a + q.lost, 0));
  }, 120000);
  it('no runaway: a greedy player on the real roads does not snowball (money in hand and fleet stay bounded)', () => {
    const net = JSON.parse(readFileSync('areas/pointalpha-1985/network.json', 'utf8')), routes = routesOf(roadGraph(net.roads), B);
    // It saves for what it would buy, so money in hand climbs to that price at most (bounded here by the dearest it can
    // use), and no further than a step's income past it, while it has a stand to buy for (with every stand taken, the
    // shot-down's dark ones too, it has nothing it may buy, and money in hand only waits: no snowball).
    const saving = Math.max(...shopOf(B).filter(i => B.assets.find(a => a.id === i.asset)?.weapon.guided?.only !== 'aa').map(i => i.price));
    for (const seed of [11, 12]) {
      const s = newBattle(routes, B, seed);
      let most = 0;
      for (let k = 0; k < 15 * 60 * STEPS_PER_SECOND && !isLost(s); k++) { stepBattle(s, B); if (k % STEPS_PER_SECOND === 0) { play(s, B, 'greedy'); if (standsTaken(s) < (B.fleet?.stands ?? Infinity)) most = Math.max(most, s.money); } }
      expect(s.fleet.length, `seed ${seed}`).toBeLessThanOrEqual(8);
      expect(most, `seed ${seed}`).toBeLessThan(saving + 400);
    }
  }, 60000);
});
