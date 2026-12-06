/**
 * The video game's tests: convoy spacing (src/rules/state.ts, step.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { newBattle } from '../src/rules/state';
import { stepBattle } from '../src/rules/step';
import type { Balance } from '../src/rules/spec';
import type { Battle } from '../src/rules/state';
import { runFor, STEPS_PER_SECOND, straightRoute } from './support/battle';

// A video game's rules: convoy spacing (the owner, 2026-11-28: "Such crowding should only be created artificially using
// the fixed emplacements"). Three waves of three tanks sent a second apart onto one straight 3 km road; the position far
// off, so the road's end is only where they stop.
const SHIPPED = balance as unknown as Balance;
const b: Balance = {
  ...SHIPPED, fleet: { start: [] }, spots: [],
  waves: { first: 0, every: 1, mixes: [['t72', 't72', 't72'], ['t72', 't72', 't72'], ['t72', 't72', 't72']], growth: [], bonus: 0, bonusGrowth: 0, last: 3 },
  position: { x: 9000, y: 9000, radius: 10, hold: 1e9, drain: 0 },
};
const route = straightRoute(3000), gap = b.column.gap, jam = b.column.jam!;
/** The gaps between neighbours on the road, foremost first. */
const gaps = (s: Battle) => { const a = s.vehicles.map(v => v.along).sort((p, q) => q - p); return a.slice(1).map((x, k) => a[k]! - x); };

describe('convoy spacing', () => {
  it('has a jam tighter than the gap and tight enough to crowd (two bodies overlap)', () => {
    expect(jam).toBeLessThan(gap);
    expect(jam).toBeLessThan(2 * b.column.body);
  });

  it('waves sent a second apart queue at the entry and come on a convoy gap apart, none passing', () => {
    const s = newBattle([route], b, 1);
    runFor(s, b, 4);
    expect(s.sent).toBe(3);
    // Each new wave queued behind the last vehicle on the road.
    for (const d of gaps(s)) expect(d).toBeGreaterThanOrEqual(gap - 1e-6);
    runFor(s, b, 120);
    for (const d of gaps(s)) expect(d).toBeGreaterThanOrEqual(gap - 1e-6);
    // Sent order kept: wave 0 ahead of wave 1 ahead of wave 2.
    const order = [...s.vehicles].sort((p, q) => q.along - p.along).map(v => v.wave);
    expect(order).toEqual([0, 0, 0, 1, 1, 1, 2, 2, 2]);
  });

  it('waves on separate routes of one road (a mission makes one route a wave) keep the convoy gap between them too', () => {
    const twin = straightRoute(3000), s = newBattle([route, twin], b, 1);
    runFor(s, b, 60);
    expect(new Set(s.vehicles.map(v => v.route))).toEqual(new Set([0, 1]));
    for (const d of gaps(s)) expect(d).toBeGreaterThanOrEqual(gap - 1e-6);
  });

  it('at the road’s end the lead stops and the column jams up behind it, none on top of another', () => {
    const s = newBattle([route], b, 1);
    runFor(s, b, 360);
    const lead = [...s.vehicles].sort((p, q) => q.along - p.along)[0]!;
    expect(lead.along).toBeCloseTo(route.length, 6);
    for (const d of gaps(s)) expect(d).toBeCloseTo(jam, 6);
    expect(s.vehicles.filter(v => v !== lead).every(v => v.isHalted)).toBe(true);
  });

  it('a stopped lead jams the column back from it: the ones behind close up one after another, never backing up', () => {
    const s = newBattle([route], b, 1);
    let was = s.vehicles.map(v => v.along);
    for (let k = 0; k < 360 * STEPS_PER_SECOND; k++) {
      stepBattle(s, b);
      const now = s.vehicles.map(v => v.along);
      for (let i = 0; i < was.length; i++) expect(now[i]!).toBeGreaterThanOrEqual(was[i]! - 1e-9);
      was = now;
    }
  });
});
