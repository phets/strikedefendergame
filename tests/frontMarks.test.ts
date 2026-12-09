/**
 * The video game's tests: the moving front's flow marks (src/ui/frontMarks.ts): which mark each stretch's flow wears.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { flowMarkOf, lineCurveOf } from '../src/ui/frontMarks';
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
