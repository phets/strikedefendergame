/**
 * The COBRA's hover (a video game's rules; R4, its tree's path A step 2, the owner, 2026-11-30: "hovers and fights"):
 * after its missiles strike it stays over its launch point for its pass's `hover` seconds while it has rounds left; a
 * call in that time launches from there at once, with no new pass; it leaves when its last missile strikes, or when
 * the hover runs out; a call too far off ends the hover and flies a new pass.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { flightPose } from '../src/rules/air';
import { HOVER_REACH, hoverOf, orderStrike } from '../src/rules/order';
import { newBattle } from '../src/rules/state';
import { stepBattle } from '../src/rules/step';
import { vehiclePlace } from '../src/rules/vehicles';
import { chargeGapOf, type AssetSpec, type Balance } from '../src/rules/spec';
import type { Battle } from '../src/rules/state';
import { withNode } from '../src/rules/trees';
import { TREES } from '../src/missions';
import { STEPS_PER_SECOND, straightRoute } from './support/battle';

const SHIPPED = balance as unknown as Balance;
const route = straightRoute(4000);
/** A road east to west, a column of six T-72s (no anti-aircraft), the COBRA with its tree to `node`. */
const tableOf = (node: string | null): Balance => {
  const b = node ? withNode(SHIPPED, TREES, node) : SHIPPED;
  return { ...b, waves: undefined, fleet: { start: ['cobra'] }, spots: [], position: { x: 0, y: 0, radius: 200, hold: 1e9, drain: 0 }, entries: [[4000, 0]], column: { ...b.column, types: ['t72', 't72', 't72', 't72', 't72', 't72'] } };
};
const run = (s: Battle, b: Balance, seconds: number) => { for (let k = 0; k < Math.round(seconds * STEPS_PER_SECOND); k++) stepBattle(s, b); };
/** A battle with the column on the road and the COBRA ready. */
const battleOf = (b: Balance) => {
  const s = newBattle([route], b, 1);
  run(s, b, b.column.firstAt + 6 * b.column.every + 30);
  return { s, a: s.fleet.find(q => q.id === 'cobra')! as AssetSpec };
};
/** The running vehicle nearest `x` along the road. */
const near = (s: Battle, x: number) => s.vehicles.filter(v => v.hp > 0).sort((p, q) => Math.abs(vehiclePlace(s, p).x - x) - Math.abs(vehiclePlace(s, q).x - x))[0]!;

describe('the COBRA’s hover', () => {
  it('without the node it breaks away at once, as before', () => {
    const b = tableOf(null), { s, a } = battleOf(b), v = s.vehicles.find(q => q.hp > 0)!;
    expect(orderStrike(s, a, a.weapon, vehiclePlace(s, v), vehiclePlace(s, v))).toBe(true);
    expect(s.flights[0]!.holdUntil).toBeUndefined();
  });

  it('with it, holds still over its launch point after the strike, then breaks away', () => {
    const b = tableOf('cobra-hover'), { s, a } = battleOf(b), hover = a.pass!.hover!;
    expect(hover).toBeGreaterThan(0);
    const v = s.vehicles.find(q => q.hp > 0)!;
    expect(orderStrike(s, a, a.weapon, vehiclePlace(s, v), vehiclePlace(s, v))).toBe(true);
    const f = s.flights[0]!, at = flightPose(f, f.releaseAt);
    expect(f.holdUntil).toBeGreaterThan(f.releaseAt + hover);
    for (const t of [f.releaseAt + 1, f.holdUntil! - 0.1]) expect(flightPose(f, t)).toMatchObject({ x: at.x, y: at.y, height: at.height, bank: 0 });
    expect(Math.hypot(flightPose(f, f.holdUntil! + 5).x - at.x, flightPose(f, f.holdUntil! + 5).y - at.y)).toBeGreaterThan(50);
    run(s, b, f.holdUntil! - s.time + 1);
    expect(hoverOf(s, a)).toBeNull();
  });

  it('a call while it hovers launches from there at once: no new pass, one more charge spent, ready after its charge gap', () => {
    const b = tableOf('cobra-hover'), { s, a } = battleOf(b), v = s.vehicles.find(q => q.hp > 0)!;
    expect(orderStrike(s, a, a.weapon, vehiclePlace(s, v), vehiclePlace(s, v))).toBe(true);
    const f = s.flights[0]!, over = flightPose(f, f.releaseAt);
    run(s, b, f.releaseAt - s.time + chargeGapOf(a) + 1);
    expect(hoverOf(s, a)).toBe(f);
    const w = near(s, over.x - 300), before = s.rounds[a.id]![a.weapon.id]!;
    expect(orderStrike(s, a, a.weapon, vehiclePlace(s, w), vehiclePlace(s, w))).toBe(true);
    expect(s.flights).toHaveLength(1);
    expect(s.rounds[a.id]![a.weapon.id]).toBe(before - 1);
    const m = s.missiles.at(-1)!;
    expect([m.flight, m.target, m.launchAt]).toEqual([f.id, w.id, s.time + a.weapon.guided!.lead]);
    expect(s.readyAt[a.id]).toBeCloseTo(s.time + chargeGapOf(a));
    // A step past its launch: one step's flight from where it hovers.
    run(s, b, a.weapon.guided!.lead + 0.02);
    const at = s.missiles.find(q => q.id === m.id)!.at!;
    expect(Math.hypot(at.x - over.x, at.y - over.y)).toBeLessThanOrEqual(a.weapon.guided!.speed * 0.04 + 1e-6);
  });

  it('leaves when its last missile strikes; its cooldown runs from its last call', () => {
    const b = tableOf('cobra-hover'), { s, a } = battleOf(b);
    for (let k = 0; s.rounds[a.id]![a.weapon.id]! > 0; k++) {
      expect(k).toBeLessThan(10);
      run(s, b, Math.max(0, s.readyAt[a.id]! - s.time) + 0.1);
      const v = s.vehicles.find(q => q.hp > 0)!;
      expect(orderStrike(s, a, a.weapon, vehiclePlace(s, v), vehiclePlace(s, v))).toBe(true);
    }
    expect(s.flights).toHaveLength(1);
    const f = s.flights[0]!, struck = f.holdUntil!;
    expect(s.readyAt[a.id]).toBeCloseTo(s.time + a.cooldown);
    run(s, b, struck - s.time + 1);
    expect(hoverOf(s, a)).toBeNull();
  });

  it('a call beyond its reach ends the hover and flies a new pass', () => {
    const b = tableOf('cobra-hover'), { s, a } = battleOf(b), g = a.weapon.guided!;
    const v = near(s, 3000);
    expect(orderStrike(s, a, a.weapon, vehiclePlace(s, v), vehiclePlace(s, v))).toBe(true);
    const f = s.flights[0]!, over = flightPose(f, f.releaseAt);
    run(s, b, f.releaseAt - s.time + chargeGapOf(a) + 1);
    const far = s.vehicles.filter(q => q.hp > 0).find(q => Math.hypot(vehiclePlace(s, q).x - over.x, vehiclePlace(s, q).y - over.y) > HOVER_REACH * g.standOff);
    expect(far).toBeDefined();
    expect(orderStrike(s, a, a.weapon, vehiclePlace(s, far!), vehiclePlace(s, far!))).toBe(true);
    expect(f.holdUntil).toBeCloseTo(s.time);
    expect(s.flights).toHaveLength(2);
  });
});
