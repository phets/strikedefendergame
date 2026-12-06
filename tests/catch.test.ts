/**
 * What an aim would catch (a video game's rules; the owner, 2026-11-29): the vehicles the page lights while aiming are
 * the ones the order then hurts, and each hit takes its whole damage anywhere inside its area (flat, no falloff).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { newBattle } from '../src/rules/state';
import { orderStrike } from '../src/rules/order';
import { stepBattle } from '../src/rules/step';
import { vehiclePlace } from '../src/rules/vehicles';
import type { Balance } from '../src/rules/spec';
import { catchOf } from '../src/rules/catch';
import { routeOf } from '../src/rules/road';
import { runFor } from './support/battle';

// One road east to west; a column with no anti-aircraft (nothing shoots the passes down) and nothing of ours on the
// ground (nothing halts it), so the column drives on to the impact as foreseen.
const SHIPPED = balance as unknown as Balance;
const B: Balance = {
  ...SHIPPED, waves: undefined, fleet: undefined, spots: [], position: { x: 0, y: 0, radius: 200, hold: 1e9, drain: 0 }, entries: [[4000, 0]],
  column: { ...SHIPPED.column, types: SHIPPED.column.types.filter(t => !SHIPPED.types[t]?.aa) },
};
const route = routeOf([[4000, 0], [2000, 400], [0, 0]]);

describe('what an aim would catch', () => {
  it('lights exactly the vehicles the order then hurts, for every weapon and many seeds', () => {
    // (Not the WEASEL's: it takes only anti-aircraft, none here; the last test has it refused.)
    let lit = 0;
    for (const a of B.assets.filter(q => !q.weapon.drop && q.weapon.guided?.only !== 'aa')) for (let seed = 1; seed <= 6; seed++) {
      const s = newBattle([route], B, seed), w = a.weapon;
      runFor(s, B, B.column.firstAt + 25);
      const lead = s.vehicles[0]!, ahead = lead.along + B.column.speed * w.toImpact - 2 * B.column.gap;
      const p = vehiclePlace(s, { ...lead, along: ahead }), q = vehiclePlace(s, { ...lead, along: ahead + 60 });
      const seen = catchOf(s, a, w, p, q), hp = new Map(s.vehicles.map(v => [v.id, v.hp]));
      expect(seen.ghosts.length, a.id).toBeGreaterThan(0);
      expect(orderStrike(s, a, w, p, q), a.id).toBe(true);
      while (s.strikes.length || s.missiles.length) stepBattle(s, B);
      const hurt = s.vehicles.filter(v => v.hp < hp.get(v.id)!).map(v => v.id).sort();
      expect(hurt, `${a.id} seed ${seed}`).toEqual([...seen.caught].sort());
      lit += seen.caught.length;
      if (!w.guided) expect(seen.at).toBeCloseTo(s.time, 1);
    }
    expect(lit).toBeGreaterThan(20);
  });

  it('a hit takes its whole damage anywhere inside its area', () => {
    // One shell, no scatter, 7 damage: the light battery's, re-tabled.
    const light = B.assets.find(q => q.weapon.pattern.shape === 'salvo')!;
    const w = { ...light.weapon, pattern: { shape: 'salvo' as const, count: 1, radius: 0 }, scatter: 0, damage: 7 };
    const T: Balance = { ...B, assets: B.assets.map(q => (q.id === light.id ? { ...q, weapon: w } : q)) }, a = T.assets.find(q => q.id === light.id)!;
    const s = newBattle([route], T, 1);
    runFor(s, T, T.column.firstAt + 25);
    const v = s.vehicles[0]!, at = vehiclePlace(s, { ...v, along: v.along + B.column.speed * w.toImpact });
    // Aimed just inside the area's edge from the vehicle's body (and the next vehicle, a gap behind, out of it).
    const off = { x: at.x, y: at.y + B.column.body + w.radius - 1 }, before = v.hp;
    expect(orderStrike(s, a, w, off, off)).toBe(true);
    while (s.strikes.length) stepBattle(s, T);
    expect(before - v.hp).toBeCloseTo(7, 6);
  });

  it('a drop catches nothing; an order that cannot be given catches nothing', () => {
    const c130 = B.assets.find(q => q.weapon.drop)!, weasel = B.assets.find(q => q.weapon.guided?.only === 'aa')!;
    const s = newBattle([route], B, 1);
    runFor(s, B, B.column.firstAt + 25);
    const p = vehiclePlace(s, s.vehicles[0]!);
    expect(catchOf(s, c130, c130.weapon, p, p).caught).toEqual([]);
    // The WEASEL with no anti-aircraft to take: refused, so nothing lit.
    expect(catchOf(s, weasel, weasel.weapon, p, p)).toEqual({ at: s.time, caught: [], ghosts: [] });
    expect(orderStrike(s, weasel, weasel.weapon, p, p)).toBe(false);
  });
});
