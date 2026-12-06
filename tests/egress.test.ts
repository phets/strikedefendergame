/**
 * The video game's tests: the egress after a pass (src/game/egress.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { EGRESS_S, createEgressTracker } from '../src/game/egress';
import { drawnFlight } from '../src/game/drawnPass';
import { newBattle } from '../src/rules/state';
import { orderStrike } from '../src/rules/order';
import { stepBattle } from '../src/rules/step';
import type { Balance } from '../src/rules/spec';
import type { Battle } from '../src/rules/state';
import { STEP } from '../src/rules/clock';
import { straightRoute } from './support/battle';

// A video game: an aircraft drawn leaving after its pass, climbing out, instead of vanishing at its end.
const B = balance as unknown as Balance;
const flat = () => 0;
const run = (s: Battle, b: Balance, seconds: number, each: () => void) => { for (let k = 0; k < seconds / STEP; k++) { stepBattle(s, b); each(); } };

describe('the egress', () => {
  it('carries an aircraft on and up after its pass ends, until it is out of sight, then drops it', () => {
    const quiet: Balance = { ...B, waves: { ...B.waves!, first: 1e9 } };
    const s = newBattle([straightRoute(3000)], quiet, 1), hog = s.fleet.find(a => a.id === 'hog')!;
    orderStrike(s, hog, hog.weapon, { x: 1500, y: 500 }, { x: 1500, y: 600 });
    const f = s.flights[0]!, egress = createEgressTracker(flat);
    let seen: ReturnType<typeof egress.of> = [];
    run(s, quiet, f.endAt - s.time + 5, () => { seen = egress.of(s); });
    // Five seconds past its end: gone from the rules, still drawn, on its line and higher than its pass.
    expect(s.flights).toHaveLength(0);
    expect(seen).toHaveLength(1);
    // (Where the picture flies it: src/game/drawnPass.ts, the gun's dive behind the rules' track.)
    const p = drawnFlight(s, f, s.time, flat);
    expect(seen[0]!.x).toBeCloseTo(p.x, 6);
    expect(seen[0]!.y).toBeCloseTo(p.y, 6);
    expect(seen[0]!.z).toBeGreaterThan(f.height + 50);
    expect(seen[0]!.health).toBeGreaterThan(0);
    run(s, quiet, EGRESS_S, () => { seen = egress.of(s); });
    expect(seen).toHaveLength(0);
  });
  it('draws no egress for an aircraft shot down before its pass ends', () => {
    const quiet: Balance = { ...B, waves: { ...B.waves!, first: 1e9 } };
    const s = newBattle([straightRoute(3000)], quiet, 1), hog = s.fleet.find(a => a.id === 'hog')!;
    orderStrike(s, hog, hog.weapon, { x: 1500, y: 500 }, { x: 1500, y: 600 });
    const egress = createEgressTracker(flat);
    stepBattle(s, quiet); egress.of(s);
    s.airHp.hog = 0;
    let seen: ReturnType<typeof egress.of> = [];
    run(s, quiet, 60, () => { seen = [...seen, ...egress.of(s)]; });
    expect(seen).toHaveLength(0);
  });
});
