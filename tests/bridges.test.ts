/**
 * Bridges that drop (a video game's rules; the owner, 2026-12-01: docs/STRIKE-GAME-CONCEPT.md, "Bridges can drop"):
 * each road over a bridge gets a fixed detour by the next crossing and a turn-back, made at the start; a strike that
 * brings the bridge down loses what is on it and sends the rest round from where they stand, and every later wave too.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { newBattle, nextRouteOf, orderStrike, step, vehiclePlace, type Balance, type Battle } from '../src/rules/battle';
import { afterFall, LINK_SHARE, throughSlow, withDetours, type BridgeSpec } from '../src/rules/bridges';
import { battleRoutes } from '../src/rules/mission';
import { routeOf } from '../src/rules/road';
import { roadGraph } from '../src/rules/roadGraph';
import type { Road } from '../src/area/area';

const SHIPPED = balance as unknown as Balance;
/** A road through the points given. */
const road = (id: string, ...pts: [number, number][]): Road => ({ id, kind: 'minor', width: 6, pts });
/** The main road east from (0, 0) to the position at (2000, 0), over a bridge from x = 1000 to 1200; the next crossing
 * leaves it at x = 500, runs north to y = 800, east and back down to it at x = 1700. The detours go by its junction at
 * (1100, 800) (a mission names a junction of the next crossing: the roads' graph has nodes only where roads meet). */
const g = roadGraph([
  road('a', [0, 0], [500, 0]), road('b', [500, 0], [1000, 0]), road('bridge', [1000, 0], [1200, 0]), road('c', [1200, 0], [1700, 0]), road('d', [1700, 0], [2000, 0]),
  road('round', [500, 0], [500, 800], [1100, 800]), road('round2', [1100, 800], [1700, 800], [1700, 0]),
]);
const main = routeOf([[0, 0], [500, 0], [1000, 0], [1200, 0], [1700, 0], [2000, 0]]);
const BRIDGE: BridgeSpec = { id: 'b1', from: [1000, 0], to: [1200, 0], hp: 300, via: [1100, 800] };

describe('a bridge’s detours, made at the start', () => {
  const { routes, crossings } = withDetours(g, [main], [BRIDGE]);
  it('finds the road over it, where its span lies along it and where the detour leaves it', () => {
    expect(crossings).toHaveLength(1);
    expect(crossings[0]).toMatchObject({ route: 0, bridge: 'b1', at: 1000, end: 1200, fork: 500, detour: 1, turnback: 2 });
  });
  it('the detour runs from the entry by the next crossing to the position, never over the span', () => {
    const d = routes[1]!;
    expect(d.pts[0]).toEqual([0, 0]);
    expect(d.pts.at(-1)).toEqual([2000, 0]);
    expect(d.pts).toContainEqual([1700, 800]);
    expect(d.pts.some(([x, y]) => y === 0 && x > 1000 && x < 1200)).toBe(false);
  });
  it('the turn-back starts at the span and goes back along the road before the detour', () => {
    const t = routes[2]!;
    expect(t.pts[0]).toEqual([1000, 0]);
    expect(t.pts[1]).toEqual([500, 0]);
    expect(t.pts.at(-1)).toEqual([2000, 0]);
  });
  it('a fall loses what is on the span, turns back what is past the fork, detours what is before it, leaves what is over', () => {
    expect(afterFall(crossings, 'b1', 0, 1100)).toBe('lost');
    expect(afterFall(crossings, 'b1', 0, 800)).toEqual({ route: 2, along: 200 });
    expect(afterFall(crossings, 'b1', 0, 300)).toEqual({ route: 1, along: 300 });
    expect(afterFall(crossings, 'b1', 0, -40)).toEqual({ route: 1, along: -40 });
    expect(afterFall(crossings, 'b1', 0, 1500)).toBeNull();
  });
});

describe('a bridge brought down in the battle', () => {
  const table = (): Balance => ({ ...SHIPPED, fleet: { start: ['heavy'] }, bridges: [BRIDGE], position: { x: 2000, y: 0, radius: 50, hold: 1e9, drain: 0 }, entries: [[0, 0]],
    waves: { first: 1e9, every: 1e9, mixes: [['t72']], growth: [], bonus: 0, bonusGrowth: 0, last: 5 } });
  const run = (s: Battle, b: Balance, seconds: number) => { for (let k = 0; k < seconds * 50; k++) step(s, b); };

  it('drops under a strike that reaches its span: what is on it is lost, the rest go round from where they stand', () => {
    const b = table(), s = newBattle(battleRoutes(g, [main], b), b, 1);
    // Three vehicles: on the span, past the fork, before it; one already over.
    for (const [k, along] of [1100, 800, 300, 1500].entries()) s.vehicles.push({ id: `v${k}`, type: 't72', route: 0, slot: k, along, hp: 100, reloadAt: 0, wave: 0 });
    const heavy = s.fleet.find(a => a.id === 'heavy')!;
    expect(orderStrike(s, heavy, heavy.weapon, { x: 1150, y: 0 }, { x: 1150, y: 0 })).toBe(true);
    // Step to the fall, keeping each vehicle's place the step before it.
    let before = s.vehicles.map(v => vehiclePlace(s, v));
    for (let k = 0; k < 20 * 50 && !s.bridgesDown.b1; k++) { before = s.vehicles.map(v => vehiclePlace(s, v)); step(s, b); }
    // Its fall kept for the picture: when, and the point of the shell that brought it down (near the span).
    expect(Math.abs(s.bridgesDown.b1!.y)).toBeLessThan(60);
    const [on, past, ahead, over] = s.vehicles;
    expect(on!.hp).toBe(0);
    expect(past!.route).toBe(2);
    expect(ahead!.route).toBe(1);
    expect(over!.route).toBe(0);
    // Each stands where it stood: the turn-back and the detour start on its own road (within a step's drive).
    for (const k of [1, 2]) expect(Math.hypot(vehiclePlace(s, s.vehicles[k]!).x - before[k]!.x, vehiclePlace(s, s.vehicles[k]!).y - before[k]!.y)).toBeLessThan(1);
  });

  it('sends every later wave round by the detour', () => {
    const b = table(), s = newBattle(battleRoutes(g, [main], b), b, 1);
    s.bridgeDamage.b1 = 299;
    const heavy = s.fleet.find(a => a.id === 'heavy')!;
    orderStrike(s, heavy, heavy.weapon, { x: 1100, y: 0 }, { x: 1100, y: 0 });
    run(s, b, heavy.weapon.toImpact + 0.04);
    // (The next wave's sign points where it will go: the same rule, rules must show #18.)
    expect(nextRouteOf(s, b)).toBe(1);
    s.nextColumn = s.time;
    run(s, b, 0.04);
    expect(s.vehicles.at(-1)!.route).toBe(1);
  });

  it('is copied with the battle, so a forecast never brings down the real one', () => {
    const b = table(), s = newBattle(battleRoutes(g, [main], b), b, 1);
    const c = structuredClone({ ...s, rng: undefined, routes: [], cfg: undefined });
    c.bridgesDown.b1 = { t: 1, x: 0, y: 0 };
    expect(s.bridgesDown.b1).toBeUndefined();
  });
});

describe('a crossing made for the game (the owner, 2026-12-02: BRIDGE’s pontoons)', () => {
  /** The same main road; no road round, but a stub up from each bank (x = 500 and 1700) to the water at y = 300, and
   * the pontoons' line between their ends. */
  const banks = roadGraph([
    road('a', [0, 0], [500, 0]), road('b', [500, 0], [1000, 0]), road('bridge', [1000, 0], [1200, 0]), road('c', [1200, 0], [1700, 0]), road('d', [1700, 0], [2000, 0]),
    road('near', [500, 0], [500, 300]), road('far', [1700, 300], [1700, 0]),
  ]);
  const pontoons: BridgeSpec = { id: 'b2', from: [1000, 0], to: [1200, 0], hp: 300, link: [[500, 300], [1100, 340], [1700, 300]] };
  it('the detour drives to the near ramp, over the pontoons and on from the far ramp to the position', () => {
    const { routes, crossings } = withDetours(banks, [main], [pontoons]), d = routes[crossings[0]!.detour]!;
    expect(d.pts).toEqual([[0, 0], [500, 0], [500, 300], [1100, 340], [1700, 300], [1700, 0], [2000, 0]]);
    expect(crossings[0]!.fork).toBe(500);
    // The pontoons are driven slowly: from the near ramp (800 m along) to the far one.
    expect(d.slow).toEqual({ from: 800, to: 800 + Math.hypot(600, 40) * 2, share: LINK_SHARE });
  });
  it('a ramp short of its road’s junction joins the road there, not at the junction', () => {
    // The far ramp 100 m down its stub from the water: the detour leaves the pontoons onto the stub at the ramp.
    const short: BridgeSpec = { ...pontoons, link: [[500, 300], [1100, 340], [1700, 200]] };
    const { routes, crossings } = withDetours(banks, [main], [short]), d = routes[crossings[0]!.detour]!;
    expect(d.pts).toEqual([[0, 0], [500, 0], [500, 300], [1100, 340], [1700, 200], [1700, 0], [2000, 0]]);
  });
  it('slows a vehicle through the stretch only, the same speed before and after', () => {
    const r = { ...routeOf([[0, 0], [1000, 0]]), slow: { from: 400, to: 600, share: 0.25 } };
    expect(throughSlow(r, 0, 100, 10)).toBe(100);
    // 10 m/s: 2 s to the stretch, then 8 s at 2.5 m/s.
    expect(throughSlow(r, 380, 480, 10)).toBeCloseTo(400 + 2.5 * 8, 6);
    // Out of it after 200 m at 2.5 m/s (80 s), then on at 10 m/s.
    expect(throughSlow(r, 400, 400 + 10 * 90, 90)).toBeCloseTo(600 + 10 * 10, 6);
  });
});
