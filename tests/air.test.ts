import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { BREAK, flightAt, flightPose } from '../src/rules/air';
import { forecastPass, forecastPlan, isReady, newBattle, orderStrike, step, type AssetSpec, type Balance } from '../src/rules/battle';
import { layPattern } from '../src/rules/pattern';
import { routeOf } from '../src/rules/road';

// A video game's rules: aircraft on a pass over parked anti-aircraft vehicles at the origin (a short road ending there).
const SHIPPED: Balance = { ...(balance as unknown as Balance), waves: undefined, fleet: undefined };
const withColumn = (types: string[]): Balance => ({ ...SHIPPED, column: { ...SHIPPED.column, types, firstAt: 0, every: 1e9 }, position: { x: 5000, y: 5000, radius: 10, hold: 1e9, drain: 0 } });
const route = routeOf([[300, 0], [0, 0]]);
const asset = (b: Balance, id: string) => b.assets.find(a => a.id === id)!;
/** An asset's weapon that lands on an area (HOG's Mk 20 cluster, BUFF's Mk 82 stick). */
const bomb = (a: AssetSpec) => a.weapons.find(w => !w.guided && w.pattern.shape !== 'strafe')!;
/** A battle whose column has parked at the origin. */
const parked = (b: Balance) => { const s = newBattle([route], b, 1); for (let k = 0; k < 60 * 50; k++) step(s, b); return s; };
/** Flies asset `id` east-bound with the anti-aircraft at the origin mid-way along its pass, its bombs falling from
 * 100 m past it (a careless pass: over the anti-aircraft, not at it); its hit points lost. */
const pass = (b: Balance, id: string, start = { x: 100, y: 0 }, end = { x: 190, y: 0 }) => {
  const s = parked(b), a = asset(b, id), before = s.airHp[id]!;
  expect(orderStrike(s, a, bomb(a), start, end)).toBe(true);
  for (let k = 0; k < 60 * 50; k++) step(s, b);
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
  it('the lesson: a careless low pass over the gun costs about half the aircraft, over gun and missile all of it', () => {
    const overGun = pass(withColumn(['zsu234']), 'hog');
    expect(overGun.loss).toBeGreaterThan(35);
    expect(overGun.loss).toBeLessThan(65);
    const overBoth = pass(withColumn(['zsu234', 'sa9']), 'hog');
    expect(overBoth.s.airHp.hog).toBeLessThanOrEqual(0);
  });
  it('the drag’s direction matters: the same pattern drawn so the pass keeps off the gun costs clearly less', () => {
    // The pattern 900 m north of the gun: drawn northward its pass comes in over the gun; drawn eastward it keeps
    // 900 m off it, outside the gun's reach.
    const b = withColumn(['zsu234']);
    const overIt = pass(b, 'hog', { x: 0, y: 900 }, { x: 0, y: 990 }), offIt = pass(b, 'hog', { x: -45, y: 900 }, { x: 45, y: 900 });
    expect(overIt.loss).toBeGreaterThan(20);
    expect(offIt.loss).toBeLessThan(overIt.loss / 4);
  });
  it('shot down before it lets go, it drops nothing, and the asset is gone for the mission', () => {
    const b = withColumn(['zsu234', 'sa9']);
    const tough: Balance = { ...b, types: { ...b.types, zsu234: { hp: 60, aa: { kind: 'gun', range: 2500, ceiling: 1500, dps: 100 } } } };
    const s = parked(tough), a = asset(tough, 'hog'), bursts = s.bursts.length;
    orderStrike(s, a, bomb(a), { x: -40, y: 0 }, { x: 40, y: 0 });
    for (let k = 0; k < 30 * 50; k++) step(s, tough);
    expect(s.airHp.hog).toBeLessThanOrEqual(0);
    expect(s.bursts.length).toBe(bursts);
    expect(s.flights.length).toBe(0);
    expect(isReady(s, a)).toBe(false);
    expect(s.lost).toBe(1);
  });
  it('shot down after it lets go, its strike still lands, and its fall is kept for the picture', () => {
    const b = withColumn(['zsu234']);
    // A gun that takes the HOG's 100 hit points in 10 s: it lets go at 8 s, falls at about 10.
    const slow: Balance = { ...b, types: { ...b.types, zsu234: { hp: 60, aa: { kind: 'gun', range: 2500, ceiling: 1500, dps: 10 } } } };
    const s = parked(slow), a = asset(slow, 'hog'), bursts = s.bursts.length;
    orderStrike(s, a, bomb(a), { x: 600, y: 0 }, { x: 700, y: 0 });
    for (let k = 0; k < 30 * 50; k++) step(s, slow);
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
      for (let k = 0; k < 60 * 50; k++) step(s, b);
      expect(f.loss, `${types.join('+')} ${id}`).toBeCloseTo(before - Math.max(0, s.airHp[id]!), 6);
      if (f.loss > 0) expect(f.hot.length).toBeGreaterThan(0);
    }
  });
  it('lays the pass along the pattern as laid, from the press', () => {
    const b = withColumn([]), a = asset(b, 'buff'), laid = layPattern(bomb(a).pattern, { x: 0, y: 0 }, { x: 300, y: 0 }, 0);
    expect(laid.heading).toBeCloseTo(Math.PI / 2, 6);
  });
  it('a combined strike: the plan’s warning for each aircraft is what each loses, and they share the guns’ fire', () => {
    for (const types of [['zsu234'], ['zsu234', 'sa9']]) {
      const b: Balance = { ...withColumn(types), fleet: { start: ['hog', 'hog'] } };
      const s = parked(b), [one, two] = s.fleet.filter(a => a.template === 'hog');
      // Two careless passes side by side over the anti-aircraft, ordered in the same instant.
      const orders = [{ a: one!, w: bomb(one!), start: { x: 100, y: 0 }, end: { x: 190, y: 0 } }, { a: two!, w: bomb(two!), start: { x: 100, y: 60 }, end: { x: 190, y: 60 } }];
      const plan = forecastPlan(s, b, orders), alone = forecastPass(s, b, one!, bomb(one!), orders[0]!.start, orders[0]!.end)!;
      const before = orders.map(o => s.airHp[o.a.id]!);
      for (const o of orders) expect(orderStrike(s, o.a, o.w, o.start, o.end)).toBe(true);
      for (let k = 0; k < 60 * 50; k++) step(s, b);
      orders.forEach((o, k) => expect(plan[k]!.loss).toBeCloseTo(before[k]! - Math.max(0, s.airHp[o.a.id]!), 9));
      // The gun fires at one at a time: together they lose less than twice what one alone would.
      if (types.length === 1) expect(plan[0]!.loss + plan[1]!.loss).toBeLessThan(1.5 * alone.loss);
    }
  });
  it('a plan cannot order one aircraft twice: the second order of the same aircraft forecasts nothing', () => {
    const b = withColumn(['zsu234']), s = parked(b), a = asset(b, 'hog');
    const plan = forecastPlan(s, b, [{ a, w: bomb(a), start: { x: 100, y: 0 }, end: { x: 190, y: 0 } }, { a, w: bomb(a), start: { x: 100, y: 60 }, end: { x: 190, y: 60 } }]);
    expect(plan[0]).not.toBeNull();
    expect(plan[1]).toBeNull();
  });
  it('breaks after the release: a banked turn away from the nearest anti-aircraft, climbing, along one path', () => {
    for (const [gunAt, away] of [[{ x: 400, y: 900 }, -1], [{ x: -400, y: 900 }, 1]] as const) {
      // A gun parked east (then west) of a northbound pass's release point: the break turns from it.
      const b = withColumn(['zsu234']), s = newBattle([routeOf([[gunAt.x + 300, gunAt.y], [gunAt.x, gunAt.y]])], b, 1), a = asset(b, 'hog');
      for (let k = 0; k < 60 * 50; k++) step(s, b);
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
