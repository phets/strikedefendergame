/**
 * The video game's tests: aircraft on a pass (src/rules/air.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { BREAK, flightAt, flightPose } from '../src/rules/air';
import { forecastPass } from '../src/rules/forecast';
import { isReady } from '../src/rules/refusal';
import { newBattle } from '../src/rules/state';
import { orderStrike } from '../src/rules/order';
import type { AssetSpec, Balance } from '../src/rules/spec';
import { layPattern } from '../src/rules/pattern';
import { routeOf } from '../src/rules/road';
import { runFor, straightRoute } from './support/battle';

// A video game's rules: aircraft on a pass over parked anti-aircraft vehicles at the origin (a short road ending there).
const SHIPPED: Balance = { ...(balance as unknown as Balance), waves: undefined, fleet: undefined };
const withColumn = (types: string[]): Balance => ({ ...SHIPPED, column: { ...SHIPPED.column, types, firstAt: 0, every: 1e9 }, position: { x: 5000, y: 5000, radius: 10, hold: 1e9, drain: 0 } });
const route = straightRoute(300);
const asset = (b: Balance, id: string) => b.assets.find(a => a.id === id)!;
/** An asset's one weapon (the HOG's gun, the PIG's Snakeyes, the BUFF's Mk 84s). */
const bomb = (a: AssetSpec) => a.weapon;
/** A battle whose column has parked at the origin. */
const parked = (b: Balance) => { const s = newBattle([route], b, 1); runFor(s, b, 60); return s; };
/** Flies asset `id` east-bound with the anti-aircraft at the origin mid-way along its pass, its bombs falling from
 * 100 m past it (a careless pass: over the anti-aircraft, not at it); its hit points lost. */
const pass = (b: Balance, id: string, start = { x: 100, y: 0 }, end = { x: 190, y: 0 }) => {
  const s = parked(b), a = asset(b, id), before = s.airHp[id]!;
  expect(orderStrike(s, a, bomb(a), start, end)).toBe(true);
  runFor(s, b, 60);
  return { s, loss: before - Math.max(0, s.airHp[id]!) };
};

describe('aircraft on a pass', () => {
  it('flies the line drawn and is over the pattern’s start when it lets go', () => {
    const b = withColumn([]), s = newBattle([route], b, 1), a = asset(b, 'hog');
    orderStrike(s, a, bomb(a), { x: 0, y: 0 }, { x: 0, y: 200 });
    const f = s.flights[0]!, at = flightAt(f, f.releaseAt);
    expect(at.x).toBeCloseTo(0, 6);
    expect(at.y).toBeCloseTo(0, 6);
    expect(f.releaseAt).toBeCloseTo(bomb(a).toImpact - a.pass!.fall, 6);
    // It comes in from behind the press, flying the drag's way (north here).
    expect(flightAt(f, f.t0).y).toBeLessThan(0);
  });
  it('a gun cannot reach the high bomber; a missile can', () => {
    expect(pass(withColumn(['zsu234']), 'buff').loss).toBe(0);
    expect(pass(withColumn(['sa9']), 'buff').loss).toBeGreaterThan(0);
  });
  it('the lesson: a careless low pass over the gun costs about half the aircraft, over gun and missile nearly all of it', () => {
    const overGun = pass(withColumn(['zsu234']), 'hog');
    expect(overGun.loss).toBeGreaterThan(35);
    expect(overGun.loss).toBeLessThan(65);
    const overBoth = pass(withColumn(['zsu234', 'sa9']), 'hog');
    expect(overBoth.loss).toBeGreaterThan(90);
  });
  it('the drag’s direction matters: the same pattern drawn so the pass keeps off the gun costs clearly less', () => {
    // The PIG's stick 900 m north of the gun (its run-in is 1.5 km): drawn northward its pass comes in over the gun;
    // drawn eastward it keeps 900 m off it, outside the gun's reach.
    const b = withColumn(['zsu234']);
    const overIt = pass(b, 'pig', { x: 0, y: 900 }, { x: 0, y: 990 }), offIt = pass(b, 'pig', { x: -45, y: 900 }, { x: 45, y: 900 });
    expect(overIt.loss).toBeGreaterThan(20);
    expect(offIt.loss).toBeLessThan(overIt.loss / 4);
  });
  it('shot down before it lets go, it drops nothing, and the asset is gone for the mission', () => {
    const b = withColumn(['zsu234', 'sa9']);
    const tough: Balance = { ...b, types: { ...b.types, zsu234: { hp: 60, aa: { kind: 'gun', range: 2500, ceiling: 1500, dps: 100 } } } };
    const s = parked(tough), a = asset(tough, 'hog'), bursts = s.bursts.length;
    orderStrike(s, a, bomb(a), { x: -40, y: 0 }, { x: 40, y: 0 });
    runFor(s, tough, 30);
    expect(s.airHp.hog).toBeLessThanOrEqual(0);
    expect(s.bursts.length).toBe(bursts);
    expect(s.flights.length).toBe(0);
    expect(isReady(s, a)).toBe(false);
    expect(s.lost).toBe(1);
  });
  it('shot down after it lets go, its strike still lands, and its fall is kept for the picture', () => {
    const b = withColumn(['zsu234']);
    // A gun that takes the HOG's 100 hit points in 5 s: it opens fire at 2 s, falls at about 5.
    const slow: Balance = { ...b, types: { ...b.types, zsu234: { hp: 60, aa: { kind: 'gun', range: 2500, ceiling: 1500, dps: 20 } } } };
    const s = parked(slow), a = asset(slow, 'hog'), bursts = s.bursts.length;
    orderStrike(s, a, bomb(a), { x: 600, y: 0 }, { x: 700, y: 0 });
    runFor(s, slow, 30);
    expect(s.airHp.hog).toBeLessThanOrEqual(0);
    expect(s.bursts.length).toBeGreaterThan(bursts);
    expect(s.falls.length).toBe(1);
    expect(s.falls[0]!.t).toBeGreaterThan(s.time - 30 + bomb(a).toImpact - a.pass!.fall);
  });
  it('the warning is what happens: the forecast while dragging equals the pass flown', () => {
    for (const [types, id] of [[['zsu234'], 'hog'], [['zsu234', 'sa9'], 'hog'], [['sa9'], 'buff'], [['zsu234', 'sa9'], 'buff']] as const) {
      const b = withColumn([...types]), s = parked(b), a = asset(b, id);
      const f = forecastPass(s, b, a, bomb(a), { x: -40, y: 0 }, { x: 40, y: 0 })!, before = s.airHp[id]!;
      orderStrike(s, a, bomb(a), { x: -40, y: 0 }, { x: 40, y: 0 });
      runFor(s, b, 60);
      expect(f.loss, `${types.join('+')} ${id}`).toBeCloseTo(before - Math.max(0, s.airHp[id]!), 6);
      if (f.loss > 0) expect(f.hot.length).toBeGreaterThan(0);
    }
  });
  it('the warning says which weapons do the harm: the loss split between guns and missiles', () => {
    const split = (types: string[], id: string) => {
      const b = withColumn(types), s = parked(b), a = asset(b, id);
      return forecastPass(s, b, a, bomb(a), { x: -40, y: 0 }, { x: 40, y: 0 })!;
    };
    // Guns alone: all of it the guns'; missiles alone: all of it the missiles'.
    const guns = split(['zsu234'], 'hog'), missiles = split(['sa9'], 'buff');
    expect(guns.loss).toBeGreaterThan(0);
    expect(guns.lossBy.gun).toBeCloseTo(guns.loss, 9);
    expect(guns.lossBy.missile).toBeCloseTo(0, 9);
    expect(missiles.lossBy.gun).toBe(0);
    expect(missiles.lossBy.missile).toBeCloseTo(missiles.loss, 9);
    // Both: each has a share, and the shares are the loss (overkill shared out when the aircraft goes down).
    const both = split(['zsu234', 'sa9'], 'hog');
    expect(both.lossBy.gun).toBeGreaterThan(0);
    expect(both.lossBy.missile).toBeGreaterThan(0);
    expect(both.lossBy.gun + both.lossBy.missile).toBeCloseTo(both.loss, 9);
    // Nothing reaching the pass: nothing to split.
    expect(split([], 'hog').lossBy).toEqual({ gun: 0, missile: 0 });
  });
  it('lays the pass along the pattern as laid, from the press', () => {
    const b = withColumn([]), a = asset(b, 'buff'), laid = layPattern(bomb(a).pattern, { x: 0, y: 0 }, { x: 300, y: 0 }, 0);
    expect(laid.heading).toBeCloseTo(Math.PI / 2, 6);
  });
  it('breaks after the release: a banked turn away from the nearest anti-aircraft, climbing, along one path', () => {
    for (const [gunAt, away] of [[{ x: 400, y: 900 }, -1], [{ x: -400, y: 900 }, 1]] as const) {
      // A gun parked east (then west) of a northbound pass's release point: the break turns from it.
      const b = withColumn(['zsu234']), s = newBattle([routeOf([[gunAt.x + 300, gunAt.y], [gunAt.x, gunAt.y]])], b, 1), a = asset(b, 'hog');
      runFor(s, b, 60);
      orderStrike(s, a, bomb(a), { x: 0, y: 900 }, { x: 0, y: 990 });
      const f = s.flights[0]!, tb = f.releaseAt + BREAK.delay;
      expect(f.side).toBe(away);
      const at = flightPose(f, tb), late = flightPose(f, tb + BREAK.turn / BREAK.rate + 2), mid = flightPose(f, tb + 1.5);
      // Straight until the break; then off to its side, turned a quarter, banked into the turn, and higher.
      expect(at.x).toBeCloseTo(0, 6);
      expect(Math.sign(late.x)).toBe(away);
      expect(late.heading - f.heading).toBeCloseTo(away * BREAK.turn, 6);
      expect(Math.sign(mid.bank)).toBe(away);
      expect(late.height).toBeGreaterThan(f.height + 100);
      // One path: a small step in time is a small step in place, through the break.
      for (let t = f.releaseAt; t < f.endAt; t += 0.1) {
        const p = flightAt(f, t), q = flightAt(f, t + 0.02);
        expect(Math.hypot(q.x - p.x, q.y - p.y)).toBeCloseTo(f.speed * 0.02, 3);
      }
    }
  });
});
