/**
 * The video game's tests: the tally, from outside the step and on a real battle (src/rules/tally.ts).
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { buy } from '../src/rules/shop';
import { isLost } from '../src/rules/refusal';
import { newBattle, routesOf } from '../src/rules/state';
import { orderStrike } from '../src/rules/order';
import { stepBattle } from '../src/rules/step';
import { vehiclePlace } from '../src/rules/vehicles';
import type { Balance } from '../src/rules/spec';
import type { Battle, Vehicle } from '../src/rules/state';
import { play, type Strategy } from './support/bot';
import { roadGraph } from '../src/rules/roadGraph';
import { metStarsOf } from '../src/rules/stars';
import { newTally, strikesOf, watch, type Tally } from '../src/rules/tally';
import { STEPS_PER_SECOND, straightRoute } from './support/battle';

// A video game's rules: the tally kept beside a battle for its star conditions. The tests' own small table, so the
// figures are known by hand: one road of 1,000 m east to west into a position of 100 m radius; vehicles at 10 m/s,
// 40 m apart; a wave every 30 s from 1 s.
const route = straightRoute(1000);
const point = { shape: 'point' } as const;
const T: Balance = {
  column: { types: ['tank'], gap: 40, speed: 10, body: 5, every: 1e9, firstAt: 1 },
  types: { tank: { hp: 100, reward: 50 }, flak: { hp: 60, reward: 200, aa: { kind: 'gun', range: 300, ceiling: 1000, dps: 50 } } },
  position: { x: 0, y: 0, radius: 100, hold: 200, drain: 1 },
  entries: [[1000, 0]],
  assets: [
    // BIG knocks out everything within 300 m of the vehicle pressed; PIN only that vehicle; JET flies a pass.
    { id: 'big', name: 'BIG', price: 9000, delay: 5, approach: 0, cooldown: 0, charges: 99, chargeGap: 0, weapon: { id: 'blast', name: 'blast', pattern: point, toImpact: 0.1, scatter: 0, radius: 300, damage: 1000 } },
    { id: 'pin', name: 'PIN', price: 300, delay: 5, approach: 0, cooldown: 0, charges: 99, chargeGap: 0, weapon: { id: 'dart', name: 'dart', pattern: point, toImpact: 0.1, scatter: 0, radius: 10, damage: 1000 } },
    { id: 'jet', name: 'JET', price: 150, delay: 0, approach: 270, cooldown: 0, charges: 99, chargeGap: 0, pass: { height: 100, speed: 100, fall: 1, runOut: 500, hp: 50 }, weapon: { id: 'bomb', name: 'bomb', pattern: point, toImpact: 20, scatter: 0, radius: 10, damage: 10 } },
  ],
  waves: { first: 1, every: 30, mixes: [['tank', 'tank', 'tank'], ['tank', 'flak', 'tank'], ['tank']], growth: [], bonus: 100, bonusGrowth: 0 },
  economy: { start: 500 },
  fleet: { start: ['big', 'pin', 'jet'] },
};
/** The table with one wave only, of `mix`. */
const oneWave = (mix: string[]): Balance => ({ ...T, waves: { ...T.waves!, mixes: [mix], every: 1e9 } });

/** Steps the battle to game time `until`, s, the tallies watching every step. */
function runTo(s: Battle, b: Balance, until: number, ...tallies: Tally[]): void {
  while (s.time < until - 1e-9) { stepBattle(s, b); for (const t of tallies) watch(t, s, b); }
}
/** Orders asset `id`'s only weapon pressed on vehicle `v`. */
function hit(s: Battle, id: string, v: Vehicle): void {
  const a = s.fleet.find(q => q.id === id)!, p = vehiclePlace(s, v);
  expect(orderStrike(s, a, a.weapon, p, p)).toBe(true);
}

describe('the tally: a battle watched from outside its step', () => {
  it('starts with a full hold and nothing counted', () => {
    const t = newTally(newBattle([route], T, 1));
    expect(t).toMatchObject({ hold: 100, entered: 0, downed: 0, aaLongest: 0, tempo: 0, spent: 0, early: 0, overlap: 0, razed: 0, strikes: [], open: 0 });
    expect(strikesOf(t, 1)).toBe(0);
  });

  it('hold: the percent of the position’s hold left, down to 0 when it falls', () => {
    const b = oneWave(['tank']), s = newBattle([route], b, 1), t = newTally(s);
    runTo(s, b, 80, t);
    expect(t.hold).toBe(100);
    // The tank enters the position 90 s after it came (900 m at 10 m/s) and wears 1 a second off a hold of 200.
    runTo(s, b, 141, t);
    expect(t.hold).toBeCloseTo((100 * s.hold) / 200, 9);
    expect(t.hold).toBeGreaterThan(70);
    expect(t.hold).toBeLessThan(80);
    runTo(s, b, 300, t);
    expect(isLost(s)).toBe(true);
    expect(t.hold).toBe(0);
  });

  it('keepOut: each vehicle that enters the position, once; one knocked out on the way never', () => {
    const b = oneWave(['tank', 'tank', 'tank']), s = newBattle([route], b, 1), t = newTally(s);
    runTo(s, b, 10, t);
    hit(s, 'pin', s.vehicles[0]!);
    runTo(s, b, 89, t);
    expect(t.entered).toBe(0);
    // The second enters at about 95 s, the third at about 99 s; they stay inside and are not counted again.
    runTo(s, b, 97, t);
    expect(t.entered).toBe(1);
    runTo(s, b, 150, t);
    expect(t.entered).toBe(2);
    expect(s.inside).toBe(2);
  });

  it('keepOut: a vehicle knocked out in the very step it entered was inside (the battle counted it)', () => {
    const b = oneWave(['tank']), s = newBattle([route], b, 1), t = newTally(s);
    runTo(s, b, 5, t);
    const v = s.vehicles[0]!;
    v.along = 899.9;
    // A hit due now on where it will be: it lands in the next step, after the tank has driven in.
    s.strikes.push({ id: 'kx', asset: 'pin', weapon: 'dart', laid: { start: { x: 100, y: 0 }, heading: 0, length: 0 }, aims: [{ x: 100, y: 0 }], impacts: [{ x: 100, y: 0 }], at: s.time });
    runTo(s, b, s.time + 0.02, t);
    expect(v.hp).toBe(0);
    expect(s.inside).toBe(1);
    expect(t.entered).toBe(1);
    runTo(s, b, 20, t);
    expect(t.entered).toBe(1);
  });

  it('noLoss: an aircraft shot down on its pass', () => {
    const b = oneWave(['flak']), s = newBattle([route], b, 1), t = newTally(s);
    runTo(s, b, 5, t);
    hit(s, 'jet', s.vehicles[0]!);
    runTo(s, b, 40, t);
    expect(s.lost).toBe(1);
    expect(t.downed).toBe(1);
    expect(metStarsOf(t, [{ is: 'noLoss', n: 0 }, { is: 'noLoss', n: 1 }])).toEqual([false, true]);
  });

  it('noLoss: one aircraft with two passes in the air is one aircraft (and one in the battle’s `lost`)', () => {
    const s = newBattle([route], T, 1), t = newTally(s);
    s.airHp.jet = 0;
    for (const id of ['fx', 'fy']) s.flights.push({ id, asset: 'jet', from: { x: 0, y: 0 }, heading: 0, speed: 100, height: 100, t0: 0, releaseAt: 5, endAt: 50, side: 1 });
    runTo(s, T, 0.1, t);
    expect(s.lost).toBe(1);
    expect(t.downed).toBe(1);
  });

  it('aaQuick: the longest an anti-aircraft vehicle lived on the map; a running one counts up; tanks never', () => {
    const b = oneWave(['tank', 'flak']), s = newBattle([route], b, 1), t = newTally(s);
    runTo(s, b, 4, t);
    expect(t.aaLongest).toBe(0);
    // The flak, 40 m behind the lead, comes onto the map 4 s after its wave (at about 5 s).
    runTo(s, b, 20, t);
    expect(t.aaLongest).toBeGreaterThan(14.9);
    expect(t.aaLongest).toBeLessThan(15.1);
    hit(s, 'pin', s.vehicles[1]!);
    runTo(s, b, 60, t);
    expect(s.vehicles[1]!.hp).toBe(0);
    expect(s.vehicles[0]!.hp).toBe(100);
    expect(t.aaLongest).toBeGreaterThan(15);
    expect(t.aaLongest).toBeLessThan(15.3);
    expect(metStarsOf(t, [{ is: 'aaQuick', t: 15 }, { is: 'aaQuick', t: 16 }])).toEqual([false, true]);
  });

  it('aaQuick: 0 in a battle with no anti-aircraft', () => {
    const b = oneWave(['tank', 'tank']), s = newBattle([route], b, 1), t = newTally(s);
    runTo(s, b, 60, t);
    expect(t.aaLongest).toBe(0);
  });

  it('tempo: a wave beaten before the next entered counts; one beaten after does not', () => {
    const s = newBattle([route], T, 1), t = newTally(s);
    runTo(s, T, 15, t);
    hit(s, 'big', s.vehicles[1]!);
    runTo(s, T, 20, t);
    expect(s.beaten).toEqual([0]);
    expect(t.tempo).toBe(1);
    // Wave 1 (from 31 s) is left until wave 2 has entered (61 s); then one blast takes both. Wave 2 was the last
    // sent when it fell, wave 1 was not.
    runTo(s, T, 70, t);
    expect(s.sent).toBe(3);
    hit(s, 'big', s.vehicles[4]!);
    runTo(s, T, 75, t);
    expect([...s.beaten].sort()).toEqual([0, 1, 2]);
    expect(t.tempo).toBe(2);
    expect(metStarsOf(t, [{ is: 'tempo', n: 2 }, { is: 'tempo', n: 3 }])).toEqual([true, false]);
  });

  it('thrift: what was paid in the shop, whatever was earned meanwhile; a refused purchase costs nothing', () => {
    const s = newBattle([route], T, 1), t = newTally(s);
    expect(buy(s, 'buy-pin')).toBe(true);
    runTo(s, T, 15, t);
    expect(t.spent).toBe(300);
    hit(s, 'big', s.vehicles[1]!);
    runTo(s, T, 20, t);
    // Three tanks at 50 and the wave's 100 came in; the spending is still 300.
    expect(s.money).toBe(500 - 300 + 150 + 100);
    expect(t.spent).toBe(300);
    expect(buy(s, 'buy-big')).toBe(false);
    expect(buy(s, 'buy-jet')).toBe(true);
    runTo(s, T, 21, t);
    expect(t.spent).toBe(450);
    expect(metStarsOf(t, [{ is: 'thrift', x: 450 }, { is: 'thrift', x: 449 }])).toEqual([true, false]);
  });

  it('multiKill: a strike is filed by the vehicles it knocked out, counted at once and after its window', () => {
    const s = newBattle([route], T, 1), t = newTally(s);
    runTo(s, T, 15, t);
    hit(s, 'big', s.vehicles[1]!);
    runTo(s, T, 15.5, t);
    expect(s.kills).toBe(3);
    expect(t.open).toBe(3);
    expect(t.strikes).toEqual([]);
    expect([1, 3, 4].map(k => strikesOf(t, k))).toEqual([1, 1, 0]);
    runTo(s, T, 20, t);
    expect(t.open).toBe(0);
    expect(t.strikes).toEqual([0, 0, 0, 1]);
    expect([1, 3, 4].map(k => strikesOf(t, k))).toEqual([1, 1, 0]);
    // A second strike later, of one vehicle: two strikes, one of them of three.
    runTo(s, T, 40, t);
    hit(s, 'pin', s.vehicles[3]!);
    runTo(s, T, 50, t);
    expect(t.strikes).toEqual([0, 1, 0, 1]);
    expect([1, 2, 3].map(k => strikesOf(t, k))).toEqual([2, 1, 1]);
    expect(metStarsOf(t, [{ is: 'multiKill', n: 1, k: 3 }, { is: 'multiKill', n: 2, k: 3 }, { is: 'multiKill', n: 2, k: 1 }])).toEqual([true, false, true]);
  });

  it('multiKill: knock-outs within the window of the first are one strike; the window is the tally’s', () => {
    const b = oneWave(['tank', 'tank', 'tank', 'tank', 'tank']), s = newBattle([route], b, 1), wide = newTally(s), narrow = newTally(s, 0.5);
    runTo(s, b, 30, wide, narrow);
    hit(s, 'pin', s.vehicles[0]!);
    runTo(s, b, 31, wide, narrow);
    hit(s, 'pin', s.vehicles[1]!);
    // 1.9 s after the first fell, still inside a window of 2 s; a third 3 s after it is another strike.
    runTo(s, b, 31.9, wide, narrow);
    hit(s, 'pin', s.vehicles[2]!);
    runTo(s, b, 33.1, wide, narrow);
    hit(s, 'pin', s.vehicles[3]!);
    runTo(s, b, 40, wide, narrow);
    expect(s.kills).toBe(4);
    expect(wide.strikes).toEqual([0, 1, 0, 1]);
    expect(narrow.strikes).toEqual([0, 4]);
  });
});

describe('the tally on a real battle: the shipped table on Point Alpha’s roads, played by the scripted player', () => {
  const B = balance as unknown as Balance;
  const net = JSON.parse(readFileSync('areas/pointalpha-1985/network.json', 'utf8')), routes = routesOf(roadGraph(net.roads), B);
  const isIn = (s: Battle, v: Vehicle) => { const p = vehiclePlace(s, v); return v.along >= 0 && Math.hypot(p.x - B.position.x, p.y - B.position.y) <= B.position.radius; };

  /** One battle of up to `seconds`, the bot deciding once a second, with the same figures kept the plain way beside
   * the tally: sets and lists by vehicle and by wave, and the money counted round each decision. */
  function battle(how: Strategy, seed: number, seconds: number, isWatched = true) {
    const s = newBattle(routes, B, seed), t = newTally(s);
    const entered = new Set<string>(), onAt = new Map<string, number>(), sentAt: number[] = [], beatenAt = new Map<number, number>();
    let spent = 0, aaLongest = 0;
    /** One step, watched, and the plain counts after it. */
    const stepOn = () => {
      const alive = new Set(s.vehicles.filter(v => v.hp > 0).map(v => v.id));
      stepBattle(s, B);
      if (isWatched) watch(t, s, B);
      for (const v of s.vehicles) {
        if (v.along >= 0 && !onAt.has(v.id)) onAt.set(v.id, s.time);
        if ((alive.has(v.id) || onAt.get(v.id) === s.time) && isIn(s, v)) entered.add(v.id);
        if (B.types[v.type]?.aa && alive.has(v.id) && onAt.has(v.id)) aaLongest = Math.max(aaLongest, s.time - onAt.get(v.id)!);
      }
      while (sentAt.length < s.sent) sentAt.push(s.time);
      for (const n of s.beaten) if (!beatenAt.has(n)) beatenAt.set(n, s.time);
    };
    for (let k = 0; k < seconds * STEPS_PER_SECOND && !isLost(s); k++) {
      stepOn();
      if (k % STEPS_PER_SECOND === 0) { const money = s.money; play(s, B, how); spent += money - s.money; }
    }
    // The last decision's purchases are read at the next step: one more, with no decision after it.
    if (!isLost(s)) stepOn();
    const tempo = [...beatenAt].filter(([n, at]) => sentAt[n + 1] === undefined || at < sentAt[n + 1]!).length;
    return { s, t, plain: { entered: entered.size, spent, aaLongest, tempo, downed: Object.values(s.airHp).filter(hp => hp <= 0).length } };
  }

  it('idle: nothing spent, lost or knocked out; the position falls with the enemy inside it', () => {
    const { s, t, plain } = battle('idle', 1000, 20 * 60);
    expect(isLost(s)).toBe(true);
    expect(t).toMatchObject({ hold: 0, downed: 0, tempo: 0, spent: 0, strikes: [], open: 0 });
    expect(t.entered).toBeGreaterThan(0);
    expect(t.entered).toBe(plain.entered);
    expect(t.aaLongest).toBeCloseTo(plain.aaLongest, 6);
    expect(metStarsOf(t, [{ is: 'hold', x: 50 }, { is: 'noLoss', n: 0 }, { is: 'thrift', x: 0 }])).toEqual([false, true, true]);
    expect(metStarsOf(t, [{ is: 'keepOut', n: 0 }, { is: 'tempo', n: 1 }, { is: 'multiKill', n: 1, k: 1 }])).toEqual([false, false, false]);
  }, 60000);

  it('careful: every figure agrees with the same thing counted the plain way', () => {
    for (const seed of [1000, 1001]) {
      const { s, t, plain } = battle('careful', seed, 8 * 60);
      expect(s.kills, `seed ${seed}`).toBeGreaterThan(0);
      expect(t.hold, `seed ${seed}`).toBeCloseTo((100 * s.hold) / B.position.hold, 9);
      expect(t.entered, `seed ${seed}`).toBe(plain.entered);
      expect(t.downed, `seed ${seed}`).toBe(plain.downed);
      expect(t.downed, `seed ${seed}`).toBeLessThanOrEqual(s.lost);
      expect(t.aaLongest, `seed ${seed}`).toBeCloseTo(plain.aaLongest, 6);
      expect(t.tempo, `seed ${seed}`).toBe(plain.tempo);
      expect(t.spent, `seed ${seed}`).toBeCloseTo(plain.spent, 6);
      // Every knock-out is in one strike and one only.
      expect(t.strikes.reduce((a, n, k) => a + n * k, 0) + t.open, `seed ${seed}`).toBe(s.kills);
      expect(strikesOf(t, 1), `seed ${seed}`).toBeLessThanOrEqual(s.kills);
    }
  }, 120000);

  it('the same battle twice gives the same tally, and watching changes nothing in the battle', () => {
    const one = battle('careful', 1002, 4 * 60), two = battle('careful', 1002, 4 * 60), bare = battle('careful', 1002, 4 * 60, false);
    expect(two.t).toEqual(one.t);
    for (const k of ['time', 'hold', 'kills', 'money', 'sent', 'lost'] as const) expect(bare.s[k], k).toBe(one.s[k]);
    expect(bare.s.rng.state).toBe(one.s.rng.state);
    expect(bare.s.vehicles).toEqual(one.s.vehicles);
  }, 120000);
});
