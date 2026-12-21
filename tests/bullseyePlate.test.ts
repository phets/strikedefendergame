/**
 * The video game's tests: the steel plate on a bullseye, the side-hit rule's cue (src/ui/bullseyePlate.ts, drawn by
 * src/ui/columnMarks.ts and src/ui/pickMarks.ts): the plate on the vehicle's front quarter, green and glowing for a
 * side hit, grey and flat for a front hit, nothing for a weapon with no side.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { newBattle } from '../src/rules/state';
import type { Balance } from '../src/rules/spec';
import { routeOf } from '../src/rules/road';
import { vehiclePlace } from '../src/rules/vehicles';
import { columnsOf } from '../src/game/columns';
import { guidedSidesOf, strafeSidesOf } from '../src/game/aimView';
import { runFor, measure } from './support/battle';
import { LIGHT, PLATE, plateOutline } from '../src/ui/bullseyePlate';
import { BULLSEYE_RINGS, SPARE, bullseye } from '../src/ui/columnMarks';
import { mountPickMarks } from '../src/ui/pickMarks';
import { MARKS } from '../src/ui/marks';
import { markLayer, type Ink, type Pt } from '../src/render/marks/markLayer';

const view = { project: (p: { x: number; y: number }) => ({ x: p.x, y: -p.y, isVisible: true }), heightAt: () => 0, metresPerPx: () => 1, view: () => ({ w: 1280, h: 720 }) };
const inks = { enemy: '245,85,60', gun: '255,170,40', missile: '190,110,255', side: '124,236,62', front: '170,174,180' };
/** A layer whose ground shapes are noted as they are laid: the discs, the fills' points, the arcs. */
function recorded() {
  const layer = markLayer({ x0: -3200, y0: -3200, size: 6400 }), seen = { discs: 0, fills: [] as Pt[], arcs: [] as { r: number; from: number; to: number; ink: Ink }[] };
  layer.ground.disc = () => { seen.discs++; };
  layer.ground.fill = pts => { seen.fills.push(...pts); };
  layer.ground.arc = (_c, r, from, to, ink) => { seen.arcs.push({ r, from, to, ink }); };
  return { layer, seen };
}
/** The hue of "r,g,b", degrees. */
function hueOf(rgb: string): number {
  const [r, g, b] = rgb.split(',').map(v => Number(v) / 255) as [number, number, number], hi = Math.max(r, g, b), d = hi - Math.min(r, g, b) || 1;
  return (60 * (hi === r ? ((g - b) / d) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4) + 360) % 360;
}

describe('the steel plate on a bullseye', () => {
  it('is not drawn for a weapon with no side: the bullseye as it was', () => {
    const { layer, seen } = recorded();
    bullseye(layer, view, { x: 0, y: 0 }, 20, inks.gun, 1);
    expect([seen.discs, seen.fills.length, seen.arcs.length]).toEqual([BULLSEYE_RINGS.length, 0, 0]);
  });

  it('covers the front quarter, turned with the vehicle, and leaves the centre dot whole', () => {
    for (const facing of [0, Math.PI / 2, 2.2, Math.PI, 5]) {
      const pts = plateOutline({ x: 100, y: -50 }, 20, facing), ahead = { x: Math.sin(facing), y: Math.cos(facing) };
      for (const p of pts) {
        const d = { x: p.x - 100, y: p.y + 50 }, along = d.x * ahead.x + d.y * ahead.y, far = Math.hypot(d.x, d.y);
        // (Every point ahead of the centre dot, and within 45 degrees of the vehicle's front: where a hit is a front hit.)
        expect(along).toBeGreaterThan(20 * BULLSEYE_RINGS[BULLSEYE_RINGS.length - 1]!.r);
        expect(Math.acos(Math.min(1, along / far))).toBeLessThanOrEqual(PLATE.halfRad + 1e-9);
      }
      expect(Math.max(...pts.map(p => Math.hypot(p.x - 100, p.y + 50)))).toBeCloseTo(20 * PLATE.rim, 6);
    }
  });

  it('lights green and glowing for a side hit, grey and flat for a front hit, not at all with no call over it', () => {
    const lights = (hit: 'side' | 'front' | null) => {
      const { layer, seen } = recorded();
      bullseye(layer, view, { x: 0, y: 0 }, 20, inks.enemy, 1, { facing: 1, hit, side: inks.side, front: inks.front });
      expect(seen.fills.length).toBeGreaterThan(0);
      expect(seen.discs).toBe(BULLSEYE_RINGS.length + 3);
      return seen.arcs.filter(a => a.to - a.from === 1 && a.ink.casing);
    };
    expect(lights(null)).toEqual([]);
    const [side] = lights('side'), [front] = lights('front');
    expect([side!.ink.rgb, side!.ink.glow, side!.r]).toEqual([inks.side, LIGHT.glow, 20 * LIGHT.at]);
    expect([front!.ink.rgb, front!.ink.glow ?? 0, front!.r]).toEqual([inks.front, 0, 20 * LIGHT.at]);
    expect(front!.ink.width).toBeLessThan(side!.ink.width!);
  });

  it('is on the units\' prediction circles only with the rules\' sides, each lit as the rules say, by its id', () => {
    const units = [{ id: 'a', at: { x: 0, y: 0 }, heading: 0, kind: null }, { id: 'b', at: { x: 200, y: 0 }, heading: 0.5, kind: 'gun' as const }, { id: 'c', at: { x: 400, y: 0 }, heading: 2, kind: null }].map(u => ({ ...u, then: u.at }));
    const plain = recorded(), lit = recorded();
    mountPickMarks(plain.layer, view, units, inks);
    // (Plain: a black circle each, nothing else.)
    expect([plain.seen.discs, plain.seen.fills.length, plain.seen.arcs.length]).toEqual([0, 0, 3]);
    mountPickMarks(lit.layer, view, units, inks, new Map([['b', 'side'], ['c', 'front']]));
    expect(lit.seen.discs).toBe(3 * 3);
    expect(lit.seen.arcs.filter(a => a.to - a.from === 1 && a.ink.casing).map(a => a.ink.rgb)).toEqual([inks.side, inks.front]);
  });

  it('has a side-hit green a clear hue from our own green and a front-hit grey, in every style', () => {
    for (const m of Object.values(MARKS)) {
      const [r, g, b] = m.enemy.sideHit.split(',').map(Number) as [number, number, number], grey = m.enemy.frontHit.split(',').map(Number);
      expect(g).toBeGreaterThan(Math.max(r, b) * 1.5);
      for (const ours of [m.call.rgb, m.position.calm, m.chip.arc]) expect(Math.abs(hueOf(m.enemy.sideHit) - hueOf(ours))).toBeGreaterThanOrEqual(35);
      expect(Math.max(...grey) - Math.min(...grey)).toBeLessThan(16);
    }
  });
});

describe('the sides the rules give the marks', () => {
  // (A column driving west down a straight road: its vehicles face west, 1.5 pi from north.)
  const B: Balance = { ...(balance as unknown as Balance), waves: undefined, fleet: undefined, position: { x: 0, y: 0, radius: 200, hold: 1e9, drain: 1 }, entries: [[3000, 0]] };
  const weaponOf = (id: string) => B.assets.find(a => a.id === id)!.weapon;
  const battle = () => { const s = newBattle([routeOf([[3000, 0], [0, 0]])], B, 1); runFor(s, B, B.column.firstAt + 20); return s; };
  /** A call laid from `start` along `heading` for `length` m, T s to its impact, a guided one taking the vehicle at `target`. */
  const aimOf = (start: { x: number; y: number }, heading: number, length: number, target: { x: number; y: number } | null = null, launch?: { x: number; y: number }) =>
    ({ laid: { start, heading, length }, outline: null, target, inS: 5, radius: 20, start, end: start, pass: launch ? { from: launch, to: launch, heading, path: [], hot: [], loss: 0, isDown: false, impactIn: 5, launch } : null });

  it('a gun call along the road into the column is a front hit, from behind or across it a side hit; a bomb has no side', () => {
    const s = battle(), columns = columnsOf(s, B, 5, measure(s, B)), head = columns[0]!.at(columns[0]!.vehicles[0]!.thenAlong), gun = weaponOf('hog'), id = columns[0]!.vehicles[0]!.id;
    expect(gun.direct).toBe(true);
    // (Travelling east, head on to a column driving west; travelling west, from behind; travelling north, across.)
    expect(strafeSidesOf(aimOf({ x: head.x - 60, y: head.y }, Math.PI / 2, 120), columns, s, gun)!.get(id)).toBe('front');
    expect(strafeSidesOf(aimOf({ x: head.x + 60, y: head.y }, 1.5 * Math.PI, 120), columns, s, gun)!.get(id)).toBe('side');
    const across = strafeSidesOf(aimOf({ x: head.x, y: head.y - 60 }, 0, 120), columns, s, gun)!;
    expect(across.get(id)).toBe('side');
    // (Only the vehicles under the call are lit: the rest keep the plate alone.)
    expect(across.size).toBeLessThan(columns[0]!.vehicles.length);
    const bomb = B.assets.map(a => a.weapon).find(w => !w.direct && !w.guided)!;
    expect(strafeSidesOf(aimOf({ x: head.x - 60, y: head.y }, Math.PI / 2, 120), columns, s, bomb)).toBeUndefined();
    expect(guidedSidesOf(null, s, bomb)).toBeUndefined();
  });

  it('a missile hits by its line from the launch point to the vehicle taken, and turns with the pass', () => {
    const s = battle(), v = s.vehicles.find(q => q.hp > 0 && q.along > 0)!, p = vehiclePlace(s, v), at = { x: p.x, y: p.y }, missile = weaponOf('viper');
    expect(guidedSidesOf(null, s, missile)!.size).toBe(0);
    expect(guidedSidesOf(aimOf(at, 0, 0, at, { x: p.x - 2000, y: p.y }), s, missile)!.get(v.id)).toBe('front');
    expect(guidedSidesOf(aimOf(at, 0, 0, at, { x: p.x, y: p.y - 2000 }), s, missile)!.get(v.id)).toBe('side');
  });
});

describe('a bullseye past the ground of the marks', () => {
  it('is laid plainer once the frame runs short of shapes, so a long line of targets cannot fill it', () => {
    const layer = markLayer({ x0: 0, y0: 0, size: 100 }), plate = { facing: 0, hit: 'side' as const, side: inks.side, front: inks.front };
    layer.begin();
    const full = layer.left();
    for (let k = 0; k < 30; k++) bullseye(layer, view, { x: 5000 + 60 * k, y: 5000 }, 20, inks.enemy, 1, plate);
    expect(layer.left()).toBeGreaterThan(SPARE.least + 40);
    for (let k = 30; k < 60; k++) bullseye(layer, view, { x: 5000 + 60 * k, y: 5000 }, 20, inks.enemy, 1, plate);
    // (Sixty plated targets off the ground: the first thirty all drawn, and room still for the marks drawn after them.)
    expect(layer.left()).toBeGreaterThanOrEqual(SPARE.least - 40);
    expect(full).toBeGreaterThan(SPARE.below);
  });
});
