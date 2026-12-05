/**
 * @module
 * In the strike video game: the fire lights' hand-over (src/render/units/fireLights.ts).
 */
import { describe, expect, it } from 'vitest';
import { HAND_OVER, handLights, newLightSlots, type LitFire } from '../../src/render/units/fireLights';

/** Runs the pool for `s` seconds at 60 frames a second over `fires` (sorted here), returning each frame's weights. */
function run(slots: ReturnType<typeof newLightSlots>, fires: LitFire[], s: number, lit = 2): number[][] {
  const sorted = [...fires].sort((a, b) => a.dist - b.dist), onFire = new Int32Array(slots.length), out: number[][] = [];
  for (let t = 0; t < s * 60; t++) { handLights(slots, sorted, lit, 1 / 60, onFire); out.push(slots.map(l => l.weight)); }
  return out;
}

describe('the fire lights', () => {
  it('light the nearest two fires, fading in', () => {
    const slots = newLightSlots(2), fires = [{ x: 0, y: 0, dist: 300 }, { x: 100, y: 0, dist: 100 }, { x: 200, y: 0, dist: 200 }];
    const frames = run(slots, fires, 1);
    expect(frames[0]![0]).toBeLessThan(0.1);
    expect(frames.at(-1)).toEqual([1, 1]);
    expect(slots.map(l => l.x).sort()).toEqual([100, 200]);
  });
  it('hand a light over by fading out, then in: never a jump', () => {
    const slots = newLightSlots(2);
    run(slots, [{ x: 0, y: 0, dist: 100 }, { x: 100, y: 0, dist: 200 }], 1);
    // A new fire flares up much nearer than the second.
    const frames = run(slots, [{ x: 0, y: 0, dist: 100 }, { x: 100, y: 0, dist: 200 }, { x: 50, y: 50, dist: 50 }], 2);
    for (let f = 1; f < frames.length; f++) for (let k = 0; k < 2; k++) expect(Math.abs(frames[f]![k]! - frames[f - 1]![k]!)).toBeLessThanOrEqual(1 / 60 / HAND_OVER.fade + 1e-9);
    expect(slots.map(l => l.x).sort((a, b) => a - b)).toEqual([0, 50]);
    expect(frames.at(-1)).toEqual([1, 1]);
  });
  it('keep their fires while another is only a little nearer', () => {
    const slots = newLightSlots(1);
    run(slots, [{ x: 0, y: 0, dist: 100 }], 1, 1);
    run(slots, [{ x: 0, y: 0, dist: 100 }, { x: 100, y: 0, dist: 95 }], 1, 1);
    expect(slots[0]!.x).toBe(0);
    expect(slots[0]!.weight).toBe(1);
  });
  it('keep two wrecks side by side apart', () => {
    const slots = newLightSlots(1);
    run(slots, [{ x: 3, y: 0, dist: 100 }], 1, 1);
    // A second wreck 3 m away, a little nearer the camera: the light stays on its own.
    run(slots, [{ x: 3, y: 0, dist: 100 }, { x: 0, y: 0, dist: 99 }], 1, 1);
    expect(slots[0]!.x).toBe(3);
  });
  it('fade out when the lever darkens them, or their fire goes out', () => {
    const slots = newLightSlots(2);
    run(slots, [{ x: 0, y: 0, dist: 100 }, { x: 100, y: 0, dist: 200 }], 1);
    run(slots, [{ x: 0, y: 0, dist: 100 }], 1, 1);
    expect(slots.map(l => l.weight).sort()).toEqual([0, 1]);
  });
});
