/**
 * The battle's memos for the picture (src/game/battleMemos.ts) in the strike video game: a memo made again only for
 * another key; the enemy's groups on a road; the bridges' crossings; the memos kept the same while the battle is.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { newBattle } from '../src/rules/state';
import type { Balance } from '../src/rules/spec';
import { createBattleMemos, crossingsFrom, groupsNow, createMemo } from '../src/game/battleMemos';
import { runFor, straightRoute } from './support/battle';

const SHIPPED: Balance = { ...(balance as unknown as Balance), waves: undefined, fleet: undefined };
/** One column on a straight road 3 km long, coming at once. */
const table: Balance = { ...SHIPPED, column: { ...SHIPPED.column, types: ['t72', 't72', 't72'], firstAt: 0, every: 1e9 } };
const route = straightRoute(3000);
const flat = { heightAt: () => 7 };
/** A battle run `seconds` of game time. */
const running = (seconds: number) => { const s = newBattle([route], table, 1); runFor(s, table, seconds); return s; };

describe('createMemo', () => {
  it('holds no key at first, then the one kept', () => {
    const m = createMemo<string, number>(0);
    expect(m.value).toBe(0);
    expect(m.holds('')).toBe(false);
    expect(m.keep('a', 5)).toBe(5);
    expect(m.holds('a')).toBe(true);
    expect(m.holds('b')).toBe(false);
    expect(m.value).toBe(5);
  });
  it('tells an undefined key kept from none', () => {
    const m = createMemo<unknown, number>(0);
    expect(m.holds(undefined)).toBe(false);
    m.keep(undefined, 1);
    expect(m.holds(undefined)).toBe(true);
  });
});

describe('groupsNow', () => {
  it('makes one group of a wave on one road, its lead ahead of its middle', () => {
    const s = running(20), groups = groupsNow(s, table);
    const onRoad = s.vehicles.filter(v => v.hp > 0 && v.along >= 0 && !v.at).length;
    expect(onRoad).toBeGreaterThan(0);
    expect(groups).toHaveLength(1);
    const g = groups[0]!;
    expect(g.count).toBe(onRoad);
    // (The road runs west, to the origin: the group heads that way, its points ahead further west.)
    expect(g.along.x).toBeCloseTo(-1, 3);
    expect(g.ahead[0]!.x).toBeLessThan(g.at.x);
    expect(g.path.length).toBeGreaterThanOrEqual(2);
  });
  it('makes none before the column is on the road', () => {
    expect(groupsNow(newBattle([route], table, 1), table)).toEqual([]);
  });
});

describe('crossingsFrom', () => {
  it('draws a crossing for each bridge with a link line, upstream of its middle', () => {
    const rows = [
      { id: 'a', from: [0, 0] as const, to: [10, 20] as const, link: [[0, 0], [5, 5]] as const },
      { id: 'b', from: [0, 0] as const, to: [1, 1] as const },
      { id: 'c', link: [[1, 1], [2, 2]] as const },
    ];
    expect(crossingsFrom(rows)).toEqual([{ line: rows[0]!.link, upstream: [5, 10] }, { line: rows[2]!.link }]);
    expect(crossingsFrom(undefined)).toEqual([]);
  });
});

describe('createBattleMemos', () => {
  it('works the groups out once a frame', () => {
    const s = running(20), memos = createBattleMemos(s, table, flat);
    const first = memos.groupsOf(0);
    expect(memos.groupsOf(0)).toBe(first);
    expect(memos.groupsOf(1)).not.toBe(first);
  });
  it('keeps the bridges and crossings the same arrays while the mission\'s bridges are', () => {
    const t = { ...table, bridges: [{ id: 'a', from: [0, 0], to: [10, 0], link: [[0, 5], [10, 5]] }] } as Balance;
    const memos = createBattleMemos(newBattle([route], t, 1), t, flat);
    const bridges = memos.bridgesOf(), crossings = memos.crossingsOf();
    expect(bridges).toEqual([{ id: 'a', from: [0, 0], to: [10, 0] }]);
    expect(memos.bridgesOf()).toBe(bridges);
    expect(memos.crossingsOf()).toBe(crossings);
  });
  it('makes the fallen list again only when one more has fallen', () => {
    const s = running(1), memos = createBattleMemos(s, table, flat);
    const none = memos.fallenOf();
    expect(none).toEqual([]);
    expect(memos.fallenOf()).toBe(none);
    s.fallen[3] = { t: 2, x: 1, y: 2 } as (typeof s.fallen)[number];
    expect(memos.fallenOf()).toEqual([{ index: 3, t: 2, x: 1, y: 2 }]);
  });
  it('keeps a missile\'s track on the ground\'s height, and lets it go after it hit', () => {
    const s = running(1), memos = createBattleMemos(s, table, flat);
    s.missiles.push({ id: 'm1', at: { x: 1, y: 2, z: 30 } } as (typeof s.missiles)[number]);
    memos.keepTrails();
    expect(memos.trails.get('m1')!.pts).toEqual([{ x: 1, y: 2, z: 37, t: s.time }]);
    s.missiles.length = 0;
    memos.keepTrails();
    expect(memos.trails.get('m1')!.ended).toBe(s.time);
    s.time += 10;
    memos.keepTrails();
    expect(memos.trails.has('m1')).toBe(false);
  });
});
