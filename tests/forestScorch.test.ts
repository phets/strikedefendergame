/**
 * In the strike video game: the woods' scorch from the battle's landed bursts (src/render/trees/scorch.ts), the
 * picture only: the same bursts make the same field, only bursts near the woods scorch, and a shorter list (a new
 * battle, a replay from its start) starts afresh.
 *
 * @module
 */

import { describe, expect, it } from 'vitest';
import { SCORCH, createScorchField, stamp, useScorch } from '../src/render/trees/scorch';

const BOX = { x0: 0, y0: 0, w: 400, h: 400 };
const at = (f: ReturnType<typeof createScorchField>, x: number, y: number) => f.data[Math.floor(y / SCORCH.cell) * f.n + Math.floor(x / SCORCH.cell)]!;

describe('scorch', () => {
  it('stamps a soft disc: burnt at the middle, none past the reach', () => {
    const f = createScorchField(BOX);
    stamp(f, { x: 200, y: 200, radius: 20 });
    expect(at(f, 200, 200)).toBeGreaterThan(200);
    expect(at(f, 200 + 20 * SCORCH.reach + 8, 200)).toBe(0);
    expect(at(f, 222, 200)).toBeLessThan(at(f, 200, 200));
  });

  it('draws the same field from the same bursts', () => {
    const bursts = [{ x: 100, y: 120, radius: 15 }, { x: 110, y: 125, radius: 25 }, { x: 300, y: 50, radius: 10 }];
    const a = createScorchField(BOX), b = createScorchField(BOX);
    for (const q of bursts) { stamp(a, q); stamp(b, q); }
    expect(Buffer.from(a.data).equals(Buffer.from(b.data))).toBe(true);
  });

  it('scorches only near the woods, and afresh when the list is shorter', () => {
    const s = useScorch(BOX, x => x < 100);
    s.sync([{ x: 50, y: 200, radius: 20 }, { x: 300, y: 200, radius: 20 }]);
    expect(at(s.field, 50, 200)).toBeGreaterThan(0);
    expect(at(s.field, 300, 200)).toBe(0);
    s.sync([{ x: 90, y: 300, radius: 20 }]);
    expect(at(s.field, 50, 200)).toBe(0);
    expect(at(s.field, 90, 300)).toBeGreaterThan(0);
  });
});
