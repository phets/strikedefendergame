/**
 * Why an order is refused (a video game's rules, src/rules/refusal.ts refusalOf; the owner, 2026-12-02: "no limiting
 * rule without an in-world cue; silent refusals are bugs"): every refusal has its reason, so the page can mark and
 * sound it, and refusalOf says null exactly when orderStrike takes the press.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { newBattle } from '../src/rules/state';
import { orderStrike } from '../src/rules/order';
import { refusalOf } from '../src/rules/refusal';
import { vehiclePlace } from '../src/rules/vehicles';
import type { Balance } from '../src/rules/spec';
import type { Battle } from '../src/rules/state';
import { withCover } from '../src/rules/cover';
import { runFor, straightRoute } from './support/battle';

const SHIPPED = balance as unknown as Balance;
/** A road 4 km west from x = 4000, under trees between x = 1500 and x = 2500; six T-72s, or a ZSU-23-4 among them. */
const road = straightRoute(4000);
const tableOf = (types: string[]): Balance => ({
  ...SHIPPED, waves: undefined, fleet: undefined, spots: [], position: { x: 0, y: 0, radius: 100, hold: 1e9, drain: 0 }, entries: [[4000, 0]],
  column: { ...SHIPPED.column, types, firstAt: 0, every: 1e9, cover: true },
});
const battleOf = (types: string[], seconds = 30) => {
  const b = tableOf(types), s = newBattle([withCover(road, x => x > 1500 && x < 2500)], b, 1);
  runFor(s, b, seconds);
  return { b, s };
};
/** refusalOf's answer for asset `id` pressed at `at`, and whether orderStrike then takes it (on a copy). */
const both = (s: Battle, id: string, at: { x: number; y: number }) => {
  const a = s.fleet.find(q => q.id === id)!, r = refusalOf(s, a, a.weapon, at);
  return { why: r?.why ?? null, at: r?.at, ok: orderStrike(s, a, a.weapon, at, at) };
};

describe('why an order is refused', () => {
  it('a WEASEL with no anti-aircraft vehicle running: none of its class (it was silent)', () => {
    const { s } = battleOf(['t72', 't72', 't72']), lead = s.vehicles.find(v => v.along >= 0)!;
    expect(both(s, 'weasel', vehiclePlace(s, lead))).toEqual({ why: 'noTarget', at: undefined, ok: false });
  });

  it('a guided pick whose every vehicle of its class is in smoke: in smoke, at the nearest', () => {
    const { s } = battleOf(['zsu234', 't72', 't72']), aa = s.vehicles.find(v => v.type === 'zsu234' && v.along >= 0)!, p = vehiclePlace(s, aa);
    s.smokes = [{ x: p.x, y: p.y, radius: 60, t: s.time, until: s.time + 30 }];
    const r = both(s, 'weasel', p);
    expect([r.why, r.ok]).toEqual(['inSmoke', false]);
    expect(Math.hypot(r.at!.x - p.x, r.at!.y - p.y)).toBeLessThan(1);
  });

  it('a press over a vehicle under trees: covered, at it', () => {
    const { s } = battleOf(['t72', 't72', 't72', 't72', 't72', 't72'], 1620 / SHIPPED.column.speed), under = s.vehicles.find(v => v.along >= 0 && vehiclePlace(s, v).x > 1500 && vehiclePlace(s, v).x < 2500)!;
    expect(both(s, 'viper', vehiclePlace(s, under)).why).toBe('covered');
  });

  it('a drop with too little money: no money (the preview showed it valid before)', () => {
    const { s } = battleOf(['t72']);
    s.money = 10;
    expect(both(s, 'c130', { x: 3000, y: 0 })).toEqual({ why: 'noMoney', at: undefined, ok: false });
  });

  it('an asset not ready, or out of rounds: told apart', () => {
    const { s } = battleOf(['t72']), hog = s.fleet.find(q => q.id === 'hog')!, lead = s.vehicles.find(v => v.along >= 0)!;
    s.readyAt.hog = s.time + 30;
    expect(refusalOf(s, hog, hog.weapon, vehiclePlace(s, lead))?.why).toBe('notReady');
    s.readyAt.hog = 0;
    s.rounds.hog![hog.weapon.id] = 0;
    expect(refusalOf(s, hog, hog.weapon, vehiclePlace(s, lead))?.why).toBe('noRounds');
  });

  it('a press orderStrike takes: no refusal', () => {
    const { s } = battleOf(['zsu234', 't72']), aa = s.vehicles.find(v => v.type === 'zsu234' && v.along >= 0)!;
    expect(both(s, 'weasel', vehiclePlace(s, aa))).toEqual({ why: null, at: undefined, ok: true });
  });
});
