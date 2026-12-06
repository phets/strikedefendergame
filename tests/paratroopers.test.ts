/**
 * The video game's tests: the paratroopers (src/rules/ground.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { dropPreview, orderStrike } from '../src/rules/order';
import { newBattle } from '../src/rules/state';
import type { Balance } from '../src/rules/spec';
import { dropPlan, dropTargets, isFree, placesNear, PLACE_REACH } from '../src/rules/ground';
import { runFor, straightRoute } from './support/battle';

// A video game's rules: paratroopers from a C-130 (the owner, 2026-11-28). One straight road of 3 km from the east to
// the origin; houses along it; the position far off. The C-130's drop is a stick of three teams; each glides to a free
// roof within reach and holds it; a drop where any team could not reach a roof is refused; a drop costs money. The
// teams go to the free houses nearest the press (the owner, 2026-11-29); the drag sets only the C-130's heading.
const SHIPPED = balance as unknown as Balance;
const C130 = SHIPPED.assets.find(a => a.weapon.drop)!, DROP = C130.weapon.drop!;
const route = straightRoute(3000);
/** Houses at (x, 40) for each x. */
const houses = (...xs: number[]) => xs.map((x, k) => ({ id: `h${k}`, x, y: 40, heading: 0, kind: 'building' as const }));
const table = (spots: NonNullable<Balance['spots']>): Balance => ({
  ...SHIPPED, waves: undefined, column: { ...SHIPPED.column, types: [], firstAt: 1e9, every: 1e9 },
  position: { x: 9000, y: 9000, radius: 10, hold: 1e9, drain: 0 }, fleet: { start: ['c130'] }, spots,
});

describe('paratroopers', () => {
  it('a battle’s places are the area’s houses within reach of its routes', () => {
    const spots = placesNear([route], [[1000, 100, 7], [1000, PLACE_REACH + 50, 8], [5000, 0, 9]], PLACE_REACH);
    expect(spots).toEqual([{ id: 'h0', x: 1000, y: 100, heading: 0, kind: 'building', building: 7 }]);
  });

  it('a drop lands each team on its own free roof, at the drop’s cost, and they hold the houses', () => {
    const b = table(houses(1440, 1500, 1560)), s = newBattle([route], b, 1), a = s.fleet[0]!;
    s.money = 1000;
    expect(orderStrike(s, a, a.weapon, { x: 1500, y: 0 }, { x: 1560, y: 0 })).toBe(true);
    expect(s.money).toBe(1000 - DROP.cost);
    // The plan kept on the strike from the order (the picture glides each canopy to its roof), one house a team.
    const planned = s.strikes[0]!.houses!;
    expect([...planned].sort()).toEqual(['h0', 'h1', 'h2']);
    runFor(s, b, C130.weapon.toImpact + 1);
    expect(s.units.map(u => u.spot)).toEqual(planned);
    expect(s.units.every(u => u.row === DROP.row)).toBe(true);
    expect(['h0', 'h1', 'h2'].some(id => isFree(s, id))).toBe(false);
    expect(s.chutes ?? []).toEqual([]);
  });

  it('refuses a drop where any team could not glide to a free roof, and one it cannot pay for', () => {
    const b = table(houses(1500)), s = newBattle([route], b, 1), a = s.fleet[0]!;
    s.money = 1000;
    // One house for three teams: refused, nothing paid, the C-130 still ready.
    expect(orderStrike(s, a, a.weapon, { x: 1500, y: 0 }, { x: 1560, y: 0 })).toBe(false);
    expect(s.money).toBe(1000);
    // Open country: refused.
    expect(orderStrike(s, a, a.weapon, { x: 2440, y: 0 }, { x: 2560, y: 0 })).toBe(false);
    // Enough houses, but no money for the drop.
    const two = table(houses(1440, 1500, 1560)), t = newBattle([route], two, 1);
    t.money = DROP.cost - 1;
    expect(orderStrike(t, t.fleet[0]!, t.fleet[0]!.weapon, { x: 1440, y: 0 }, { x: 1560, y: 0 })).toBe(false);
  });

  it('plans one house a team, the nearest free within the glide less the scatter, none twice', () => {
    const b = table(houses(1000, 1010, 1500)), s = newBattle([route], b, 1);
    const plan = dropPlan(s, b, [{ x: 1000, y: 0 }, { x: 1000, y: 0 }], DROP, 0);
    expect(plan!.map(p => p.id)).toEqual(['h0', 'h1']);
    expect(dropPlan(s, b, [{ x: 1000, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 0 }], DROP, 0)).toBeNull();
    // Which team finds no house, for the page to mark it on the refused line.
    expect(dropTargets(s, b, [{ x: 1000, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 0 }], DROP, 0).map(p => p?.id ?? null)).toEqual(['h0', 'h1', null]);
    // Out of reach once the scatter is kept in hand.
    expect(dropPlan(s, b, [{ x: 1500, y: -DROP.glide + 5 }], DROP, 10)).toBeNull();
  });

  it('the preview lights the houses the order then takes: the same aims, drawn once, for any state of the dice', () => {
    // Houses every 30 m along the road.
    const b = table(houses(...Array.from({ length: 30 }, (_, k) => 1100 + 30 * k)));
    for (let seed = 1; seed <= 12; seed++) {
      const s = newBattle([route], b, seed), a = s.fleet[0]!;
      s.money = 1000;
      // Some draws used first, as a battle running would.
      for (let k = 0; k < seed; k++) s.rng.next();
      const from = { x: 1300, y: 0 }, to = { x: 1600, y: 0 };
      const shown = dropPreview(s, a.weapon, from).map(h => h?.id ?? null), state = s.rng.state;
      // The preview draws nothing.
      expect(s.rng.state).toBe(state);
      expect(orderStrike(s, a, a.weapon, from, to)).toBe(shown.every(Boolean));
      if (!shown.every(Boolean)) continue;
      expect(s.strikes[0]!.houses).toEqual(shown);
      // The houses nearest the press, and each team aimed at its own (it comes down within its scatter of it).
      const near = b.spots!.map(h => ({ id: h.id, d: Math.hypot(h.x - from.x, h.y - from.y) })).sort((p, q) => p.d - q.d).slice(0, shown.length).map(h => h.id);
      expect([...shown].sort()).toEqual([...near].sort());
      s.strikes[0]!.impacts.forEach((p, k) => { const h = b.spots!.find(q => q.id === shown[k])!; expect(Math.hypot(p.x - h.x, p.y - h.y)).toBeLessThanOrEqual(a.weapon.scatter + 1e-9); });
      // And the teams come down in them.
      runFor(s, b, C130.weapon.toImpact + 1);
      expect(s.units.map(u => u.spot)).toEqual(shown);
    }
  });

  it('the C-130 flies in for six seconds or more before its release, low enough to be seen (Rendering, 2026-11-29)', () => {
    const b = table(houses(1440, 1500, 1560)), s = newBattle([route], b, 1), a = s.fleet[0]!;
    s.money = 1000;
    expect(orderStrike(s, a, a.weapon, { x: 1500, y: 0 }, { x: 1560, y: 0 })).toBe(true);
    const f = s.flights[0]!;
    expect(f.releaseAt - s.time).toBeGreaterThanOrEqual(6);
    expect(f.height).toBeLessThanOrEqual(200);
  });

  it('a C-130 shot down before the release drops no one', () => {
    const b = table(houses(1440, 1500, 1560)), s = newBattle([route], b, 1), a = s.fleet[0]!;
    s.money = 1000;
    expect(orderStrike(s, a, a.weapon, { x: 1500, y: 0 }, { x: 1560, y: 0 })).toBe(true);
    s.airHp[a.id] = 0;
    runFor(s, b, C130.weapon.toImpact + 1);
    expect(s.units).toEqual([]);
  });

  it('a team whose house was taken meanwhile comes down short of a roof: lost, a white cloth where it fell', () => {
    const b = table(houses(1440, 1500, 1560)), s = newBattle([route], b, 1), a = s.fleet[0]!;
    s.money = 1000;
    expect(orderStrike(s, a, a.weapon, { x: 1500, y: 0 }, { x: 1560, y: 0 })).toBe(true);
    // Another team in the middle house before this drop lands.
    s.units.push({ id: 'x', row: DROP.row, spot: 'h1', hp: 200, readyAt: 0, reloadAt: 0 });
    runFor(s, b, C130.weapon.toImpact + 1);
    expect(s.units.length).toBe(3);
    expect(s.chutes?.length).toBe(1);
  });
});
