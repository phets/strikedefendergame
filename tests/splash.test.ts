/**
 * The loading splash's view and hand-off (a video game's first screen, src/ui/table/splash.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { handOffAt, SPLASH, SPLASH_STATE, splashModeOf, splashShot } from '../src/ui/table/splash';

describe('the splash', () => {
  it('looks down at the logo, steep, from its distance', () => {
    const s = splashShot(16 / 9, 40);
    expect(s.pos.distanceTo(s.look)).toBeCloseTo(SPLASH.distM, 9);
    expect(Math.asin((s.pos.y - s.look.y) / SPLASH.distM) * 180 / Math.PI).toBeCloseTo(SPLASH.pitchDeg, 9);
    expect(s.fov).toBe(40);
  });
  it('narrows its field on a window wider than the picture, so the picture (covering it) matches', () => {
    const wide = splashShot(21 / 9, 40), half = (fov: number) => Math.tan((fov * Math.PI) / 360);
    expect(half(wide.fov) * (21 / 9)).toBeCloseTo(half(40) * SPLASH.aspect, 9);
    expect(splashShot(4 / 3, 40).fov).toBe(40);
  });
  it('starts as the splash and hands on to the chooser: logo gone, dossiers in, the title let go at the end', () => {
    expect(handOffAt(0)).toEqual(SPLASH_STATE);
    expect(handOffAt(1)).toEqual({ logo: 0, slide: 0, holdsTitle: false });
    for (let k = 1; k <= 20; k++) {
      expect(handOffAt(k / 20).logo).toBeLessThanOrEqual(handOffAt((k - 1) / 20).logo);
      expect(handOffAt(k / 20).slide).toBeLessThanOrEqual(handOffAt((k - 1) / 20).slide);
    }
  });
  it('is on unless the address says off or hold', () => {
    expect(splashModeOf(new URLSearchParams(''))).toBe('on');
    expect(splashModeOf(new URLSearchParams('splash=off'))).toBe('off');
    expect(splashModeOf(new URLSearchParams('splash=hold'))).toBe('hold');
  });
});
