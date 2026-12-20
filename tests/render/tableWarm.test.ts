/**
 * The table's draws joined to the world's warm-up walk (in the strike video game; src/render/core/tableWarm.ts, the
 * load's tail shortened, 2026-12-20): a world's walk gets the joined table's side, none where no table joined or the
 * table declines the world, and a table that left gives none (but never takes away a newer table's join).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { joinTableWarm, tableWarmOf, type TableWarm } from '../../src/render/core/tableWarm';
import type { TableWorld } from '../../src/render/core/tableWorld';

/** A side that does nothing. */
const sideOf = (): TableWarm => ({ prepare: () => undefined, draw: () => Promise.resolve({ wait: Promise.resolve() }), progress: () => undefined, done: () => undefined, free: () => undefined });
const world = {} as TableWorld, other = {} as TableWorld;

describe('the table joined to the world\'s walk', () => {
  it('gives no side before a table joins', () => {
    expect(tableWarmOf(world)).toBeNull();
  });
  it('gives the joined table\'s side, or none for a world it declines', () => {
    const side = sideOf();
    const leave = joinTableWarm(w => (w === world ? side : null));
    expect(tableWarmOf(world)).toBe(side);
    expect(tableWarmOf(other)).toBeNull();
    leave();
    expect(tableWarmOf(world)).toBeNull();
  });
  it('an old table leaving keeps the newer one joined', () => {
    const side = sideOf();
    const leaveOld = joinTableWarm(() => null);
    const leaveNew = joinTableWarm(() => side);
    leaveOld();
    expect(tableWarmOf(world)).toBe(side);
    leaveNew();
  });
});
