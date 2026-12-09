/**
 * The video game's tests: the moving front's marks (src/ui/frontMarks.ts): which mark each stretch's flow wears, and
 * their shape on any front the mission data describes (tests/fixtures/frontLooks.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { flowMarkOf, frontShapeOf, lineCurveOf, mountFrontMarks } from '../src/ui/frontMarks';
import type { MarkLayer } from '../src/render/marks/markLayer';
import type { MarkStyle } from '../src/ui/marks';
import { CLOSED, type FrontFixture, NINE_DIAGONAL, NORTH, SEVEN_HOOK, SOUTH, THREE_EAST } from './fixtures/frontLooks';
import { PHOSPHOR } from '../src/ui/styles/console';

describe('the front’s flow marks', () => {
  it('green chevrons forward, amber bars standing, red chevrons back', () => {
    expect(flowMarkOf(1)).toEqual({ kind: 'chevrons', toward: 1, rgb: PHOSPHOR.green });
    expect(flowMarkOf(0)).toEqual({ kind: 'bars', toward: 0, rgb: PHOSPHOR.amber });
    expect(flowMarkOf(-1)).toEqual({ kind: 'chevrons', toward: -1, rgb: PHOSPHOR.red });
  });

  it('our line is one smooth curve through every stretch’s centre, from end to end', () => {
    // Five stretches 200 m wide across x, advancing north (y), at depths that step back and forth.
    const depths = [100, 160, 60, 60, 220], stretches = depths.map((y, k) => ({ a: { x: k * 200, y }, b: { x: k * 200 + 200, y }, mid: { x: k * 200 + 100, y }, ahead: { x: k * 200 + 100, y: y + 120 }, flow: 0 as const }));
    const curve = lineCurveOf(stretches);
    expect(curve[0]).toEqual({ x: 0, y: 100 });
    expect(curve[curve.length - 1]).toEqual({ x: 1000, y: 220 });
    for (const s of stretches) expect(curve.some(c => Math.hypot(c.x - s.mid.x, c.y - s.mid.y) < 1e-9)).toBe(true);
    // No step: from one point to the next the way turns by less than 30°.
    for (let i = 1; i + 1 < curve.length; i++) {
      const a = Math.atan2(curve[i]!.y - curve[i - 1]!.y, curve[i]!.x - curve[i - 1]!.x), b = Math.atan2(curve[i + 1]!.y - curve[i]!.y, curve[i + 1]!.x - curve[i]!.x);
      expect(Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)))).toBeLessThan(Math.PI / 6);
    }
  });
});

type P = { x: number; y: number };
/** How far `c` stands toward the enemy from the nearest open stretch's line of `front`, m (negative: our side). */
function enemyward(front: FrontFixture, c: P): number {
  let best = Infinity, side = 0;
  for (const s of front.stretches) {
    if (s.closed) continue;
    const ex = s.b.x - s.a.x, ey = s.b.y - s.a.y, t = Math.min(1, Math.max(0, ((c.x - s.a.x) * ex + (c.y - s.a.y) * ey) / (ex * ex + ey * ey)));
    const d = Math.hypot(c.x - s.a.x - ex * t, c.y - s.a.y - ey * t);
    if (d >= best) continue;
    best = d;
    // (Toward the enemy: the stretch's ahead, or with none, away from our edge.)
    const edgeAt = front.edge[front.stretches.indexOf(s)]!, ref = s.ahead ?? { x: 2 * s.mid.x - edgeAt.x, y: 2 * s.mid.y - edgeAt.y };
    const nx = -ey, ny = ex, way = (ref.x - s.mid.x) * nx + (ref.y - s.mid.y) * ny >= 0 ? 1 : -1, l = Math.hypot(nx, ny);
    side = (((c.x - s.a.x) * nx + (c.y - s.a.y) * ny) / l) * way;
  }
  return side;
}
const centroids = (tint: P[]) => Array.from({ length: tint.length / 3 }, (_, k) => ({ x: (tint[3 * k]!.x + tint[3 * k + 1]!.x + tint[3 * k + 2]!.x) / 3, y: (tint[3 * k]!.y + tint[3 * k + 1]!.y + tint[3 * k + 2]!.y) / 3 }));
const area = (tint: P[]) => centroids(tint).reduce((sum, _, k) => { const [a, b, c] = [tint[3 * k]!, tint[3 * k + 1]!, tint[3 * k + 2]!]; return sum + Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2; }, 0);

describe('the front’s marks read any front', () => {
  const fronts = { 'three stretches north–south, facing east': THREE_EAST, 'seven hooked round a bulge': SEVEN_HOOK, 'five facing north': NORTH, 'five facing south': SOUTH, 'nine running north-east': NINE_DIAGONAL, 'one closed by water, one with no enemy': CLOSED };

  for (const [name, front] of Object.entries(fronts)) {
    it(`${name}: the tint on our side, each flow mark on our ground pointing at the enemy`, () => {
      const shape = frontShapeOf(front);
      expect(area(shape.tint)).toBeGreaterThan(0);
      // (The curve swings a little past the stretch lines between centres: a few metres' slack.)
      for (const c of centroids(shape.tint)) expect(enemyward(front, c)).toBeLessThan(15);
      const open = front.stretches.filter(s => !s.closed);
      expect(shape.flows.map(f => f.s)).toEqual(open);
      for (const f of shape.flows) {
        const o = { x: f.s.mid.x - f.u.x * f.back, y: f.s.mid.y - f.u.y * f.back };
        expect(enemyward(front, o)).toBeLessThan(0);
        expect(enemyward(front, { x: f.s.mid.x + f.u.x * 50, y: f.s.mid.y + f.u.y * 50 })).toBeGreaterThan(0);
      }
    });
  }

  it('a hooked front’s line is still one smooth curve', () => {
    const [curve] = frontShapeOf(SEVEN_HOOK).curves;
    expect(frontShapeOf(SEVEN_HOOK).curves).toHaveLength(1);
    for (let i = 1; i + 1 < curve!.length; i++) {
      const a = Math.atan2(curve![i]!.y - curve![i - 1]!.y, curve![i]!.x - curve![i - 1]!.x), b = Math.atan2(curve![i + 1]!.y - curve![i]!.y, curve![i + 1]!.x - curve![i]!.x);
      expect(Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)))).toBeLessThan(Math.PI / 6);
    }
  });

  it('a stretch closed by water: no line, tint or flow mark across it; the line ends at its shores', () => {
    const shape = frontShapeOf(CLOSED), shut = CLOSED.stretches[2]!;
    expect(shape.curves).toHaveLength(2);
    expect(shape.curves[0]![shape.curves[0]!.length - 1]).toEqual(shut.a);
    expect(shape.curves[1]![0]).toEqual(shut.b);
    expect(shape.flows.some(f => f.s === shut)).toBe(false);
    // (Inside the closed stretch's span, 20 m in from each shore: nothing.)
    const inside = (c: P) => c.x > shut.a.x + 20 && c.x < shut.b.x - 20;
    expect(shape.curves.flat().some(inside)).toBe(false);
    expect(centroids(shape.tint).some(inside)).toBe(false);
  });

  it('the tint clipped to the map’s patch', () => {
    const patch = { x0: -700, y0: -400, x1: 600, y1: 400 }, whole = frontShapeOf(NORTH).tint, clipped = frontShapeOf(NORTH, patch).tint;
    expect(area(clipped)).toBeGreaterThan(0);
    expect(area(clipped)).toBeLessThan(area(whole));
    for (const p of clipped) {
      expect(p.x).toBeGreaterThanOrEqual(patch.x0 - 1e-6); expect(p.x).toBeLessThanOrEqual(patch.x1 + 1e-6);
      expect(p.y).toBeGreaterThanOrEqual(patch.y0 - 1e-6); expect(p.y).toBeLessThanOrEqual(patch.y1 + 1e-6);
    }
  });
});

describe('before the line forms', () => {
  it('a meeting (no held ground, no stretches yet) draws nothing and does not throw', () => {
    const drawn: string[] = [], record = (name: string) => () => { drawn.push(name); };
    const layer = { ground: new Proxy({}, { get: (_, k) => record(`ground.${String(k)}`) }), screen: new Proxy({}, { get: (_, k) => record(`screen.${String(k)}`) }) } as unknown as MarkLayer;
    const style = { position: { calm: '0,0,0', rim: '0,0,0', fill: 0.1 } } as unknown as MarkStyle;
    for (const front of [{ held: [], stretches: [] }, { held: [{ x: 0, y: 0 }, { x: 100, y: 0 }], stretches: [] }]) {
      expect(frontShapeOf(front)).toEqual({ tint: [], curves: [], flows: [] });
      expect(() => mountFrontMarks(layer, front, style, { x0: -1, y0: -1, x1: 1, y1: 1 })).not.toThrow();
    }
    expect(drawn).toEqual([]);
  });
});
