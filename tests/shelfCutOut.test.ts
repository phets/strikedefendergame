/**
 * The unit shelf's cut-outs in the foam (in the strike video game; src/ui/shelf/cutOut.ts, the owner's "olive rail,
 * foam, DYMO" of 2026-12-11): the acetate flap over a cut-out for a unit's charges and cooldown (his take C of
 * 2026-12-12, from #648's CooldownView), a model laid to fit, and a DYMO strip cut to its text (src/ui/shelf/dymo.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { CUT, endStep, FLAP_END, FLAP_STEPS, fitScale, flapKey, flapOf, flapSteps } from '../src/ui/shelf/cutOut';
import type { CooldownView } from '../src/rules/cooldown';
import { tapeShare } from '../src/ui/shelf/dymo';

/** A HOG's cooldown view (2 charges, as its +1 RUN upgrade gives it): `phase`, `charges` left, the gap's and the
 * cooldown's shares run, the seconds left. */
const hog = (phase: CooldownView['phase'], charges: number, gapDone = 1, cooldownDone = 1, leftS = 0): CooldownView => ({ asset: 'hog', phase, charges, full: 2, gapDone, cooldownDone, leftS });

describe("the acetate flap over a cut-out (the owner's take C)", () => {
  it('shows a filled pip for each charge ready, nothing hatched, no seconds', () => {
    expect(flapOf(hog('ready', 2))).toEqual({ pips: [1, 1], hatch: 0, secs: 0 });
    expect(flapOf({ ...hog('ready', 4), full: 4 })!.pips).toEqual([1, 1, 1, 1]);
  });
  it('fills the charge it waits for through the 1 s gap, the spent ones rings', () => {
    expect(flapOf(hog('gap', 1, 0.5, 1, 0.5))!.pips).toEqual([0.5, 0]);
    const view: CooldownView = { asset: 'cobra', phase: 'gap', charges: 2, full: 4, gapDone: 0.25, cooldownDone: 1, leftS: 0.75 }, cobra = flapOf(view)!;
    expect(cobra).toEqual({ pips: [1, 0.25, 0, 0], hatch: 0, secs: 0 });
  });
  it('hatches the share of the cooldown not yet run, every pip a ring, the seconds left rounded up', () => {
    expect(flapOf(hog('cooldown', 0, 1, 0.6, 31.6))).toEqual({ pips: [0, 0], hatch: expect.closeTo(0.4, 6), secs: 32 });
    expect(flapOf(hog('cooldown', 0, 1, 0.15, 15.725))!.secs).toBe(16);
    // (Whole seconds stay whole; the last moments still say 1, never 0.)
    expect(flapOf(hog('cooldown', 0, 1, 0.5, 12))!.secs).toBe(12);
    expect(flapOf(hog('cooldown', 0, 1, 0.999, 0.02))!.secs).toBe(1);
  });
  it('shows no pips for a unit with one charge: clear when ready, only the hatching and seconds in its cooldown', () => {
    const one = (phase: CooldownView['phase'], cooldownDone = 1, leftS = 0): CooldownView => ({ asset: 'light', phase, charges: phase === 'ready' ? 1 : 0, full: 1, gapDone: 1, cooldownDone, leftS });
    expect(flapOf(one('ready'))).toEqual({ pips: [], hatch: 0, secs: 0 });
    expect(flapOf(one('cooldown', 0.25, 30))).toEqual({ pips: [], hatch: expect.closeTo(0.75, 6), secs: 30 });
  });
  it('shows nothing for a unit shot down or with no cooldown (its cut-out keeps its own look)', () => {
    expect(flapOf(hog('down', 0))).toBeNull();
    expect(flapOf(undefined)).toBeNull();
  });
  it('is drawn in steps: a pip short of full stays short, a sliver of hatching stays until the end', () => {
    expect(flapSteps({ pips: [0.99, 0.5, 1], hatch: 0.001, secs: 1 })).toEqual({ pips: [(FLAP_STEPS.pip - 1) / FLAP_STEPS.pip, 0.5, 1], hatch: 1 / FLAP_STEPS.hatch, secs: 1 });
  });
  it('is painted again only when a step, the wipe or the second moves on', () => {
    const at = (done: number, left: number) => flapKey(flapOf(hog('cooldown', 0, 1, done, left)));
    expect(at(0.6, 31.6)).toBe(at(0.6001, 31.59));
    expect(at(0.6, 31.6)).not.toBe(at(0.6, 30.9));
    expect(at(0.6, 31.6)).not.toBe(at(0.7, 31.6));
    expect(flapKey(null)).not.toBe(flapKey(flapOf(hog('ready', 2))));
  });
  it('plays the end of a cooldown in its steps, then rests', () => {
    expect(endStep(-1)).toBe(0);
    expect(endStep(0)).toBe(1);
    expect(endStep(FLAP_END.s * 0.99)).toBe(FLAP_END.steps);
    expect(endStep(FLAP_END.s)).toBe(0);
  });
});

describe('a model laid in its cut-out', () => {
  it('fits a long model by its length and a wide one by its span, never grown', () => {
    const long = fitScale(0.2, 0.4), wide = fitScale(0.4, 0.3);
    expect(0.4 * long).toBeLessThanOrEqual(2 * CUT.halfW);
    expect(0.4 * wide).toBeLessThanOrEqual(2 * CUT.halfD);
    expect(fitScale(0.05, 0.05)).toBe(1);
  });
});

describe('a DYMO strip', () => {
  it('is cut to its text: longer for more letters, never under its least, never over the card', () => {
    expect(tapeShare(3, 181)).toBeLessThan(tapeShare(8, 181));
    expect(tapeShare(0, 181)).toBeGreaterThan(0.2);
    expect(tapeShare(40, 181)).toBe(1);
  });
});
