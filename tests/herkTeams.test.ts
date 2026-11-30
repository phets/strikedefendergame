/**
 * The HERK's paths (a video game's rules; R5, the owner's card of 2026-11-30): path A drops teams that fire harder,
 * then reach further too; path B drops tougher teams, then tougher again. Each node sets the drop's unit row
 * (src/balance.json `units`), so a team keeps the row it was dropped as.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { isLost, newBattle, orderStrike, routesOf, step, type Balance, type Battle } from '../src/rules/battle';
import { play } from '../src/rules/bot';
import { placesNear, PLACE_REACH, rowOf } from '../src/rules/ground';
import { routeOf } from '../src/rules/road';
import { roadGraph } from '../src/rules/roadGraph';
import { withTrees } from '../src/rules/trees';
import { TREES } from '../src/missions';

const SHIPPED = balance as unknown as Balance;
const route = routeOf([[3000, 0], [0, 0]]);
const houses = [1440, 1500, 1560].map((x, k) => ({ id: `h${k}`, x, y: 40, heading: 0, kind: 'building' as const }));
const run = (s: Battle, b: Balance, seconds: number) => { for (let k = 0; k < seconds * 50; k++) step(s, b); };
/** The table with the HERK's tree owned to `depth` nodes of path `path`, a quiet road and three houses. */
const table = (path: 'a' | 'b' | null, depth: number): Balance => ({
  ...withTrees(SHIPPED, TREES, { trees: { c130: { standard: false, path, depth } } }),
  waves: undefined, column: { ...SHIPPED.column, types: [], firstAt: 1e9, every: 1e9 },
  position: { x: 9000, y: 9000, radius: 10, hold: 1e9, drain: 0 }, fleet: { start: ['c130'] }, spots: houses,
});
/** The row the teams of a drop hold their houses as, with the tree as `table` has it. */
const dropped = (path: 'a' | 'b' | null, depth: number) => {
  const b = table(path, depth), s = newBattle([route], b, 1), a = s.fleet[0]!;
  s.money = 1000;
  expect(orderStrike(s, a, a.weapon, { x: 1500, y: 0 }, { x: 1560, y: 0 })).toBe(true);
  run(s, b, a.weapon.toImpact + 1);
  expect(s.units).toHaveLength(3);
  return rowOf(b, s.units[0]!);
};

describe('the HERK’s paths', () => {
  const para = dropped(null, 0);

  it('path A: the teams fire harder, then reach further as well', () => {
    const hard = dropped('a', 1), far = dropped('a', 2);
    expect(hard.damage).toBeGreaterThan(para.damage);
    expect(hard.reach).toBe(para.reach);
    expect(far.damage).toBe(hard.damage);
    expect(far.reach).toBeGreaterThan(para.reach);
  });

  it('path B: the teams are tougher, then tougher again, their fire unchanged', () => {
    const tough = dropped('b', 1), tougher = dropped('b', 2);
    expect(tough.hp).toBeGreaterThan(para.hp);
    expect(tougher.hp).toBeGreaterThan(tough.hp);
    for (const r of [tough, tougher]) expect([r.damage, r.reach, r.reload]).toEqual([para.damage, para.reach, para.reload]);
  });

  it('every team row a node names is a building unit of the table, sold nowhere', () => {
    const t = TREES.find(q => q.asset === 'c130')!;
    for (const n of t.paths.flatMap(p => p.nodes)) {
      const row = SHIPPED.units!.find(r => r.id === n.set?.['weapon.drop.row']);
      expect(row, n.id).toBeDefined();
      expect([row!.fits, row!.price], n.id).toEqual(['building', 0]);
    }
  });

  it('neither path’s teams win alone: dropped from the start and with every kill’s pay after, the position still falls', () => {
    const net = JSON.parse(readFileSync('areas/pointalpha-1985/network.json', 'utf8')), routes = routesOf(roadGraph(net.roads), SHIPPED);
    const places = (JSON.parse(readFileSync('areas/pointalpha-1985/houses.json', 'utf8')) as { places: [number, number, number][] }).places;
    for (const path of ['a', 'b'] as const) {
      const b: Balance = { ...withTrees(SHIPPED, TREES, { trees: { c130: { standard: true, path, depth: 2 } } }), spots: placesNear(routes, places, PLACE_REACH) };
      const s = newBattle(routes, b, 3), c130 = b.assets.find(a => a.weapon.drop)!;
      s.money = c130.price! + 2 * c130.weapon.drop!.cost;
      for (let k = 0; k < 25 * 60 * 50 && !isLost(s); k++) { step(s, b); if (k % 50 === 0) play(s, b, 'unitsOnly'); }
      expect(s.units.length, path).toBeGreaterThanOrEqual(1);
      expect(isLost(s), path).toBe(true);
    }
  });
});
