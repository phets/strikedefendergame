import { describe, expect, it } from 'vitest';
import { propPlan, shapeOf, type PropSite } from '../../src/render/props/propPlan';

// A video game's farm and village props (src/render/props/propPlan.ts): placed from a patch's own data at the kits'
// real-world densities, clear of houses and roads, the same every battle.

/** A square house of `w` m centred on (x, y) (counter-clockwise). */
const square = (x: number, y: number, w: number) => [x - w / 2, y - w / 2, x + w / 2, y - w / 2, x + w / 2, y + w / 2, x - w / 2, y + w / 2];
/** A made-up patch: a road east-west along y = 0 (8 m wide), twelve houses of 10 m along its north side 25 m apart
 * (their middles 15 m from the road's middle), a barn of 20 m at (400, 40), and a stubble field of 200 × 200 m from
 * (0, 200), its rows running east. */
function site(): PropSite {
  const houses = Array.from({ length: 12 }, (_, k) => ({ index: k, ring: square(25 * k, 15, 10), isBarn: false }));
  houses.push({ index: 99, ring: square(400, 40, 20), isBarn: true });
  const shapes = houses.map(h => shapeOf(h.ring));
  const n = 400, step = 2, x0 = -200, y0 = -200, cells = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = x0 + i * step, y = y0 + j * step;
    if (x >= 0 && x < 200 && y >= 200 && y < 400) { const c = 4 * (j * n + i); cells[c] = 1; cells[c + 2] = Math.min(255, Math.min(x, 200 - x, y - 200, 400 - y) * 8); }
  }
  const houseAt = (x: number, y: number) => Math.min(...houses.map((h, k) => { const s = shapes[k]!, half = h.isBarn ? 10 : 5; return Math.max(Math.abs(x - s.x), Math.abs(y - s.y)) - half; }));
  return {
    houses, fields: { x0, y0, step, n, cells, list: [[6, 0, 0, 0]], edgeUnit: 0.125 },
    roadAt: (_x, y) => Math.abs(y) - 4, houseAt, plotAt: (_x, y) => (y > 0 && y < 60 ? 2 : 0),
    roads: [{ pts: [[-300, 0], [700, 0]], width: 8 }],
  };
}

describe('the farm and village props', () => {
  it('lays round bales in the stubble field at 8 to 15 a hectare, in its rows, clear of its edge', () => {
    const bales = propPlan(site()).filter(p => p.piece === 'bale_round');
    expect(bales.length).toBeGreaterThanOrEqual(4 * 8 * 0.7);
    expect(bales.length).toBeLessThanOrEqual(4 * 15 * 1.1);
    for (const b of bales) { expect(b.x).toBeGreaterThan(4); expect(b.x).toBeLessThan(196); expect(b.y).toBeGreaterThan(204); expect(b.y).toBeLessThan(396); }
  });

  it('stacks firewood against the south wall of nearly every house, and a barn its bale stacks', () => {
    const s = site(), plan = propPlan(s), wood = plan.filter(p => p.piece === 'firewood');
    expect(wood.length).toBeGreaterThanOrEqual(9);
    // (Each 0.7 m south of a south wall: 15 − 5 − 0.7 for the houses.)
    for (const w of wood.filter(p => p.x < 350)) expect(w.y).toBeCloseTo(9.3, 3);
    expect(plan.filter(p => p.piece === 'bale_stack').length).toBeGreaterThanOrEqual(1);
  });

  it('parks cars on a house\'s street side, along the road and off it, never on a house', () => {
    const s = site(), cars = propPlan(s).filter(p => p.piece.startsWith('car_'));
    expect(cars.length).toBeGreaterThan(0);
    for (const c of cars) { expect(c.y).toBeLessThan(10); expect(s.houseAt(c.x, c.y)).toBeGreaterThan(1.4); expect(s.roadAt(c.x, c.y)).toBeGreaterThan(-0.5); }
    // (Along the road: their length, +Z, east or west.)
    for (const c of cars) expect(Math.abs(Math.cos(c.turn))).toBeLessThan(1e-6);
  });

  it('gives a village its telephone box, two bus shelters facing across the through road and its place-name signs', () => {
    const plan = propPlan(site()), of = (piece: string) => plan.filter(p => p.piece === piece);
    expect(of('phone_box')).toHaveLength(1);
    const shelters = of('bus_shelter');
    expect(shelters).toHaveLength(2);
    expect(Math.sign(shelters[0]!.y)).toBe(-Math.sign(shelters[1]!.y));
    // (Where the road leaves the village at either end.)
    const signs = of('sign_town');
    expect(signs.some(p => p.x < 0)).toBe(true);
    expect(signs.some(p => p.x > 275)).toBe(true);
  });

  it('is the same every battle', () => {
    expect(propPlan(site())).toEqual(propPlan(site()));
  });
});
