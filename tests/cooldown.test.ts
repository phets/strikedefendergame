/**
 * The one cooldown and its charges (a video game; the owner, 2026-12-12; src/rules/cooldown.ts): a charge spent with
 * others left, the next is ready after the charge gap; the last spent, the cooldown runs from that order and refills
 * them all; a set partly spent never refills.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { newBattle } from '../src/rules/state';
import { orderStrike } from '../src/rules/order';
import { isReady } from '../src/rules/refusal';
import { chargeGapOf, chargesOf, type Balance } from '../src/rules/spec';
import { cooldownOf } from '../src/rules/cooldown';
import { withNode } from '../src/rules/trees';
import { TREES } from '../src/missions';
import { runFor, straightRoute } from './support/battle';

const SHIPPED = balance as unknown as Balance;
const route = straightRoute(3000);
/** A table with no column (nothing shoots back) and the fleet `start`. */
const table = (start: string[]): Balance => ({
  ...SHIPPED, waves: undefined, column: { ...SHIPPED.column, types: [], firstAt: 1e9, every: 1e9 },
  position: { x: 9000, y: 9000, radius: 10, hold: 1e9, drain: 0 }, fleet: { ...SHIPPED.fleet, start, unlocked: undefined },
});
const at = { x: 1000, y: 0 }, to = { x: 1200, y: 0 };
/** The HOG's row in table `b`. */
const hogOf = (b: Balance) => b.assets.find(a => a.id === 'hog')!;

describe('one cooldown, with charges', () => {
  it('every asset names its cooldown; the defaults are one charge and a gap of a second', () => {
    for (const a of SHIPPED.assets) expect(a.cooldown, a.id).toBeGreaterThan(0);
    const bare = { ...SHIPPED.assets[0]!, charges: undefined, chargeGap: undefined };
    expect([chargesOf(bare), chargeGapOf(bare)]).toEqual([1, 1]);
  });

  it('charges left: the next is ready after the gap; the last spent: the cooldown runs from that order, then all are back', () => {
    const b = withNode(table(['hog']), TREES, 'hog-third-run'), s = newBattle([route], b, 1), a = s.fleet[0]!, n = chargesOf(a);
    expect(n).toBeGreaterThan(1);
    expect(cooldownOf(s, a)).toMatchObject({ phase: 'ready', charges: n, full: n, leftS: 0 });
    for (let k = 1; k < n; k++) {
      expect(orderStrike(s, a, a.weapon, at, to)).toBe(true);
      expect(cooldownOf(s, a)).toMatchObject({ phase: 'gap', charges: n - k, gapDone: 0 });
      expect(isReady(s, a)).toBe(false);
      runFor(s, b, chargeGapOf(a) / 2);
      expect(cooldownOf(s, a).gapDone).toBeCloseTo(0.5, 1);
      runFor(s, b, chargeGapOf(a) / 2 + 0.05);
      expect(isReady(s, a, a.weapon)).toBe(true);
    }
    expect(orderStrike(s, a, a.weapon, at, to)).toBe(true);
    const spentAt = s.time;
    expect(s.readyAt[a.id]).toBeCloseTo(spentAt + a.cooldown);
    expect(cooldownOf(s, a)).toMatchObject({ phase: 'cooldown', charges: 0, cooldownDone: 0 });
    expect(cooldownOf(s, a).leftS).toBeCloseTo(a.cooldown);
    runFor(s, b, a.cooldown / 2);
    expect(cooldownOf(s, a).cooldownDone).toBeCloseTo(0.5, 1);
    expect(isReady(s, a)).toBe(false);
    runFor(s, b, a.cooldown / 2 + 0.05);
    expect(cooldownOf(s, a)).toMatchObject({ phase: 'ready', charges: n, leftS: 0 });
  });

  it('a set partly spent never refills: its charges wait, and no cooldown runs', () => {
    const b = withNode(table(['hog']), TREES, 'hog-second-run'), s = newBattle([route], b, 1), a = s.fleet[0]!, n = chargesOf(a);
    expect(orderStrike(s, a, a.weapon, at, to)).toBe(true);
    runFor(s, b, a.cooldown * 3);
    expect(cooldownOf(s, a)).toMatchObject({ phase: 'ready', charges: n - 1 });
  });

  it('a single-charge asset: its cooldown at once, from the order (not the impact)', () => {
    const b = table(['heavy']), s = newBattle([route], b, 1), a = s.fleet[0]!;
    expect(chargesOf(a)).toBe(1);
    expect(orderStrike(s, a, a.weapon, at, at)).toBe(true);
    expect(s.readyAt[a.id]).toBeCloseTo(s.time + a.cooldown);
    expect(cooldownOf(s, a).phase).toBe('cooldown');
  });

  it('the HOG and the LIGHT have one charge, its cooldown from each use; more runs only from the HOG’s +1 RUN nodes', () => {
    // (The owner, 2026-12-13: "a single basic cooldown that activates every time they're used ... multiple charges/runs
    // introduced by a new unit or an upgrade".)
    for (const id of ['hog', 'light']) expect(chargesOf(SHIPPED.assets.find(a => a.id === id)!), id).toBe(1);
    expect(chargesOf(hogOf(withNode(SHIPPED, TREES, 'hog-second-run')))).toBe(2);
    expect(chargesOf(hogOf(withNode(SHIPPED, TREES, 'hog-third-run')))).toBe(3);
    const b = table(['hog']), s = newBattle([route], b, 1), a = s.fleet[0]!;
    expect(orderStrike(s, a, a.weapon, at, to)).toBe(true);
    expect(cooldownOf(s, a)).toMatchObject({ phase: 'cooldown', charges: 0, full: 1 });
    expect(s.readyAt[a.id]).toBeCloseTo(s.time + a.cooldown);
    runFor(s, b, a.cooldown + 0.05);
    expect(cooldownOf(s, a)).toMatchObject({ phase: 'ready', charges: 1 });
  });
});
