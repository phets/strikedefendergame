/**
 * The battle's snapshot for the picture (src/game/battleSnapshot.ts) in the strike video game: the vehicles on the map
 * on the ground's height, the main position first, a burst drawn for its first 3 s, and the mark it leaves kept once.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { newBattle } from '../src/rules/state';
import { stepBattle } from '../src/rules/step';
import type { Balance } from '../src/rules/spec';
import { newClock } from '../src/rules/clock';
import { routeOf } from '../src/rules/road';
import type { View } from '../src/render/view';
import { createBattleMemos } from '../src/game/battleMemos';
import { POSITION_ID, snapshotMaker } from '../src/game/battleSnapshot';
import type { HudModel } from '../src/game/hudModel';

const SHIPPED: Balance = { ...(balance as unknown as Balance), waves: undefined, fleet: undefined };
const table: Balance = { ...SHIPPED, column: { ...SHIPPED.column, types: ['t72', 't72'], firstAt: 0, every: 1e9 } };
const area = { heightAt: () => 12 } as unknown as Parameters<typeof snapshotMaker>[0]['area'];
const camera = { at: { x: 0, y: 0 }, az: 0, el: 0.6, dist: 900 };
const hud = {} as HudModel;
/** A battle run `seconds`, its snapshot maker. */
const setUp = (seconds: number) => {
  const battle = newBattle([routeOf([[3000, 0], [0, 0]])], table, 1);
  for (let k = 0; k < seconds * 50; k++) stepBattle(battle, table);
  const ctx = { battle, table, area, view: {} as View, clock: newClock(), camera };
  return { battle, snapshotOf: snapshotMaker(ctx, createBattleMemos(battle, table, area)) };
};

describe('snapshotMaker', () => {
  it('draws the vehicles on the map, on the ground, and the main position first', () => {
    const { battle, snapshotOf } = setUp(20), s = snapshotOf(hud);
    const onMap = battle.vehicles.filter(v => v.along >= 0);
    expect(onMap.length).toBeGreaterThan(0);
    expect(s.units.filter(u => u.side === 'theirs')).toHaveLength(onMap.length);
    expect(s.units.every(u => u.z === 12)).toBe(true);
    expect(s.positions[0]!.id).toBe(POSITION_ID);
    expect(s.hud).toBe(hud);
    expect(s.camera).toBe(camera);
    expect(s.clock).toEqual({ time: battle.time, speed: 1, isPaused: false });
  });
  it('draws a burst for 3 s and keeps its mark once', () => {
    const { battle, snapshotOf } = setUp(1);
    battle.bursts.push({ x: 5, y: 6, t: battle.time, radius: 20 });
    expect(snapshotOf(hud).bursts).toEqual([{ x: 5, y: 6, t: battle.time, radius: 20, z: 12 }]);
    const marks = snapshotOf(hud).marks;
    expect(marks).toHaveLength(1);
    battle.time += 4;
    const later = snapshotOf(hud);
    expect(later.bursts).toEqual([]);
    expect(later.marks).toBe(marks);
    expect(later.marks).toHaveLength(1);
  });
});
