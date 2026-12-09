/**
 * The video game's tests: the farm and village props' plan (src/render/props/propPlan.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { propPlan, propPlanInPieces } from '../../src/render/props/propPlan';
import { circlesOf, shapeOf, type PropSite } from '../../src/render/props/propPlacement';
import { drivesOf, openHedges, toDrive } from '../../src/render/houses/drives';

/** The runs of a hedges.bin, as points. */
const runsOf = (b: Float32Array) => { const out: [number, number][][] = []; for (let k = 0; k < b.length;) { const n = b[k++]!, r: [number, number][] = []; for (let j = 0; j < n; j++, k += 3) r.push([b[k]!, b[k + 1]!]); out.push(r); } return out; };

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
  const roadAt = (_x: number, y: number) => Math.abs(y) - 4;
  return {
    drives: drivesOf(houses, roadAt), houses, fields: { x0, y0, step, n, cells, list: [[6, 0, 0, 0]], edgeUnit: 0.125 },
    roadAt: (_x, y) => Math.abs(y) - 4, houseAt, plotAt: (_x, y) => (y > 0 && y < 60 ? 2 : 0),
    roads: [{ pts: [[-300, 0], [700, 0]], width: 8 }],
    // (A garden hedge along the houses' fronts, 7 m north of the road's middle, opened at their drives as the game
    // opens them.)
    hedges: runsOf(openHedges(new Float32Array([2, -20, 7, 300, 300, 7, 300]), drivesOf(houses, roadAt), roadAt)),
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
    // (Along the road (their length, +Z, east or west) or along their north-south drive.)
    for (const c of cars) expect(Math.min(Math.abs(Math.cos(c.turn)), Math.abs(Math.sin(c.turn)))).toBeLessThan(1e-3);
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

  it('stands every prop clear of the houses, the hedges, the roads and each other; a car on a yard or the strip only', () => {
    const s = site(), plan = propPlan(s), circles = plan.map(p => ({ p, c: circlesOf(p.piece, p.x, p.y, p.turn) }));
    const hedgeAt = (x: number, y: number) => Math.min(...s.hedges!.flat().map(([hx, hy]) => Math.hypot(x - hx, y - hy)));
    for (const { p, c } of circles) for (const q of c) {
      const wall = p.piece === 'firewood' || p.piece === 'bale_stack';
      expect(s.houseAt(q.x, q.y)).toBeGreaterThan(q.r + (wall ? -0.35 : 0.3) - 1e-9);
      expect(hedgeAt(q.x, q.y)).toBeGreaterThan(q.r + 0.5);
      expect(s.roadAt(q.x, q.y)).toBeGreaterThan(q.r);
    }
    for (let a = 0; a < circles.length; a++) for (let b = a + 1; b < circles.length; b++) for (const p of circles[a]!.c) for (const q of circles[b]!.c) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(p.r + q.r);
    for (const c of plan.filter(p => p.piece.startsWith('car_'))) expect(s.plotAt(c.x, c.y) === 2 || s.roadAt(c.x, c.y) <= 3).toBe(true);
    // (Every car on a drive, and no hedge across that drive: its way out to the road open.)
    for (const c of plan.filter(p => p.piece.startsWith('car_'))) {
      // (On the drive, or on the strip at its mouth: within its car's length of the drive's road end.)
      const d = s.drives!.find(q => toDrive(q, c.x, c.y) < 0.5 || Math.hypot(c.x - q.bx, c.y - q.by) < 6)!;
      expect(d).toBeDefined();
      for (let t = 0; t <= 1; t += 0.05) expect(hedgeAt(d.ax + (d.bx - d.ax) * t, d.ay + (d.by - d.ay) * t)).toBeGreaterThan(1.3);
    }
    // (The bales in the field's interior: clear of its edge, the hedges and the paths.)
    for (const b of plan.filter(p => p.piece === 'bale_round')) expect(b.y).toBeGreaterThan(204);
  });

  it('fences a house with a drive and furnishes its yard, the drive left open (the garden kit)', () => {
    const s = site(), plan = propPlan(s), garden = plan.filter(p => p.kit === 'garden');
    expect(garden.some(p => /fence|hedge_/.test(p.piece))).toBe(true);
    expect(garden.some(p => p.piece === 'mailbox_post' || p.piece === 'postbox_wall')).toBe(true);
    expect(garden.some(p => ['dustbins', 'bicycle', 'washing_line', 'rabbit_hutch', 'compost_heap', 'flower_tubs'].includes(p.piece))).toBe(true);
    // (Nothing but a car on a drive: each piece's middle more than its short half and the clearance off every drive.)
    for (const p of garden) expect(Math.min(...s.drives!.map(d => toDrive(d, p.x, p.y)))).toBeGreaterThan(1.4);
  });
});

/** FNV-1a over a value's JSON, as hex. */
function jsonSum(v: unknown): string {
  const b = new TextEncoder().encode(JSON.stringify(v));
  let x = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) x = Math.imul(x ^ b[i]!, 0x01000193) >>> 0;
  return x.toString(16);
}

describe('propPlan pinned', () => {
  it('places every prop where it did before propPlan.ts was split by kit (code review R12)', () => {
    const grass = site();
    grass.fields = { ...grass.fields, list: [[2, 0.4, 0, 0]] };
    const plans = { stubble: [1985, 7, 42].map(seed => jsonSum(propPlan(site(), seed))), grass: [1985, 3, 11, 19].map(seed => jsonSum(propPlan(grass, seed))) };
    expect(plans).toEqual({ stubble: ['cfabf9af', '7b8159ef', 'c70ccc9e'], grass: ['7e5c99cc', '5763aa9a', '800f7f8e', '1c272831'] });
  });
});

describe('the props plan in pieces', () => {
  it('yields between the fields and each house and village, and plans what the plan at once plans', () => {
    const g = propPlanInPieces(site(), 7);
    let pieces = 0, r = g.next();
    for (; !r.done; r = g.next()) pieces++;
    // (The fields, 13 houses' own props and 13 gardens' (a barn's empty), and the one village.)
    expect(pieces).toBe(1 + 13 + 13 + 1);
    expect(r.value).toEqual(propPlan(site(), 7));
  });
});
