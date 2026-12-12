/**
 * The video game's tests: the drawn pass (src/game/drawnPass.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { DIVE, HIGH, drawnFlight, gunOpensOf } from '../src/game/drawnPass';
import { flightPose } from '../src/rules/air';
import { newBattle } from '../src/rules/state';
import { orderStrike } from '../src/rules/order';
import { chargesOf, type Balance } from '../src/rules/spec';
import { straightRoute } from './support/battle';

// A video game: how the picture flies a pass (the owner, 2026-11-27: the A-10 dives and fires its gun; the B-52 is seen).
const B = balance as unknown as Balance;
const flat = () => 0;
const quiet: Balance = { ...B, waves: { ...B.waves!, first: 1e9 } };
const ordered = (asset: string) => {
  const s = newBattle([straightRoute(3000)], quiet, 1);
  // (An asset not in the starting fleet joins it, as if bought.)
  if (!s.fleet.some(q => q.id === asset)) {
    const t = structuredClone(quiet.assets.find(q => q.id === asset)!);
    s.fleet.push(t); s.airHp[t.id] = t.pass!.hp; s.rounds[t.id] = { [t.weapon.id]: chargesOf(t) };
  }
  const a = s.fleet.find(q => q.id === asset)!;
  orderStrike(s, a, a.weapon, { x: 1500, y: 500 }, { x: 1500, y: 800 });
  return { s, f: s.flights[0]!, k: s.strikes[0]! };
};

describe('the drawn pass', () => {
  it('dives the A-10 at 15 degrees, opening its gun DIVE.slant m from its line just before the first hit, then climbs away', () => {
    const { s, f, k } = ordered('hog'), open = gunOpensOf(s, f)!;
    expect(k.at - open).toBeCloseTo(DIVE.tof, 6);
    const p = drawnFlight(s, f, open, flat), start = flightPose(f, f.releaseAt);
    // At the gun's opening: nose down at the dive's angle, the slant range from the line's start.
    expect(p.pitch).toBeCloseTo(-DIVE.angle, 2);
    expect(Math.hypot(p.x - start.x, p.y - start.y, p.z)).toBeCloseTo(DIVE.slant, 0);
    // Climbing away after the burst, and never under the floor.
    const later = drawnFlight(s, f, open + DIVE.burst + 3, flat);
    expect(later.pitch).toBeGreaterThan(0.1);
    for (let t = f.t0; t < f.endAt; t += 0.25) expect(drawnFlight(s, f, t, flat).z).toBeGreaterThanOrEqual(DIVE.floor - 1e-9);
  });
  it('draws the high bomber low, over its target just before its bombs land', () => {
    const { s, f, k } = ordered('buff'), p = drawnFlight(s, f, k.at - HIGH.ahead, flat), start = flightPose(f, f.releaseAt);
    expect(p.z).toBeCloseTo(HIGH.drawn, 6);
    expect(Math.hypot(p.x - start.x, p.y - start.y)).toBeLessThan(1);
    expect(gunOpensOf(s, f)).toBeUndefined();
  });
  it('keeps every other pass on the rules own path', () => {
    const { s, f } = ordered('pig'), t = f.t0 + 2, p = drawnFlight(s, f, t, flat), r = flightPose(f, t);
    expect([p.x, p.y, p.z]).toEqual([r.x, r.y, r.height]);
  });
});
